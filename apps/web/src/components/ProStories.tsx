/**
 * Les stories de l'accueil pro (13 déc. 2026, maquette `maquettes/accueil-pro-7` appliquée à la demande du
 * propriétaire) : Ma story, Ma pub, Conseils, Nouveautés, Fidélité. Chaque rond porte un anneau EN
 * (14 déc. 2026) des CARTES VERTICALES au format story : fine barre « nouveau » en haut, qui pâlit une fois vu ;
 * « N libres » sur Ma story, la durée sur Ma pub, le nombre de conseils, l'état de la fidélité.
 * Chaque rond ouvre directement sa fenêtre (`Fenetre`, fond de l'accueil) : Ma story, Ma pub, et les cartes
 * des Conseils, Nouveautés ou de la Fidélité.
 */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { CalendarPlus, Check, ChevronRight, Clock3, Gift, Lightbulb, Power, Megaphone, Play, Plus, Sparkles, X, type LucideIcon } from 'lucide-react';
import { useApi, useLabelSocials } from '@salondz/api-client';
import { useQuery } from '@tanstack/react-query';
import { minutesToTime, toLocalDateKey } from '@salondz/constants';
import type { SalonOwnerView } from '@salondz/types';
import { I } from './ui';
import { usePlan } from './Plans';
import { MaPub, PUB_DUREE } from './MaPub';
import { Fenetre } from './Fenetre';
import { NouveauteReel, useNouveauteReel } from './NouveauteReel';
import { ReelCollabFenetre, useReelCollab } from './ReelCollab';
import { StoryCard } from './StoryCard';
import { bioVideoVersion, loadBioVideo } from '@/lib/bioVideo';
import { proProfile, profileQuestion } from '@/lib/proProfile';
import { MAX_TIPS, proTips, type ProTip } from '@/lib/proTips';
import { useStoryDefaultDay } from '@/lib/useStorySlots';
import { prepareVideo } from '@/lib/bioVideoStore';
import { useActingAs } from '@/lib/actingAs';
import { t } from '@/i18n';

const PREPARE_AFTER_MS = 3000;

type Groupe = 'story' | 'pub' | 'conseil' | 'news' | 'fid';
interface Slide {
  g: Groupe;
  icon?: LucideIcon;
  h: string;
  p: string;
  go?: string;
  action?: () => void;
  /** Statut en couleur, lisible d'un coup d'œil : vert = activé, rouge = désactivé, orange = à faire. */
  statut?: { ton: 'ok' | 'off' | 'todo'; label: string };
}

/** Icône de chaque statut — JAMAIS un simple point (règle de CLAUDE.md, 13 déc. 2026). */
const STATUT_ICONE: Record<'ok' | 'off' | 'todo', LucideIcon> = { ok: Check, off: Power, todo: Clock3 };

const seenKey = (kind: string, salonId: string) => `salondz:story:${kind}:${salonId}`;
function readSeen(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeSeen(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* navigation privée : le rond restera allumé */
  }
}

/** Conseils, Nouveautés, Fidélité : leurs cartes dans la `Fenetre` commune des ronds. */
function FenetreGroupe({ titre, icon, encre, cartes, onClose }: { titre: string; icon: LucideIcon; encre?: boolean; cartes: Slide[]; onClose: () => void }) {
  const seule = cartes.length === 1;
  return (
    <Fenetre label={titre} className="fg" onClose={onClose}>
      {(fermer) => (
        <>
          <div className="fen-top">
            <span className={`fen-av ic${encre ? ' encre' : ''}`} aria-hidden>
              <I icon={icon} size={17} />
            </span>
            <b>{titre}</b>
            <button type="button" className="fen-rnd" aria-label={t('Fermer')} onClick={fermer}>
              <I icon={X} size={18} />
            </button>
          </div>
          <div className="fg-l">
            {cartes.map((c, n) => {
              const Icone = c.icon;
              return (
                <article key={n} className="fg-c" style={{ ['--n' as string]: n } as CSSProperties}>
                  <div className="fg-hd">
                    {Icone && (
                      <span className="fg-ic" aria-hidden>
                        <I icon={Icone} size={20} />
                      </span>
                    )}
                    {c.statut && (
                      <span className={`fg-st ${c.statut.ton}`}>
                        <span className="fg-st-i" aria-hidden>
                          <I icon={STATUT_ICONE[c.statut.ton]} size={11} strokeWidth={3} />
                        </span>
                        {c.statut.label}
                      </span>
                    )}
                  </div>
                  <h4>{c.h}</h4>
                  <p>{c.p}</p>
                  {c.go && c.action && (
                    <button type="button" className={seule ? 'fg-go noir' : 'fg-go'} onClick={() => (fermer(), c.action!())}>
                      {c.go}
                      <I icon={ChevronRight} size={16} />
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
    </Fenetre>
  );
}

export function ProStoryRail({ salon, short, url, pending, annonces = true }: { salon: SalonOwnerView; short: string; url: string; pending: number; /** Faux tant qu'une autre fenêtre de l'accueil doit passer avant (une seule à la fois). */ annonces?: boolean }) {
  const navigate = useNavigate();
  const today = toLocalDateKey();
  const { date, hours, ready } = useStoryDefaultDay(salon);
  const socials = useLabelSocials();
  const [open, setOpen] = useState<'conseil' | 'news' | 'fid' | null>(null);
  const [pub, setPub] = useState(false);
  const [story, setStory] = useState(false);
  const [, refresh] = useState(0);

  const dayIndex = Math.floor(Date.parse(`${today}T12:00:00Z`) / 86_400_000);
  const question = profileQuestion(proProfile(salon));
  const { api } = useApi();
  const news = useQuery({ queryKey: ['pro', 'news'], queryFn: () => api.pro.news(), staleTime: 5 * 60_000 });
  // Le diagnostic du Conseil (26 nov. 2026) : mêmes lectures et mêmes clés de cache que les réglages.
  const plan = usePlan();
  const opt = { staleTime: 5 * 60_000, retry: false } as const;
  const loyalty = useQuery({ queryKey: ['pro', 'loyalty'], queryFn: () => api.pro.loyalty(), ...opt });
  const promos = useQuery({ queryKey: ['pro', 'promos'], queryFn: () => api.pro.promos(), ...opt });
  const unanswered = useQuery({ queryKey: ['pro', 'reviews', 'unanswered'], queryFn: () => api.pro.reviews.unanswered(), ...opt });
  const contact = useQuery({ queryKey: ['pro', 'contact-settings'], queryFn: () => api.pro.contactSettings(), ...opt });
  const instagramHandle = socials.data?.find((s) => s.id === 'instagram')?.handle || null;
  const tips = useMemo<ProTip[]>(
    () =>
      proTips({
        salon,
        pending,
        dayIndex,
        question,
        plan: plan.data?.plan,
        planUntil: plan.data?.until,
        trial: plan.data?.trial,
        trialAvailable: plan.data?.trialAvailable,
        instagram: socials.isFetched ? instagramHandle : undefined,
        link: short,
        loyaltyOn: loyalty.data ? loyalty.data.enabled : undefined,
        promosOn: promos.data ? promos.data.some((x) => Date.parse(x.endsAt) > Date.now()) : undefined,
        depositOn: salon.depositMode ? salon.depositMode !== 'off' : undefined,
        unansweredReviews: unanswered.data?.count,
        showPhone: contact.data?.showPhone,
      }).slice(0, MAX_TIPS),
    [salon, pending, dayIndex, question, plan.data, loyalty.data, promos.data, unanswered.data, contact.data, instagramHandle, socials.isFetched, short],
  );

  const loadVideo = () => loadBioVideo(salon, short, date, hours.map((h) => minutesToTime(h.start)), instagramHandle);
  const version = useMemo(() => bioVideoVersion(salon, short, instagramHandle), [salon, short, instagramHandle]);
  const fileKey = `${version}|${date}`;
  // Le fichier se prépare en arrière-plan, quelques secondes après l'ouverture de l'accueil.
  useEffect(() => {
    if (!ready || !socials.isFetched) return;
    const id = window.setTimeout(() => prepareVideo(fileKey, loadVideo), PREPARE_AFTER_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileKey, ready, socials.isFetched]);

  const libres = date === today ? hours.length : 0;
  const nouveautes = (news.data?.items ?? []).slice(0, 3);
  const fidOn = loyalty.data?.enabled;
  const fermer = () => setOpen(null);
  const aller = (to: string) => {
    if (to.startsWith('http')) window.open(to, '_blank', 'noopener');
    else navigate(to);
  };

  // Les cartes des fenêtres Conseils, Nouveautés et Fidélité (Ma story et Ma pub ont leur propre outil).
  const slides: Slide[] = [
    ...tips.map((tip, n) => ({
      g: 'conseil' as const,
      icon: tip.icon ?? Lightbulb,
      h: tip.title,
      p: tip.body,
      go: tip.to ? tip.action : undefined,
      action: tip.to ? () => aller(tip.to!) : undefined,
      statut: tip.to ? { ton: 'todo' as const, label: t('À faire') } : undefined,
    })),
    ...nouveautes.map((n) => ({
      g: 'news' as const,
      icon: Megaphone,
      h: n.title,
      p: n.body,
      go: n.url ? n.action ?? t('Voir') : undefined,
      action: n.url ? () => aller(n.url!) : undefined,
    })),
    ...(loyalty.isFetched
      ? [
          {
            g: 'fid' as const,
            icon: Gift,
            h: t('Carte de fidélité'),
            p: fidOn ? t('Vos clientes cumulent leurs visites.') : t('Faites revenir vos clientes.'),
            go: fidOn ? t('Voir') : t('Activer'),
            statut: fidOn ? { ton: 'ok' as const, label: t('Activée') } : { ton: 'off' as const, label: t('Désactivée') },
            action: () => aller('/pro/profil/fidelite'),
          },
        ]
      : []),
  ];

  // « Vu » : la valeur retenue change dès que le contenu change, et le rond se rallume.
  const vuValeur: Record<Groupe, string> = {
    story: `${today}|${libres}`,
    pub: version,
    conseil: `${today}|${tips.map((x) => x.id).join(',')}`,
    news: nouveautes[0]?.id ?? '',
    fid: String(!!fidOn),
  };
  const vu = (g: Groupe) => readSeen(seenKey(g, salon.id)) === vuValeur[g];
  const marquer = (g: Groupe) => {
    writeSeen(seenKey(g, salon.id), vuValeur[g]);
    refresh((n) => n + 1);
  };
  // Chaque rond ouvre directement sa fenêtre (13 déc. 2026) : plus de lecteur plein écran.
  const ouvrir = (g: Groupe) => {
    marquer(g);
    if (g === 'story') setStory(true);
    else if (g === 'pub') setPub(true);
    else if (slides.some((x) => x.g === g)) setOpen(g);
  };

  // Ouvert depuis la notification « Nouveauté Salon DZ » (`/pro?conseil=1`) : les nouveautés, sinon les conseils.
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get('conseil') !== '1' || !news.isFetched) return;
    setParams((p) => (p.delete('conseil'), p), { replace: true });
    ouvrir(nouveautes.length ? 'news' : 'conseil');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, news.isFetched]);

  // L'annonce « Votre Réel est prêt » (14 déc. 2026) : une fois par salon, sauf si l'on arrive déjà par la notification.
  // Le Réel publié en collaboration (22 déc. 2026) passe avant : une seule annonce à la fois.
  const pilotage = useActingAs();
  const collab = useReelCollab(!pilotage);
  const [nouveaute, fermerNouveaute] = useNouveauteReel(salon.isPublished && annonces && collab.pret && !collab.reel ? salon.id : undefined);
  const [invitation, setInvitation] = useState(false);
  const inviter = !!collab.reel?.montrer && annonces;
  useEffect(() => {
    if (!inviter) return;
    let id = 0;
    const essayer = () => {
      if (document.querySelector('[aria-modal="true"]')) id = window.setTimeout(essayer, 1000);
      else setInvitation(true);
    };
    id = window.setTimeout(essayer, 900);
    return () => window.clearTimeout(id);
  }, [inviter]);
  // Touché depuis la notification (`/pro?reel=1`) : la fenêtre tout de suite.
  useEffect(() => {
    if (params.get('reel') !== '1' || !collab.pret) return;
    setParams((p) => (p.delete('reel'), p), { replace: true });
    if (collab.reel) setInvitation(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, collab.pret]);

  // Ouvert depuis la notification de la nouveauté « Ma pub » (`/pro?pub=1`) : la vidéo directement (14 déc. 2026).
  useEffect(() => {
    if (params.get('pub') !== '1') return;
    setParams((p) => (p.delete('pub'), p), { replace: true });
    fermerNouveaute();
    ouvrir('pub');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  // CARTES VERTICALES (14 déc. 2026, piste B de /maquettes/accueil-raccourcis/ choisie par le propriétaire) :
  // des vignettes au format story qu'on fait glisser ; une fine barre en haut remplace l'anneau « nouveau ».
  const nbConseils = tips.filter((x) => !x.quotidien).length;
  // Sans VRAIE photo du pro, jamais d'image d'illustration (14 déc. 2026, demande du propriétaire) : des cartes
  // dessinées et animées à la place (bobine + lecture pour Ma pub, ses vraies heures libres pour Ma story).
  const sienne = salon.coverUrl ?? salon.photos[0]?.url ?? salon.works[0]?.url ?? null;
  const heuresLibres = hours.slice(0, 2).map((h) => minutesToTime(h.start));
  const ronds: { g: Groupe; nom: string; ton: 'photo' | 'clair' | 'encre' | 'rose'; image?: string; contenu: ReactNode }[] = [
    // « Ma pub » en premier (13 déc. 2026, demande du propriétaire), puis « Ma story ».
    {
      g: 'pub',
      nom: t('Ma pub'),
      ton: sienne ? 'photo' : 'encre',
      image: sienne ?? undefined,
      contenu: (
        <>
          {!sienne && (
            <>
              <span className="s7-film" aria-hidden>
                <i />
                <i />
                <i />
                <i />
              </span>
              <span className="s7-lire" aria-hidden>
                <Play size={18} strokeWidth={2.4} fill="currentColor" />
              </span>
            </>
          )}
          <span className="s7-bas">
            <Play size={12} strokeWidth={2.6} fill="currentColor" aria-hidden />
            {PUB_DUREE}
          </span>
        </>
      ),
    },
    ...(salon.isPublished
      ? [
          {
            g: 'story' as const,
            nom: t('Ma story'),
            ton: sienne ? ('photo' as const) : ('rose' as const),
            image: sienne ?? undefined,
            contenu: (
              <>
                <span className="s7-plus" aria-hidden>
                  <I icon={Plus} size={12} strokeWidth={3} />
                </span>
                {!sienne && heuresLibres.length > 0 && (
                  <span className="s7-heures" aria-hidden>
                    {heuresLibres.map((h, k) => (
                      <i key={h} style={{ ['--k' as string]: k } as CSSProperties}>
                        {h}
                      </i>
                    ))}
                  </span>
                )}
                {!sienne && heuresLibres.length === 0 && <I icon={CalendarPlus} size={28} strokeWidth={1.7} />}
                <span className="s7-bas">{libres > 0 ? t('{n} libres', { n: libres }) : t('Créer')}</span>
              </>
            ),
          },
        ]
      : []),
    // « Conseils » seulement s'il y a un VRAI conseil (13 déc. 2026). Pas de « Nouveautés » : leur fenêtre s'ouvre
    // depuis la notification « Nouveauté Salon DZ » (`/pro?conseil=1`).
    ...(nbConseils
      ? [
          {
            g: 'conseil' as const,
            nom: t('Conseils'),
            ton: 'clair' as const,
            contenu: (
              <>
                <span className="s7-gros">{nbConseils}</span>
                <span className="s7-mini">{t('À FAIRE')}</span>
              </>
            ),
          },
        ]
      : []),
    ...(loyalty.isFetched
      ? [
          {
            g: 'fid' as const,
            nom: t('Fidélité'),
            ton: 'encre' as const,
            contenu: (
              <>
                <I icon={Gift} size={26} strokeWidth={1.8} />
                <span className="s7-mini">{fidOn ? t('ACTIVE') : t('À ACTIVER')}</span>
              </>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <div className="s7" role="group" aria-label={t('Raccourcis')}>
        {ronds.map((r, i) => {
          const n = Math.max(1, Math.min(4, slides.filter((x) => x.g === r.g).length));
          return (
            <button key={r.g} type="button" className={`s7-so${vu(r.g) ? ' vu' : ''}`} style={{ ['--i' as string]: i } as CSSProperties} onClick={() => ouvrir(r.g)}>
              <span className={`s7-v ${r.ton}`} style={r.image ? { backgroundImage: `url("${r.image}")` } : undefined}>
                <span className="s7-barre" aria-hidden>
                  {Array.from({ length: n }, (_, k) => (
                    <i key={k} style={{ ['--k' as string]: k } as CSSProperties} />
                  ))}
                </span>
                {r.contenu}
              </span>
              <span className="s7-nom">{r.nom}</span>
            </button>
          );
        })}
      </div>
      {open && (
        <FenetreGroupe
          titre={open === 'conseil' ? t('Conseils') : open === 'news' ? t('Nouveautés') : t('Fidélité')}
          icon={open === 'conseil' ? Lightbulb : open === 'news' ? Sparkles : Gift}
          encre={open === 'conseil'}
          cartes={slides.filter((x) => x.g === open)}
          onClose={fermer}
        />
      )}
      {pub && (
        <MaPub
          salon={salon}
          load={loadVideo}
          version={fileKey}
          file={`salondz-video-${salon.slug}`}
          handle={instagramHandle?.replace(/^@/, '') ?? null}
          link={short}
          onClose={() => setPub(false)}
        />
      )}
      {invitation && collab.reel && !pub && (
        <ReelCollabFenetre reel={collab.reel} salon={salon} lien={short} agir={collab.agir} onClose={() => setInvitation(false)} />
      )}
      {nouveaute && !pub && (
        <NouveauteReel
          onClose={fermerNouveaute}
          onVoir={() => {
            fermerNouveaute();
            ouvrir('pub');
          }}
        />
      )}
      {story && (
        <Fenetre label={t('Ma story')} className="fs" onClose={() => setStory(false)}>
          {() => <StoryCard salon={salon} url={url} short={short} />}
        </Fenetre>
      )}
    </>
  );
}
