/**
 * RÉEL EN COLLABORATION INSTAGRAM (22 déc. 2026) — règles dans `packages/constants/src/reelCollab.ts`.
 * La publication se fait par `scripts/reel-collab.mjs` (un salon à la fois), qui pose le dossier
 * `app_settings` `reel_collab:<salon>` ; ici on le lit, avec les vraies vues (Zernio) et les visites et
 * rendez-vous venus d'Instagram depuis. Sans dossier : rien n'est montré au pro.
 */
import { REEL_REPORTS_MAX, REEL_REPOS_JOURS, REEL_VUES_MIN, type ReelCollab } from '@salondz/constants';
import { config } from '../config';
import { db } from './supabase';

interface Dossier {
  compte: string;
  lien: string;
  postId: string | null;
  publieLe: string;
  abonnesPro: number | null;
  abonnesNous: number | null;
  ouvertLe?: string | null;
  reports?: number;
  reposJusqua?: string | null;
}

const cle = (salonId: string) => `reel_collab:${salonId}`;

async function lireDossier(salonId: string): Promise<Dossier | null> {
  const res = await db.from('app_settings').select('value').eq('key', cle(salonId)).maybeSingle();
  if (res.error) throw res.error;
  if (!res.data?.value) return null;
  try {
    const d = JSON.parse(res.data.value as string) as Dossier;
    return d.compte && d.lien && d.publieLe ? d : null;
  } catch {
    return null;
  }
}

const VUES_MS = 10 * 60_000;
let vuesCache: { at: number; parPost: Map<string, number> } | null = null;

/** Vues par publication (identifiant Zernio). Jamais bloquant : une panne = pas de compteur. */
async function vuesDuPost(postId: string | null): Promise<number | null> {
  if (!postId || !config.ZERNIO_API_KEY) return null;
  if (!vuesCache || Date.now() - vuesCache.at > VUES_MS) {
    const parPost = new Map<string, number>();
    try {
      const r = await fetch('https://zernio.com/api/v1/analytics?platform=instagram&limit=100', {
        headers: { Authorization: `Bearer ${config.ZERNIO_API_KEY}` },
        signal: AbortSignal.timeout(4_000),
      });
      if (r.ok) {
        const j = (await r.json()) as { posts?: { _id?: string; latePostId?: string | null; analytics?: { views?: number } }[] };
        for (const p of j.posts ?? []) {
          const v = Number(p.analytics?.views) || 0;
          for (const id of [p._id, p.latePostId]) if (id) parPost.set(id, v);
        }
      }
    } catch {
      /* Zernio injoignable */
    }
    vuesCache = { at: Date.now(), parPost };
  }
  return vuesCache.parPost.get(postId) ?? null;
}

export async function lireReelCollab(salonId: string): Promise<ReelCollab | null> {
  const d = await lireDossier(salonId);
  if (!d) return null;
  const jour = new Date(d.publieLe).toLocaleDateString('en-CA', { timeZone: 'Africa/Algiers' });
  const [vues, pages, rdv] = await Promise.all([
    vuesDuPost(d.postId),
    db.from('salon_page_views').select('views').eq('salon_id', salonId).eq('source', 'instagram').gte('day', jour),
    db
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('salon_id', salonId)
      .eq('origin', 'instagram')
      .in('status', ['pending', 'confirmed', 'completed'])
      .gte('created_at', d.publieLe),
  ]);
  if (pages.error) throw pages.error;
  if (rdv.error) throw rdv.error;
  const repos = !!d.reposJusqua && Date.parse(d.reposJusqua) > Date.now();
  return {
    etat: d.ouvertLe ? 'ouvert' : 'invite',
    montrer: !d.ouvertLe && !repos && (d.reports ?? 0) < REEL_REPORTS_MAX,
    compte: d.compte,
    lien: d.lien,
    audience: d.abonnesPro != null && d.abonnesNous != null ? d.abonnesPro + d.abonnesNous : null,
    vues: vues != null && vues >= REEL_VUES_MIN ? vues : null,
    visites: (pages.data ?? []).reduce((a, r) => a + ((r as { views: number }).views ?? 0), 0),
    rendezVous: rdv.count ?? 0,
  };
}

/** « Accepter sur Instagram » (`ouvert`) ou « Plus tard » (`plus_tard`). */
export async function agirReelCollab(salonId: string, action: 'ouvert' | 'plus_tard'): Promise<ReelCollab | null> {
  const d = await lireDossier(salonId);
  if (!d) return null;
  const now = new Date();
  const maj: Dossier =
    action === 'ouvert'
      ? { ...d, ouvertLe: d.ouvertLe ?? now.toISOString() }
      : { ...d, reports: (d.reports ?? 0) + 1, reposJusqua: new Date(now.getTime() + REEL_REPOS_JOURS * 86_400_000).toISOString() };
  const res = await db
    .from('app_settings')
    .upsert({ key: cle(salonId), value: JSON.stringify(maj), updated_at: now.toISOString() }, { onConflict: 'key' });
  if (res.error) throw res.error;
  return lireReelCollab(salonId);
}
