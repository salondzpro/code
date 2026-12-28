import { expirePlans, remindTrials } from '../lib/plans';
import { timingSafeEqual } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { config } from '../config';
import { db } from '../lib/supabase';
import { enLots } from '../lib/parLots';
import { unauthorized, unwrap } from '../lib/errors';
import { dispatchPendingPush, remettreEnFile } from '../lib/push';
import { runDueCampaigns } from '../lib/campaigns';
import { runDailyRecaps } from '../lib/dailyRecap';
import { CLIENT_REMINDER_MINUTES, NOTIFICATION_MAX_AGE_DAYS, NOTIFICATION_READ_TTL_DAYS, PENDING_REMINDER_HOURS, PENDING_REQUEST_TTL_HOURS, PENDING_SHORT_NOTICE_HOURS, PENDING_SHORT_REMINDER_MINUTES, PRO_REMINDER_LEAD_MINUTES, REVIEW_REMINDER_HOURS, REVIEW_REMINDER_MAX_HOURS, reviewReminderHour } from '@salondz/constants';
import { notifySlotFreed } from '../lib/waitlist';
import { purgeAudience } from '../lib/audience';
import { purgerPhotos } from '../lib/referencePhoto';
import { purgerSupprimes } from '../lib/comptesSupprimes';
import { nudgeProsWithoutSalon, runGrowthWatch } from '../lib/growth';
import { envoyerEvenementsMeta } from '../lib/metaEvenements';
import { runMoteur } from '../lib/moteur';
import { relancerApresExpiration } from '../lib/moteur/demandes';
import { bilanHebdoPros } from '../lib/moteur/marketing';

/**
 * Tâches périodiques, appelées par pg_cron → pg_net (toutes les 15 min) ou manuellement :
 *   curl -X POST -H "Authorization: Bearer $INTERNAL_CRON_TOKEN" $API/internal/cron/tick
 */
const internalRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', async (req) => {
    const auth = req.headers.authorization ?? '';
    const given = Buffer.from(auth.startsWith('Bearer ') ? auth.slice(7).trim() : '');
    const expected = Buffer.from(config.INTERNAL_CRON_TOKEN);
    // Comparaison en temps constant : pas d'indice sur la longueur ni sur le préfixe correct.
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw unauthorized('Jeton interne invalide');
  });

  // Un seul tick à la fois par instance : deux ticks qui se chevauchent enverraient deux rappels.
  let ticking = false;
  app.post('/cron/tick', { config: { rateLimit: false } }, async (req) => {
    if (ticking) return { skipped: true };
    ticking = true;
    try {
      // LES NOTIFICATIONS D'ABORD (24 déc. 2026) : elles attendaient la fin de toutes les étapes, et une
      // seule étape en erreur les retenait jusqu'au passage suivant, dix minutes plus tard.
      await remettreEnFile(req.log).catch((err) => req.log.error({ err }, 'cron: envois interrompus'));
      await dispatchPendingPush(req.log).catch((err) => req.log.error({ err }, 'cron: envois en attente'));
      return await tick(req.log);
    } finally {
      ticking = false;
    }
  });

  /**
   * RÉSERVER PUIS NOTIFIER (24 déc. 2026), lot par lot : la colonne est posée d'abord, sous condition qu'elle
   * soit encore vide, et seules les lignes ainsi gagnées sont notifiées. L'ordre inverse envoyait les rappels
   * puis échouait à les marquer (liste trop longue) : ils seraient repartis à chaque passage du cron.
   * Notification refusée par la base : la ligne est rendue, le passage suivant la reprend.
   */
  async function reserverPuisNotifier<T extends { id: string }>(dus: T[], colonne: string, notif: (b: T) => Record<string, unknown> | null): Promise<number> {
    let n = 0;
    for (const lot of enLots(dus)) {
      const pris = await db.from('bookings').update({ [colonne]: new Date().toISOString() }).in('id', lot.map((b) => b.id)).is(colonne, null).select('id');
      const gagnes = new Set((unwrap(pris) as { id: string }[]).map((b) => b.id));
      const lignes = lot.filter((b) => gagnes.has(b.id)).map(notif).filter((x) => x !== null);
      if (!lignes.length) continue;
      const ins = await db.from('notifications').insert(lignes);
      if (ins.error) {
        await db.from('bookings').update({ [colonne]: null }).in('id', [...gagnes]);
        throw ins.error;
      }
      n += lignes.length;
    }
    return n;
  }

  /** Les deux rappels du client : délai visé, colonne qui dit « celui-ci est parti », et son titre. */
  const CLIENT_REMINDERS = [
    { minutes: CLIENT_REMINDER_MINUTES[0], colonne: 'reminder_1h_sent_at', titre: 'Rappel : rendez-vous dans 1 h' },
    { minutes: CLIENT_REMINDER_MINUTES[1], colonne: 'reminder_30m_sent_at', titre: 'Rappel : rendez-vous dans 30 min' },
  ] as const;

  async function tick(log: FastifyRequest['log']) {
    const req = { log };
    const now = Date.now();

    /**
     * 1) Rappels du CLIENT : une heure avant, puis trente minutes avant.
     *
     * Ils partaient la veille et deux heures avant. Un rappel la veille arrive trop tôt pour changer
     * la journée, et deux heures avant on est déjà engagé ailleurs ; une heure puis trente minutes,
     * c'est là qu'il sert encore à partir à temps ou à prévenir le salon.
     *
     * Les deux passages sont le MÊME travail à un délai près — ils étaient écrits deux fois, et la
     * moindre correction devait être faite aux deux endroits. La fenêtre va de 5 min avant à 10 min
     * après l'heure visée : le cron bat toutes les 10 minutes, aucun rendez-vous ne peut la
     * traverser sans être vu, et un tick sauté ne fait rien manquer.
     *
     * Les rappels sont TOUJOURS envoyés (17 nov. 2026, demande du propriétaire) : le réglage
     * « Rappels de rendez-vous » n'existe plus, `reminders_enabled` est ignoré.
     */
    // Une étape en erreur se journalise et laisse passer les suivantes : un rappel refusé par la base arrêtait
    // aussi l'expiration des demandes, les purges et le battement de cœur.
    const erreurs: string[] = [];
    const etape = async (nom: string, f: () => Promise<void>) => {
      try {
        await f();
      } catch (err) {
        erreurs.push(nom);
        log.error({ err, etape: nom }, 'cron: étape en erreur');
      }
    };
    const envoyes: Record<string, number> = {};
    let rappelsPro = 0;
    let relancesAvis = 0;
    let completed: { id: string }[] = [];
    let expired: { id: string; salon_id: string; staff_id: string | null; service_id: string | null; starts_at: string; ends_at: string }[] = [];
    await etape('rappels client', async () => {
      for (const rappel of CLIENT_REMINDERS) {
        const res = await db
          .from('bookings')
          .select('id, client_id, service_name, starts_at, salons(name)')
          .eq('status', 'confirmed')
          .is(rappel.colonne, null)
          .not('client_id', 'is', null)
          .gte('starts_at', new Date(now + (rappel.minutes - 5) * 60_000).toISOString())
          .lt('starts_at', new Date(now + (rappel.minutes + 10) * 60_000).toISOString())
          .limit(500);
        const dus = unwrap(res) as unknown as { id: string; client_id: string; service_name: string; starts_at: string; salons: { name: string } | null }[];
        envoyes[rappel.colonne] = await reserverPuisNotifier(dus, rappel.colonne, (b) => ({
          user_id: b.client_id,
          type: 'booking_reminder',
          title: rappel.titre,
          body: `${b.salons?.name ?? 'Votre salon'} · ${b.service_name} · ${fmtWhen(b.starts_at)}`,
          data: { bookingId: b.id },
          booking_id: b.id,
        }));
      }
    });

    // 1c) Rappel au PROFESSIONNEL : une notification PRO_REMINDER_LEAD_MINUTES avant chaque rendez-vous
    //     confirmé, envoyée au propriétaire du salon. Fenêtre de 20 à 70 min avant le début : on ne rate
    //     rien si un tick a sauté, et on n'envoie jamais un rappel pour un rendez-vous déjà imminent.
    //     Un rendez-vous pris peu avant l'heure du rappel (le pro vient d'être prévenu par la réservation
    //     elle-même) est marqué traité sans rien envoyer. Pas d'interrupteur : le réglage « Rappels » est
    //     celui du CLIENT, et un professionnel n'a aucun écran pour le rallumer.
    await etape('rappels pro', async () => {
      const remProRes = await db
        .from('bookings')
        .select('id, client_name, service_name, starts_at, created_at, salons(owner_id)')
        .eq('status', 'confirmed')
        .is('reminder_pro_sent_at', null)
        .gte('starts_at', new Date(now + 20 * 60_000).toISOString())
        .lt('starts_at', new Date(now + (PRO_REMINDER_LEAD_MINUTES + 10) * 60_000).toISOString())
        .limit(500);
      const dueForPro = unwrap(remProRes) as unknown as { id: string; client_name: string; service_name: string; starts_at: string; created_at: string; salons: { owner_id: string } | null }[];
      const proCutoff = (PRO_REMINDER_LEAD_MINUTES + 15) * 60_000;
      // Pris trop peu avant l'heure du rappel : marqué, sans notification.
      rappelsPro = await reserverPuisNotifier(dueForPro, 'reminder_pro_sent_at', (b) =>
        b.salons?.owner_id && new Date(b.starts_at).getTime() - new Date(b.created_at).getTime() > proCutoff
          ? {
              user_id: b.salons.owner_id,
              type: 'booking_reminder',
              title: 'Rendez-vous dans 1 h',
              body: `${b.client_name} · ${b.service_name} · à ${fmtTime(b.starts_at)}`,
              // `audience: 'pro'` : le type est partagé avec le rappel client, l'application s'en sert pour
              // ouvrir la fiche côté professionnel.
              data: { bookingId: b.id, audience: 'pro', url: `/pro/rendez-vous/${b.id}` },
              booking_id: b.id,
            }
          : null,
      );
    });

    // 2) Clôture automatique des RDV confirmés terminés depuis > 3 h
    await etape('clôture', async () => {
      const doneRes = await db
        .from('bookings')
        .update({ status: 'completed' })
        .eq('status', 'confirmed')
        .lt('ends_at', new Date(now - 3 * 3_600_000).toISOString())
        .select('id');
      completed = unwrap(doneRes) as { id: string }[];
    });

    // 2 bis) Avis : UNE relance, REVIEW_REMINDER_HOURS après la visite, à qui n'a pas noté (27 déc. 2026).
    //        Déjà noté : marqué traité, sans notification. Aucun avis n'est jamais écrit à sa place.
    await etape('relance avis', async () => {
      if (!reviewReminderHour(now)) return;
      const res = await db
        .from('bookings')
        .select('id, client_id, service_name, salons(name), reviews(id)')
        .eq('status', 'completed')
        .is('review_reminder_sent_at', null)
        .not('client_id', 'is', null)
        .gte('ends_at', new Date(now - REVIEW_REMINDER_MAX_HOURS * 3_600_000).toISOString())
        .lt('ends_at', new Date(now - REVIEW_REMINDER_HOURS * 3_600_000).toISOString())
        .limit(500);
      const dus = unwrap(res) as unknown as { id: string; client_id: string; service_name: string; salons: { name: string } | null; reviews: { id: string }[] | { id: string } | null }[];
      relancesAvis = await reserverPuisNotifier(dus, 'review_reminder_sent_at', (b) =>
        (Array.isArray(b.reviews) ? b.reviews.length > 0 : !!b.reviews)
          ? null
          : {
              user_id: b.client_id,
              type: 'booking_completed',
              title: 'Comment était votre rendez-vous ?',
              body: `${b.salons?.name ?? 'Votre salon'} · ${b.service_name}`,
              data: { bookingId: b.id, kind: 'review_reminder', url: `/rendez-vous/${b.id}/noter` },
              booking_id: b.id,
            },
      );
    });

    // 3a) Relance du professionnel : une demande attend sa réponse depuis PENDING_REMINDER_HOURS et le
    //     rendez-vous n'est pas passé. Une seule relance par demande. Demande de DERNIÈRE MINUTE (rendez-vous
    //     à moins de PENDING_SHORT_NOTICE_HOURS de la demande) : relance dès PENDING_SHORT_REMINDER_MINUTES,
    //     sinon elle expirait à l'heure du rendez-vous sans que le pro ait été relancé (10 déc. 2026).
    await etape('relance des demandes', async () => {
      const remindRes = await db
        .from('bookings')
        .select('id, client_name, service_name, starts_at, created_at, salons(owner_id, name)')
        .eq('status', 'pending')
        .is('pro_reminded_at', null)
        // Versement pas encore envoyé : c'est la cliente qui doit agir, relancer le salon n'a pas de sens.
        .or('deposit_status.is.null,deposit_status.neq.awaiting')
        .lt('created_at', new Date(now - PENDING_SHORT_REMINDER_MINUTES * 60_000).toISOString())
        .gt('starts_at', new Date(now).toISOString())
        .limit(200);
      const toNudge = (
        unwrap(remindRes) as unknown as { id: string; client_name: string; service_name: string; starts_at: string; created_at: string; salons: { owner_id: string; name: string } | null }[]
      ).filter((b) => {
        const cree = new Date(b.created_at).getTime();
        const derniereMinute = new Date(b.starts_at).getTime() - cree <= PENDING_SHORT_NOTICE_HOURS * 3_600_000;
        return derniereMinute || cree < now - PENDING_REMINDER_HOURS * 3_600_000;
    });
    await reserverPuisNotifier(toNudge, 'pro_reminded_at', (b) =>
      b.salons?.owner_id
        ? {
            user_id: b.salons.owner_id,
            type: 'request_pending',
            title: 'Une demande attend votre réponse',
            body: `${b.client_name} · ${b.service_name} · ${fmtWhen(b.starts_at)} · le créneau reste bloqué jusqu'à votre réponse`,
            data: { bookingId: b.id, url: `/pro/rendez-vous/${b.id}` },
            booking_id: b.id,
          }
        : null,
    );
    });

    // 3b) Demandes (validation manuelle) jamais traitées : expirées une fois l'heure passée OU au bout
    //     de PENDING_REQUEST_TTL_HOURS sans réponse, pour ne pas geler le créneau ; le trigger prévient
    //     le client, et le créneau libéré est proposé à la liste d'attente.
    await etape('expiration des demandes', async () => {
      const expiredRes = await db
        .from('bookings')
        .update({
          status: 'cancelled',
          cancelled_at: new Date().toISOString(),
          cancelled_by: 'system',
          cancellation_reason: 'Demande non confirmée à temps',
        })
        .eq('status', 'pending')
        .or(`starts_at.lt.${new Date(now).toISOString()},created_at.lt.${new Date(now - PENDING_REQUEST_TTL_HOURS * 3_600_000).toISOString()}`)
        .select('id, salon_id, staff_id, service_id, starts_at, ends_at');
      expired = unwrap(expiredRes) as typeof expired;
      for (const b of expired) await notifySlotFreed(log, { salonId: b.salon_id, staffId: b.staff_id, startsAt: b.starts_at, endsAt: b.ends_at, serviceId: b.service_id, excludeBookingId: b.id });
      // Le pro apprend qu'une cliente est partie sans réponse, et comment l'éviter (11 déc. 2026, `lib/moteur/demandes.ts`).
      if (expired.length) await relancerApresExpiration(log, expired).catch((err) => log.error({ err }, 'cron: relance après expiration'));
    });

    // 3 bis) Abonnements échus → Gratuit, et ses limites appliquées (versement, fidélité, promotions).
    const plansExpired = await expirePlans().catch((err) => {
      log.error({ err }, 'abonnements échus');
      return 0;
    });

    // 3 bis) Essais offerts : rappel 7 jours puis 1 jour avant la fin (6 déc. 2026).
    await remindTrials().catch((err) => log.error({ err }, 'rappels essai offert'));

    // 3 bis) Campagnes de notifications arrivées à échéance (programmées, répétées) — 25 nov. 2026.
    const campaigns = await runDueCampaigns(req.log).catch((err) => {
      req.log.error({ err }, 'cron: campagnes');
      return 0;
    });

    // 3 ter) Bilan du soir des professionnels, 2 h après leur fermeture (26 nov. 2026, `lib/dailyRecap.ts`).
    const recaps = await runDailyRecaps(req.log).catch((err) => {
      req.log.error({ err }, 'cron: bilan du soir');
      return 0;
    });
    if (recaps) req.log.info({ recaps }, 'cron: bilans du soir créés');

    // 3 quater) Croissance (9 déc. 2026, `lib/growth.ts`) : relance des pros inscrits sans salon,
    //   puis le bilan quotidien des 24 h et ses anomalies aux administrateurs.
    const relances = await nudgeProsWithoutSalon(req.log).catch((err) => {
      req.log.error({ err }, 'cron: relance des pros sans salon');
      return 0;
    });
    if (relances) req.log.info({ relances }, 'cron: pros sans salon relancés');
    await runGrowthWatch(req.log).catch((err) => req.log.error({ err }, 'cron: veille du parcours'));
    // Conversions envoyées à Meta (21 déc. 2026, `lib/metaEvenements.ts`) : éteint sans META_DATASET_ID.
    const meta = await envoyerEvenementsMeta(req.log).catch((err) => {
      req.log.error({ err }, 'cron: événements Meta');
      return 0;
    });
    if (meta) req.log.info({ meta }, 'cron: événements envoyés à Meta');

    // 3 quinquies) MOTEUR DE CROISSANCE (10 déc. 2026, `lib/moteur`) : attribution, signaux des salons,
    //   puis décisions (une fois par heure au plus). Par défaut en OMBRE : rien n'est envoyé tant que le
    //   propriétaire n'a pas passé une politique en réel dans /admin/moteur.
    const moteur = await runMoteur(req.log).catch((err) => {
      req.log.error({ err }, 'cron: moteur de croissance');
      return null;
    });
    if (moteur && !moteur.saute) req.log.info({ moteur }, 'cron: moteur de croissance');
    // Bilan du dimanche aux pros : ce que les relances leur ont ramené (marketing ciblé, 11 déc. 2026).
    await bilanHebdoPros(req.log).catch((err) => req.log.error({ err }, 'cron: bilan marketing des pros'));
    // Cartes Wallet : décor des fêtes allumé ou éteint sur toutes les cartes au changement de saison (11 déc. 2026).
    await import('../lib/wallet').then((m) => m.walletSaison(req.log)).catch((err) => req.log.error({ err }, 'cron: saison des cartes Wallet'));
    // Flyers : scans rapprochés des pros inscrites ensuite (27 déc. 2026, `lib/flyers.ts`).
    await import('../lib/flyers').then((m) => m.attribuerFlyers()).catch((err) => req.log.error({ err }, 'cron: rattachement des flyers'));

    // 4) Push en attente (rattrape aussi les notifs créées hors API)
    const pushed = await dispatchPendingPush(req.log).catch((err) => {
      req.log.error({ err }, 'cron: envois en attente');
      return 0;
    });

    // 5) Purge des notifications : une notification est une information du moment, pas une
    //    archive. Lue depuis plus de NOTIFICATION_READ_TTL_DAYS jours → supprimée ; non lue
    //    mais vieille de plus de NOTIFICATION_MAX_AGE_DAYS jours → supprimée quand même. La
    //    table ne grossit jamais sans fin, et la liste reste celle des derniers jours.
    const purgedRead = await db
      .from('notifications')
      .delete({ count: 'exact' })
      .lt('read_at', new Date(now - NOTIFICATION_READ_TTL_DAYS * 86_400_000).toISOString());
    if (purgedRead.error) throw purgedRead.error;
    const purgedOld = await db
      .from('notifications')
      .delete({ count: 'exact' })
      .lt('created_at', new Date(now - NOTIFICATION_MAX_AGE_DAYS * 86_400_000).toISOString());
    if (purgedOld.error) throw purgedOld.error;
    const purged = (purgedRead.count ?? 0) + (purgedOld.count ?? 0);

    // Clés d'idempotence : elles ne servent qu'au temps des reprises d'un réseau capricieux.
    // 24 h couvrent très largement ; au-delà, la table ne ferait que grossir.
    const purgedKeys = await db
      .from('idempotency_keys')
      .delete({ count: 'exact' })
      .lt('created_at', new Date(Date.now() - 24 * 3600_000).toISOString());
    if (purgedKeys.error) throw purgedKeys.error;

    // Clés des réservations (0091) : au-delà de 7 jours, plus aucun téléphone ne rejoue la demande.
    const purgedRequests = await db.from('booking_requests').delete().lt('created_at', new Date(Date.now() - 7 * 86_400_000).toISOString());
    if (purgedRequests.error) req.log.error({ err: purgedRequests.error }, 'purge booking_requests');

    // Journal des tentatives de réservation (bouclier, migration 0067) : 30 jours suffisent au moteur de fraude.
    const purgedAttempts = await db.from('booking_attempts').delete().lt('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString());
    if (purgedAttempts.error) req.log.error({ err: purgedAttempts.error }, 'purge booking_attempts');

    // Mesure d'audience (migration 0072) : 180 jours, pas plus.
    await purgeAudience().catch((err) => req.log.error({ err }, 'purge site_events'));
    // Photos d'exemple : effacées 90 jours après le rendez-vous (annoncé dans la confidentialité).
    await purgerPhotos().catch((err) => req.log.error({ err }, 'purge photos d’exemple'));
    // Fiches des comptes supprimés : 2 ans au plus (loi 18-07, annoncé dans la politique de confidentialité).
    await purgerSupprimes().catch((err) => req.log.error({ err }, 'purge deleted_accounts'));

    // Battement de cœur : le tableau de bord d'administration lit cette clé pour dire si la
    // machine tourne. Écriture volontairement non bloquante — un tic réussi ne doit pas échouer
    // parce qu'un réglage n'a pas pu s'enregistrer.
    const beat = await db
      .from('app_settings')
      .upsert({ key: 'cron_last_tick', value: new Date(now).toISOString(), updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (beat.error) req.log.warn({ err: beat.error }, 'cron heartbeat');

    return { reminders1h: envoyes.reminder_1h_sent_at ?? 0, reminders30m: envoyes.reminder_30m_sent_at ?? 0, proReminders: rappelsPro, reviewReminders: relancesAvis, autoCompleted: completed.length, expired: expired.length, pushed, purged, purgedKeys: purgedKeys.count ?? 0, plansExpired, campaigns, erreurs };
  }
};

function fmtTime(iso: string): string {
  return new Intl.DateTimeFormat('fr-DZ', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Algiers' }).format(new Date(iso));
}

function fmtWhen(iso: string): string {
  return new Intl.DateTimeFormat('fr-DZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Algiers' }).format(new Date(iso));
}

export default internalRoutes;
