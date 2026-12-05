/**
 * LE CLIENT VOIT EN DIRECT LA RÉPONSE DU SALON (5 déc. 2026) — contre la PRODUCTION.
 *
 *   node --env-file=.env scripts/check-client-realtime.mjs
 *
 * Un pro et un client jetables (`@salondz.test`), un salon à validation manuelle. Le client réserve
 * (« Demande envoyée ») puis écoute SES rendez-vous comme l'application (`useRealtimeMyBookings` :
 * Realtime, `bookings` filtré sur `client_id`, avec sa session et la RLS). Le pro confirme, puis
 * annule : chaque changement doit arriver au client en quelques secondes, sans rien actualiser.
 * Comptes supprimés dans un `finally` (le salon part avec le compte du pro).
 */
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
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* pas du JSON */ }
  return { status: res.status, json, text };
};
const users = [];
async function account(label, role, fullName, phone) {
  const email = `check-rt-${label}-${RUN}@salondz.test`;
  const created = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { role, full_name: fullName } });
  if (created.error) throw created.error;
  const id = created.data.user.id;
  users.push(id);
  const up = await db.from('profiles').update({ full_name: fullName, role, ...(phone ? { phone } : {}) }).eq('id', id);
  if (up.error) throw up.error;
  const login = await (await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }),
  })).json();
  if (!login.access_token) throw new Error(`connexion ${label} impossible`);
  return { id, token: login.access_token, refresh: login.refresh_token };
}
const dayKey = () => {
  for (let k = 2; k < 9; k++) {
    const d = new Date(Date.now() + k * 86_400_000);
    if (new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Algiers', weekday: 'short' }).format(d) !== 'Fri')
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(d);
  }
};

let sb = null;
try {
  const pro = await account('pro', 'pro', 'Karim Direct');
  const client = await account('client', 'client', 'Amel Direct', '+213550990177');
  const salon = await call('POST', '/v1/pro/salon', pro.token, {
    name: `Direct Barber ${RUN}`, wilayaCode: 16, city: 'Alger Centre', address: '12 rue Test', phone: '05 51 23 45 67', genderTarget: 'men', categoryIds: ['barbier'],
  });
  if (salon.status !== 201) throw new Error(`salon : ${salon.status} ${salon.text.slice(0, 200)}`);
  const svc = await call('POST', '/v1/pro/services', pro.token, { name: 'Coupe', durationMinutes: 30, priceDa: 800 });
  if (!svc.json?.id) throw new Error(`prestation : ${svc.status}`);
  await db.from('salons').update({ is_published: true, auto_confirm: false }).eq('id', salon.json.id);

  console.log('\n1. Le client réserve : « Demande envoyée »');
  const bk = await call('POST', '/v1/bookings', client.token, { salonId: salon.json.id, serviceIds: [svc.json.id], startsAt: `${dayKey()}T10:00:00+01:00` });
  ok(bk.status === 201 && bk.json?.status === 'pending', `demande créée (${bk.status}, ${bk.json?.status})`);

  console.log('\n2. Le client écoute ses rendez-vous en direct (comme l’application)');
  sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  await sb.auth.setSession({ access_token: client.token, refresh_token: client.refresh });
  sb.realtime.setAuth(client.token);
  const events = [];
  const subscribed = new Promise((resolve, reject) => {
    sb.channel(`check-rt-${RUN}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings', filter: `client_id=eq.${client.id}` }, (p) =>
        events.push({ at: Date.now(), status: p.new?.status }),
      )
      .subscribe((s) => (s === 'SUBSCRIBED' ? resolve() : s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' ? reject(new Error(s)) : null));
  });
  await subscribed;
  ok(true, 'abonné au canal (session du client, RLS)');
  const attendre = async (statut, depuis) => {
    for (let i = 0; i < 100; i++) {
      const e = events.find((x) => x.status === statut && x.at >= depuis);
      if (e) return e.at - depuis;
      await new Promise((r) => setTimeout(r, 100));
    }
    return null;
  };

  console.log('\n3. Le salon CONFIRME → le client le voit sans actualiser');
  let t0 = Date.now();
  const conf = await call('POST', `/v1/pro/bookings/${bk.json.id}/status`, pro.token, { status: 'confirmed' });
  ok(conf.status === 200, `confirmation par le salon (${conf.status})`);
  let ms = await attendre('confirmed', t0);
  ok(ms !== null, ms !== null ? `reçu par le client en ${(ms / 1000).toFixed(1)} s` : 'rien reçu en 10 s');

  console.log('\n4. Le salon ANNULE → le client le voit sans actualiser');
  t0 = Date.now();
  const an = await call('POST', `/v1/pro/bookings/${bk.json.id}/cancel`, pro.token, { reason: 'Contrôle automatique' });
  ok(an.status === 200 || an.status === 204, `annulation par le salon (${an.status})`);
  ms = await attendre('cancelled', t0);
  ok(ms !== null, ms !== null ? `reçu par le client en ${(ms / 1000).toFixed(1)} s` : 'rien reçu en 10 s');
} catch (err) {
  failures++;
  console.error('\nÉCHEC :', err?.message ?? err);
} finally {
  if (sb) await sb.removeAllChannels().catch(() => undefined);
  for (const id of users.reverse()) await db.auth.admin.deleteUser(id).catch(() => undefined);
  console.log('\nNettoyage : comptes jetables supprimés.');
}
if (failures) {
  console.error(`\n${failures} vérification(s) en échec.`);
  process.exit(1);
}
console.log('\nToutes les vérifications passent.');
process.exit(0);
