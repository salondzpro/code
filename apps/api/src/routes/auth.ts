import { acqPourCompte, recordSignupSource } from '../lib/marketing';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ALIAS_DOMAIN, DEMO_LOGIN_CODE, demoAccountFor, isAliasEmail } from '@salondz/constants';
import { verifySupabaseJwt } from '../plugins/auth';
import { authGoQuerySchema, devLoginSchema, emailCheckSchema, emailCodeSchema, emailLinkSchema, emailSignupSchema, passwordLoginSchema, phoneCodeSchema, phoneVerifySchema, type EmailCheckStatus } from '@salondz/validation';
import { config } from '../config';
import { db } from '../lib/supabase';
import { reconnaitreRetour } from '../lib/comptesSupprimes';
import { ensureDemoUser, ensureDemoWorld } from '../lib/demo';
import { AppError, badRequest, conflict, notFound, unauthorized } from '../lib/errors';
import { confirmationMail, magicLinkMail, recoveryMail, sendMail } from '../lib/email';
import { sendWhatsAppCode, whatsappReady } from '../lib/whatsapp';
import { forget, guard, hit, seen } from '../lib/antibot';
import { CODE_MAX_ATTEMPTS, CODE_TTL_MIN, codeHash, IP_MAX_PER_DAY, IP_MAX_PER_HOUR, isLoginMobile, newChallenge, PHONE_MAX_PER_DAY, PHONE_MAX_PER_HOUR, RESEND_WAIT_S, waitAfter } from '../lib/phoneOtp';

/**
 * Client anonyme (clé publique) : sert uniquement à échanger un code à usage unique (généré par
 * l'admin) contre une vraie session. La clé secrète ne quitte jamais l'API.
 */
const anon = createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

/**
 * Comptes de démonstration à accès direct (`DEMO_ACCOUNTS`, @salondz/constants).
 * POST /v1/auth/dev-login { email } — ou { phone, code } pour les anciens numéros (application mobile,
 * scripts) — → vraie session Supabase (access + refresh token). Le front appelle ensuite
 * `supabase.auth.setSession(...)`. Le monde de démonstration (salons, catalogues, historiques) est
 * construit ou complété à chaque connexion. Se désactive avec `TEST_LOGIN_ENABLED=0`.
 */
const authRoutes: FastifyPluginAsyncZod = async (app) => {
  /**
   * DÉCONNECTÉ = PLUS DE NOTIFICATIONS, MÊME HORS RÉSEAU (4 déc. 2026, demande du propriétaire). Une
   * déconnexion faite sans réseau n'a pas pu retirer l'appareil : l'application garde son jeton et
   * l'envoie ici dès que le réseau revient, SANS session (il n'y en a plus). Le jeton est l'identifiant
   * secret de l'appareil, connu de lui seul : le retirer ne fait que couper les notifications de cet
   * appareil. Réponse toujours 204.
   */
  app.post(
    '/push-tokens/forget',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } }, schema: { body: z.object({ token: z.string().min(10).max(1000) }) } },
    async (req, reply) => {
      await db.from('push_tokens').delete().eq('token', req.body.token);
      reply.status(204);
      return null;
    },
  );

  app.post(
    '/auth/dev-login',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } }, schema: { body: devLoginSchema } },
    async (req, reply) => {
      if (!config.TEST_LOGIN_ENABLED) throw notFound('Ressource');
      const { email, phone, code } = req.body;
      const acct = demoAccountFor(email ?? phone);
      if (!acct) throw unauthorized('Compte de démonstration inconnu.');
      // Ancien chemin par numéro : le code fixe reste exigé.
      if (!email && (code ?? '').replace(/\D/g, '') !== DEMO_LOGIN_CODE) throw unauthorized('Numéro ou code de démonstration invalide.');

      try {
        await ensureDemoUser(acct);
      } catch (err) {
        req.log.error({ err }, 'dev-login ensureDemoUser');
        throw new AppError(500, 'DEV_LOGIN_FAILED', 'Connexion de démonstration indisponible.');
      }

      // Code à usage unique généré côté admin, échangé aussitôt contre une session par le client anonyme.
      const link = await db.auth.admin.generateLink({ type: 'magiclink', email: acct.email });
      const otp = link.data?.properties?.email_otp;
      if (link.error || !otp) {
        req.log.error({ err: link.error }, 'dev-login generateLink');
        throw new AppError(500, 'DEV_LOGIN_FAILED', 'Connexion de démonstration indisponible.');
      }
      const verified = await anon.auth.verifyOtp({ email: acct.email, token: otp, type: 'email' });
      if (verified.error || !verified.data.session) {
        req.log.error({ err: verified.error }, 'dev-login verifyOtp');
        throw new AppError(500, 'DEV_LOGIN_FAILED', 'Connexion de démonstration indisponible.');
      }

      // Salons, catalogues, historiques : prêts avant que la personne n'arrive sur son écran.
      await ensureDemoWorld(req.log);

      reply.header('Cache-Control', 'private, no-store');
      const s = verified.data.session;
      return { accessToken: s.access_token, refreshToken: s.refresh_token, expiresAt: s.expires_at ?? null, role: acct.role, phone: acct.phone, email: acct.email };
    },
  );

  // ---------------------------------------------------------------------------------------
  // Connexion par e-mail : les liens sont générés ici (administration Supabase) et envoyés
  // par NOS e-mails (Resend). Le SMTP de Supabase et son quota ne sont plus dans la boucle.
  // Les retours pointent sur le site (`config.webUrl`), jamais sur une URL fournie en clair.
  // ---------------------------------------------------------------------------------------
  const redirect = (path: string, next: string) => {
    const url = new URL(path, config.webUrl);
    url.searchParams.set('next', next);
    return url.toString();
  };
  /** Recherche indexée dans auth.users (fonction SQL réservée à la clé secrète, migration 0037) : pas de liste de tous les comptes. */
  const findUser = async (email: string) => {
    const res = await db.rpc('auth_user_by_email', { p_email: email });
    if (res.error) throw res.error;
    const row = (res.data as { id: string; email: string; email_confirmed_at: string | null; raw_user_meta_data: Record<string, unknown> | null }[] | null)?.[0];
    return row ? { id: row.id, email: row.email, email_confirmed_at: row.email_confirmed_at, user_metadata: row.raw_user_meta_data ?? {} } : null;
  };
  // Envois d'e-mails : limite par adresse visée ET par IP réelle, pour qu'on ne puisse ni bombarder
  // une boîte ni énumérer des comptes en changeant d'adresse à chaque appel.
  const limit = {
    config: {
      rateLimit: {
        max: 6,
        timeWindow: '10 minutes',
        keyGenerator: (req: FastifyRequest) => `mail:${String((req.body as { email?: string } | null)?.email ?? '').toLowerCase()}:${req.ip}`,
      },
    },
  };
  /** Mot de passe que personne ne connaît : annule celui en place. */
  const motDePasseInconnu = () => randomBytes(32).toString('base64url');
  const linkFailed = () => new AppError(500, 'LINK_FAILED', 'Lien impossible à générer. Réessayez dans un instant.');
  /**
   * Le lien envoyé par e-mail est SUR NOTRE DOMAINE (`api.salondz.com/v1/auth/go`), pas sur
   * `…supabase.co` : une adresse sans voyelles de vingt lettres est un signal de spam
   * (règle SpamAssassin URI_NOVOWEL), et un lien vers un domaine inconnu inquiète le lecteur.
   * Cette route redirige vers la vérification Supabase avec le même jeton.
   */
  /**
   * LIEN D'E-MAIL → L'APPLICATION (20 nov. 2026) : l'adresse écrite dans l'e-mail est une page du SITE
   * que l'application du compte réclame déjà — `/pro/lien` (Salon DZ Pro) ou `/rendez-vous/lien`
   * (Salon DZ) : le téléphone ouvre l'application directement, qui vérifie le jeton elle-même
   * (`pages/auth/EmailLink.tsx`) ; dans un navigateur, la page passe la main à l'application. Le jeton
   * reste celui de Supabase (`hashed_token`), à usage unique. `r` = la suite, un chemin du site.
   * L'ancien relais `/v1/auth/go` reste servi pour les e-mails déjà envoyés.
   */
  const mailLink = (
    _req: { protocol: string; headers: { host?: string } },
    gen: { hashed_token: string; verification_type: string } | null | undefined,
    redirectTo: string,
    role: Portail,
  ) => {
    if (!gen?.hashed_token) throw linkFailed();
    const suite = new URL(redirectTo, config.webUrl);
    const url = new URL(role === 'pro' ? '/pro/lien' : '/rendez-vous/lien', config.webUrl);
    url.searchParams.set('t', gen.hashed_token);
    url.searchParams.set('type', gen.verification_type);
    url.searchParams.set('r', `${suite.pathname}${suite.search}`);
    return url.toString();
  };

  /** Relais d'un lien e-mail vers la vérification Supabase (jeton et type inchangés). */
  app.get(
    '/auth/go',
    { config: { rateLimit: { max: 60, timeWindow: '10 minutes' } }, schema: { querystring: authGoQuerySchema } },
    async (req, reply) => {
      const { t, type, r } = req.query;
      // Le retour ne peut être que sur notre site : jamais une URL fournie ailleurs.
      const redirect = new URL(r, config.webUrl);
      if (redirect.origin !== new URL(config.webUrl).origin) throw badRequest('BAD_REDIRECT', 'Retour invalide.');
      const verify = new URL('/auth/v1/verify', config.SUPABASE_URL);
      verify.searchParams.set('token', t);
      verify.searchParams.set('type', type);
      verify.searchParams.set('redirect_to', redirect.toString());
      reply.header('Cache-Control', 'no-store');
      return reply.redirect(verify.toString(), 302);
    },
  );

  /**
   * Rôle d'un compte existant : celui du profil s'il est créé, sinon celui posé à l'inscription.
   * Un compte est client OU professionnel, jamais les deux.
   */
  const roleOf = async (user: { id: string; user_metadata: Record<string, unknown> }): Promise<'pro' | 'client'> => {
    const res = await db.from('profiles').select('role').eq('id', user.id).maybeSingle();
    const role = (res.data?.role as string | undefined) ?? (user.user_metadata.role as string | undefined);
    return role === 'pro' ? 'pro' : 'client';
  };

  /**
   * DEUX COMPTES POUR UNE MÊME ADRESSE (16 nov. 2026, séparation stricte) : le compte du second côté
   * vit sous une adresse interne (`@salondz/constants` → `alias.ts`, même calcul dans le site).
   */
  type Portail = 'client' | 'pro';
  const aliasOf = (email: string, role: Portail) =>
    `${role}-${createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 24)}@${ALIAS_DOMAIN}`;
  /** Le compte de CE portail pour cette adresse : le vrai s'il est du bon rôle, sinon l'interne, sinon rien. */
  const accountFor = async (email: string, role: Portail) => {
    const user = await findUser(email);
    if (user && (await roleOf(user)) === role) return user;
    return findUser(aliasOf(email, role));
  };
  /** Portail d'une demande : celui annoncé, sinon celui de la destination. */
  const portailOf = (role: string | undefined, next: string): Portail => (role === 'pro' || role === 'client' ? role : next.startsWith('/pro') ? 'pro' : 'client');
  const EXISTS_TEXT = 'Un compte existe déjà avec cette adresse. Connectez-vous, ou réinitialisez votre mot de passe.';
  const PRO_PHONE_EXISTS_TEXT = 'Ce numéro a déjà un compte professionnel Salon DZ. Connectez-vous avec l’adresse de ce compte.';

  /**
   * VÉRIFICATION DE L'ADRESSE DÈS LA PREMIÈRE ÉTAPE (28 oct. 2026) — PAR PORTAIL depuis le 16 nov. :
   * « existe » ne vaut que pour un compte DE CE CÔTÉ. Une adresse qui n'a qu'un compte de l'autre côté
   * est « libre » ici : on propose l'inscription, jamais un refus au mot de passe (demande du
   * propriétaire). Limite par IP SEULE, aucun autre renseignement que le statut.
   */
  app.post(
    '/auth/email-check',
    {
      config: { rateLimit: { max: 30, timeWindow: '10 minutes', keyGenerator: (req: FastifyRequest) => `email-check:${req.ip}` } },
      schema: { body: emailCheckSchema },
    },
    async (req, reply) => {
      guard(req, 'email-check', req.body.email, req.body);
      reply.header('Cache-Control', 'private, no-store');
      const role = req.body.role === 'pro' ? 'pro' : 'client';
      const user = await accountFor(req.body.email, role);
      let status: EmailCheckStatus = 'available';
      if (user) status = user.email_confirmed_at ? role : 'pending';
      return { status };
    },
  );

  app.post('/auth/signup', { ...limit, schema: { body: emailSignupSchema } }, async (req, reply) => {
    guard(req, 'signup', req.body.email, req.body);
    const { email, password, next, fullName, gender, phone, acq } = req.body;
    const role: Portail = req.body.role === 'pro' ? 'pro' : 'client';
    // Le compte DE CE CÔTÉ, s'il existe déjà (vrai ou interne).
    const existing = await accountFor(email, role);
    // Adresse prise par un compte de l'AUTRE côté : le nouveau compte vit sous l'adresse interne.
    const autre = existing ? null : await findUser(email);
    const cible = autre ? aliasOf(email, role) : email;
    const provenanceCompte = acqPourCompte(acq);
    const meta = {
      role,
      ...(autre ? { contact_email: email } : {}),
      ...(fullName?.trim() ? { full_name: fullName.trim() } : {}),
      ...(provenanceCompte ? { acq: provenanceCompte } : {}),
    };
    /**
     * AUCUN COMPTE OUVERT SANS PREUVE DE L'ADRESSE (23 déc. 2026, demande du propriétaire), pro comme
     * cliente : UN e-mail porte un CODE à 6 chiffres et un LIEN, au choix (`/auth/confirm-code`, ou
     * `EmailLink.tsx`). Remplace l'ouverture immédiate (clientes 14 nov., pros 8 déc.), qui laissait
     * s'inscrire avec l'adresse d'un autre. Ne jamais remettre `email_confirm: true` ici.
     */
    // Compte confirmé DE CE CÔTÉ : AUCUNE seconde inscription. Le serveur décide, quoi qu'ait affiché
    // l'écran (un ancien bundle, un appel direct). L'unicité est tenue par `auth.users`.
    if (existing?.email_confirmed_at) throw conflict('EMAIL_EXISTS', EXISTS_TEXT);
    /**
     * UN PRO, UN COMPTE (9 déc. 2026) : le numéro est la vraie identité d'un pro en Algérie ; déjà porté
     * par un AUTRE compte pro CONFIRMÉ → connexion proposée. Un compte jamais confirmé ne bloque pas :
     * une faute de frappe dans l'adresse doit pouvoir être corrigée en recommençant.
     */
    if (role === 'pro' && phone) {
      const dup = await db.from('profiles').select('id').eq('phone', phone).eq('role', 'pro').limit(10);
      if (dup.error) req.log.error({ err: dup.error }, 'signup pro : contrôle du numéro');
      for (const d of dup.data ?? []) {
        if (d.id === existing?.id) continue;
        const u = await db.auth.admin.getUserById(d.id as string);
        if (u.error || u.data.user?.email_confirmed_at) throw conflict('PRO_PHONE_EXISTS', PRO_PHONE_EXISTS_TEXT);
      }
    }
    let compteId: string;
    let props: { hashed_token: string; verification_type: string; email_otp: string };
    let to = redirect('/connexion/retour', next);
    if (existing) {
      // Inscription commencée mais jamais confirmée. Le mot de passe déjà posé peut être celui d'un
      // AUTRE : il est remplacé par un mot de passe que personne ne connaît. Celui tapé ici n'est
      // enregistré qu'avec le code (`/auth/confirm-code`) ; par le lien, la personne en choisit un.
      const maj = await db.auth.admin.updateUserById(existing.id, { password: motDePasseInconnu(), user_metadata: meta, app_metadata: { mdp_a_choisir: true } });
      if (maj.error) throw maj.error;
      to = redirect('/connexion/mot-de-passe', next);
      const gen = await db.auth.admin.generateLink({ type: 'magiclink', email: existing.email, options: { redirectTo: to } });
      if (gen.error) throw gen.error;
      compteId = existing.id;
      props = gen.data.properties;
    } else {
      const gen = await db.auth.admin.generateLink({
        type: 'signup',
        email: cible,
        password,
        options: { data: meta, redirectTo: to },
      });
      if (gen.error || !gen.data.user) {
        const msg = gen.error?.message ?? '';
        if (/already|registered|exists/i.test(msg)) throw conflict('EMAIL_EXISTS', EXISTS_TEXT);
        if (/invalid|valid email/i.test(msg)) throw badRequest('EMAIL_INVALID', 'Adresse e-mail invalide.');
        throw gen.error ?? linkFailed();
      }
      compteId = gen.data.user.id;
      props = gen.data.properties;
      // Compte supprimé qui revient ? (même adresse, numéro ou appareil — lu dans /admin/fraude)
      reconnaitreRetour(req, compteId, email, phone ?? null);
    }
    // Le profil vient du déclencheur (rôle + nom) ; on y ajoute le numéro et le choix femme / homme,
    // qui ouvre la place de marché sur le bon côté.
    const nom = existing ? fullName?.trim() : undefined;
    if (gender || phone || nom) {
      const upd = await db
        .from('profiles')
        .update({
          ...(gender && role === 'client' ? { gender, market: gender === 'female' ? 'women' : 'men' } : {}),
          ...(phone ? { phone } : {}),
          ...(nom ? { full_name: nom } : {}),
        })
        .eq('id', compteId);
      if (upd.error) req.log.error({ err: upd.error }, 'signup profil');
    }
    if (!existing) void recordSignupSource(req.log, role, acq);
    // Toujours vers la VRAIE adresse, même pour un compte interne.
    await sendMail(req.log, { to: email, ...confirmationMail(mailLink(req, props, to, role), props.email_otp) });
    reply.status(204);
    return null;
  });

  /**
   * CODE REÇU PAR E-MAIL (23 déc. 2026) : confirme l'adresse et ouvre la session, comme le lien du même
   * e-mail (même jeton Supabase : utiliser l'un annule l'autre). Le code prouve la boîte aux lettres :
   * le mot de passe envoyé avec lui, celui tapé sur cet écran, devient celui du compte.
   */
  const CODE_MAX_FAILS = 10;
  app.post(
    '/auth/confirm-code',
    {
      config: { rateLimit: { max: 40, timeWindow: '15 minutes', keyGenerator: (req: FastifyRequest) => `confirm-code:${req.ip}` } },
      schema: { body: emailCodeSchema },
    },
    async (req, reply) => {
      const { email, code, password } = req.body;
      const role: Portail = req.body.role === 'pro' ? 'pro' : 'client';
      reply.header('Cache-Control', 'private, no-store');
      const verrou = `confirm-code:${role}:${email}`;
      if (hit(verrou, 15 * 60_000) > CODE_MAX_FAILS) throw new AppError(429, 'CODE_LOCKED', 'Trop d’essais. Réessayez dans 15 minutes, ou ouvrez le lien reçu par e-mail.');
      const invalide = () => badRequest('CODE_INVALID', 'Code incorrect ou expiré. Vérifiez le dernier e-mail reçu.');
      const user = await accountFor(email, role);
      if (!user) throw invalide();
      if (user.email_confirmed_at) throw conflict('ALREADY_CONFIRMED', 'Cette adresse est déjà confirmée : connectez-vous.');
      const verified = await anon.auth.verifyOtp({ email: user.email, token: code, type: 'email' });
      if (verified.error || !verified.data.session || !verified.data.user) {
        if (verified.error?.status && verified.error.status >= 500) throw verified.error;
        throw invalide();
      }
      forget(verrou);
      let s = verified.data.session;
      const aChoisir = verified.data.user.app_metadata?.mdp_a_choisir === true && !password;
      const maj = await db.auth.admin.updateUserById(user.id, {
        ...(password ? { password } : {}),
        app_metadata: { email_verifie: true, ...(password ? { mdp_a_choisir: false } : {}) },
      });
      if (maj.error) throw maj.error;
      // Changer le mot de passe ferme les sessions ouvertes : on en ouvre une neuve.
      if (password) s = await sessionFor(user.email);
      return { accessToken: s.access_token, refreshToken: s.refresh_token, expiresAt: s.expires_at ?? null, choosePassword: aChoisir };
    },
  );

  /** Une session pour un compte précis (adresse vraie ou interne), sans e-mail envoyé. */
  const sessionFor = async (email: string) => {
    const link = await db.auth.admin.generateLink({ type: 'magiclink', email });
    const otp = link.data?.properties?.email_otp;
    const verified = otp ? await anon.auth.verifyOtp({ email, token: otp, type: 'email' }) : null;
    if (link.error || !verified || verified.error || !verified.data.session) throw link.error ?? verified?.error ?? new Error('session');
    return verified.data.session;
  };

  /**
   * COMPTE OUVERT SANS VÉRIFICATION (14 nov. → 23 déc. 2026) : quelqu'un a pu s'inscrire avec l'adresse
   * d'un autre et garder un mot de passe valable. Quand le vrai titulaire prouve l'adresse par Google ou
   * Apple, ce mot de passe est annulé et toutes les sessions sont fermées, une seule fois. Le repère est
   * dans `app_metadata` (jamais `user_metadata`, modifiable par la personne).
   */
  const jamaisVerifie = (u: { app_metadata?: Record<string, unknown>; confirmation_sent_at?: string; identities?: { provider: string }[] | null }) =>
    !u.app_metadata?.email_verifie && !u.confirmation_sent_at && (u.identities ?? []).some((i) => i.provider === 'email');
  const reprendre = async (id: string, adresse: string, token?: string) => {
    const maj = await db.auth.admin.updateUserById(id, { password: motDePasseInconnu(), app_metadata: { email_verifie: true } });
    if (maj.error) throw maj.error;
    if (token) await db.auth.admin.signOut(token, 'global').catch(() => undefined);
    return sessionFor(adresse);
  };

  /**
   * GOOGLE / APPLE : LE COMPTE DU PORTAIL EMPRUNTÉ (25 nov. 2026, demande du propriétaire : « un
   * client ne peut pas se connecter par le portail pro, et l'inverse »).
   *
   * Supabase rattache Google au compte qui porte DÉJÀ l'adresse, quel que soit son type : une
   * cliente qui touchait « Continuer avec Google » sur le portail pro entrait dans son compte
   * CLIENT. Juste après le retour de Google, le site appelle cette route avec le portail emprunté :
   *   - le compte ouvert est du bon type → rien à faire ;
   *   - il vient de naître par Google sur le portail pro → il devient pro (c'est son inscription) ;
   *   - sinon → le compte DE CE PORTAIL pour la même adresse (adresse interne, comme l'inscription
   *     par e-mail), créé au besoin, et une session pour lui ; celle de l'autre compte est fermée.
   * Preuve exigée : une connexion Google/Apple de moins de 15 min (`amr` du jeton) dont l'identité
   * porte l'adresse — une session ordinaire (mot de passe, lien) n'ouvre jamais l'autre portail.
   */
  app.post('/auth/oauth-portail', { preHandler: app.requireAuth, config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const portail: Portail = (req.body as { portail?: string } | null)?.portail === 'pro' ? 'pro' : 'client';
    // Provenance de l'inscription (réseau, campagne), comme pour l'inscription par e-mail (27 nov. 2026) :
    // comptée UNE fois, et seulement pour un compte qui vient de naître par Google / Apple.
    const brut = (req.body as { acq?: { src?: unknown; c?: unknown } } | null)?.acq;
    const acq =
      brut && typeof brut.src === 'string'
        ? { src: brut.src.slice(0, 40), ...(typeof brut.c === 'string' ? { c: brut.c.slice(0, 40) } : {}), ...(typeof (brut as { at?: unknown }).at === 'number' ? { at: (brut as { at: number }).at } : {}) }
        : undefined;
    const compter = async (id: string, meta: Record<string, unknown> | undefined, createdAt: string | undefined, role: Portail) => {
      if (!acq || meta?.acq_counted || !createdAt || Date.now() - new Date(createdAt).getTime() > 30 * 60_000) return;
      const provenanceCompte = acqPourCompte(acq);
      await db.auth.admin
        .updateUserById(id, { user_metadata: { ...(meta ?? {}), acq_counted: true, ...(provenanceCompte ? { acq: provenanceCompte } : {}) } })
        .catch(() => undefined);
      void recordSignupSource(req.log, role, acq);
    };
    const refus = () => new AppError(403, portail === 'pro' ? 'NO_PRO_ACCOUNT' : 'NO_CLIENT_ACCOUNT', portail === 'pro' ? 'Aucun compte professionnel associé à ces identifiants.' : 'Aucun compte client associé à ces identifiants.');
    const payload = await verifySupabaseJwt(req.user!.token);
    const amr = Array.isArray(payload.amr) ? (payload.amr as { method?: string; timestamp?: number }[]) : [];
    const oauthRecent = amr.some((x) => x?.method === 'oauth' && typeof x.timestamp === 'number' && Date.now() / 1000 - x.timestamp < 15 * 60);
    const u = await db.auth.admin.getUserById(req.user!.id);
    if (u.error || !u.data.user) throw u.error ?? new Error('utilisateur');
    const user = u.data.user;
    const identites = (user.identities ?? []).filter((i) => i.provider === 'google' || i.provider === 'apple');
    const email = (user.email ?? '').toLowerCase();
    // Déjà le compte de CE portail : rien à prouver, rien à changer (26 nov. 2026 : la preuve Google
    // était exigée avant, et un compte du bon type sans `amr` oauth récent était refusé à tort).
    if ((await roleOf(user)) === portail) {
      if (!(user.identities ?? []).some((i) => i.provider === 'email')) await compter(user.id, user.user_metadata, user.created_at, portail);
      // Compte né à l'instant par Google / Apple : un compte supprimé qui revient ? (doublons ignorés)
      if (user.created_at && Date.now() - Date.parse(user.created_at) < 30 * 60_000) reconnaitreRetour(req, user.id, email, null);
      // Google / Apple vient de prouver l'adresse d'un compte ouvert SANS vérification : voir `reprendre`.
      if (oauthRecent && identites.some((i) => String(i.identity_data?.email ?? '').toLowerCase() === email) && jamaisVerifie(user)) {
        const s = await reprendre(user.id, email, req.user!.token);
        return { switched: true, accessToken: s.access_token, refreshToken: s.refresh_token, expiresAt: s.expires_at ?? null, isNew: false };
      }
      return { switched: false };
    }
    // Changer de compte exige une vraie connexion Google/Apple récente portant cette adresse.
    if (!oauthRecent || !email || isAliasEmail(email) || !identites.some((i) => String(i.identity_data?.email ?? '').toLowerCase() === email)) throw refus();

    // Compte NÉ à l'instant par Google sur le portail pro : il devient pro (son inscription).
    if (portail === 'pro') {
      const providers = (user.identities ?? []).map((i) => i.provider);
      const neuf = Date.now() - new Date(user.created_at).getTime() < 30 * 60_000;
      const [bk, sl] = await Promise.all([
        db.from('bookings').select('id', { count: 'exact', head: true }).eq('client_id', user.id),
        db.from('salons').select('id', { count: 'exact', head: true }).eq('owner_id', user.id),
      ]);
      if (neuf && !providers.includes('email') && (bk.count ?? 0) === 0 && (sl.count ?? 0) === 0) {
        const up = await db.from('profiles').update({ role: 'pro' }).eq('id', user.id);
        if (up.error) throw up.error;
        await db.auth.admin.updateUserById(user.id, { user_metadata: { ...user.user_metadata, role: 'pro' } });
        await compter(user.id, { ...user.user_metadata, role: 'pro' }, user.created_at, 'pro');
        reconnaitreRetour(req, user.id, email, null);
        return { switched: false };
      }
    }

    // Le compte de CE portail pour cette adresse (adresse interne), créé au besoin.
    const cible = aliasOf(email, portail);
    let compte = await findUser(cible);
    let isNew = false;
    if (!compte) {
      const nom = user.user_metadata?.full_name ?? user.user_metadata?.name;
      const created = await db.auth.admin.createUser({
        email: cible,
        email_confirm: true,
        app_metadata: { email_verifie: true },
        user_metadata: { role: portail, contact_email: email, login: identites[0]!.provider, ...(typeof nom === 'string' && nom.trim() ? { full_name: nom.trim() } : {}) },
      });
      if (created.error || !created.data.user) {
        req.log.error({ err: created.error }, 'oauth-portail createUser');
        throw new AppError(500, 'OAUTH_FAILED', 'Connexion impossible pour le moment. Réessayez dans un instant.');
      }
      compte = { id: created.data.user.id, email: cible, email_confirmed_at: new Date().toISOString(), user_metadata: { role: portail } };
      isNew = true;
      await compter(created.data.user.id, created.data.user.user_metadata, created.data.user.created_at, portail);
      reconnaitreRetour(req, created.data.user.id, email, null);
    } else if ((await roleOf(compte)) !== portail) throw refus();
    let s;
    try {
      const detail = isNew ? null : await db.auth.admin.getUserById(compte.id);
      if (detail?.error) throw detail.error;
      s = detail?.data.user && jamaisVerifie(detail.data.user) ? await reprendre(compte.id, cible) : await sessionFor(cible);
    } catch (err) {
      req.log.error({ err }, 'oauth-portail session');
      throw new AppError(500, 'OAUTH_FAILED', 'Connexion impossible pour le moment. Réessayez dans un instant.');
    }
    // La session de l'autre compte, ouverte par Google, ne sert plus.
    void db.auth.admin.signOut(req.user!.token, 'local').catch(() => undefined);
    return { switched: true, accessToken: s.access_token, refreshToken: s.refresh_token, expiresAt: s.expires_at ?? null, isNew };
  });

  /**
   * CONNEXION AVEC GOOGLE PAR LE PORTAIL PRO (21 nov. 2026). Un compte créé par Google naît CLIENT
   * (rien ne transporte le portail jusqu'au déclencheur `handle_new_user`). Juste après sa création,
   * le portail pro le déclare PROFESSIONNEL — c'est encore l'inscription : le rôle est posé par le
   * portail emprunté (règle n° 4). Refusé pour tout compte qui n'est pas neuf : créé il y a plus de
   * 30 min, autre fournisseur que Google, ou qui a déjà servi (rendez-vous, salon).
   */
  app.post('/auth/google-pro', { preHandler: app.requireAuth, config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req, reply) => {
    const u = await db.auth.admin.getUserById(req.user!.id);
    if (u.error || !u.data.user) throw u.error ?? new Error('utilisateur');
    const user = u.data.user;
    const providers = (user.identities ?? []).map((i) => i.provider);
    const neuf = Date.now() - new Date(user.created_at).getTime() < 30 * 60_000;
    const p = await db.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (p.error) throw p.error;
    if (p.data?.role === 'pro') {
      reply.status(204);
      return null;
    }
    const [bk, sl] = await Promise.all([
      db.from('bookings').select('id', { count: 'exact', head: true }).eq('client_id', user.id),
      db.from('salons').select('id', { count: 'exact', head: true }).eq('owner_id', user.id),
    ]);
    const vierge = (bk.count ?? 0) === 0 && (sl.count ?? 0) === 0;
    if (!neuf || !vierge || !(providers.includes('google') || providers.includes('apple')) || providers.includes('email'))
      throw new AppError(403, 'NO_PRO_ACCOUNT', 'Aucun compte professionnel associé à ces identifiants.');
    const up = await db.from('profiles').update({ role: 'pro' }).eq('id', user.id);
    if (up.error) throw up.error;
    await db.auth.admin.updateUserById(user.id, { user_metadata: { ...user.user_metadata, role: 'pro' } });
    reply.status(204);
    return null;
  });

  /** Renvoi de l'e-mail de confirmation (code + lien) à un compte non confirmé (celui du portail). */
  app.post('/auth/resend-confirmation', { ...limit, schema: { body: emailLinkSchema } }, async (req, reply) => {
    guard(req, 'resend', req.body.email, req.body);
    const { email, next } = req.body;
    const portail = portailOf(req.body.role, next);
    const user = await accountFor(email, portail);
    // Adresse inconnue : même réponse qu'un envoi réussi (pas d'oracle « ce compte existe-t-il ? »).
    if (!user) {
      reply.status(204);
      return null;
    }
    if (user.email_confirmed_at) throw conflict('ALREADY_CONFIRMED', 'Cette adresse est déjà confirmée : connectez-vous.');
    const detail = await db.auth.admin.getUserById(user.id);
    const to = redirect(detail.data.user?.app_metadata?.mdp_a_choisir === true ? '/connexion/mot-de-passe' : '/connexion/retour', next);
    const gen = await db.auth.admin.generateLink({ type: 'magiclink', email: user.email, options: { redirectTo: to } });
    if (gen.error) throw gen.error;
    await sendMail(req.log, { to: email, ...confirmationMail(mailLink(req, gen.data.properties, to, portail), gen.data.properties.email_otp) });
    reply.status(204);
    return null;
  });

  /**
   * Lien de connexion sans mot de passe : vers le compte DU PORTAIL seulement (jamais pour entrer dans
   * l'autre application, 16 nov. 2026) — même réponse 204 quoi qu'il arrive.
   */
  app.post('/auth/magic-link', { ...limit, schema: { body: emailLinkSchema } }, async (req, reply) => {
    guard(req, 'magic-link', req.body.email, req.body);
    const { email, next } = req.body;
    const portail = portailOf(req.body.role, next);
    const user = await accountFor(email, portail);
    if (!user) {
      reply.status(204);
      return null;
    }
    const to = redirect('/connexion/retour', next);
    const gen = await db.auth.admin.generateLink({ type: 'magiclink', email: user.email, options: { redirectTo: to } });
    if (gen.error) throw gen.error;
    await sendMail(req.log, { to: email, ...magicLinkMail(mailLink(req, gen.data.properties, to, portail)) });
    reply.status(204);
    return null;
  });

  /** Mot de passe oublié : celui du compte DU PORTAIL (client par défaut). */
  app.post('/auth/password-reset', { ...limit, schema: { body: emailLinkSchema } }, async (req, reply) => {
    guard(req, 'reset', req.body.email, req.body);
    const { email } = req.body;
    const portail: Portail = req.body.role === 'pro' ? 'pro' : 'client';
    const user = await accountFor(email, portail);
    if (!user) {
      reply.status(204);
      return null;
    }
    const to = new URL('/connexion/mot-de-passe', config.webUrl).toString();
    const gen = await db.auth.admin.generateLink({ type: 'recovery', email: user.email, options: { redirectTo: to } });
    if (gen.error) throw gen.error;
    await sendMail(req.log, { to: email, ...recoveryMail(mailLink(req, gen.data.properties, to, portail)) });
    reply.status(204);
    return null;
  });

  // ---------------------------------------------------------------------------------------
  // ANTI-ROBOTS (23 nov. 2026) : casse-tête commun à toutes les portes (`lib/antibot.ts`).
  // ---------------------------------------------------------------------------------------
  app.get('/auth/challenge', { config: { rateLimit: { max: 60, timeWindow: '10 minutes', keyGenerator: (req: FastifyRequest) => `challenge:${req.ip}` } } }, async (_req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return newChallenge();
  });

  /**
   * CONNEXION PAR MOT DE PASSE PAR L'API (23 nov. 2026) : preuve anti-robots + verrou par adresse.
   * Après `LOGIN_MAX_FAILS` mots de passe faux en 15 min sur une même adresse, elle est verrouillée
   * 15 min (on ne devine pas un mot de passe par milliers d'essais) ; une adresse IP a
   * `LOGIN_MAX_PER_IP` essais par quart d'heure, toutes adresses confondues. `proofFor` = l'adresse
   * tapée : la même preuve vaut pour ses adresses internes (même adresse sur les deux portails).
   */
  const LOGIN_MAX_FAILS = 8;
  const LOGIN_MAX_PER_IP = 40;
  const Q = 15 * 60_000;
  app.post('/auth/login', { config: { rateLimit: { max: 60, timeWindow: '15 minutes', keyGenerator: (req: FastifyRequest) => `login:${req.ip}` } }, schema: { body: passwordLoginSchema } }, async (req, reply) => {
    const { email, password } = req.body;
    const sujet = req.body.proofFor ?? email;
    if (email !== sujet && email !== aliasOf(sujet, 'client') && email !== aliasOf(sujet, 'pro')) throw badRequest('PROOF_INVALID', 'Vérification de sécurité expirée. Réessayez.');
    guard(req, 'login', sujet, req.body, true);
    if (seen(`login-fail:${sujet}`, Q) >= LOGIN_MAX_FAILS) {
      throw new AppError(429, 'LOGIN_LOCKED', 'Trop d’essais de mot de passe. Réessayez dans 15 minutes, ou choisissez « Mot de passe oublié ».');
    }
    if (hit(`login-ip:${req.ip}`, Q) > LOGIN_MAX_PER_IP) throw new AppError(429, 'RATE_LIMITED', 'Trop de tentatives. Réessayez dans quelques minutes.');
    const res = await anon.auth.signInWithPassword({ email, password });
    reply.header('Cache-Control', 'private, no-store');
    if (res.error || !res.data.session) {
      const code = (res.error as { code?: string } | null)?.code ?? '';
      if (code === 'email_not_confirmed') throw new AppError(400, 'EMAIL_NOT_CONFIRMED', 'Votre adresse n’est pas encore confirmée : demandez un nouveau code.');
      if (code === 'invalid_credentials' || res.error?.status === 400) {
        hit(`login-fail:${sujet}`, Q);
        throw new AppError(400, 'INVALID_CREDENTIALS', 'E-mail ou mot de passe incorrect.');
      }
      req.log.error({ err: res.error }, 'login');
      throw new AppError(503, 'LOGIN_UNAVAILABLE', 'Connexion momentanément indisponible. Réessayez dans un instant.');
    }
    forget(`login-fail:${sujet}`);
    const s = res.data.session;
    return { accessToken: s.access_token, refreshToken: s.refresh_token, expiresAt: s.expires_at ?? null };
  });

  // ---------------------------------------------------------------------------------------
  // CONNEXION PAR NUMÉRO, CODE ENVOYÉ PAR WHATSAPP (23 nov. 2026, demande du propriétaire).
  //
  // Règles et défenses anti-robots : `lib/phoneOtp.ts`. Les codes vivent dans `auth_phone_codes`
  // (migration 0060, empreinte HMAC seulement). Le compte d'un numéro vit sous une adresse interne
  // PAR PORTAIL (`<rôle>-wa-<empreinte>@alias…`) : un même numéro peut avoir un compte client et un
  // compte pro, jamais l'un pour l'autre (règle n° 4). Le numéro du profil est celui VÉRIFIÉ ici.
  // ---------------------------------------------------------------------------------------
  const phoneAlias = (phone: string, role: Portail) =>
    `${role}-wa-${createHash('sha256').update(phone).digest('hex').slice(0, 24)}@${ALIAS_DOMAIN}`;
  const phoneLimit = (prefix: string, max: number) => ({
    config: {
      rateLimit: {
        max,
        timeWindow: '15 minutes',
        keyGenerator: (req: FastifyRequest) => `${prefix}:${String((req.body as { phone?: string } | null)?.phone ?? '').replace(/\D/g, '').slice(-9)}`,
      },
    },
  });
  const attendre = (s: number) =>
    new AppError(
      429,
      'OTP_WAIT',
      s >= 120 ? `Patientez ${Math.ceil(s / 60)} minutes avant de redemander un code.` : `Patientez ${s} secondes avant de redemander un code.`,
      { retryIn: s },
    );
  const plafond = () =>
    new AppError(429, 'OTP_LIMIT', 'Trop de codes demandés pour ce numéro. Réessayez plus tard, ou connectez-vous par e-mail.');
  const H = 3_600_000;
  const depuis = (ms: number) => new Date(Date.now() - ms).toISOString();
  const count = async (col: 'phone' | 'ip' | null, value: string, sinceMs: number) => {
    let q = db.from('auth_phone_codes').select('id', { count: 'exact', head: true }).eq('delivered', true).gte('created_at', depuis(sinceMs));
    if (col) q = q.eq(col, value);
    const res = await q;
    if (res.error) throw res.error;
    return res.count ?? 0;
  };

  /** Casse-tête à résoudre avant un envoi (preuve de travail, invisible pour la personne). */
  app.get('/auth/phone/challenge', { config: { rateLimit: { max: 30, timeWindow: '10 minutes' } } }, async (_req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return newChallenge();
  });

  app.post('/auth/phone/code', { ...phoneLimit('wa-send', 4), schema: { body: phoneCodeSchema } }, async (req, reply) => {
    if (!(await whatsappReady(req.log))) throw new AppError(503, 'WHATSAPP_UNAVAILABLE', 'Connexion par WhatsApp indisponible pour le moment. Connectez-vous par e-mail.');
    const { phone, lang, challenge, nonce } = req.body;
    const role: Portail = req.body.role === 'pro' ? 'pro' : 'client';
    if (!isLoginMobile(phone)) throw badRequest('PHONE_NOT_MOBILE', 'Entrez un numéro de mobile algérien (05, 06, 07) ou français (06, 07).');
    guard(req, 'whatsapp', phone, { challenge, nonce }, true);
    const ip = req.ip;

    // Délai croissant et plafonds du numéro.
    const derniers = await db
      .from('auth_phone_codes')
      .select('created_at')
      .eq('phone', phone)
      .eq('delivered', true)
      .gte('created_at', depuis(H))
      .order('created_at', { ascending: false });
    if (derniers.error) throw derniers.error;
    const heure = derniers.data ?? [];
    const wait = waitAfter(heure.length, heure[0] ? new Date(heure[0].created_at as string) : null);
    if (wait > 0) throw attendre(wait);
    if (heure.length >= PHONE_MAX_PER_HOUR || (await count('phone', phone, 24 * H)) >= PHONE_MAX_PER_DAY) throw plafond();
    // Plafonds de l'adresse IP, tous numéros confondus.
    if ((await count('ip', ip, H)) >= IP_MAX_PER_HOUR || (await count('ip', ip, 24 * H)) >= IP_MAX_PER_DAY) throw plafond();
    // Plafond de la plateforme : au-delà, la facture s'arrête là.
    if ((await count(null, '', 24 * H)) >= config.WHATSAPP_DAILY_CAP) {
      req.log.error({ cap: config.WHATSAPP_DAILY_CAP }, 'whatsapp plafond quotidien atteint');
      throw new AppError(503, 'WHATSAPP_UNAVAILABLE', 'Connexion par WhatsApp indisponible pour le moment. Connectez-vous par e-mail.');
    }
    // Sous-plafond pour la France : un message y coûte plusieurs fois plus cher qu'en Algérie.
    if (phone.startsWith('+33')) {
      const fr = await db
        .from('auth_phone_codes')
        .select('id', { count: 'exact', head: true })
        .eq('delivered', true)
        .like('phone', '+33%')
        .gte('created_at', depuis(24 * H));
      if (fr.error) throw fr.error;
      if ((fr.count ?? 0) >= config.WHATSAPP_DAILY_CAP_FR) {
        req.log.error({ cap: config.WHATSAPP_DAILY_CAP_FR }, 'whatsapp plafond France atteint');
        throw new AppError(503, 'WHATSAPP_UNAVAILABLE', 'Connexion par WhatsApp indisponible pour le moment. Connectez-vous par e-mail.');
      }
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const wamid = await sendWhatsAppCode(req.log, phone, code, lang);
    const ref = randomBytes(16).toString('base64url');
    const expiresAt = new Date(Date.now() + CODE_TTL_MIN * 60_000);
    // Seul le DERNIER code est valable : les précédents encore ouverts sont fermés.
    const fermer = await db.from('auth_phone_codes').update({ expires_at: new Date().toISOString() }).eq('phone', phone).eq('role', role).is('consumed_at', null);
    if (fermer.error) req.log.error({ err: fermer.error }, 'otp fermeture');
    const ins = await db.from('auth_phone_codes').insert({ phone, role, code_hash: codeHash(phone, role, code), ip, expires_at: expiresAt.toISOString(), wamid, ref });
    if (ins.error) throw ins.error;
    // Ménage : rien n'est gardé plus de deux jours.
    void db
      .from('auth_phone_codes')
      .delete()
      .lt('created_at', depuis(48 * H))
      .then(() => undefined);

    const envoyes = heure.length + 1;
    reply.header('Cache-Control', 'private, no-store');
    return {
      expiresAt: expiresAt.toISOString(),
      /** Secondes avant de pouvoir redemander ; `null` = plus de renvoi possible pour l'heure. */
      resendIn: envoyes >= PHONE_MAX_PER_HOUR ? null : RESEND_WAIT_S[envoyes - 1],
      /** Suivi de livraison de CET envoi (`GET /auth/phone/status?ref=`). */
      ref,
    };
  });

  /** Le bouton « Continuer avec WhatsApp » n'apparaît que si le canal est prêt (modèle approuvé par Meta). */
  app.get('/auth/phone/available', { config: { rateLimit: { max: 120, timeWindow: '10 minutes' } } }, async (req, reply) => {
    reply.header('Cache-Control', 'public, max-age=300');
    return { available: await whatsappReady(req.log) };
  });

  /**
   * Sort d'UN envoi, d'après le webhook de Meta : `pending` (rien reçu encore), `sent`, `delivered`,
   * `read` ou `failed`. L'écran attend ce statut avant de demander le code (24 nov. 2026).
   */
  app.get('/auth/phone/status', { config: { rateLimit: { max: 120, timeWindow: '10 minutes' } } }, async (req, reply) => {
    const ref = String((req.query as { ref?: string }).ref ?? '');
    reply.header('Cache-Control', 'private, no-store');
    if (!/^[A-Za-z0-9_-]{16,40}$/.test(ref)) return { status: 'pending' };
    const res = await db.from('auth_phone_codes').select('wa_status').eq('ref', ref).maybeSingle();
    if (res.error) throw res.error;
    return { status: (res.data?.wa_status as string | null) ?? 'pending' };
  });

  app.post('/auth/phone/verify', { ...phoneLimit('wa-check', 10), schema: { body: phoneVerifySchema } }, async (req, reply) => {
    const { phone, code } = req.body;
    const role: Portail = req.body.role === 'pro' ? 'pro' : 'client';
    const res = await db.rpc('auth_phone_code_check', { p_phone: phone, p_role: role, p_hash: codeHash(phone, role, code), p_max: CODE_MAX_ATTEMPTS });
    if (res.error) throw res.error;
    const etat = res.data as string;
    if (etat === 'invalid') throw badRequest('CODE_INVALID', 'Code incorrect. Vérifiez le code reçu sur WhatsApp.');
    if (etat === 'locked') throw badRequest('CODE_LOCKED', 'Trop d’essais avec ce code. Demandez-en un nouveau.');
    if (etat !== 'ok') throw badRequest('CODE_EXPIRED', 'Ce code a expiré. Demandez-en un nouveau.');

    // Le compte de CE portail pour ce numéro, créé à la première connexion (déjà confirmé).
    const email = phoneAlias(phone, role);
    let user = await findUser(email);
    let isNew = false;
    if (!user) {
      const created = await db.auth.admin.createUser({ email, email_confirm: true, user_metadata: { role, phone, login: 'whatsapp' } });
      if (created.error || !created.data.user) {
        req.log.error({ err: created.error }, 'phone createUser');
        throw new AppError(500, 'PHONE_LOGIN_FAILED', 'Connexion impossible pour le moment. Réessayez dans un instant.');
      }
      isNew = true;
      user = { id: created.data.user.id, email, email_confirmed_at: new Date().toISOString(), user_metadata: { role } };
      reconnaitreRetour(req, created.data.user.id, null, phone);
    } else if ((await roleOf(user)) !== role) {
      throw badRequest('NO_ACCOUNT', role === 'pro' ? 'Aucun compte professionnel associé à ces identifiants.' : 'Aucun compte client associé à ces identifiants.');
    }
    // Numéro vérifié : c'est lui qui figure au profil (rendez-vous, fiche client, rappels).
    const upd = await db.from('profiles').update({ phone }).eq('id', user.id);
    if (upd.error) req.log.error({ err: upd.error }, 'phone profil');

    const link = await db.auth.admin.generateLink({ type: 'magiclink', email });
    const otp = link.data?.properties?.email_otp;
    const verified = otp ? await anon.auth.verifyOtp({ email, token: otp, type: 'email' }) : null;
    if (link.error || !verified || verified.error || !verified.data.session) {
      req.log.error({ err: link.error ?? verified?.error }, 'phone session');
      throw new AppError(500, 'PHONE_LOGIN_FAILED', 'Connexion impossible pour le moment. Réessayez dans un instant.');
    }
    reply.header('Cache-Control', 'private, no-store');
    const s = verified.data.session;
    return { accessToken: s.access_token, refreshToken: s.refresh_token, expiresAt: s.expires_at ?? null, isNew };
  });
};

export default authRoutes;
