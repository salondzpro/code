import fp from 'fastify-plugin';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify, type JWTPayload } from 'jose';
import { config } from '../config';
import { db } from '../lib/supabase';
import { AppError, forbidden, unauthorized } from '../lib/errors';
import { camelize } from '../lib/mappers';
import { trace } from '../lib/audit';
import { prolongerSessionOwner } from '../lib/sessionAdmin';
import { readControlToken } from '../lib/control';
import type { Profile, Salon } from '@salondz/types';

/** Phrases imposées par le propriétaire (16 nov. 2026) : elles ne disent rien de l'autre type de compte. */
export const NO_CLIENT_ACCOUNT = 'Aucun compte client associé à ces identifiants.';
export const NO_PRO_ACCOUNT = 'Aucun compte professionnel associé à ces identifiants.';
export const noAccount = (cote: 'client' | 'pro') =>
  cote === 'pro' ? new AppError(403, 'NO_PRO_ACCOUNT', NO_PRO_ACCOUNT) : new AppError(403, 'NO_CLIENT_ACCOUNT', NO_CLIENT_ACCOUNT);

export interface AuthUser {
  id: string;
  email: string | null;
  phone: string | null;
  token: string;
  /** Heure (secondes) de la dernière AUTHENTIFICATION réelle — mot de passe, lien — lue dans `amr`.
   *  Un rafraîchissement de jeton ne la change pas : c'est l'âge de la connexion, pas du jeton. */
  authAt: number | null;
  /** Session Supabase du jeton (`session_id`) : un appareil inscrit aux notifications lui est lié. */
  sessionId: string | null;
  /** Niveau d'authentification du jeton : `aal2` = code Google Authenticator saisi (14 déc. 2026). */
  aal: string | null;
}

/**
 * SESSION D'ADMINISTRATION BORNÉE (14 nov. 2026) : au-delà de ce délai depuis la dernière connexion
 * réelle, l'administration exige de se reconnecter. Un téléphone oublié ouvert ne garde pas les clés
 * de la plateforme pendant des semaines (le jeton Supabase, lui, se rafraîchit indéfiniment).
 *
 * EXCEPTION (23 déc. 2026, demande du propriétaire) : le niveau `owner` dont la session a passé le
 * code Google Authenticator (`aal2`) dure 36 h GLISSANTES : chaque requête la prolonge
 * (`lib/sessionAdmin.ts`). Le code reste exigé à chaque NOUVELLE connexion, et retirer l'accès
 * (`disabled_at`) coupe toujours une session en cours.
 */
export const ADMIN_SESSION_MAX_HOURS = 12;

/**
 * Administrateur de la PLACE DE MARCHÉ — pas un type d'utilisateur : son compte reste un compte
 * client ou pro ordinaire, et son accès vit dans `platform_admins` (voir `docs/ADMIN.md`).
 * `support` répare (masquer un avis, lever une suspension) ; `owner` fait tout.
 */
export interface PlatformAdmin {
  id: string;
  level: 'support' | 'owner';
  /** Code de Google Authenticator saisi dans cette session (`aal2`). */
  mfa: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser | null;
    /** Chargé par `requireProfile` */
    profile: Profile | null;
    /** Chargé par `requireSalon` (routes /pro) */
    salon: Salon | null;
    /** Chargé par `requireAdmin` (routes /admin) */
    admin: PlatformAdmin | null;
    /** Identifiant du salon qu'un administrateur pilote (jeton de contrôle) à la place du professionnel, s'il y en a un. */
    actingAs: string | null;
  }
  interface FastifyInstance {
    /** Exige un JWT valide. */
    requireAuth: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    /** Exige un JWT + charge le profil. */
    requireProfile: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    /** Exige un profil pro possédant un salon ; charge `req.salon`. Un administrateur muni d'un jeton de contrôle : celui du jeton. */
    requireSalon: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    /** Compte CLIENT seulement (403 `NO_CLIENT_ACCOUNT` pour un compte pro). */
    requireClientRole: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    /** Le salon qu'un administrateur pilote (jeton de contrôle valide), ou `null` si la requête est ordinaire. */
    resolveActing: (req: FastifyRequest, reply: FastifyReply) => Promise<Salon | null>;
    /** Exige un administrateur de la place de marché ; charge `req.admin`. */
    requireAdmin: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    /** Exige le niveau `owner` (suppression, réglages, gestion des administrateurs). */
    requireOwner: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

const ISSUER = `${config.SUPABASE_URL}/auth/v1`;
const jwks = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks.json`), {
  cacheMaxAge: 10 * 60 * 1000,
  cooldownDuration: 30 * 1000,
});
const legacyKey = config.SUPABASE_JWT_SECRET
  ? new TextEncoder().encode(config.SUPABASE_JWT_SECRET)
  : null;

export async function verifySupabaseJwt(token: string): Promise<JWTPayload> {
  const header = decodeProtectedHeader(token);
  const options = { issuer: ISSUER, audience: 'authenticated' as const };
  if (header.alg === 'HS256') {
    if (!legacyKey) throw new Error('HS256 token but SUPABASE_JWT_SECRET is not set');
    return (await jwtVerify(token, legacyKey, { ...options, algorithms: ['HS256'] })).payload;
  }
  return (await jwtVerify(token, jwks, { ...options, algorithms: ['ES256', 'RS256'] })).payload;
}

export const SALON_COLUMNS =
  'id, owner_id, slug, name, description, phone, wilaya_code, city, address, lat, lng, cover_url, logo_url, zone, gender_target, is_published, slot_interval_minutes, booking_lead_time_minutes, booking_horizon_days, auto_confirm, cancel_min_hours, buffer_minutes, slots_by_duration, home_service, allow_client_reschedule, deposit_required, deposit_mode, deposit_value, deposit_scope, rating_avg, rating_count, created_at, updated_at, salon_categories(category_id)';

export function mapSalon(row: Record<string, unknown>): Salon {
  const { salon_categories, ...rest } = row as { salon_categories?: { category_id: string }[] };
  const s = camelize<Omit<Salon, 'categoryIds'>>(rest);
  return {
    ...s,
    ratingAvg: Number(s.ratingAvg),
    categoryIds: (salon_categories ?? []).map((c) => c.category_id).sort(),
  };
}

export async function loadOwnedSalon(userId: string): Promise<Salon | null> {
  const { data, error } = await db
    .from('salons')
    .select(SALON_COLUMNS)
    .eq('owner_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? mapSalon(data as Record<string, unknown>) : null;
}

/** Le même salon, mais désigné par son identifiant : c'est ainsi qu'un administrateur le nomme. */
export async function loadSalonById(salonId: string): Promise<Salon | null> {
  const { data, error } = await db.from('salons').select(SALON_COLUMNS).eq('id', salonId).maybeSingle();
  if (error) throw error;
  return data ? mapSalon(data as Record<string, unknown>) : null;
}

export default fp(async (app) => {
  app.decorateRequest('user', null);
  app.decorateRequest('profile', null);
  app.decorateRequest('salon', null);
  app.decorateRequest('admin', null);
  app.decorateRequest('actingAs', null);

  // Décodage "soft" : les routes publiques peuvent personnaliser si un token est présent.
  app.addHook('onRequest', async (req) => {
    const auth = req.headers.authorization;
    if (!auth?.startsWith('Bearer ')) return;
    const token = auth.slice(7).trim();
    if (!token) return;
    try {
      const payload = await verifySupabaseJwt(token);
      if (!payload.sub) return;
      const amr = Array.isArray(payload.amr) ? (payload.amr as { timestamp?: number }[]) : [];
      const authAt = amr.reduce<number | null>((m, x) => (typeof x?.timestamp === 'number' && (m === null || x.timestamp > m) ? x.timestamp : m), null);
      req.user = {
        id: payload.sub,
        email: (payload.email as string | undefined) ?? null,
        phone: (payload.phone as string | undefined) ?? null,
        token,
        authAt,
        sessionId: typeof payload.session_id === 'string' ? payload.session_id : null,
        aal: typeof payload.aal === 'string' ? payload.aal : null,
      };
    } catch (err) {
      req.log.debug({ err }, 'JWT invalide');
    }
  });

  app.decorate('requireAuth', async (req: FastifyRequest) => {
    if (!req.user) throw unauthorized();
  });

  app.decorate('requireProfile', async (req: FastifyRequest) => {
    if (!req.user) throw unauthorized();
    // `requireAdmin` et `requireSalon` passent tous deux par ici : un seul aller-retour suffit.
    if (req.profile) return;
    const { data, error } = await db
      .from('profiles')
      .select('id, role, full_name, phone, avatar_url, gender, locale, market, reminders_enabled, notify_confirmations, created_at, suspended_at, suspended_reason')
      .eq('id', req.user.id)
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      // Le trigger auth.users → profiles peut manquer sur un compte très ancien : on crée.
      const ins = await db
        .from('profiles')
        .insert({ id: req.user.id, phone: req.user.phone })
        .select('id, role, full_name, phone, avatar_url, gender, locale, market, reminders_enabled, notify_confirmations, created_at, suspended_at, suspended_reason')
        .single();
      if (ins.error) throw ins.error;
      req.profile = camelize<Profile>(ins.data);
      return;
    }
    req.profile = camelize<Profile>(data);
    enforceApp(req);
  });

  /**
   * SÉPARATION STRICTE DES DEUX APPLICATIONS (16 nov. 2026, demande du propriétaire). Chaque
   * application mobile s'annonce par l'en-tête `X-Salondz-App` (`client` ou `pro`, posé par
   * `createApiClient`). Un compte qui n'est pas du bon côté est refusé sur TOUTE route authentifiée,
   * avec la même phrase que l'écran de connexion — sans jamais dire qu'un compte de l'autre type
   * existe, ni proposer d'y aller. Sans en-tête (site salondz.com, scripts), ce sont les gardes de
   * rôle ci-dessous qui tranchent, route par route.
   */
  function enforceApp(req: FastifyRequest) {
    const appli = req.headers['x-salondz-app'];
    const role = req.profile?.role;
    if (appli === 'pro' && role !== 'pro') throw noAccount('pro');
    if (appli === 'client' && role === 'pro') throw noAccount('client');
  }

  /** Routes de CLIENT (réserver, annuler, reporter, noter, favoris, alertes) : jamais un compte pro. */
  app.decorate('requireClientRole', async (req: FastifyRequest, reply: FastifyReply) => {
    await app.requireProfile(req, reply);
    if (req.profile!.role === 'pro') throw noAccount('client');
  });

  /**
   * Le salon qu'un ADMINISTRATEUR pilote à la place de son propriétaire, s'il en pilote un ; `null`
   * sinon (requête ordinaire, sans en-tête).
   *
   * L'accès est un JETON DE CONTRÔLE (`lib/control.ts`) dans l'en-tête `X-Admin-Control` : signé,
   * daté, lié à l'administrateur ET au salon. Ici on vérifie les trois — l'auteur de la requête
   * est bien un administrateur (toujours, à chaque requête : retirer l'accès coupe les jetons en
   * cours), le jeton est le sien, il n'a pas expiré — puis on charge le salon qu'il nomme.
   *
   * Toute route `/v1/pro/*` qui lit « le salon de l'appelant » doit passer par ici, ou par
   * `requireSalon` qui s'en sert : une route qui lirait `loadOwnedSalon(req.user.id)` toute seule
   * ignorerait le pilotage et renverrait l'administrateur vers l'inscription d'un salon.
   */
  async function resolveActing(req: FastifyRequest, reply: FastifyReply): Promise<Salon | null> {
    const jeton = req.headers['x-admin-control'];
    if (typeof jeton !== 'string' || !jeton.trim()) return null;
    await app.requireAdmin(req, reply);
    const salon = await loadSalonById(await readControlToken(jeton.trim(), req.admin!.id));
    if (!salon) throw forbidden("Ce salon n'existe plus.");
    req.actingAs = salon.id;
    return salon;
  }
  app.decorate('resolveActing', resolveActing);

  /**
   * Le salon sur lequel on travaille.
   *
   * Normalement, c'est celui qu'on possède. Un administrateur muni d'un jeton de contrôle travaille
   * sur celui que le jeton désigne : toutes les routes `/v1/pro/*` s'appliquent alors à ce salon-là,
   * exactement comme pour son propriétaire. C'est ce qui permet de dépanner un professionnel au
   * téléphone au lieu de lui dicter des clics.
   *
   * Le pouvoir est réel, donc il se paie : `actingAs` est posé par `resolveActing`, et le crochet
   * `onResponse` plus bas écrit au journal CHAQUE écriture faite à sa place. Personne ne travaille
   * dans le dos d'un professionnel.
   */
  app.decorate('requireSalon', async (req: FastifyRequest, reply: FastifyReply) => {
    await app.requireProfile(req, reply);
    const pilote = await resolveActing(req, reply);
    if (pilote) {
      req.salon = pilote;
      return;
    }
    // Un compte client n'entre JAMAIS dans l'espace pro, même s'il possédait un salon par le passé.
    if (req.profile!.role !== 'pro') throw noAccount('pro');
    const salon = await loadOwnedSalon(req.user!.id);
    if (!salon) throw forbidden("Vous n'avez pas encore de salon. Créez-le d'abord.");
    req.salon = salon;
  });

  /**
   * Garde de l'espace d'administration. C'est LE point de contrôle : les écrans ne protègent
   * rien, une adresse devinée ne donne rien. Un accès retiré (`disabled_at`) ne vaut plus, mais
   * sa ligne reste — elle explique le journal laissé derrière.
   */
  app.decorate('requireAdmin', async (req: FastifyRequest, reply: FastifyReply) => {
    await app.requireProfile(req, reply);
    const { data, error } = await db
      .from('platform_admins')
      .select('user_id, level, disabled_at')
      .eq('user_id', req.user!.id)
      .maybeSingle();
    if (error) throw error;
    const row = data as { level: 'support' | 'owner'; disabled_at: string | null } | null;
    if (!row || row.disabled_at) {
      // Une porte fermée ne dit rien à celui qui pousse, mais elle se signale de notre côté :
      // des tentatives répétées sur `/v1/admin/*` sont exactement ce qu'on veut voir passer.
      req.log.warn(
        { user: req.user!.id, ip: req.ip, route: req.routeOptions.url, revoked: !!row?.disabled_at },
        'admin refusé',
      );
      throw forbidden("Accès réservé à l'administration.");
    }
    // Un compte suspendu n'administre rien, même s'il figure encore dans la liste.
    if (req.profile?.suspendedAt) {
      req.log.warn({ user: req.user!.id, ip: req.ip }, 'admin refusé : compte suspendu');
      throw forbidden("Accès réservé à l'administration.");
    }
    // Connexion trop ancienne : on redemande le mot de passe (code dédié, l'écran sait quoi proposer).
    const authAt = req.user!.authAt;
    const echue =
      row.level === 'owner' && req.user!.aal === 'aal2'
        ? !(await prolongerSessionOwner({ userId: req.user!.id, sessionId: req.user!.sessionId, authAt }, (err) =>
            req.log.error({ err }, 'session admin : dernière activité illisible'),
          ))
        : !!authAt && Date.now() / 1000 - authAt > ADMIN_SESSION_MAX_HOURS * 3600;
    if (echue) {
      throw new AppError(403, 'ADMIN_REAUTH', 'Pour votre sécurité, reconnectez-vous pour continuer dans l’administration.');
    }
    /**
     * DOUBLE AUTHENTIFICATION (14 déc. 2026, demande du propriétaire) : toute l'administration exige
     * une session `aal2` — mot de passe PUIS code à 6 chiffres de Google Authenticator (TOTP de
     * Supabase Auth). Seul `/admin/me` répond avant le code : l'écran y lit qu'il faut le demander
     * (ou l'installer). Le pilotage d'un salon (`resolveActing`) passe aussi par ici.
     */
    const mfa = req.user!.aal === 'aal2';
    req.admin = { id: req.user!.id, level: row.level, mfa };
    if (!mfa && req.routeOptions.url !== '/v1/admin/me') {
      throw new AppError(403, 'ADMIN_MFA', 'Saisissez le code de Google Authenticator pour continuer dans l’administration.');
    }
  });

  app.decorate('requireOwner', async (req: FastifyRequest, reply: FastifyReply) => {
    await app.requireAdmin(req, reply);
    if (req.admin!.level !== 'owner') throw forbidden('Cette action demande le niveau propriétaire.');
  });

  /**
   * Tout ce qu'un administrateur ÉCRIT à la place d'un professionnel laisse une ligne au journal :
   * la méthode, la route et le salon concerné. On journalise après coup et seulement en cas de
   * succès — une tentative refusée n'a rien changé, et l'inscrire noierait ce qui compte.
   */
  app.addHook('onResponse', async (req, reply) => {
    if (!req.actingAs || req.method === 'GET' || reply.statusCode >= 400) return;
    await trace(req, 'acted_as_salon', 'salon', req.actingAs, `${req.method} ${req.routeOptions.url ?? req.url}`);
  });
});
