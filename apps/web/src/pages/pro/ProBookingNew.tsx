/**
 * Espace pro — Nouveau rendez-vous. Refonte du 28 oct. 2026 : TROIS étapes numérotées, sur une
 * seule page, dans l'ordre d'un appel téléphonique — QUI (le client), QUOI (les prestations,
 * en tuiles touchées directement sur la page, sans feuille à ouvrir), QUAND (membre, jour, puis
 * créneaux en GRILLE par période : matin, après-midi, soir — tout est visible, rien ne défile
 * de côté). Chaque étape faite prend une coche. La barre du bas récapitule (total, jour, plage
 * horaire) : l'heure n'est écrite qu'à cet endroit, jamais répétée dans la page.
 *
 * Les prestations précèdent l'heure parce que la durée décide des créneaux possibles.
 *
 * Le client se cherche AVANT de se saisir : la moitié des rendez-vous pris au téléphone
 * sont ceux d'habitués, et retaper leur nom crée des doublons dans la clientèle.
 */
import { WhatsAppLogo } from '@/components/BrandIcons';
import { ICONE } from '@/lib/actionIcons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Check, Search, StickyNote, UserPlus, MessageCircle } from 'lucide-react';
import {
  ApiError,
  pagesItems,
  useProBookingMutations,
  useProBookings,
  useProClientsInfinite,
  useProSalon,
} from '@salondz/api-client';
import {
  addDaysToKey,
  dayOfWeekFromKey,
  formatDA,
  formatDZPhone,
  localDateTimeToISO,
  minutesToTime,
  relativeDayLabelDZ,
  timeToMinutes,
  toLocalDateKey,
  isPastSlot,
  ceilToStep,
  nowTimeDZ,
  isDeviceOnDZTime,
} from '@salondz/constants';
import { phoneDZ } from '@salondz/validation';
import { errorText } from '@/components/ErrorMessage';
import {
  Avatar,
  BottomSheet,
  Button,
  Field,
  I,
  Input,
  SearchBox,
  Segmented,
  Skeleton,
  TopBar, Dim, Textarea } from '@/components/ui';
import { DayScroller } from '@/components/DayCarousel';
import { Screen, SHEET_PAD } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { SuccessSplash } from '@/components/SuccessSplash';
import { formatDuration } from '@/lib/format';
import { LoadMore } from '@/components/LoadMore';
import { SlotSuggestions } from '@/components/SlotSuggestions';
import { flashInAgenda, saveAgendaMemory } from '@/lib/agendaMemory';
import { t } from '@/i18n';

/**
 * Feuille « Client », en deux parcours : retrouver un client (rien ne s'affiche avant d'avoir cherché)
 * ou en créer un. Une recherche sans résultat propose de créer ce qu'on vient de taper.
 */
function ClientSheet({
  mode: startMode,
  name,
  phone,
  onPick,
  onClose,
}: {
  mode: 'find' | 'new';
  name: string;
  phone: string;
  onPick: (name: string, phone: string) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState(startMode);
  const [q, setQ] = useState('');
  const [needle, setNeedle] = useState('');
  const [newName, setNewName] = useState(name);
  const [newPhone, setNewPhone] = useState(phone);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setNeedle(q.trim()), 250);
    return () => window.clearTimeout(t);
  }, [q]);
  // La clientèle s'affiche DÈS l'ouverture (les plus récents d'abord) et se filtre pendant la frappe :
  // on choisit souvent sans rien taper. Liste complète, qui défile et se charge au fil du défilement.
  const clients = useProClientsInfinite(needle, mode === 'find');
  const rows = pagesItems(clients.data);
  const searching = q.trim() !== needle || clients.isPending;
  const create = () => {
    const typed = q.trim();
    const isPhone = /^[\d\s+]+$/.test(typed);
    setNewName(isPhone ? '' : typed);
    setNewPhone(isPhone ? typed : '');
    setErr(null);
    setMode('new');
  };
  const validate = () => {
    if (newName.trim().length < 2) return setErr(t("Indiquez le nom du client."));
    let p: string | undefined;
    if (newPhone.trim()) {
      const parsed = phoneDZ.safeParse(newPhone);
      if (!parsed.success) return setErr(t("Numéro invalide (ex : 05 51 23 45 67)."));
      p = parsed.data;
    }
    onPick(newName.trim(), p ?? '');
  };
  return (
    <>
      <Dim onClose={onClose} className="!z-[45]" />
      {/* FENÊTRE DE RECHERCHE STABLE (13 nov. 2026) : toujours en HAUT de l'écran, à la hauteur de
          ce qui est visible (clavier ouvert ou non) ; le champ reste en tête, seule la liste défile. */}
      <BottomSheet modal className={`!z-50 ${mode === 'find' ? 'cherche' : 'max-h-[90vh] overflow-y-auto'}`}>
        <div className="h2 !text-[1.286rem]">{mode === 'find' ? t('Client existant') : t('Nouveau client')}</div>
        {mode === 'find' ? (
          <>
            <SearchBox value={q} onChange={setQ} placeholder={t('Nom ou téléphone')} />
            <div className="cherche-liste">
            {q.trim() && (
              <Button icon={ICONE.creerCompte} variant="soft" sm onClick={create}>
                {t('Nouveau client « {q} »', { q: q.trim() })}
              </Button>
            )}
            {searching && rows.length === 0 ? (
              <Skeleton className="h-[4rem] w-full !rounded-[var(--radius-card-sm)]" />
            ) : rows.length > 0 ? (
              <div className="crd !gap-0 !py-1">
                {rows.map((c) => (
                  <button
                    key={c.clientKey}
                    type="button"
                    className="li w-full text-start"
                    onClick={() => onPick(c.name, c.phone ?? '')}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Avatar name={c.name} size={36} />
                      <span className="min-w-0">
                        <span className="block truncate text-[1rem] font-semibold">{c.name}</span>
                        <span className="block text-[0.857rem] text-muted" dir="ltr">
                          {c.phone ? formatDZPhone(c.phone) : t('Sans numéro')}
                        </span>
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="p py-3 text-center">
                {needle ? t('Aucun client ne correspond.') : t('Aucun client pour l’instant.')}
              </p>
            )}
            <LoadMore
              hasMore={clients.hasNextPage}
              loading={clients.isFetchingNextPage}
              onMore={() => void clients.fetchNextPage()}
              label={t('Voir plus de clients')}
            />
            </div>
          </>
        ) : (
          <>
            <Field label={t("Nom *")} htmlFor="nc-name">
              <Input
                id="nc-name"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setErr(null);
                }}
                placeholder={t("Mohamed B.")}
                aria-required
              />
            </Field>
            <Field label={t("Téléphone")} htmlFor="nc-phone">
              <Input
                id="nc-phone"
                type="tel"
                inputMode="tel"
                value={newPhone}
                onChange={(e) => {
                  setNewPhone(e.target.value);
                  setErr(null);
                }}
                placeholder="05 51 23 45 67"
              />
            </Field>
            {err && (
              <p className="text-[1rem] text-danger" role="alert">
                {err}
              </p>
            )}
            <Button icon={ICONE.valider} onClick={validate}>{t("Valider")}</Button>
          </>
        )}
      </BottomSheet>
    </>
  );
}

export function ProBookingNew() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const salon = useProSalon().data?.salon ?? null;
  const { createWalkIn } = useProBookingMutations();
  const [name, setName] = useState(params.get('name') ?? '');
  const [phone, setPhone] = useState(params.get('phone') ?? '');
  const [services, setServices] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(params.get('date') ?? toLocalDateKey());
  const [time, setTime] = useState(
    /^\d{2}:\d{2}$/.test(params.get('time') ?? '') ? params.get('time')! : '10:00',
  );
  const [staffId, setStaffId] = useState<string>(params.get('staff') ?? '');
  const [error, setError] = useState<string | null>(null);
  // Erreurs affichées sur la ligne concernée (client obligatoire, prestation).
  const [fieldErr, setFieldErr] = useState<{ name?: string; services?: string }>({});
  const [sheet, setSheet] = useState<'find' | 'new' | null>(null);
  // Rendez-vous créé : validation animée, puis fiche du rendez-vous.
  const [done, setDone] = useState<{ id: string } | null | false>(false);
  // Rendez-vous déjà pris ce jour-là (pour griser les créneaux du membre choisi).
  const dayBookings = useProBookings({ from: date, to: date, limit: 200 }, !!salon);
  const active = useMemo(() => salon?.services.filter((s) => s.isActive) ?? [], [salon]);
  const staff = useMemo(() => salon?.staff.filter((s) => s.isActive) ?? [], [salon]);
  const chosen = services.map((id) => active.find((s) => s.id === id)).filter(Boolean);
  const total = chosen.reduce((a, s) => a + (s?.priceDa ?? 0), 0);
  const minutes = chosen.reduce((a, s) => a + (s?.durationMinutes ?? 0), 0);
  const sid = staffId || staff[0]?.id || '';
  const dow = dayOfWeekFromKey(date);
  const hours = salon?.openingHours.filter((h) => h.dayOfWeek === dow && !h.isClosed) ?? [];
  const step = salon?.slotIntervalMinutes || 15;
  const need = Math.max(minutes, step);
  // Créneaux du jour : toutes les heures d'ouverture au pas du salon ; pris = chevauche un rendez-vous du membre.
  const slots = hours.flatMap((h) => {
    const out: { t: string; taken: boolean }[] = [];
    for (let m = timeToMinutes(h.opensAt); m + need <= timeToMinutes(h.closesAt); m += step) {
      const t = minutesToTime(m);
      const startIso = localDateTimeToISO(date, t);
      const endMs = new Date(startIso).getTime() + need * 60_000;
      const taken = (dayBookings.data?.items ?? []).some(
        (b) =>
          (b.status === 'pending' || b.status === 'confirmed') &&
          b.staffId === sid &&
          new Date(b.startsAt).getTime() < endMs &&
          new Date(b.endsAt).getTime() > new Date(startIso).getTime(),
      );
      // Jamais le passé : un créneau déjà commencé n'est pas proposé.
      if (!isPastSlot(date, t)) out.push({ t, taken });
    }
    return out;
  });
  const endTime = minutesToTime(timeToMinutes(time) + minutes);
  // Pris : par un rendez-vous affiché, ou refusé par le serveur (la vérité sur les chevauchements).
  const refused = createWalkIn.error instanceof ApiError && createWalkIn.error.code === 'SLOT_TAKEN';
  const busy = refused || !!slots.find((x) => x.t === time)?.taken;
  // Sans prestation choisie, on cherche pour la plus courte du catalogue.
  const shortest = [...active].sort((a, b) => a.durationMinutes - b.durationMinutes)[0];
  const searchIds = chosen.length ? chosen.map((s) => s!.id) : shortest ? [shortest.id] : [];
  const firstFree = slots.find((x) => !x.taken)?.t ?? slots[0]?.t;
  useEffect(() => {
    if (
      slots.length > 0 &&
      (isPastSlot(date, time) || !slots.some((x) => x.t === time)) &&
      firstFree
    ) {
      // L'heure visée n'est pas proposable : la plus proche, jamais le début de la journée.
      const pool = slots.filter((x) => !x.taken);
      const at = timeToMinutes(time);
      const gap = (x: { t: string }) => Math.abs(timeToMinutes(x.t) - at);
      setTime((pool.length ? pool : slots).reduce((a, b) => (gap(b) < gap(a) ? b : a)).t);
    }
    else if (slots.length === 0 && isPastSlot(date, time)) setTime(ceilToStep(nowTimeDZ(), 5));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, slots.length, firstFree]);

  /**
   * Ouvert sans date imposée (bouton « + »), un soir ou un jour de fermeture : on partait sur
   * « 23:00 · Salon fermé ce jour — heure libre ». On saute UNE fois au prochain jour d'ouverture,
   * où le premier créneau libre est pris par l'effet ci-dessus. Une date venue de l'agenda
   * (toucher un vide) est respectée telle quelle.
   */
  const sauteAuProchainJour = useRef(!params.get('date'));
  useEffect(() => {
    if (!salon || !sauteAuProchainJour.current || dayBookings.isPending) return;
    sauteAuProchainJour.current = false;
    if (date !== toLocalDateKey() || slots.length > 0) return;
    for (let i = 1; i <= 14; i++) {
      const d = addDaysToKey(date, i);
      if (salon.openingHours.some((h) => h.dayOfWeek === dayOfWeekFromKey(d) && !h.isClosed)) {
        setDate(d);
        return;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salon, dayBookings.isPending]);

  // Période affichée (matin, après-midi) : celle de l'heure choisie, sauf si l'on en touche une autre.
  const periods = PERIODS.filter((pd) => slots.some((x) => periodOf(x.t) === pd.value));
  const [period, setPeriod] = useState<Period>(periodOf(time));
  useEffect(() => setPeriod(periodOf(time)), [time, date]);
  const shownPeriod = periods.some((pd) => pd.value === period) ? period : periods[0]?.value;
  const [serviceQ, setServiceQ] = useState('');
  const [allServices, setAllServices] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);

  if (!salon) return <PageLoading />;

  const submit = async () => {
    const errs: typeof fieldErr = {};
    if (name.trim().length < 2) errs.name = 'Indiquez le client.';
    if (services.length === 0) errs.services = 'Choisissez au moins une prestation.';
    setFieldErr(errs);
    if (errs.name) return setSheet('find');
    if (errs.services)
      return document.getElementById('nb-services')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setError(null);
    try {
      // Plusieurs prestations = UN rendez-vous, comme côté client : un seul bloc dans l'agenda,
      // une seule ligne dans l'historique, une seule chose à annuler ou à déplacer.
      const b = await createWalkIn.mutateAsync({
        serviceIds: chosen.map((s) => s!.id),
        staffId: staffId || staff[0]!.id,
        startsAt: localDateTimeToISO(date, time),
        clientName: name.trim(),
        clientPhone: phone || undefined,
        notes: notes.trim() || undefined,
        source: 'walk_in',
      });
      flashInAgenda(b.id, date, b.staffId ?? null);
      setDone(b);
    } catch (err) {
      // Créneau pris : les propositions s'affichent à sa place, une erreur en plus ne dirait rien de neuf.
      if (err instanceof ApiError && err.code === 'SLOT_TAKEN') {
        document.getElementById('nb-when')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      setError(errorText(err));
    }
  };

  const q = serviceQ.trim().toLowerCase();
  const filtered = q ? active.filter((sv) => sv.name.toLowerCase().includes(q)) : active;
  // Au-delà de huit prestations, on montre les huit premières (et toutes celles déjà cochées).
  const visible =
    allServices || q || filtered.length <= SERVICES_PREVIEW
      ? filtered
      : filtered.filter((sv, i) => i < SERVICES_PREVIEW || services.includes(sv.id));
  const hidden = filtered.length - visible.length;
  const toggleService = (id: string) => {
    setServices((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setFieldErr((f) => ({ ...f, services: undefined }));
  };
  const clientDone = name.trim().length >= 2;
  /**
   * DEUX ÉTAPES (17 nov. 2026, demande du propriétaire) : 1. qui et quoi, 2. quand puis Enregistrer.
   * L'étape vit dans l'adresse (`?etape=2`) : le retour du téléphone ramène à l'étape 1 sans rien
   * perdre (le composant reste monté, seuls les paramètres changent). Sans client ni prestation —
   * page rechargée à l'étape 2 —, on reste à l'étape 1.
   */
  const etape: 1 | 2 = params.get('etape') === '2' && clientDone && chosen.length > 0 ? 2 : 1;
  const continuer = () => {
    const errs: typeof fieldErr = {};
    if (!clientDone) errs.name = 'Indiquez le client.';
    if (chosen.length === 0) errs.services = 'Choisissez au moins une prestation.';
    setFieldErr(errs);
    if (errs.name) return setSheet('find');
    if (errs.services) return document.getElementById('nb-services')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const next = new URLSearchParams(params);
    next.set('etape', '2');
    setParams(next);
    window.scrollTo({ top: 0 });
  };
  const retourEtape1 = (() => {
    const prev = new URLSearchParams(params);
    prev.delete('etape');
    const q = prev.toString();
    return `/pro/rendez-vous/nouveau${q ? `?${q}` : ''}`;
  })();
  const confirmation = `https://api.whatsapp.com/send?phone=${phone.replace(/\D/g, '')}&text=${encodeURIComponent(
    t('Salam {first}, votre rendez-vous chez {salon} est bien noté : {day} à {time}.', {
      first: name.trim().split(' ')[0] ?? name,
      salon: salon.name,
      day: relativeDayLabelDZ(date).toLowerCase(),
      time,
    }),
  )}`;

  return (
    <Screen bottom={SHEET_PAD} gap={12}>
      <TopBar
        backTo={etape === 2 ? retourEtape1 : '/pro/agenda'}
        close={etape === 1}
        title={t('Nouveau rendez-vous')}
        right={<span className="text-[0.857rem] font-semibold text-muted">{etape}/2</span>}
      />
      <div className="flex gap-1" role="progressbar" aria-valuemin={1} aria-valuemax={2} aria-valuenow={etape} aria-label={t('Étape')}>
        <span className="h-1 flex-1 rounded-full bg-ink" />
        <span className={`h-1 flex-1 rounded-full ${etape === 2 ? 'bg-ink' : 'bg-line'}`} />
      </div>

      {etape === 1 && (
      <>

      {/* 1. QUI */}
      <section className="crd !gap-2.5" aria-labelledby="nb-s1">
        <StepHead n={1} id="nb-s1" title={t('Client')} done={clientDone} />
        {clientDone ? (
          <button type="button" className="nb-pick" onClick={() => setSheet('find')}>
            <Avatar name={name} size={36} />
            <span className="min-w-0 flex-1 text-start">
              <span className="block truncate text-[1rem] font-semibold">{name}</span>
              <span className="block text-[0.857rem] text-muted" dir="ltr">
                {phone ? formatDZPhone(phone) : t('Sans numéro')}
              </span>
            </span>
            <span className="text-[0.857rem] font-semibold text-muted">{t('Changer')}</span>
          </button>
        ) : (
          <div className="g2">
            <button type="button" className={`nb-two ${fieldErr.name ? 'err' : ''}`} onClick={() => setSheet('find')}>
              <I icon={Search} size={20} />
              {t('Client existant')}
            </button>
            <button type="button" className={`nb-two ${fieldErr.name ? 'err' : ''}`} onClick={() => setSheet('new')}>
              <I icon={UserPlus} size={20} />
              {t('Nouveau client')}
            </button>
          </div>
        )}
        {fieldErr.name && (
          <p className="text-[0.857rem] text-danger" role="alert">
            {fieldErr.name}
          </p>
        )}
      </section>

      {/* 2. QUOI — tuiles touchées directement ; plusieurs = UN rendez-vous */}
      <section id="nb-services" className="crd !gap-2.5" aria-labelledby="nb-s2">
        <StepHead
          n={2}
          id="nb-s2"
          title={t('Prestations')}
          done={chosen.length > 0}
        />
        {active.length > SERVICES_PREVIEW && (
          <SearchBox value={serviceQ} onChange={setServiceQ} placeholder={t('Rechercher une prestation')} />
        )}
        <div className="grid grid-cols-2 gap-2" role="group" aria-label={t('Prestations')}>
          {visible.map((sv) => {
            const on = services.includes(sv.id);
            return (
              <button
                key={sv.id}
                type="button"
                aria-pressed={on}
                className={`nb-svc ${on ? 'on' : ''}`}
                onClick={() => toggleService(sv.id)}
              >
                <span className="nb-svc-n">{sv.name}</span>
                <span className="nb-svc-m">
                  <span dir="ltr">{formatDuration(sv.durationMinutes)}</span> ·{' '}
                  <span dir="ltr">{formatDA(sv.priceDa)}</span>
                </span>
                {on && (
                  <span className="nb-svc-c" aria-hidden>
                    <I icon={Check} size={13} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {q && filtered.length === 0 && (
          <p className="text-[0.857rem] text-muted">{t('Aucune prestation ne correspond.')}</p>
        )}
        {(hidden > 0 || (allServices && !q && active.length > SERVICES_PREVIEW)) && (
          <button
            type="button"
            className="self-start text-[0.857rem] font-semibold text-muted underline-offset-2 hover:underline"
            onClick={() => setAllServices((v) => !v)}
          >
            {hidden > 0 ? t('Voir les {n} autres', { n: hidden }) : t('Réduire')}
          </button>
        )}
        {fieldErr.services && (
          <p className="text-[0.857rem] text-danger" role="alert">
            {fieldErr.services}
          </p>
        )}
      </section>

      </>
      )}

      {etape === 2 && (
      <>
      {/* Rappel de l'étape 1 : touché, il y ramène. */}
      <button type="button" className="nb-pick crd !flex-row" onClick={() => navigate(retourEtape1)}>
        <Avatar name={name} size={36} />
        <span className="min-w-0 flex-1 text-start">
          <span className="block truncate text-[1rem] font-semibold">{name}</span>
          <span className="block truncate text-[0.857rem] text-muted">{chosen.map((x) => x!.name).join(' + ')}</span>
        </span>
        <span className="text-[0.857rem] font-semibold text-muted">{t('Changer')}</span>
      </button>
      {/* 3. QUAND — membre, jour, puis la grille des créneaux de la période */}
      <section id="nb-when" className="crd !gap-3" aria-labelledby="nb-s3">
        <StepHead n={3} id="nb-s3" title={t('Quand')} done={chosen.length > 0 && (slots.length === 0 || slots.some((x) => x.t === time && !x.taken))} />
        {staff.length > 1 && (
          <div className="pills bleed !gap-1.5" role="radiogroup" aria-label={t('Membre')}>
            {staff.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={m.id === sid}
                className={`pill flex-none !gap-2 !py-1 !ps-1 !pe-3 !text-[1rem] font-semibold ${m.id === sid ? 'on' : 'soft'}`}
                onClick={() => setStaffId(m.id)}
              >
                <Avatar src={m.avatarUrl} name={m.displayName} size={24} /> {m.displayName}
              </button>
            ))}
          </div>
        )}
        <DayScroller selected={date} onSelect={setDate} minDate={toLocalDateKey()} />
        {/* Appareil sur un autre fuseau : les créneaux restent en heure d'Alger, on le dit. */}
        {!isDeviceOnDZTime() && (
          <p className="text-[0.857rem] text-muted">
            {t("Heures en heure d'Alger · il est")} {nowTimeDZ()} {t('à Alger.')}
          </p>
        )}
        {slots.length === 0 ? (
          <label className="nb-free">
            <span className="min-w-0 text-[1rem] text-muted">{t('Salon fermé ce jour — heure libre')}</span>
            <input
              type="time"
              step={300}
              min={date === toLocalDateKey() ? ceilToStep(nowTimeDZ(), 5) : undefined}
              className="inp mono !w-auto !py-2 text-center"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              aria-label={t('Heure')}
            />
          </label>
        ) : (
          <>
            {periods.length > 1 && shownPeriod && (
              <Segmented
                sm
                label={t('Moment de la journée')}
                value={shownPeriod}
                onChange={setPeriod}
                options={periods.map((pd) => ({ value: pd.value, label: t(pd.label) }))}
              />
            )}
            <div className="grid grid-cols-4 gap-1.5" role="listbox" aria-label={t('Heure')}>
              {slots
                .filter((sl) => periodOf(sl.t) === shownPeriod)
                .map((sl) => (
                  <button
                    key={sl.t}
                    type="button"
                    role="option"
                    aria-selected={sl.t === time}
                    className={`slot mono !py-2.5 !text-[1rem] font-semibold ${sl.taken ? (sl.t === time ? 'bz line-through' : 'off line-through') : sl.t === time ? 'on' : ''}`}
                    onClick={() => {
                      createWalkIn.reset();
                      setTime(sl.t);
                    }}
                  >
                    {sl.t}
                  </button>
                ))}
            </div>
          </>
        )}
        {busy && searchIds.length > 0 && (
          <SlotSuggestions
            salonId={salon.id}
            serviceIds={searchIds}
            date={date}
            time={time}
            staffId={sid}
            team={staff.map((m) => ({ id: m.id, name: m.displayName }))}
            onPick={(c) => {
              createWalkIn.reset();
              setDate(c.date);
              setTime(c.time);
              setStaffId(c.staffId);
            }}
          />
        )}
      </section>

      {/* Note : repliée tant qu'on n'en a pas besoin — la plupart des rendez-vous n'en ont pas. */}
      {noteOpen ? (
        <div className="crd !gap-1.5">
          <label htmlFor="nb-note" className="text-[0.857rem] font-semibold text-muted">
            {t('Note (facultatif)')}
          </label>
          <Textarea
            id="nb-note"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={300}
            rows={2}
            placeholder={t('Coloration à préparer, cliente pressée…')}
            className="!p-2.5 !text-[1rem]"
            style={{ minHeight: 0 }}
          />
        </div>
      ) : (
        <button type="button" className="nb-add" onClick={() => setNoteOpen(true)}>
          <I icon={StickyNote} size={16} /> {t('Ajouter une note')}
        </button>
      )}

      </>
      )}

      {sheet && (
        <ClientSheet
          mode={sheet}
          name={name}
          phone={phone}
          onPick={(n, p) => {
            setName(n);
            setPhone(p);
            setFieldErr((f) => ({ ...f, name: undefined }));
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {done !== false && (
        <SuccessSplash
          title={t('Rendez-vous ajouté')}
          subtitle={`${name.trim()} · ${relativeDayLabelDZ(date)} · ${time}`}
          actions={
            <>
              <Button icon={ICONE.agenda}
                sm
                auto
                className="ag9-b"
                onClick={() => {
                  saveAgendaMemory({ date, view: 'day', scrollY: 0 });
                  navigate('/pro/agenda', { replace: true });
                }}
              >
                {t('Voir dans l’agenda')}
              </Button>
              {phone && (
                <a href={confirmation} target="_blank" rel="noreferrer" className="btn soft sm auto">
                  <WhatsAppLogo size={16} /> {t('Prévenir sur WhatsApp')}
                </a>
              )}
            </>
          }
        />
      )}
      {/* Récapitulatif : le seul endroit où l'heure est écrite. */}
      <BottomSheet>
        {error && (
          <p className="mb-2 text-[0.857rem] text-danger" role="alert">
            {error}
          </p>
        )}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[1.429rem] font-semibold leading-tight tracking-[-0.4px]" dir="ltr">
              {formatDA(total)}
            </div>
            {etape === 2 && (
            <div className="truncate text-[0.857rem] text-muted">
              {relativeDayLabelDZ(date)} ·{' '}
              <span className="mono" dir="ltr">
                {time}
                {minutes ? `–${endTime}` : ''}
              </span>
              {minutes ? (
                <>
                  {' · '}
                  <span dir="ltr">{formatDuration(minutes)}</span>
                </>
              ) : null}
            </div>
            )}
          </div>
          {etape === 1 ? (
            <Button icon={ICONE.continuer} auto className="!px-6" onClick={continuer}>
              {t('Continuer')}
            </Button>
          ) : (
            <Button icon={ICONE.confirmerRdv} auto className="!px-6" onClick={() => void submit()} loading={createWalkIn.isPending}>
              {t('Enregistrer')}
            </Button>
          )}
        </div>
      </BottomSheet>
    </Screen>
  );
}

const SERVICES_PREVIEW = 8;

/** MATIN avant 13 h, APRÈS-MIDI à partir de 13 h, pas de « Soir » (4 déc. 2026, demande du propriétaire). */
type Period = 'morning' | 'afternoon';
const PERIODS: { value: Period; label: string }[] = [
  { value: 'morning', label: 'Matin' },
  { value: 'afternoon', label: 'Après-midi' },
];
const periodOf = (hhmm: string): Period => (timeToMinutes(hhmm) < 13 * 60 ? 'morning' : 'afternoon');


/** En-tête d'étape : numéro (coche une fois faite), titre, et une précision à droite. */
function StepHead({
  n,
  id,
  title,
  done,
  right,
}: {
  n: number;
  id: string;
  title: string;
  done: boolean;
  right?: string;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span className={`nb-n ${done ? 'on' : ''}`} aria-hidden>
        {done ? <I icon={Check} size={14} /> : n}
      </span>
      <h2 id={id} className="min-w-0 flex-1 text-[1.143rem] font-semibold">
        {title}
      </h2>
      {right && <span className="text-[0.857rem] font-medium text-muted">{right}</span>}
    </div>
  );
}
