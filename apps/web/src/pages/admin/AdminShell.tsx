/**
 * Espace d'administration de la place de marché — coque et navigation (voir `docs/ADMIN.md`).
 *
 * Le garde est SERVEUR : chaque route `/v1/admin/*` passe par `requireAdmin`. Ce qui suit ne fait
 * qu'afficher — cacher un écran ne protège rien, et une adresse devinée ne donne rien.
 *
 * L'espace reprend les primitives du design (cartes, listes, pastilles) : ce n'est pas un autre
 * produit, c'est le même outil vu de l'autre côté du comptoir. Seul l'en-tête change, pour qu'on
 * sache à tout instant qu'on agit en tant que plateforme et non en tant que salon.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, Outlet, Navigate, useLocation } from 'react-router';
import { Activity, BellRing, CalendarSearch, ChartNoAxesColumn, ChevronRight, Clapperboard, ContactRound, LayoutGrid, LifeBuoy, LockKeyhole, LogOut, Menu, Settings, ShieldAlert, Store, Video, Wallet } from 'lucide-react';
import { ApiError, useAdminMe, useApi } from '@salondz/api-client';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { Button, I } from '@/components/ui';
import { Wordmark } from '@/components/Wordmark';
import { ICONE } from '@/lib/actionIcons';
import { AdminSearch } from './AdminSearch';
import { AdminDeuxEtapes } from './AdminDeuxEtapes';
import { AdminInstaller } from './AdminInstaller';
import { PageLoading } from '@/components/PageLoading';
import { t } from '@/i18n';
import './admin.css';

/**
 * REFONTE DU 13 DÉC. 2026 (demande du propriétaire : « réorganise, certaines pages se répètent, mets
 * en avant ce qui m'intéresse »). 17 entrées à plat → 6 FAMILLES. Les pages voisines sont regroupées
 * sous UNE entrée et se choisissent par des onglets en tête de page (`GROUPES`) : Visites + Croissance,
 * Finances + Abonnements, Campagnes + Conseils, Fraude + Journal, Thème + Étiquettes + Équipe.
 * Les adresses ne changent pas : un ancien lien marche toujours.
 */
type Onglet = { to: string; label: string; owner?: boolean };
export const GROUPES: Record<string, Onglet[]> = {
  stats: [
    { to: '/admin/statistiques', label: 'Visites' },
    { to: '/admin/moteur', label: 'Croissance' },
  ],
  argent: [
    { to: '/admin/finances', label: 'Finances' },
    { to: '/admin/abonnements', label: 'Abonnements' },
  ],
  pubs: [
    { to: '/admin/marketing', label: 'Marketing' },
    { to: '/admin/pubs', label: 'Campagnes pub', owner: true },
    { to: '/admin/flyers', label: 'Flyers', owner: true },
  ],
  notifs: [
    { to: '/admin/notifications', label: 'Campagnes' },
    { to: '/admin/conseils', label: 'Conseils aux pros' },
  ],
  securite: [
    { to: '/admin/fraude', label: 'Fraude' },
    { to: '/admin/journal', label: 'Journal' },
  ],
  reglages: [
    { to: '/admin/theme', label: 'Thème' },
    { to: '/admin/etiquettes', label: 'Étiquettes' },
    { to: '/admin/equipe', label: 'Équipe', owner: true },
  ],
};

type Lien = { to: string; label: string; icon: typeof Store; end?: boolean; section: string; groupe?: string; compte?: 'support' | 'argent' | 'rdv' };
const NAV: Lien[] = [
  { to: '/admin', label: 'Accueil', icon: LayoutGrid, end: true, section: 'Piloter' },
  { to: '/admin/statistiques', label: 'Statistiques', icon: ChartNoAxesColumn, section: 'Piloter', groupe: 'stats' },
  { to: '/admin/salons', label: 'Professionnels', icon: Store, section: 'Place de marché' },
  { to: '/admin/comptes', label: 'Comptes', icon: ContactRound, section: 'Place de marché' },
  { to: '/admin/rendez-vous', label: 'Rendez-vous', icon: CalendarSearch, section: 'Place de marché', compte: 'rdv' },
  { to: '/admin/finances', label: 'Finances', icon: Wallet, section: 'Argent', groupe: 'argent', compte: 'argent' },
  { to: '/admin/marketing', label: 'Marketing', icon: Clapperboard, section: 'Relation', groupe: 'pubs' },
  { to: '/admin/notifications', label: 'Notifications', icon: BellRing, section: 'Relation', groupe: 'notifs' },
  { to: '/admin/signalements', label: 'Support', icon: LifeBuoy, section: 'Relation', compte: 'support' },
  { to: '/admin/ugc', label: 'UGC', icon: Video, section: 'Outils' },
  { to: '/admin/fraude', label: 'Sécurité', icon: ShieldAlert, section: 'Confiance', groupe: 'securite' },
  { to: '/admin/sante', label: 'Santé', icon: Activity, section: 'Confiance' },
  { to: '/admin/theme', label: 'Réglages', icon: Settings, section: 'Réglages', groupe: 'reglages' },
];

/** Le groupe d'onglets de la page ouverte, s'il y en a un. */
function groupeDe(pathname: string): Onglet[] | null {
  for (const g of Object.values(GROUPES)) if (g.some((o) => pathname === o.to || pathname.startsWith(o.to + '/'))) return g;
  return null;
}
function lienActif(n: { to: string; end?: boolean; groupe?: string }, pathname: string): boolean {
  if (n.end) return pathname === n.to;
  if (n.groupe) return GROUPES[n.groupe]!.some((o) => pathname === o.to || pathname.startsWith(o.to + '/'));
  return pathname === n.to || pathname.startsWith(n.to + '/');
}

/**
 * MOBILE D'ABORD (14 nov. 2026, demande du propriétaire) : sur téléphone, une barre en bas, à portée
 * de pouce — les quatre écrans du quotidien et « Plus », qui ouvre tout le reste en feuille.
 */
const BAS: { to: string; label: string; icon: typeof Store; end?: boolean; groupe?: string; compte?: Lien['compte'] }[] = [
  { to: '/admin', label: 'Accueil', icon: LayoutGrid, end: true },
  { to: '/admin/salons', label: 'Pros', icon: Store },
  { to: '/admin/rendez-vous', label: 'RDV', icon: CalendarSearch, compte: 'rdv' },
  { to: '/admin/finances', label: 'Argent', icon: Wallet, groupe: 'argent' },
];

/**
 * Verrouillage après inactivité (14 nov. 2026) : un poste laissé ouvert ne garde pas les clés.
 * Sauf le TÉLÉPHONE du propriétaire (23 déc. 2026, sa demande) : il a son propre verrou, et le serveur
 * ferme la session après 36 h sans requête.
 */
const INACTIVITE_MIN = 20;

/**
 * Le journal enregistre une clé technique — c'est ce qu'on veut y garder, stable et cherchable —
 * mais à l'écran on lit une phrase. Une clé inconnue s'affiche telle quelle : un journal ne cache
 * rien, et une ligne sans traduction vaut mieux qu'une ligne vide.
 */
export function actionLabel(action: string): string {
  switch (action) {
    case 'view_salon':
      return t('Fiche salon consultée');
    case 'pro_message':
      return t('Message envoyé au professionnel');
    case 'theme_update':
      return t('Thème de saison changé');
    case 'profile_notify':
      return t('Notification personnalisée envoyée');
    case 'view_contacts':
      return t('Contacts du carnet consultés');
    case 'view_profile':
      return t('Fiche compte consultée');
    case 'salon_control_start':
      return t('Espace du salon ouvert');
    case 'salon_control_end':
      return t('Espace du salon quitté');
    case 'acted_as_salon':
      return t('Modification faite dans l’espace du salon');
    case 'salon_frozen':
      return t('Réservations du salon gelées');
    case 'salon_hidden':
      return t('Salon masqué');
    case 'salon_unsuspended':
      return t('Suspension du salon levée');
    case 'profile_suspended':
      return t('Compte suspendu');
    case 'profile_unsuspended':
      return t('Suspension du compte levée');
    case 'profile_edited':
      return t('Compte corrigé');
    case 'profile_deleted':
      return t('Compte supprimé');
    case 'review_hidden':
      return t('Avis masqué');
    case 'review_unhidden':
      return t('Avis rétabli');
    case 'report_handled':
      return t('Signalement traité');
    case 'report_rejected':
      return t('Signalement classé sans suite');
    case 'booking_cancelled':
      return t('Rendez-vous annulé au nom de la plateforme');
    case 'admin_granted':
      return t('Administrateur nommé');
    case 'admin_revoked':
      return t('Accès administrateur retiré');
    default:
      return action;
  }
}

/**
 * Garde d'affichage. Une réponse 403 n'est pas une panne : c'est la réponse normale pour qui n'est
 * pas administrateur. On renvoie à l'accueil sans message d'erreur — inutile d'apprendre à
 * quelqu'un qu'une porte existe.
 */
export function AdminLayout() {
  const { session, loading, signOut } = useAuth();
  const me = useAdminMe(!!session);
  const { pathname } = useLocation();
  const [plus, setPlus] = useState(false);
  useEffect(() => setPlus(false), [pathname]);
  // Compteurs du menu (signalements ouverts, paiements en attente) : la même requête que l'accueil.
  const { api } = useApi();
  const tableau = useQuery({ queryKey: ['admin', 'tableau'], queryFn: () => api.admin.tableau(), staleTime: 60_000, enabled: !!session && me.isSuccess && me.data?.mfa !== false });
  const aTraiter = tableau.data?.aTraiter;

  // Verrouillage : sans geste pendant 20 min, la session se ferme et l'on revient à la
  // connexion, avec retour ici. Le serveur borne aussi la session : 36 h sans requête (`owner`), 12 h (`support`).
  const resteOuvert = me.data?.level === 'owner' && window.matchMedia('(pointer: coarse)').matches;
  useEffect(() => {
    if (!session || !me.data || resteOuvert) return;
    let dernier = Date.now();
    const geste = () => (dernier = Date.now());
    const evts = ['pointerdown', 'keydown', 'scroll', 'visibilitychange'] as const;
    evts.forEach((e) => window.addEventListener(e, geste, { passive: true }));
    const id = window.setInterval(() => {
      if (Date.now() - dernier > INACTIVITE_MIN * 60_000) {
        window.clearInterval(id);
        void signOut({ voile: false }).finally(() => window.location.assign('/admin/connexion'));
      }
    }, 30_000);
    return () => {
      window.clearInterval(id);
      evts.forEach((e) => window.removeEventListener(e, geste));
    };
  }, [session, signOut, me.data, resteOuvert]);

  if (loading || (!!session && me.isPending)) return <PageLoading />;
  // Personne de connecté : l'écran de connexion, et on revient ici ensuite.
  if (!session) return <Navigate to={`/admin/connexion?next=${encodeURIComponent(pathname)}`} replace />;
  // Connexion trop ancienne (`ADMIN_REAUTH` : 36 h sans requête pour `owner`, 12 h pour `support`) : on redemande le mot de passe, sans
  // renvoyer à l'accueil — c'est bien un administrateur.
  if (me.isError && me.error instanceof ApiError && me.error.code === 'ADMIN_REAUTH')
    return (
      <div className="ad-lock h-app">
        <span className="ad-lock-i">
          <I icon={LockKeyhole} size={30} strokeWidth={1.6} />
        </span>
        <h1>{t('Reconnectez-vous')}</h1>
        <p>{t('Pour votre sécurité, reconnectez-vous pour continuer.')}</p>
        <Button icon={ICONE.seConnecter} onClick={() => void signOut({ voile: false }).finally(() => window.location.assign('/admin/connexion'))}>
          {t('Se reconnecter')}
        </Button>
      </div>
    );
  // Connecté mais pas administrateur (ou réponse illisible) : le portail d'administration le dit et
  // propose de se connecter avec le bon compte (23 nov. 2026, demande du propriétaire).
  if (me.isError) return <Navigate to="/admin/connexion?refus=1" replace />;
  // Double authentification (14 déc. 2026) : mot de passe fait, code Google Authenticator pas encore.
  if (me.data?.mfa === false)
    return <AdminDeuxEtapes onSortir={() => void signOut({ voile: false }).finally(() => window.location.assign('/admin/connexion'))} />;

  const owner = me.data?.level === 'owner';
  const liens = NAV;
  const sections = [...new Set(liens.map((n) => n.section))];
  const reste = liens.filter((n) => !BAS.some((x) => x.to === n.to));
  const onglets = groupeDe(pathname)?.filter((o) => owner || !o.owner) ?? null;
  const compte = (n: { compte?: Lien['compte'] }) => (n.compte === 'rdv' ? aTraiter?.rdvNonVus : n.compte === 'support' ? aTraiter?.signalements : n.compte === 'argent' ? aTraiter?.paiementsEnAttente : 0) || 0;

  return (
    <div className="ad adx h-app">
      <aside className="ad-rail" aria-label={t('Administration')}>
        <span className="ad-marque">
          <Wordmark size={1.143} />
          <span className="ad-badge">{t('Admin')}</span>
        </span>
        {sections.map((sec) => (
          <div key={sec} className="ad-sec">
            <span className="ad-sec-t">{t(sec)}</span>
            {liens
              .filter((n) => n.section === sec)
              .map((n) => (
                <NavLink key={n.to} to={n.to} end={n.end} className={() => `ad-lien${lienActif(n, pathname) ? ' on' : ''}`}>
                  <I icon={n.icon} size={18} /> <span className="min-w-0 flex-1">{t(n.label)}</span>
                  {compte(n) > 0 && <span className="adx-nb">{compte(n)}</span>}
                </NavLink>
              ))}
          </div>
        ))}
        <div className="ad-qui">
          <span>{owner ? t('Propriétaire') : t('Support')}</span>
          <button type="button" onClick={() => void signOut({ voile: false }).finally(() => window.location.assign('/admin/connexion'))}>
            <I icon={LogOut} size={16} /> {t('Se déconnecter')}
          </button>
        </div>
      </aside>
      <div className="ad-main">
        <header className="ad-top">
          <span className="ad-marque ad-marque-m">
            <Wordmark size={1.143} />
            <span className="ad-badge">{t('Admin')}</span>
          </span>
          <AdminSearch owner={owner} />
          <span className="ad-niv">{owner ? t('Propriétaire') : t('Support')}</span>
        </header>
        <AdminInstaller />
        {onglets && (
          <nav className="adx-tabs" aria-label={t('Rubriques')}>
            {onglets.map((o) => (
              <NavLink key={o.to} to={o.to} className={({ isActive }) => `adx-tab${isActive ? ' on' : ''}`}>
                {t(o.label)}
              </NavLink>
            ))}
          </nav>
        )}
        <nav className="ad-bas" aria-label={t('Administration')}>
          {BAS.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={() => `ad-bas-i${lienActif(n, pathname) ? ' on' : ''}`}>
              <I icon={n.icon} size={21} />
              <span>{t(n.label)}</span>
              {compte(n) > 0 && <span className="adx-nb adx-nb-bas">{compte(n)}</span>}
            </NavLink>
          ))}
          <button type="button" className={`ad-bas-i${plus || !BAS.some((n) => lienActif(n, pathname)) ? ' on' : ''}`} onClick={() => setPlus(true)} aria-expanded={plus}>
            <I icon={Menu} size={21} />
            <span>{t('Plus')}</span>
          </button>
        </nav>
        {plus &&
          createPortal(
            <div className="ad-plus-w" onMouseDown={(e) => e.target === e.currentTarget && setPlus(false)}>
              <div className="ad-plus" role="dialog" aria-modal="true" aria-label={t('Administration')}>
                <span className="ad-plus-poignee" aria-hidden />
                {/* Zéro doublon : la feuille ne répète pas ce que la barre du bas donne déjà. */}
                {[...new Set(reste.map((n) => n.section))].map((sec) => (
                  <div key={sec} className="ad-plus-sec">
                    <span className="ad-sec-t">{t(sec)}</span>
                    <div className="lst">
                      {reste
                        .filter((n) => n.section === sec)
                        .map((n) => (
                          <NavLink key={n.to} to={n.to} end={n.end} className="lst-r">
                            <span className="ad-pal-i">
                              <I icon={n.icon} size={18} />
                            </span>
                            <span className="lst-t">{t(n.label)}</span>
                            {compte(n) > 0 && <span className="adx-nb">{compte(n)}</span>}
                            <I icon={ChevronRight} size={18} className="text-muted rtl:-scale-x-100" />
                          </NavLink>
                        ))}
                    </div>
                  </div>
                ))}
                <button type="button" className="ad-plus-out" onClick={() => void signOut({ voile: false }).finally(() => window.location.assign('/admin/connexion'))}>
                  <I icon={LogOut} size={18} /> {t('Se déconnecter')} · {owner ? t('Propriétaire') : t('Support')}
                </button>
              </div>
            </div>,
            document.body,
          )}
        <Outlet />
      </div>
    </div>
  );
}
