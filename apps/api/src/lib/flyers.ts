/**
 * SUIVI DES FLYERS, UN PAR UN (27 déc. 2026, demande du propriétaire : « tracer chaque flyer comme Uber Eats,
 * savoir quelles zones intéressent les pros »). Migration 0093.
 *
 *   LOT       une commande à l'imprimeur : modèle hommes / femmes, quantité, zone, distributeur.
 *   FLYER     un code unique (QR `salondz.com/f/<code>`) + un numéro imprimé « <lot>-<numéro> ».
 *   TERRAIN   le distributeur ouvre `salondz.com/terrain/<jeton>` (sans compte), scanne le flyer qu'il donne :
 *             heure, position GPS, salon visité.
 *   SCAN      `GET /f/:code` : une ligne en base puis redirection IMMÉDIATE vers le bon store (iPhone, Android),
 *             le site sur ordinateur. Jamais d'attente au-delà d'une requête.
 *   PRO       le store efface la trace : on rapproche le scan et l'inscription (`attribuerFlyers`) —
 *             même adresse IP vue sur le compte pro dans les 72 h (`device_sightings`), ou nom du salon noté
 *             par le distributeur, ou rattachement à la main par l'administration.
 *   SUITE     salon en ligne, puis premier rendez-vous en ligne d'une vraie cliente (même règle que `growth_daily`).
 */
import { randomInt, randomBytes } from 'node:crypto';
import { db } from './supabase';
import { parLots } from './parLots';

/** Lettres sans ambiguïté à l'œil ni au téléphone (ni 0/O, ni 1/I/L). */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LEN = 6;
const FENETRE_IP_H = 72;
const FENETRE_SALON_J = 45;

export const STORE_PRO = {
  ios: 'https://apps.apple.com/app/id6821947874',
  android: (code: string) =>
    `https://play.google.com/store/apps/details?id=pro.salondz.app&referrer=${encodeURIComponent(`utm_source=flyer&utm_medium=print&utm_content=${code}`)}`,
};

const nouveauCode = () => Array.from({ length: CODE_LEN }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
export const codeValide = (c: string) => new RegExp(`^[${ALPHABET}]{${CODE_LEN}}$`).test(c);

export function osDe(ua: string): 'ios' | 'android' | 'autre' {
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'autre';
}

/**
 * Téléphone Huawei sans Google Play : son navigateur maison (« HuaweiBrowser ») ou les services
 * Huawei (« HMSCore ») dans l'en-tête. Un Huawei qui scanne avec Chrome a Google Play : il garde le store.
 */
export const sansGooglePlay = (ua: string) => /HuaweiBrowser|HMSCore/i.test(ua);

/** Adresse IP du téléphone qui scanne : la première du relais (le site réécrit `/f/*` vers l'API). */
export function ipDe(headers: Record<string, unknown>, ip: string | undefined): string | null {
  const xff = String(headers['x-forwarded-for'] ?? '').split(',')[0]?.trim();
  return xff || ip || null;
}

export async function enregistrerScan(code: string, ua: string, ip: string | null): Promise<boolean> {
  const r = await db.rpc('flyer_scan', { p_code: code, p_os: osDe(ua), p_ip: ip, p_ua: ua });
  if (r.error) throw r.error;
  return !!r.data;
}

export interface NouveauLot {
  modele: 'hommes' | 'femmes';
  quantite: number;
  wilayaCode: number | null;
  commune: string | null;
  zone: string | null;
  distributeurNom: string | null;
  distributeurTel: string | null;
  note: string | null;
}

export async function creerLot(l: NouveauLot, par: string) {
  const lot = await db
    .from('flyer_lots')
    .insert({
      modele: l.modele,
      quantite: l.quantite,
      wilaya_code: l.wilayaCode,
      commune: l.commune,
      zone: l.zone,
      distributeur_nom: l.distributeurNom,
      distributeur_tel: l.distributeurTel,
      note: l.note,
      terrain_token: randomBytes(18).toString('base64url'),
      created_by: par,
    })
    .select('id, numero')
    .single();
  if (lot.error) throw lot.error;
  // Codes par paquets de 1 000 ; une collision (rare : 887 millions de codes) refait le paquet.
  for (let debut = 1; debut <= l.quantite; debut += 1000) {
    const fin = Math.min(l.quantite, debut + 999);
    for (let essai = 0; ; essai++) {
      const lignes = [];
      const vus = new Set<string>();
      for (let n = debut; n <= fin; n++) {
        let c = nouveauCode();
        while (vus.has(c)) c = nouveauCode();
        vus.add(c);
        lignes.push({ code: c, lot_id: lot.data.id, numero: n });
      }
      const r = await db.from('flyer_codes').insert(lignes);
      if (!r.error) break;
      if (r.error.code !== '23505' || essai >= 4) {
        await db.from('flyer_lots').delete().eq('id', lot.data.id);
        throw r.error;
      }
    }
  }
  return lot.data as { id: string; numero: number };
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(salon|beauty|beaute|barber|barbershop|coiffure|studio|nails?|by)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Rapproche les flyers scannés des pros inscrites ensuite. Idempotent ; lancé par le cron et à l'ouverture
 * du tableau de bord. Un compte pro n'est rattaché qu'à UN flyer (le premier scan qui lui correspond).
 */
export async function attribuerFlyers(): Promise<number> {
  const depuis = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [scans, deja] = await Promise.all([
    db.from('flyer_scans').select('code, at, ip').gte('at', depuis).not('ip', 'is', null).order('at', { ascending: true }).limit(20000),
    db.from('flyer_codes').select('pro_id').not('pro_id', 'is', null).limit(50000),
  ]);
  if (scans.error) throw scans.error;
  if (deja.error) throw deja.error;
  const pris = new Set((deja.data ?? []).map((x) => x.pro_id as string));
  let n = 0;

  // ---- 1. Même adresse IP : scan puis compte pro créé dans les 72 h, IP vue sur ce compte.
  const libres = (scans.data ?? []) as { code: string; at: string; ip: string }[];
  if (libres.length) {
    const codesLibres = new Set<string>();
    const etat = await parLots([...new Set(libres.map((s) => s.code))], (lot) => db.from('flyer_codes').select('code, pro_id').in('code', lot));
    if (etat.error) throw etat.error;
    for (const c of etat.data ?? []) if (!c.pro_id) codesLibres.add(c.code as string);
    const aTraiter = libres.filter((s) => codesLibres.has(s.code));
    if (aTraiter.length) {
      const pros = await db.from('profiles').select('id, created_at').eq('role', 'pro').gte('created_at', aTraiter[0]!.at).limit(5000);
      if (pros.error) throw pros.error;
      const candidats = (pros.data ?? []).filter((p) => !pris.has(p.id as string)) as { id: string; created_at: string }[];
      if (candidats.length) {
        const vus = await parLots(candidats.map((p) => p.id), (lot) => db.from('device_sightings').select('user_key, ip, ips').in('user_key', lot));
        if (vus.error) throw vus.error;
        const ipsDe = new Map<string, Set<string>>();
        for (const v of vus.data ?? []) {
          const s = ipsDe.get(v.user_key as string) ?? new Set<string>();
          if (v.ip) s.add(v.ip as string);
          for (const ip of (v.ips as string[] | null) ?? []) s.add(ip);
          ipsDe.set(v.user_key as string, s);
        }
        candidats.sort((a, b) => a.created_at.localeCompare(b.created_at));
        for (const s of aTraiter) {
          if (!codesLibres.has(s.code)) continue;
          const t0 = new Date(s.at).getTime();
          const p = candidats.find((c) => {
            const t = new Date(c.created_at).getTime();
            return !pris.has(c.id) && t >= t0 - 10 * 60_000 && t <= t0 + FENETRE_IP_H * 3_600_000 && ipsDe.get(c.id)?.has(s.ip);
          });
          if (!p) continue;
          const r = await db
            .from('flyer_codes')
            .update({ pro_id: p.id, attribue_par: 'appareil', attribue_at: new Date().toISOString() })
            .eq('code', s.code)
            .is('pro_id', null);
          if (r.error) throw r.error;
          pris.add(p.id);
          codesLibres.delete(s.code);
          n++;
        }
      }
    }
  }

  // ---- 2. Nom du salon noté par le distributeur, salon créé dans les 45 jours.
  const notes = await db
    .from('flyer_codes')
    .select('code, distribue_at, distribue_salon')
    .is('pro_id', null)
    .not('distribue_salon', 'is', null)
    .gte('distribue_at', new Date(Date.now() - FENETRE_SALON_J * 86_400_000).toISOString())
    .limit(5000);
  if (notes.error) throw notes.error;
  if (notes.data?.length) {
    const plusTot = notes.data.reduce((m, x) => (x.distribue_at! < m ? x.distribue_at! : m), notes.data[0]!.distribue_at!);
    const salons = await db
      .from('salons')
      .select('owner_id, name, created_at')
      .gte('created_at', new Date(new Date(plusTot).getTime() - 86_400_000).toISOString())
      .limit(5000);
    if (salons.error) throw salons.error;
    for (const f of notes.data) {
      const a = norm(f.distribue_salon as string);
      if (a.length < 3) continue;
      const s = (salons.data ?? []).find((x) => {
        if (pris.has(x.owner_id as string)) return false;
        const b = norm(x.name as string);
        return b.length >= 3 && (a === b || (a.length >= 5 && b.includes(a)) || (b.length >= 5 && a.includes(b)));
      });
      if (!s) continue;
      const r = await db
        .from('flyer_codes')
        .update({ pro_id: s.owner_id, attribue_par: 'salon', attribue_at: new Date().toISOString() })
        .eq('code', f.code)
        .is('pro_id', null);
      if (r.error) throw r.error;
      pris.add(s.owner_id as string);
      n++;
    }
  }
  return n;
}

type Code = {
  code: string;
  lot_id: string;
  numero: number;
  distribue_at: string | null;
  distribue_lat: number | null;
  distribue_lng: number | null;
  distribue_salon: string | null;
  scans: number;
  premier_scan_at: string | null;
  pro_id: string | null;
  attribue_par: string | null;
};
type Lot = {
  id: string;
  numero: number;
  modele: 'hommes' | 'femmes';
  quantite: number;
  wilaya_code: number | null;
  commune: string | null;
  zone: string | null;
  distributeur_nom: string | null;
  distributeur_tel: string | null;
  terrain_token: string;
  note: string | null;
  created_at: string;
};

export interface Entonnoir {
  imprimes: number;
  distribues: number;
  scannes: number;
  scans: number;
  inscrits: number;
  enLigne: number;
  actifs: number;
}
const vide = (): Entonnoir => ({ imprimes: 0, distribues: 0, scannes: 0, scans: 0, inscrits: 0, enLigne: 0, actifs: 0 });

/** Suite de chaque pro rattachée : salon en ligne ? premier rendez-vous en ligne d'une vraie cliente ? */
async function suiteDesPros(ids: string[]) {
  const etat = new Map<string, { salon: string | null; enLigne: boolean; actif: boolean; lat: number | null; lng: number | null }>();
  if (!ids.length) return etat;
  const salons = await parLots(ids, (lot) => db.from('salons').select('id, owner_id, name, is_published, is_visible, lat, lng').in('owner_id', lot));
  if (salons.error) throw salons.error;
  const sids = (salons.data ?? []).map((s) => s.id as string);
  const actifs = new Set<string>();
  if (sids.length) {
    const b = await parLots(sids, (lot) =>
      db.from('bookings').select('salon_id, client_id, cancelled_by').in('salon_id', lot).eq('source', 'online').not('client_id', 'is', null).limit(20000),
    );
    if (b.error) throw b.error;
    const proprio = new Map((salons.data ?? []).map((s) => [s.id as string, s.owner_id as string]));
    for (const x of b.data ?? []) {
      if (x.client_id === proprio.get(x.salon_id as string)) continue;
      if (x.cancelled_by === 'salon' || x.cancelled_by === 'platform') continue;
      actifs.add(x.salon_id as string);
    }
  }
  for (const id of ids) {
    const s = (salons.data ?? []).find((x) => x.owner_id === id);
    etat.set(id, {
      salon: (s?.name as string) ?? null,
      enLigne: !!(s?.is_published && s?.is_visible),
      actif: !!s && actifs.has(s.id as string),
      lat: (s?.lat as number | null) ?? null,
      lng: (s?.lng as number | null) ?? null,
    });
  }
  return etat;
}

function compter(e: Entonnoir, c: Code, suite: Map<string, { enLigne: boolean; actif: boolean }>) {
  e.imprimes++;
  if (c.distribue_at) e.distribues++;
  if (c.scans > 0) e.scannes++;
  e.scans += c.scans;
  if (c.pro_id) {
    e.inscrits++;
    const s = suite.get(c.pro_id);
    if (s?.enLigne) e.enLigne++;
    if (s?.actif) e.actifs++;
  }
}

async function tousLesCodes(lotIds?: string[]): Promise<Code[]> {
  const out: Code[] = [];
  for (let page = 0; page < 50; page++) {
    let q = db
      .from('flyer_codes')
      .select('code, lot_id, numero, distribue_at, distribue_lat, distribue_lng, distribue_salon, scans, premier_scan_at, pro_id, attribue_par')
      .order('lot_id')
      .order('numero')
      .range(page * 1000, page * 1000 + 999);
    if (lotIds) q = q.in('lot_id', lotIds);
    const r = await q;
    if (r.error) throw r.error;
    out.push(...((r.data ?? []) as Code[]));
    if ((r.data ?? []).length < 1000) break;
  }
  return out;
}

const cleZone = (l: Lot) => [l.wilaya_code ?? '', (l.commune ?? '').trim(), (l.zone ?? '').trim()].join('|');

type Lieu = Entonnoir & {
  lat: number;
  lng: number;
  salon: string | null;
  lot: number;
  /** Distance jusqu'au salon le plus éloigné inscrit grâce à ce lieu : le rayon d'impact. */
  rayonKm: number | null;
  etat: 'distribue' | 'scanne' | 'inscrit' | 'actif';
};

function km(a: number, b: number, c: number, d: number) {
  const r = Math.PI / 180;
  const h = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)) * 10) / 10;
}

/** Tableau de bord : entonnoir global, par lot, par zone, par distributeur, points sur la carte, scans par jour. */
export async function tableauFlyers() {
  await attribuerFlyers().catch(() => 0);
  const lots = await db.from('flyer_lots').select('*').order('created_at', { ascending: false }).limit(500);
  if (lots.error) throw lots.error;
  const codes = await tousLesCodes();
  const suite = await suiteDesPros([...new Set(codes.map((c) => c.pro_id).filter((x): x is string => !!x))]);
  const total = vide();
  const parLot = new Map<string, Entonnoir>();
  const parZone = new Map<string, Entonnoir & { wilayaCode: number | null; commune: string | null; zone: string | null }>();
  const parDistri = new Map<string, Entonnoir & { nom: string; tel: string | null }>();
  const lotDe = new Map((lots.data as Lot[]).map((l) => [l.id, l]));
  const lieux = new Map<string, Lieu>();
  for (const c of codes) {
    const l = lotDe.get(c.lot_id);
    if (!l) continue;
    compter(total, c, suite);
    const el = parLot.get(l.id) ?? vide();
    compter(el, c, suite);
    parLot.set(l.id, el);
    const kz = cleZone(l);
    const ez = parZone.get(kz) ?? { ...vide(), wilayaCode: l.wilaya_code, commune: l.commune, zone: l.zone };
    compter(ez, c, suite);
    parZone.set(kz, ez);
    const kd = (l.distributeur_nom ?? '').trim().toLowerCase() || '—';
    const ed = parDistri.get(kd) ?? { ...vide(), nom: l.distributeur_nom?.trim() || 'Sans distributeur', tel: l.distributeur_tel };
    compter(ed, c, suite);
    parDistri.set(kd, ed);
    if (c.distribue_lat !== null && c.distribue_lng !== null) {
      // Un lieu = une boutique ou un salon où des flyers ont été laissés (position arrondie à ~1 m).
      const k = `${c.distribue_lat.toFixed(5)}|${c.distribue_lng.toFixed(5)}|${(c.distribue_salon ?? '').trim().toLowerCase()}`;
      const x = lieux.get(k) ?? { lat: c.distribue_lat, lng: c.distribue_lng, salon: c.distribue_salon, lot: l.numero, ...vide(), rayonKm: null, etat: 'distribue' as const };
      compter(x, c, suite);
      const s = c.pro_id ? suite.get(c.pro_id) : undefined;
      if (s?.lat != null && s.lng != null) x.rayonKm = Math.max(x.rayonKm ?? 0, km(c.distribue_lat, c.distribue_lng, s.lat, s.lng));
      x.etat = x.actifs ? 'actif' : x.inscrits ? 'inscrit' : x.scannes ? 'scanne' : 'distribue';
      lieux.set(k, x);
    }
  }
  const scansJour = await db.from('flyer_scans').select('at').gte('at', new Date(Date.now() - 30 * 86_400_000).toISOString()).limit(20000);
  if (scansJour.error) throw scansJour.error;
  const jours = new Map<string, number>();
  for (const s of scansJour.data ?? []) {
    const j = new Date(s.at as string).toLocaleDateString('en-CA', { timeZone: 'Africa/Algiers' });
    jours.set(j, (jours.get(j) ?? 0) + 1);
  }
  const tri = <T extends Entonnoir>(a: T, b: T) => b.actifs - a.actifs || b.inscrits - a.inscrits || b.scannes - a.scannes || b.distribues - a.distribues;
  return {
    total,
    lots: (lots.data as Lot[]).map((l) => ({
      id: l.id,
      numero: l.numero,
      modele: l.modele,
      quantite: l.quantite,
      wilayaCode: l.wilaya_code,
      commune: l.commune,
      zone: l.zone,
      distributeurNom: l.distributeur_nom,
      distributeurTel: l.distributeur_tel,
      terrainToken: l.terrain_token,
      note: l.note,
      createdAt: l.created_at,
      entonnoir: parLot.get(l.id) ?? vide(),
    })),
    zones: [...parZone.values()].sort(tri),
    distributeurs: [...parDistri.values()].sort(tri),
    lieux: [...lieux.values()].sort(tri),
    scansParJour: [...jours.entries()].map(([jour, n]) => ({ jour, n })).sort((a, b) => a.jour.localeCompare(b.jour)),
  };
}
export type TableauFlyers = Awaited<ReturnType<typeof tableauFlyers>>;

/** Les flyers d'un lot, un par un, avec la pro rattachée et sa suite. */
export async function flyersDuLot(lotId: string) {
  const lot = await db.from('flyer_lots').select('id, numero, modele, quantite').eq('id', lotId).maybeSingle();
  if (lot.error) throw lot.error;
  if (!lot.data) return null;
  const codes = await tousLesCodes([lotId]);
  const ids = [...new Set(codes.map((c) => c.pro_id).filter((x): x is string => !!x))];
  const suite = await suiteDesPros(ids);
  const noms = new Map<string, string>();
  if (ids.length) {
    const p = await parLots(ids, (l) => db.from('profiles').select('id, full_name').in('id', l));
    if (p.error) throw p.error;
    for (const x of p.data ?? []) noms.set(x.id as string, (x.full_name as string) ?? '');
  }
  return {
    lot: lot.data,
    flyers: codes.map((c) => ({
      code: c.code,
      numero: c.numero,
      distribueAt: c.distribue_at,
      distribueSalon: c.distribue_salon,
      gps: c.distribue_lat !== null,
      scans: c.scans,
      premierScanAt: c.premier_scan_at,
      pro: c.pro_id
        ? {
            id: c.pro_id,
            nom: noms.get(c.pro_id) ?? '',
            salon: suite.get(c.pro_id)?.salon ?? null,
            enLigne: !!suite.get(c.pro_id)?.enLigne,
            actif: !!suite.get(c.pro_id)?.actif,
            par: c.attribue_par,
          }
        : null,
    })),
  };
}

/** Tous les codes d'un lot, dans l'ordre : c'est ce que reçoit le générateur du fichier imprimeur. */
export async function codesPourImpression(lotId: string) {
  const lot = await db.from('flyer_lots').select('numero, modele').eq('id', lotId).maybeSingle();
  if (lot.error) throw lot.error;
  if (!lot.data) return null;
  const codes = await tousLesCodes([lotId]);
  return { numero: lot.data.numero as number, modele: lot.data.modele as 'hommes' | 'femmes', codes: codes.map((c) => ({ code: c.code, numero: c.numero })) };
}

/** Rattachement à la main : un compte pro (adresse e-mail ou nom exact du salon) → ce flyer. `null` = détacher. */
export async function lierFlyer(code: string, cible: string | null): Promise<'ok' | 'introuvable' | 'deja'> {
  if (!cible) {
    const r = await db.from('flyer_codes').update({ pro_id: null, attribue_par: null, attribue_at: null }).eq('code', code);
    if (r.error) throw r.error;
    return 'ok';
  }
  let proId: string | null = null;
  const q = cible.trim();
  if (q.includes('@')) {
    for (let page = 1; page <= 20 && !proId; page++) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      proId = data.users.find((u) => (u.email ?? '').toLowerCase() === q.toLowerCase())?.id ?? null;
      if (data.users.length < 1000) break;
    }
    if (proId) {
      const p = await db.from('profiles').select('role').eq('id', proId).maybeSingle();
      if (p.error) throw p.error;
      if (p.data?.role !== 'pro') proId = null;
    }
  } else {
    const s = await db.from('salons').select('owner_id').ilike('name', q).limit(2);
    if (s.error) throw s.error;
    if (s.data?.length === 1) proId = s.data[0]!.owner_id as string;
  }
  if (!proId) return 'introuvable';
  const d = await db.from('flyer_codes').select('code').eq('pro_id', proId).neq('code', code).limit(1);
  if (d.error) throw d.error;
  if (d.data?.length) return 'deja';
  const r = await db.from('flyer_codes').update({ pro_id: proId, attribue_par: 'admin', attribue_at: new Date().toISOString() }).eq('code', code);
  if (r.error) throw r.error;
  return 'ok';
}

// ---------------------------------------------------------------- Page TERRAIN (distributeur, sans compte)

/** Code d'accès des liens terrain (27 déc. 2026, choisi par le propriétaire : 1111). `app_settings.flyer_terrain_code`
 *  le remplace s'il existe ; gardé 60 s en mémoire. */
export const CODE_TERRAIN_DEFAUT = '1111';
let codeCache: { v: string; at: number } | null = null;
export async function codeTerrain(): Promise<string> {
  if (codeCache && Date.now() - codeCache.at < 60_000) return codeCache.v;
  const r = await db.from('app_settings').select('value').eq('key', 'flyer_terrain_code').maybeSingle();
  let v = CODE_TERRAIN_DEFAUT;
  if (!r.error && r.data?.value) {
    const brut = typeof r.data.value === 'string' ? r.data.value : JSON.stringify(r.data.value);
    const m = brut.match(/\d{4,8}/);
    if (m) v = m[0];
  }
  codeCache = { v, at: Date.now() };
  return v;
}

async function lotDuJeton(jeton: string) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(jeton)) return null;
  const r = await db.from('flyer_lots').select('id, numero, modele, quantite, commune, zone, wilaya_code, distributeur_nom').eq('terrain_token', jeton).maybeSingle();
  if (r.error) throw r.error;
  return r.data;
}

export async function terrain(jeton: string) {
  const lot = await lotDuJeton(jeton);
  if (!lot) return null;
  const r = await db
    .from('flyer_codes')
    .select('numero, distribue_at, distribue_salon, scans')
    .eq('lot_id', lot.id)
    .not('distribue_at', 'is', null)
    .order('distribue_at', { ascending: false })
    .limit(2000);
  if (r.error) throw r.error;
  const dist = r.data ?? [];
  // Compteurs EXACTS (la liste ci-dessus est bornée à 2 000 lignes, un lot peut en compter 20 000).
  const [nd, ns] = await Promise.all([
    db.from('flyer_codes').select('numero', { count: 'exact', head: true }).eq('lot_id', lot.id).not('distribue_at', 'is', null),
    db.from('flyer_codes').select('numero', { count: 'exact', head: true }).eq('lot_id', lot.id).not('distribue_at', 'is', null).gt('scans', 0),
  ]);
  if (nd.error) throw nd.error;
  if (ns.error) throw ns.error;
  return {
    lot: {
      numero: lot.numero as number,
      modele: lot.modele as 'hommes' | 'femmes',
      quantite: lot.quantite as number,
      commune: lot.commune as string | null,
      zone: lot.zone as string | null,
      wilayaCode: lot.wilaya_code as number | null,
      distributeur: lot.distributeur_nom as string | null,
    },
    distribues: nd.count ?? dist.length,
    scannes: ns.count ?? dist.filter((d) => (d.scans as number) > 0).length,
    derniers: remises(dist).slice(0, 30),
  };
}

/** Numéro d'un flyer scanné dans le lot du distributeur (pour afficher « 7-0001 → 7-0093 » avant d'enregistrer). */
export async function numeroDuCode(jeton: string, code: string): Promise<{ numero: number; donne: boolean } | 'lot' | 'flyer'> {
  const lot = await lotDuJeton(jeton);
  if (!lot) return 'lot';
  const r = await db.from('flyer_codes').select('numero, distribue_at').eq('lot_id', lot.id).eq('code', code).maybeSingle();
  if (r.error) throw r.error;
  if (!r.data) return 'flyer';
  return { numero: r.data.numero as number, donne: !!r.data.distribue_at };
}

/** Une remise = les flyers donnés au même moment au même endroit (un paquet à une boutique). */
function remises(dist: { numero: unknown; distribue_at: unknown; distribue_salon: unknown; scans: unknown }[]) {
  const out: { numero: number; jusqua: number; nombre: number; at: string; salon: string | null; scannes: number }[] = [];
  const par = new Map<string, (typeof out)[number]>();
  for (const d of dist) {
    const k = `${d.distribue_at}|${d.distribue_salon ?? ''}`;
    const n = d.numero as number;
    const sc = (d.scans as number) > 0 ? 1 : 0;
    const x = par.get(k);
    if (x) {
      x.numero = Math.min(x.numero, n);
      x.jusqua = Math.max(x.jusqua, n);
      x.nombre++;
      x.scannes += sc;
    } else {
      const y = { numero: n, jusqua: n, nombre: 1, at: d.distribue_at as string, salon: (d.distribue_salon as string | null) ?? null, scannes: sc };
      par.set(k, y);
      out.push(y);
    }
  }
  return out;
}

/** Le distributeur donne un flyer, ou un PAQUET de flyers qui se suivent à une boutique : code lu sur le QR
 *  ou numéro tapé = le PREMIER du paquet ; `quantite` flyers à partir de lui, mêmes boutique, heure et position.
 *  Un flyer déjà donné garde sa première remise. */
export async function distribuer(
  jeton: string,
  e: { code?: string; numero?: number; quantite?: number; jusqua?: number; salon?: string | null; lat?: number | null; lng?: number | null },
): Promise<{ numero: number; jusqua: number; nombre: number; deja: number } | 'lot' | 'flyer'> {
  const lot = await lotDuJeton(jeton);
  if (!lot) return 'lot';
  let q = db.from('flyer_codes').select('numero').eq('lot_id', lot.id);
  q = e.code ? q.eq('code', e.code) : q.eq('numero', e.numero ?? -1);
  const f = await q.maybeSingle();
  if (f.error) throw f.error;
  if (!f.data) return 'flyer';
  // Le paquet va du premier au dernier flyer scanné (dans un sens ou dans l'autre), sinon `quantite` flyers.
  const a = f.data.numero as number;
  const b = e.jusqua ?? a + Math.max(1, e.quantite ?? 1) - 1;
  const premier = Math.max(1, Math.min(a, b));
  const jusqua = Math.min(lot.quantite as number, Math.max(a, b));
  const r = await db
    .from('flyer_codes')
    .update({ distribue_at: new Date().toISOString(), distribue_salon: e.salon?.trim() || null, distribue_lat: e.lat ?? null, distribue_lng: e.lng ?? null })
    .eq('lot_id', lot.id)
    .gte('numero', premier)
    .lte('numero', jusqua)
    .is('distribue_at', null)
    .select('numero');
  if (r.error) throw r.error;
  const nombre = r.data?.length ?? 0;
  return { numero: premier, jusqua, nombre, deja: jusqua - premier + 1 - nombre };
}
