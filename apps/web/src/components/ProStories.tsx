/**
 * Les stories de l'accueil pro (13 déc. 2026, maquette `maquettes/accueil-pro-7` appliquée à la demande du
 * propriétaire) : Ma story, Ma pub, Conseils, Nouveautés, Fidélité. Chaque rond porte un anneau EN
 * SEGMENTS (un par contenu : 3 conseils = 3 segments) en pêche, rose et lavande, qui se dessine à
 * l'ouverture et passe en gris une fois vu ; étiquettes « N libres » sur Ma story et la durée sur Ma pub.
 * Lecteur plein écran : toucher à droite = suivante, à gauche = précédente, enchaînement automatique.
 */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router';
import { Gift, Lightbulb, Megaphone, Play, Plus, Sparkles, X, type LucideIcon } from 'lucide-react';
import { useApi, useLabelSocials } from '@salondz/api-client';
import { useQuery } from '@tanstack/react-query';
import { minutesToTime, toLocalDateKey } from '@salondz/constants';
import type { SalonOwnerView } from '@salondz/types';
import { I } from './ui';
import { usePlan } from './Plans';
import { MaPub, PUB_DUREE } from './MaPub';
import { StoryCard } from './StoryCard';
import { BIO_VIDEO_MS, bioVideoVersion, loadBioVideo } from '@/lib/bioVideo';
import { proProfile, profilePhotos, profileQuestion } from '@/lib/proProfile';
import { MAX_TIPS, proTips, type ProTip } from '@/lib/proTips';
import { useStoryDefaultDay } from '@/lib/useStorySlots';
import { prepareVideo } from '@/lib/bioVideoStore';
import { t } from '@/i18n';

const SLIDE_MS = 4000;
const PREPARE_AFTER_MS = 3000;

type Groupe = 'story' | 'pub' | 'conseil' | 'news' | 'fid';
interface Slide {
  g: Groupe;
  titre: string;
  img?: string;
  icon?: LucideIcon;
  h: string;
  p: string;
  go?: string;
  action?: () => void;
}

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

/** Anneau en segments, dessiné à l'ouverture (`.s7-rg circle`). */
function Anneau({ n }: { n: number }) {
  const r = 33;
  const C = 2 * Math.PI * r;
  const gap = n > 1 ? 7 : 0;
  const l = C / n - gap;
  return (
    <svg className="s7-rg" viewBox="-2 -2 72 72" aria-hidden>
      <defs>
        <linearGradient id="s7-grad" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#f0b89a" />
          <stop offset=".5" stopColor="#e98fb0" />
          <stop offset="1" stopColor="#9fb4f2" />
        </linearGradient>
      </defs>
      {Array.from({ length: n }, (_, k) => (
        <circle
          key={k}
          cx="34"
          cy="34"
          r={r}
          stroke="url(#s7-grad)"
          style={{ ['--l' as string]: l.toFixed(1), ['--k' as string]: k } as CSSProperties}
          transform={`rotate(${-90 + (360 / n) * k + (gap / C) * 180} 34 34)`}
        />
      ))}
    </svg>
  );
}

/** Lecteur des stories : segments du groupe, avatar + titre, carte, bouton blanc. */
function Lecteur({ slides, start, onSeen, onClose }: { slides: Slide[]; start: number; onSeen: (g: Groupe) => void; onClose: () => void }) {
  const [i, setI] = useState(start);
  const it = slides[i];
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  useEffect(() => {
    if (!it) {
      onClose();
      return;
    }
    onSeen(it.g);
    const id = window.setTimeout(() => setI((n) => n + 1), SLIDE_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);
  if (!it) return null;
  const groupe = slides.map((x, j) => [x, j] as const).filter(([x]) => x.g === it.g);
  const Icone = it.icon;
  return createPortal(
    <div className="s7v" role="dialog" aria-modal="true" aria-label={it.titre}>
      <div className="s7v-pb" aria-hidden>
        {groupe.map(([, j]) => (
          <i key={`${i}-${j}`} className={j < i ? 'fait' : j === i ? 'cours' : ''}>
            <b style={j === i ? { animationDuration: `${SLIDE_MS}ms` } : undefined} />
          </i>
        ))}
      </div>
      <button type="button" className="s7v-z g" aria-label={t('Précédent')} onClick={() => setI((n) => Math.max(0, n - 1))} />
      <button type="button" className="s7v-z d" aria-label={t('Suivant')} onClick={() => setI((n) => n + 1)} />
      <div className="s7v-hd">
        <span style={it.img ? { backgroundImage: `url("${it.img}")` } : undefined} aria-hidden />
        <b>{it.titre}</b>
        <button type="button" aria-label={t('Fermer')} onClick={onClose}>
          <I icon={X} size={22} />
        </button>
      </div>
      <div
        key={i}
        className={`s7v-bd${it.img ? ' ph' : ''} ${it.g}`}
        style={it.img ? { backgroundImage: `url("${it.img}")` } : undefined}
      >
        {!it.img && Icone && (
          <span className="s7v-ic" aria-hidden>
            <I icon={Icone} size={46} strokeWidth={1.6} />
          </span>
        )}
        <h4>{it.h}</h4>
        <p>{it.p}</p>
        {it.go && it.action && (
          <button type="button" className="s7v-go" onClick={it.action}>
            {it.go}
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** « Publier ma story » : l'atelier de la story dans une feuille basse. */
function FeuilleStory({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return createPortal(
    <>
      <button type="button" className="h11-veil" aria-label={t('Fermer')} onClick={onClose} />
      <div className="h11-sheet-w">
        <div className="h11-sheet s7-sheet" role="dialog" aria-modal="true" aria-label={t('Ma story')}>
          {children}
        </div>
      </div>
    </>,
    document.body,
  );
}

export function ProStoryRail({ salon, short, url, pending }: { salon: SalonOwnerView; short: string; url: string; pending: number }) {
  const navigate = useNavigate();
  const today = toLocalDateKey();
  const { date, hours, ready } = useStoryDefaultDay(salon);
  const socials = useLabelSocials();
  const [open, setOpen] = useState<number | null>(null);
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

  const photos = useMemo(() => profilePhotos(salon), [salon]);
  const photo = salon.coverUrl ?? photos[0];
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
    setOpen(null);
    if (to.startsWith('http')) window.open(to, '_blank', 'noopener');
    else navigate(to);
  };

  const slides: Slide[] = [
    ...(salon.isPublished
      ? [
          {
            g: 'story' as const,
            titre: t('Ma story'),
            img: photo,
            h: libres
              ? libres === 1
                ? t("Aujourd'hui, 1 créneau libre")
                : t("Aujourd'hui, {n} créneaux libres", { n: libres })
              : t('Vos prochains créneaux libres'),
            p: libres
              ? t('{heures} — prête pour Instagram et Snapchat.', { heures: hours.slice(0, 4).map((h) => minutesToTime(h.start)).join(' · ') })
              : t('Prête pour Instagram et Snapchat.'),
            go: t('Publier ma story'),
            action: () => (setOpen(null), setStory(true)),
          },
        ]
      : []),
    {
      g: 'pub',
      titre: t('Ma pub'),
      img: photos[0],
      h: t('Votre nouvelle vidéo est prête'),
      p: t('Vos prestations et vos prix à jour, en {n} secondes.', { n: Math.round(BIO_VIDEO_MS / 1000) }),
      go: t('Partager la vidéo'),
      action: () => (setOpen(null), setPub(true)),
    },
    ...tips.map((tip, n) => ({
      g: 'conseil' as const,
      titre: t('Conseil {i}/{n}', { i: n + 1, n: tips.length }),
      icon: tip.icon ?? Lightbulb,
      h: tip.title,
      p: tip.body,
      go: tip.to ? tip.action : undefined,
      action: tip.to ? () => aller(tip.to!) : undefined,
    })),
    ...nouveautes.map((n) => ({
      g: 'news' as const,
      titre: t('Nouveautés'),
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
            titre: t('Fidélité'),
            icon: Gift,
            h: fidOn ? t('Votre carte de fidélité est active') : t('6e visite offerte'),
            p: fidOn ? t('Vos clientes cumulent leurs visites à chaque rendez-vous.') : t('Activez la carte à tampons pour faire revenir vos clientes.'),
            go: fidOn ? t('Voir') : t('Activer'),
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
  const ouvrir = (g: Groupe) => {
    const i = slides.findIndex((x) => x.g === g);
    if (i >= 0) setOpen(i);
  };

  // Ouvert depuis la notification « Nouveauté Salon DZ » (`/pro?conseil=1`) : les nouveautés, sinon les conseils.
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get('conseil') !== '1' || !news.isFetched) return;
    setParams((p) => (p.delete('conseil'), p), { replace: true });
    ouvrir(nouveautes.length ? 'news' : 'conseil');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, news.isFetched]);

  const ronds: { g: Groupe; nom: string; fond: ReactNode; badge?: ReactNode }[] = [
    ...(salon.isPublished
      ? [
          {
            g: 'story' as const,
            nom: t('Ma story'),
            fond: <span className="s7-ph" style={photo ? { backgroundImage: `url("${photo}")` } : undefined} />,
            badge: (
              <>
                <span className="s7-add" aria-hidden>
                  <I icon={Plus} size={12} strokeWidth={3} />
                </span>
                {libres > 0 && <span className="s7-nw lib">{t('{n} libres', { n: libres })}</span>}
              </>
            ),
          },
        ]
      : []),
    {
      g: 'pub',
      nom: t('Ma pub'),
      fond: (
        <span className="s7-ph" style={photos[0] ? { backgroundImage: `url("${photos[0]}")` } : undefined}>
          <Play size={20} strokeWidth={2.4} fill="currentColor" aria-hidden />
        </span>
      ),
      badge: <span className="s7-nw k">{PUB_DUREE}</span>,
    },
    ...(tips.length ? [{ g: 'conseil' as const, nom: t('Conseils'), fond: <span className="s7-ink"><I icon={Lightbulb} size={23} /></span> }] : []),
    ...(nouveautes.length ? [{ g: 'news' as const, nom: t('Nouveautés'), fond: <span className="s7-bl"><I icon={Sparkles} size={22} /></span> }] : []),
    ...(loyalty.isFetched ? [{ g: 'fid' as const, nom: t('Fidélité'), fond: <span className="s7-bl"><I icon={Gift} size={22} /></span> }] : []),
  ];

  return (
    <>
      <div className="s7" role="group" aria-label={t('Stories')}>
        {ronds.map((r, i) => (
          <button key={r.g} type="button" className={`s7-so${vu(r.g) ? ' vu' : ''}`} style={{ ['--i' as string]: i } as CSSProperties} onClick={() => ouvrir(r.g)}>
            <span className="s7-c">
              {r.fond}
              <Anneau n={Math.max(1, slides.filter((x) => x.g === r.g).length)} />
              {r.badge}
            </span>
            {r.nom}
          </button>
        ))}
      </div>
      {open !== null && <Lecteur slides={slides} start={open} onSeen={marquer} onClose={fermer} />}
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
      {story && (
        <FeuilleStory onClose={() => setStory(false)}>
          <StoryCard salon={salon} url={url} short={short} />
        </FeuilleStory>
      )}
    </>
  );
}
