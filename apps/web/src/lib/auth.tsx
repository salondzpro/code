/**
 * Session et connexion, par E-MAIL (comme les outils du métier) : mot de passe pour le
 * quotidien, lien de connexion envoyé par e-mail en secours, réinitialisation du mot de
 * passe. L'adresse est vérifiée à l'inscription par le lien de confirmation de Supabase.
 * Le numéro de téléphone n'est plus un moyen de connexion : c'est une donnée du profil,
 * obligatoire et contrôlée dans sa forme seulement (aucun SMS envoyé).
 *
 * Les comptes de démonstration vivent ENTIÈREMENT dans le navigateur (`@/demo`) : une session
 * factice est posée ici, et l'API client répond depuis le monde local. Aucun serveur sollicité.
 */
import { provenance } from './acquisition';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type { Session, User } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, queryKeys } from '@salondz/api-client';
import { demoAccountFor, nettoyerEmail, type UserRole } from '@salondz/constants';
import { api } from './api';
import { preuve } from './antibot';
import { sessionGardee, supabase } from './supabase';
import { fermerCopie, ouvrirCopie } from './horsLigne';
import { currentDemo, startDemo, stopDemo, DEMO_USER_IDS } from '@/demo/session';
import { stopActingAs } from './actingAs';
import { t } from '@/i18n';
import { HOME } from './flavor';

/** Session factice d'un compte de démonstration : même forme qu'une session Supabase pour le reste de l'app. */
function demoSession(): Session | null {
  const acct = currentDemo();
  if (!acct) return null;
  const id = DEMO_USER_IDS[acct.key];
  const user = { id, email: acct.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { full_name: acct.fullName, role: acct.role }, created_at: '2026-06-01T10:00:00.000Z' } as unknown as User;
  return { access_token: 'demo', refresh_token: 'demo', token_type: 'bearer', expires_in: 86_400, expires_at: Math.floor(Date.now() / 1000) + 86_400, user } as Session;
}

/** Page qui reçoit les liens envoyés par e-mail (confirmation, connexion, mot de passe). */
/** Attend au plus `ms` : rend la valeur, ou `null` si le délai est passé (ou en cas d'échec). */
function borne<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const minuterie = setTimeout(() => resolve(null), ms);
    p.then(
      (v) => {
        clearTimeout(minuterie);
        resolve(v);
      },
      () => {
        clearTimeout(minuterie);
        resolve(null);
      },
    );
  });
}

/**
 * Mot de passe tapé à l'inscription, le temps de saisir le code : EN MÉMOIRE seulement, jamais écrit sur
 * l'appareil. Envoyé avec le code, il devient celui du compte.
 */
let enAttente: { email: string; role: UserRole; password: string } | null = null;

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
  /** Connexion par e-mail et mot de passe. */
  /** `proofFor` : l'adresse tapée quand `email` est son adresse interne (même preuve anti-robots). */
  signInWithPassword: (email: string, password: string, proofFor?: string) => Promise<void>;
  /**
   * Inscription : crée le compte (rôle en métadonnée, lu par le trigger de profil) et envoie
   * un code et un lien. Renvoie `false` : il faut d'abord saisir le code ou toucher le lien
   * (`true` seulement si le serveur ouvre la session tout de suite).
   */
  signUpWithPassword: (
    email: string,
    password: string,
    role: UserRole,
    next: string,
    extra?: { fullName?: string; gender?: 'male' | 'female'; phone?: string },
  ) => Promise<boolean>;
  /** Code reçu par e-mail : ouvre la session. `true` = un mot de passe reste à choisir. */
  confirmCode: (email: string, code: string, role: UserRole) => Promise<boolean>;
  /** Lien de connexion par e-mail (sans mot de passe). */
  sendMagicLink: (email: string, next: string, role?: UserRole) => Promise<void>;
  /** Renvoie le lien de confirmation d'inscription. */
  resendConfirmation: (email: string, next: string, role?: UserRole) => Promise<void>;
  /** E-mail de réinitialisation du mot de passe (du compte de CE portail : `role`). */
  sendPasswordReset: (email: string, role?: UserRole) => Promise<void>;
  /** Nouveau mot de passe (session ouverte par le lien de réinitialisation). */
  updatePassword: (password: string) => Promise<void>;
  /** Comptes de démonstration : numéro + code fixe → vraie session par l'API. */
  /** Compte de démonstration : adresse e-mail (accès direct) ou ancien numéro. */
  demoLogin: (identifier: string) => Promise<void>;
  /** `voile: false` : déconnexion technique (contrôle de portail), sans voile « Déconnexion… ». */
  signOut: (options?: { voile?: boolean; local?: boolean }) => Promise<void>;
  /** Une déconnexion est en cours : les boutons « Se déconnecter » affichent leur indicateur. */
  signingOut: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [session, setSession] = useState<Session | null>(() => demoSession());
  const [loading, setLoading] = useState(() => !currentDemo());

  useEffect(() => {
    let mounted = true;
    const poser = (s: Session | null) => {
      if (s) ouvrirCopie(qc, s.user.id);
      setSession(s);
      setLoading(false);
    };
    // Réseau lent ou coupé : la session gardée ouvre l'application, sa vérification suit (`sessionGardee`).
    // Jamais sur une page qui OUVRE une session (retour Google, lien d'e-mail) : ce serait l'ancien compte.
    const secours = setTimeout(() => {
      if (/access_token=|\/connexion|\/lien/.test(window.location.href)) return;
      const s = sessionGardee();
      if (mounted && !currentDemo() && s) poser(s);
    }, 1_500);
    supabase.auth.getSession().then(({ data }) => {
      clearTimeout(secours);
      if (!mounted || currentDemo()) return;
      poser(data.session ?? sessionGardee());
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      if (currentDemo()) return;
      if (event === 'SIGNED_OUT') fermerCopie();
      poser(next ?? (event === 'INITIAL_SESSION' ? sessionGardee() : null));
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        qc.invalidateQueries({ queryKey: queryKeys.me });
        if (event === 'SIGNED_OUT') qc.clear();
      }
    });
    return () => {
      mounted = false;
      clearTimeout(secours);
      sub.subscription.unsubscribe();
    };
  }, [qc]);

  // Connexion PAR L'API (23 nov. 2026, anti-robots) : preuve de travail + verrou après trop
  // d'essais sur une adresse ; la session rendue est posée ici.
  const signInWithPassword = useCallback(async (email: string, password: string, proofFor?: string) => {
    email = nettoyerEmail(email);
    const sujet = nettoyerEmail(proofFor ?? email);
    const res = await api.auth.login({ email, password, ...(proofFor ? { proofFor: sujet } : {}), ...(await preuve(sujet)) });
    const { error } = await supabase.auth.setSession({ access_token: res.accessToken, refresh_token: res.refreshToken });
    if (error) throw error;
  }, []);

  const signUpWithPassword = useCallback(
    async (email: string, password: string, role: UserRole, next: string, extra?: { fullName?: string; gender?: 'male' | 'female'; phone?: string }) => {
      // Compte créé par l'API, qui envoie un code et un lien (23 déc. 2026, pro comme cliente) : pas de
      // session avant l'un ou l'autre.
      email = nettoyerEmail(email);
      const acq = provenance();
      const res = await api.auth.signup({ email, password, role, next, ...(extra ?? {}), ...(acq ? { acq } : {}), ...(await preuve(email)) });
      if (!res?.opened) {
        enAttente = { email, role, password };
        return false;
      }
      // `login` : l'adresse interne quand la vraie sert déjà à un compte de l'autre côté (16 nov. 2026).
      const { error } = await supabase.auth.signInWithPassword({ email: res.login ?? email, password });
      if (error) throw error;
      return true;
    },
    [],
  );

  const confirmCode = useCallback(async (email: string, code: string, role: UserRole) => {
    email = nettoyerEmail(email);
    const password = enAttente?.email === email && enAttente.role === role ? enAttente.password : undefined;
    const res = await api.auth.confirmCode({ email, code, role, ...(password ? { password } : {}) });
    const { error } = await supabase.auth.setSession({ access_token: res.accessToken, refresh_token: res.refreshToken });
    if (error) throw error;
    enAttente = null;
    return res.choosePassword;
  }, []);

  // Le portail (`role`) dit QUEL compte de l'adresse est visé : un lien n'ouvre jamais l'autre côté.
  const sendMagicLink = useCallback(async (email: string, next: string, role?: UserRole) => {
    await api.auth.magicLink({ email, next, role, ...(await preuve(email)) });
  }, []);

  const resendConfirmation = useCallback(async (email: string, next: string, role?: UserRole) => {
    await api.auth.resendConfirmation({ email, next, role, ...(await preuve(email)) });
  }, []);

  const sendPasswordReset = useCallback(async (email: string, role?: UserRole) => {
    await api.auth.passwordReset({ email, next: HOME, role, ...(await preuve(email)) });
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
  }, []);

  const demoLogin = useCallback(
    async (identifier: string) => {
      if (!demoAccountFor(identifier)) throw new Error('Compte de démonstration inconnu.');
      // Une vraie session ouverte à côté serait ambiguë : on la ferme d'abord (cet appareil seulement).
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      startDemo(identifier);
      qc.clear();
      setSession(demoSession());
      setLoading(false);
    },
    [qc],
  );

  /**
   * DÉCONNEXION FIABLE (24 oct. 2026). Le bouton « Se déconnecter » semblait ne rien faire :
   *   - `supabase.auth.signOut()` (portée globale) appelle le serveur, et sur une erreur réseau il
   *     rend une erreur SANS effacer la session locale. On restait connecté, la navigation vers
   *     `/intro` voyait la session et renvoyait aussitôt dans l'application ;
   *   - le retrait du jeton de notification attendait jusqu'à plusieurs secondes, sans rien à
   *     l'écran, et les menus se refermaient avant la fin : on croyait le geste perdu ;
   *   - rien n'empêchait un second appui.
   * Désormais : une seule déconnexion à la fois (les appuis suivants attendent la même), chaque
   * étape réseau est BORNÉE dans le temps, et la session locale est TOUJOURS effacée à la fin,
   * réseau ou pas. `signingOut` est publié pour que chaque bouton affiche son indicateur, et un
   * voile plein écran couvre la transition.
   */
  const [signingOut, setSigningOut] = useState(false);
  const enCours = useRef<Promise<void> | null>(null);

  const signOut = useCallback((options?: { voile?: boolean; local?: boolean }): Promise<void> => {
    if (enCours.current) return enCours.current;
    const run = (async () => {
      if (options?.voile !== false) setSigningOut(true);
      try {
        // Un administrateur qui pilotait un salon : le jeton de pilotage ne doit pas survivre à sa
        // session — il partirait avec les requêtes de la personne suivante.
        stopActingAs();
        if (currentDemo()) {
          stopDemo();
          qc.clear();
          setSession(null);
          return;
        }
        /**
         * DÉTACHER LES NOTIFICATIONS AVANT DE FERMER LA SESSION. Sans cela, le jeton de cet appareil
         * reste rattaché au compte : sur un téléphone partagé, la personne suivante recevrait les
         * rendez-vous d'un autre. L'ordre compte : une fois la session fermée, l'API refuserait le
         * retrait. Jamais bloquant, et borné : un réseau lent n'empêche pas de se déconnecter.
         */
        await borne(
          (async () => {
            const [{ disableWebPush }, { api }] = await Promise.all([import('./webpush'), import('./api')]);
            await disableWebPush(api);
          })(),
          4000,
        );
        // SESSIONS ILLIMITÉES PAR APPAREIL (4 déc. 2026, demande du propriétaire) : se déconnecter ne
        // ferme QUE la session de CET appareil — révoquée côté serveur (ses notifications s'arrêtent :
        // `push_sessions_alive`), jamais celles des autres téléphones, tablettes ou ordinateurs du compte.
        // Avant, la fermeture était globale et déconnectait tous les appareils d'un coup.
        fermerCopie();
        const fin = await borne(supabase.auth.signOut({ scope: 'local' }), 4000);
        if (!fin || fin.error) await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
        qc.clear();
        setSession(null);
      } finally {
        enCours.current = null;
        // Le voile reste le temps que l'écran suivant (le portail) s'affiche : retiré tout de
        // suite, il laissait voir un écran vide entre la page quittée et le portail.
        setTimeout(() => setSigningOut(false), 450);
      }
    })();
    enCours.current = run;
    return run;
  }, [qc]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      signInWithPassword,
      signUpWithPassword,
      confirmCode,
      sendMagicLink,
      resendConfirmation,
      sendPasswordReset,
      updatePassword,
      demoLogin,
      signOut,
      signingOut,
    }),
    [session, loading, signInWithPassword, signUpWithPassword, confirmCode, sendMagicLink, resendConfirmation, sendPasswordReset, updatePassword, demoLogin, signOut, signingOut],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      {signingOut && <SigningOutVeil />}
    </AuthContext.Provider>
  );
}

/**
 * Voile pendant la déconnexion : l'écran ne doit ni rester interactif (on agirait sur un compte qui
 * s'en va), ni sembler figé. Un indicateur et un mot, rien d'autre.
 */
function SigningOutVeil() {
  return (
    <div className="signout-veil" role="status" aria-live="polite">
      <div>
        <span className="btn-spin" aria-hidden />
        <span>{t('Déconnexion…')}</span>
      </div>
    </div>
  );
}

/**
 * Le geste complet « Se déconnecter » : déconnexion, puis retour au portail. Tous les boutons de
 * déconnexion passent par ici — une seule destination (`/intro`, la porte d'entrée unique), un
 * seul état d'attente (`enCours`).
 *
 * `avant` : à faire une fois la déconnexion TERMINÉE, juste avant de partir (refermer un menu).
 * Le menu restait auparavant fermé dès l'appui, et la déconnexion se poursuivait sans rien montrer.
 */
export function useSignOut(): { seDeconnecter: (avant?: () => void) => Promise<void>; enCours: boolean } {
  const { signOut, signingOut } = useAuth();
  const navigate = useNavigate();
  const seDeconnecter = useCallback(
    async (avant?: () => void) => {
      // Quitter l'espace pro ramène à SA porte (13 nov. 2026) : l'ouverture « Salon DZ Pro ».
      const pro = window.location.pathname === '/pro' || window.location.pathname.startsWith('/pro/');
      await signOut();
      avant?.();
      navigate(pro ? '/pro/bienvenue' : '/intro', { replace: true });
    },
    [signOut, navigate],
  );
  return { seDeconnecter, enCours: signingOut };
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth() doit être utilisé sous <AuthProvider>');
  return ctx;
}

export type AuthErrorKind =
  | 'no_account'
  | 'unconfirmed'
  | 'credentials'
  | 'exists'
  | 'rate'
  | 'expired'
  | 'password'
  | 'email'
  | 'network'
  /** Bon mot de passe, mauvais portail : compte professionnel sur le portail client, ou l'inverse. */
  | 'wrong_portal'
  | 'other';

/**
 * Toute erreur d'authentification est traduite ici, en français, à partir du CODE renvoyé
 * par Supabase quand il existe et sinon du message. Jamais de texte anglais brut à l'écran :
 * le dernier recours est un message générique.
 */
export const PRO_EMAIL_EXISTS_TEXT =
  'Cette adresse e-mail est déjà associée à un compte professionnel Salon DZ. Connectez-vous, ou récupérez votre accès.';

const API_KINDS: Record<string, AuthErrorKind> = {
  NO_ACCOUNT: 'no_account',
  INVALID_CREDENTIALS: 'credentials',
  EMAIL_NOT_CONFIRMED: 'unconfirmed',
  LOGIN_LOCKED: 'rate',
  EMAIL_EXISTS: 'exists',
  PRO_EMAIL_EXISTS: 'exists',
  PRO_PHONE_EXISTS: 'exists',
  ALREADY_CONFIRMED: 'exists',
  EMAIL_INVALID: 'email',
  EMAIL_QUOTA: 'rate',
  RATE_LIMITED: 'rate',
};

export function describeAuthError(err: unknown): { kind: AuthErrorKind; text: string } {
  // Erreurs de NOTRE API : déjà en français, avec un code métier.
  if (err instanceof ApiError) {
    if (err.isNetwork) return { kind: 'network', text: t("Connexion perdue. Vérifiez votre réseau et réessayez.") };
    // Nos propres refus 429 portent déjà leur phrase en français (verrou de connexion, codes).
    if (err.status === 429 && ['LOGIN_LOCKED', 'CODE_LOCKED', 'OTP_WAIT', 'OTP_LIMIT'].includes(err.code)) return { kind: 'rate', text: t(err.message) };
    if (err.status === 429) return { kind: 'rate', text: t("Trop de tentatives. Réessayez dans quelques minutes.") };
    if (err.code === 'PRO_EMAIL_EXISTS') return { kind: 'exists', text: t(PRO_EMAIL_EXISTS_TEXT) };
    if (err.code === 'PRO_PHONE_EXISTS') return { kind: 'exists', text: t('Ce numéro a déjà un compte professionnel Salon DZ. Connectez-vous avec l’adresse de ce compte.') };
    // Champ refusé par le serveur : la phrase dit lequel, l'erreur s'affiche sous ce champ (11 déc. 2026).
    if (err.code === 'VALIDATION_ERROR') {
      const champ = String((err.details as { path?: string }[] | undefined)?.[0]?.path ?? '').replace(/^\//, '').split('/')[0];
      const kind: AuthErrorKind = champ === 'email' || champ === 'proofFor' ? 'email' : champ === 'password' ? 'password' : 'other';
      const texte = err.message && err.message !== 'Données invalides' ? err.message : 'Certaines informations sont invalides. Vérifiez puis réessayez.';
      return { kind, text: t(texte) };
    }
    return { kind: API_KINDS[err.code] ?? 'other', text: t(err.message || 'Une erreur est survenue. Réessayez.') };
  }
  const e = err as { code?: string; message?: string; status?: number } | null;
  const code = (e?.code ?? '').toLowerCase();
  const msg = (e?.message ?? (typeof err === 'string' ? err : '')).toLowerCase();
  const has = (...needles: string[]) => needles.some((n) => code === n || msg.includes(n));

  if (has('signups not allowed for otp', 'signup_disabled', 'otp_disabled', 'user_not_found', 'user not found'))
    return { kind: 'no_account', text: t("Aucun compte n’est associé à cette adresse.") };
  if (has('email_not_confirmed', 'email not confirmed'))
    return { kind: 'unconfirmed', text: t("Votre adresse n’est pas encore confirmée : demandez un nouveau code.") };
  if (has('invalid_credentials', 'invalid login credentials'))
    return { kind: 'credentials', text: t("E-mail ou mot de passe incorrect.") };
  if (has('user_already_exists', 'email_exists', 'already registered', 'already exists', 'un compte existe déjà'))
    return { kind: 'exists', text: t("Un compte existe déjà avec cette adresse. Connectez-vous, ou réinitialisez votre mot de passe.") };
  if (has('over_email_send_rate_limit', 'email rate limit')) {
    // Quota d'envoi d'e-mails du service (et non une faute de l'utilisateur) : on le dit.
    return {
      kind: 'rate',
      text: t("Le service ne peut plus envoyer d’e-mail pour le moment. Réessayez dans une heure, ou connectez-vous si votre compte existe déjà."),
    };
  }
  if (has('over_request_rate_limit', 'rate limit', 'too many requests', 'security purposes')) {
    const m = msg.match(/after (\d+) seconds/);
    return {
      kind: 'rate',
      text: m ? `Patientez ${m[1]} secondes avant de redemander un e-mail.` : 'Trop de tentatives. Réessayez dans quelques minutes.',
    };
  }
  if (has('otp_expired', 'token has expired', 'link is invalid', 'expired', 'invalid or has expired', 'access_denied'))
    return { kind: 'expired', text: t("Ce lien a expiré ou a déjà servi. Demandez-en un nouveau.") };
  if (has('weak_password', 'password should be at least', 'password is too weak'))
    return { kind: 'password', text: t("Mot de passe trop court : 8 caractères au minimum.") };
  if (has('same_password', 'should be different from the old password'))
    return { kind: 'password', text: t("Choisissez un mot de passe différent de l’ancien.") };
  if (has('email_address_invalid', 'invalid email', 'unable to validate email', 'is invalid', 'validation_failed'))
    return { kind: 'email', text: t("Adresse e-mail invalide.") };
  if (has('failed to fetch', 'network', 'networkerror', 'load failed', 'fetch'))
    return { kind: 'network', text: t("Connexion perdue. Vérifiez votre réseau et réessayez.") };
  if (e?.status && e.status >= 500) return { kind: 'other', text: t("Le service est momentanément indisponible. Réessayez dans un instant.") };
  return { kind: 'other', text: t("Une erreur est survenue. Réessayez.") };
}

/** Message lisible pour les erreurs de connexion les plus courantes de Supabase. */
export function authErrorText(err: unknown): string {
  return describeAuthError(err).text;
}
