/**
 * CHOIX DU CRÉNEAU — FAÇON PLANITY (19 nov. 2026, demande du propriétaire : « 100 % comme Planity »).
 *
 * Nom du salon, puis deux sections numérotées :
 *  1. Prestation sélectionnée : carte blanche (nom, durée • prix, « Supprimer »), « Choisir avec qui ? »
 *     (équipe ≥ 2), bouton noir « Ajouter une prestation à la suite » (plusieurs prestations = UN
 *     rendez-vous, `create_booking_multi`).
 *  2. Choix de la date & heure : une carte par jour ouvert qui se (plus de bouton « Choisir une date »,
 *     retiré le 21 nov. 2026 : il ressemblait à une action principale)
 *     déplie (la première ouverte) : grille de 3 heures, neuf visibles puis « Voir plus » ; en bas,
 *     « Afficher plus de disponibilités ». TOUCHER UNE HEURE = continuer vers la confirmation.
 * Les créneaux viennent toujours de `GET /salons/:id/availability` (jamais calculés au front).
 */
import { OAuthButtons } from '@/components/GoogleButton';
import { ICONE } from '@/lib/actionIcons';
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { ChevronDown, Plus, Users, X } from 'lucide-react';
import { useAvailability, useSalon, useSalonBookingLimits } from '@salondz/api-client';
import {
  TIMEZONE,
  addDaysToKey,
  dayOfWeekFromKey,
  formatLocale,
  formatTimeDZ,
  relativeDayLabelDZ,
  toLocalDateKey, formatDA, formatPrix } from '@salondz/constants';
import type { SalonPublic } from '@salondz/types';
import { chosenOptions, readDraft, writeDraft } from '@/lib/bookingDraft';
import { setGuestMarket } from '@/lib/useClientMarket';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDuration } from '@/lib/format';
import { Avatar, Button, I, Skeleton } from '@/components/ui';
import { ErrorMessage } from '@/components/ErrorMessage';
import { PageLoading } from '@/components/PageLoading';
import { t } from '@/i18n';

/** Jours affichés par paquet (« Afficher plus de disponibilités » en ajoute autant). */
const PAQUET = 7;
/** Heures visibles dans un jour avant « Voir plus ». */
const VISIBLES = 9;

/** « Jeudi 19 novembre » pour une clé « AAAA-MM-JJ ». */
function jourLong(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const txt = new Intl.DateTimeFormat(formatLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: TIMEZONE,
  }).format(new Date(Date.UTC(y!, m! - 1, d!, 12)));
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

/** « jeu. » pour une clé « AAAA-MM-JJ ». */
function jourCourt(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Intl.DateTimeFormat(formatLocale(), { weekday: 'short', timeZone: TIMEZONE }).format(new Date(Date.UTC(y!, m! - 1, d!, 12)));
}
/** « déc. » pour une clé « AAAA-MM-JJ ». */
function moisCourt(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Intl.DateTimeFormat(formatLocale(), { month: 'short', timeZone: TIMEZONE }).format(new Date(Date.UTC(y!, m! - 1, d!, 12)));
}

export function BookingWhen() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const salon = useSalon(slug);
  const limites = useSalonBookingLimits(salon.data?.id);
  const [draft, setDraft] = useState(() => readDraft(slug));
  const today = toLocalDateKey();
  // Jamais dans le passé : un vieux brouillon garde parfois un jour déjà écoulé.
  const [debut] = useState(draft.date && draft.date > today ? draft.date : today);
  const [nbJours, setNbJours] = useState(PAQUET);
  const [staffId, setStaffId] = useState<string | null>(draft.staffId ?? null);
  /**
   * AVEC QUI ? (26 nov. 2026, demande du propriétaire) : une vraie question quand plusieurs personnes
   * réalisent la prestation — tuiles photo + nom, et « Sans préférence ». Les jours n'apparaissent
   * qu'une fois la réponse donnée. Un pro seul (ou une seule personne pour cette prestation) : pas de
   * question. `choixFait` vrai si un brouillon avait déjà un créneau (retour depuis « Confirmer »).
   */
  const [choixFait, setChoixFait] = useState<boolean>(!!draft.staffId || !!draft.startsAt);
  const [ajout, setAjout] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  // Jour affiché dans la frise ; tant que la personne n'a rien touché, un jour complet passe au suivant
  // (7 sauts au plus). Déclaré AVANT tout retour anticipé (erreur React #310 sinon).
  const [sel, setSel] = useState<string | null>(null);
  const [manuel, setManuel] = useState(false);
  const [sauts, setSauts] = useState(0);
  const { session } = useAuth();
  const serviceIds = draft.serviceIds;
  const s = salon.data;

  const chosen = useMemo(
    () => (s ? serviceIds.map((id) => s.services.find((x) => x.id === id)).filter((x) => !!x) : []),
    [s, serviceIds],
  );

  if (serviceIds.length === 0) return <Navigate to={`/s/${slug}`} replace />;
  if (salon.isPending) return <PageLoading />;
  if (salon.isError || !s) return <ErrorMessage error={salon.error} retry={() => salon.refetch()} />;

  // L'équipe publique du salon (nom et photo). Une personne qui ne réalise pas la prestation n'aura
  // simplement aucun créneau : les disponibilités viennent du serveur, par personne.
  const team = s.staff ?? [];
  const demanderQui = team.length >= 2;
  const quiRegle = !demanderQui || choixFait;
  const maxDate = addDaysToKey(today, s.bookingHorizonDays);
  const ouvert = (k: string) => s.openingHours.some((h) => h.dayOfWeek === dayOfWeekFromKey(k) && !h.isClosed);
  // Les jours OUVERTS à partir du début choisi, dans l'horizon de réservation du salon.
  const jours: string[] = [];
  for (let k = debut; jours.length < nbJours && k <= maxDate; k = addDaysToKey(k, 1)) if (ouvert(k)) jours.push(k);
  const encore = jours.length === nbJours && addDaysToKey(jours[jours.length - 1]!, 1) <= maxDate;
  const jourVu = sel && jours.includes(sel) ? sel : (jours[0] ?? null);
  const jourVide = (k: string) => {
    if (manuel || k !== jourVu || sauts >= 7) return;
    const suivant = jours[jours.indexOf(k) + 1];
    if (!suivant) return;
    setSauts((n) => n + 1);
    setSel(suivant);
  };

  const majServices = (ids: string[]) => {
    setDraft(writeDraft(slug, { serviceIds: ids, startsAt: undefined }));
    if (ids.length === 0) navigate(`/s/${slug}`);
  };

  /** Un créneau choisi = on passe tout de suite à la confirmation. */
  const go = (d: string, iso: string) => {
    setDraft(writeDraft(slug, { date: d, startsAt: iso, staffId }));
    if (session) return navigate(`/s/${s.slug}/reserver/recap`);
    // Sans compte, comme Planity : la page se replie sur « 2. Date et heure sélectionnées » et
    // « 3. Identification » ; la connexion ramène sur la confirmation.
    if (s.genderTarget === 'men' || s.genderTarget === 'women') setGuestMarket(s.genderTarget);
    setPicked(iso);
    window.scrollTo({ top: 0 });
  };

  const autres = s.services.filter((x) => !serviceIds.includes(x.id));
  // Suppléments des prestations choisies (migration 0076) : cochés ou à ajouter. Ils ne changent pas la durée.
  const optionIds = draft.optionIds ?? [];
  const optionsPrises = chosenOptions(chosen, optionIds);
  const optionsLibres = chosen.flatMap((sv) => sv.options ?? []).filter((o) => !optionIds.includes(o.id));
  const majOptions = (ids: string[]) => setDraft(writeDraft(slug, { optionIds: ids }));
  // Limite du salon (bouclier, 26 nov. 2026) : 1 prestation par rendez-vous par défaut, réglable par le pro.
  const peutAjouter = serviceIds.length < (limites.data?.maxServices ?? 1);

  // COMPACT (2 déc. 2026, demande du propriétaire, même direction que « Confirmer ») : une carte
  // récapitulative (salon, prestations), « Avec qui ? », puis une FRISE DE JOURS à faire glisser et
  // les heures du jour choisi juste en dessous — plus de pile de jours dépliables à faire défiler.
  const recap = (
    <section className="rcp-card">
      <div className="rcp-salon">{s.name}</div>
      <ul className="rcp-lines">
        {chosen.map((sv) => (
          <li key={sv.id}>
            <span className="min-w-0">
              {sv.name}
              <small>{formatDuration(sv.durationMinutes)}</small>
            </span>
            <b dir="ltr">{formatPrix(sv.priceDa, sv.priceFrom)}</b>
            {chosen.length > 1 && (
              <button
                type="button"
                className="rcp-x"
                aria-label={t('Supprimer')}
                onClick={() => {
                  setPicked(null);
                  majServices(serviceIds.filter((x) => x !== sv.id));
                }}
              >
                <I icon={X} size={16} />
              </button>
            )}
          </li>
        ))}
        {/* Suppléments cochés (migration 0076) : une ligne chacun, retirables avant le choix de l'heure. */}
        {optionsPrises.map((o) => (
          <li key={o.id}>
            <span className="min-w-0">+ {o.name}</span>
            <b dir="ltr">{formatDA(o.priceDa)}</b>
            {!picked && (
              <button type="button" className="rcp-x" aria-label={t('Supprimer')} onClick={() => majOptions(optionIds.filter((x) => x !== o.id))}>
                <I icon={X} size={16} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {/* Suppléments proposés : même liste que « Ajouter une prestation ». */}
      {!picked && optionsLibres.length > 0 && (
        <ul className="rcp-lines rcp-pick">
          {optionsLibres.map((o) => (
            <li key={o.id}>
              <span className="min-w-0">
                {o.name}
                <small dir="ltr">+ {formatDA(o.priceDa)}</small>
              </span>
              <button type="button" className="pl-link" onClick={() => majOptions([...optionIds, o.id])}>
                {t('Ajouter')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {picked && (
        <button type="button" className="rcp-when rcp-when-b" onClick={() => setPicked(null)}>
          <span className="min-w-0">
            <b>{jourLong(toLocalDateKey(new Date(picked)))}</b>
            <span dir="ltr">{formatTimeDZ(picked)}</span>
          </span>
          <span className="pl-link">{t('Modifier')}</span>
        </button>
      )}
      {!picked && (autres.length > 0 && peutAjouter ? (
        <button type="button" className="rcp-add" onClick={() => setAjout((v) => !v)} aria-expanded={ajout}>
          <I icon={Plus} size={16} /> {t('Ajouter une prestation')}
        </button>
      ) : chosen.length === 1 ? (
        <Link to={`/s/${s.slug}`} className="rcp-add">
          {t('Changer de prestation')}
        </Link>
      ) : null)}
      {ajout && !picked && (
        <ul className="rcp-lines rcp-pick">
          {autres.map((sv) => (
            <li key={sv.id}>
              <span className="min-w-0">
                {sv.name}
                <small dir="ltr">
                  {formatDuration(sv.durationMinutes)} · {formatPrix(sv.priceDa, sv.priceFrom)}
                </small>
              </span>
              <button
                type="button"
                className="pl-link"
                onClick={() => {
                  majServices([...serviceIds, sv.id]);
                  setAjout(false);
                }}
              >
                {t('Ajouter')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  if (picked && !session) {
    const suite = encodeURIComponent(`/s/${s.slug}/reserver/recap`);
    return (
      <div className="rd pl-bk rcp h-app">
        <h1 className="pl-bk-t">{t('Presque fini')}</h1>
        {recap}
        <div className="pl-card pl-id-box rcp-id">
          {/* Google d'abord : un toucher, sans mot de passe, puis retour sur la confirmation. */}
          <OAuthButtons role="client" next={`/s/${s.slug}/reserver/recap`} />
          {/* Directement sur le formulaire d'inscription : plus d'écran de connexion intermédiaire. */}
          <Link to={`/acces/creer?next=${suite}`} className="pl-btn pl-btn-out">
            {t('Créer mon compte')}
          </Link>
          <Link to={`/acces?next=${suite}`} className="pl-btn pl-btn-ink">
            {t('Se connecter')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="rd pl-bk rcp h-app">
      <h1 className="pl-bk-t">{t('Quand ?')}</h1>
      {recap}

      {demanderQui && (
        <section className="pl-qui" aria-labelledby="pl-qui-t">
          <h3 id="pl-qui-t" className="pl-qui-t">{t('Avec qui ?')}</h3>
          <div className="pl-qui-l" role="radiogroup" aria-labelledby="pl-qui-t">
            {[{ id: null as string | null, displayName: t('Sans préférence'), avatarUrl: null as string | null }, ...team].map((m) => {
              const on = choixFait && staffId === m.id;
              return (
                <button
                  key={m.id ?? 'tous'}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={`pl-qui-c${on ? ' on' : ''}`}
                  onClick={() => {
                    setStaffId(m.id);
                    setChoixFait(true);
                    setDraft(writeDraft(slug, { staffId: m.id, startsAt: undefined }));
                  }}
                >
                  {m.id ? (
                    <Avatar src={m.avatarUrl} name={m.displayName} size={52} />
                  ) : (
                    <span className="pl-qui-tous" aria-hidden>
                      <I icon={Users} size={22} />
                    </span>
                  )}
                  <span className="pl-qui-n">{m.displayName}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {quiRegle && (
        <section className="wd" aria-label={t('Choix de la date & heure')}>
          <div className="wd-strip" role="tablist">
            {jours.map((k) => {
              const on = k === jourVu;
              return (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  className={`wd-d${on ? ' on' : ''}`}
                  onClick={() => {
                    setManuel(true);
                    setSel(k);
                  }}
                >
                  <small>{k === today ? t('Auj.') : jourCourt(k)}</small>
                  <b>{Number(k.slice(8))}</b>
                  <small>{moisCourt(k)}</small>
                </button>
              );
            })}
            {encore && (
              <button type="button" className="wd-d wd-more" onClick={() => setNbJours((n) => n + PAQUET)} aria-label={t('Afficher plus de disponibilités')}>
                <I icon={Plus} size={18} />
              </button>
            )}
          </div>
          {jourVu ? (
            <Jour
              key={`${jourVu}-${staffId ?? 'tous'}`}
              salon={s}
              dateKey={jourVu}
              serviceIds={serviceIds}
              staffId={staffId}
              open
              bare
              onToggle={() => undefined}
              onVide={() => jourVide(jourVu)}
              choisi={draft.startsAt ?? null}
              onPick={(iso) => go(jourVu, iso)}
            />
          ) : (
            <p className="p px-4">{t('Aucune disponibilité.')}</p>
          )}
        </section>
      )}
    </div>
  );
}

/** Une carte de jour : en-tête qui se déplie, puis les heures libres (chargées à l'ouverture). */
function Jour({
  salon,
  dateKey,
  serviceIds,
  staffId,
  open,
  onToggle,
  onVide,
  choisi,
  onPick,
  bare = false,
}: {
  salon: SalonPublic;
  dateKey: string;
  serviceIds: string[];
  staffId: string | null;
  open: boolean;
  onToggle: () => void;
  /** Jour ouvert sans aucun créneau : le parent déplie le suivant. */
  onVide?: () => void;
  choisi: string | null;
  onPick: (iso: string) => void;
  /** Sans en-tête : le jour est choisi dans la frise. */
  bare?: boolean;
}) {
  const [tout, setTout] = useState(false);
  const q = { serviceIds: serviceIds.join(','), date: dateKey, ...(staffId ? { staffId } : {}) };
  // Requête seulement pour un jour OUVERT à l'écran : un identifiant vide la met en attente.
  const dispo = useAvailability(open ? salon.id : '', q);
  const libres = useMemo(
    () =>
      (dispo.data?.slots ?? [])
        .filter((x) => new Date(x.startsAt).getTime() > Date.now())
        .map((x) => ({ iso: x.startsAt, time: formatTimeDZ(x.startsAt) })),
    [dispo.data],
  );
  const montres = tout ? libres : libres.slice(0, VISIBLES);
  const vide = open && dispo.isSuccess && libres.length === 0;
  useEffect(() => {
    if (vide) onVide?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vide]);

  return (
    <div className={bare ? 'wd-panel' : 'pl-card pl-day'}>
      {!bare && (
        <button type="button" className="pl-day-h" aria-expanded={open} onClick={onToggle}>
          <span>{jourLong(dateKey)}</span>
          <I icon={ChevronDown} size={18} strokeWidth={2} className={`flex-none transition-transform duration-150${open ? ' rotate-180' : ''}`} />
        </button>
      )}
      {open &&
        (dispo.isPending ? (
          <div className="pl-slots">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-10 !rounded-[var(--radius-slot)]" />
            ))}
          </div>
        ) : dispo.isError ? (
          <div className="px-4 pb-4">
            <ErrorMessage error={dispo.error} retry={() => dispo.refetch()} />
          </div>
        ) : libres.length === 0 ? (
          <Complet salon={salon} dateKey={dateKey} serviceId={serviceIds[0]} />
        ) : (
          <>
            <div className="pl-slots">
              {montres.map((g) => (
                <button key={g.iso} type="button" className={`pl-slot${choisi === g.iso ? ' on' : ''}`} onClick={() => onPick(g.iso)}>
                  {g.time}
                </button>
              ))}
            </div>
            {libres.length > VISIBLES && !tout && (
              <button type="button" className="pl-voir" onClick={() => setTout(true)}>
                {t('Voir plus')}
              </button>
            )}
          </>
        ))}
    </div>
  );
}

/** Jour complet : la phrase, puis « M'alerter si un créneau se libère » (liste d'attente). */
function Complet({ salon, dateKey, serviceId }: { salon: SalonPublic; dateKey: string; serviceId?: string }) {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [alertId, setAlertId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!session) return;
    let alive = true;
    api.me
      .slotAlerts(salon.id)
      .then((r) => alive && setAlertId(r.items.find((a) => a.day === dateKey)?.id ?? null))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [session, salon.id, dateKey]);
  const add = async () => setAlertId((await api.me.addSlotAlert({ salonId: salon.id, day: dateKey, serviceId })).id);
  // Visiteur sans compte (19 nov. 2026) : on retient le jour et l'intention ; de retour connecté,
  // l'alerte se crée toute seule sur ce jour, sans avoir à retoucher le bouton.
  const [params, setParams] = useSearchParams();
  const voulue = params.get('alerte') === dateKey;
  useEffect(() => {
    if (!session || !voulue) return;
    setParams((p) => {
      p.delete('alerte');
      return p;
    }, { replace: true });
    void add().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, voulue]);
  const toggle = async () => {
    if (!session) {
      writeDraft(salon.slug, { date: dateKey });
      return navigate(`/acces?next=${encodeURIComponent(`/s/${salon.slug}/reserver/quand?alerte=${dateKey}`)}`);
    }
    setBusy(true);
    try {
      if (alertId) {
        await api.me.removeSlotAlert(alertId);
        setAlertId(null);
      } else await add();
    } catch {
      /* l'état reste tel quel */
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col items-start gap-3 px-4 pb-4">
      <span className="text-[1rem] text-muted">
        {t('Complet')} · {relativeDayLabelDZ(dateKey)}
      </span>
      <Button icon={ICONE.alerter} variant="g" sm auto onClick={() => void toggle()} disabled={busy}>
        {alertId ? t('Alerte activée · retirer') : t("M'alerter si un créneau se libère")}
      </Button>
    </div>
  );
}
