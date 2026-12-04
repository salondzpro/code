/**
 * SESSIONS PAR APPAREIL ET NOTIFICATIONS À LA DÉCONNEXION (4 déc. 2026) — contre la PRODUCTION.
 *
 *   node --env-file=.env scripts/check-session-logout.mjs
 *
 * Un compte client jetable (`@salondz.test`) se connecte sur DEUX « téléphones » (deux sessions), chacun
 * inscrit aux notifications de l'application cliente. Le téléphone A se déconnecte comme l'application
 * (fermeture de SA session, sans retirer son jeton, comme une déconnexion hors réseau) :
 *   - la session B reste valide (une déconnexion ne déconnecte plus les autres appareils) ;
 *   - l'envoi n'a plus le droit de servir A (`push_sessions_alive`), B oui ;
 *   - `POST /v1/push-tokens/forget` retire A sans session.
 * Le compte est supprimé dans un `finally`.
 */
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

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
    headers: { 'X-Salondz-App': 'client', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return res.status;
};
const fakeFcm = () => `${crypto.randomBytes(8).toString('base64url')}:APA91b${crypto.randomBytes(100).toString('base64url')}`;
const sessionId = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).session_id;

let userId = null;
try {
  const email = `check-session-${RUN}@salondz.test`;
  const created = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { role: 'client', full_name: 'Test Session' } });
  if (created.error) throw created.error;
  userId = created.data.user.id;
  await db.from('profiles').update({ full_name: 'Test Session', role: 'client', phone: '+213550199001' }).eq('id', userId);

  // Deux téléphones = deux clients Supabase, comme deux applications installées.
  const tel = () => createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const A = tel();
  const B = tel();
  const la = await A.auth.signInWithPassword({ email, password: PASSWORD });
  const lb = await B.auth.signInWithPassword({ email, password: PASSWORD });
  if (la.error || lb.error) throw la.error ?? lb.error;
  const jwtA = la.data.session.access_token;
  const jwtB = lb.data.session.access_token;
  const sA = sessionId(jwtA);
  const sB = sessionId(jwtB);

  console.log('\n1. Deux téléphones connectés au même compte');
  ok(sA && sB && sA !== sB, 'deux sessions distinctes');
  const tA = fakeFcm();
  const tB = fakeFcm();
  ok((await call('POST', '/v1/me/push-tokens', jwtA, { token: tA, platform: 'android', appId: 'dz.salondz.app' })) === 204, 'téléphone A inscrit aux notifications');
  ok((await call('POST', '/v1/me/push-tokens', jwtB, { token: tB, platform: 'android', appId: 'dz.salondz.app' })) === 204, 'téléphone B inscrit aux notifications');
  ok((await call('POST', '/v1/me/push-tokens', jwtA, { token: fakeFcm(), platform: 'android' })) === 400, 'téléphone sans application déclarée : refusé (400)');

  console.log('\n2. Le téléphone A se déconnecte (sa session seulement, comme l’application)');
  const out = await A.auth.signOut({ scope: 'local' });
  ok(!out.error, 'déconnexion de A acceptée par le serveur');
  const rpc = await db.rpc('push_sessions_alive', { p_ids: [sA, sB] });
  ok(!rpc.error, 'fonction push_sessions_alive présente en base (migration 0069)');
  const vivantes = rpc.data ?? [];
  const ids = vivantes.map((x) => (typeof x === 'string' ? x : x.push_sessions_alive));
  ok(!ids.includes(sA), 'la session de A est fermée côté serveur : A ne reçoit plus rien');
  ok(ids.includes(sB), 'la session de B reste ouverte : B reçoit toujours');
  const ub = await B.auth.getUser(jwtB);
  ok(!!ub.data.user && !ub.error, 'le téléphone B reste connecté (session illimitée par appareil)');
  const rb = await B.auth.refreshSession({ refresh_token: lb.data.session.refresh_token });
  ok(!!rb.data.session && !rb.error, 'B peut toujours renouveler sa session');

  console.log('\n3. Retrait sans session (déconnexion faite hors réseau)');
  ok((await call('POST', '/v1/push-tokens/forget', null, { token: tA })) === 204, 'oubli de A accepté (204)');
  const reste = ((await db.from('push_tokens').select('token').eq('user_id', userId)).data ?? []).map((r) => r.token);
  ok(!reste.includes(tA), 'A n’est plus inscrit');
  ok(reste.includes(tB), 'B est toujours inscrit');
} catch (err) {
  failures++;
  console.error('Erreur :', err.message ?? err);
} finally {
  if (userId) {
    await db.from('push_tokens').delete().eq('user_id', userId);
    await db.auth.admin.deleteUser(userId).catch(() => undefined);
    console.log('\nNettoyage : compte jetable supprimé.');
  }
}
console.log(failures ? `\n${failures} échec(s).` : '\nToutes les vérifications passent.');
process.exit(failures ? 1 : 0);
