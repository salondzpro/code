/**
 * CONFIRMER — refonte du 15 nov. 2026 (« réserver vite, compact, premium ») : UN écran après le choix
 * de l'heure. La carte du rendez-vous (où, quand, quoi, combien), « Pour moi / Quelqu'un d'autre »,
 * une note repliée, et « Confirmer ». L'ancien écran « Pour qui ? » (`/reserver/coordonnees`) y est
 * fondu : l'adresse redirige ici. Après la création, l'écran SE TRANSFORME en confirmation animée
 * (`ConfirmedView`) : confirmé, demande envoyée ou versement à faire, selon le salon.
 * Blocage par le salon ou suspension anti-abus : dit en haut, bouton grisé — jamais après un clic.
 */
import { ICONE } from '@/lib/actionIcons';
import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { Ban, X } from 'lucide-react';
import type { BookingWithSalon, Service } from '@salondz/types';
import { ApiError, useApi, useMesOffres, useBookingStanding, useCreateBooking, useSalonBookingLimits, useLoyaltyPrograms, useMe, useMyLoyaltyAt, usePromos, useSalon } from '@salondz/api-client';
import { loyaltyDiscount, promoDiscount, formatPrix } from '@salondz/constants';
import { PromoCodeField } from '@/components/Loyalty';
import { depositFor, formatDA, formatLocale } from '@salondz/constants';
import { formatDuration } from '@/lib/format';
import { phoneDZ } from '@salondz/validation';
import { groupLocalDigits, phoneDigits } from '@/lib/authFlow';
import { chosenOptions, clearDraft, readDraft, writeDraft } from '@/lib/bookingDraft';
import { BottomSheet, Button, Dim, Field, I, Input, Segmented, Textarea } from '@/components/ui';
import { ConfirmedView } from './BookingConfirmed';
import { ErrorMessage } from '@/components/ErrorMessage';
import { PageLoading } from '@/components/PageLoading';
import { PhotoAttente, lirePhotoGardee, garderPhoto, usePhotoExemple } from '@/components/PhotoExemple';
import { bookingOrigin } from '@/lib/pageView';
import { t } from '@/i18n';
import { etape } from '@/lib/audience';

/** Téléphone algérien : indicatif figé + 9 chiffres groupés. */
function PhoneField({ label, digits, onDigits, error }: { label: string; digits: string; onDigits: (v: string) => void; error?: string | null }) {
  return (
    <div>
      <span className="lbl">{label}</span>
      <div className="flex gap-2.5">
        <div className="fld flex flex-none items-center gap-2 rounded-[var(--radius-input)] px-4 text-[0.929rem] font-medium" dir="ltr">
          +213
        </div>
        <Input lg type="tel" inputMode="numeric" value={groupLocalDigits(digits)} onChange={(e) => onDigits(phoneDigits(e.target.value))} aria-label={label} err={!!error} />
      </div>
      {error && <p className="mt-1.5 text-[0.857rem] text-danger">{error}</p>}
    </div>
  );
}

type FieldName = 'name' | 'phone' | 'otherName' | 'otherPhone';

export function BookingReview() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const salon = useSalon(slug);
  const me = useMe();
  const create = useCreateBooking();
  const standing = useBookingStanding(salon.data?.id ?? '');
  // Instantané : la création invalide des requêtes avant la transformation de l'écran.
  const [draft] = useState(() => readDraft(slug));
  // « Pour moi » par défaut (18 nov. 2026) : « Quelqu'un d'autre » n'est repris que si sa saisie avait commencé —
  // sinon un compte complet se voyait redemander un nom et un numéro.
  const [forOther, setForOther] = useState(!!draft.forOther && !!(draft.otherName || draft.otherPhone));
  const [name, setName] = useState(draft.name ?? '');
  const [digits, setDigits] = useState(() => (draft.phone ?? '').replace(/^\+213/, ''));
  const [otherName, setOtherName] = useState(draft.otherName ?? '');
  const [otherDigits, setOtherDigits] = useState(() => (draft.otherPhone ?? '').replace(/^\+213/, ''));
  const [notes, setNotes] = useState(draft.notes ?? '');
  const [noteOpen, setNoteOpen] = useState(!!draft.notes);
  const [promoOpen, setPromoOpen] = useState(false);
  const [err, setErr] = useState<{ field: FieldName; msg: string } | null>(null);
  /**
   * DÉJÀ UN RENDEZ-VOUS (26 nov. 2026, demande du propriétaire) : le refus du serveur s'affiche en
   * FENÊTRE, avec le bouton qui ouvre le rendez-vous concerné (renvoyé par l'API dans `details`).
   */
  const [dejaPris, setDejaPris] = useState<{ message: string; bookingId: string | null } | null>(null);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [done, setDone] = useState<BookingWithSalon | null>(null);
  // Photo d'exemple (22 déc. 2026) : choisie ici, envoyée une fois le rendez-vous créé.
  const [photo, setPhotoLocale] = useState<File | null>(() => lirePhotoGardee(slug));
  const setPhoto = (f: File | null) => {
    garderPhoto(slug, f);
    setPhotoLocale(f);
  };
  const photoInput = useRef<HTMLInputElement>(null);
  const envoiPhoto = usePhotoExemple();
  const photosOk = !!useSalonBookingLimits(salon.data?.id).data?.clientPhotos;

  const profil = me.data?.profile;
  // Fidélité : cette visite est-elle la récompense ? (pour soi seulement : la carte est celle du compte)
  const carte = useMyLoyaltyAt(salon.data?.id, !forOther);
  const promo = useLoyaltyPrograms().data?.some((p) => p.salonId === salon.data?.id && p.mode === 'promo');
  const [promoCode, setPromoCode] = useState<string | null>(null);
  const promosSalon = usePromos().data?.find((x) => x.salonId === salon.data?.id)?.promos ?? [];
  // Offre ciblée reçue pour CE salon (marketing ciblé) : valable pour un rendez-vous avant sa date limite.
  const offres = useMesOffres(profil?.role === 'client');
  useEffect(() => {
    if (!profil) return;
    setName((v) => v || profil.fullName || '');
    setDigits((v) => v || (profil.phone ?? '').replace(/^\+213/, ''));
  }, [profil]);

  // MOTEUR DE CROISSANCE (10 déc. 2026) : « Confirmer » atteint par une cliente connectée. Une fois par
  // écran, sans attendre la réponse ; le serveur relance seulement si aucune réservation ne suit.
  const { api } = useApi();
  const intentionDite = useRef(false);
  const salonId = salon.data?.id;
  useEffect(() => {
    if (intentionDite.current || !salonId || profil?.role !== 'client' || !draft.serviceIds.length) return;
    intentionDite.current = true;
    api.me.intention({ salonId, serviceIds: draft.serviceIds, startsAt: draft.startsAt ?? null }).catch(() => undefined);
  }, [api, salonId, profil?.role, draft.serviceIds, draft.startsAt]);

  if (done) return <ConfirmedView booking={done} photo={photo && photosOk ? { etat: envoiPhoto.etat, reessayer: () => void envoiPhoto.envoyer(done.id, photo) } : undefined} />;
  if (!draft.startsAt || draft.serviceIds.length === 0) return <Navigate to={`/s/${slug}`} replace />;
  if (salon.isPending || me.isPending) return <PageLoading />;
  if (salon.isError) return <ErrorMessage error={salon.error} retry={() => salon.refetch()} />;
  const s = salon.data;
  if (!s) return <ErrorMessage error={new Error('Salon introuvable')} />;

  const chosen = draft.serviceIds.map((id) => s.services.find((x) => x.id === id)).filter(Boolean);
  // Suppléments cochés sur « Quand ? » (migration 0076) : comptés dans le total et le versement.
  const options = chosenOptions(chosen as Service[], draft.optionIds);
  const price = chosen.reduce((a, x) => a + (x?.priceDa ?? 0), 0) + options.reduce((a, o) => a + o.priceDa, 0);
  const priceFrom = chosen.some((x) => x?.priceFrom);
  const deposit = depositFor(price, s.depositMode ?? 'off', s.depositValue ?? 0);
  const cannotBook = !forOther && !!standing.data && !standing.data.canBook;
  const compteComplet = !!profil?.fullName && !!profil?.phone;
  const time = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Africa/Algiers' }).format(new Date(draft.startsAt));

  const confirm = async () => {
    setSlotError(null);
    const parse = (d: string) => phoneDZ.safeParse(`0${d.replace(/\D/g, '')}`);
    const bad = t('Numéro algérien invalide (9 chiffres après +213).');
    let clientName = profil?.fullName ?? '';
    let clientPhone = profil?.phone ?? undefined;
    let beneficiary: { fullName: string; phone: string } | undefined;
    if (forOther) {
      if (otherName.trim().length < 2) return setErr({ field: 'otherName', msg: t('Indiquez le nom de la personne.') });
      const p = parse(otherDigits);
      if (!p.success) return setErr({ field: 'otherPhone', msg: bad });
      beneficiary = { fullName: otherName.trim(), phone: p.data };
    } else if (!compteComplet) {
      if (name.trim().length < 2) return setErr({ field: 'name', msg: t('Indiquez votre nom.') });
      const p = parse(digits);
      if (!p.success) return setErr({ field: 'phone', msg: bad });
      clientName = name.trim();
      clientPhone = p.data;
    }
    setErr(null);
    try {
      const b = await create.mutateAsync({
        salonId: s.id,
        serviceIds: draft.serviceIds,
        staffId: draft.staffId ?? null,
        startsAt: draft.startsAt!,
        notes: notes.trim() || undefined,
        clientName: clientName || name.trim(),
        clientPhone,
        origin: bookingOrigin(s.id),
        beneficiary,
        promoCode: !forOther && promoCode ? promoCode : undefined,
        optionIds: options.length ? options.map((o) => o.id) : undefined,
      });
      clearDraft(slug);
      // Même entrée d'historique, nouvelle adresse : un rechargement rouvre la confirmation.
      window.history.replaceState(window.history.state, '', `/rendez-vous/${b.id}/confirme`);
      etape('reserve');
      setDone(b);
      // En arrière-plan : le rendez-vous est pris, la photo ne le retarde pas.
      if (photo && photosOk) {
        garderPhoto(slug, null);
        void envoiPhoto.envoyer(b.id, photo);
      }
    } catch (e) {
      if (e instanceof ApiError && ['SALON_BOOKING_LIMIT', 'ALREADY_BOOKED'].includes(e.code ?? '')) {
        const id = (e.details as { bookingId?: unknown } | undefined)?.bookingId;
        setDejaPris({ message: e.message, bookingId: typeof id === 'string' ? id : null });
      } else if (e instanceof ApiError && ['SLOT_TAKEN', 'TOO_SOON', 'OUTSIDE_OPENING_HOURS'].includes(e.code ?? '')) setSlotError(e.message);
    }
  };
  const msg = (f: FieldName) => (err?.field === f ? err.msg : null);
  const modifierCompte = () => {
    writeDraft(slug, { notes: notes.trim(), forOther });
    navigate(`/compte/informations?retour=${encodeURIComponent(`/s/${slug}/reserver/recap`)}`);
  };

  /** « Supprimer » une prestation : la durée change, donc on rechoisit l'heure (ou la prestation). */
  const retirer = (id: string) => {
    const rest = draft.serviceIds.filter((x) => x !== id);
    writeDraft(slug, { serviceIds: rest, startsAt: undefined });
    navigate(rest.length ? `/s/${slug}/reserver/quand` : `/s/${slug}`);
  };

  // COMPACT (2 déc. 2026, demande du propriétaire : « trop d'informations, il faut défiler, des
  // répétitions ») : UNE carte qui dit tout (salon, jour et heure, prestations, réductions, total,
  // versement), « Pour qui » sur une ligne, code promo et note repliés en liens, et le bouton
  // « Confirmer » COLLÉ en bas de l'écran — on ne défile plus pour réserver.
  const promoOff = promoDiscount(chosen.map((x) => ({ serviceId: x!.id, priceDa: x!.priceDa })), promosSalon);
  const cadeau = !forOther && carte.data?.giftAvailable ? carte.data.program : null;
  const cadeauOff = cadeau && price >= cadeau.minSpend ? loyaltyDiscount(cadeau, price) : 0;
  const offre = offres.data?.items.find((o) => o.salonId === s.id && new Date(o.validUntil).getTime() >= new Date(draft.startsAt!).getTime());
  const offreOff = offre ? Math.round((price * offre.pct) / 100 / 10) * 10 : 0;
  const total = Math.max(0, price - promoOff - cadeauOff - offreOff);
  const jourCourt = new Intl.DateTimeFormat(formatLocale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Algiers' }).format(new Date(draft.startsAt));

  return (
    <div className="rd pl-bk rcp h-app">
      <h1 className="pl-bk-t">{t('Confirmer')}</h1>

      {cannotBook && (
        <div className="mx-4 flex items-center gap-2.5 rounded-[var(--radius-card)] bg-cancel-bg p-4 text-cancel-fg" role="alert">
          <I icon={Ban} size={20} className="flex-none" />
          <span className="text-[1rem] font-semibold">{standing.data?.message ?? t('Réservation en ligne impossible')}</span>
        </div>
      )}

      {/* ---- Le récapitulatif : une carte ---- */}
      <section className="rcp-card">
        <div className="rcp-salon">{s.name}</div>
        <button type="button" className="rcp-when" onClick={() => navigate(`/s/${slug}/reserver/quand`)}>
          <span className="min-w-0">
            <b>{jourCourt.replace(/^\w/, (c) => c.toUpperCase())}</b>
            <span dir="ltr">{time}</span>
          </span>
          <span className="pl-link">{t('Modifier')}</span>
        </button>
        <ul className="rcp-lines">
          {chosen.map((sv) => (
            <li key={sv!.id}>
              <span className="min-w-0">
                {sv!.name}
                <small>{formatDuration(sv!.durationMinutes)}</small>
              </span>
              <b dir="ltr">{formatPrix(sv!.priceDa, sv!.priceFrom)}</b>
              {chosen.length > 1 && (
                <button type="button" className="rcp-x" aria-label={t('Supprimer')} onClick={() => retirer(sv!.id)}>
                  <I icon={X} size={16} />
                </button>
              )}
            </li>
          ))}
          {options.map((o) => (
            <li key={o.id}>
              <span className="min-w-0">+ {o.name}</span>
              <b dir="ltr">{formatDA(o.priceDa)}</b>
            </li>
          ))}
          {promoOff > 0 && (
            <li className="rcp-off">
              <span>{t('Promotion')}</span>
              <b dir="ltr">−{formatDA(promoOff)}</b>
            </li>
          )}
          {offre && offreOff > 0 && (
            <li className="rcp-off">
              <span>{t('Votre offre −{pct} %', { pct: offre.pct })}</span>
              <b dir="ltr">−{formatDA(offreOff)}</b>
            </li>
          )}
          {cadeau && (
            <li className="rcp-off">
              <span>
                {t('Cadeau fidélité')}
                {cadeauOff === 0 && <small>{t('Valable dès {montant} : ajoutez une prestation.', { montant: formatDA(cadeau.minSpend) })}</small>}
              </span>
              {cadeauOff > 0 && <b dir="ltr">−{formatDA(cadeauOff)}</b>}
            </li>
          )}
        </ul>
        <div className="rcp-total">
          <span>{t('Total')}</span>
          <b dir="ltr">{formatPrix(total, priceFrom)}</b>
        </div>
        {deposit != null && (
          <p className="rcp-dep">
            {price - deposit > 0
              ? t('Versement de {montant} · reste {reste} sur place', { montant: formatDA(deposit), reste: formatDA(price - deposit) })
              : t('À verser en ligne pour réserver : {montant}', { montant: formatDA(deposit) })}
          </p>
        )}
      </section>

      {/* ---- Pour qui ---- */}
      <section className="rcp-who">
        <Segmented
          label={t('Pour qui')}
          value={forOther ? 'other' : 'me'}
          onChange={(v) => {
            setForOther(v === 'other');
            setErr(null);
          }}
          options={[
            { value: 'me', label: t('Pour moi') },
            { value: 'other', label: t('Quelqu’un d’autre') },
          ]}
        />
        {forOther ? (
          <div className="flex flex-col gap-3">
            <Field label={t('Nom et prénom')} htmlFor="bk-other" error={msg('otherName')}>
              <Input id="bk-other" lg value={otherName} onChange={(e) => setOtherName(e.target.value)} autoComplete="off" />
            </Field>
            <PhoneField label={t('Téléphone')} digits={otherDigits} onDigits={setOtherDigits} error={msg('otherPhone')} />
          </div>
        ) : compteComplet ? (
          <button type="button" className="rcp-me" onClick={modifierCompte}>
            <span className="min-w-0 truncate">
              {profil!.fullName}
              <span dir="ltr"> · +213 {groupLocalDigits((profil!.phone ?? '').replace(/^\+213/, ''))}</span>
            </span>
            <span className="pl-link">{t('Modifier')}</span>
          </button>
        ) : (
          <div className="flex flex-col gap-3">
            <Field label={t('Nom et prénom')} htmlFor="bk-name" error={msg('name')}>
              <Input id="bk-name" lg value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </Field>
            <PhoneField label={t('Téléphone')} digits={digits} onDigits={setDigits} error={msg('phone')} />
          </div>
        )}
      </section>

      {/* ---- Le reste, replié ---- */}
      {!forOther && promo && promoOpen && <div className="mx-4"><PromoCodeField salonId={s.id} priceDa={price} onCode={setPromoCode} /></div>}
      {noteOpen && (
        <div className="mx-4">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} placeholder={t('Note pour le salon')} aria-label={t('Note pour le salon')} />
        </div>
      )}
      {photo && photosOk && <PhotoAttente file={photo} onRetirer={() => setPhoto(null)} />}
      <input
        ref={photoInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) setPhoto(f);
          e.target.value = '';
        }}
      />
      {((!forOther && promo && !promoOpen) || !noteOpen || (photosOk && !photo)) && (
        <div className="rcp-more">
          {!forOther && promo && !promoOpen && (
            <button type="button" className="pl-link" onClick={() => setPromoOpen(true)}>
              {t('Code promo')}
            </button>
          )}
          {!noteOpen && (
            <button type="button" className="pl-link" onClick={() => setNoteOpen(true)}>
              {t('Ajouter une note')}
            </button>
          )}
          {photosOk && !photo && (
            <button type="button" className="pl-link" onClick={() => photoInput.current?.click()}>
              {t('Photo d’exemple')}
            </button>
          )}
        </div>
      )}

      {slotError && (
        <div className="mx-4 flex flex-col gap-3">
          <ErrorMessage error={new Error(slotError)} />
          <Button icon={ICONE.autreCreneau} variant="g" onClick={() => navigate(`/s/${slug}/reserver/quand`)}>
            {t('Choisir un autre créneau')}
          </Button>
        </div>
      )}
      {dejaPris && (
        <>
          <Dim onClose={() => setDejaPris(null)} />
          <BottomSheet modal>
            <p className="text-[1.125rem] font-semibold leading-snug" role="alert">
              {dejaPris.message}
            </p>
            <Button icon={ICONE.voirRdv} onClick={() => navigate(dejaPris.bookingId ? `/rendez-vous/${dejaPris.bookingId}` : '/rendez-vous')}>
              {dejaPris.bookingId ? t('Voir mon rendez-vous') : t('Mes rendez-vous')}
            </Button>
          </BottomSheet>
        </>
      )}
      {!slotError && !dejaPris && create.error && (
        <div className="mx-4">
          <ErrorMessage error={create.error} />
        </div>
      )}

      {/* Collé en bas : toujours à portée de pouce. */}
      <div className="rcp-go">
        <button type="button" className="pl-btn pl-btn-ink" onClick={() => void confirm()} disabled={create.isPending || cannotBook || standing.isPending}>
          {create.isPending
            ? t('Réservation…')
            : cannotBook
              ? t('Réservation en ligne impossible')
              : t('Confirmer · {heure}', { heure: time })}
        </button>
      </div>
    </div>
  );
}
