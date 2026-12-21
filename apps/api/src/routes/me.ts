import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { langueDe, localiserNotif } from '../lib/notifI18n';
import { z } from 'zod';
import {
  chooseRoleSchema,
  importContactsSchema,
  renameContactSchema,
  registerPushTokenSchema,
  updateProfileSchema,
  uuid,
} from '@salondz/validation';
import type { BookingStanding, MeStats, Notification, Profile, SalonSummary, UserContact } from '@salondz/types';
import { checkPromo, clientCards, clientProgress } from '../lib/loyalty';
import { clientCredits } from '../lib/promos';
import { planSync, type ExistingContact } from '../lib/contactsSync';
import { db } from '../lib/supabase';
import { PRO_APP_ID, appMatchesRole, sendTestPush } from '../lib/push';
import { readLabelSettings } from '../lib/labelSettings';
import { camelize, snakeize } from '../lib/mappers';
import { badRequest, unwrap, conflict, notFound } from '../lib/errors';
import { loadOwnedSalon, noAccount } from '../plugins/auth';
import { attachNextSlots } from '../lib/availability';
import { notifierFavori } from '../lib/favoriteNotif';
import { eraseClientAccount, eraseProAccount } from '../lib/moderation';
import { clientStanding } from '../lib/standing';
import { ecrireSuggestions, enregistrerIntention, lireSuggestions } from '../lib/moteur';
import { offresActives } from '../lib/moteur/marketing';
import {
  CANCEL_ABUSE_WINDOW_DAYS,
  NO_SHOW_ABUSE_MAX,
  NO_SHOW_ABUSE_WINDOW_DAYS,
  SHOW_SALON_CONTACT_TO_CLIENTS, SLOT_ALERT_MAX_PER_CLIENT, callingCodeOf } from '@salondz/constants';

const PROFILE_COLS =
  'id, role, full_name, phone, avatar_url, gender, locale, market, reminders_enabled, notify_confirmations, created_at, suspended_at, suspended_reason';

const meRoutes: FastifyPluginAsyncZod = async (app) => {
  /**
   * Routes communes (profil, notifications, appareils) : tout compte. Routes de CLIENT (situation
   * de réservation, compteurs, favoris, alertes de créneau) : jamais un compte pro (16 nov. 2026).
   */
  const CLIENT_SEULEMENT = /\/me\/(booking-standing|stats|favorites|slot-alerts|loyalty|promo|intention|suggestions|offres)/;
  app.addHook('preHandler', async (req, reply) => {
    if (CLIENT_SEULEMENT.test(req.routeOptions.url ?? '')) return app.requireClientRole(req, reply);
    return app.requireProfile(req, reply);
  });

  /**
   * SUGGESTIONS PERSONNALISÉES (11 déc. 2026, loi 18-07) : la cliente accepte (par défaut) ou refuse les
   * messages du moteur de croissance (retour au bon moment, créneau d'un favori, alternative). Les
   * notifications de SES rendez-vous ne dépendent pas de ce réglage.
   */
  app.get('/me/suggestions', async (req) => ({ enabled: await lireSuggestions(req.user!.id) }));
  /** Offres ciblées encore valables (marketing ciblé) : l'écran « Confirmer » dit ce qui sera déduit. */
  app.get('/me/offres', async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return { items: await offresActives(req.user!.id) };
  });
  app.put('/me/suggestions', { schema: { body: z.object({ enabled: z.boolean() }) } }, async (req) => ({
    enabled: await ecrireSuggestions(req.user!.id, req.body.enabled),
  }));

  /**
   * INTENTION DE RÉSERVATION (10 déc. 2026, moteur de croissance) : la cliente connectée est arrivée
   * sur « Confirmer ». Une ligne par personne et par salon (la plus récente), purgée après 7 jours ;
   * le moteur relance seulement si aucune réservation ne suit (politique `panier`). Toujours 204,
   * jamais bloquant : l'écran n'attend pas cette réponse.
   */
  app.post(
    '/me/intention',
    {
      config: { rateLimit: { max: 30, timeWindow: '10 minutes' } },
      schema: {
        body: z.object({
          salonId: uuid,
          serviceIds: z.array(uuid).max(5).default([]),
          startsAt: z.string().datetime({ offset: true }).nullish(),
        }),
      },
    },
    async (req, reply) => {
      await enregistrerIntention(req.user!.id, req.body.salonId, req.body.serviceIds, req.body.startsAt ?? null).catch((err) =>
        req.log.warn({ err }, 'intention non enregistrée'),
      );
      return reply.code(204).send();
    },
  );

  /**
   * Situation de réservation chez un salon : suspension anti-abus (annulations / absences) ou blocage par ce salon.
   * Sert à griser « Réserver » et à afficher la raison en haut AVANT toute tentative (même règles que POST /bookings).
   */
  app.get(
    '/me/booking-standing/:salonId',
    { schema: { params: z.object({ salonId: uuid }) } },
    async (req, reply) => {
      const uid = req.user!.id;
      const phone = req.profile!.phone;
      const [standing, blocked] = await Promise.all([
        clientStanding({ id: uid, phone }),
        db
          .from('blocked_clients')
          .select('id')
          .eq('salon_id', req.params.salonId)
          .or(`client_id.eq.${uid}${phone ? `,phone.eq.${phone}` : ''}`)
          .limit(1),
      ]);
      if (blocked.error) throw blocked.error;
      const isBlocked = (blocked.data ?? []).length > 0;
      let message: string | null = null;
      if (isBlocked)
        message = "Ce salon n'accepte pas vos réservations en ligne. Contactez-le directement.";
      else if (standing.suspendedUntil) {
        // `hourCycle` explicite : selon l'ICU, fr-DZ affiche « 04:31 PM » — on veut « 16:31 ».
        const when = new Intl.DateTimeFormat('fr-FR', {
          hourCycle: 'h23',
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'Africa/Algiers',
        }).format(new Date(standing.suspendedUntil));
        const why =
          standing.noShows >= NO_SHOW_ABUSE_MAX
            ? `${standing.noShows} absences signalées en ${NO_SHOW_ABUSE_WINDOW_DAYS} jours`
            : `${standing.cancellations} annulations en ${CANCEL_ABUSE_WINDOW_DAYS} jours`;
        message = `Réservation en ligne suspendue jusqu'au ${when} (${why}).${SHOW_SALON_CONTACT_TO_CLIENTS ? ' Vous pouvez appeler le salon.' : ''}`;
      }
      reply.header('Cache-Control', 'private, no-store');
      const out: BookingStanding = {
        ...standing,
        blocked: isBlocked,
        canBook: message === null,
        message,
      };
      return out;
    },
  );

  /** Profil + raccourci vers le salon (pour router après connexion). */
  app.get('/me', async (req, reply) => {
    const [salon, standing] = await Promise.all([
      loadOwnedSalon(req.user!.id),
      req.profile!.role === 'client' ? clientStanding({ id: req.user!.id, phone: req.profile!.phone }) : Promise.resolve(null),
    ]);
    // La suspension d'un salon n'est pas une colonne comme les autres : elle ne voyage pas dans
    // l'objet `Salon` (qui sert aussi la fiche publique), et on la lit donc à part. Le pro doit la
    // voir et en lire le MOTIF — une plateforme qui coupe sans dire pourquoi n'est pas un
    // partenaire.
    const suspension = salon
      ? await db
          .from('salons')
          .select('suspended_at, suspension_level, suspended_reason')
          .eq('id', salon.id)
          .maybeSingle()
      : null;
    const susp = (suspension?.data ?? null) as
      | { suspended_at: string | null; suspension_level: 'frozen' | 'hidden' | null; suspended_reason: string | null }
      | null;
    reply.header('Cache-Control', 'private, no-store');
    return {
      profile: req.profile!,
      salon: salon
        ? {
            id: salon.id,
            slug: salon.slug,
            name: salon.name,
            isPublished: salon.isPublished,
            suspendedAt: susp?.suspended_at ?? null,
            suspensionLevel: susp?.suspension_level ?? null,
            suspendedReason: susp?.suspended_reason ?? null,
          }
        : null,
      standing,
    };
  });

  app.patch('/me', { schema: { body: updateProfileSchema } }, async (req) => {
    // Un numéro vérifié par OTP (présent dans le jeton) reste la référence : il ne se modifie pas ici.
    const { phone, ...rest } = req.body;
    const body = req.user!.phone ? rest : req.body;
    if (Object.keys(body).length === 0) return req.profile!;
    // CRÉDIT EN COURS (18 nov. 2026) : identité gelée (nom, numéro, genre, photo) tant qu'un solde reste
    // dû à un salon — contre les impayés et l'escroquerie. Langue et préférences restent libres ; l'e-mail
    // et le mot de passe passent par l'authentification, jamais par ici.
    const identite = (['fullName', 'phone', 'gender', 'avatarUrl'] as const).some(
      (k) => k in body && (body as Record<string, unknown>)[k] !== (req.profile as unknown as Record<string, unknown>)[k],
    );
    if (identite && req.profile!.role === 'client' && (await clientCredits(req.user!.id, req.profile!.phone ?? null)).some((c) => c.balance > 0)) {
      throw conflict('CREDIT_LOCKED', 'Un crédit est en cours chez un salon : vos informations ne peuvent pas changer avant son règlement.');
    }
    // Le numéro identifie la personne dans les règles anti-abus et les fiches des salons : une fois un
    // rendez-vous pris, il ne se change plus librement (support). Avant, il reste modifiable.
    if (phone && phone !== req.profile!.phone && req.profile!.phone) {
      const taken = await db.from('bookings').select('id', { count: 'exact', head: true }).eq('client_id', req.user!.id);
      if (taken.error) throw taken.error;
      if ((taken.count ?? 0) > 0)
        throw conflict('PHONE_LOCKED', 'Votre numéro est lié à vos rendez-vous : écrivez à support@salondz.com pour le modifier.');
    }
    const res = await db
      .from('profiles')
      .update(snakeize(body))
      .eq('id', req.user!.id)
      .select(PROFILE_COLS)
      .single();
    return camelize<Profile>(unwrap(res));
  });

  /**
   * LE RÔLE D'UN COMPTE EST DÉFINITIF (16 nov. 2026, séparation stricte) : posé à l'inscription par
   * le portail emprunté, il ne change plus. Cette route ne sert plus qu'à reconfirmer le même rôle.
   */
  app.post('/me/role', { schema: { body: chooseRoleSchema } }, async (req) => {
    if (req.body.role !== req.profile!.role) throw noAccount(req.body.role === 'pro' ? 'pro' : 'client');
    const res = await db
      .from('profiles')
      .update({ role: req.body.role })
      .eq('id', req.user!.id)
      .select(PROFILE_COLS)
      .single();
    return camelize<Profile>(unwrap(res));
  });

  // ---- Push tokens ----
  app.post('/me/push-tokens', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } }, schema: { body: registerPushTokenSchema } }, async (req, reply) => {
    // Un appareil de l'application PRO n'inscrit qu'un compte pro, et l'application CLIENT qu'un
    // compte client (16 nov. 2026) : aucune notification ne peut atterrir dans l'autre application.
    if (!appMatchesRole(req.body.appId ?? null, req.profile!.role))
      throw noAccount(req.body.appId === PRO_APP_ID ? 'pro' : 'client');
    // Un téléphone dit TOUJOURS de quelle application il vient (4 déc. 2026) : sans cela, impossible de
    // garantir que la notification arrive dans la bonne application quand les deux sont installées.
    if ((req.body.platform === 'ios' || req.body.platform === 'android') && !req.body.appId)
      throw badRequest('APP_ID_REQUIRED', 'Application inconnue : mettez à jour Salon DZ.');
    const ligne = {
      user_id: req.user!.id,
      token: req.body.token,
      platform: req.body.platform,
      device_name: req.body.deviceName ?? null,
      // Application qui enregistre (grand public ou pro) : sur iPhone, c'est le `apns-topic`.
      app_id: req.body.appId ?? null,
      // Lié à la SESSION qui l'inscrit (2 déc. 2026) : session fermée = plus rien vers cet appareil.
      session_id: req.user!.sessionId,
      last_seen_at: new Date().toISOString(),
    };
    // Même jeton, autre compte (changement de compte sur le même téléphone) : la ligne passe au
    // nouveau compte, l'ancien ne reçoit plus rien ici.
    let res = await db.from('push_tokens').upsert(ligne, { onConflict: 'token' }).select('id').single();
    // Base sans la colonne `session_id` (migration 0069 pas encore appliquée) : on inscrit sans elle.
    if (res.error && /session_id/.test(res.error.message ?? '')) {
      const { session_id: _s, ...sans } = ligne;
      res = await db.from('push_tokens').upsert(sans, { onConflict: 'token' }).select('id').single();
    }
    unwrap(res);
    // Un compte CLIENT ne reçoit jamais dans Salon DZ Pro : un vieux jeton de l'application pro encore
    // rattaché à lui est retiré. Un compte PRO, lui, reçoit aussi dans Salon DZ (`appMatchesRole`,
    // 10 déc. 2026) : jusqu'au 21 déc. 2026 cette ligne supprimait, pour un pro, le jeton Salon DZ
    // qu'elle venait d'enregistrer — inscription « réussie » (204), aucun appareil en base.
    if (req.profile!.role !== 'pro') await db.from('push_tokens').delete().eq('user_id', req.user!.id).eq('app_id', PRO_APP_ID);
    reply.status(204);
    return null;
  });

  /**
   * Où ce compte reçoit-il ses notifications ? `app` = appareils de l'application mobile (Android,
   * iPhone), `web` = navigateurs. Le serveur pousse vers l'application quand elle existe, SINON vers
   * le navigateur, jamais les deux (`lib/push.ts`) : un compte qui a l'application n'a donc rien à
   * activer dans son navigateur, et le site ne doit pas le lui demander.
   */
  app.get('/me/push-devices', async (req, reply) => {
    const res = await db.from('push_tokens').select('platform').eq('user_id', req.user!.id);
    const rows = (unwrap(res) ?? []) as { platform: string }[];
    reply.header('Cache-Control', 'private, no-store');
    return {
      app: rows.filter((r) => r.platform === 'android' || r.platform === 'ios').length,
      web: rows.filter((r) => r.platform === 'web').length,
    };
  });

  // Modèles d'étiquettes à imprimer proposés par la plateforme (choisis par l'administration).
  app.get('/me/label-settings', async (_req, reply) => {
    reply.header('Cache-Control', 'private, max-age=60');
    return readLabelSettings();
  });

  // Notification de test vers tous les appareils du compte (`lib/push.ts`, `sendTestPush`).
  app.post('/me/push-test', { config: { rateLimit: { max: 6, timeWindow: '10 minutes' } } }, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return sendTestPush(req.log, req.user!.id);
  });

  app.delete(
    '/me/push-tokens/:token',
    { schema: { params: z.object({ token: z.string().min(1) }) } },
    async (req, reply) => {
      await db
        .from('push_tokens')
        .delete()
        .eq('user_id', req.user!.id)
        .eq('token', req.params.token);
      reply.status(204);
      return null;
    },
  );

  // ---- Notifications ----
  app.get(
    '/me/notifications',
    {
      schema: {
        querystring: z.object({
          cursor: z.coerce.number().int().min(0).default(0),
          limit: z.coerce.number().int().min(1).max(50).default(30),
        }),
      },
    },
    async (req, reply) => {
      const { cursor, limit } = req.query;
      const [listRes, unreadRes] = await Promise.all([
        db
          .from('notifications')
          .select('id, user_id, type, title, body, data, booking_id, read_at, created_at')
          .eq('user_id', req.user!.id)
          .order('created_at', { ascending: false })
          .range(cursor, cursor + limit - 1),
        db
          .from('notifications')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', req.user!.id)
          .is('read_at', null),
      ]);
      // Dans la langue de la personne (27 nov. 2026, `lib/notifI18n.ts`) ; en français, rien ne change.
      const loc = await db.from('profiles').select('locale').eq('id', req.user!.id).maybeSingle();
      const langue = langueDe(loc.data?.locale);
      const items = camelize<Notification[]>(unwrap(listRes)).map((n) => localiserNotif(n as Notification & { body: string | null }, langue));
      reply.header('Cache-Control', 'private, no-store');
      return {
        items,
        nextCursor: items.length === limit ? String(cursor + limit) : null,
        unreadCount: unreadRes.count ?? 0,
      };
    },
  );

  /**
   * Marquer lues : une liste précise (`ids`, ce que la personne a sous les yeux), celles d'UN
   * rendez-vous (`bookingId`, quand elle ouvre sa fiche), ou toutes. Idempotent — une notification
   * déjà lue garde sa première date de lecture. Le compteur ne redescend que de ce qui est
   * RÉELLEMENT lu : voir une liste n'est pas traiter un rendez-vous, qui garde son propre état.
   */
  app.post(
    '/me/notifications/read',
    { schema: { body: z.object({ ids: z.array(uuid).max(200).optional(), bookingId: uuid.optional() }) } },
    async (req, reply) => {
      let q = db
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('user_id', req.user!.id)
        .is('read_at', null);
      if (req.body.ids?.length) q = q.in('id', req.body.ids);
      if (req.body.bookingId) q = q.eq('booking_id', req.body.bookingId);
      const { error } = await q;
      if (error) throw error;
      reply.status(204);
      return null;
    },
  );

  /**
   * VIDER SA BOÎTE (28 oct. 2026, demande du propriétaire) : un professionnel reçoit beaucoup de
   * notifications et veut repartir d'une liste propre. `scope: 'read'` efface celles déjà lues (les
   * nouvelles restent), `'all'` efface tout. Une notification n'est pas une archive (le cron les
   * purge de toute façon) : rien à conserver. Effacer une notification non lue retire aussi le
   * « pas encore vu » qu'elle portait (pastilles Agenda et Réservations) : c'est le choix fait.
   * POST et non DELETE : un corps de DELETE se perd chez certains intermédiaires.
   */
  app.post(
    '/me/notifications/clear',
    { schema: { body: z.object({ scope: z.enum(['read', 'all']).default('read') }) } },
    async (req) => {
      let q = db.from('notifications').delete({ count: 'exact' }).eq('user_id', req.user!.id);
      if (req.body.scope === 'read') q = q.not('read_at', 'is', null);
      const { error, count } = await q;
      if (error) throw error;
      return { deleted: count ?? 0 };
    },
  );

  // ---- Favoris ----
  /** Compteurs du profil (réservations, favoris, avis donnés) : trois COUNT, aucune liste chargée. */
  app.get('/me/stats', async (req, reply) => {
    const uid = req.user!.id;
    const [b, f, r] = await Promise.all([
      db
        .from('bookings')
        .select('id', { count: 'exact', head: true })
        .eq('client_id', uid)
        .neq('status', 'cancelled'),
      db.from('favorites').select('salon_id', { count: 'exact', head: true }).eq('user_id', uid),
      db.from('reviews').select('id', { count: 'exact', head: true }).eq('client_id', uid),
    ]);
    if (b.error) throw b.error;
    if (f.error) throw f.error;
    if (r.error) throw r.error;
    reply.header('Cache-Control', 'private, no-store');
    return {
      bookings: b.count ?? 0,
      favorites: f.count ?? 0,
      reviews: r.count ?? 0,
    } satisfies MeStats;
  });

  app.get('/me/favorites', async (req, reply) => {
    const res = await db
      .from('favorites')
      .select(
        'salon_id, salons!inner(id, slug, name, city, zone, wilaya_code, cover_url, logo_url, gender_target, rating_avg, rating_count, is_visible, salon_categories(category_id))',
      )
      .eq('user_id', req.user!.id)
      .order('created_at', { ascending: false });
    const rows = unwrap(res) as unknown as {
      salons: Record<string, unknown> & {
        salon_categories: { category_id: string }[];
        is_visible: boolean;
      };
    }[];
    const items: SalonSummary[] = rows
      .filter((r) => r.salons.is_visible)
      .map((r) => {
        const { salon_categories, is_visible: _v, ...rest } = r.salons;
        const s =
          camelize<
            Omit<
              SalonSummary,
              | 'categoryIds'
              | 'minPriceDa'
              | 'topServices'
              | 'nextSlots'
              | 'nextAvailable'
              | 'isOpenNow'
            >
          >(rest);
        return {
          ...s,
          ratingAvg: Number(s.ratingAvg),
          categoryIds: salon_categories.map((c) => c.category_id),
          minPriceDa: null,
          topServices: [],
          nextSlots: [],
          nextAvailable: null as SalonSummary['nextAvailable'],
          photoUrls: [],
          isOpenNow: false,
        };
      });
    // Prochaines disponibilités (même calcul que la marketplace, un seul appel).
    await attachNextSlots(items, req.log);
    reply.header('Cache-Control', 'private, no-store');
    return { items };
  });

  app.put(
    '/me/favorites/:salonId',
    { schema: { params: z.object({ salonId: uuid }) } },
    async (req, reply) => {
      const uid = req.user!.id;
      const salonId = req.params.salonId;
      // `ignoreDuplicates` : une ligne rendue = un favori NOUVEAU (un second toucher ne rend rien).
      const { data, error } = await db
        .from('favorites')
        .upsert({ user_id: uid, salon_id: salonId }, { onConflict: 'user_id,salon_id', ignoreDuplicates: true })
        .select('salon_id');
      if (error) throw error;
      // Le pro l'apprend (`lib/favoriteNotif.ts`), sans faire attendre la cliente.
      if (data && data.length > 0) {
        void notifierFavori(req.log, uid, salonId).catch((err) => req.log.error({ err, salonId }, 'notification de favori'));
      }
      reply.status(204);
      return null;
    },
  );

  app.delete(
    '/me/favorites/:salonId',
    { schema: { params: z.object({ salonId: uuid }) } },
    async (req, reply) => {
      await db
        .from('favorites')
        .delete()
        .eq('user_id', req.user!.id)
        .eq('salon_id', req.params.salonId);
      reply.status(204);
      return null;
    },
  );

  // ---- Carnet « Mes contacts » (privé au compte, client ET pro) ----
  /**
   * CARNET PERSONNEL (6 déc. 2026, demande du propriétaire) : rangé sous le compte pour se retrouver
   * d'un appareil à l'autre. Visible SEULEMENT par le titulaire — aucune route d'administration ne lit
   * `user_contacts`, et la RLS (migration 0071) ne laisse lire que ses propres lignes. Pas dans
   * `CLIENT_SEULEMENT` : un professionnel a aussi son carnet (ses clientes).
   */
  app.get('/me/contacts', async (req, reply) => {
    const res = await db
      .from('user_contacts')
      .select('id, display_name, custom_name, phones, emails, source, imported_at, created_at')
      .eq('user_id', req.user!.id)
      .order('display_name', { ascending: true });
    reply.header('Cache-Control', 'private, no-store');
    return { items: camelize<UserContact[]>(unwrap(res) ?? []) };
  });

  /**
   * SYNCHRONISE le carnet avec le répertoire (`mode`, voir `importContactsSchema`). Le nom et les numéros
   * du téléphone sont gardés TELS QUELS ; les contacts déjà connus sont retrouvés par leur numéro (clé
   * de comparaison internationale, `lib/contactsSync.ts`) : ils gardent leur identifiant et le nom choisi
   * dans l'application, et un numéro écrit autrement ne crée pas de doublon. L'indicatif de repli pour
   * un numéro sans indicatif est celui du numéro du compte, jamais +213 d'office.
   */
  app.put('/me/contacts', { schema: { body: importContactsSchema } }, async (req, reply) => {
    const uid = req.user!.id;
    const now = new Date().toISOString();
    const prof = await db.from('profiles').select('phone').eq('id', uid).maybeSingle();
    const cc = callingCodeOf(prof.data?.phone as string | null | undefined) ?? '213';
    const cur = await db.from('user_contacts').select('id, display_name, phones, source').eq('user_id', uid);
    if (cur.error) throw cur.error;
    const plan = planSync((cur.data ?? []) as ExistingContact[], req.body.contacts, req.body.mode, cc);

    const chunks = <T>(xs: T[], n: number): T[][] => {
      const out: T[][] = [];
      for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
      return out;
    };
    // Ajouts et mises à jour d'abord, retraits ensuite : une panne en route laisse un carnet trop plein, jamais vidé.
    for (const part of chunks(plan.insert, 500)) {
      const ins = await db.from('user_contacts').insert(
        part.map((c) => ({ user_id: uid, display_name: c.name, phones: c.phones, emails: c.emails, source: c.source, imported_at: now })),
      );
      if (ins.error) throw ins.error;
    }
    for (const part of chunks(plan.update, 500)) {
      const up = await db.from('user_contacts').upsert(
        part.map((c) => ({ id: c.id, user_id: uid, display_name: c.display_name, phones: c.phones, emails: c.emails, source: c.source, imported_at: now })),
        { onConflict: 'id' },
      );
      if (up.error) throw up.error;
    }
    for (const part of chunks(plan.remove, 100)) {
      const del = await db.from('user_contacts').delete().eq('user_id', uid).in('id', part);
      if (del.error) throw del.error;
    }
    reply.header('Cache-Control', 'private, no-store');
    return { count: plan.insert.length + plan.update.length, added: plan.insert.length, removed: plan.remove.length };
  });

  /** Renomme un contact DANS Salon DZ (le répertoire du téléphone n'est jamais modifié). */
  app.patch(
    '/me/contacts/:id',
    { schema: { params: z.object({ id: uuid }), body: renameContactSchema } },
    async (req, reply) => {
      const name = req.body.customName?.trim() || null;
      const up = await db
        .from('user_contacts')
        .update({ custom_name: name })
        .eq('user_id', req.user!.id)
        .eq('id', req.params.id)
        .select('id');
      if (up.error) throw up.error;
      if (!up.data?.length) throw notFound('Contact');
      reply.status(204);
      return null;
    },
  );

  /** Vider son carnet (« Supprimer mon carnet »). */
  app.delete('/me/contacts', async (req, reply) => {
    const res = await db.from('user_contacts').delete().eq('user_id', req.user!.id);
    if (res.error) throw res.error;
    reply.status(204);
    return null;
  });

  // ---- Données personnelles : export et effacement ----

  /** Tout ce que Salon DZ conserve sur ce compte, en JSON (droit d'accès et de portabilité). */
  app.get('/me/export', async (req, reply) => {
    const uid = req.user!.id;
    const [bookings, reviews, favorites, contacts, suggestions, intentions] = await Promise.all([
      db.from('bookings').select('id, salon_id, service_name, starts_at, ends_at, status, price_da, client_name, client_phone, notes, created_at').or(`client_id.eq.${uid},booked_by.eq.${uid}`).order('starts_at', { ascending: false }),
      db.from('reviews').select('id, salon_id, booking_id, rating, comment, created_at').eq('client_id', uid),
      // `favorites` est rattachée par `user_id` (0001), pas `client_id` : la colonne n'existe pas, et
      // cet export répondait 500 depuis toujours — aucun test ne le couvrait, il en a un désormais.
      db.from('favorites').select('salon_id, created_at').eq('user_id', uid),
      // Carnet « Mes contacts » (migration 0071) : donnée du compte, donc dans l'export.
      db.from('user_contacts').select('display_name, custom_name, phones, emails, source, imported_at').eq('user_id', uid),
      // Moteur de croissance (migrations 0078-0079) : messages décidés pour ce compte et réservations commencées.
      db.from('growth_decisions').select('created_at, policy, mode, sent_at, opened_at, booked_at, outcome').eq('user_id', uid).order('created_at', { ascending: false }).limit(500),
      db.from('growth_intents').select('salon_id, service_ids, starts_at, created_at').eq('user_id', uid),
    ]);
    if (bookings.error) throw bookings.error;
    if (reviews.error) throw reviews.error;
    if (favorites.error) throw favorites.error;
    if (contacts.error) throw contacts.error;
    reply.header('Cache-Control', 'private, no-store');
    reply.header('Content-Disposition', 'attachment; filename="salondz-mes-donnees.json"');
    return {
      exportedAt: new Date().toISOString(),
      account: { id: uid, email: req.user!.email ?? null },
      profile: req.profile!,
      bookings: camelize(bookings.data ?? []),
      reviews: camelize(reviews.data ?? []),
      favorites: camelize(favorites.data ?? []),
      contacts: camelize(contacts.data ?? []),
      suggestions: camelize(suggestions.data ?? []),
      reservationsCommencees: camelize(intentions.data ?? []),
    };
  });

  /**
   * Effacement du compte (droit à l'effacement, exigence des boutiques d'applications). Les rendez-vous
   * passés restent dans l'historique des salons mais anonymisés ; tout le reste est supprimé, puis le
   * compte d'authentification lui-même. Un professionnel doit d'abord fermer son salon (support).
   */
  app.delete('/me', async (req, reply) => {
    // Même effacement que celui déclenché par l'administration à la demande du titulaire :
    // une seule implémentation, dans `lib/moderation.ts`. Un professionnel ferme son salon EN MÊME
    // TEMPS (`withSalon`) : ses clients à venir sont prévenus, et la confirmation le dit à l'écran.
    //
    // Le corps est lu À LA MAIN, sans schéma : un client supprime son compte SANS corps, et un schéma
    // (même `.optional()`) répond 400 à une requête DELETE vide — c'est ce qui avait cassé la
    // suppression d'un compte client le temps d'un déploiement.
    const body = z.object({ withSalon: z.boolean().optional() }).safeParse(req.body ?? {});
    // Crédit en cours chez un salon : le compte ne se supprime pas avant le règlement.
    if (req.profile!.role === 'client' && (await clientCredits(req.user!.id, req.profile!.phone ?? null)).some((c) => c.balance > 0)) {
      throw conflict('CREDIT_OPEN', 'Un crédit est en cours chez un salon : le compte pourra être supprimé une fois réglé.');
    }
    if (body.success && body.data.withSalon) await eraseProAccount(req.log, req.user!.id, { via: 'titulaire', req });
    else await eraseClientAccount(req.log, req.user!.id, { via: 'titulaire', req });
    reply.status(204);
    return null;
  });

  // ---- Alertes « prévenez-moi si un créneau se libère » ----

  /** Crédits en cours chez les salons (Mon compte ; gel des informations). */
  app.get('/me/credits', async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return clientCredits(req.user!.id, req.profile!.phone ?? null);
  });

  /** Fidélité : toutes mes cartes (« Ma fidélité »). */
  app.get('/me/loyalty', async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return clientCards(req.user!.id);
  });
  /** Fidélité : ma carte chez un salon (page du salon, « Confirmer »). `null` si pas de programme. */
  app.get('/me/loyalty/:salonId', { schema: { params: z.object({ salonId: uuid }) } }, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return clientProgress(req.params.salonId, req.user!.id);
  });

  /** Code promo d'un salon : valable pour moi ? (avant de réserver) */
  app.get('/me/promo/:salonId', { schema: { params: z.object({ salonId: uuid }), querystring: z.object({ code: z.string().trim().max(20) }) } }, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return checkPromo(req.params.salonId, req.query.code, req.user!.id);
  });

  app.get('/me/slot-alerts', { schema: { querystring: z.object({ salonId: uuid.optional() }) } }, async (req, reply) => {
    let q = db.from('slot_alerts').select('id, salon_id, service_id, day, created_at').eq('client_id', req.user!.id).is('notified_at', null).gte('day', new Date().toISOString().slice(0, 10)).order('day');
    if (req.query.salonId) q = q.eq('salon_id', req.query.salonId);
    const res = await q;
    if (res.error) throw res.error;
    reply.header('Cache-Control', 'private, no-store');
    return { items: camelize(res.data ?? []) as { id: string; salonId: string; serviceId: string | null; day: string; createdAt: string }[] };
  });

  app.post(
    '/me/slot-alerts',
    { schema: { body: z.object({ salonId: uuid, day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), serviceId: uuid.optional() }) } },
    async (req, reply) => {
      const uid = req.user!.id;
      const open = await db.from('slot_alerts').select('id', { count: 'exact', head: true }).eq('client_id', uid).is('notified_at', null).gte('day', new Date().toISOString().slice(0, 10));
      if (open.error) throw open.error;
      if ((open.count ?? 0) >= SLOT_ALERT_MAX_PER_CLIENT)
        throw conflict('TOO_MANY_ALERTS', `Vous avez déjà ${SLOT_ALERT_MAX_PER_CLIENT} alertes actives : retirez-en une avant d'en ajouter.`);
      const res = await db
        .from('slot_alerts')
        .upsert({ salon_id: req.body.salonId, client_id: uid, day: req.body.day, service_id: req.body.serviceId ?? null, notified_at: null }, { onConflict: 'salon_id,client_id,day' })
        .select('id, salon_id, service_id, day, created_at')
        .single();
      if (res.error) throw res.error;
      reply.status(201);
      return camelize(res.data);
    },
  );

  app.delete('/me/slot-alerts/:id', { schema: { params: z.object({ id: uuid }) } }, async (req, reply) => {
    const res = await db.from('slot_alerts').delete().eq('id', req.params.id).eq('client_id', req.user!.id);
    if (res.error) throw res.error;
    reply.status(204);
    return null;
  });
};

export default meRoutes;
