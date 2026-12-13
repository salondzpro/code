/**
 * BOUCLIER ANTI-FRAUDE DES APPAREILS (11 déc. 2026, demande du propriétaire : « bloque l'appareil
 * qui utilise ce compte, toutes les applications et le navigateur, et toute inscription qui viendra
 * de son téléphone », façon Uber Eats). Migration 0082.
 *
 * QUI EST L'APPAREIL ? Chaque requête du site et des applications porte `X-Salondz-Device`
 * (`apps/web/src/lib/appareil.ts`) : `n=` identifiant natif du trousseau (survit à la
 * désinstallation), `v=` identifiant du navigateur, `f=` empreinte matérielle. S'y ajoutent
 * l'adresse IP, le compte (jeton), son adresse e-mail et son numéro.
 *
 * BLOQUER, c'est poser des interdits (`fraud_bans`) sur TOUT ce qu'on connaît du fraudeur : compte,
 * adresse (Gmail normalisé : points et « +suffixe » ignorés), numéro, appareils vus avec lui,
 * empreintes (seulement AVEC une IP déjà vue du fraudeur : deux iPhone du même modèle ont la même
 * empreinte), adresses IP (7 jours, création de compte seulement : en Algérie une IP mobile est
 * partagée par des milliers d'abonnés).
 *
 * EN CHAÎNE : une requête qui touche un seul interdit est refusée (403 `DEVICE_BLOCKED`) et TOUT ce
 * qu'elle porte devient interdit à son tour — nouvel appareil, nouveau compte (suspendu, salon
 * masqué, sessions fermées), nouvelle IP pour l'empreinte. Le fraudeur qui change de compte, de
 * navigateur ou d'application sur le même téléphone se bloque lui-même.
 *
 * Coût : interdits en mémoire (relus toutes les 30 s et après chaque blocage), verdict d'un compte
 * gardé 2 min ; aucune requête en base sur le chemin d'une requête ordinaire.
 */
import type { FastifyRequest } from 'fastify';
import { db } from './supabase';
import { AppError } from './errors';
import { alerterTentative } from './alerteFraude';

export const DEVICE_BLOCKED_MESSAGE = 'L’accès à Salon DZ est refusé sur cet appareil.';
const deviceBlocked = () => new AppError(403, 'DEVICE_BLOCKED', DEVICE_BLOCKED_MESSAGE);

/** Durée d'un interdit d'IP : courte, une IP mobile change de main. */
export const IP_BAN_DAYS = 7;

export type BanKind = 'device' | 'fingerprint' | 'user' | 'email' | 'phone' | 'ip';
interface Ban {
  id: string;
  kind: BanKind;
  value: string;
  ips: string[];
  source_user_id: string | null;
  expires_at: string | null;
  reason: string;
}

/** Identités que porte une requête. */
export interface Empreinte {
  devices: string[]; // n:… et v:…
  fingerprint: string | null; // f:…
  ip: string | null;
  app: string | null;
  ua: string | null;
}

const SUR = /^[A-Za-z0-9_-]{6,80}$/;

export function lireEntete(req: FastifyRequest): Empreinte {
  const brut = req.headers['x-salondz-device'];
  const devices: string[] = [];
  let fingerprint: string | null = null;
  if (typeof brut === 'string' && brut.length < 400) {
    for (const part of brut.split(';')) {
      const [k, v] = part.split('=');
      if (!v || !SUR.test(v)) continue;
      if (k === 'n' || k === 'v') devices.push(`${k}:${v}`);
      else if (k === 'f') fingerprint = `f:${v}`;
    }
  }
  const app = req.headers['x-salondz-app'];
  return {
    devices,
    fingerprint,
    ip: req.ip || null,
    app: typeof app === 'string' ? app.slice(0, 10) : null,
    ua: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 300) : null,
  };
}

/** Adresse e-mail comparable : Gmail ignore les points et le « +suffixe ». */
export function emailNormalise(email: string | null | undefined): string | null {
  if (!email) return null;
  const e = email.trim().toLowerCase();
  const at = e.lastIndexOf('@');
  if (at < 1) return null;
  let local = e.slice(0, at);
  let dom = e.slice(at + 1);
  if (dom === 'googlemail.com') dom = 'gmail.com';
  local = local.split('+')[0]!;
  if (dom === 'gmail.com') local = local.replace(/\./g, '');
  return `${local}@${dom}`;
}

// ─── Interdits en mémoire ────────────────────────────────────────────────────────────────────────

let bans = new Map<string, Ban>(); // `${kind}|${value}` → interdit
let chargeA = 0;
let chargement: Promise<void> | null = null;
let admins = new Set<string>();

async function recharger() {
  const [b, a] = await Promise.all([
    db.from('fraud_bans').select('id, kind, value, ips, source_user_id, expires_at, reason').is('lifted_at', null).limit(20000),
    db.from('platform_admins').select('user_id').is('disabled_at', null),
  ]);
  if (b.error) throw b.error;
  const now = Date.now();
  const m = new Map<string, Ban>();
  for (const x of (b.data ?? []) as Ban[]) {
    if (x.expires_at && Date.parse(x.expires_at) < now) continue;
    m.set(`${x.kind}|${x.value}`, x);
  }
  bans = m;
  if (!a.error) admins = new Set((a.data ?? []).map((r) => (r as { user_id: string }).user_id));
  chargeA = now;
}

async function interdits(): Promise<Map<string, Ban>> {
  if (Date.now() - chargeA > 30_000 || !chargeA) {
    chargement ??= recharger().finally(() => (chargement = null));
    // On attend la relecture (une requête toutes les 30 s, ~20 ms) : un interdit tout neuf
    // s'applique dès la requête suivante. Base lente : au plus 1,5 s, puis la copie en mémoire.
    await Promise.race([chargement.catch(() => undefined), new Promise((ok) => setTimeout(ok, 1500))]);
  }
  return bans;
}

export function rafraichirInterdits() {
  chargeA = 0;
}

// ─── Verdict d'un compte (e-mail, numéro) ─────────────────────────────────────────────────────────

const comptes = new Map<string, { at: number; email: string | null; phone: string | null; neuf: boolean }>();
async function identiteCompte(userId: string, emailJeton: string | null) {
  const c = comptes.get(userId);
  if (c && Date.now() - c.at < 120_000) return c;
  const p = await db.from('profiles').select('phone, created_at').eq('id', userId).maybeSingle();
  const row = p.data as { phone: string | null; created_at: string } | null;
  const v = {
    at: Date.now(),
    email: emailNormalise(emailJeton),
    phone: row?.phone ?? null,
    neuf: !row || Date.now() - Date.parse(row.created_at) < 24 * 3600_000,
  };
  comptes.set(userId, v);
  if (comptes.size > 20000) comptes.clear();
  return v;
}

/** Routes qui créent un compte ou un salon : l'interdit d'IP ne vaut que là (et pour un compte neuf). */
const CREATION = [
  '/v1/auth/signup',
  '/v1/auth/oauth-portail',
  '/v1/auth/google-pro',
  '/v1/auth/phone/',
  '/v1/auth/magic-link',
  '/v1/pro/salon',
  '/v1/me/role',
];

/** Chemins jamais bloqués : santé, webhooks, cron, administration, et l'état du blocage lui-même. */
function exempt(path: string) {
  return (
    path.startsWith('/health') ||
    path.startsWith('/v1/webhooks') ||
    path.startsWith('/internal') ||
    path.startsWith('/v1/admin') ||
    path.startsWith('/v1/wallet/apple') ||
    path === '/v1/device/status'
  );
}

/** L'interdit que touche cette requête, s'il y en a un. */
export async function interditTouche(req: FastifyRequest, e: Empreinte): Promise<Ban | null> {
  const m = await interdits();
  if (!m.size) return null;
  for (const d of e.devices) {
    const b = m.get(`device|${d}`);
    if (b) return b;
  }
  const user = req.user;
  if (user) {
    if (admins.has(user.id)) return null;
    const b = m.get(`user|${user.id}`);
    if (b) return b;
    const id = await identiteCompte(user.id, user.email);
    const be = id.email && m.get(`email|${id.email}`);
    if (be) return be;
    const bp = (id.phone && m.get(`phone|${id.phone}`)) || (user.phone && m.get(`phone|+${user.phone.replace(/^\+/, '')}`));
    if (bp) return bp;
    // Une cliente ou un pro installé depuis plus d'un jour n'est jamais pris pour le fraudeur sur
    // une simple ressemblance (même modèle de téléphone derrière la même IP d'opérateur).
    if (!id.neuf) return null;
  }
  if (e.fingerprint) {
    const b = m.get(`fingerprint|${e.fingerprint}`);
    if (b && e.ip && b.ips.includes(e.ip)) return b;
  }
  // L'IP seule ne ferme que la CRÉATION d'un compte ou d'un salon, et jamais en chaîne.
  if (e.ip) {
    const path = (req.url ?? '').split('?')[0]!;
    if (CREATION.some((c) => path.startsWith(c))) {
      const bi = m.get(`ip|${e.ip}`);
      if (bi) return bi;
    }
  }
  return null;
}

// ─── Poser des interdits ─────────────────────────────────────────────────────────────────────────

interface Pose {
  kind: BanKind;
  value: string;
  ips?: string[];
  expires_at?: string | null;
}

async function poser(liste: Pose[], reason: string, source: string | null, par: string | null) {
  for (const p of liste) {
    if (!p.value) continue;
    const ex = await db.from('fraud_bans').select('id, ips').eq('kind', p.kind).eq('value', p.value).is('lifted_at', null).maybeSingle();
    if (ex.data) {
      const row = ex.data as { id: string; ips: string[] };
      const ips = [...new Set([...(p.ips ?? []), ...(row.ips ?? [])])].slice(0, 50);
      if (ips.length !== (row.ips ?? []).length) await db.from('fraud_bans').update({ ips }).eq('id', row.id);
      continue;
    }
    const ins = await db.from('fraud_bans').insert({
      kind: p.kind,
      value: p.value,
      ips: p.ips ?? [],
      expires_at: p.expires_at ?? null,
      reason,
      source_user_id: source,
      created_by: par,
    });
    // Deux requêtes simultanées : l'index unique en laisse passer une, l'autre est sans gravité.
    if (ins.error && ins.error.code !== '23505') throw ins.error;
  }
  rafraichirInterdits();
}

const ipExpire = () => new Date(Date.now() + IP_BAN_DAYS * 86400_000).toISOString();

/** Compte fautif : suspendu partout, salon(s) retiré(s) de la place de marché, sessions fermées. */
async function neutraliserCompte(userId: string, reason: string, par: string | null) {
  if (admins.has(userId)) return;
  const now = new Date().toISOString();
  await db.from('profiles').update({ suspended_at: now, suspended_reason: reason, suspended_by: par }).eq('id', userId).is('suspended_at', null);
  await db
    .from('salons')
    .update({ suspended_at: now, suspension_level: 'hidden', suspended_reason: reason, suspended_by: par })
    .eq('owner_id', userId);
  await db.rpc('fraud_kill_sessions', { p_user: userId });
  // Plus aucune notification vers ses appareils.
  await db.from('push_tokens').delete().eq('user_id', userId);
  comptes.delete(userId);
}

/**
 * BLOQUER UN FRAUDEUR (administration) : tout ce qu'on sait de lui devient interdit.
 * Rend la liste des interdits posés, pour l'affichage.
 */
export async function bloquerFraudeur(userId: string, reason: string, par: string | null) {
  await interdits();
  if (admins.has(userId)) throw new AppError(409, 'ADMIN_ACCOUNT', 'Un compte administrateur ne se bloque pas.');
  const [u, prof, vus, sessions] = await Promise.all([
    db.auth.admin.getUserById(userId),
    db.from('profiles').select('phone').eq('id', userId).maybeSingle(),
    db.from('device_sightings').select('device, fingerprint, ips').eq('user_key', userId),
    db.rpc('fraud_user_sessions', { p_user: userId }),
  ]);
  const email = emailNormalise(u.data.user?.email);
  const phone = (prof.data as { phone: string | null } | null)?.phone ?? null;
  const sightings = (vus.data ?? []) as { device: string; fingerprint: string | null; ips: string[] }[];
  const ipsSessions = ((sessions.data ?? []) as { ip: string | null }[]).map((s) => s.ip).filter((x): x is string => !!x);
  const ips = [...new Set([...ipsSessions, ...sightings.flatMap((s) => s.ips ?? [])])];

  const liste: Pose[] = [{ kind: 'user', value: userId }];
  if (email) liste.push({ kind: 'email', value: email });
  if (phone) liste.push({ kind: 'phone', value: phone });
  for (const s of sightings) {
    liste.push({ kind: 'device', value: s.device });
    if (s.fingerprint) liste.push({ kind: 'fingerprint', value: s.fingerprint, ips: s.ips?.length ? s.ips : ips });
  }
  for (const ip of ips) liste.push({ kind: 'ip', value: ip, expires_at: ipExpire() });
  // Les visiteurs anonymes vus sur ces mêmes appareils (avant l'inscription) le sont aussi.
  await poser(liste, reason, userId, par);
  await neutraliserCompte(userId, reason, par);
  return { interdits: liste.length, email, phone, appareils: sightings.length, ips };
}

/** Requête refusée : on étend l'interdit à tout ce qu'elle porte (sans attendre, sans échouer). */
async function enChaine(req: FastifyRequest, e: Empreinte, ban: Ban) {
  const source = ban.source_user_id;
  // Interdit posé par le bouclier anti-rafale (`lib/antiRafale.ts`) : l'appareil reste coupé jusqu'à
  // l'échéance, mais RIEN ne s'étend en chaîne (une application en panne qui boucle ne doit pas faire
  // suspendre le compte d'une vraie pro) ; l'alerte urgente est déjà partie. On note la tentative.
  if (ban.reason?.startsWith('Attaque')) {
    await db.from('fraud_events').insert({ ban_id: ban.id, user_id: req.user?.id ?? null, devices: e.devices, fingerprint: e.fingerprint, ip: e.ip, path: (req.url ?? '').split('?')[0]!.slice(0, 200), ua: e.ua });
    return;
  }
  const reason = ban.reason?.startsWith('zzcheck') ? ban.reason : 'Fraude : même appareil qu’un compte bloqué';
  const liste: Pose[] = e.devices.map((d) => ({ kind: 'device' as const, value: d }));
  const ips = e.ip ? [e.ip] : [];
  if (e.fingerprint) liste.push({ kind: 'fingerprint', value: e.fingerprint, ips });
  // L'empreinte d'origine apprend la nouvelle IP : le fraudeur qui change de réseau reste visible.
  if (ban.kind !== 'ip' && e.ip) for (const d of liste) if (d.kind === 'fingerprint') d.ips = ips;
  const u = req.user;
  if (u && !admins.has(u.id) && u.id !== source) {
    liste.push({ kind: 'user', value: u.id });
    const em = emailNormalise(u.email);
    if (em) liste.push({ kind: 'email', value: em });
  }
  // Une IP ne contamine rien d'autre : elle n'est qu'un indice partagé (on note la tentative).
  if (ban.kind !== 'ip') {
    await poser(liste, reason, source, null);
    if (u && !admins.has(u.id)) await neutraliserCompte(u.id, reason, null);
  }
  await db.from('fraud_events').insert({
    ban_id: ban.id,
    user_id: u?.id ?? null,
    devices: e.devices,
    fingerprint: e.fingerprint,
    ip: e.ip,
    path: (req.url ?? '').split('?')[0]!.slice(0, 200),
    ua: e.ua,
  });
  // Le propriétaire est prévenu par e-mail (une alerte par fraudeur et par 10 min) ; jamais pour
  // les interdits de contrôle de `scripts/check-fraude.mjs`.
  if (!ban.reason?.startsWith('zzcheck')) alerterTentative(req.log, {
    source,
    banKind: ban.kind,
    path: (req.url ?? '').split('?')[0]!,
    ip: e.ip,
    ua: e.ua,
    app: e.app,
    nouveauCompte: u && u.id !== source && ban.kind !== 'ip' && !admins.has(u.id) ? { id: u.id, email: u.email } : null,
  });
}

// ─── Passages ───────────────────────────────────────────────────────────────────────────────────

const vusRecemment = new Map<string, number>();
function noterPassage(req: FastifyRequest, e: Empreinte) {
  const user = req.user?.id ?? null;
  for (const d of e.devices) {
    const cle = `${d}|${user ?? ''}|${e.ip ?? ''}`;
    const t = vusRecemment.get(cle);
    if (t && Date.now() - t < 10 * 60_000) continue;
    vusRecemment.set(cle, Date.now());
    if (vusRecemment.size > 50000) vusRecemment.clear();
    void db
      .rpc('fraud_seen', { p_device: d, p_user: user, p_fingerprint: e.fingerprint, p_ip: e.ip, p_ua: e.ua, p_app: e.app })
      .then(({ error }) => error && req.log.warn({ err: error }, 'fraud_seen'));
  }
}

/** Crochet `onRequest` (après l'authentification) : refuse un appareil interdit. */
export async function gardeAppareil(req: FastifyRequest) {
  if (req.method === 'OPTIONS') return;
  const path = (req.url ?? '').split('?')[0]!;
  if (exempt(path)) return;
  const e = lireEntete(req);
  let ban: Ban | null = null;
  try {
    ban = await interditTouche(req, e);
  } catch (err) {
    // Une panne du bouclier ne coupe jamais la plateforme.
    req.log.warn({ err }, 'bouclier appareils');
  }
  if (ban) {
    req.log.warn({ ban: ban.id, kind: ban.kind, ip: e.ip, user: req.user?.id, path }, 'appareil bloqué');
    void enChaine(req, e, ban).catch((err) => req.log.warn({ err }, 'bouclier en chaîne'));
    throw deviceBlocked();
  }
  noterPassage(req, e);
}

/** `GET /v1/device/status` : l'application relit son état (levée d'un blocage). */
export async function etatAppareil(req: FastifyRequest) {
  const e = lireEntete(req);
  const ban = await interditTouche(req, e).catch(() => null);
  // L'application bloquée qui se rouvre ne fait que cet appel : c'est un retour du fraudeur.
  if (ban) void enChaine(req, e, ban).catch((err) => req.log.warn({ err }, 'bouclier en chaîne'));
  return { blocked: !!ban };
}
