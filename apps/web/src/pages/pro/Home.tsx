/**
 * PRO-F 22 — Accueil professionnel, sur le modèle de mew3id (refonte demandée le 4 nov. 2026 :
 * « très facile, moins d'écriture ») :
 *
 *   1. l'en-tête violet : bonjour, cloche, ronds de stories, puis les PROCHAINS RENDEZ-VOUS
 *      (`HomeUpcoming` : résumé du jour, le prochain en grand, les suivants en lignes) ;
 *   2. le LIEN de réservation, posé à cheval sur l'en-tête : copier, code QR, partager ses disponibilités ;
 *   3. MA PAGE : visites, réservations et visites par jour ;
 *   4. MA STORY : préparée sur place.
 */
import { PlanTag, usePlan } from '@/components/Plans';
import { TrialReveal, essaiDejaVu } from '@/components/TrialReveal';
import { ReseauxDemande } from '@/components/Reseaux';
import { PhotosDemande, vitrineADemander } from '@/components/PhotosDemande';
import { useActingAs } from '@/lib/actingAs';
import { Link, useSearchParams } from 'react-router';
import { WhatsAppGlyph } from '@/components/BrandIcons';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CalendarClock, Check, Copy, Download, Phone, QrCode, X } from 'lucide-react';
import {
  useMe,
  useProBookingMutations,
  useProBookings,
  useProPageStats,
  useProPendingBookings,
  useProReseaux,
  useProSalon,
  useSeenOnDisplay,
  useUnreadNotifications,
} from '@salondz/api-client';
import { formatLocale, toLocalDateKey, weekKeys } from '@salondz/constants';
import { I, Skeleton } from '@/components/ui';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { ErrorMessage } from '@/components/ErrorMessage';
import { BookingPeekSheet } from '@/components/BookingPeekSheet';
import { HomeUpcoming } from '@/components/HomeUpcoming';
import { DispoSheet } from '@/components/DispoSheet';
import { ProStoryRail } from '@/components/ProStories';
import { QuickCloseBanner } from '@/components/QuickClose';
import { ScanCardButton } from '@/components/CardScanner';
import { Neige, useThemeNoel } from '@/components/Neige';
import { PageHorsLigne } from '@/components/PageHorsLigne';
import { StoryCard } from '@/components/StoryCard';
import { NotificationsSheet } from '@/pages/AccountNotifications';
import { useCopy, useLabelUrl, useQr } from '@/lib/publicLinks';
import { t } from '@/i18n';
import { isNative } from '@/lib/native';

/** Heure courante rafraîchie chaque minute (« dans 25 min », « en cours »). */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

type Toast = { text: string; kind: 'ok' | 'call' | 'wa' } | null;
type Sheet = { kind: 'qr' } | { kind: 'dispo' } | null;

export function ProHome() {
  const me = useMe();
  const proSalon = useProSalon().data;
  const salon = proSalon?.salon ?? null;
  const planInfo = usePlan(!!salon).data;
  const plan = planInfo?.plan;
  // « 3 mois offerts » (6 déc. 2026) : dévoilé une fois par salon et par appareil — essai qui vient
  // de s'ouvrir, ou offre à activer pour un salon en Gratuit qui ne l'a jamais eu.
  const pilotage = useActingAs();
  const [revealFerme, setRevealFerme] = useState(false);
  // `?cadeau=1` = ouvert par la notification « 3 mois MAX offerts » : montré même déjà vu.
  const [params, setParams] = useSearchParams();
  const cadeau = params.get('cadeau') === '1';
  const revealMode = !salon || pilotage || revealFerme || (!cadeau && essaiDejaVu(salon.id)) ? null : planInfo?.trial ? 'ouvert' : planInfo?.trialAvailable ? 'offre' : null;
  const fermerReveal = () => {
    setRevealFerme(true);
    if (cadeau) setParams((p) => (p.delete('cadeau'), p), { replace: true });
  };
  // RÉSEAUX SOCIAUX (11 déc. 2026) : demandés UNE fois, une fois dans son espace, après le cadeau d'essai.
  const reseaux = useProReseaux(!!salon && !pilotage);
  const [reseauxFerme, setReseauxFerme] = useState(false);
  const demanderReseaux = !!salon && !pilotage && !revealMode && !reseauxFerme && reseaux.data?.demande === false;
  // VOTRE VITRINE (12 déc. 2026) : photo de profil, couverture, réalisations — à l'ouverture de l'application,
  // tant qu'il en manque une, APRÈS les fenêtres ci-dessus et jamais dans la même ouverture qu'elles.
  const planPret = usePlan(!!salon).isFetched;
  const [vitrine, setVitrine] = useState<'?' | 'oui' | 'non'>('?');
  useEffect(() => {
    if (vitrine !== '?' || !salon) return;
    if (pilotage) return setVitrine('non');
    if (!planPret || !reseaux.isFetched || revealMode || demanderReseaux) return;
    setVitrine(!revealFerme && !reseauxFerme && vitrineADemander(salon) ? 'oui' : 'non');
  }, [vitrine, salon, pilotage, planPret, reseaux.isFetched, revealMode, demanderReseaux, revealFerme, reseauxFerme]);
  const today = toLocalDateKey();
  const week = weekKeys(today);
  const todayList = useProBookings({ from: today, to: today, limit: 50 }, !!salon);
  const pending = useProPendingBookings();
  const pageStats = useProPageStats(week[0]!, week[6]!, !!salon);
  const nonLues = useUnreadNotifications(!!salon);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const { setStatus } = useProBookingMutations();
  const [bell, setBell] = useState(false);
  const closeSheet = useCallback(() => setSheet(null), []);
  const [toast, setToast] = useState<Toast>(null);
  const [, copy] = useCopy();
  const now = useNow();
  const link = useLabelUrl(salon?.slug ?? '');

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const profile = proSalon?.owner ?? me.data?.profile;
  const firstName = (profile?.fullName ?? salon?.name ?? '').split(' ')[0];

  const allToday = (todayList.data?.items ?? [])
    .filter((b) => b.status !== 'cancelled')
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const upcoming = allToday.filter(
    (b) => new Date(b.endsAt).getTime() > now && (b.status === 'pending' || b.status === 'confirmed'),
  );
  useSeenOnDisplay(
    allToday.map((b) => b.id),
    !!salon && !todayList.isFetching && !pending.isFetching,
  );


  const dateLine = new Intl.DateTimeFormat(formatLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Africa/Algiers',
  }).format(new Date());

  // Thème « minimal éditorial » (11 nov. 2026) : le haut de l'accueil porte la photo du salon,
  // très floutée (`.h12-top::before`). Sans photo, le fond uni de la page suffit.
  // VIOLET UNI (20 nov. 2026, choix du propriétaire) : plus de photo floutée (elle donnait du marron) ;
  // le haut est un aplat violet qui monte sous la barre d'état, comme mew3id (`styles/planity.css`).
  // STYLE CLAUDE (25 nov. 2026, demande du propriétaire) : retour de la photo du salon, très floutée
  // et éclaircie sur le fond crème, comme la maquette ; plus d'aplat sombre.
  const fondSalon: string | null = salon?.coverUrl ?? null;
  // Sur cet écran seulement, l'heure et la batterie du téléphone passent en BLANC (sur le violet) ;
  // elles redeviennent foncées en quittant l'accueil.
  useEffect(() => {
    if (!isNative()) return;
    let actif = true;
    const poser = (blanc: boolean) =>
      void import('@capacitor/status-bar')
        .then(({ StatusBar, Style }) => StatusBar.setStyle({ style: blanc ? Style.Dark : Style.Light }))
        .catch(() => undefined);
    // En-tête CLAIR depuis le 25 nov. 2026 : icônes foncées, comme sur les autres écrans.
    poser(false);
    const id = window.setTimeout(() => actif && poser(false), 2200);
    return () => {
      actif = false;
      window.clearTimeout(id);
      poser(false);
    };
  }, []);

  const ps = pageStats.data;
  const maxViews = Math.max(1, ...(ps?.byDay.map((d) => d.views) ?? [1]));

  const noel = useThemeNoel();
  return (
    <Screen bottom={NAV_PAD} gap={16} className="h12 h12-claude">
      <header
        className={`h12-top${fondSalon ? ' photo' : ''}`}
        style={fondSalon ? { ['--fond-salon' as string]: `url("${fondSalon}")` } : undefined}
      >
        {/* Noël (thème de saison réglé par le super admin) : neige fine dans l'en-tête, « Bonnes fêtes ». */}
        {noel && <Neige />}
        <div className="h12-hd">
          <div className="min-w-0 flex-1">
            <span className="h12-date">
              {dateLine}
              {noel && <span className="h12-fetes">{t('Bonnes fêtes')}</span>}
            </span>
            <span className="h12-hi flex items-center gap-2">
              <span className="truncate">
                {t('Bonjour')} {firstName}
              </span>
              <Link to="/pro/abonnement" className="flex-none" aria-label={t('Mon abonnement')}>
                <PlanTag plan={plan} trial={planInfo?.trial} />
              </Link>
            </span>
          </div>
          {/* Scanner la carte Wallet d'une cliente au comptoir (11 déc. 2026) → sa fiche. */}
          <ScanCardButton />
          <button type="button" className="h12-bell" aria-label={nonLues ? `${t('Notifications')} · ${nonLues}` : t('Notifications')} onClick={() => setBell(true)}>
            <I icon={Bell} size={20} strokeWidth={1.8} />
            {nonLues > 0 && <i aria-hidden />}
          </button>
        </div>
        {salon && <PageHorsLigne salon={salon} />}
        {salon && <ProStoryRail salon={salon} short={link.short} pending={pending.data?.items.length ?? 0} />}
        <HomeUpcoming all={allToday} upcoming={upcoming} now={now} salon={salon} setStatus={setStatus} onPeek={setPeek} />
      </header>

      {salon && (
        <section className="h12-card h12-link" aria-label={t('Votre lien de réservation')}>
          <span className="h12-l">{t('Votre lien de réservation')}</span>
          <span className="h12-u" dir="ltr">
            {link.short}
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="h11-b soft"
              onClick={() => {
                copy(link.url);
                setToast({ text: t('Lien copié'), kind: 'ok' });
              }}
            >
              <I icon={Copy} size={17} strokeWidth={2} /> {t('Copier')}
            </button>
            <button type="button" className="h11-b grad" onClick={() => setSheet({ kind: 'qr' })}>
              <I icon={QrCode} size={17} strokeWidth={2} /> {t('Code QR')}
            </button>
          </div>
          <button type="button" className="h11-b out" onClick={() => setSheet({ kind: 'dispo' })}>
            <I icon={CalendarClock} size={17} strokeWidth={2} /> {t('Partager mes disponibilités')}
          </button>
        </section>
      )}

      {salon && <QuickCloseBanner />}

      {setStatus.error && <ErrorMessage error={setStatus.error} />}
      {todayList.isPending && <Skeleton className="h-[6rem] w-full !rounded-[var(--radius-card)]" />}
      {todayList.isError && <ErrorMessage error={todayList.error} retry={() => todayList.refetch()} />}
      {ps && (
        <section className="flex flex-col gap-2" aria-label={t('Ma page')}>
          <h2 className="h12-h">
            {t('Ma page')} <Link to="/pro/ma-page">{t('D’où viennent vos clientes')}</Link>
          </h2>
          {/* Toucher la carte ouvre le détail : provenances, nouvelles clientes, ce que Salon DZ rapporte. */}
          <Link to="/pro/ma-page" className="h12-card block" aria-label={t('Voir le détail de ma page')}>
            <div className="h12-kp">
              <div>
                <b>{ps.total}</b>
                <span>{t('visites')}</span>
              </div>
              <div>
                <b className="acc">{ps.bookings}</b>
                <span>{t('réservations')}</span>
              </div>
            </div>
            <div className="h12-bars" role="img" aria-label={`${t('Visites par jour')} : ${ps.byDay.map((d) => d.views).join(', ')}`}>
              {ps.byDay.map((d) => (
                <div key={d.date}>
                  <i className={d.date === today ? 'on' : ''} style={{ height: `${Math.max(3, Math.round((d.views / maxViews) * 40))}px` }} />
                  <span>
                    {new Intl.DateTimeFormat(formatLocale(), { weekday: 'narrow', timeZone: 'UTC' }).format(new Date(`${d.date}T12:00:00Z`))}
                  </span>
                </div>
              ))}
            </div>
          </Link>
        </section>
      )}

      {/* Pas de story tant que la page n'est pas en ligne : son lien mènerait à « Salon introuvable ». */}
      {salon?.isPublished && <StoryCard salon={salon} url={link.url} short={link.short} />}

      {toast &&
        createPortal(
          <div role="status" className={`h11-toast ${toast.kind}`}>
            <span>
              {toast.kind === 'wa' ? <WhatsAppGlyph size={13} /> : <I icon={toast.kind === 'call' ? Phone : Check} size={13} strokeWidth={3} />}
            </span>
            {toast.text}
          </div>,
          document.body,
        )}
      {sheet?.kind === 'qr' && salon && <QrDialog url={`${link.url}?src=qr`} name={salon.name} slug={salon.slug} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'dispo' && salon && (
        <DispoSheet
          salon={salon}
          url={link.url}
          onClose={closeSheet}
          onCopy={(text) => {
            copy(text);
            closeSheet();
            setToast({ text: t('Message copié'), kind: 'ok' });
          }}
        />
      )}
      {bell && <NotificationsSheet onClose={() => setBell(false)} />}
      {peek && <BookingPeekSheet id={peek} onClose={() => setPeek(null)} />}
      {demanderReseaux && <ReseauxDemande onClose={() => setReseauxFerme(true)} />}
      {vitrine === 'oui' && salon && <PhotosDemande salon={salon} onClose={() => setVitrine('non')} />}
      {revealMode && salon && <TrialReveal salonId={salon.id} mode={revealMode} until={planInfo?.until} onClose={fermerReveal} />}
    </Screen>
  );
}

/* ================================================================== feuilles et fenêtre */

function Overlay({ onClose, children, center }: { onClose: () => void; children: ReactNode; center?: boolean }) {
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
      <div className={center ? 'h11-dlg-w' : 'h11-sheet-w'}>{children}</div>
    </>,
    document.body,
  );
}


function QrDialog({ url, name, slug, onClose }: { url: string; name: string; slug: string; onClose: () => void }) {
  const qr = useQr(url, 520);
  return (
    <Overlay onClose={onClose} center>
      <div role="dialog" aria-modal="true" aria-label={t('Code QR de votre page')} className="h11-dlg">
        <button type="button" className="rx h11-dlg-x" aria-label={t('Fermer')} onClick={onClose}>
          <I icon={X} size={18} />
        </button>
        <h3>{t('Réservez votre créneau')}</h3>
        <p>{t('Scannez ce code pour accéder à {name}', { name })}</p>
        <div className="h11-qr">{qr ? <img src={qr} alt={t('Code QR de votre page')} width={220} height={220} /> : <Skeleton className="h-[220px] w-[220px]" />}</div>
        <p>{t('Scannez ce code pour accéder directement à la page de réservation de {name}.', { name })}</p>
        <a className="h11-b grad h11-dl" href={qr ?? undefined} download={`salondz-qr-${slug}.png`}>
          <I icon={Download} size={20} strokeWidth={2} /> {t('Télécharger le QR Code')}
        </a>
      </div>
    </Overlay>
  );
}
