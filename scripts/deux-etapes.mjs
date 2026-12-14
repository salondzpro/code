/**
 * Outil des contrôles (14 déc. 2026) : depuis la double authentification, l'administration exige une
 * session `aal2`. Pour un administrateur JETABLE, on installe un code Google Authenticator (TOTP de
 * Supabase) et on le saisit comme le ferait l'application — RFC 6238, HMAC-SHA1, 30 s.
 *
 *   import { sessionAal2 } from './deux-etapes.mjs';
 *   admin.token = await sessionAal2(admin.token);
 */
import { createHmac } from 'node:crypto';

const URL_SB = process.env.SUPABASE_URL;
const PUB = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

function base32(s) {
  const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += a.indexOf(c).toString(2).padStart(5, '0');
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}

/** Le code à 6 chiffres que Google Authenticator affiche maintenant pour cette clé. */
export function codeTotp(secret, t = Date.now()) {
  const c = Buffer.alloc(8);
  c.writeBigUInt64BE(BigInt(Math.floor(t / 1000 / 30)));
  const h = createHmac('sha1', base32(secret)).update(c).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

async function sb(chemin, token, body) {
  const r = await fetch(`${URL_SB}${chemin}`, {
    method: 'POST',
    headers: { apikey: PUB, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${chemin} → ${r.status} ${JSON.stringify(j).slice(0, 200)}`);
  return j;
}

/** Installe un code sur le compte du jeton et rend un jeton `aal2` (compte jetable seulement). */
export async function sessionAal2(token) {
  if (!URL_SB || !PUB) throw new Error('SUPABASE_URL et SUPABASE_PUBLISHABLE_KEY sont requis');
  const f = await sb('/auth/v1/factors', token, { factor_type: 'totp', friendly_name: `controle-${Date.now()}` });
  const ch = await sb(`/auth/v1/factors/${f.id}/challenge`, token);
  const v = await sb(`/auth/v1/factors/${f.id}/verify`, token, { challenge_id: ch.id, code: codeTotp(f.totp.secret) });
  return v.access_token;
}
