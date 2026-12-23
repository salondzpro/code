/**
 * Administration — rendez-vous (refait le 23 déc. 2026, demande du propriétaire), et journal.
 *
 * TOUJOURS DANS L'ORDRE DU TEMPS. On ouvre sur les DERNIÈRES RÉSERVATIONS PRISES, la plus récente en
 * premier, rangées par jour. Les autres vues suivent le temps qui les concerne : « À venir » le plus
 * proche d'abord, « Annulés » la dernière annulation d'abord, « Non vus » l'urgence d'abord. L'ordre
 * vient du serveur (`admin_rdv_page`, 0089), jamais d'un tri de la page affichée.
 *
 * « Pas vu » = le pro n'a pas ouvert sa réservation : c'est le moment de l'appeler. En cas de litige,
 * on garde ce qui tranche : qui a annulé, quand, avec quel motif.
 */
import { ICONE } from '@/lib/actionIcons';
import { Fragment, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { EyeOff, Phone, Search, X } from 'lucide-react';
import { pagesItems, useAdminActions, useAdminAudit, useAdminBookings, useApi, type AdminBookingRow, type AdminRdvVue } from '@salondz/api-client';
import {
  BOOKING_STATUSES,
  type BookingStatus,
  formatDA,
  formatDZPhone,
  formatDateShortDZ,
  formatTimeDZ,
  relativeDayLabelDZ,
  toLocalDateKey,
} from '@salondz/constants';
import { LoadMore } from '@/components/LoadMore';
import { ErrorMessage } from '@/components/ErrorMessage';
import { I, Skeleton } from '@/components/ui';
import { Screen } from '@/components/AppFrame';
import { actionLabel } from './AdminShell';
import { StatutRdv } from './AdminOverview';
import { ReasonSheet } from './ReasonSheet';
import { t } from '@/i18n';

/** Phrases écrites une par une : l'extracteur de traductions ne lit que les textes en toutes lettres. */
const libelle = (s: BookingStatus) =>
  s === 'pending'
    ? t('À confirmer')
    : s === 'confirmed'
      ? t('Confirmés')
      : s === 'cancelled'
        ? t('Annulés')
        : s === 'completed'
          ? t('Terminés')
          : t('Absences');

/** Qui a annulé, vu de la plateforme : on n'est ni le client ni le salon, donc on nomme les deux. */
const parQui = (by: string | null) =>
  by === 'client'
    ? t('le client')
    : by === 'salon'
      ? t('le salon')
      : by === 'system'
        ? t('le système (demande expirée)')
        : '—';

/** « dim. 20 sept. 14:30 », heure d'Alger — le format de tout le reste du produit. */
const quand = (iso: string) => `${formatDateShortDZ(iso)} ${formatTimeDZ(iso)}`;

/** L'instant qui range la ligne : celui de la vue ouverte. */
const instant = (b: AdminBookingRow, vue: AdminRdvVue) =>
  vue === 'a_venir' || vue === 'non_vus' ? b.startsAt : vue === 'annules' ? (b.cancelledAt ?? b.createdAt) : b.createdAt;

function PasVu() {
  return (
    <span className="adx-st no">
      <I icon={EyeOff} size={13} />
      {t('Pas vu')}
    </span>
  );
}

function Annulation({ b }: { b: AdminBookingRow }) {
  if (b.status !== 'cancelled' || !b.cancelledAt) return null;
  return (
    <span className="adx-rdv-an">
      {t('Par {qui}', { qui: parQui(b.cancelledBy) })} · <span dir="ltr">{quand(b.cancelledAt)}</span>
      {b.cancellationReason ? ` · ${b.cancellationReason}` : ''}
    </span>
  );
}

function Actions({ b, onAnnuler }: { b: AdminBookingRow; onAnnuler: () => void }) {
  const vivant = b.status === 'pending' || b.status === 'confirmed';
  return (
    <span className="adx-rdv-act">
      {b.salonPhone && (
        <a href={`tel:${b.salonPhone}`} className="adx-icbtn" title={t('Appeler le salon')} aria-label={t('Appeler le salon')}>
          <I icon={Phone} size={16} />
        </a>
      )}
      {vivant && (
        <button type="button" className="adx-icbtn" title={t('Annuler au nom de la plateforme')} aria-label={t('Annuler au nom de la plateforme')} onClick={onAnnuler}>
          <I icon={ICONE.annulerRdv} size={16} />
        </button>
      )}
    </span>
  );
}

export function AdminBookings() {
  const actions = useAdminActions();
  const { api } = useApi();
  const [annuler, setAnnuler] = useState<string | null>(null);
  // Vue et filtre lisibles dans l'adresse : les alertes et la recherche (Ctrl K) y mènent.
  const [params, setParams] = useSearchParams();
  const brut = params.get('status');
  const v = params.get('vue');
  const vue: AdminRdvVue = brut === 'cancelled' ? 'annules' : v === 'a_venir' || v === 'non_vus' || v === 'annules' ? v : 'recents';
  const statut = brut !== 'cancelled' ? BOOKING_STATUSES.find((s) => s === brut) : undefined;
  const [q, setQ] = useState(params.get('q') ?? '');
  const [needle, setNeedle] = useState(q);
  useEffect(() => {
    if (params.get('q') !== null) setQ(params.get('q') ?? '');
  }, [params]);
  useEffect(() => {
    const h = window.setTimeout(() => setNeedle(q.trim()), 300);
    return () => window.clearTimeout(h);
  }, [q]);

  const choisir = (n: AdminRdvVue) => setParams(n === 'recents' ? {} : { vue: n }, { replace: true });
  // Le même appel que l'accueil et le menu : le compteur « Non vus » ne coûte aucune requête de plus.
  const tableau = useQuery({ queryKey: ['admin', 'tableau'], queryFn: () => api.admin.tableau(), staleTime: 60_000 });
  const nonVus = tableau.data?.aTraiter.rdvNonVus ?? 0;

  const liste = useAdminBookings({ q: needle || undefined, status: statut, vue });
  const rows = pagesItems(liste.data);
  const total = liste.data?.pages[0]?.total ?? rows.length;

  // Rangées par jour, dans l'ordre reçu.
  const jours: { cle: string; items: AdminBookingRow[] }[] = [];
  for (const b of rows) {
    const cle = toLocalDateKey(new Date(instant(b, vue)));
    const dernier = jours[jours.length - 1];
    if (dernier?.cle === cle) dernier.items.push(b);
    else jours.push({ cle, items: [b] });
  }
  const hier = toLocalDateKey(new Date(Date.now() - 86_400_000));
  const titreJour = (cle: string) => (cle === hier ? t('Hier') : relativeDayLabelDZ(cle));

  const VUES: [AdminRdvVue, string][] = [
    ['recents', t('Dernières réservations')],
    ['non_vus', t('Non vus')],
    ['a_venir', t('À venir')],
    ['annules', t('Annulés')],
  ];
  const colonne = vue === 'annules' ? t('Annulé à') : t('Réservé');
  // Sous un titre de jour, l'heure suffit ; ailleurs on donne aussi le jour.
  const reserve = (b: AdminBookingRow) => (vue === 'annules' ? formatTimeDZ(b.cancelledAt ?? b.createdAt) : vue === 'recents' ? formatTimeDZ(b.createdAt) : quand(b.createdAt));
  const rdv = (b: AdminBookingRow) => (vue === 'a_venir' || vue === 'non_vus' ? formatTimeDZ(b.startsAt) : quand(b.startsAt));

  return (
    <div className="adx-page">
      <header className="adx-hd">
        <h1>{t('Rendez-vous')}</h1>
        {liste.isSuccess && <span>{total}</span>}
      </header>

      <section className="adx-card adx-table-card">
        <div className="adx-views" role="tablist">
          {VUES.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={vue === k} className={`adx-view${vue === k ? ' on' : ''}`} onClick={() => choisir(k)}>
              {l}
              {k === 'non_vus' && nonVus > 0 && <span className="adx-nb ms-1.5">{nonVus}</span>}
            </button>
          ))}
        </div>
        <div className="adx-tb">
          <label className="adx-fin">
            <I icon={Search} size={17} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Client, téléphone ou salon')} aria-label={t('Rechercher un rendez-vous')} />
          </label>
          {statut && (
            <button type="button" className="adx-chip" onClick={() => choisir(vue)}>
              {libelle(statut)}
              <I icon={X} size={14} />
            </button>
          )}
        </div>

        {liste.isError ? (
          <div className="p-4">
            <ErrorMessage error={liste.error} retry={() => void liste.refetch()} />
          </div>
        ) : liste.isPending ? (
          <div className="flex flex-col gap-2 p-4">
            <Skeleton className="h-[3rem] w-full" />
            <Skeleton className="h-[3rem] w-full" />
            <Skeleton className="h-[3rem] w-full" />
          </div>
        ) : rows.length === 0 ? (
          <p className="adx-vide">{vue === 'non_vus' && !needle ? t('Les pros ont vu toutes leurs réservations.') : t('Aucun rendez-vous ne correspond.')}</p>
        ) : (
          <>
            {/* Ordinateur : tableau */}
            <table className="adx-table">
              <thead>
                <tr>
                  <th className="adx-th">{colonne}</th>
                  <th className="adx-th">{t('Client')}</th>
                  <th className="adx-th">{t('Salon')}</th>
                  <th className="adx-th">{t('Prestation')}</th>
                  <th className="adx-th">{t('Rendez-vous')}</th>
                  <th className="adx-th">{t('État')}</th>
                  <th aria-label={t('Actions')} />
                </tr>
              </thead>
              <tbody>
                {jours.map((j) => (
                  <Fragment key={j.cle}>
                    <tr className="adx-jour">
                      <td colSpan={7}>{titreJour(j.cle)}</td>
                    </tr>
                    {j.items.map((b) => (
                      <tr key={b.id}>
                        <td className="adx-mute" dir="ltr">{reserve(b)}</td>
                        <td>
                          <span className="adx-cell-main">
                            <b>{b.clientName}</b>
                            {b.clientPhone && <span dir="ltr">{formatDZPhone(b.clientPhone)}</span>}
                          </span>
                        </td>
                        <td>
                          <Link to={`/admin/salons/${b.salonId}`} className="adx-cell-main">
                            <b>{b.salonName}</b>
                            {b.staffName && <span>{b.staffName}</span>}
                          </Link>
                        </td>
                        <td>
                          <span className="adx-cell-main">
                            <b className="!font-normal">{b.serviceName}</b>
                            <span dir="ltr">{formatDA(b.priceDa)}</span>
                          </span>
                        </td>
                        <td dir="ltr">{rdv(b)}</td>
                        <td>
                          <span className="adx-rdv-st">
                            <StatutRdv statut={b.status} />
                            {b.nonVu && <PasVu />}
                          </span>
                          <Annulation b={b} />
                        </td>
                        <td className="num">
                          <Actions b={b} onAnnuler={() => setAnnuler(b.id)} />
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>

            {/* Téléphone : cartes */}
            <div className="adx-cards">
              {jours.map((j) => (
                <Fragment key={j.cle}>
                  <h2 className="adx-jour-m">{titreJour(j.cle)}</h2>
                  {j.items.map((b) => (
                    <div key={b.id} className="adx-scard adx-rdv">
                      <div className="flex items-start gap-3">
                        <span className="adx-cell-main min-w-0 flex-1 !max-w-none">
                          <b>{b.clientName}</b>
                          <span>
                            <Link to={`/admin/salons/${b.salonId}`} className="underline">
                              {b.salonName}
                            </Link>
                            {' · '}
                            {b.serviceName}
                          </span>
                        </span>
                        <span className="adx-rdv-st">
                          <StatutRdv statut={b.status} />
                          {b.nonVu && <PasVu />}
                        </span>
                      </div>
                      <div className="flex items-end gap-3">
                        <div className="adx-scard-kv min-w-0 flex-1">
                          <span>
                            {t('Rendez-vous')} <b dir="ltr">{rdv(b)}</b>
                          </span>
                          <span>
                            {colonne} <b dir="ltr">{reserve(b)}</b>
                          </span>
                          <span dir="ltr">{formatDA(b.priceDa)}</span>
                          {b.clientPhone && <span dir="ltr">{formatDZPhone(b.clientPhone)}</span>}
                        </div>
                        <Actions b={b} onAnnuler={() => setAnnuler(b.id)} />
                      </div>
                      <Annulation b={b} />
                    </div>
                  ))}
                </Fragment>
              ))}
            </div>
          </>
        )}
      </section>

      <LoadMore
        hasMore={liste.hasNextPage}
        loading={liste.isFetchingNextPage}
        onMore={() => void liste.fetchNextPage()}
        label={t('Voir plus de rendez-vous')}
      />

      {annuler && (
        <ReasonSheet
          title={t('Annuler au nom de la plateforme')}
          description={t('Le client et le salon sont prévenus, et le créneau repart en liste d’attente. Ni l’un ni l’autre n’en portera la responsabilité.')}
          confirmLabel={t('Annuler le rendez-vous')}
          danger
          pending={actions.cancelBooking.isPending}
          error={actions.cancelBooking.error}
          onClose={() => setAnnuler(null)}
          onConfirm={(reason) =>
            actions.cancelBooking.mutate({ id: annuler, reason }, { onSuccess: () => setAnnuler(null) })
          }
        />
      )}
    </div>
  );
}

/**
 * Journal des actions d'administration. Un opérateur agit sur les données d'autrui ; savoir qui a
 * regardé ou modifié quoi fait partie du contrat, et c'est ce qui permet d'expliquer une décision
 * six mois plus tard.
 */
export function AdminAudit() {
  const liste = useAdminAudit();
  const rows = pagesItems(liste.data);
  return (
    <Screen gap={12} width="page">
      <h1 className="h1">{t('Journal')}</h1>
      <p className="p text-[1rem]">
        {t("Toute consultation d'une fiche nominative et toute action laissent une trace : qui, quand, sur qui, et depuis où.")}
      </p>

      {liste.isError ? (
        <ErrorMessage error={liste.error} retry={() => void liste.refetch()} />
      ) : liste.isPending ? (
        <Skeleton className="h-[5rem] w-full !rounded-[var(--radius-card)]" />
      ) : rows.length === 0 ? (
        <p className="p pt-6 text-center">{t('Rien pour le moment.')}</p>
      ) : (
        <div className="crd !gap-0 !py-1">
          {rows.map((a) => (
            <div key={a.id} className="li !items-start">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[1rem]">
                  <b>{actionLabel(a.action)}</b>
                </span>
                <span className="block truncate text-[0.857rem] text-muted">
                  {a.profiles?.fullName ?? a.adminId}
                  {a.ip ? ` · ${a.ip}` : ''}
                  {a.reason ? ` · ${a.reason}` : ''}
                </span>
              </span>
              <span className="flex-none text-[0.857rem] text-muted" dir="ltr">{quand(a.createdAt)}</span>
            </div>
          ))}
        </div>
      )}

      <LoadMore
        hasMore={liste.hasNextPage}
        loading={liste.isFetchingNextPage}
        onMore={() => void liste.fetchNextPage()}
        label={t('Voir plus')}
      />
    </Screen>
  );
}
