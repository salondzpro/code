/**
 * ADMINISTRATION — ACCUEIL (refonte du 13 déc. 2026, maquette validée par le propriétaire).
 *
 * Répond dans l'ordre à ce qui l'intéresse : (1) ce qu'il faut traiter maintenant, (2) les chiffres
 * des 30 derniers jours, (3) les dernières réservations prises et les nouveaux salons (remontés le
 * 23 déc. 2026), (4) la courbe — un chiffre touché change la courbe affichée, (5) où en sont les
 * rendez-vous et les offres. Salons masqués par la plateforme (vitrine, démonstration) : hors chiffres.
 * Tout vient de `GET /v1/admin/tableau` (vraies tables, rien d'estimé). Les visites ne sont plus
 * répétées ici : elles vivent dans Statistiques.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, BellOff, CalendarX2, Check, CheckCircle2, ChevronRight, Clock, Copy, EyeOff, Flag, Store, Wallet, X } from 'lucide-react';
import { useApi, type AdminTableau } from '@salondz/api-client';
import { BOOKING_STATUS_LABELS_FR, formatDA, formatDateShortDZ, formatTimeDZ, toLocalDateKey } from '@salondz/constants';
import { ErrorMessage } from '@/components/ErrorMessage';
import { I, Skeleton } from '@/components/ui';
import { t } from '@/i18n';

/** Un tic de cron de plus de deux heures veut dire que les rappels ne partent plus. */
const SEUIL_CRON_MS = 2 * 3_600_000;

type Mesure = 'reservations' | 'annulations' | 'inscriptions';

const nb = (n: number) => n.toLocaleString('fr-FR');
const jourCourt = (j: string) => formatDateShortDZ(`${j}T12:00:00Z`);

/** Pastille de statut : une icône qui dit le sens, jamais un point (règle 3 ter). */
export function StatutRdv({ statut }: { statut: string }) {
  const [cls, icone] =
    statut === 'completed'
      ? ['ok', Check]
      : statut === 'confirmed'
        ? ['up', Check]
        : statut === 'cancelled' || statut === 'no_show'
          ? ['no', X]
          : ['wait', Clock];
  const libelle = BOOKING_STATUS_LABELS_FR[statut as keyof typeof BOOKING_STATUS_LABELS_FR] ?? statut;
  return (
    <span className={`adx-st ${cls}`}>
      <I icon={icone} size={13} strokeWidth={2.2} />
      {t(libelle)}
    </span>
  );
}

function ATraiter({ d }: { d: AdminTableau }) {
  const tic = d.health.lastCronTick ? new Date(d.health.lastCronTick) : null;
  const cronOk = !!tic && Date.now() - tic.getTime() < SEUIL_CRON_MS;
  const items: { to: string; ton: string; icone: typeof Store; titre: string; texte: string }[] = [];
  if (!cronOk)
    items.push({ to: '/admin/sante', ton: 'no', icone: AlertTriangle, titre: t('Tâche automatique arrêtée'), texte: t('Rappels et expirations ne partent plus') });
  if (d.aTraiter.rdvNonVus > 0)
    items.push({ to: '/admin/rendez-vous?vue=non_vus', ton: 'no', icone: EyeOff, titre: d.aTraiter.rdvNonVus > 1 ? t('{n} réservations non vues', { n: d.aTraiter.rdvNonVus }) : t('Une réservation non vue'), texte: t('Le pro n’a pas ouvert, appelez-le') });
  for (const x of d.aTraiter.doublons)
    items.push({ to: `/admin/salons?q=${encodeURIComponent(x.telephone)}`, ton: 'no', icone: Copy, titre: t('Salon en double'), texte: x.noms.join(' · ') });
  if (d.aTraiter.prosSansNotif.length > 0)
    items.push({
      to: d.aTraiter.prosSansNotif.length > 1 ? '/admin/salons?activite=actifs' : `/admin/salons/${d.aTraiter.prosSansNotif[0]!.id}`,
      ton: 'wait',
      icone: BellOff,
      titre: d.aTraiter.prosSansNotif.length > 1 ? t('{n} pros sans notification', { n: d.aTraiter.prosSansNotif.length }) : t('Un pro sans notification'),
      texte: d.aTraiter.prosSansNotif.map((x) => x.name).join(' · '),
    });
  if (d.aTraiter.signalements > 0)
    items.push({ to: '/admin/signalements', ton: 'no', icone: Flag, titre: d.aTraiter.signalements > 1 ? t('{n} signalements d’avis', { n: d.aTraiter.signalements }) : t('Un signalement d’avis'), texte: t('À examiner') });
  if (d.last30.cancelRate >= 25)
    items.push({ to: '/admin/rendez-vous?vue=annules', ton: 'no', icone: CalendarX2, titre: t('{n} % d’annulations', { n: d.last30.cancelRate }), texte: t('Sur les 30 derniers jours') });
  for (const s of d.aTraiter.brouillonsActifs)
    items.push({ to: `/admin/salons/${s.id}`, ton: 'up', icone: EyeOff, titre: t('{nom} n’est pas publié', { nom: s.name }), texte: t('{n} rendez-vous sur 30 jours', { n: s.bookings30 }) });
  if (d.aTraiter.salonsSansRdv > 0)
    items.push({ to: '/admin/salons?activite=sans', ton: 'wait', icone: Store, titre: d.aTraiter.salonsSansRdv > 1 ? t('{n} salons sans rendez-vous', { n: d.aTraiter.salonsSansRdv }) : t('Un salon sans rendez-vous'), texte: t('Publiés, rien sur 30 jours') });
  if (d.aTraiter.paiementsEnAttente > 0)
    items.push({ to: '/admin/finances', ton: 'wait', icone: Wallet, titre: d.aTraiter.paiementsEnAttente > 1 ? t('{n} paiements en attente', { n: d.aTraiter.paiementsEnAttente }) : t('Un paiement en attente'), texte: t('Abonnements Chargily') });
  if (d.health.pendingOverdue > 0)
    items.push({ to: '/admin/rendez-vous?status=pending', ton: 'wait', icone: Clock, titre: d.health.pendingOverdue > 1 ? t('{n} demandes dépassées', { n: d.health.pendingOverdue }) : t('Une demande dépassée'), texte: t('Heure passée sans réponse du salon') });

  if (items.length === 0)
    return (
      <div className="adx-todo adx-todo-ok">
        <span className="adx-todo-i ok">
          <I icon={CheckCircle2} size={18} />
        </span>
        <span>
          <b>{t('Rien à traiter')}</b>
        </span>
      </div>
    );
  return (
    <div className="adx-todos">
      {items.map((x) => (
        <Link key={x.titre + x.texte} to={x.to} className="adx-todo">
          <span className={`adx-todo-i ${x.ton}`}>
            <I icon={x.icone} size={17} />
          </span>
          <span className="min-w-0">
            <b>{x.titre}</b>
            <span>{x.texte}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}

function Courbe({ d, mesure }: { d: AdminTableau; mesure: Mesure }) {
  const [survol, setSurvol] = useState<number | null>(null);
  const val = (p: AdminTableau['serie'][number]) =>
    mesure === 'reservations' ? p.reservations : mesure === 'annulations' ? p.annulations : p.clientes + p.pros;
  const valeurs = d.serie.map(val);
  const max = Math.max(1, ...valeurs);
  const total = valeurs.reduce((a, b) => a + b, 0);
  const pic = valeurs.indexOf(Math.max(...valeurs));
  const titre = mesure === 'reservations' ? t('Réservations créées') : mesure === 'annulations' ? t('Annulations') : t('Nouveaux comptes');
  const p = survol !== null ? d.serie[survol] : null;
  return (
    <section className="adx-card">
      <div className="adx-ch">
        <h2>{titre}</h2>
        <span className="adx-ch-s">
          {p
            ? mesure === 'inscriptions'
              ? t('{date} · {a} clientes, {b} pros', { date: jourCourt(p.jour), a: p.clientes, b: p.pros })
              : `${jourCourt(p.jour)} · ${val(p)}`
            : total
              ? t('{n} sur 30 jours · pic le {date}', { n: total, date: jourCourt(d.serie[pic]!.jour) })
              : t('Aucun sur 30 jours')}
        </span>
      </div>
      <div className="adx-bars" onMouseLeave={() => setSurvol(null)}>
        {d.serie.map((x, i) => (
          <button
            type="button"
            key={x.jour}
            className={`adx-bar${survol === i ? ' on' : ''}${mesure === 'annulations' ? ' no' : ''}`}
            style={{ height: `${Math.max((valeurs[i]! / max) * 100, 1.5)}%` }}
            onMouseEnter={() => setSurvol(i)}
            onFocus={() => setSurvol(i)}
            onClick={() => setSurvol(survol === i ? null : i)}
            aria-label={`${jourCourt(x.jour)} : ${valeurs[i]}`}
          />
        ))}
      </div>
      <div className="adx-xl" dir="ltr">
        {[0, 10, 20, 29].map((i) => (
          <span key={i}>{d.serie[i] ? jourCourt(d.serie[i]!.jour) : ''}</span>
        ))}
      </div>
    </section>
  );
}

function Repartition({ d }: { d: AdminTableau }) {
  const s = d.statuts30;
  const total = Object.values(s).reduce((a, b) => a + b, 0) || 1;
  const lignes: [string, number, string][] = [
    [t('Terminés'), s.completed ?? 0, 'var(--color-ok)'],
    [t('Confirmés ou en attente'), (s.confirmed ?? 0) + (s.pending ?? 0), 'var(--color-info)'],
    [t('Annulés'), s.cancelled ?? 0, 'var(--color-danger)'],
    [t('Absents'), s.no_show ?? 0, 'var(--color-ink)'],
  ];
  const o = d.offres;
  return (
    <section className="adx-card">
      <div className="adx-ch">
        <h2>{t('Rendez-vous sur 30 jours')}</h2>
      </div>
      <div className="adx-meters">
        {lignes.map(([l, n, c]) => (
          <div key={l}>
            <div className="adx-leg">
              <span>{l}</span>
              <b>
                {n} · {Math.round((n / total) * 100)} %
              </b>
            </div>
            <div className="adx-meter">
              <i style={{ width: `${(n / total) * 100}%`, background: c }} />
            </div>
          </div>
        ))}
      </div>
      <div className="adx-ch adx-ch-sep">
        <h2>{t('Offres des salons')}</h2>
        <Link to="/admin/abonnements" className="adx-lk">
          {t('Gérer')}
          <I icon={ChevronRight} size={15} className="rtl:-scale-x-100" />
        </Link>
      </div>
      <div className="adx-offres">
        <div>
          <b>{o.salon}</b>
          <span>{t('Max')}</span>
        </div>
        <div>
          <b>{o.pro}</b>
          <span>{t('Pro')}</span>
        </div>
        <div>
          <b>{o.free}</b>
          <span>{t('Gratuit')}</span>
        </div>
        <div>
          <b>{o.essai}</b>
          <span>{t('en essai')}</span>
        </div>
      </div>
    </section>
  );
}

export function AdminOverview() {
  const { api } = useApi();
  const q = useQuery({ queryKey: ['admin', 'tableau'], queryFn: () => api.admin.tableau(), staleTime: 60_000 });
  const [mesure, setMesure] = useState<Mesure>('reservations');

  if (q.isError)
    return (
      <div className="adx-page">
        <ErrorMessage error={q.error} retry={() => void q.refetch()} />
      </div>
    );
  if (q.isPending)
    return (
      <div className="adx-page">
        <Skeleton className="h-[4.5rem] w-full !rounded-[var(--radius-card)]" />
        <Skeleton className="h-[6rem] w-full !rounded-[var(--radius-card)]" />
        <Skeleton className="h-[14rem] w-full !rounded-[var(--radius-card)]" />
      </div>
    );

  const d = q.data;
  const inscrits = d.serie.reduce((a, p) => ({ c: a.c + p.clientes, p: a.p + p.pros }), { c: 0, p: 0 });
  const annules = d.serie.reduce((a, p) => a + p.annulations, 0);
  const date = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Algiers', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  const kpis: { cle?: Mesure; to?: string; l: string; v: string; s: string; ton?: string }[] = [
    { cle: 'reservations', l: t('Réservations'), v: nb(d.last30.bookings), s: t('{n} aujourd’hui', { n: d.today.bookings }) },
    { to: '/admin/finances', l: t('Montant terminé'), v: formatDA(d.last30.revenueDa), s: t('Réglé dans les salons') },
    { cle: 'annulations', l: t('Annulations'), v: `${d.last30.cancelRate} %`, s: t('{n} sur 30 jours', { n: annules }), ton: d.last30.cancelRate >= 25 ? 'no' : '' },
    { to: '/admin/salons', l: t('Salons publiés'), v: `${d.marketplace.salonsPublished} / ${d.marketplace.salons}`, s: t('{n} prestations', { n: d.marketplace.services }) },
    { cle: 'inscriptions', l: t('Nouveaux comptes'), v: nb(inscrits.c + inscrits.p), s: t('{a} clientes · {b} pros', { a: inscrits.c, b: inscrits.p }) },
  ];

  return (
    <div className="adx-page">
      <header className="adx-hd">
        <h1>{t('Aujourd’hui')}</h1>
        <span className="first-letter:uppercase">{date} · {t('30 derniers jours')}</span>
      </header>

      <ATraiter d={d} />

      <div className="adx-kpis">
        {kpis.map((k) => {
          const corps = (
            <>
              <span className="adx-kpi-l">{k.l}</span>
              <span className="adx-kpi-v" dir="ltr">
                {k.v}
              </span>
              <span className={`adx-kpi-s ${k.ton ?? ''}`}>{k.s}</span>
            </>
          );
          return k.cle ? (
            <button key={k.l} type="button" className={`adx-kpi${mesure === k.cle ? ' on' : ''}`} onClick={() => setMesure(k.cle!)}>
              {corps}
            </button>
          ) : (
            <Link key={k.l} to={k.to!} className="adx-kpi">
              {corps}
            </Link>
          );
        })}
      </div>

      <div className="adx-grid">
        <section className="adx-card">
          <div className="adx-ch">
            <h2>{t('Dernières réservations')}</h2>
            <Link to="/admin/rendez-vous" className="adx-lk">
              {t('Tout voir')}
              <I icon={ChevronRight} size={15} className="rtl:-scale-x-100" />
            </Link>
          </div>
          <div className="adx-rows">
            {d.derniersRdv.map((b) => (
              <Link key={b.id} to={`/admin/salons/${b.salonId}`} className="adx-row">
                <span className="min-w-0 flex-1">
                  <b>
                    {b.clientName} · {b.salonName}
                  </b>
                  <span>
                    {b.serviceName} · {formatDateShortDZ(b.startsAt)} {formatTimeDZ(b.startsAt)}
                  </span>
                </span>
                <StatutRdv statut={b.status} />
                {/* Quand elle a été prise : c'est ce qui range la liste. */}
                <span className="adx-num adx-mute" dir="ltr">
                  {toLocalDateKey(new Date(b.createdAt)) === toLocalDateKey() ? formatTimeDZ(b.createdAt) : formatDateShortDZ(b.createdAt)}
                </span>
              </Link>
            ))}
          </div>
        </section>
        <section className="adx-card">
          <div className="adx-ch">
            <h2>{t('Nouveaux salons')}</h2>
            <Link to="/admin/salons" className="adx-lk">
              {t('Tout voir')}
              <I icon={ChevronRight} size={15} className="rtl:-scale-x-100" />
            </Link>
          </div>
          <div className="adx-rows">
            {d.nouveauxSalons.map((s) => (
              <Link key={s.id} to={`/admin/salons/${s.id}`} className="adx-row">
                <span className="min-w-0 flex-1">
                  <b>{s.name}</b>
                  <span>
                    {s.city ?? '—'} · {formatDateShortDZ(s.createdAt)}
                  </span>
                </span>
                {s.isPublished ? (
                  <span className="adx-st ok">
                    <I icon={Check} size={13} strokeWidth={2.2} />
                    {t('En ligne')}
                  </span>
                ) : (
                  <span className="adx-st wait">
                    <I icon={EyeOff} size={13} />
                    {t('Brouillon')}
                  </span>
                )}
              </Link>
            ))}
          </div>
        </section>
      </div>

      <div className="adx-grid">
        <Courbe d={d} mesure={mesure} />
        <Repartition d={d} />
      </div>
    </div>
  );
}
