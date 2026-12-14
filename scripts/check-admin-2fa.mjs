/**
 * DOUBLE AUTHENTIFICATION DE L'ADMINISTRATION (14 déc. 2026) — contrôle contre la PROD.
 *
 *   node --env-file=.env scripts/check-admin-2fa.mjs          (Supabase seul : inscription TOTP, code, aal2)
 *   node --env-file=.env scripts/check-admin-2fa.mjs --api    (+ l'API : sans code refusé, avec code accepté)
 *
 * Compte jetable `@salondz.test`, nommé administrateur `support` le temps du test avec --api,
 * supprimé dans un `finally` (accès d'administration compris). Le code à 6 chiffres est calculé ici
 * comme le fait Google Authenticator (RFC 6238 : HMAC-SHA1, 30 s).
 */
import { createHmac, randomBytes } from 'node:crypto';

const URL_SB = process.env.SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;
const PUB = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
const API = process.env.CHECK_API_URL ?? 'https://api.salondz.com';
const avecApi = process.argv.includes('--api');
if (!URL_SB || !SECRET || !PUB) throw new Error('SUPABASE_URL, SUPABASE_SECRET_KEY et la clé publique sont requis');

const ok = (m) => console.log('  ok  ', m);
const ko = (m) => {
  console.log('  ÉCHEC', m);
  process.exitCode = 1;
};

function base32(s) {
  const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += a.indexOf(c).toString(2).padStart(5, '0');
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
function totp(secret, t = Date.now()) {
  const c = Buffer.alloc(8);
  c.writeBigUInt64BE(BigInt(Math.floor(t / 1000 / 30)));
  const h = createHmac('sha1', base32(secret)).update(c).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
const aal = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).aal;

const adm = { apikey: SECRET, Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' };
async function sb(chemin, { method = 'GET', token, body } = {}) {
  const r = await fetch(`${URL_SB}${chemin}`, {
    method,
    headers: { apikey: PUB, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${chemin} → ${r.status} ${JSON.stringify(j)}`);
  return j;
}
async function api(chemin, token) {
  const r = await fetch(`${API}/v1${chemin}`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

const email = `deux-etapes-${Date.now()}@salondz.test`;
const mdp = randomBytes(12).toString('base64url') + 'A1!';
let userId = null;
try {
  const u = await (await fetch(`${URL_SB}/auth/v1/admin/users`, { method: 'POST', headers: adm, body: JSON.stringify({ email, password: mdp, email_confirm: true }) })).json();
  userId = u.id;
  if (!userId) throw new Error('création du compte : ' + JSON.stringify(u));
  if (avecApi) {
    // Profil (requireProfile) puis accès d'administration le temps du test.
    await fetch(`${URL_SB}/rest/v1/profiles`, { method: 'POST', headers: { ...adm, Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ id: userId, role: 'client', full_name: 'Test deux étapes' }) });
    const g = await fetch(`${URL_SB}/rest/v1/platform_admins`, { method: 'POST', headers: adm, body: JSON.stringify({ user_id: userId, level: 'support' }) });
    if (!g.ok) throw new Error('accès admin : ' + (await g.text()));
  }

  const s1 = await sb('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password: mdp } });
  aal(s1.access_token) === 'aal1' ? ok('connexion par mot de passe = aal1') : ko(`aal inattendu ${aal(s1.access_token)}`);

  if (avecApi) {
    const me = await api('/admin/me', s1.access_token);
    me.status === 200 && me.body.mfa === false ? ok('/admin/me sans code : 200, mfa=false') : ko(`/admin/me sans code : ${me.status} ${JSON.stringify(me.body)}`);
    const t = await api('/admin/tableau', s1.access_token);
    t.status === 403 && t.body?.error?.code === 'ADMIN_MFA' ? ok('/admin/tableau sans code : 403 ADMIN_MFA') : ko(`/admin/tableau sans code : ${t.status} ${JSON.stringify(t.body)}`);
  }

  const f = await sb('/auth/v1/factors', { method: 'POST', token: s1.access_token, body: { factor_type: 'totp', friendly_name: 'Salon DZ Admin' } });
  f.totp?.secret && f.totp?.uri?.startsWith('otpauth://') ? ok('inscription Google Authenticator : secret + lien otpauth') : ko('pas de secret TOTP : ' + JSON.stringify(f));
  const ch = await sb(`/auth/v1/factors/${f.id}/challenge`, { method: 'POST', token: s1.access_token, body: {} });
  let refus = false;
  try {
    await sb(`/auth/v1/factors/${f.id}/verify`, { method: 'POST', token: s1.access_token, body: { challenge_id: ch.id, code: '000000' === totp(f.totp.secret) ? '111111' : '000000' } });
  } catch {
    refus = true;
  }
  refus ? ok('mauvais code refusé') : ko('un mauvais code est accepté');
  const ch2 = await sb(`/auth/v1/factors/${f.id}/challenge`, { method: 'POST', token: s1.access_token, body: {} });
  const v = await sb(`/auth/v1/factors/${f.id}/verify`, { method: 'POST', token: s1.access_token, body: { challenge_id: ch2.id, code: totp(f.totp.secret) } });
  aal(v.access_token) === 'aal2' ? ok('bon code → session aal2') : ko(`après le code : ${aal(v.access_token)}`);

  if (avecApi) {
    const t = await api('/admin/tableau', v.access_token);
    t.status === 200 ? ok('/admin/tableau avec code : 200') : ko(`/admin/tableau avec code : ${t.status} ${JSON.stringify(t.body)}`);
    // Session rafraîchie : le niveau aal2 doit survivre au renouvellement du jeton.
    const r = await sb('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: v.refresh_token } });
    aal(r.access_token) === 'aal2' ? ok('jeton renouvelé : toujours aal2') : ko('le renouvellement perd aal2');
    // Nouvelle connexion par mot de passe : retour à aal1, le code est redemandé.
    const s3 = await sb('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password: mdp } });
    const t3 = await api('/admin/salons', s3.access_token);
    t3.status === 403 && t3.body?.error?.code === 'ADMIN_MFA' ? ok('nouvelle connexion sans code : refusée') : ko(`nouvelle connexion sans code : ${t3.status}`);
  }
} catch (e) {
  ko(e.message);
} finally {
  if (userId) {
    await fetch(`${URL_SB}/rest/v1/platform_admins?user_id=eq.${userId}`, { method: 'DELETE', headers: adm });
    await fetch(`${URL_SB}/rest/v1/profiles?id=eq.${userId}`, { method: 'DELETE', headers: adm });
    const d = await fetch(`${URL_SB}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: adm });
    console.log(d.ok ? '  compte jetable supprimé' : `  ATTENTION : compte ${email} non supprimé (${d.status})`);
  }
}
