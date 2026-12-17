/**
 * PRO-F 23 — Chiffre d'affaires, ouvert sur aujourd'hui. Pensé pour se lire d'un coup d'œil : un grand
 * montant, deux cases (encaissé, à encaisser), puis une ligne par prestation. Pas de pourcentage :
 * l'écart avec la période précédente se dit en dinars. Toucher une barre affiche ce jour-là.
 */
import { useState } from 'react';
import { CalendarCheck, Check, Clock, Download, TrendingDown, TrendingUp } from 'lucide-react';
import { useProStatsRange } from '@salondz/api-client';
import {
  DAY_LABELS_SHORT_FR,
  addDaysToKey,
  dayOfWeekFromKey,
  formatDA,
  toLocalDateKey,
  weekKeys,
} from '@salondz/constants';
import { BackButton, I, IconButton, Segmented, Skeleton } from '@/components/ui';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { ErrorMessage } from '@/components/ErrorMessage';
import { t } from '@/i18n';

type Period = 'day' | 'week' | 'month';
const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

function range(period: Period, today: string): { from: string; to: string; label: string } {
  if (period === 'day')
    return {
      from: today,
      to: today,
      label: `${Number(today.slice(8, 10))} ${t(MONTHS[Number(today.slice(5, 7)) - 1]!)}`,
    };
  if (period === 'week') {
    const days = weekKeys(today);
    const from = days[0]!;
    const to = days[6]!;
    const sameMonth = from.slice(0, 7) === to.slice(0, 7);
    return {
      from,
      to,
      label: `${Number(from.slice(8, 10))}${sameMonth ? '' : ` ${t(MONTHS[Number(from.slice(5, 7)) - 1]!)}`} – ${Number(to.slice(8, 10))} ${t(MONTHS[Number(to.slice(5, 7)) - 1]!)}`,
    };
  }
  const from = `${today.slice(0, 7)}-01`;
  const next =
    Number(today.slice(5, 7)) === 12
      ? `${Number(today.slice(0, 4)) + 1}-01-01`
      : `${today.slice(0, 4)}-${String(Number(today.slice(5, 7)) + 1).padStart(2, '0')}-01`;
  return {
    from,
    to: addDaysToKey(next, -1),
    label: `${t(MONTHS[Number(today.slice(5, 7)) - 1]!)} ${today.slice(0, 4)}`,
  };
}

export function Revenue() {
  const today = toLocalDateKey();
  const [period, setPeriod] = useState<Period>('day');
  const r = range(period, today);
  const stats = useProStatsRange(r.from, r.to);
  const prev = range(period, addDaysToKey(r.from, -1));
  const prevStats = useProStatsRange(prev.from, prev.to);
  const s = stats.data;
  // Écart en dinars avec la période précédente (rien à comparer si elle était vide).
  const diff = s && prevStats.data && prevStats.data.revenueDa > 0 ? s.revenueDa - prevStats.data.revenueDa : null;
  const prevLabel =
    period === 'day'
      ? t('vs hier')
      : period === 'week'
        ? t('vs sem. dernière')
        : t('vs mois dernier');
  const [picked, setPicked] = useState<string | null>(null);
  const max = Math.max(1, ...(s?.byDay.map((d) => d.revenueDa) ?? [1]));
  const exportCsv = () => {
    if (!s) return;
    const rows = [
      ['date', 'rendez-vous', 'chiffre_affaires_da'],
      ...s.byDay.map((d) => [d.date, String(d.bookings), String(d.revenueDa)]),
    ];
    const blob = new Blob([rows.map((x) => x.join(';')).join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `chiffre-affaires-${r.from}-${r.to}.csv`;
    a.click();
  };

  const shown = picked ? s?.byDay.find((x) => x.date === picked) : null;
  const count = shown ? shown.bookings : (s?.bookings ?? 0);
  const when = shown
    ? `${t(DAY_LABELS_SHORT_FR[dayOfWeekFromKey(shown.date)])} ${Number(shown.date.slice(8, 10))}`
    : period === 'day'
      ? null
      : r.label;

  const total = shown ? shown.revenueDa : (s?.revenueDa ?? 0);
  const services = [...(s?.byService ?? [])].sort((a, b) => b.revenueDa - a.revenueDa);
  const maxService = Math.max(1, ...services.map((x) => x.revenueDa));
  const jour = (d: string) =>
    period === 'week'
      ? t(DAY_LABELS_SHORT_FR[dayOfWeekFromKey(d)])
      : d === today ||
          (Number(d.slice(8, 10)) % 5 === 1 &&
            !(d.slice(0, 7) === today.slice(0, 7) && Math.abs(Number(d.slice(8, 10)) - Number(today.slice(8, 10))) < 3))
        ? String(Number(d.slice(8, 10)))
        : '';

  return (
    // Maquette validée `maquettes/ca-avis/` (17 déc. 2026) : montant en grand, barres par jour,
    // encaissé en une carte, prestations classées.
    <Screen bottom={NAV_PAD} gap={0} className="rfx">
      <div className="mpg-hd">
        <BackButton to="/pro" />
        <h1>{t("Chiffre d'affaires")}</h1>
        <IconButton aria-label={t('Exporter')} onClick={exportCsv}>
          <I icon={Download} size={19} />
        </IconButton>
      </div>
      <div className="mpg-seg">
        <Segmented
          label={t('Période')}
          value={period}
          onChange={(v) => {
            setPeriod(v);
            setPicked(null);
          }}
          options={[
            { value: 'day', label: t("Aujourd'hui") },
            { value: 'week', label: t('Semaine') },
            { value: 'month', label: t('Mois') },
          ]}
        />
      </div>

      {stats.isPending ? (
        <Skeleton className="mt-4 h-[14rem] w-full !rounded-[14px]" />
      ) : stats.isError ? (
        <ErrorMessage error={stats.error} retry={() => stats.refetch()} />
      ) : (
        <div key={period} className="mpg">
          <section className="mpg-card mpg-gain">
            <span className="rvn-k">{shown ? when : r.label}</span>
            <b className="mpg-v" dir="ltr">
              {formatDA(total)}
            </b>
            <span className="mpg-pills">
              <span>
                <I icon={CalendarCheck} size={15} />
                {count > 0 ? t('{n} rendez-vous', { n: count }) : t('Aucun rendez-vous')}
              </span>
              {!shown && diff != null && diff !== 0 && (
                <span className={diff > 0 ? 'ok' : 'no'}>
                  <I icon={diff > 0 ? TrendingUp : TrendingDown} size={15} />
                  <span dir="ltr">
                    {diff > 0 ? '+' : '−'}
                    {formatDA(Math.abs(diff))}
                  </span>
                  {prevLabel}
                </span>
              )}
            </span>
            {period !== 'day' && (
              <div className={`rvn-cols${period === 'month' ? ' mois' : ''}`}>
                {s!.byDay.map((d, i) => {
                  const h = Math.round(12 + (d.revenueDa / max) * 92);
                  return (
                    <button
                      type="button"
                      key={d.date}
                      className={`${d.date === today ? 'auj' : ''}${picked === d.date ? ' on' : ''}`}
                      style={{ ['--i' as string]: period === 'month' ? 0 : i }}
                      aria-pressed={picked === d.date}
                      aria-label={`${d.date} · ${formatDA(d.revenueDa)}`}
                      onClick={() => setPicked((x) => (x === d.date ? null : d.date))}
                    >
                      <span className="bar" style={{ height: h }}>
                        <i />
                      </span>
                      <small>{jour(d.date)}</small>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {s!.collectedDa + s!.remainingDa > 0 && (
            <section className="mpg-card rvn-enc">
              <span className="mpg-stack" aria-hidden>
                {s!.collectedDa > 0 && <i style={{ flex: s!.collectedDa, background: 'var(--color-ok)' }} />}
                {s!.remainingDa > 0 && <i style={{ flex: s!.remainingDa, background: '#d9d9de', ['--i' as string]: 1 }} />}
              </span>
              <div className="two">
                <div>
                  <span>
                    <em className="ok">
                      <I icon={Check} size={13} strokeWidth={3} />
                    </em>
                    {t('Encaissé')}
                  </span>
                  <b dir="ltr">{formatDA(s!.collectedDa)}</b>
                </div>
                <i />
                <div>
                  <span>
                    <em>
                      <I icon={Clock} size={13} />
                    </em>
                    {t('À encaisser')}
                  </span>
                  <b dir="ltr">{formatDA(s!.remainingDa)}</b>
                </div>
              </div>
            </section>
          )}

          {services.length > 0 && (
            <>
              <div className="a7-h">
                <b>{t('Par prestation')}</b>
              </div>
              <section className="mpg-card mpg-src">
                {services.map((x, i) => (
                  <div key={x.name} className="mpg-row">
                    <span className="rvn-rk">{i + 1}</span>
                    <span className="c">
                      <span className="tt">
                        <b>{x.name}</b>
                        <em dir="ltr">{formatDA(x.revenueDa)}</em>
                      </span>
                      <span className="br" aria-hidden>
                        <i style={{ width: `${Math.max(3, Math.round((x.revenueDa / maxService) * 100))}%`, ['--i' as string]: i }} />
                      </span>
                      <small>{t('{n} rendez-vous', { n: x.bookings })}</small>
                    </span>
                  </div>
                ))}
              </section>
            </>
          )}
        </div>
      )}
    </Screen>
  );
}
