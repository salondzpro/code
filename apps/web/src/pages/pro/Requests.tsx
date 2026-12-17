/**
 * Réservations (refonte du 28 oct. 2026) : deux onglets, « À valider » et « À venir ».
 *
 * - À valider : les demandes, sur la ligne de Rappels (`RequestCard`) — l'heure et le
 *   jour, puis ✓ confirmer, ✕ refuser, « … » pour le reste. Chaque ligne a son propre état d'envoi.
 * - À venir : les rendez-vous des 30 prochains jours, groupés par jour, chaque jour en frise
 *   (`TimelineList`) avec son en-tête : le jour, le nombre de rendez-vous et ce qu'il rapporte.
 *   C'est la liste chronologique que l'agenda ne donne qu'un jour à la fois.
 *
 * Les deux panneaux restent MONTÉS (l'inactif masqué) : changer d'onglet ne recharge rien et ne
 * perd pas la position. On ouvre « À valider » quand une demande attend, sinon « À venir ».
 * Un rendez-vous s'ouvre en FENÊTRE (`BookingPeekSheet`), comme sur l'accueil et dans l'agenda.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { CalendarCheck2, Check, Clock, Inbox, Plus } from 'lucide-react';
import { useProBookings, useProPendingBookings, useSeenOnDisplay } from '@salondz/api-client';
import { addDaysToKey, formatDA, formatLocale, formatPrix, formatTimeDZ, relativeDayLabelDZ, toLocalDateKey } from '@salondz/constants';
import { ErrorMessage } from '@/components/ErrorMessage';
import { RefuseRequestSheet, type RefusedRequest } from '@/components/RefuseRequestSheet';
import { BookingPeekSheet } from '@/components/BookingPeekSheet';
import { RequestCard } from '@/components/ProBookingCards';
import { Button, EmptyState, I, Skeleton } from '@/components/ui';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { t } from '@/i18n';

/** Fenêtre de la liste « à venir » : au-delà, l'agenda mois prend le relais. */
const HORIZON_DAYS = 30;
const localKey = (iso: string) => toLocalDateKey(new Date(iso));

type Tab = 'pending' | 'upcoming';

export function Requests() {
  const navigate = useNavigate();
  const pending = useProPendingBookings();
  const today = toLocalDateKey();
  const next = useProBookings({ from: today, to: addDaysToKey(today, HORIZON_DAYS), limit: 100 });
  const [refusing, setRefusing] = useState<RefusedRequest | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const items = pending.data?.items ?? [];
  // Choisi par la personne ; sinon « À valider » tant qu'une demande attend.
  const [chosen, setChosen] = useState<Tab | null>(null);
  const tab: Tab = chosen ?? (items.length ? 'pending' : 'upcoming');

  // Demandes rangées par ce qu'elles attendent.
  const verifier = items.filter((b) => b.depositStatus === 'submitted');
  const attente = items.filter((b) => b.depositStatus === 'awaiting' || b.depositStatus === 'rejected');
  const aConfirmer = items.filter((b) => !verifier.includes(b) && !attente.includes(b));
  const groupes = (
    [
      { key: 'verify', titre: t('Reçu à vérifier'), list: verifier },
      { key: 'confirm', titre: t('À confirmer'), list: aConfirmer },
      { key: 'awaiting', titre: t('Versement attendu'), list: attente },
    ] as const
  ).filter((g) => g.list.length > 0);
  const titres = groupes.length > 1 || groupes.some((g) => g.key !== 'confirm');

  // À venir = ce qui n'est pas terminé, hors annulés et hors demandes (elles ont leur onglet).
  const now = Date.now();
  const upcoming = (next.data?.items ?? [])
    .filter(
      (b) =>
        (b.status === 'confirmed' || b.status === 'pending') &&
        new Date(b.endsAt).getTime() > now &&
        !items.some((p) => p.id === b.id),
    )
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const days: [string, typeof upcoming][] = [];
  for (const b of upcoming) {
    const key = localKey(b.startsAt);
    const last = days[days.length - 1];
    if (last && last[0] === key) last[1].push(b);
    else days.push([key, [b]]);
  }

  // La liste affichée vaut lecture : demandes et rendez-vous à venir sont marqués vus, et les
  // pastilles « Réservations » et « Agenda » baissent sans ouvrir chaque fiche.
  useSeenOnDisplay(
    [...items, ...upcoming].map((b) => b.id),
    !pending.isFetching && !next.isFetching,
  );

  const dateOf = (key: string) =>
    new Intl.DateTimeFormat(formatLocale(), { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
      new Date(`${key}T12:00:00Z`),
    );

  return (
    <Screen bottom={NAV_PAD} gap={0} className="dmx rfx">
      {/* MAQUETTE VALIDÉE (17 déc. 2026, `maquettes/demandes/`) : titre Lora à gauche, onglets
          soulignés, cartes de l'accueil. Nouveau rendez-vous : le « + » de la barre du bas. */}
      <div className="mpg-hd">
        <h1>{t('Demandes')}</h1>
      </div>

      <div className="rvp-seg dmx-seg" role="tablist" aria-label={t('Demandes')}>
        {(
          [
            ['pending', t('À valider'), items.length],
            ['upcoming', t('À venir'), upcoming.length],
          ] as const
        ).map(([value, label, count]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={tab === value ? 'on' : ''}
            onClick={() => setChosen(value)}
          >
            {label}
            {count > 0 && <em className={value === 'pending' ? 'p' : ''}>{count}</em>}
          </button>
        ))}
      </div>

      {/* ------------------------------------------------------------ À valider */}
      <div className={`rsv-panel flex flex-col ${tab === 'pending' ? '' : 'hidden'}`}>
        {pending.isPending && <Skeleton className="h-[8rem] w-full !rounded-[var(--radius-card)]" />}
        {pending.isError && <ErrorMessage error={pending.error} retry={() => pending.refetch()} />}
        {/* Trois familles, dans l'ordre de ce que le pro doit faire (2 déc. 2026, demande du
            propriétaire) : un reçu à vérifier, une demande à confirmer, puis ce qui attend encore
            le versement de la cliente. Les titres n'apparaissent que s'il y a plus d'une famille
            ou du versement en jeu. */}
        {groupes.map((g, gi) => (
          <section key={g.key} className="rq-grp" aria-label={g.titre}>
            {titres && (
              <div className="a7-h dmx-h">
                <h2>{g.titre}</h2>
                <span>{g.list.length}</span>
              </div>
            )}
            {g.list.map((b, i) => (
              <RequestCard
                key={b.id}
                b={b}
                today={today}
                showDeposit={g.key === 'confirm' || b.depositStatus === 'rejected'}
                hint={gi === 0 && i === 0}
                onOpen={setPeek}
                onRefuse={setRefusing}
              />
            ))}
          </section>
        ))}
        {pending.data && !items.length && (
          <EmptyState
            icon={CalendarCheck2}
            title={t('Tout est traité')}
            description={t('Les nouvelles demandes de vos clients apparaîtront ici.')}
          />
        )}
      </div>

      {/* ------------------------------------------------------------ À venir */}
      <div className={`rsv-panel flex flex-col ${tab === 'upcoming' ? '' : 'hidden'}`}>
        {next.isPending && <Skeleton className="h-[10rem] w-full !rounded-[var(--radius-card)]" />}
        {next.isError && <ErrorMessage error={next.error} retry={() => next.refetch()} />}
        {days.map(([key, list]) => {
          const total = list.reduce((a, b) => a + b.priceDa, 0);
          return (
            <section key={key} className="flex flex-col" aria-label={relativeDayLabelDZ(key, today)}>
              <div className="a7-h dmx-h">
                <h2>
                  {relativeDayLabelDZ(key, today)}
                  {/* « Aujourd'hui » et « Demain » ne disent pas la date : on l'ajoute. */}
                  {(key === today || key === addDaysToKey(today, 1)) && <small>{dateOf(key)}</small>}
                </h2>
                <span dir="ltr">
                  {t('{n} rdv', { n: list.length })} · {formatDA(total)}
                </span>
              </div>
              <div className="mpg-card dmx-l">
                {list.map((b) => (
                  <button key={b.id} type="button" className="dmx-u" onClick={() => setPeek(b.id)}>
                    <span className="dmx-tb sm" dir="ltr">
                      <b>{formatTimeDZ(b.startsAt)}</b>
                      <small>{formatTimeDZ(b.endsAt)}</small>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="dmx-n">{b.clientName}</span>
                      <span className="dmx-s">
                        <i className={b.status === 'confirmed' ? 'ok' : 'p'} aria-hidden>
                          <I icon={b.status === 'confirmed' ? Check : Clock} size={11} strokeWidth={3} />
                        </i>
                        {b.serviceName}
                      </span>
                    </span>
                    <b className="dmx-pr" dir="ltr">
                      {formatPrix(b.priceDa, b.priceFrom)}
                    </b>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
        {next.data && !days.length && (
          <EmptyState
            icon={Inbox}
            title={t('Aucun rendez-vous à venir')}
            description={t('Les rendez-vous des 30 prochains jours apparaîtront ici.')}
            action={
              <Button onClick={() => navigate('/pro/rendez-vous/nouveau')}>
                <I icon={Plus} size={18} /> {t('Nouveau rendez-vous')}
              </Button>
            }
          />
        )}
      </div>

      {peek && <BookingPeekSheet id={peek} onClose={() => setPeek(null)} />}
      {refusing && <RefuseRequestSheet request={refusing} onClose={() => setRefusing(null)} />}
    </Screen>
  );
}
