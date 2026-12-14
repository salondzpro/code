/**
 * MESSAGE DE L'ÉQUIPE À UN PROFESSIONNEL (5 déc. 2026) — contre la PRODUCTION.
 *
 *   node --env-file=.env scripts/check-pro-message.mjs
 *
 * Administrateur (owner), pro et salon jetables (`@salondz.test`). Le pro a un téléphone de
 * l'application Pro (faux jeton Firebase). L'administrateur envoie « Compléter son salon » par
 * NOTIFICATION seulement (pas d'e-mail vers une adresse de test) : la notification est créée pour le pro,
 * avec le nom du salon et l'écran à ouvrir, et part vers Firebase (qui retire le faux appareil). Refus :
 * aucun canal (400), compte non administrateur (403). Tout est supprimé dans un `finally`.
 */
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { sessionAal2 } from './deux-etapes.mjs';

const API = process.env.CHECK_API_URL ?? 'https://api.salondz.com';
const { SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PUBLISHABLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !SUPABASE_PUBLISHABLE_KEY) {
  console.error('SUPABASE_URL, SUPABASE_SECRET_KEY et SUPABASE_PUBLISHABLE_KEY sont requis (--env-file=.env).');
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const RUN = Date.now().toString(36);
const PASSWORD = `Check-${RUN}-Aa1!`;
let failures = 0;
const ok = (cond, msg) => {
  if (!cond) failures++;
  console.log(`  ${cond ? '✔' : '✘'} ${msg}`);
};
const call = async (method, path, token, body) => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* pas du JSON */ }
  return { status: res.status, json, text };
};
const users = [];
async function account(label, role, fullName) {
  const email = `check-msg-${label}-${RUN}@salondz.test`;
  const created = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { role, full_name: fullName } });
  if (created.error) throw created.error;
  const id = created.data.user.id;
  users.push(id);
  await db.from('profiles').update({ full_name: fullName, role }).eq('id', id);
  const login = await (await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }),
  })).json();
  if (!login.access_token) throw new Error(`connexion ${label} impossible`);
  return { id, token: login.access_token };
}
const fakeFcm = () => `${crypto.randomBytes(8).toString('base64url')}:APA91b${crypto.randomBytes(100).toString('base64url')}`;

let adminId = null;
try {
  const admin = await account('admin', 'client', 'Admin Message');
  adminId = admin.id;
  const up = await db.from('platform_admins').upsert({ user_id: admin.id, level: 'owner', disabled_at: null }, { onConflict: 'user_id' });
  if (up.error) throw up.error;
  admin.token = await sessionAal2(admin.token); // double authentification (14 déc. 2026)
  const pro = await account('pro', 'pro', 'Nadia Message');
  const salon = await call('POST', '/v1/pro/salon', pro.token, {
    name: `Atelier Test ${RUN}`, wilayaCode: 16, city: 'Alger Centre', address: '12 rue Test', phone: '05 51 23 45 67', genderTarget: 'women', categoryIds: ['coiffure'],
  });
  if (salon.status !== 201) throw new Error(`salon : ${salon.status} ${salon.text.slice(0, 200)}`);
  const tok = fakeFcm();
  const reg = await call('POST', '/v1/me/push-tokens', pro.token, { token: tok, platform: 'android', appId: 'pro.salondz.app' });
  ok(reg.status === 204, `téléphone de l'application Pro inscrit (${reg.status})`);

  console.log('\n1. L’administrateur envoie « Compléter son salon » par notification');
  const r = await call('POST', `/v1/admin/salons/${salon.json.id}/message`, admin.token, { message: 'completer', email: false, push: true });
  ok(r.status === 200 && r.json?.push === 'queued' && r.json?.devices === 1, `envoyé (${r.status} ${r.text.slice(0, 120)})`);
  await new Promise((res) => setTimeout(res, 6000));
  const n = (await db.from('notifications').select('title, body, data, push_outcome').eq('user_id', pro.id)).data ?? [];
  const m = n.find((x) => x.data?.kind === 'admin_message');
  ok(!!m, 'notification créée pour le pro');
  ok(!!m && m.title.includes(`Atelier Test ${RUN}`), `titre personnalisé (« ${m?.title} »)`);
  ok(m?.data?.url === '/pro/catalogue', `ouvre l’écran des prestations (${m?.data?.url})`);
  const restants = (await db.from('push_tokens').select('token').eq('user_id', pro.id)).data ?? [];
  ok(!restants.some((x) => x.token === tok), `Firebase contacté : faux appareil retiré (${m?.push_outcome})`);
  const journal = (await db.from('admin_audit').select('action, reason').eq('target_id', salon.json.id).eq('action', 'pro_message')).data ?? [];
  ok(journal.length === 1, `inscrit au journal (${journal[0]?.reason})`);

  console.log('\n2. Refus');
  const rien = await call('POST', `/v1/admin/salons/${salon.json.id}/message`, admin.token, { message: 'completer', email: false, push: false });
  ok(rien.status === 400, `aucun canal choisi : refusé (${rien.status})`);
  const pasAdmin = await call('POST', `/v1/admin/salons/${salon.json.id}/message`, pro.token, { message: 'completer', email: false, push: true });
  ok(pasAdmin.status === 403 || pasAdmin.status === 401, `compte non administrateur : refusé (${pasAdmin.status})`);
} catch (err) {
  failures++;
  console.error('\nÉCHEC :', err?.message ?? err);
} finally {
  if (adminId) {
    await db.from('admin_audit').delete().eq('actor_id', adminId).then(() => undefined, () => undefined);
    await db.from('platform_admins').delete().eq('user_id', adminId).then(() => undefined, () => undefined);
  }
  for (const id of users.reverse()) await db.auth.admin.deleteUser(id).catch(() => undefined);
  console.log('\nNettoyage : comptes jetables supprimés.');
}
if (failures) {
  console.error(`\n${failures} vérification(s) en échec.`);
  process.exit(1);
}
console.log('\nToutes les vérifications passent.');
process.exit(0);
