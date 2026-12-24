/**
 * C-F 15 — Détail du rendez-vous côté pro : client (appeler, WhatsApp), lignes, note, historique,
 * Confirmer / Reporter / Annuler ; Terminé / Absent après l'heure. Report : nouvelle date, heure, membre.
 */
import { ICONE } from '@/lib/actionIcons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  useMarkBookingSeen,
  useProBooking,
  useProBookingMutations,
  useProBookings,
  useProSalon,
  ApiError,
} from '@salondz/api-client';
import { Pencil } from 'lucide-react';
import {
  addDaysToKey,
  formatDA,
  formatDateShortDZ,
  formatTimeDZ,
  isLate,
  localDateTimeToISO,
  toLocalDateKey,
  ceilToStep,
  nowTimeDZ,
  SALON_CANCEL_REASONS_FR,
  reasonOptions, formatPrix } from '@salondz/constants';
import {
  XCircle,
} from 'lucide-react';
import { BottomSheet, Button, I, StatusBadge, Dim } from '@/components/ui';
import { Carte, Ligne, Tete, TitreSection } from '@/components/SousPage';
import { CalendarClock, CalendarX, Check, Clock, FileText, Globe, Landmark, UserX, X } from 'lucide-react';
import { jourCourt } from '@/lib/jourCourt';
import { PickerField } from '@/components/Picker';
import { Screen, SHEET_PAD } from '@/components/AppFrame';
import { ErrorMessage } from '@/components/ErrorMessage';
import { DepositDecision, DepositReview } from '@/components/DepositReview';
import { PhotoExemplePro } from '@/components/PhotoExemple';
import { BookingLoyaltyNote } from '@/components/Loyalty';
import { depositPayNote } from '@/lib/deposit';
import { ClientContact } from '@/components/ClientContact';
import { formatDuration } from '@/lib/format';
import { originLabel } from '@/lib/pageView';
import { PageLoading } from '@/components/PageLoading';
import { SlotSuggestions } from '@/components/SlotSuggestions';
import { t } from '@/i18n';
import { bookingLines } from '@/lib/bookingLines';
import { EncaisserSheet } from '@/components/EncaisserSheet';

export function ProBookingDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const booking = useProBooking(id);
  /**
   * OUVRIR une fiche, c'est l'avoir vue : le compteur de l'agenda baisse d'autant. Une seule fois
   * par rendez-vous — la référence empêche de relancer l'appel à chaque rendu.
   */
  const marquerVu = useMarkBookingSeen();
  const dejaMarque = useRef<string | null>(null);
  useEffect(() => {
    if (!id || dejaMarque.current === id) return;
    dejaMarque.current = id;
    marquerVu.mutate(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const salon = useProSalon().data?.salon ?? null;
  const { setStatus, cancel } = useProBookingMutations();
  // « Terminé » d'un prix « à partir de » : la pro confirme le montant encaissé (maquette, écran 5).
  const [encaisser, setEncaisser] = useState(false);
  const b = booking.data;
  const today = toLocalDateKey();
  const history = useProBookings(
    // Cette personne seulement : toute l'année du salon était téléchargée à chaque fiche ouverte.
    { from: addDaysToKey(today, -365), to: addDaysToKey(today, 90), sameClientAs: b?.id, limit: 200 },
    !!b,
  );
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const visits = useMemo(
    () =>
      (history.data?.items ?? []).filter(
        (x) =>
          b &&
          x.status !== 'cancelled' &&
          (x.clientPhone && b.clientPhone
            ? x.clientPhone === b.clientPhone
            : x.clientName === b.clientName),
      ),
    [history.data, b],
  );

  if (booking.isPending || !salon) return <PageLoading />;
  if (booking.isError)
    return <ErrorMessage error={booking.error} retry={() => booking.refetch()} />;
  if (!b) return null;
  const active = b.status === 'pending' || b.status === 'confirmed';
  const past = new Date(b.startsAt).getTime() < Date.now();
  const late = active && isLate(b.startsAt);
  const lines = bookingLines(b);
  const initials = b.clientName
    .split(' ')
    .map((p, i) => (i === 0 ? p : `${p.charAt(0)}.`))
    .join(' ');

  const team = (salon.staff ?? []).filter((m) => m.isActive).length > 1;
  const confirmable = b.status === 'pending' && !past;
  const closable = b.status === 'confirmed' && past;

  // Les deux gestes de l'état, en bas de la carte (maquette `autres-pages`, 18 déc. 2026).
  const duo =
    confirmable && b.depositStatus === 'submitted' ? (
      <DepositDecision id={b.id} />
    ) : confirmable ? (
      <div className="bdx-duo">
        <button type="button" onClick={() => setCancelling(true)}>
          <I icon={X} size={17} /> {t('Refuser')}
        </button>
        <button type="button" className="k" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: b.id, status: 'confirmed' })}>
          <I icon={Check} size={17} /> {b.depositStatus ? t('Sans versement') : t('Confirmer')}
        </button>
      </div>
    ) : closable ? (
      <div className="bdx-duo">
        <button type="button" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: b.id, status: 'no_show' })}>
          <I icon={UserX} size={17} /> {t('Absente')}
        </button>
        <button type="button" className="k" disabled={setStatus.isPending} onClick={() => (b.priceFrom ? setEncaisser(true) : setStatus.mutate({ id: b.id, status: 'completed' }))}>
          <I icon={Check} size={17} /> {t('Terminé')}
        </button>
      </div>
    ) : null;

  return (
    <Screen gap={0} className="spx rfx">
      <Tete titre={t('Rendez-vous')} retour="/pro/agenda" />
      <section className="spx-c bdx">
        <div className="bdx-r">
          <span className="bdx-tb">
            <b dir="ltr">{formatTimeDZ(b.startsAt)}</b>
            <small>{jourCourt(b.startsAt)}</small>
          </span>
          <span className="min-w-0 flex-1">
            <span className="bdx-nm">{lines.length > 1 ? t('{n} prestations', { n: lines.length }) : b.serviceName}</span>
            <span className="bdx-ps">
              {formatDuration(b.durationMinutes)}
              {b.staff && team ? ` · ${b.staff.displayName}` : ''}
            </span>
          </span>
          <b className="bdx-pr" dir="ltr">{formatPrix(b.priceDa, b.priceFrom)}</b>
        </div>
        <div className="mt-2.5">
          <StatusBadge status={b.status} md cancelledBy={b.cancelledBy} kind={b.cancellationKind} viewer="pro" />
        </div>
        {duo}
        {encaisser && <EncaisserSheet booking={b} onClose={() => setEncaisser(false)} />}
      </section>

      {lines.length > 1 && (
        <Carte className="mt-3">
          {lines.map((it) => (
            <Ligne
              key={it.id}
              titre={it.serviceName}
              sous={'durationMinutes' in it && it.durationMinutes ? formatDuration(it.durationMinutes) : undefined}
              valeur={'priceDa' in it && it.priceDa != null ? <span dir="ltr">{formatDA(it.priceDa)}</span> : undefined}
            />
          ))}
        </Carte>
      )}

      <TitreSection>{t('Cliente')}</TitreSection>
      <Carte>
        <Ligne
          media={<span className="clx-av">{b.clientName.charAt(0).toUpperCase()}</span>}
          titre={<span className="bdx-cl">{initials}</span>}
          sous={!history.data ? undefined : visits.length > 1 ? t('{n} rendez-vous chez vous', { n: visits.length }) : t('Première visite')}
          droite={<ClientContact booking={b} salon={salon} remind={b.status === 'confirmed' && !past} sansSms />}
        />
      </Carte>

      {b.referencePhotoPath && (
        <Carte className="mt-3">
          <PhotoExemplePro booking={b} />
        </Carte>
      )}
      <DepositReview booking={b} />
      <BookingLoyaltyNote bookingId={b.id} priceDa={b.priceDa} active={active} />

      {(active && !past) || b.notes || depositPayNote(b) || originLabel(b.origin) || b.bookedByName || b.cancellationReason ? (
        <Carte className="mt-3">
          {active && !past && <Ligne icone={CalendarClock} titre={t('Reporter')} to={`/pro/rendez-vous/${b.id}/reporter`} />}
          {b.notes && <Ligne icone={FileText} titre={t('Note')} sous={b.notes} />}
          {depositPayNote(b) && <Ligne icone={Landmark} titre={t('Versement')} sous={depositPayNote(b)} />}
          {(b.bookedByName || originLabel(b.origin)) && <Ligne icone={Globe} titre={b.bookedByName ? `${t('Réservé par')} ${b.bookedByName}` : originLabel(b.origin)} />}
          {b.cancellationReason && <Ligne icone={CalendarX} titre={t('Motif')} sous={b.cancellationReason} ton="fid-r" />}
        </Carte>
      ) : null}
      <div className="mt-3">
        <ErrorMessage error={setStatus.error ?? cancel.error} />
      </div>

      {(late || (b.status === 'confirmed' && !past)) && (
        <Carte className="mt-5">
          {late && (
            <Ligne icone={Clock} titre={t('Annuler pour retard')} ton="fid-r" onClick={() => cancel.mutate({ id: b.id, late: true })} droite={null} />
          )}
          {b.status === 'confirmed' && !past && (
            <div className="bdx-del">
              <Ligne icone={CalendarX} titre={t('Annuler le rendez-vous')} onClick={() => setCancelling(true)} droite={null} />
            </div>
          )}
        </Carte>
      )}

      {cancelling && (
        <>
          <Dim onClose={() => setCancelling(false)} />
          <BottomSheet modal className="!z-50">
            <div className="text-center">
              <div className="text-[1.429rem] font-semibold tracking-[-0.4px]">
                {b.status === 'pending' ? t('Refuser cette demande ?') : t('Annuler ce rendez-vous ?')}
              </div>
            </div>
            <div className="crd !flex-row items-center justify-between !py-3">
              <span className="text-[1rem]">{t("Motif (optionnel)")}</span>
              <PickerField
                label={t("Motif")}
                title={t("Pourquoi annuler ?")}
                options={reasonOptions(SALON_CANCEL_REASONS_FR)}
                value={reason || null}
                onChange={setReason}
                placeholder={t("Choisir")}
                inline
              />
            </div>
            <Button icon={ICONE.annulerRdv}
              className="!bg-danger !text-white"
              disabled={cancel.isPending}
              onClick={async () => {
                try {
                  await cancel.mutateAsync({ id: b.id, reason: reason || undefined });
                  setCancelling(false);
                } catch {
                  /* affichée ci-dessous, DANS la feuille (celle de la page est sous le voile) */
                }
              }}
            >
              {t("Annuler le rendez-vous")}
            </Button>
            <ErrorMessage error={cancel.error} />
            <Button icon={ICONE.garder} variant="g" onClick={() => setCancelling(false)}>
              {t("Garder le rendez-vous")}
            </Button>
          </BottomSheet>
        </>
      )}
    </Screen>
  );
}

/** Report par le pro : date, heure, membre (pas de délai minimum). */
export function ProBookingReschedule() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const booking = useProBooking(id);
  const salon = useProSalon().data?.salon ?? null;
  const { reschedule } = useProBookingMutations();
  const b = booking.data;
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [staffId, setStaffId] = useState<string | null>(null);
  const d = date ?? (b ? toLocalDateKey(new Date(b.startsAt)) : toLocalDateKey());
  const dayBookings = useProBookings({ from: d, to: d, limit: 200 }, !!b);
  if (booking.isError) return <ErrorMessage error={booking.error} retry={() => booking.refetch()} />;
  if (!b || !salon) return <PageLoading />;
  const tm = time ?? formatTimeDZ(b.startsAt);
  const staff = salon.staff.filter((s) => s.isActive);
  const sid = staffId ?? b.staffId;
  // Le nouveau créneau recouvre-t-il un autre rendez-vous de ce membre ? Affichage seulement : le
  // serveur reste seul juge, et son refus déclenche les mêmes propositions.
  const startMs = new Date(localDateTimeToISO(d, tm)).getTime();
  const endMs = startMs + b.durationMinutes * 60_000;
  const overlaps = (dayBookings.data?.items ?? []).some(
    (x) =>
      x.id !== b.id &&
      (x.status === 'pending' || x.status === 'confirmed') &&
      x.staffId === sid &&
      new Date(x.startsAt).getTime() < endMs &&
      new Date(x.endsAt).getTime() > startMs,
  );
  const refused = reschedule.error instanceof ApiError && reschedule.error.code === 'SLOT_TAKEN';
  const busy = overlaps || refused;
  const serviceIds = (b.items?.length ? b.items.map((x) => x.serviceId) : [b.serviceId]).filter((x): x is string => !!x);

  return (
    <Screen bottom={SHEET_PAD} gap={16} className="spx rfx">
      <Tete titre={t('Nouveau créneau')} retour={`/pro/rendez-vous/${b.id}`} />
      <div className="sf text-[0.857rem] text-muted">
        {t("Actuel ·")}{' '}{formatDateShortDZ(b.startsAt)}, {formatTimeDZ(b.startsAt)} · {b.clientName} ·{' '}
        {b.serviceName}
      </div>
      {/* Chaque ligne se modifie d'un toucher (crayon), et les choix rapides sont dessous :
          jours proches, heures LIBRES du membre, et à qui confier à cette heure (13 nov. 2026). */}
      <div className="crd !gap-0 !py-1">
        <label className="li rp-ligne">
          <span className="text-[1rem] font-semibold">{t("Date")}</span>
          <span className="rp-val">
            <input
              type="date"
              className="bg-transparent text-end text-[1rem] outline-none"
              value={d}
              min={toLocalDateKey()}
              onChange={(e) => {
                reschedule.reset();
                setDate(e.target.value);
              }}
              aria-label={t("Nouvelle date")}
            />
            <I icon={Pencil} size={16} className="rp-crayon" />
          </span>
        </label>
        <label className="li rp-ligne">
          <span className="text-[1rem] font-semibold">{t("Heure")}</span>
          <span className="rp-val">
            <input
              type="time"
              step={300}
              min={d === toLocalDateKey() ? ceilToStep(nowTimeDZ(), 5) : undefined}
              className="bg-transparent text-end text-[1rem] outline-none"
              value={tm}
              onChange={(e) => {
                reschedule.reset();
                setTime(e.target.value);
              }}
              aria-label={t("Nouvelle heure")}
            />
            <I icon={Pencil} size={16} className="rp-crayon" />
          </span>
        </label>
        {staff.length > 1 && (
          <label className="li rp-ligne">
            <span className="text-[1rem] font-semibold">{t("Membre")}</span>
            <span className="rp-val">
              <PickerField
                inline
                className="!max-w-none whitespace-nowrap"
                label={t("Membre")}
                value={sid}
                onChange={(v) => {
                  reschedule.reset();
                  setStaffId(v);
                }}
                options={staff.map((m) => ({ value: m.id, label: m.displayName }))}
              />
              <I icon={Pencil} size={16} className="rp-crayon" />
            </span>
          </label>
        )}
      </div>

      {/* Un message SEULEMENT s'il y a un problème (13 nov. 2026, demande du propriétaire) : rien quand
          le créneau est libre ; sinon le motif en rouge, puis les propositions les plus proches. */}
      {sid && busy && (
        <p className="rp-etat non" role="alert">
          <I icon={XCircle} size={18} />
          {t('{name} a déjà un rendez-vous à {h}', { name: staff.find((m) => m.id === sid)?.displayName ?? t('Ce membre'), h: tm })}
        </p>
      )}

      {busy && sid && serviceIds.length > 0 && (
        <SlotSuggestions
          salonId={salon.id}
          serviceIds={serviceIds}
          date={d}
          time={tm}
          staffId={sid}
          team={staff.map((m) => ({ id: m.id, name: m.displayName }))}
          onPick={(c) => {
            reschedule.reset();
            setDate(c.date);
            setTime(c.time);
            setStaffId(c.staffId);
          }}
        />
      )}
      {!refused && <ErrorMessage error={reschedule.error} />}
      <BottomSheet>
        <Button icon={ICONE.validerReport}
          disabled={reschedule.isPending || busy}
          onClick={async () => {
            try {
              await reschedule.mutateAsync({
                id: b.id,
                startsAt: localDateTimeToISO(d, tm),
                staffId: sid,
              });
              navigate(`/pro/rendez-vous/${b.id}`, { replace: true });
            } catch {
              /* affichée sous le formulaire, avec les propositions si le créneau est pris */
            }
          }}
        >
          {t("Valider le report")}
        </Button>
      </BottomSheet>
    </Screen>
  );
}
