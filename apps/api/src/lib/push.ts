import { Expo, type ExpoPushMessage, type ExpoPushTicket } from 'expo-server-sdk';
import type { FastifyBaseLogger } from 'fastify';
import { db } from './supabase';
import { isWebPushToken, sendWebPush, webPushEnabled } from './webpush';
import { fcmEnabled, isFcmToken, sendFcm } from './fcm';
import { apnsEnabled, isApnsToken, sendApns } from './apns';
import { audienceOf, pushTitle, pushUrl } from './pushContent';
import { langueDe, localiserNotif, type Langue } from './notifI18n';

const expo = new Expo({ useFcmV1: true });

/** Notifications couvertes par le réglage « Confirmations » des Réglages client. */

/** Au-delà, un échec passager n'est plus retenté : la notification reste dans l'application. */
export const PUSH_MAX_ATTEMPTS = 3;

/** Ce qu'il est advenu d'une notification poussée (colonne `notifications.push_outcome`). */
export type PushOutcome = 'sent' | 'no_device' | 'opted_out' | 'failed';

interface PendingNotification {
  id: string;
  user_id: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  type: string;
  booking_id: string | null;
  push_attempts: number;
}

/** Identifiants des deux applications (Android `applicationId`, iPhone bundle = `apns-topic`). */
export const CLIENT_APP_ID = 'dz.salondz.app';
export const PRO_APP_ID = 'pro.salondz.app';

/**
 * SÉPARATION STRICTE DES NOTIFICATIONS (16 nov. 2026, demande du propriétaire) : un appareil de
 * l'application PRO ne reçoit que pour un compte pro, un appareil de l'application CLIENT que pour
 * un compte client. Un jeton sans application (navigateur, ancienne application Expo) suit le
 * compte. Appliqué à l'inscription d'un jeton (`POST /me/push-tokens`) ET à chaque envoi : un vieux
 * jeton enregistré avant cette règle ne peut plus rien recevoir de l'autre côté.
 */
export function appMatchesRole(appId: string | null | undefined, role: string | null | undefined): boolean {
  if (appId === PRO_APP_ID) return role === 'pro';
  // Salon DZ (dz.salondz.app) sert aussi les professionnels depuis le 10 déc. 2026 ; Salon DZ Pro reste pro seulement.
  if (appId === CLIENT_APP_ID) return true;
  return true;
}

/**
 * Le BON appareil pour ce compte (4 déc. 2026, demande du propriétaire : « une personne peut avoir
 * l'application pro ET l'application client sur le même téléphone ») : `appMatchesRole`, et un
 * appareil de TÉLÉPHONE (Android, iPhone) qui ne dit pas de quelle application il vient n'est jamais
 * servi — on ne devine pas dans quelle application une notification atterrirait.
 */
export function appareilPourRole(t: { app_id: string | null; platform?: string | null }, role: string | null | undefined): boolean {
  if ((t.platform === 'ios' || t.platform === 'android') && !t.app_id) return false;
  return appMatchesRole(t.app_id, role);
}

/**
 * Retire des jetons morts, UN PAR UN par égalité exacte (20 nov. 2026). Un abonnement NAVIGATEUR est un
 * texte JSON (guillemets, virgules, deux-points) : dans un filtre `in.(…)` il ne correspondait jamais,
 * et les abonnements périmés restaient en base, relancés à chaque notification. `eq` compare la valeur
 * telle quelle, quelle que soit sa forme.
 */
async function retirerJetons(log: FastifyBaseLogger, tokens: string[]): Promise<number> {
  let n = 0;
  for (const token of [...new Set(tokens)]) {
    const del = await db.from('push_tokens').delete().eq('token', token);
    if (del.error) log.warn({ err: del.error }, 'push : retrait d’un jeton mort impossible');
    else n++;
  }
  return n;
}

/** Notifications envoyées en même temps par un lot : dix sockets suffisent, et un appareil lent n'attend personne. */
const ENVOIS_PARALLELES = 10;

async function parLots<T>(liste: T[], faire: (x: T) => Promise<void>): Promise<void> {
  const file = [...liste];
  await Promise.all(
    Array.from({ length: Math.min(ENVOIS_PARALLELES, file.length) }, async () => {
      for (let x = file.shift(); x !== undefined; x = file.shift()) await faire(x);
    }),
  );
}

/**
 * ENVOIS INTERROMPUS (24 déc. 2026) : `pushed_at` est réservé AVANT l'envoi ; un serveur arrêté entre les
 * deux laissait la notification « poussée » sans que rien ne soit parti, pour toujours. Réservée depuis
 * plus de 5 min sans issue (`push_outcome`) = interrompue : elle repart, en comptant l'essai perdu.
 */
export async function remettreEnFile(log: FastifyBaseLogger): Promise<number> {
  const il = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  const res = await db
    .from('notifications')
    .select('id, push_attempts')
    .is('push_outcome', null)
    .lt('pushed_at', il(5))
    .gte('created_at', il(6 * 60))
    .lt('push_attempts', PUSH_MAX_ATTEMPTS)
    .limit(200);
  if (res.error) throw res.error;
  const lignes = (res.data ?? []) as { id: string; push_attempts: number }[];
  await parLots(lignes, async (n) => {
    const up = await db.from('notifications').update({ pushed_at: null, push_attempts: n.push_attempts + 1 }).eq('id', n.id).is('push_outcome', null);
    if (up.error) log.warn({ err: up.error, id: n.id }, 'push : remise en file impossible');
  });
  if (lignes.length) log.warn({ n: lignes.length }, 'push : envois interrompus remis en file');
  return lignes.length;
}

/** Rôle de chaque destinataire, pour `appMatchesRole`. */
async function rolesOf(userIds: string[]): Promise<Map<string, string>> {
  const res = await db.from('profiles').select('id, role').in('id', userIds);
  if (res.error) throw res.error;
  return new Map((res.data ?? []).map((p) => [p.id as string, p.role as string]));
}

/** Rôle et langue (`profiles.locale`) de chaque destinataire : la notification part dans SA langue. */
async function destinataires(userIds: string[]): Promise<{ roles: Map<string, string>; langues: Map<string, Langue> }> {
  const res = await db.from('profiles').select('id, role, locale').in('id', userIds);
  if (res.error) throw res.error;
  const lignes = res.data ?? [];
  return {
    roles: new Map(lignes.map((p) => [p.id as string, p.role as string])),
    langues: new Map(lignes.map((p) => [p.id as string, langueDe(p.locale)])),
  };
}

interface DeviceToken {
  user_id: string;
  token: string;
  /** Application qui a enregistré le jeton : sert de `apns-topic` (voir migration 0051). */
  app_id: string | null;
  platform?: string | null;
  /** Navigateur qui s'est abonné (début du user-agent) : distingue un ordinateur d'un téléphone. */
  device_name: string | null;
  /** Session de connexion qui a inscrit l'appareil (migration 0069) ; null = inscription antérieure. */
  session_id?: string | null;
}

/**
 * APPAREIL DÉCONNECTÉ = PLUS AUCUNE NOTIFICATION (2 déc. 2026, demande du propriétaire). Chaque
 * appareil est lié à la session qui l'a inscrit ; se déconnecter supprime cette session chez
 * Supabase. Même si le retrait du jeton n'a pas pu partir au moment de la déconnexion (réseau coupé,
 * application fermée), l'appareil est écarté ici puis retiré. Rend les jetons à garder.
 * Une erreur de lecture ne bloque jamais l'envoi : on garde alors tout.
 */
async function sansSessionsFermees<T extends { token: string; session_id?: string | null }>(tokens: T[]): Promise<T[]> {
  const ids = [...new Set(tokens.map((t) => t.session_id).filter((x): x is string => !!x))];
  if (!ids.length) return tokens;
  const res = await db.rpc('push_sessions_alive', { p_ids: ids });
  if (res.error) return tokens;
  const vivantes = new Set(((res.data ?? []) as (string | { push_sessions_alive: string })[]).map((x) => (typeof x === 'string' ? x : x.push_sessions_alive)));
  const morts = tokens.filter((t) => t.session_id && !vivantes.has(t.session_id));
  if (morts.length) await db.from('push_tokens').delete().in('token', morts.map((t) => t.token));
  return tokens.filter((t) => !t.session_id || vivantes.has(t.session_id));
}

/**
 * Abonnement d'un navigateur de TÉLÉPHONE ? (29 oct. 2026) — c'est la seule exclusion qui compte.
 * La règle « l'application, jamais en double par le navigateur » visait le même téléphone : le
 * navigateur du téléphone ET l'application installée dessus. Elle était appliquée à TOUT navigateur,
 * si bien qu'un professionnel qui avait l'application ne recevait RIEN sur son ordinateur, alors que
 * l'écran lui disait les notifications actives. Un ordinateur est un autre appareil : il reçoit.
 * Sans user-agent connu, on suppose un téléphone (comportement d'avant, prudent).
 */
export function isMobileBrowser(deviceName: string | null): boolean {
  if (!deviceName) return true;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(deviceName);
}

/**
 * RÉSERVE un lot de notifications à pousser, et les rend. La réservation et la lecture sont UNE
 * SEULE instruction (`update … where pushed_at is null returning …`) : deux envois qui se
 * chevauchent — l'appel qui suit une réservation, le cron, la liste d'attente — ne peuvent plus
 * lire les mêmes lignes. C'est ce qui faisait partir la même notification deux fois.
 *
 * Exportée pour le test : deux réservations en parallèle doivent se partager les lignes sans
 * jamais en rendre une aux deux.
 */
export async function claimPendingPush(bookingId?: string, limit = 200): Promise<PendingNotification[]> {
  let ids = db
    .from('notifications')
    .select('id')
    .is('pushed_at', null)
    .lt('push_attempts', PUSH_MAX_ATTEMPTS)
    .order('created_at', { ascending: true })
    .limit(limit);
  if (bookingId) ids = ids.eq('booking_id', bookingId);
  const candidates = await ids;
  if (candidates.error) throw candidates.error;
  if (!candidates.data?.length) return [];

  const claimed = await db
    .from('notifications')
    .update({ pushed_at: new Date().toISOString() })
    .in(
      'id',
      candidates.data.map((n) => n.id as string),
    )
    .is('pushed_at', null)
    .select('id, user_id, title, body, data, type, booking_id, push_attempts');
  if (claimed.error) throw claimed.error;
  return (claimed.data ?? []) as unknown as PendingNotification[];
}

/**
 * Envoie les notifications non poussées (pushed_at null).
 *
 * Création, acceptation, réception sont trois choses : la ligne existe (création) ; `push_outcome`
 * dit si un fournisseur l'a ACCEPTÉE (`sent`) ; sa lecture (`read_at`) est la seule preuve qu'elle
 * a été vue. Un échec passager (panne réseau, fournisseur indisponible) remet la notification en
 * attente, jusqu'à PUSH_MAX_ATTEMPTS fois ; un jeton définitivement mort est retiré de la base.
 *
 * `bookingId` limite aux notifications d'une réservation (appel juste après une mutation).
 * Retourne le nombre d'envois acceptés par un fournisseur.
 */
export async function dispatchPendingPush(log: FastifyBaseLogger, bookingId?: string): Promise<number> {
  const pending = await claimPendingPush(bookingId);
  if (pending.length === 0) return 0;

  const userIds = [...new Set(pending.map((n) => n.user_id))];

  // Les confirmations sont TOUJOURS poussées (17 nov. 2026, demande du propriétaire : ne rien
  // rater) : le réglage « Confirmations » du client n'existe plus, `notify_confirmations` est ignoré.

  const lireAppareils = (cols: string) => db.from('push_tokens').select(cols).in('user_id', userIds);
  // Trois lectures indépendantes, ensemble : le professionnel est prévenu deux allers-retours plus tôt.
  const [appareilsLus, { roles, langues }, nonLues] = await Promise.all([
    lireAppareils('user_id, token, platform, app_id, device_name, session_id'),
    destinataires(userIds),
    db.from('notifications').select('user_id').in('user_id', userIds).is('read_at', null),
  ]);
  let { data: tokensBruts, error: tErr } = appareilsLus;
  // Base sans `session_id` (migration 0069 pas encore appliquée) : on lit sans.
  if (tErr && /session_id/.test(tErr.message ?? '')) ({ data: tokensBruts, error: tErr } = await lireAppareils('user_id, token, platform, app_id, device_name'));
  if (tErr) throw tErr;
  // Jamais vers l'application de l'autre côté (voir `appMatchesRole`).
  const appareils = (tokensBruts ?? []) as unknown as DeviceToken[];
  // Un appareil de l'AUTRE application inscrit sur ce compte (inscription d'avant la règle du 16 nov.)
  // ne recevra jamais rien : il est retiré, pas seulement ignoré. Seulement quand le rôle est connu.
  const etrangers = appareils.filter((t) => roles.has(t.user_id) && !appareilPourRole(t, roles.get(t.user_id))).map((t) => t.token);
  if (etrangers.length) {
    const n = await retirerJetons(log, etrangers);
    log.warn({ retires: n }, 'push : appareils de l’autre application retirés');
  }
  const tokens = await sansSessionsFermees(appareils.filter((t) => appareilPourRole(t, roles.get(t.user_id))));

  // Quatre canaux, quatre protocoles, reconnus à la FORME du jeton : Expo (ancienne application),
  // APNs (iPhone), Firebase (Android), Web Push (navigateur). L'ORDRE des tests compte — un jeton
  // APNs doit être reconnu AVANT Firebase, qui accepte « tout le reste ». Un jeton d'aucune de ces
  // formes est ignoré plutôt que de faire échouer le lot entier.
  const expoByUser = new Map<string, string[]>();
  const apnsByUser = new Map<string, DeviceToken[]>();
  const fcmByUser = new Map<string, string[]>();
  const webByUser = new Map<string, DeviceToken[]>();
  const add = <T>(map: Map<string, T[]>, key: string, value: T) => {
    const list = map.get(key) ?? [];
    list.push(value);
    map.set(key, list);
  };
  for (const t of (tokens ?? []) as DeviceToken[]) {
    if (Expo.isExpoPushToken(t.token)) add(expoByUser, t.user_id, t.token);
    else if (apnsEnabled && isApnsToken(t.token)) add(apnsByUser, t.user_id, t);
    else if (fcmEnabled && isFcmToken(t.token)) add(fcmByUser, t.user_id, t.token);
    else if (webPushEnabled && isWebPushToken(t.token)) add(webByUser, t.user_id, t);
  }

  /**
   * BADGE DE L'ICÔNE : le nombre de notifications non lues, par personne. Recalculé à chaque
   * envoi et posé sur la notification elle-même — c'est le système qui l'affiche sur l'icône.
   * Il redescend tout seul quand la personne les ouvre, la lecture posant `read_at`.
   */
  const badges = new Map<string, number>();
  {
    if (nonLues.error) log.warn({ err: nonLues.error }, 'badge: comptage impossible');
    for (const r of nonLues.data ?? []) badges.set(r.user_id as string, (badges.get(r.user_id as string) ?? 0) + 1);
  }

  /** Le contenu POUSSÉ d'une notification : titre avec emoji, destination, badge. */
  const pousse = (n: PendingNotification) => {
    const audience = audienceOf(n.data, roles.get(n.user_id));
    const url = pushUrl(n, audience);
    const l = localiserNotif(n, langues.get(n.user_id) ?? 'fr');
    return {
      title: pushTitle(n.type, audience, l.title, n.data),
      body: l.body,
      badge: badges.get(n.user_id) ?? 0,
      // `app` : l'application DESTINATAIRE (4 déc. 2026). Ouverte par erreur dans l'autre application
      // du même téléphone, celle-ci passe la main à la bonne (`nativePush.ts`).
      data: { ...n.data, type: n.type, notificationId: n.id, app: roles.get(n.user_id) === 'pro' ? 'pro' : 'client', ...(url ? { url } : {}) },
    };
  };

  /** Par notification : combien d'envois acceptés, et combien ont échoué de façon PASSAGÈRE. */
  const accepted = new Map<string, number>();
  const transient = new Map<string, number>();
  const lastError = new Map<string, string>();
  const count = (map: Map<string, number>, id: string) => map.set(id, (map.get(id) ?? 0) + 1);
  const invalidTokens: string[] = [];

  // Ancienne application Expo : un lot par fournisseur.
  const messages: (ExpoPushMessage & { notificationId: string })[] = [];
  for (const n of pending) {
    const p = pousse(n);
    for (const to of expoByUser.get(n.user_id) ?? []) {
      messages.push({ to, title: p.title, body: p.body, data: p.data, badge: p.badge, sound: 'default', channelId: 'bookings', priority: 'high', notificationId: n.id });
    }
  }
  for (const chunk of expo.chunkPushNotifications(messages)) {
    try {
      const tickets: ExpoPushTicket[] = await expo.sendPushNotificationsAsync(chunk);
      tickets.forEach((ticket, i) => {
        const m = chunk[i] as (typeof messages)[number] | undefined;
        if (!m) return;
        if (ticket.status === 'ok') return count(accepted, m.notificationId);
        log.warn({ to: m.to, details: ticket.details, message: ticket.message }, 'push ticket error');
        if (ticket.details?.error === 'DeviceNotRegistered' && typeof m.to === 'string') invalidTokens.push(m.to);
        else {
          count(transient, m.notificationId);
          lastError.set(m.notificationId, `expo:${ticket.details?.error ?? 'error'}`);
        }
      });
    } catch (err) {
      log.error({ err }, 'expo push chunk failed');
      for (const m of chunk as typeof messages) {
        count(transient, m.notificationId);
        lastError.set(m.notificationId, 'expo:network');
      }
    }
  }

  /**
   * Un envoi direct (Apple, Firebase, navigateur). `true` = accepté ; `false` = jeton mort, à retirer ;
   * une exception = panne passagère, la notification sera retentée. Jamais une exception ne fait
   * tomber le lot : les autres personnes doivent recevoir la leur.
   */
  const envoyer = async (n: PendingNotification, token: string, send: () => Promise<boolean>, canal: string) => {
    try {
      if (await send()) count(accepted, n.id);
      else invalidTokens.push(token);
    } catch (err) {
      log.error({ err, canal }, 'push : envoi impossible');
      count(transient, n.id);
      lastError.set(n.id, `${canal}:${err instanceof Error ? err.message.slice(0, 80) : 'error'}`);
    }
  };

  // iPhone (Capacitor → APNs). Un iPhone et un Android ne sont JAMAIS le même appareil : quelqu'un
  // qui a les deux doit être prévenu sur les deux, ce canal ne s'exclut donc pas avec Firebase.
  // Le `apns-topic` est celui de l'application qui a enregistré le jeton (grand public ou pro).
  await parLots(pending, async (n) => {
    if (expoByUser.has(n.user_id)) return;
    const p = pousse(n);
    for (const t of apnsByUser.get(n.user_id) ?? []) {
      await envoyer(n, t.token, () => sendApns(log, { token: t.token, topic: t.app_id ?? undefined, title: p.title, body: p.body, badge: p.badge, data: p.data }), 'apns');
    }
  });

  // Application mobile (Capacitor → Firebase) : même règle de priorité que le reste, une seule
  // notification par personne. Elle passe avant le navigateur, qui ne sert qu'à qui n'a pas l'application.
  await parLots(pending, async (n) => {
    if (expoByUser.has(n.user_id)) return;
    const p = pousse(n);
    for (const token of fcmByUser.get(n.user_id) ?? []) {
      await envoyer(n, token, () => sendFcm(log, { token, title: p.title, body: p.body, badge: p.badge, data: p.data }), 'fcm');
    }
  });

  // Navigateurs : un envoi par abonnement, les abonnements morts sont supprimés. Une personne qui a
  // l'application mobile est prévenue par elle, pas en double par le navigateur ; le navigateur ne sert
  // qu'à qui n'a pas l'application (un jeton mobile mort est retiré au tour précédent, le navigateur prend le relais).
  await parLots(pending, async (n) => {
    const aLApplication = expoByUser.has(n.user_id) || apnsByUser.has(n.user_id) || fcmByUser.has(n.user_id);
    const p = pousse(n);
    for (const { token, device_name } of webByUser.get(n.user_id) ?? []) {
      // Le navigateur du TÉLÉPHONE se tait quand l'application est là ; celui de l'ordinateur, jamais.
      if (aLApplication && isMobileBrowser(device_name)) continue;
      const r = await sendWebPush(log, token, { title: p.title, body: p.body, data: p.data });
      if (r === 'sent') count(accepted, n.id);
      else if (r === 'gone') invalidTokens.push(token);
      else {
        count(transient, n.id);
        lastError.set(n.id, 'webpush:failed');
      }
    }
  });

  if (invalidTokens.length) {
    const n = await retirerJetons(log, invalidTokens);
    log.info({ n }, 'push : jetons morts retirés');
  }

  // Issue de chaque notification. Un échec PASSAGER sans aucun envoi accepté remet la ligne en
  // attente (pushed_at à null) : le cron la reprendra, jusqu'à PUSH_MAX_ATTEMPTS fois.
  let sent = 0;
  const now = new Date().toISOString();
  await parLots(pending, async (n) => {
    const ok = accepted.get(n.id) ?? 0;
    const ko = transient.get(n.id) ?? 0;
    sent += ok;
    const attempts = n.push_attempts + 1;
    let outcome: PushOutcome;
    if (ok > 0) outcome = 'sent';
    else if (ko > 0) outcome = 'failed';
    else outcome = 'no_device';
    const retry = outcome === 'failed' && attempts < PUSH_MAX_ATTEMPTS;
    const upd = await db
      .from('notifications')
      .update({
        pushed_at: retry ? null : now,
        push_attempts: attempts,
        push_outcome: outcome,
        push_error: outcome === 'failed' ? (lastError.get(n.id) ?? null) : null,
      })
      .eq('id', n.id);
    if (upd.error) log.warn({ err: upd.error, id: n.id }, 'push : issue non enregistrée');
  });

  return sent;
}

/** Fire-and-forget après une mutation de réservation (ne bloque pas la réponse HTTP). */
export function pushAfterBooking(log: FastifyBaseLogger, bookingId: string): void {
  dispatchPendingPush(log, bookingId).catch((err) => log.error({ err, bookingId }, 'push dispatch failed'));
  // Carte Wallet de la cliente chez ce salon (prochain rendez-vous, tampons) : jamais bloquant.
  void import('./wallet').then((m) => m.walletAfterBooking(log, bookingId)).catch((err) => log.warn({ err, bookingId }, 'wallet'));
}

/**
 * NOTIFICATION DE TEST (29 oct. 2026) : « Envoyer un test » dans les réglages. Elle part vers TOUS
 * les appareils du compte, sans règle d'exclusion — on vérifie chaque canal, pas la politique
 * d'envoi — et ne laisse aucune trace dans le centre de notifications. Rend, par appareil, ce que
 * le fournisseur a répondu : c'est ce qui permet de dire « reçu par le navigateur, refusé par
 * l'iPhone » au lieu d'un « ça ne marche pas » sans prise.
 */
export interface TestPushResult {
  devices: { platform: string; device: string | null; outcome: 'sent' | 'gone' | 'failed' | 'disabled' }[];
}

export async function sendTestPush(log: FastifyBaseLogger, userId: string): Promise<TestPushResult> {
  const lire = (cols: string) => db.from('push_tokens').select(cols).eq('user_id', userId);
  let { data: bruts, error } = await lire('token, platform, app_id, device_name, session_id');
  if (error && /session_id/.test(error.message ?? '')) ({ data: bruts, error } = await lire('token, platform, app_id, device_name'));
  if (error) throw error;
  const role = (await rolesOf([userId])).get(userId);
  const data = await sansSessionsFermees(((bruts ?? []) as unknown as { token: string; platform: string; app_id: string | null; session_id?: string | null }[]).filter((t) => appareilPourRole(t, role)));
  const payload = {
    title: '🔔 Salon DZ',
    body: 'Notification de test : tout fonctionne sur cet appareil.',
    data: { type: 'test', url: role === 'pro' ? '/pro' : '/notifications' },
  };
  const devices: TestPushResult['devices'] = [];
  const gone: string[] = [];
  for (const t of (data ?? []) as { token: string; platform: string; app_id: string | null; device_name: string | null }[]) {
    let outcome: TestPushResult['devices'][number]['outcome'] = 'failed';
    try {
      if (Expo.isExpoPushToken(t.token)) {
        const [ticket] = await expo.sendPushNotificationsAsync([{ to: t.token, ...payload, sound: 'default', channelId: 'bookings' }]);
        outcome = ticket?.status === 'ok' ? 'sent' : 'failed';
      } else if (isApnsToken(t.token)) {
        outcome = !apnsEnabled ? 'disabled' : (await sendApns(log, { token: t.token, topic: t.app_id ?? undefined, ...payload, badge: 0 })) ? 'sent' : 'gone';
      } else if (isFcmToken(t.token)) {
        outcome = !fcmEnabled ? 'disabled' : (await sendFcm(log, { token: t.token, ...payload, badge: 0 })) ? 'sent' : 'gone';
      } else if (isWebPushToken(t.token)) {
        outcome = !webPushEnabled ? 'disabled' : await sendWebPush(log, t.token, payload);
      }
    } catch (err) {
      log.warn({ err, platform: t.platform }, 'push de test : échec');
      outcome = 'failed';
    }
    if (outcome === 'gone') gone.push(t.token);
    devices.push({ platform: t.platform, device: t.device_name, outcome });
  }
  if (gone.length) await retirerJetons(log, gone);
  return { devices };
}
