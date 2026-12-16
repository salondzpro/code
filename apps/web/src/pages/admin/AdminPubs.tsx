/**
 * ADMINISTRATION — CAMPAGNES PUB (16 déc. 2026, demande du propriétaire, maquette validée).
 *
 * Une carte par campagne payante : visuel de la pub avec le logo du réseau, état, dépense contre
 * budget, chiffres du réseau (vues, personnes touchées, clics, coût par clic), puis ce que la campagne
 * a VRAIMENT amené chez nous (visites, pros inscrits, salons en ligne) et le coût de chacun.
 * « Voir la pub » ouvre la publication sur le réseau, « Gérer » le gestionnaire de pubs.
 * Données : `GET /v1/admin/pubs` (Zernio, 10 min de cache ; le bouton d'actualisation force).
 */
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, ExternalLink, Pause, Play, RefreshCw } from 'lucide-react';
import { useApi, type AdminCampagnePub } from '@salondz/api-client';
import { ErrorMessage } from '@/components/ErrorMessage';
import { FacebookLogo, InstagramLogo, SnapchatLogo, TikTokLogo } from '@/components/BrandIcons';
import { I, Segmented, Skeleton } from '@/components/ui';
import { t } from '@/i18n';

type Filtre = 'toutes' | 'en_cours' | 'terminees';

const NOM_RESEAU: Record<AdminCampagnePub['reseau'], string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  snapchat: 'Snapchat',
};
const GERER: Record<AdminCampagnePub['reseau'], string> = {
  instagram: 'Gérer chez Meta',
  facebook: 'Gérer chez Meta',
  tiktok: 'Gérer chez TikTok',
  snapchat: 'Gérer chez Snapchat',
};

function Logo({ reseau, size }: { reseau: AdminCampagnePub['reseau']; size: number }) {
  if (reseau === 'instagram') return <InstagramLogo size={size} />;
  if (reseau === 'tiktok') return <TikTokLogo size={size} />;
  if (reseau === 'snapchat') return <SnapchatLogo size={size} />;
  return <FacebookLogo size={size} />;
}

const argent = (n: number, devise: string) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: devise || 'EUR', maximumFractionDigits: n > 0 && n < 0.1 ? 3 : 2 }).format(n);
const entier = (n: number) => new Intl.NumberFormat('fr-FR').format(Math.round(n));
const jour = (d: string | null) =>
  d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Africa/Algiers' }) : '';
function ilYa(iso: string) {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  return min < 1 ? t('à l’instant') : min < 60 ? t('il y a {n} min', { n: min }) : t('il y a {n} h', { n: Math.round(min / 60) });
}

/** Budget maximum de la campagne : quotidien × jours de diffusion, ou budget total. */
function budgetMax(c: AdminCampagnePub): number | null {
  if (!c.budget) return null;
  if (c.budget.type === 'lifetime') return c.budget.montant;
  if (!c.debut || !c.fin) return null;
  const jours = Math.max(1, Math.ceil((new Date(c.fin).getTime() - new Date(c.debut).getTime()) / 86_400_000));
  return c.budget.montant * jours;
}

function Vignette({ c }: { c: AdminCampagnePub }) {
  const [rate, setRate] = useState(false);
  return (
    <span className="adx-pub-lg">
      {c.visuel && !rate ? (
        <img src={c.visuel} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setRate(true)} />
      ) : (
        <span className="adx-pub-tuile">
          <Logo reseau={c.reseau} size={26} />
        </span>
      )}
      <span className="adx-pub-rs">
        <Logo reseau={c.reseau} size={16} />
      </span>
    </span>
  );
}

function Kpi({ v, l }: { v: string; l: string }) {
  return (
    <div className="adx-pub-k">
      <b dir="ltr">{v}</b>
      <span>{l}</span>
    </div>
  );
}

function Carte({ c }: { c: AdminCampagnePub }) {
  const max = budgetMax(c);
  const part = max ? Math.min(100, (c.depense / max) * 100) : 0;
  const statut =
    c.statut === 'en_cours'
      ? { cls: 'ok', icon: Play, txt: t('En cours') }
      : c.statut === 'pause'
        ? { cls: 'wait', icon: Pause, txt: t('En pause') }
        : { cls: '', icon: Check, txt: t('Terminée') };
  const dates = [jour(c.debut), jour(c.fin)].filter(Boolean).join(' → ');
  return (
    <section className="adx-card adx-pub">
      <div className="adx-pub-hd">
        <Vignette c={c} />
        <span className="min-w-0 flex-1">
          <b className="adx-pub-nm">{c.nom}</b>
          <span className="adx-pub-sub">
            {NOM_RESEAU[c.reseau]}
            {dates ? ` · ${dates}` : ''}
          </span>
        </span>
        <span className={`adx-st ${statut.cls}`}>
          <I icon={statut.icon} size={12} />
          {statut.txt}
        </span>
      </div>

      <div className="adx-pub-bar" aria-hidden>
        <i style={{ width: `${part}%` }} />
      </div>
      <div className="adx-pub-barl">
        <span>{t('{m} dépensés', { m: argent(c.depense, c.devise) })}</span>
        {c.budget && (
          <span>
            {c.budget.type === 'daily' ? t('{m} / jour', { m: argent(c.budget.montant, c.devise) }) : t('Budget total')}
            {max ? ` · ${t('{m} max.', { m: argent(max, c.devise) })}` : ''}
          </span>
        )}
      </div>

      <h3 className="adx-pub-lab">
        <Logo reseau={c.reseau} size={14} />
        {t('Chez {r}', { r: NOM_RESEAU[c.reseau] })}
      </h3>
      <div className="adx-pub-g4">
        <Kpi v={entier(c.vues)} l={t('vues')} />
        <Kpi v={entier(c.touchees)} l={t('touchées')} />
        <Kpi v={entier(c.clics)} l={t('clics')} />
        <Kpi v={c.parClic != null ? argent(c.parClic, c.devise) : '—'} l={t('par clic')} />
      </div>

      <h3 className="adx-pub-lab">{t('Chez Salon DZ')}</h3>
      {c.source ? (
        <>
          <div className="adx-pub-g3">
            <Kpi v={entier(c.visites)} l={t('visites')} />
            <Kpi v={entier(c.prosInscrits)} l={t('pros inscrits')} />
            <Kpi v={entier(c.salonsEnLigne)} l={t('salons en ligne')} />
          </div>
          <div className="adx-pub-cout">
            <div>
              <b dir="ltr">{c.prosInscrits ? argent(c.depense / c.prosInscrits, c.devise) : '—'}</b>
              <span>{t('par pro inscrit')}</span>
            </div>
            <div>
              <b dir="ltr">{c.salonsEnLigne ? argent(c.depense / c.salonsEnLigne, c.devise) : '—'}</b>
              <span>{t('par salon en ligne')}</span>
            </div>
          </div>
        </>
      ) : (
        <p className="adx-vide">{t('Lien de la pub sans source : visites non rattachées.')}</p>
      )}

      {c.alerte && (
        <p className="adx-pub-al">
          <I icon={AlertTriangle} size={16} />
          {c.alerte}
        </p>
      )}

      <div className="adx-pub-bt">
        {c.voir && (
          <a className="adx-pub-btn p" href={c.voir} target="_blank" rel="noopener noreferrer">
            <Logo reseau={c.reseau} size={16} />
            {t('Voir la pub')}
          </a>
        )}
        <a className="adx-pub-btn s" href={c.gerer} target="_blank" rel="noopener noreferrer">
          <I icon={ExternalLink} size={16} />
          {t(GERER[c.reseau])}
        </a>
      </div>
    </section>
  );
}

export function AdminPubs() {
  const { api } = useApi();
  const qc = useQueryClient();
  const [filtre, setFiltre] = useState<Filtre>('toutes');
  const [frais, setFrais] = useState(false);
  const q = useQuery({ queryKey: ['admin', 'pubs'], queryFn: () => api.admin.pubs(), staleTime: 5 * 60_000 });

  const actualiser = async () => {
    setFrais(true);
    try {
      qc.setQueryData(['admin', 'pubs'], await api.admin.pubs(true));
    } finally {
      setFrais(false);
    }
  };

  const resume = useMemo(() => {
    const cs = q.data?.campagnes ?? [];
    const mois = new Date().toISOString().slice(0, 7);
    const duMois = cs.filter((c) => (c.fin ?? new Date().toISOString()).slice(0, 7) >= mois);
    return {
      depense: duMois.reduce((n, c) => n + c.depense, 0),
      devise: cs[0]?.devise ?? 'EUR',
      visites: duMois.reduce((n, c) => n + c.visites, 0),
      enLigne: duMois.reduce((n, c) => n + c.salonsEnLigne, 0),
    };
  }, [q.data]);

  if (q.isError)
    return (
      <div className="adx-page">
        <ErrorMessage error={q.error} retry={() => void q.refetch()} />
      </div>
    );
  if (q.isPending)
    return (
      <div className="adx-page">
        <Skeleton className="h-[6rem] w-full !rounded-[var(--radius-card)]" />
        <Skeleton className="h-[22rem] w-full !rounded-[var(--radius-card)]" />
      </div>
    );
  const d = q.data;
  const cs = d.campagnes.filter((c) => (filtre === 'toutes' ? true : filtre === 'en_cours' ? c.statut !== 'terminee' : c.statut === 'terminee'));
  const enCours = cs.filter((c) => c.statut !== 'terminee');
  const finies = cs.filter((c) => c.statut === 'terminee');

  return (
    <div className="adx-page adx-pubs">
      <header className="adx-hd">
        <h1>{t('Campagnes pub')}</h1>
        {d.branche && (
          <button type="button" className="adx-pub-maj" onClick={() => void actualiser()} disabled={frais}>
            <I icon={RefreshCw} size={14} className={frais ? 'animate-spin' : ''} />
            {ilYa(d.majA)}
          </button>
        )}
      </header>

      {!d.branche ? (
        <p className="adx-card adx-vide">{t('Zernio n’est pas branché sur le serveur.')}</p>
      ) : (
        <>
          <Segmented
            label={t('Campagnes')}
            value={filtre}
            onChange={setFiltre}
            options={[
              { value: 'toutes', label: t('Toutes') },
              { value: 'en_cours', label: t('En cours') },
              { value: 'terminees', label: t('Terminées') },
            ]}
          />

          <section className="adx-card adx-pub-sum">
            <Kpi v={argent(resume.depense, resume.devise)} l={t('dépensés ce mois')} />
            <Kpi v={entier(resume.visites)} l={t('visites venues des pubs')} />
            <Kpi v={entier(resume.enLigne)} l={resume.enLigne > 1 ? t('salons mis en ligne') : t('salon mis en ligne')} />
          </section>

          {d.erreurs.length > 0 && (
            <p className="adx-pub-al">
              <I icon={AlertTriangle} size={16} />
              {t('Chiffres incomplets : {e}', { e: d.erreurs.join(' · ') })}
            </p>
          )}

          {cs.length === 0 && <p className="adx-card adx-vide">{t('Aucune campagne')}</p>}
          {enCours.length > 0 && <h2 className="adx-pub-h">{t('En cours')}</h2>}
          {enCours.map((c) => (
            <Carte key={c.id} c={c} />
          ))}
          {finies.length > 0 && <h2 className="adx-pub-h">{t('Terminées')}</h2>}
          {finies.map((c) => (
            <Carte key={c.id} c={c} />
          ))}
        </>
      )}
    </div>
  );
}
