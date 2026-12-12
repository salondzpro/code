/**
 * TRACE DES COMPTES SUPPRIMÉS (12 déc. 2026, demande du propriétaire, migration 0083) — complète le
 * bouclier des appareils (`lib/appareils.ts`).
 *
 * À la suppression d'un compte (client ou pro, par son titulaire ou par l'administration), une fiche
 * reste 2 ans dans `deleted_accounts` : inscription, suppression, rôle, salon, suspension, appareils,
 * empreintes matérielles, adresses IP, et l'adresse e-mail et le numéro en EMPREINTE HMAC (non
 * réversible, comparable) + version masquée pour l'œil. Rien d'autre : le compte est bien supprimé.
 *
 * Un compte SUSPENDU qui se supprime pour repartir de zéro devient un FRAUDEUR BLOQUÉ (`bloquerFraudeur`) :
 * son adresse, son numéro et ses appareils restent interdits après la suppression.
 *
 * Toute nouvelle inscription est comparée aux fiches (`reconnaitreRetour`) : même adresse, même
 * numéro, même appareil (ou même empreinte matérielle depuis une IP déjà vue) → ligne dans
 * `deleted_account_returns`, lue dans /admin/fraude. Jamais bloquant, jamais sur le chemin critique.
 *
 * La clé des empreintes est dérivée de `SUPABASE_SECRET_KEY` : si cette clé change un jour, les
 * anciennes fiches ne se comparent plus par adresse ou numéro (les appareils et IP, si).
 */
import { createHmac } from 'node:crypto';
import type { FastifyBaseLogger, FastifyRequest } from 'fastify';
import { config } from '../config';
import { db } from './supabase';
import { bloquerFraudeur, emailNormalise, lireEntete } from './appareils';

const CLE = createHmac('sha256', config.SUPABASE_SECRET_KEY).update('salondz:comptes-supprimes:v1').digest();
const empreinte = (v: string | null) => (v ? createHmac('sha256', CLE).update(v).digest('hex') : null);

/** Numéro comparable : +213… quelle que soit la saisie (0555…, 213555…, +213 555…). */
export function numeroNormalise(p: string | null | undefined): string | null {
  if (!p) return null;
  let d = p.replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = `+${d.slice(2)}`;
  if (/^0\d{9}$/.test(d)) d = `+213${d.slice(1)}`;
  else if (/^213\d{9}$/.test(d)) d = `+${d}`;
  return /^\+\d{8,15}$/.test(d) ? d : null;
}

function masquerEmail(e: string | null): string | null {
  if (!e) return null;
  const [l, dom] = e.split('@');
  if (!l || !dom) return null;
  return `${l[0]}${'*'.repeat(Math.min(5, Math.max(1, l.length - 2)))}${l.length > 1 ? l[l.length - 1] : ''}@${dom}`;
}
const masquerNumero = (p: string | null) => (p ? `${p.slice(0, p.startsWith('+213') ? 5 : 4)}•• •• •• ${p.slice(-2)}` : null);
function masquerNom(n: string | null | undefined): string | null {
  const m = (n ?? '').trim().split(/\s+/).filter(Boolean);
  if (!m.length) return null;
  return m.length === 1 ? m[0]! : `${m[0]} ${m[m.length - 1]![0]!.toUpperCase()}.`;
}

/** Adresse réelle d'un compte : les comptes de portail vivent sous une adresse interne (`contact_email`). */
function adresseReelle(u: { email?: string | null; user_metadata?: Record<string, unknown> } | null | undefined) {
  const contact = u?.user_metadata?.contact_email;
  return emailNormalise(typeof contact === 'string' && contact ? contact : (u?.email ?? null));
}

export interface ParQui {
  via: 'titulaire' | 'admin';
  adminId?: string | null;
  /** Requête de suppression : l'appareil et l'IP du moment s'ajoutent à la fiche. */
  req?: FastifyRequest;
}

/**
 * Écrit la fiche d'un compte AVANT sa suppression. Une panne ici ne bloque jamais la suppression
 * (exigée par Apple et Google) : elle est journalisée.
 */
export async function tracerSuppression(
  log: FastifyBaseLogger,
  uid: string,
  par: ParQui = { via: 'titulaire' },
  salon?: { name: string; slug?: string | null } | null,
) {
  try {
    const [u, prof, vus, sessions, ban] = await Promise.all([
      db.auth.admin.getUserById(uid),
      db.from('profiles').select('role, full_name, phone, suspended_at, suspended_reason').eq('id', uid).maybeSingle(),
      db.from('device_sightings').select('device, fingerprint, ips, ua').eq('user_key', uid),
      db.rpc('fraud_user_sessions', { p_user: uid }),
      db.from('fraud_bans').select('id').eq('kind', 'user').eq('value', uid).is('lifted_at', null).maybeSingle(),
    ]);
    const user = u.data.user;
    const p = prof.data as { role: string | null; full_name: string | null; phone: string | null; suspended_at: string | null; suspended_reason: string | null } | null;
    const vu = (vus.data ?? []) as { device: string; fingerprint: string | null; ips: string[] | null; ua: string | null }[];
    const ses = (sessions.data ?? []) as { ip: string | null; user_agent: string | null }[];
    const now = par.req ? lireEntete(par.req) : null;

    const email = adresseReelle(user);
    const meta = user?.user_metadata as Record<string, unknown> | undefined;
    const phone = numeroNormalise(p?.phone ?? (typeof meta?.phone === 'string' ? meta.phone : null) ?? user?.phone ?? null);
    const devices = [...new Set([...vu.map((v) => v.device), ...(par.via === 'titulaire' ? (now?.devices ?? []) : [])])];
    const fingerprints = [...new Set([...vu.map((v) => v.fingerprint), par.via === 'titulaire' ? now?.fingerprint : null].filter((x): x is string => !!x))];
    const ips = [
      ...new Set([...(par.via === 'titulaire' && now?.ip ? [now.ip] : []), ...ses.map((s) => s.ip), ...vu.flatMap((v) => v.ips ?? [])].filter((x): x is string => !!x)),
    ].slice(0, 50);
    const ua = (par.via === 'titulaire' ? now?.ua : null) ?? vu[0]?.ua ?? ses[0]?.user_agent ?? null;

    // Suspendu puis supprimé = tentative d'effacer sa faute : tout ce qu'on sait de lui devient interdit.
    let banned = !!ban.data;
    if (p?.suspended_at && !banned && par.via === 'titulaire') {
      await bloquerFraudeur(uid, `Compte suspendu supprimé par son titulaire${p.suspended_reason ? ` (${p.suspended_reason})` : ''}`.slice(0, 300), null).then(
        () => (banned = true),
        (err) => log.warn({ err, userId: uid }, 'suppression : blocage du compte suspendu'),
      );
    }

    const ins = await db.from('deleted_accounts').insert({
      user_id: uid,
      role: p?.role ?? (typeof meta?.role === 'string' ? meta.role : null),
      email_hash: empreinte(email),
      phone_hash: empreinte(phone),
      email_masque: masquerEmail(email),
      phone_masque: masquerNumero(phone),
      nom_masque: masquerNom(p?.full_name ?? (typeof meta?.full_name === 'string' ? meta.full_name : null)),
      salon_name: salon?.name ?? null,
      salon_slug: salon?.slug ?? null,
      signup_at: user?.created_at ?? null,
      deleted_via: par.via,
      deleted_by: par.adminId ?? null,
      suspended_reason: p?.suspended_at ? (p.suspended_reason ?? 'Suspendu') : null,
      banned,
      devices,
      fingerprints,
      ips,
      ua: ua?.slice(0, 300) ?? null,
    });
    if (ins.error) throw ins.error;
  } catch (err) {
    log.error({ err, userId: uid }, 'trace du compte supprimé');
  }
}

/**
 * Nouvelle inscription : est-ce un compte supprimé qui revient ? Appelé sans attendre après la
 * création d'un compte (e-mail, Google / Apple, WhatsApp). N'échoue jamais.
 */
export function reconnaitreRetour(req: FastifyRequest, newUserId: string, email: string | null, phone: string | null) {
  void (async () => {
    const e = lireEntete(req);
    const eh = empreinte(emailNormalise(email));
    const ph = empreinte(numeroNormalise(phone));
    const conds: string[] = [];
    if (eh) conds.push(`email_hash.eq.${eh}`);
    if (ph) conds.push(`phone_hash.eq.${ph}`);
    if (e.devices.length) conds.push(`devices.ov.{${e.devices.join(',')}}`);
    if (e.fingerprint && e.ip) conds.push(`fingerprints.ov.{${e.fingerprint}}`);
    if (!conds.length) return;
    const r = await db
      .from('deleted_accounts')
      .select('id, user_id, email_hash, phone_hash, devices, fingerprints, ips')
      .or(conds.join(','))
      .order('deleted_at', { ascending: false })
      .limit(10);
    if (r.error) throw r.error;
    for (const d of (r.data ?? []) as { id: string; user_id: string; email_hash: string | null; phone_hash: string | null; devices: string[]; fingerprints: string[]; ips: string[] }[]) {
      if (d.user_id === newUserId) continue;
      const sur: string[] = [];
      if (eh && d.email_hash === eh) sur.push('email');
      if (ph && d.phone_hash === ph) sur.push('phone');
      if (e.devices.some((x) => d.devices.includes(x))) sur.push('device');
      const memeIp = !!e.ip && d.ips.includes(e.ip);
      // Une empreinte matérielle seule est partagée par des téléphones identiques : il faut aussi l'IP.
      if (e.fingerprint && d.fingerprints.includes(e.fingerprint) && memeIp) sur.push('fingerprint');
      if (!sur.length) continue;
      if (memeIp) sur.push('ip');
      const ins = await db.from('deleted_account_returns').insert({ deleted_id: d.id, new_user_id: newUserId, matched_on: sur });
      if (ins.error && ins.error.code !== '23505') throw ins.error;
      req.log.warn({ deletedId: d.id, newUserId, sur }, 'compte supprimé revenu');
    }
  })().catch((err) => req.log.warn({ err }, 'retour de compte supprimé'));
}

/** Recherche de l'administration : une adresse e-mail ou un numéro exacts (comparés par empreinte). */
export function rechercheSupprimes(q: string) {
  const t = q.trim();
  if (t.includes('@')) return { col: 'email_hash' as const, val: empreinte(emailNormalise(t)) };
  const n = numeroNormalise(t);
  return n ? { col: 'phone_hash' as const, val: empreinte(n) } : null;
}

/** Purge du cron : fiches de plus de 2 ans. */
export async function purgerSupprimes() {
  const r = await db.from('deleted_accounts').delete().lt('purge_after', new Date().toISOString());
  if (r.error) throw r.error;
}
