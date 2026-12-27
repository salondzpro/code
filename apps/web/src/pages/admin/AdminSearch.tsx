/**
 * RECHERCHE DE L'ADMINISTRATION (14 nov. 2026, demande du propriétaire : « une barre de recherche
 * pour trouver vite une fonctionnalité, avec suggestions et tags »).
 *
 * Une seule barre, en tête de toutes les pages ; ⌘K / Ctrl K ou « / » l'ouvrent de n'importe où.
 * Elle cherche à la fois :
 *   • les FONCTIONS de la plateforme (`FONCTIONS` : un libellé, une phrase, des mots-clés) — « geler »,
 *     « supprimer », « avis », « QR »… mènent à l'écran où l'action se fait ;
 *   • les PROFESSIONNELS et les COMPTES, en direct, dès deux lettres (mêmes routes serveur que les
 *     listes : `requireAdmin`, rien de plus n'est exposé).
 * Des TAGS filtrent les résultats (Tout · Fonctions · Professionnels · Comptes). Clavier : ↑ ↓ pour
 * choisir, Entrée pour ouvrir, Échap pour fermer. Sans rien taper, les fonctions les plus utiles.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { ChartNoAxesColumn, BellRing,
  Activity,
  CalendarSearch,
  ContactRound,
  Flag,
  LayoutGrid,
  Megaphone,
  Crown,
  Clapperboard,
  QrCode,
  Palette,
  ScrollText,
  Search,
  ShieldAlert, ShieldCheck,
  Store,
  UserX,
  EyeOff,
  Snowflake,
  Ban,
  MonitorSmartphone,
  Trash2,
  PenLine,
  type LucideIcon,
  TrendingUp,
  Wallet,
  Filter, ScanLine } from 'lucide-react';
import { pagesItems, useAdminBookings, useAdminProfiles, useAdminSalons } from '@salondz/api-client';
import { BOOKING_STATUS_LABELS_FR, formatDateShortDZ, formatTimeDZ, wilayaName } from '@salondz/constants';
import { useDebounced } from '@/lib/useDebounced';
import { I } from '@/components/ui';
import { t } from '@/i18n';

type Tag = 'tout' | 'fonction' | 'salon' | 'compte' | 'rdv';

interface Fonction {
  titre: string;
  texte: string;
  to: string;
  icone: LucideIcon;
  /** Mots-clés : ce qu'on tape quand on cherche cette fonction sans connaître son nom. */
  mots: string;
  owner?: boolean;
}

/** Le catalogue des fonctions de la plateforme. Une entrée = un écran qui existe. */
export const FONCTIONS: Fonction[] = [
  { titre: 'Accueil', texte: 'À traiter, chiffres des 30 jours, courbe, derniers rendez-vous', to: '/admin', icone: LayoutGrid, mots: 'tableau bord accueil vue ensemble chiffres kpi traiter' },
  { titre: 'Finances', texte: 'Encaissé par la plateforme, paiements Chargily, échéances des abonnements', to: '/admin/finances', icone: Wallet, mots: 'finances argent encaissé chiffre affaires revenu paiement chargily échéance facture caisse' },
  { titre: 'UGC', texte: 'Créer une annonce Instagram, story ou post, en image ou en vidéo animée', to: '/admin/ugc', icone: Clapperboard, mots: 'ugc annonce instagram story post reel créateur vidéo image télécharger recrutement visuel animation outil 4k' },
  { titre: 'Flyers', texte: 'Lots, fichier imprimeur, distributeurs, scans, pros inscrites par zone', to: '/admin/flyers', icone: ScanLine, mots: 'flyers flyer prospectus impression imprimeur qr scan distributeur commercial terrain zone wilaya commune lot', owner: true },
  { titre: 'Campagnes pub', texte: 'Pubs Instagram, TikTok, Snapchat : dépense, vues, clics, pros inscrits', to: '/admin/pubs', icone: Megaphone, mots: 'campagnes pub publicité ads meta instagram tiktok snapchat dépense budget clics vues coût', owner: true },
  { titre: 'Salons sans rendez-vous', texte: 'Publiés, aucune réservation sur 30 jours', to: '/admin/salons?activite=sans', icone: Store, mots: 'inactif dort sans rendez-vous rdv relancer vide' },
  { titre: 'Statistiques de visite', texte: 'Visiteurs, pages vues, temps passé, où les clients abandonnent, ce qui favorise ou freine la réservation', to: '/admin/statistiques', icone: ChartNoAxesColumn, mots: 'statistiques stats visite visiteur audience trafic analytics page vue abandon sortie rebond parcours tunnel conversion provenance instagram tiktok google appareil mobile flux' },
  { titre: 'Croissance', texte: 'Clientes, réservations réalisées, rétention, remplissage des agendas, moteur de relances et vitesse de l’API', to: '/admin/moteur', icone: TrendingUp, mots: 'croissance moteur growth relance retour fidélisation rétention remplissage agenda créneaux vides ltv panier moyen kpi témoin bandit latence p95 vitesse' },
  { titre: 'Santé de la plateforme', texte: 'Base, site, e-mails, notifications, activité', to: '/admin/sante', icone: Activity, mots: 'santé statut panne service serveur api domaine site notification push email resend cron erreur' },
  { titre: 'Professionnels', texte: 'Tous les salons, publiés ou en brouillon', to: '/admin/salons', icone: Store, mots: 'salon pro professionnel barbier liste publier brouillon' },
  { titre: 'Geler les réservations d’un salon', texte: 'Ouvrez la fiche du salon, puis « Suspendre »', to: '/admin/salons', icone: Snowflake, mots: 'geler suspendre bloquer salon réservation arrêter' },
  { titre: 'Masquer un salon', texte: 'Le retirer de la place de marché', to: '/admin/salons', icone: EyeOff, mots: 'masquer cacher retirer salon marketplace invisible' },
  { titre: 'Ouvrir l’espace d’un professionnel', texte: 'Dépanner un pro, accès daté de 2 h', to: '/admin/salons', icone: MonitorSmartphone, mots: 'piloter contrôler dépanner espace pro aider connexion' },
  { titre: 'Comptes', texte: 'Clients et professionnels', to: '/admin/comptes', icone: ContactRound, mots: 'compte client utilisateur profil numéro email' },
  { titre: 'Suspendre un compte', texte: 'Plus de réservation en ligne', to: '/admin/comptes', icone: UserX, mots: 'suspendre bloquer client abus compte' },
  { titre: 'Corriger un compte', texte: 'Nom ou numéro, avec motif', to: '/admin/comptes', icone: PenLine, mots: 'corriger modifier nom numéro téléphone identité' },
  { titre: 'Supprimer un compte', texte: 'À la demande du titulaire', to: '/admin/comptes', icone: Trash2, mots: 'supprimer effacer compte rgpd données suppression', owner: true },
  { titre: 'Rendez-vous', texte: 'Chercher, annuler au nom de la plateforme', to: '/admin/rendez-vous', icone: CalendarSearch, mots: 'rendez-vous réservation annuler booking créneau' },
  { titre: 'Annuler un rendez-vous', texte: 'Les deux parties sont prévenues', to: '/admin/rendez-vous', icone: Ban, mots: 'annuler rendez-vous plateforme litige' },
  { titre: 'Signalements', texte: 'Avis signalés à traiter', to: '/admin/signalements', icone: Flag, mots: 'signalement avis modération masquer avis report' },
  { titre: 'Marketing', texte: 'Textes à lire pour les vidéos, liens de campagne par réseau, inscriptions par réseau, envoi des vidéos', to: '/admin/marketing', icone: Clapperboard, mots: 'marketing vidéo ugc tiktok instagram snapchat facebook campagne publicité lien bio script texte réseaux' },
  { titre: 'Abonnements', texte: 'Offre de chaque salon (Free, Pro, Salon), échéance et changement après paiement', to: '/admin/abonnements', icone: Crown, mots: 'abonnement offre plan free gratuit pro salon payer paiement black friday tarif prix' },
  { titre: 'Notifications', texte: 'Envoyer une notification à un public filtré, maintenant, programmée ou répétée, avec sa destination', to: '/admin/notifications', icone: BellRing, mots: 'notification push campagne envoyer message annonce tous clients pros abonnés application programmer répéter automatique bienvenue relance' },
  { titre: 'Conseils & nouveautés', texte: 'Publier un conseil ou une nouveauté aux professionnels, avec notification', to: '/admin/conseils', icone: Megaphone, mots: 'conseil nouveauté actualité annonce publier notification professionnels story' },
  { titre: 'Étiquettes et QR', texte: 'Modèles d’affiche, étiquette d’un salon', to: '/admin/etiquettes', icone: QrCode, mots: 'étiquette qr code affiche autocollant imprimer modèle' },
  { titre: 'Thème', texte: 'Original ou Noël : espace pro et cartes Wallet', to: '/admin/theme', icone: Palette, mots: 'thème noël fêtes neige saison original décor wallet carte' },
  { titre: 'Fraude', texte: 'Fraudeurs bloqués, appareils à plusieurs comptes', to: '/admin/fraude', icone: ShieldAlert, mots: 'fraude fraudeur bloquer appareil téléphone faux compte multi-compte ip bannir sécurité' },
  { titre: 'Équipe de la plateforme', texte: 'Nommer ou retirer un administrateur', to: '/admin/equipe', icone: ShieldCheck, mots: 'équipe administrateur admin accès droit niveau owner support sécurité', owner: true },
  { titre: 'Journal', texte: 'Qui a fait quoi, quand, pourquoi', to: '/admin/journal', icone: ScrollText, mots: 'journal audit historique trace sécurité action' },
];

const norme = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

type Ligne = { cle: string; titre: string; texte: string; to: string; icone: LucideIcon; tag: Exclude<Tag, 'tout'> };

/** Tous les mots tapés doivent se trouver, dans n'importe quel ordre (« messous fati »). */
const trouve = (texte: string, n: string) => {
  const h = norme(texte);
  return n.split(/\s+/).filter(Boolean).every((m) => h.includes(m));
};

/**
 * FILTRES EN LANGAGE SIMPLE (13 déc. 2026) : « annulé », « en attente », « wilaya 6 », « sans rdv »…
 * deviennent un raccourci vers la liste déjà filtrée (les filtres vivent dans l'adresse).
 */
const STATUTS_MOTS: [RegExp, string][] = [
  [/\bannul/, 'cancelled'],
  [/\btermin/, 'completed'],
  [/\bconfirm/, 'confirmed'],
  [/\b(attente|demande)/, 'pending'],
  [/\b(absent|absence|lapin)/, 'no_show'],
];
function intentions(n: string): Ligne[] {
  const out: Ligne[] = [];
  for (const [re, st] of STATUTS_MOTS)
    if (re.test(n))
      out.push({ cle: `i:${st}`, titre: t('Rendez-vous : {s}', { s: t(BOOKING_STATUS_LABELS_FR[st as keyof typeof BOOKING_STATUS_LABELS_FR]) }), texte: t('Liste filtrée'), to: `/admin/rendez-vous?status=${st}`, icone: Filter, tag: 'fonction' });
  const w = n.match(/\bwilaya\s*(\d{1,2})\b/) ?? n.match(/^(\d{1,2})$/);
  if (w && Number(w[1]) >= 1 && Number(w[1]) <= 58)
    out.push({ cle: `i:w${w[1]}`, titre: t('Salons de la wilaya {n}', { n: Number(w[1]) }), texte: wilayaName(Number(w[1])), to: `/admin/salons?wilaya=${Number(w[1])}`, icone: Filter, tag: 'fonction' });
  if (/sans (rendez|rdv|resa|reserv)|inactif/.test(n))
    out.push({ cle: 'i:sans', titre: t('Salons sans rendez-vous'), texte: t('Publiés, rien sur 30 jours'), to: '/admin/salons?activite=sans', icone: Filter, tag: 'fonction' });
  if (/\b(actif|actifs|qui travaillent)\b/.test(n))
    out.push({ cle: 'i:actifs', titre: t('Salons actifs'), texte: t('Au moins un rendez-vous sur 30 jours'), to: '/admin/salons?activite=actifs', icone: Filter, tag: 'fonction' });
  if (/brouillon|non publi/.test(n))
    out.push({ cle: 'i:draft', titre: t('Salons non publiés'), texte: t('Liste filtrée'), to: '/admin/salons?status=draft', icone: Filter, tag: 'fonction' });
  return out;
}

export function AdminSearch({ owner }: { owner: boolean }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<Tag>('tout');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement | null>(null);
  const terme = useDebounced(q.trim(), 250);
  // Une saisie qui n'est qu'un FILTRE (« wilaya 6 », « sans rdv », « brouillons ») ne se cherche pas
  // comme un nom : seul le raccourci vers la liste filtrée s'affiche.
  const filtreSeul = /\bwilaya\s*\d|^\d{1,2}$|sans (rendez|rdv|resa|reserv)|brouillon|non publi|^actifs?$/.test(norme(terme));
  const direct = open && terme.length >= 2 && !filtreSeul;
  const salons = useAdminSalons({ q: terme }, direct && (tag === 'tout' || tag === 'salon'));
  const comptes = useAdminProfiles({ q: terme }, direct && (tag === 'tout' || tag === 'compte'));
  // « annulé », « en attente »… : le statut filtre les rendez-vous, le reste de la saisie cherche.
  const vise = STATUTS_MOTS.find(([re]) => re.test(norme(terme)));
  const resteRdv = vise
    ? terme
        .split(/\s+/)
        .filter((m) => m && !vise[0].test(norme(m)) && !['en', 'rdv', 'rendez-vous'].includes(norme(m)))
        .join(' ')
    : terme;
  const rdv = useAdminBookings(vise ? { status: vise[1], q: resteRdv || undefined } : { q: terme }, direct && (tag === 'tout' || tag === 'rdv'));

  // ⌘K / Ctrl K et « / » ouvrent la recherche de n'importe où.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const champ = (e.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable]');
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !champ)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    // Pas de focus automatique au toucher (règle du projet : le clavier du téléphone cacherait la
    // liste) ; à la souris et au clavier d'un ordinateur, on tape tout de suite.
    if (open && window.matchMedia('(pointer: fine)').matches) window.setTimeout(() => input.current?.focus(), 30);
    else {
      setQ('');
      setTag('tout');
    }
  }, [open]);

  const lignes = useMemo<Ligne[]>(() => {
    const n = norme(terme);
    const raccourcis = n ? intentions(n) : [];
    const fonctions: Ligne[] = FONCTIONS.filter((f) => owner || !f.owner)
      .filter((f) => !n || trouve(`${f.titre} ${f.texte} ${f.mots}`, n))
      .slice(0, n ? 8 : 6)
      .map((f) => ({ cle: `f:${f.titre}`, titre: t(f.titre), texte: t(f.texte), to: f.to, icone: f.icone, tag: 'fonction' }));
    const s: Ligne[] = direct
      ? pagesItems(salons.data)
          .slice(0, 5)
          .map((x) => ({ cle: `s:${x.id}`, titre: x.name, texte: `${t('Professionnel')} · ${x.slug}`, to: `/admin/salons/${x.id}`, icone: Store, tag: 'salon' }))
      : [];
    const c: Ligne[] = direct
      ? pagesItems(comptes.data)
          .slice(0, 5)
          .map((x) => ({
            cle: `c:${x.id}`,
            titre: x.fullName ?? t('(sans nom)'),
            texte: [x.role === 'pro' ? t('Professionnel') : t('Client'), x.phone].filter(Boolean).join(' · '),
            to: `/admin/comptes/${x.id}`,
            icone: ContactRound,
            tag: 'compte',
          }))
      : [];
    const r: Ligne[] = direct
      ? pagesItems(rdv.data)
          .slice(0, 5)
          .map((x) => ({
            cle: `r:${x.id}`,
            titre: `${x.serviceName} · ${x.salonName ?? ''}`,
            texte: `${formatDateShortDZ(x.startsAt)} ${formatTimeDZ(x.startsAt)} · ${t(BOOKING_STATUS_LABELS_FR[x.status as keyof typeof BOOKING_STATUS_LABELS_FR] ?? x.status)} · ${x.clientName}`,
            to: `/admin/salons/${x.salonId}`,
            icone: CalendarSearch,
            tag: 'rdv',
          }))
      : [];
    return [...raccourcis, ...s, ...fonctions, ...c, ...r].filter((l) => tag === 'tout' || l.tag === tag);
  }, [terme, owner, direct, salons.data, comptes.data, rdv.data, tag]);

  useEffect(() => setSel(0), [terme, tag]);

  const ouvrir = (l: Ligne | undefined) => {
    if (!l) return;
    setOpen(false);
    navigate(l.to);
  };

  const TAGS: { v: Tag; label: string }[] = [
    { v: 'tout', label: t('Tout') },
    { v: 'fonction', label: t('Fonctions') },
    { v: 'salon', label: t('Professionnels') },
    { v: 'compte', label: t('Comptes') },
    { v: 'rdv', label: t('Rendez-vous') },
  ];

  return (
    <>
      <button type="button" className="ad-srch" onClick={() => setOpen(true)} aria-label={t('Rechercher')}>
        <I icon={Search} size={17} />
        <span className="ad-srch-t">{t('Salon, compte, rendez-vous, action…')}</span>
        <kbd>Ctrl K</kbd>
      </button>
      {open &&
        createPortal(
          <div className="ad-pal-w" role="dialog" aria-modal="true" aria-label={t('Recherche')} onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
            <div className="ad-pal">
              <div className="ad-pal-in">
                <I icon={Search} size={19} />
                <input
                  ref={input}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t('Salon, compte, rendez-vous, action…')}
                  autoComplete="off"
                  spellCheck={false}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setOpen(false);
                    else if (e.key === 'ArrowDown') (e.preventDefault(), setSel((v) => Math.min(lignes.length - 1, v + 1)));
                    else if (e.key === 'ArrowUp') (e.preventDefault(), setSel((v) => Math.max(0, v - 1)));
                    else if (e.key === 'Enter') ouvrir(lignes[sel]);
                  }}
                />

                <kbd onClick={() => setOpen(false)}>Échap</kbd>
              </div>
              <div className="ad-pal-tags" role="tablist">
                {TAGS.map((x) => (
                  <button key={x.v} type="button" role="tab" aria-selected={tag === x.v} className={tag === x.v ? 'on' : ''} onClick={() => setTag(x.v)}>
                    {x.label}
                  </button>
                ))}
              </div>
              <ul className="ad-pal-l">
                {!terme && <li className="ad-pal-h">{t('Suggestions')}</li>}
                {lignes.map((l, i) => (
                  <li key={l.cle}>
                    <button type="button" className={i === sel ? 'on' : ''} onMouseEnter={() => setSel(i)} onClick={() => ouvrir(l)}>
                      <span className="ad-pal-i">
                        <I icon={l.icone} size={17} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="ad-pal-t">{l.titre}</span>
                        <span className="ad-pal-s">{l.texte}</span>
                      </span>
                      <span className="ad-pal-g">{l.tag === 'fonction' ? (l.icone === Filter ? t('Filtre') : t('Fonction')) : l.tag === 'salon' ? t('Pro') : l.tag === 'rdv' ? t('RDV') : t('Compte')}</span>
                    </button>
                  </li>
                ))}
                {lignes.length === 0 && <li className="ad-pal-v">{q.trim().length < 2 && tag !== 'fonction' ? t('Tapez au moins deux lettres.') : t('Aucun résultat.')}</li>}
              </ul>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
