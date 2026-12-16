/**
 * CAMPAGNES PUB (16 déc. 2026, demande du propriétaire) — page `/admin/pubs`.
 *
 * Une carte par campagne payante, quel que soit le réseau : ce que dit le réseau (dépense, vues,
 * personnes touchées, clics) lu chez Zernio, à côté de ce que la campagne a VRAIMENT amené chez nous
 * (visites du site portant sa `source`, pros inscrits, salons mis en ligne). Lecture seule : rien
 * n'est jamais modifié chez Meta ni chez TikTok depuis ici.
 *
 * Le rattachement se fait par la `source` du lien de la pub (`?source=ig-ads`, `utm_source=tiktok`)
 * et par la période de diffusion (inscriptions comptées jusqu'à 7 jours après la fin).
 */
import { config } from '../config';
import { db } from './supabase';
import { unwrap } from './errors';

const ZERNIO = 'https://zernio.com/api/v1';
const CACHE_MS = 10 * 60_000;
const PLATEFORMES = ['facebook', 'tiktok', 'snapchat'] as const;
/** Au-delà, un taux de clic trahit surtout des clics par erreur (applis partenaires, Pangle…). */
const CTR_SUSPECT = 0.06;

export type ReseauPub = 'instagram' | 'facebook' | 'tiktok' | 'snapchat';

export interface CampagnePub {
  id: string;
  reseau: ReseauPub;
  nom: string;
  statut: 'en_cours' | 'pause' | 'terminee';
  debut: string | null;
  fin: string | null;
  budget: { type: 'daily' | 'lifetime'; montant: number } | null;
  devise: string;
  depense: number;
  vues: number;
  touchees: number;
  clics: number;
  parClic: number | null;
  visuel: string | null;
  video: boolean;
  voir: string | null;
  gerer: string;
  source: string | null;
  visites: number;
  prosInscrits: number;
  salonsEnLigne: number;
  alerte: string | null;
}

export interface PubsAdmin {
  branche: boolean;
  majA: string;
  campagnes: CampagnePub[];
  erreurs: string[];
}

type Json = Record<string, any>;

async function zernio(path: string): Promise<Json> {
  const r = await fetch(ZERNIO + path, {
    headers: { Authorization: `Bearer ${config.ZERNIO_API_KEY}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`Zernio ${r.status} sur ${path.split('?')[0]}`);
  return (await r.json()) as Json;
}

const nombre = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);

function sourceDuLien(lien: unknown): string | null {
  if (typeof lien !== 'string') return null;
  try {
    const u = new URL(lien);
    const s = u.searchParams.get('source') ?? u.searchParams.get('src') ?? u.searchParams.get('utm_source');
    return s ? s.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}

function lienGerer(plateforme: string, compte: string, campagne: string): string {
  if (plateforme === 'facebook')
    return `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${compte.replace(/^act_/, '')}&selected_campaign_ids=${campagne}`;
  if (plateforme === 'tiktok') return `https://ads.tiktok.com/i18n/perf/campaign?aadvid=${compte}`;
  return 'https://ads.snapchat.com/';
}

/** Lit les campagnes et leurs pubs d'une plateforme ; une plateforme absente de Zernio ne casse rien. */
async function lirePlateforme(p: string): Promise<{ campagnes: Json[]; pubs: Json[] }> {
  const [c, a] = await Promise.all([zernio(`/ads/campaigns?platform=${p}&limit=100`), zernio(`/ads?platform=${p}&limit=100`)]);
  return { campagnes: (c.campaigns ?? []) as Json[], pubs: (a.ads ?? []) as Json[] };
}

let cache: { at: number; data: PubsAdmin } | null = null;

export async function lirePubs(frais = false): Promise<PubsAdmin> {
  if (!config.ZERNIO_API_KEY) return { branche: false, majA: new Date().toISOString(), campagnes: [], erreurs: [] };
  if (!frais && cache && Date.now() - cache.at < CACHE_MS) return cache.data;

  const erreurs: string[] = [];
  const lues = await Promise.all(
    PLATEFORMES.map((p) =>
      lirePlateforme(p).catch((e: Error) => {
        if (p !== 'snapchat') erreurs.push(e.message);
        return { campagnes: [], pubs: [] };
      }),
    ),
  );

  const brutes: (Omit<CampagnePub, 'visites' | 'prosInscrits' | 'salonsEnLigne' | 'alerte'> & { ctr: number })[] = [];
  PLATEFORMES.forEach((plateforme, i) => {
    const { campagnes, pubs } = lues[i]!;
    for (const c of campagnes) {
      const m = (c.metrics ?? {}) as Json;
      const depense = nombre(m.spend);
      const st = String(c.status ?? '');
      if (depense === 0 && /cancel|delet|archiv/.test(st)) continue;
      const siennes = pubs.filter((a) => a.platformCampaignId === c.platformCampaignId && !/cancel|delet/.test(String(a.status ?? '')));
      const tete = siennes.find((a) => /active/.test(String(a.status))) ?? siennes[0];
      const cr = (tete?.creative ?? {}) as Json;
      const debuts = siennes.map((a) => a.schedule?.startDate).filter(Boolean).map((d: string) => new Date(d).getTime());
      const fins = siennes.map((a) => a.schedule?.endDate).filter(Boolean).map((d: string) => new Date(d).getTime());
      const debut = debuts.length ? new Date(Math.min(...debuts)).toISOString() : (c.earliestAd ? new Date(String(c.earliestAd).replace(' ', 'T') + 'Z').toISOString() : null);
      const fin = fins.length ? new Date(Math.max(...fins)).toISOString() : null;
      if (depense === 0 && !/active/.test(st)) continue;
      const finie = fin != null && new Date(fin).getTime() < Date.now();
      const statut: CampagnePub['statut'] = finie || /complet|end/.test(st) ? 'terminee' : /active/.test(st) ? 'en_cours' : 'pause';
      const reseau: ReseauPub =
        plateforme === 'facebook' ? (cr.instagramPermalinkUrl || /instagram/i.test(String(c.campaignName)) ? 'instagram' : 'facebook') : plateforme;
      const b = c.budget as Json | undefined;
      const clics = nombre(m.inlineLinkClicks) || nombre(m.clicks);
      brutes.push({
        id: String(c.platformCampaignId),
        reseau,
        nom: String(c.campaignName ?? tete?.campaignName ?? 'Campagne').replace(/ - Campaign$/, ''),
        statut,
        debut,
        fin,
        budget: b && nombre(b.amount) > 0 ? { type: b.type === 'lifetime' ? 'lifetime' : 'daily', montant: nombre(b.amount) } : null,
        devise: String(c.currency ?? tete?.currency ?? 'EUR'),
        depense,
        vues: nombre(m.impressions),
        touchees: nombre(m.reach),
        clics,
        parClic: clics > 0 ? depense / clics : null,
        visuel: (cr.thumbnailUrl as string) || (cr.imageUrl as string) || null,
        video: !!(cr.videoUrl || cr.videoId),
        voir: (cr.instagramPermalinkUrl as string) || (cr.videoUrl as string) || (cr.imageUrl as string) || null,
        gerer: lienGerer(plateforme, String(c.platformAdAccountId ?? tete?.platformAdAccountId ?? ''), String(c.platformCampaignId)),
        source: sourceDuLien(cr.linkUrl ?? cr.landingPageUrl),
        ctr: nombre(m.clicks) > 0 && nombre(m.impressions) > 0 ? nombre(m.clicks) / nombre(m.impressions) : 0,
      });
    }
  });

  // Ce que chaque campagne a amené chez nous.
  const funnel = (unwrap(await db.rpc('growth_pro_funnel')) ?? {}) as { pros?: { src?: string; inscrit: string; etape: string }[] };
  const pros = funnel.pros ?? [];
  const campagnes: CampagnePub[] = [];
  for (const c of brutes) {
    let visites = 0;
    let prosInscrits = 0;
    let salonsEnLigne = 0;
    if (c.source && c.debut) {
      const de = new Date(new Date(c.debut).getTime() - 3_600_000);
      const finEff = Math.min(c.fin ? new Date(c.fin).getTime() : Date.now(), Date.now());
      const a = new Date(finEff + 86_400_000);
      const stats = await db.rpc('site_stats', { p_from: de.toISOString(), p_to: a.toISOString() });
      if (!stats.error) {
        const seg = ((stats.data as Json)?.segments ?? []) as { dim: string; val: string; sessions: number }[];
        visites = seg.filter((s) => s.dim === 'src' && String(s.val).toLowerCase() === c.source).reduce((n, s) => n + nombre(s.sessions), 0);
      } else erreurs.push('Visites indisponibles');
      const limite = finEff + 7 * 86_400_000;
      for (const p of pros) {
        const t = new Date(p.inscrit).getTime();
        if (String(p.src ?? '').toLowerCase() !== c.source || t < de.getTime() || t > limite) continue;
        prosInscrits++;
        if (['en_ligne', 'demande', 'prestation'].includes(p.etape)) salonsEnLigne++;
      }
    }
    const { ctr, ...reste } = c;
    campagnes.push({
      ...reste,
      visites,
      prosInscrits,
      salonsEnLigne,
      alerte:
        ctr > CTR_SUSPECT
          ? `Taux de clic anormal (${(ctr * 100).toFixed(1).replace('.', ',')} %) : clics par erreur probables, souvent dans des applis partenaires.`
          : null,
    });
  }
  const ordre = { en_cours: 0, pause: 1, terminee: 2 } as const;
  campagnes.sort((x, y) => ordre[x.statut] - ordre[y.statut] || (y.debut ?? '').localeCompare(x.debut ?? ''));

  const data: PubsAdmin = { branche: true, majA: new Date().toISOString(), campagnes, erreurs };
  if (!erreurs.length) cache = { at: Date.now(), data };
  return data;
}
