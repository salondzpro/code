/**
 * Administration — professionnels (refonte du 13 déc. 2026). Retrouver un salon en trois secondes
 * quand son propriétaire appelle — par le nom, la ville, le lien, le nom ou le numéro du propriétaire —
 * et voir d'un coup d'œil qui travaille et qui dort : VUES Tous / Actifs / Sans rendez-vous / Non
 * publiés, lisibles dans l'adresse (`?activite=`, `?status=`, `?wilaya=`, `?q=`) pour que la recherche
 * Ctrl K puisse y mener. Ordinateur : un tableau trié par colonne ; téléphone : des cartes.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowDown, ArrowUp, Check, ChevronRight, EyeOff, LogIn, Search, Snowflake, X } from 'lucide-react';
import { pagesItems, useAdminSalons, type AdminSalonRow } from '@salondz/api-client';
import { formatDA, formatDZPhone, formatDateShortDZ, wilayaName } from '@salondz/constants';
import { LoadMore } from '@/components/LoadMore';
import { ErrorMessage } from '@/components/ErrorMessage';
import { Avatar, Button, I, Skeleton } from '@/components/ui';
import { useEnterSalon } from './useEnterSalon';
import { AppliPastille } from './AppliPro';
import { t } from '@/i18n';

type Vue = 'tous' | 'actifs' | 'sans' | 'brouillons';
type Col = 'name' | 'city' | 'bookings30' | 'cancelled30' | 'revenue30' | 'servicesCount' | 'createdAt';

function Etat({ s }: { s: AdminSalonRow }) {
  if (s.suspendedAt)
    return (
      <span className="adx-st no">
        <I icon={s.suspensionLevel === 'hidden' ? EyeOff : Snowflake} size={13} />
        {s.suspensionLevel === 'hidden' ? t('Masqué') : t('Gelé')}
      </span>
    );
  return s.isPublished ? (
    <span className="adx-st ok">
      <I icon={Check} size={13} strokeWidth={2.2} />
      {t('En ligne')}
    </span>
  ) : (
    <span className="adx-st wait">
      <I icon={X} size={13} strokeWidth={2.2} />
      {t('Brouillon')}
    </span>
  );
}

export function AdminSalons() {
  const [params, setParams] = useSearchParams();
  const vue: Vue =
    params.get('activite') === 'actifs' ? 'actifs' : params.get('activite') === 'sans' ? 'sans' : params.get('status') === 'draft' ? 'brouillons' : 'tous';
  const wilaya = Number(params.get('wilaya')) || undefined;
  const [q, setQ] = useState(params.get('q') ?? '');
  const [needle, setNeedle] = useState(q);
  useEffect(() => {
    const h = window.setTimeout(() => setNeedle(q.trim()), 300);
    return () => window.clearTimeout(h);
  }, [q]);
  useEffect(() => {
    if (params.get('q') !== null) setQ(params.get('q') ?? '');
  }, [params]);
  const [tri, setTri] = useState<[Col, 1 | -1]>(['createdAt', -1]);

  const espace = useEnterSalon();
  const filtre = {
    q: needle || undefined,
    status: vue === 'brouillons' ? ('draft' as const) : undefined,
    activite: vue === 'actifs' ? ('actifs' as const) : vue === 'sans' ? ('sans' as const) : undefined,
    wilaya,
  };
  const liste = useAdminSalons(filtre);
  const brutes = pagesItems(liste.data);
  const total = liste.data?.pages[0]?.total ?? brutes.length;
  const rows = useMemo(() => {
    const [c, sens] = tri;
    return [...brutes].sort((a, b) => {
      const x = a[c] ?? '';
      const y = b[c] ?? '';
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'fr')) * sens;
    });
  }, [brutes, tri]);

  const choisir = (v: Vue) => {
    const p = new URLSearchParams(params);
    p.delete('activite');
    p.delete('status');
    if (v === 'actifs' || v === 'sans') p.set('activite', v);
    if (v === 'brouillons') p.set('status', 'draft');
    setParams(p, { replace: true });
  };
  const sansWilaya = () => {
    const p = new URLSearchParams(params);
    p.delete('wilaya');
    setParams(p, { replace: true });
  };
  const VUES: [Vue, string][] = [
    ['tous', t('Tous')],
    ['actifs', t('Actifs')],
    ['sans', t('Sans rendez-vous')],
    ['brouillons', t('Non publiés')],
  ];
  const Th = ({ c, children, num }: { c: Col; children: string; num?: boolean }) => (
    <th className={num ? 'num' : ''}>
      <button type="button" onClick={() => setTri([c, tri[0] === c ? (-tri[1] as 1 | -1) : -1])}>
        {children}
        {tri[0] === c && <I icon={tri[1] > 0 ? ArrowUp : ArrowDown} size={13} />}
      </button>
    </th>
  );

  return (
    <div className="adx-page">
      <header className="adx-hd">
        <h1>{t('Professionnels')}</h1>
        <span>{total > 1 ? t('{n} salons', { n: total }) : t('{n} salon', { n: total })}</span>
      </header>

      <section className="adx-card adx-table-card">
        <div className="adx-views" role="tablist">
          {VUES.map(([v, l]) => (
            <button key={v} type="button" role="tab" aria-selected={vue === v} className={`adx-view${vue === v ? ' on' : ''}`} onClick={() => choisir(v)}>
              {l}
            </button>
          ))}
        </div>
        <div className="adx-tb">
          <label className="adx-fin">
            <I icon={Search} size={17} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Salon, ville, lien, propriétaire, téléphone')} aria-label={t('Rechercher un professionnel')} />
          </label>
          {wilaya && (
            <button type="button" className="adx-chip" onClick={sansWilaya}>
              {t('Wilaya {n}', { n: wilaya })} · {wilayaName(wilaya)}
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
          </div>
        ) : rows.length === 0 ? (
          <p className="adx-vide">{t('Aucun professionnel ne correspond.')}</p>
        ) : (
          <>
            {/* Ordinateur : tableau trié */}
            <table className="adx-table">
              <thead>
                <tr>
                  <Th c="name">{t('Salon')}</Th>
                  <Th c="city">{t('Ville')}</Th>
                  <th>{t('État')}</th>
                  <th>{t('Application')}</th>
                  <Th c="bookings30" num>{t('RDV 30 j')}</Th>
                  <Th c="cancelled30" num>{t('Annulés')}</Th>
                  <Th c="revenue30" num>{t('Montant 30 j')}</Th>
                  <Th c="servicesCount" num>{t('Prestations')}</Th>
                  <Th c="createdAt" num>{t('Inscrit le')}</Th>
                  <th aria-label={t('Ouvrir son espace')} />
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <Link to={`/admin/salons/${s.id}`} className="adx-cell-main">
                        <b>{s.name}</b>
                        <span>{s.ownerName ?? '—'}{s.ownerPhone ? ` · ${formatDZPhone(s.ownerPhone)}` : ''}</span>
                      </Link>
                    </td>
                    <td>
                      <span className="adx-cell-main">
                        <b className="!font-normal">{s.city}</b>
                        <span>{wilayaName(s.wilayaCode)}</span>
                      </span>
                    </td>
                    <td>
                      <Etat s={s} />
                    </td>
                    <td>
                      <AppliPastille a={s.appli} />
                    </td>
                    <td className="num">{s.bookings30 || <span className="adx-zero">0</span>}</td>
                    <td className={`num ${s.cancelled30 ? 'adx-alerte' : ''}`}>{s.cancelled30 || <span className="adx-zero">0</span>}</td>
                    <td className="num" dir="ltr">{s.revenue30 ? formatDA(s.revenue30) : <span className="adx-zero">—</span>}</td>
                    <td className="num">{s.servicesCount}</td>
                    <td className="num adx-mute">{formatDateShortDZ(s.createdAt)}</td>
                    <td className="num">
                      <button type="button" className="adx-icbtn" title={t('Ouvrir son espace')} aria-label={t('Ouvrir son espace')} disabled={espace.pending} onClick={() => espace.enter({ id: s.id, name: s.name })}>
                        <I icon={LogIn} size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Téléphone : cartes */}
            <div className="adx-cards">
              {rows.map((s) => (
                <div key={s.id} className="adx-scard">
                  <Link to={`/admin/salons/${s.id}`} className="flex items-center gap-3">
                    <Avatar name={s.name} size={38} />
                    <span className="adx-cell-main min-w-0 flex-1">
                      <b className="truncate">{s.name}</b>
                      <span className="truncate">
                        {s.city} · {wilayaName(s.wilayaCode)}
                      </span>
                    </span>
                    <Etat s={s} />
                    <I icon={ChevronRight} size={17} className="shrink-0 text-disabled rtl:-scale-x-100" />
                  </Link>
                  <div className="adx-scard-kv">
                    <AppliPastille a={s.appli} />
                    <span>
                      <b>{s.bookings30}</b> {t('RDV 30 j')}
                    </span>
                    <span className={s.cancelled30 ? 'adx-alerte' : ''}>
                      <b>{s.cancelled30}</b> {t('annulés')}
                    </span>
                    <span dir="ltr">
                      <b>{formatDA(s.revenue30)}</b>
                    </span>
                  </div>
                  <Button variant="g" sm onClick={() => espace.enter({ id: s.id, name: s.name })} disabled={espace.pending}>
                    <I icon={LogIn} size={16} /> {espace.entering === s.id ? t('Ouverture…') : t('Ouvrir son espace')}
                  </Button>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
      {espace.error && <ErrorMessage error={espace.error} />}

      <LoadMore hasMore={liste.hasNextPage} loading={liste.isFetchingNextPage} onMore={() => void liste.fetchNextPage()} label={t('Voir plus de professionnels')} />
    </div>
  );
}
