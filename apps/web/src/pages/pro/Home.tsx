/**
 * Accueil professionnel v7 (13 déc. 2026, maquette `maquettes/accueil-pro-7` appliquée à 100 % à la demande
 * du propriétaire) : fond léger, écriture Salon DZ (Lora pour les titres, noms, heures et chiffres),
 *
 *   1. « Bonjour », date, scanner et cloche ; les STORIES (Ma story, Ma pub, Conseils, Nouveautés, Fidélité) ;
 *   2. « N rendez-vous aujourd'hui » et LE prochain, avec « Envoyer le rappel » (WhatsApp), SMS, appel ;
 *   3. le LIEN de réservation : statut, Copier, WhatsApp / Bio Insta / Affiche QR, « Remplir mes créneaux libres » ;
 *   4. MA PAGE : visites, réservations, « D'où viennent vos clientes » en barres par provenance ;
 *   5. l'abonnement, puis « Nouveau rendez-vous » flottant au-dessus de la barre du bas.
 */
import { usePlan } from '@/components/Plans';
import { TrialReveal, essaiDejaVu } from '@/components/TrialReveal';
import { ReseauxDemande } from '@/components/Reseaux';
import { PhotosDemande, vitrineADemander } from '@/components/PhotosDemande';
import { useActingAs } from '@/lib/actingAs';
import { Link, useSearchParams } from 'react-router';
import { InstagramLogo, SnapchatLogo, WhatsAppGlyph, WhatsAppLogo } from '@/components/BrandIcons';
import { Wordmark } from '@/components/Wordmark';
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CalendarClock, Check, ChevronRight, Copy, Crown, Download, Link2, Phone, QrCode, Send, X } from 'lucide-react';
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
import { formatLocale, formatPrix, formatTimeDZ, planById, toLocalDateKey, weekKeys } from '@salondz/constants';
import type { BookingWithStaff, PageViewSource, SalonOwnerView } from '@salondz/types';
import { Button, I, Skeleton } from '@/components/ui';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { ErrorMessage } from '@/components/ErrorMessage';
import { BookingPeekSheet } from '@/components/BookingPeekSheet';
import { DispoSheet } from '@/components/DispoSheet';
import { ProStoryRail } from '@/components/ProStories';
import { QuickCloseBanner } from '@/components/QuickClose';
import { ScanCardButton } from '@/components/CardScanner';
import { Neige, useThemeNoel } from '@/components/Neige';
import { PageHorsLigne } from '@/components/PageHorsLigne';
import { NotificationsSheet } from '@/pages/AccountNotifications';
import { useCopy, useLabelUrl, useQr } from '@/lib/publicLinks';
import { ICONE } from '@/lib/actionIcons';
import { formatDuration } from '@/lib/format';
import { answerReminder, fillReminder, readReminderMessage, remindedLabel, startReminder, useAskInline, usePendingReminder, useReminded } from '@/lib/reminders';
import { useStoryDefaultDay } from '@/lib/useStorySlots';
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
  const noel = useThemeNoel();
  const [next] = upcoming;
  const nb = allToday.length;

  return (
    <Screen bottom={NAV_PAD} gap={0} className="a7">
      {/* Noël (thème de saison réglé par le super admin) : neige fine, « Bonnes fêtes » en or. */}
      {noel && <Neige />}
      <div className="a7-hd">
        <div className="min-w-0 flex-1">
          <div className="a7-d">
            <span className="a7-cap">{dateLine}</span>
            {noel && (
              <>
                {' · '}
                <em>{t('Bonnes fêtes')}</em>
              </>
            )}
          </div>
          <h1 className="a7-hi" dir="auto">
            {t('Bonjour')} {firstName}
          </h1>
        </div>
        <div className="a7-r">
          {/* Scanner la carte Wallet d'une cliente au comptoir (11 déc. 2026) → sa fiche. */}
          <ScanCardButton />
          <button type="button" className="h12-bell a7-bell" aria-label={nonLues ? `${t('Notifications')} · ${nonLues}` : t('Notifications')} onClick={() => setBell(true)}>
            <I icon={Bell} size={20} strokeWidth={2} />
            {nonLues > 0 && <em>{nonLues > 9 ? '9+' : nonLues}</em>}
          </button>
        </div>
      </div>
      {salon && <PageHorsLigne salon={salon} />}
      {salon && <ProStoryRail salon={salon} short={link.short} url={link.url} pending={pending.data?.items.length ?? 0} annonces={vitrine === 'non' && !revealMode && !demanderReseaux} />}

      <div className="a7-h">
        {/* Journée vide : le titre ne répète plus ce que dit la carte (14 déc. 2026, demande du propriétaire). */}
        <b>{nb === 0 ? t("Aujourd'hui") : nb === 1 ? t("1 rendez-vous aujourd'hui") : t("{n} rendez-vous aujourd'hui", { n: nb })}</b>
        <Link to="/pro/agenda">{t('Agenda')}</Link>
      </div>
      {todayList.isPending && <Skeleton className="h-[9rem] w-full !rounded-[14px]" />}
      {todayList.isError && <ErrorMessage error={todayList.error} retry={() => todayList.refetch()} />}
      {setStatus.error && <ErrorMessage error={setStatus.error} />}
      {next ? (
        <Prochain b={next} now={now} salon={salon} setStatus={setStatus} onPeek={setPeek} />
      ) : (
        todayList.isSuccess && (
          // Une seule information et l'action qui sert : remplir la journée en partageant ses créneaux.
          <div className="a7-card a7-libre">
            <span className="a7-libre-ic" aria-hidden>
              <I icon={CalendarClock} size={20} />
            </span>
            <b>{nb ? t('Plus rien de prévu') : t('Journée libre')}</b>
            {salon?.isPublished && (
              <button type="button" aria-label={t('Partager mes créneaux')} onClick={() => setSheet({ kind: 'dispo' })}>
                <I icon={Send} size={15} />
                {t('Mes créneaux')}
              </button>
            )}
          </div>
        )
      )}

      {salon && (
        <>
          <div className="a7-h">
            <b>{t('Votre lien de réservation')}</b>
            <span className={`a7-enl${salon.isPublished ? '' : ' off'}`}>{salon.isPublished ? t('En ligne') : t('Hors ligne')}</span>
          </div>
          <LienCarte
            salon={salon}
            url={link.url}
            short={link.short}
            onCopy={(text, msg) => {
              copy(text);
              setToast({ text: msg, kind: 'ok' });
            }}
            onQr={() => setSheet({ kind: 'qr' })}
            onDispo={() => setSheet({ kind: 'dispo' })}
          />
        </>
      )}

      {salon && <QuickCloseBanner />}

      {ps && (
        <>
          <div className="a7-h">
            <b>{t('Ma page')}</b>
            <Link to="/pro/ma-page">{t('Cette semaine')}</Link>
          </div>
          <Link to="/pro/ma-page" className="a7-card a7-mp" aria-label={t('Voir le détail de ma page')}>
            <div className="a7-kp">
              <div>
                <b>{ps.total}</b>
                <span>{t('visites')}</span>
              </div>
              <i aria-hidden />
              <div>
                <b>{ps.bookings}</b>
                <span>{t('réservations')}</span>
              </div>
            </div>
            <Provenances bySource={ps.bySource} />
          </Link>
        </>
      )}

      {planInfo?.plan && (
        <Link to="/pro/abonnement" className="a7-card a7-ab">
          <span className="a7-ri">
            <I icon={Crown} size={19} strokeWidth={2} />
          </span>
          <span className="min-w-0 flex-1">
            <b>{planInfo.trial && planInfo.plan !== 'free' ? t('{offre} · essai', { offre: t(planById(planInfo.plan).name) }) : t(planById(planInfo.plan).name)}</b>
            {planInfo.until && planInfo.plan !== 'free' && (
              <small>
                {t("Jusqu'au {date}", {
                  date: new Intl.DateTimeFormat(formatLocale(), { day: 'numeric', month: 'long', timeZone: 'Africa/Algiers' }).format(new Date(planInfo.until)),
                })}
              </small>
            )}
          </span>
          <I icon={ChevronRight} size={18} strokeWidth={2} />
        </Link>
      )}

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

/* ================================================================== prochain rendez-vous */

/** « Dans 25 min », « Dans 1 h 05 », ou pendant la prestation « Encore 10 min ». */
function until(b: BookingWithStaff, now: number): { text: string; live: boolean } {
  const start = new Date(b.startsAt).getTime();
  const end = new Date(b.endsAt).getTime();
  if (start <= now) return { text: t('Encore {n} min', { n: Math.max(1, Math.round((end - now) / 60_000)) }), live: true };
  const min = Math.max(1, Math.round((start - now) / 60_000));
  if (min < 60) return { text: t('Dans {n} min', { n: min }), live: false };
  const h = Math.floor(min / 60);
  const m = min % 60;
  return { text: m ? t('Dans {h} h {m}', { h, m: String(m).padStart(2, '0') }) : t('Dans {h} h', { h }), live: false };
}

/**
 * LE prochain rendez-vous : étiquette et temps restant, heure de début et de fin, cliente, prestation, prix ;
 * en pied « Envoyer le rappel » (WhatsApp, message de rappel du salon), SMS et appel — plus besoin de la
 * page Rappels. Une demande à valider garde Refuser / Accepter. Le rappel se confirme sur la carte.
 */
function Prochain({
  b,
  now,
  salon,
  setStatus,
  onPeek,
}: {
  b: BookingWithStaff;
  now: number;
  salon: SalonOwnerView | null;
  setStatus: ReturnType<typeof useProBookingMutations>['setStatus'];
  onPeek: (id: string) => void;
}) {
  const when = until(b, now);
  const pending = b.status === 'pending';
  const ask = usePendingReminder();
  const asking = ask?.id === b.id ? ask : null;
  const done = useReminded()[b.id];
  useAskInline(asking ? b.id : null);
  const remind = b.status === 'confirmed' && !when.live && !done;
  const text = remind && salon ? encodeURIComponent(fillReminder(readReminderMessage(salon.id), b, salon)) : '';
  const phone = b.clientPhone?.replace(/\D/g, '') ?? '';
  const tried = (via: 'whatsapp' | 'sms' | 'call') => remind && salon && startReminder(b, via);
  return (
    <article className="a7-card a7-rdv">
      <button type="button" className="a7-rdv-b" onClick={() => onPeek(b.id)}>
        <span className="a7-t">
          <span className={`a7-lbl${pending ? ' wait' : when.live ? ' live' : ''}`}>
            {pending ? t('À valider') : when.live ? t('En ce moment') : t('Prochain rendez-vous')}
          </span>
          <span className="a7-when">{when.text}</span>
        </span>
        <span className="a7-m">
          <span className="a7-tbx">
            <b dir="ltr">{formatTimeDZ(b.startsAt)}</b>
            <small dir="ltr">{formatTimeDZ(b.endsAt)}</small>
          </span>
          <span className="min-w-0 flex-1">
            <span className="a7-nm" dir="auto">
              {b.clientName}
            </span>
            <span className="a7-ps" dir="auto">
              {b.serviceName} · {formatDuration(b.durationMinutes)}
            </span>
          </span>
          <span className="a7-pr" dir="ltr">
            {formatPrix(b.priceDa, b.priceFrom)}
          </span>
        </span>
      </button>
      {pending && !when.live ? (
        <div className="a7-f">
          <Button icon={ICONE.refuser} sm className="ag9-n r" onClick={() => onPeek(b.id)}>
            {t('Refuser')}
          </Button>
          <Button
            icon={ICONE.accepter}
            sm
            className="ag9-b"
            loading={setStatus.isPending && setStatus.variables?.id === b.id}
            onClick={() => setStatus.mutate({ id: b.id, status: 'confirmed' })}
          >
            {t('Accepter')}
          </Button>
        </div>
      ) : asking ? (
        <div className="a7-f">
          <span className="a7-q" dir="auto">
            {asking.via === 'call' ? t('Avez-vous joint {name} ?', { name: asking.name }) : t('Message envoyé à {name} ?', { name: asking.name })}
          </span>
          <button type="button" className="a7-ci" aria-label={t('Non')} onClick={() => answerReminder(false)}>
            <I icon={X} size={17} />
          </button>
          <button type="button" className="a7-ci ok" aria-label={t('Oui')} onClick={() => answerReminder(true)}>
            <I icon={Check} size={17} />
          </button>
        </div>
      ) : phone ? (
        <div className="a7-f">
          {done ? (
            <span className="a7-ok">
              <I icon={Check} size={16} strokeWidth={2.4} />
              {remindedLabel(done)}
            </span>
          ) : (
            <button
              type="button"
              className="a7-rap"
              onClick={() => {
                // Pas `wa.me` : sa redirection casse les émojis du message.
                window.open(`https://api.whatsapp.com/send?phone=${phone}${text ? `&text=${text}` : ''}`, '_blank', 'noopener');
                tried('whatsapp');
              }}
            >
              <WhatsAppGlyph size={17} />
              {remind ? t('Envoyer le rappel') : t('WhatsApp')}
            </button>
          )}
          {/* `?&body=` : la seule écriture comprise à la fois par Android et l'iPhone. */}
          <a href={`sms:${b.clientPhone}${text ? `?&body=${text}` : ''}`} className="a7-ci sms" aria-label={t('SMS')} onClick={() => tried('sms')}>
            <I icon={Send} size={15} />
            <small>SMS</small>
          </a>
          <a href={`tel:${b.clientPhone}`} className="a7-ci" aria-label={t('Appeler')} onClick={() => tried('call')}>
            <I icon={Phone} size={17} />
          </a>
        </div>
      ) : null}
    </article>
  );
}

/* ================================================================== lien de réservation */

function LienCarte({
  salon,
  url,
  short,
  onCopy,
  onQr,
  onDispo,
}: {
  salon: SalonOwnerView;
  url: string;
  short: string;
  onCopy: (text: string, msg: string) => void;
  onQr: () => void;
  onDispo: () => void;
}) {
  const today = toLocalDateKey();
  const { date, hours } = useStoryDefaultDay(salon);
  const libres = date === today ? hours.length : 0;
  const message = t('Réservez votre rendez-vous chez {name} : {url}', { name: salon.name, url });
  return (
    <div className="a7-card a7-lien">
      <div className="a7-lk">
        <b dir="ltr">{short}</b>
        <button type="button" className="a7-ci" aria-label={t('Copier')} onClick={() => onCopy(url, t('Lien copié'))}>
          <I icon={Copy} size={17} />
        </button>
      </div>
      <div className="a7-dest">
        <button type="button" onClick={() => window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`, '_blank', 'noopener')}>
          <span className="lg">
            <WhatsAppLogo size={22} />
          </span>
          <b>{t('WhatsApp')}</b>
          <small>{t('Envoyer le lien')}</small>
        </button>
        <button type="button" onClick={() => onCopy(url, t('Lien copié pour votre bio Instagram'))}>
          <span className="lg">
            <InstagramLogo size={21} />
          </span>
          <b>{t('Instagram')}</b>
          <small>{t('Mettre en bio')}</small>
        </button>
        <button type="button" onClick={onQr}>
          <span className="lg">
            <I icon={QrCode} size={20} />
          </span>
          <b>{t('Affiche QR')}</b>
          <small>{t('À imprimer')}</small>
        </button>
      </div>
      <button type="button" className="a7-bt" onClick={onDispo}>
        <I icon={CalendarClock} size={18} />
        {libres === 0
          ? t('Partager mes disponibilités')
          : libres === 1
            ? t('Remplir mon créneau libre')
            : t('Remplir mes {n} créneaux libres', { n: libres })}
      </button>
    </div>
  );
}

/* ================================================================== provenances */

const SOURCES: { key: PageViewSource; nom: string; logo: ReactNode }[] = [
  { key: 'marketplace', nom: 'Salon DZ', logo: <Wordmark forme="symbole" size={0.3} /> },
  { key: 'instagram', nom: 'Instagram', logo: <InstagramLogo size={16} /> },
  { key: 'link', nom: 'Lien', logo: <I icon={Link2} size={15} /> },
  { key: 'qr', nom: 'Code QR', logo: <I icon={QrCode} size={15} /> },
  { key: 'snapchat', nom: 'Snapchat', logo: <SnapchatLogo size={16} /> },
];

/** « D'où viennent vos clientes » : petites barres côte à côte, le chiffre au-dessus, le logo dessous. */
function Provenances({ bySource }: { bySource: Record<PageViewSource, number> }) {
  const max = Math.max(1, ...SOURCES.map((s) => bySource[s.key] ?? 0));
  return (
    <div className="a7-src">
      <b>{t('D’où viennent vos clientes')}</b>
      <div className="a7-cols">
        {SOURCES.map((s, i) => {
          const v = bySource[s.key] ?? 0;
          return (
            <div key={s.key} className="a7-col" style={{ ['--i' as string]: i } as CSSProperties}>
              <em>{v}</em>
              <span className="bar" style={{ height: `${Math.round(18 + (v / max) * 64)}px` }}>
                <i style={v ? undefined : { opacity: 0 }} />
              </span>
              <span className="lg">{s.logo}</span>
              <small>{t(s.nom)}</small>
            </div>
          );
        })}
      </div>
    </div>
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
