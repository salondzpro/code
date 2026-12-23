/**
 * Contrôle en PRODUCTION — TRACE DES COMPTES SUPPRIMÉS (12 déc. 2026, migration 0083).
 *
 * 1. Une cliente jetable s'inscrit par la vraie route depuis un « téléphone » (`X-Salondz-Device`).
 * 2. Elle supprime son compte (`DELETE /v1/me`) : une fiche `deleted_accounts` doit exister, avec
 *    l'empreinte de son adresse et de son numéro, son appareil et son IP — et plus aucun compte.
 * 3. Elle se réinscrit avec la même adresse depuis le même téléphone : `deleted_account_returns`
 *    doit la reconnaître (adresse + appareil).
 * Nettoyage dans un `finally` (compte, fiches, passages de l'appareil `zzcheck…`).
 *
 *   node --env-file=.env scripts/check-comptes-supprimes.mjs
 */
import pg from 'pg';

// Toujours la prod (le .env local pose API_PUBLIC_URL sur localhost).
const API = (process.env.CHECK_API_URL ?? 'https://api.salondz.com').replace(/\/$/, '');
const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const t = Date.now().toString(36);
const EMAIL = `zzsupp-${t}@salondz.test`;
const PASSWORD = `Zz-${t}-check!`;
const PHONE = `+21355${String(Date.now()).slice(-7)}`;
const DEVICE = `zzcheck${t}`;
const H = { 'X-Salondz-Device': `n=${DEVICE}`, 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) check-comptes-supprimes' };

const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
const ok = [];
const ko = [];
const verifier = (nom, cond, detail = '') => (cond ? ok : ko).push(detail ? `${nom} (${detail})` : nom);

async function call(method, path, token, body) {
  const res = await fetch(`${API}/v1${path}`, {
    method,
    headers: { ...H, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}
/** Adresse confirmée comme le ferait le lien de l'e-mail (code ou lien obligatoire, 23 déc. 2026). */
async function connexion() {
  await db.query('update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where email = $1', [EMAIL]);
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error(`connexion : ${JSON.stringify(j).slice(0, 200)}`);
  return { token: j.access_token, id: j.user.id };
}
const inscrire = () => call('POST', '/auth/signup', null, { email: EMAIL, password: PASSWORD, role: 'client', next: '/', fullName: 'Zz Supprimée', gender: 'female', phone: PHONE });
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

const ids = [];
try {
  const s1 = await inscrire();
  verifier('inscription', s1.status < 300, `HTTP ${s1.status}`);
  const a = await connexion();
  ids.push(a.id);
  await call('GET', '/me', a.token); // passage de l'appareil (device_sightings)
  await attendre(1500);
  const del = await call('DELETE', '/me', a.token);
  verifier('suppression', del.status === 204, `HTTP ${del.status}`);

  const fiche = (await db.query('select * from public.deleted_accounts where user_id = $1', [a.id])).rows[0];
  verifier('fiche écrite', !!fiche);
  if (fiche) {
    verifier('empreinte e-mail', /^[0-9a-f]{64}$/.test(fiche.email_hash ?? ''));
    verifier('empreinte numéro', /^[0-9a-f]{64}$/.test(fiche.phone_hash ?? ''), fiche.phone_masque);
    verifier('adresse masquée', !!fiche.email_masque && !fiche.email_masque.includes(`zzsupp-${t}`), fiche.email_masque);
    verifier('appareil gardé', fiche.devices.includes(`n:${DEVICE}`));
    verifier('IP gardée', fiche.ips.length > 0, fiche.ips.join(' '));
    verifier('date d’inscription', !!fiche.signup_at);
  }
  const reste = await db.query('select count(*)::int n from auth.users where id = $1', [a.id]);
  verifier('compte réellement supprimé', reste.rows[0].n === 0);

  const s2 = await inscrire();
  verifier('réinscription', s2.status < 300, `HTTP ${s2.status}`);
  const b = await connexion();
  ids.push(b.id);
  await attendre(2500);
  const retour = (await db.query('select matched_on from public.deleted_account_returns where new_user_id = $1', [b.id])).rows[0];
  verifier('retour reconnu', !!retour, retour?.matched_on?.join(', '));
  verifier('reconnu par l’adresse', !!retour?.matched_on?.includes('email'));
  verifier('reconnu par l’appareil', !!retour?.matched_on?.includes('device'));
} catch (err) {
  ko.push(`erreur : ${err.message}`);
} finally {
  for (const id of ids) {
    await db.query('delete from public.deleted_account_returns where new_user_id = $1', [id]);
    await db.query('delete from public.deleted_accounts where user_id = $1', [id]);
    await db.query('delete from auth.users where id = $1', [id]);
  }
  await db.query(`delete from public.device_sightings where device like 'n:zzcheck%'`);
  await db.end();
}
for (const x of ok) console.log(`✔ ${x}`);
for (const x of ko) console.log(`✘ ${x}`);
process.exit(ko.length ? 1 : 0);
