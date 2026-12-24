/**
 * ACQUISITION DES PROFESSIONNELS, PAR RÉSEAU ET PAR MÉTIER (9 déc. 2026, demande du propriétaire).
 *
 * L'indicateur qui compte est le PRO ACTIF (salon publié), jamais le téléchargement. Pour chaque campagne
 * (`?source=<réseau>&c=<métier>…`, convention dans `packages/constants/src/acquisition.ts`) :
 *   - visiteurs de /app, « Rejoindre », inscriptions commencées (mesure anonyme `site_events`, par appareil),
 *     d'où le taux d'ABANDON à chaque étape ;
 *   - comptes pro créés, salons créés, salons publiés (provenance gardée sur le compte, `user_metadata.acq`) ;
 *   - délai médian entre le premier clic sur la pub et la mise en ligne (`app_settings` `salon_published:<id>`) ;
 *   - dépense saisie par l'administration (`app_settings` `ad_spend`, en euros) → coût par inscription,
 *     par salon créé, par salon publié.
 * Lecture seule, sauf la saisie des dépenses.
 */
import { METIER_CAMPAGNE_NOM, campagnePropre, metierDeCampagne, normaliserSource } from '@salondz/constants';
import { db } from './supabase';
import { parLots } from './parLots';

const JOUR = 86_400_000;
const CLE_DEPENSES = 'ad_spend';

export interface LigneAcquisition {
  cle: string;
  src: string;
  c: string;
  metier: string | null;
  metierNom: string | null;
  visiteurs: number;
  rejoindre: number;
  formulaire: number;
  inscriptions: number;
  salons: number;
  publies: number;
  /** Délai médian premier clic → salon publié, en minutes (null si aucun). */
  delaiMedianMin: number | null;
  depenseEur: number | null;
  coutInscription: number | null;
  coutSalon: number | null;
  coutPublie: number | null;
}

const mediane = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const cout = (eur: number | null, n: number) => (eur !== null && n > 0 ? Math.round((eur / n) * 100) / 100 : null);
const lireJson = <T>(v: unknown, defaut: T): T => {
  try {
    return (typeof v === 'string' ? JSON.parse(v) : v) as T;
  } catch {
    return defaut;
  }
};

export async function lireDepenses(): Promise<Record<string, number>> {
  const r = await db.from('app_settings').select('value').eq('key', CLE_DEPENSES).maybeSingle();
  return r.data ? lireJson<Record<string, number>>(r.data.value, {}) : {};
}

export async function ecrireDepense(cle: string, eur: number | null): Promise<void> {
  const d = await lireDepenses();
  if (eur === null) delete d[cle];
  else d[cle] = Math.round(eur * 100) / 100;
  const r = await db.from('app_settings').upsert({ key: CLE_DEPENSES, value: JSON.stringify(d), updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (r.error) throw r.error;
}

/** Clé d'une campagne : `réseau|campagne` (campagne vide = sans campagne). */
const cleDe = (src: string, c: string) => `${src}|${c}`;

export async function acquisitionPro(days: number) {
  const depuis = new Date(Date.now() - days * JOUR).toISOString();
  const lignes = new Map<string, LigneAcquisition & { delais: number[] }>();
  const ligne = (src: string, c: string) => {
    const cle = cleDe(src, c);
    let l = lignes.get(cle);
    if (!l) {
      const metier = metierDeCampagne(c);
      l = {
        cle, src, c, metier, metierNom: metier ? METIER_CAMPAGNE_NOM[metier] : null,
        visiteurs: 0, rejoindre: 0, formulaire: 0, inscriptions: 0, salons: 0, publies: 0,
        delaiMedianMin: null, depenseEur: null, coutInscription: null, coutSalon: null, coutPublie: null, delais: [],
      };
      lignes.set(cle, l);
    }
    return l;
  };

  // ---- 1. Mesure anonyme : la page /app enregistre la campagne (`camp_<c>`) une fois par visite.
  const camp = await db
    .from('site_events')
    .select('vid, src, step, at')
    .eq('kind', 'step')
    .like('step', 'camp_%')
    .gte('at', depuis)
    .order('at', { ascending: true })
    .limit(20000);
  if (camp.error) throw camp.error;
  const campDe = new Map<string, { src: string; c: string }>();
  for (const e of camp.data ?? []) {
    if (campDe.has(e.vid as string)) continue; // premier contact de la période
    campDe.set(e.vid as string, { src: normaliserSource(e.src as string) ?? 'autre', c: campagnePropre(String(e.step).slice(5).replace(/_/g, '-')) });
  }
  const vids = [...campDe.keys()];
  const etapes = new Map<string, Set<string>>();
  for (let i = 0; i < vids.length; i += 200) {
    const part = vids.slice(i, i + 200);
    const r = await db
      .from('site_events')
      .select('vid, kind, page, step')
      .in('vid', part)
      .gte('at', depuis)
      .or('step.in.(professional_cta_click,tl_site_pro),page.in.(/pro/acces/creer,/pro/acces/whatsapp),step.like.oauth*pro')
      .limit(20000);
    if (r.error) throw r.error;
    for (const e of r.data ?? []) {
      const s = etapes.get(e.vid as string) ?? new Set<string>();
      if (e.kind === 'step' && ['professional_cta_click', 'tl_site_pro'].includes(e.step as string)) s.add('rejoindre');
      else s.add('formulaire');
      etapes.set(e.vid as string, s);
    }
  }
  for (const [vid, k] of campDe) {
    const l = ligne(k.src, k.c);
    l.visiteurs++;
    const s = etapes.get(vid);
    if (s?.has('rejoindre')) l.rejoindre++;
    if (s?.has('formulaire')) l.formulaire++;
  }

  // ---- 2. Comptes pro créés sur la période, avec la provenance gardée sur le compte.
  const pros = await db.from('profiles').select('id, created_at').eq('role', 'pro').gte('created_at', depuis).limit(5000);
  if (pros.error) throw pros.error;
  const ids = (pros.data ?? []).map((p) => p.id as string);
  const acqDe = new Map<string, { src: string; c: string; at: string | null }>();
  if (ids.length) {
    const voulus = new Set(ids);
    for (let page = 1; page <= 50 && acqDe.size < voulus.size; page++) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      for (const u of data.users) {
        if (!voulus.has(u.id) || (u.email ?? '').endsWith('@salondz.test')) continue;
        const a = (u.user_metadata?.acq ?? null) as { src?: string; c?: string; at?: string | null } | null;
        acqDe.set(u.id, { src: normaliserSource(a?.src) ?? 'direct', c: campagnePropre(a?.c), at: a?.at ?? null });
      }
      if (data.users.length < 1000) break;
    }
  }
  const salons = await parLots(ids, (lot) => db.from('salons').select('id, owner_id, is_published, created_at').in('owner_id', lot));
  if (salons.error) throw salons.error;
  const publies = new Map<string, string>();
  const sids = (salons.data ?? []).map((s) => s.id as string);
  if (sids.length) {
    const r = await parLots(sids, (lot) => db.from('app_settings').select('key, value').in('key', lot.map((id) => `salon_published:${id}`)));
    if (r.error) throw r.error;
    for (const x of r.data ?? []) publies.set(String(x.key).slice('salon_published:'.length), lireJson<string>(x.value, ''));
  }
  const creeLe = new Map((pros.data ?? []).map((p) => [p.id as string, p.created_at as string]));
  for (const [id, a] of acqDe) {
    const l = ligne(a.src, a.c);
    l.inscriptions++;
    for (const s of (salons.data ?? []).filter((x) => x.owner_id === id)) {
      l.salons++;
      if (!s.is_published) continue;
      l.publies++;
      const pub = publies.get(s.id as string);
      const depart = a.at ?? creeLe.get(id);
      if (pub && depart) l.delais.push(Math.max(0, (new Date(pub).getTime() - new Date(depart).getTime()) / 60_000));
    }
  }

  // ---- 3. Dépenses saisies → coûts.
  const depenses = await lireDepenses();
  const sortie = [...lignes.values()].map(({ delais, ...l }) => {
    const eur = depenses[l.cle] ?? null;
    return {
      ...l,
      delaiMedianMin: mediane(delais) === null ? null : Math.round(mediane(delais)!),
      depenseEur: eur,
      coutInscription: cout(eur, l.inscriptions),
      coutSalon: cout(eur, l.salons),
      coutPublie: cout(eur, l.publies),
    };
  });
  // Dépenses saisies pour une campagne sans aucun visiteur sur la période : la ligne reste visible.
  for (const [cle, eur] of Object.entries(depenses)) {
    if (sortie.some((l) => l.cle === cle)) continue;
    const [src = 'autre', c = ''] = cle.split('|');
    const metier = metierDeCampagne(c);
    sortie.push({
      cle, src, c, metier, metierNom: metier ? METIER_CAMPAGNE_NOM[metier] : null,
      visiteurs: 0, rejoindre: 0, formulaire: 0, inscriptions: 0, salons: 0, publies: 0,
      delaiMedianMin: null, depenseEur: eur, coutInscription: null, coutSalon: null, coutPublie: null,
    });
  }
  sortie.sort((a, b) => b.publies - a.publies || b.inscriptions - a.inscriptions || b.visiteurs - a.visiteurs);

  // ---- 4. Abandon PAR MÉTIER CHOISI à l'inscription (« Votre métier » → salon en ligne), par appareil.
  const choix = await db
    .from('site_events')
    .select('vid, step, at')
    .eq('kind', 'step')
    .like('step', 'metier_%')
    .gte('at', depuis)
    .order('at', { ascending: false })
    .limit(20000);
  if (choix.error) throw choix.error;
  const metierDe = new Map<string, string>(); // dernier métier choisi par appareil
  for (const e of choix.data ?? []) if (!metierDe.has(e.vid as string)) metierDe.set(e.vid as string, String(e.step).slice(7));
  const enLigne = new Set<string>();
  const vm = [...metierDe.keys()];
  for (let i = 0; i < vm.length; i += 200) {
    const r = await db.from('site_events').select('vid').in('vid', vm.slice(i, i + 200)).eq('kind', 'step').eq('step', 'salon_en_ligne').gte('at', depuis);
    if (r.error) throw r.error;
    for (const e of r.data ?? []) enLigne.add(e.vid as string);
  }
  const parMetier = new Map<string, { metier: string; metierNom: string; choisis: number; publies: number }>();
  for (const [vid, m] of metierDe) {
    const nom = (METIER_CAMPAGNE_NOM as Record<string, string>)[m] ?? m;
    const x = parMetier.get(m) ?? { metier: m, metierNom: nom, choisis: 0, publies: 0 };
    x.choisis++;
    if (enLigne.has(vid)) x.publies++;
    parMetier.set(m, x);
  }
  const metiers = [...parMetier.values()].sort((a, b) => b.choisis - a.choisis);
  return { days, lignes: sortie, metiers };
}
export type AcquisitionPro = Awaited<ReturnType<typeof acquisitionPro>>;
