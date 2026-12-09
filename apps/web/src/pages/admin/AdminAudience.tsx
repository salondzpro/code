/**
 * Administration — STATISTIQUES DE VISITE (8 déc. 2026, demande du propriétaire : « comprendre les
 * flux, où les clients abandonnent, ce qui favorise et défavorise »). Mesure anonyme du site et des
 * applications (`lib/audience.ts`, `GET /v1/admin/audience`, migration 0072).
 *
 * Ordre de lecture : les chiffres de la période, ce qui favorise / freine (constats calculés par le
 * serveur), le parcours de réservation et celui des pros (où l'on perd du monde), les pages où l'on
 * part, les pages les plus vues, puis les provenances, appareils, langues et applications.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { useApi, type AudienceStats } from '@salondz/api-client';
import { Screen } from '@/components/AppFrame';
import { ErrorMessage } from '@/components/ErrorMessage';
import { I, Segmented, Skeleton } from '@/components/ui';
import { t } from '@/i18n';
import { nomPage } from './audienceNoms';


const DIM: Record<string, string> = { src: 'Provenance', device: 'Appareil', lang: 'Langue', app: 'Application', entree: 'Page d’arrivée', page: 'Page' };
const VAL: Record<string, string> = {
  direct: 'Accès direct',
  appli: 'Depuis l’application',
  site: 'Autre site',
  moteur: 'Autre moteur',
  mobile: 'Téléphone',
  tablette: 'Tablette',
  ordinateur: 'Ordinateur',
  fr: 'Français',
  ar: 'Arabe',
  en: 'Anglais',
  client: 'Appli Salon DZ',
  pro: 'Appli Salon DZ Pro',
};
const nomVal = (dim: string, v: string) =>
  dim === 'entree' || dim === 'page' ? nomPage(v) : dim === 'app' && v === 'site' ? 'Site web' : (VAL[v] ?? v.charAt(0).toUpperCase() + v.slice(1));

const pct = (x: number) => `${(x * 100).toLocaleString('fr-FR', { maximumFractionDigits: x < 0.1 ? 1 : 0 })} %`;
const nb = (x: number) => x.toLocaleString('fr-FR');
const duree = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`;
};

function Chiffre({ valeur, libelle }: { valeur: string; libelle: string }) {
  return (
    <div className="crd !gap-0 !py-3">
      <span className="block text-[1.714rem] font-semibold leading-tight tracking-[-0.6px]">{valeur}</span>
      <span className="block text-[0.857rem] text-muted">{libelle}</span>
    </div>
  );
}

/** Un parcours : chaque étape, sa part des visites et la perte depuis l'étape précédente. */
function Parcours({ etapes }: { etapes: { nom: string; n: number }[] }) {
  const base = etapes[0]?.n ?? 0;
  // La plus grosse perte relative est signalée (au moins 10 personnes à l'étape précédente).
  let pire = -1;
  let pireTaux = 0;
  etapes.forEach((e, i) => {
    if (i === 0) return;
    const prec = etapes[i - 1]!.n;
    const perte = prec > 0 ? 1 - e.n / prec : 0;
    if (prec >= 10 && perte > pireTaux) {
      pire = i;
      pireTaux = perte;
    }
  });
  return (
    <div className="crd !gap-0 !py-1">
      {etapes.map((e, i) => {
        const prec = i > 0 ? etapes[i - 1]!.n : 0;
        const part = base > 0 ? e.n / base : 0;
        const perte = i > 0 && prec > 0 ? 1 - e.n / prec : 0;
        return (
          <div key={e.nom} className="li !block">
            <div className="flex items-baseline justify-between gap-3">
              <span>{t(e.nom)}</span>
              <b>
                {nb(e.n)} <span className="font-normal text-muted">{pct(part)}</span>
              </b>
            </div>
            <div className="mt-1.5 h-[6px] w-full overflow-hidden rounded-full bg-[var(--color-fill)]">
              <div className="h-full rounded-full bg-[var(--color-ink)]" style={{ width: `${Math.max(part * 100, e.n > 0 ? 1 : 0)}%` }} />
            </div>
            {i > 0 && prec > 0 && (
              <p className={`mt-1 text-[0.857rem] ${i === pire ? 'font-semibold text-danger' : 'text-muted'}`}>
                {i === pire
                  ? t('Plus grosse perte : {p} partent ici', { p: pct(perte) })
                  : t('{p} passent depuis l’étape d’avant', { p: pct(1 - perte) })}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Sessions par jour : une barre par jour, la part qui a réservé en plus foncé. */
function Jours({ jours }: { jours: AudienceStats['jours'] }) {
  const max = Math.max(1, ...jours.map((j) => j.sessions));
  if (!jours.length) return null;
  return (
    <div className="crd">
      <div className="flex h-[120px] items-end gap-[3px]" role="img" aria-label={t('Visites par jour')}>
        {jours.map((j) => (
          <div key={j.jour} className="flex h-full flex-1 flex-col justify-end" title={`${j.jour} · ${j.sessions} visites · ${j.reservations} réservations`}>
            <div className="flex w-full flex-col justify-end overflow-hidden rounded-t-[3px] bg-[var(--color-line-strong)]" style={{ height: `${(j.sessions / max) * 100}%` }}>
              <div className="w-full bg-[var(--color-ink)]" style={{ height: `${j.sessions ? (j.reservations / j.sessions) * 100 : 0}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="flex justify-between text-[0.786rem] text-muted" dir="ltr">
        <span>{jours[0]!.jour.slice(5).split('-').reverse().join('/')}</span>
        <span>{jours[jours.length - 1]!.jour.slice(5).split('-').reverse().join('/')}</span>
      </div>
    </div>
  );
}

function Tableau({ titre, dim, s }: { titre: string; dim: string; s: AudienceStats['segments'] }) {
  const lignes = s.filter((x) => x.dim === dim).sort((a, b) => b.sessions - a.sessions);
  if (!lignes.length) return null;
  return (
    <>
      <span className="h3">{t(titre)}</span>
      <div className="crd !gap-0 !py-1">
        {lignes.slice(0, 12).map((l) => (
          <div key={l.val} className="li">
            <span className="min-w-0 truncate">{nomVal(dim, l.val)}</span>
            <b className="whitespace-nowrap">
              {nb(l.sessions)}{' '}
              <span className="font-normal text-muted">
                · {pct(l.sessions ? l.reservations / l.sessions : 0)} {t('réservent')} · {pct(l.sessions ? l.rebonds / l.sessions : 0)} {t('rebond')}
              </span>
            </b>
          </div>
        ))}
      </div>
    </>
  );
}

export function AdminAudience() {
  const { api } = useApi();
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ['admin', 'audience', days], queryFn: () => api.admin.audience(days), staleTime: 60_000 });

  return (
    <Screen gap={16} width="page">
      <h1 className="h1">{t('Statistiques')}</h1>
      <Segmented
        value={String(days)}
        onChange={(v) => setDays(Number(v))}
        label={t('Période')}
        options={[
          { value: '1', label: t('24 h') },
          { value: '7', label: t('7 jours') },
          { value: '30', label: t('30 jours') },
          { value: '90', label: t('90 jours') },
        ]}
      />
      {q.isError ? (
        <ErrorMessage error={q.error} retry={() => void q.refetch()} />
      ) : q.isPending ? (
        <>
          <Skeleton className="h-[5rem] w-full !rounded-[var(--radius-card)]" />
          <Skeleton className="h-[12rem] w-full !rounded-[var(--radius-card)]" />
        </>
      ) : (
        <Contenu s={q.data} />
      )}
    </Screen>
  );
}

function Contenu({ s }: { s: AudienceStats }) {
  const tot = s.total;
  if (tot.sessions === 0) return <p className="p">{t('Aucune visite mesurée sur cette période. La mesure a commencé le 8 décembre 2026.')}</p>;
  const plus = s.constats.filter((c) => c.sens === 'plus');
  const moins = s.constats.filter((c) => c.sens === 'moins');
  const phrase = (c: AudienceStats['constats'][number]) =>
    c.mesure === 'reservation'
      ? t('{v} réservent (moyenne {m})', { v: pct(c.valeur), m: pct(c.moyenne) })
      : c.mesure === 'rebond'
        ? t('{v} repartent sans rien voir d’autre (moyenne {m})', { v: pct(c.valeur), m: pct(c.moyenne) })
        : t('{v} quittent Salon DZ sur cette page (moyenne {m})', { v: pct(c.valeur), m: pct(c.moyenne) });
  const sorties = s.pages.filter((p) => p.sessions >= 5).sort((a, b) => b.tauxSortie - a.tauxSortie).slice(0, 10);

  return (
    <>
      <div className="gr four grid grid-cols-2 gap-1.5">
        <Chiffre valeur={nb(tot.visiteurs)} libelle={t('visiteurs')} />
        <Chiffre valeur={nb(tot.sessions)} libelle={t('visites')} />
        <Chiffre valeur={nb(tot.reservations)} libelle={t('réservations · {p} des visites', { p: pct(tot.tauxReservation) })} />
        <Chiffre valeur={pct(tot.tauxRebond)} libelle={t('repartent après une page')} />
        <Chiffre valeur={tot.pagesParSession.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} libelle={t('pages par visite')} />
        <Chiffre valeur={duree(tot.dureeMoyMs)} libelle={t('temps moyen par visite')} />
      </div>

      <Jours jours={s.jours} />

      <span className="h3">{t('Ce qui favorise')}</span>
      {plus.length ? (
        <div className="crd !gap-0 !py-1">
          {plus.slice(0, 8).map((c) => (
            <div key={`${c.dim}${c.val}${c.mesure}`} className="li !items-start">
              <I icon={TrendingUp} size={18} className="mt-0.5 shrink-0 text-ok-fg" />
              <span className="min-w-0 flex-1">
                <b className="font-medium">
                  {t(DIM[c.dim] ?? c.dim)} : {nomVal(c.dim, c.val)}
                </b>
                <small className="block text-muted">
                  {phrase(c)} · {t('{n} visites', { n: nb(c.sessions) })}
                </small>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="p text-muted">{t('Pas encore assez de visites pour un constat fiable.')}</p>
      )}

      <span className="h3">{t('Ce qui freine')}</span>
      {moins.length ? (
        <div className="crd !gap-0 !py-1">
          {moins.slice(0, 8).map((c) => (
            <div key={`${c.dim}${c.val}${c.mesure}`} className="li !items-start">
              <I icon={TrendingDown} size={18} className="mt-0.5 shrink-0 text-danger" />
              <span className="min-w-0 flex-1">
                <b className="font-medium">
                  {t(DIM[c.dim] ?? c.dim)} : {nomVal(c.dim, c.val)}
                </b>
                <small className="block text-muted">
                  {phrase(c)} · {t('{n} visites', { n: nb(c.sessions) })}
                </small>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="p text-muted">{t('Pas encore assez de visites pour un constat fiable.')}</p>
      )}

      <span className="h3">{t('Parcours de réservation')}</span>
      <Parcours
        etapes={[
          { nom: 'Visites', n: s.tunnelClient.visite },
          { nom: 'Page d’un salon', n: s.tunnelClient.salon },
          { nom: 'Choix de la prestation', n: s.tunnelClient.prestation },
          { nom: 'Choix de l’heure', n: s.tunnelClient.quand },
          { nom: 'Confirmation', n: s.tunnelClient.confirmer },
          { nom: 'Rendez-vous pris', n: s.tunnelClient.reserve },
        ]}
      />

      <TunnelPros s={s} />

      <span className="h3">{t('Où ils partent')}</span>
      <div className="crd !gap-0 !py-1">
        {sorties.length ? (
          sorties.map((p) => (
            <div key={p.page} className="li">
              <span className="min-w-0 truncate">{nomPage(p.page)}</span>
              <b className="whitespace-nowrap">
                {pct(p.tauxSortie)} <span className="font-normal text-muted">· {t('{n} visites', { n: nb(p.sessions) })}</span>
              </b>
            </div>
          ))
        ) : (
          <div className="li text-muted">{t('Pas encore assez de visites.')}</div>
        )}
      </div>

      <span className="h3">{t('Pages les plus vues')}</span>
      <div className="crd !gap-0 !py-1">
        {s.pages.slice(0, 15).map((p) => (
          <div key={p.page} className="li">
            <span className="min-w-0 truncate">{nomPage(p.page)}</span>
            <b className="whitespace-nowrap">
              {nb(p.vues)} <span className="font-normal text-muted">· {duree(p.dureeMoy)}</span>
            </b>
          </div>
        ))}
      </div>

      <Tableau titre="Provenance" dim="src" s={s.segments} />
      <Tableau titre="Page d’arrivée" dim="entree" s={s.segments} />
      <Tableau titre="Appareil" dim="device" s={s.segments} />
      <Tableau titre="Application" dim="app" s={s.segments} />
      <Tableau titre="Langue" dim="lang" s={s.segments} />
    </>
  );
}

/**
 * TUNNEL DES PROFESSIONNELS (migration 0075) : par VISITEUR, de la page salondz.com/app au salon en
 * ligne, filtrable par source (TikTok, Instagram…). Un passage vers le store n'est jamais un pro acquis.
 */
function TunnelPros({ s }: { s: AudienceStats }) {
  const [src, setSrc] = useState('');
  const sources = s.tunnelProSrc ?? [];
  const tp = (src && sources.find((x) => x.src === src)) || s.tunnelPro;
  return (
    <>
      <span className="h3">{t('Parcours des professionnels')}</span>
      {sources.length > 1 && (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Source')}>
          {[{ src: '', landing: s.tunnelPro.landing ?? 0 }, ...sources].map((x) => (
            <button
              key={x.src || 'tout'}
              type="button"
              role="radio"
              aria-checked={src === x.src}
              className={`chip${src === x.src ? ' chip-active' : ''}`}
              onClick={() => setSrc(x.src)}
            >
              {x.src ? nomSource(x.src) : t('Toutes')}
            </button>
          ))}
        </div>
      )}
      <Parcours
        etapes={[
          { nom: 'Page salondz.com/app', n: tp.landing ?? 0 },
          { nom: '« Rejoindre » touché', n: tp.cta ?? 0 },
          { nom: 'Inscription commencée', n: tp.creer },
          { nom: 'Compte créé', n: tp.inscrit },
          { nom: 'Salon créé', n: tp.salon },
          { nom: 'Salon en ligne (activé)', n: tp.actif ?? 0 },
        ]}
      />
      <p className="p text-muted">
        {t('Visiteurs uniques, chaque étape comptée une fois.')}{' '}
        {t('{n} passages vers les stores (pas des pros acquis) · {m} visites du site professionnel', {
          n: nb(tp.store ?? 0),
          m: nb(tp.site),
        })}
        {!!tp.appli && ` · ${t('{n} ont ouvert l’application après l’inscription', { n: nb(tp.appli) })}`}
        {!src && !!s.tunnelPro.connexions && ` · ${t('{n} connexions de pros déjà inscrits, hors parcours', { n: nb(s.tunnelPro.connexions) })}`}
      </p>
    </>
  );
}

const nomSource = (v: string) => ({ direct: 'Direct', site: 'Autres sites', appli: 'Application', qr: 'QR code' })[v] ?? v[0]!.toUpperCase() + v.slice(1);
