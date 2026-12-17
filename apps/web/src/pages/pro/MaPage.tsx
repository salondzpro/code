/**
 * MA PAGE — CE QUE SALON DZ VOUS RAPPORTE (13 nov. 2026 ; refaite le 17 déc. 2026 d'après la maquette
 * validée `public/maquettes/ma-page/`, vocabulaire de l'accueil pro : Lora, cartes blanches, verre foncé).
 *
 *   1. En-tête : retour, titre Lora à gauche, Aperçu et Partager en ronds.
 *   2. « Salon DZ vous a apporté » : montant en grand, pastilles, part de Salon DZ en une barre empilée.
 *   3. Votre page : visites, réservations, taux, puis la courbe des visites jour par jour.
 *   4. D'où viennent vos clientes : provenances classées par montant, logos officiels.
 *
 * Données : `GET /pro/page-stats` (compteur anonyme de visites + réservations en ligne par provenance).
 * Le réseau, jamais la personne : aucune donnée personnelle n'est suivie.
 */
import { useState } from 'react';
import { CalendarCheck, Link2, Lock, QrCode, UserPlus } from 'lucide-react';
import { useProPageStats, useProSalon } from '@salondz/api-client';
import { addDaysToKey, formatDA, toLocalDateKey } from '@salondz/constants';
import type { BookingOrigin, ProPageStats } from '@salondz/types';
import { InstagramLogo, SnapchatLogo } from '@/components/BrandIcons';
import { BackButton, I, IconButton, Segmented, Skeleton } from '@/components/ui';
import { Wordmark } from '@/components/Wordmark';
import { ICONE } from '@/lib/actionIcons';
import { env } from '@/lib/env';
import { openExternal } from '@/lib/openExternal';
import { ShareSheet } from './Link';
import { usePublicUrl } from '@/lib/publicLinks';
import { ErrorMessage } from '@/components/ErrorMessage';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { LOCALES, getLocale, t } from '@/i18n';

type Periode = '7' | '30' | '90';
type Chiffres = { bookings: number; newClients: number; revenueDa: number };

const NOMS: Record<BookingOrigin, string> = {
  marketplace: 'Trouvé sur Salon DZ',
  instagram: 'Instagram',
  link: 'Votre lien',
  qr: 'Code QR',
  snapchat: 'Snapchat',
};
const ORDRE = Object.keys(NOMS) as BookingOrigin[];
/** Couleurs de la barre empilée : olive = Salon DZ, puis l'encre et des gris (la couleur ne dit que « Salon DZ »). */
const TEINTES = ['var(--color-ok)', 'var(--color-text)', 'var(--color-muted)', '#b5b3ad', '#d9d9de'];

function LogoCanal({ k }: { k: BookingOrigin }) {
  if (k === 'instagram') return <InstagramLogo size={20} />;
  if (k === 'snapchat') return <SnapchatLogo size={20} />;
  if (k === 'marketplace') return <Wordmark forme="symbole" size={0.3} light />;
  return <I icon={k === 'qr' ? QrCode : Link2} size={18} />;
}

/** Points de la courbe : un par jour (7 et 30 jours), un par semaine sur 3 mois. */
function points(byDay: ProPageStats['byDay'], periode: Periode) {
  const intl = LOCALES.find((l) => l.value === getLocale())?.intl ?? 'fr-FR';
  const jour = (d: string) => new Date(`${d}T12:00:00`);
  if (periode === '90') {
    const sem: { v: number; lab: string }[] = [];
    for (let i = byDay.length; i > 0; i -= 7) {
      const tr = byDay.slice(Math.max(0, i - 7), i);
      const d = jour(tr[0]!.date);
      sem.unshift({ v: tr.reduce((s, x) => s + x.views, 0), lab: d.getDate() <= 7 ? d.toLocaleDateString(intl, { month: 'short' }) : '' });
    }
    return sem;
  }
  return byDay.map((x, i) => {
    const d = jour(x.date);
    const der = i === byDay.length - 1;
    const lab = der
      ? t('Auj.')
      : periode === '7'
        ? d.toLocaleDateString(intl, { weekday: 'short' })
        : (byDay.length - 1 - i) % 7 === 0
          ? String(d.getDate())
          : '';
    return { v: x.views, lab };
  });
}

function Courbe({ pts }: { pts: { v: number; lab: string }[] }) {
  const W = 326;
  const H = 104;
  const n = pts.length;
  const max = Math.max(1, ...pts.map((p) => p.v)) * 1.12;
  const xy = pts.map((p, i) => [n > 1 ? (i / (n - 1)) * W : W, H - (p.v / max) * H] as const);
  let d = `M${xy[0]![0]},${xy[0]![1]}`;
  for (let i = 1; i < n; i++) {
    const [x0, y0] = xy[i - 1]!;
    const [x1, y1] = xy[i]!;
    const cx = (x0 + x1) / 2;
    d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
  }
  const [lx, ly] = xy[n - 1]!;
  const der = pts[n - 1]!.v;
  return (
    <div className="mpg-chart">
      <div className="mpg-plot">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
          {[0.33, 0.66].map((k) => (
            <line key={k} className="mpg-gd" x1="0" x2={W} y1={H * k} y2={H * k} vectorEffect="non-scaling-stroke" />
          ))}
          <path className="mpg-ar" d={`${d} L${W},${H} L0,${H} Z`} />
          <path className="mpg-ln" d={d} pathLength={1} vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="mpg-pt" style={{ left: `${(lx / W) * 100}%`, top: `${(ly / H) * 100}%` }} aria-hidden />
        <span className="mpg-tip" style={{ left: `${(lx / W) * 100}%`, top: `${(ly / H) * 100}%` }}>
          {t(der === 1 ? '{n} visite' : '{n} visites', { n: der })}
        </span>
      </div>
      <div className="mpg-days" aria-hidden>
        {pts.map((p, i) => (
          <span key={i} className={i === n - 1 ? 'on' : ''}>
            {p.lab}
          </span>
        ))}
      </div>
    </div>
  );
}

export function MaPage() {
  const salon = useProSalon().data?.salon ?? null;
  const [periode, setPeriode] = useState<Periode>('7');
  const to = toLocalDateKey();
  const from = addDaysToKey(to, -(Number(periode) - 1));
  const stats = useProPageStats(from, to, !!salon);
  const s = stats.data;
  const [partage, setPartage] = useState(false);
  const { url, short } = usePublicUrl(salon?.slug ?? '');

  const vide: Chiffres = { bookings: 0, newClients: 0, revenueDa: 0 };
  const o = (k: BookingOrigin): Chiffres => s?.origins?.[k] ?? vide;
  const mp = o('marketplace');
  const total = ORDRE.reduce((n, k) => n + o(k).bookings, 0);
  const part = total ? Math.round((mp.bookings / total) * 100) : 0;
  const taux = s && s.total ? Math.round((s.bookings / s.total) * 1000) / 10 : 0;
  // Provenances classées par montant, puis par réservations ; la barre empilée garde Salon DZ en tête.
  const classees = [...ORDRE].sort((a, b) => o(b).revenueDa - o(a).revenueDa || o(b).bookings - o(a).bookings);
  const pile = ['marketplace' as BookingOrigin, ...classees.filter((k) => k !== 'marketplace')];
  const maxDa = Math.max(1, ...ORDRE.map((k) => o(k).revenueDa));
  const nb = (n: number, un: string, plus: string) => t(n === 1 ? un : plus, { n });

  return (
    <Screen bottom={NAV_PAD} gap={0} className="rfx">
      <div className="mpg-hd">
        <BackButton to="/pro" />
        <h1>{t('Ma page')}</h1>
        {salon && (
          <>
            <IconButton aria-label={t('Aperçu')} onClick={() => void openExternal(`${env.siteUrl}/s/${salon.slug}`)}>
              <I icon={ICONE.apercu} size={20} />
            </IconButton>
            <IconButton ink aria-label={t('Partager')} onClick={() => setPartage(true)}>
              <I icon={ICONE.partager} size={19} />
            </IconButton>
          </>
        )}
      </div>
      {partage && salon && (
        <ShareSheet name={salon.name} url={url} short={short} logo={salon.logoUrl} onClose={() => setPartage(false)} />
      )}
      <div className="mpg-seg">
        <Segmented<Periode>
          label={t('Période')}
          value={periode}
          onChange={setPeriode}
          options={[
            { value: '7', label: t('7 jours') },
            { value: '30', label: t('30 jours') },
            { value: '90', label: t('3 mois') },
          ]}
        />
      </div>

      {stats.isError && <ErrorMessage error={stats.error} retry={() => stats.refetch()} />}
      {stats.isPending && <Skeleton className="mt-4 h-[14rem] w-full !rounded-[14px]" />}

      {s && (
        // `key` : tout se redessine (barres, courbe) quand la période change.
        <div key={periode} className="mpg">
          {/* 1. Ce que Salon DZ rapporte. */}
          <section className="mpg-card mpg-gain" aria-label={t('Salon DZ vous a apporté')}>
            <span className="mpg-k">
              <span className="mpg-s" aria-hidden>
                <Wordmark forme="symbole" size={0.24} light />
              </span>
              {t('Salon DZ vous a apporté')}
            </span>
            <b className="mpg-v" dir="ltr">
              {formatDA(mp.revenueDa)}
            </b>
            <span className="mpg-pills">
              <span className="ok">
                <I icon={CalendarCheck} size={15} />
                {nb(mp.bookings, '{n} réservation', '{n} réservations')}
              </span>
              <span>
                <I icon={UserPlus} size={15} />
                {nb(mp.newClients, '{n} nouvelle cliente', '{n} nouvelles clientes')}
              </span>
            </span>
            {total > 0 && (
              <div className="mpg-part">
                <span className="l">
                  {t('Part de vos réservations en ligne')}
                  <b>{part} %</b>
                </span>
                <span className="mpg-stack" aria-hidden>
                  {pile.map((k, i) =>
                    o(k).bookings ? <i key={k} style={{ flex: o(k).bookings, background: TEINTES[i], ['--i' as string]: i }} /> : null,
                  )}
                </span>
                <span className="mpg-leg" aria-hidden>
                  {pile.slice(0, 3).map((k, i) => (
                    <span key={k}>
                      <i style={{ background: TEINTES[i] }} />
                      {k === 'marketplace' ? 'Salon DZ' : t(NOMS[k])}
                    </span>
                  ))}
                  <span>
                    <i style={{ background: TEINTES[3] }} />
                    {t('Autres')}
                  </span>
                </span>
              </div>
            )}
          </section>

          {/* 2. Visites → réservations, et la courbe des visites. */}
          <div className="a7-h">
            <b>{t('Votre page')}</b>
          </div>
          <section className="mpg-card mpg-vis" aria-label={t('De la visite à la réservation')}>
            <div className="mpg-kp">
              <div>
                <b>{s.total}</b>
                <span>{t('visites')}</span>
              </div>
              <i />
              <div>
                <b>{s.bookings}</b>
                <span>{t('réservations')}</span>
              </div>
              <i />
              <div className="ok">
                <b dir="ltr">{String(taux).replace('.', ',')} %</b>
                <span>{t('réservent')}</span>
              </div>
            </div>
            {s.byDay.length > 1 && <Courbe pts={points(s.byDay, periode)} />}
          </section>

          {/* 3. Chaque provenance, ce qu'elle apporte. */}
          <div className="a7-h">
            <b>{t('D’où viennent vos clientes')}</b>
          </div>
          <section className="mpg-card mpg-src">
            {classees.map((k, i) => {
              const v = o(k);
              const visites = s.bySource[k] ?? 0;
              return (
                <div key={k} className={`mpg-row${v.bookings || visites ? '' : ' zero'}`}>
                  <span className={`ri${k === 'marketplace' ? ' s' : ''}`}>
                    <LogoCanal k={k} />
                  </span>
                  <span className="c">
                    <span className="tt">
                      <b>{t(NOMS[k])}</b>
                      <em dir="ltr">{formatDA(v.revenueDa)}</em>
                    </span>
                    <span className="br" aria-hidden>
                      <i
                        className={k === 'marketplace' ? 'sdz' : ''}
                        style={{ width: `${v.revenueDa ? Math.max(3, Math.round((v.revenueDa / maxDa) * 100)) : 0}%`, ['--i' as string]: i }}
                      />
                    </span>
                    <small>
                      {nb(visites, '{n} visite', '{n} visites')} · {nb(v.bookings, '{n} réservation', '{n} réservations')}
                      {v.newClients ? ` · ${nb(v.newClients, '{n} nouvelle', '{n} nouvelles')}` : ''}
                    </small>
                  </span>
                </div>
              );
            })}
          </section>
          <p className="mpg-prv">
            <I icon={Lock} size={13} />
            {t('Sans données personnelles')}
          </p>
        </div>
      )}
    </Screen>
  );
}
