/**
 * Vérifie EN PRODUCTION les règles des avis (27 déc. 2026) :
 *
 *   node --env-file=.env scripts/check-avis.mjs
 *
 *   1. 24 h après une visite non notée : UNE relance, jamais deux, et AUCUN avis créé ;
 *   2. une visite déjà notée n'est pas relancée ;
 *   3. l'avis se modifie, par son auteur seulement, et la note du salon suit ;
 *   4. après 7 jours, le serveur refuse (REVIEW_LOCKED) ;
 *   5. « rendez-vous honorés » ne compte que les réservations en ligne, et une note de 1 ou 2 retire
 *      « Aucun problème signalé ».
 *
 * Comptes et salon jetables (@salondz.test), supprimés dans un `finally`.
 */
import { createClient } from '@supabase/supabase-js';

const API = process.env.CHECK_API_URL ?? 'https://api.salondz.com';
const { SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PUBLISHABLE_KEY, INTERNAL_CRON_TOKEN } = process.env;
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !SUPABASE_PUBLISHABLE_KEY || !INTERNAL_CRON_TOKEN) {
  console.error('SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PUBLISHABLE_KEY et INTERNAL_CRON_TOKEN sont requis (--env-file=.env).');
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
    headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* pas du JSON */
  }
  return { status: res.status, json, text };
};

const dateKeyDZ = (plusDays) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(new Date(Date.now() + plusDays * 86_400_000));
const inMin = (m) => new Date(Date.now() + m * 60_000).toISOString();

let proId = null;
const clients = [];
try {
  const creer = async (cle, role, nom) => {
    const email = `check-avis-${cle}-${RUN}@salondz.test`;
    const r = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { role, full_name: nom } });
    if (r.error) throw r.error;
    if (role === 'pro') proId = r.data.user.id;
    else clients.push(r.data.user.id);
    const l = await (await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) })).json();
    if (!l.access_token) throw new Error(`connexion impossible : ${cle}`);
    return { id: r.data.user.id, token: l.access_token };
  };
  const pro = await creer('pro', 'pro', 'Karim Avis');
  const lina = await creer('lina', 'client', 'Lina Test');
  const autre = await creer('autre', 'client', 'Autre Test');
  const token = pro.token;
  const salon = await call('POST', '/v1/pro/salon', token, {
    name: `Rappels Barber ${RUN}`, wilayaCode: 16, city: 'Alger Centre', address: '12 rue Test',
    phone: '05 51 23 45 67', genderTarget: 'men', categoryIds: ['barbier'],
  });
  if (salon.status !== 201) throw new Error(`création du salon : ${salon.status} ${salon.text.slice(0, 200)}`);
  const staffId = salon.json.staff[0].id;
  const svc = await call('POST', '/v1/pro/services', token, { name: 'Coupe', durationMinutes: 30, priceDa: 800 });
  const serviceId = svc.json?.id;
  if (!serviceId) throw new Error(`prestation : ${svc.status} ${svc.text.slice(0, 200)}`);
  console.log(`salon jetable : ${salon.json.slug}`);


  const visite = async (hour, finMin, client, source) => {
    const r = await call('POST', '/v1/pro/bookings', token, { serviceId, staffId, clientName: 'Client Test', startsAt: `${dateKeyDZ(3)}T${hour}:00+01:00` });
    if (r.status !== 201) throw new Error(`rendez-vous : ${r.status} ${r.text.slice(0, 200)}`);
    const u = await db.from('bookings').update({ client_id: client, source, status: 'completed', starts_at: inMin(finMin - 10), ends_at: inMin(finMin) }).eq('id', r.json.id);
    if (u.error) throw u.error;
    return r.json.id;
  };
  const tick = async () => (await fetch(`${API}/internal/cron/tick`, { method: 'POST', headers: { authorization: `Bearer ${INTERNAL_CRON_TOKEN}` } })).json();
  const relances = async (id) => ((await db.from('notifications').select('title, data').eq('booking_id', id)).data ?? []).filter((n) => n.data?.kind === 'review_reminder');
  const salonNote = async () => (await db.from('salons').select('rating_avg, rating_count').eq('id', salon.json.id).single()).data;
  const trust = async () => (await call('GET', `/v1/salons/${salon.json.id}/trust`, lina.token)).json;

  const muette = await visite('10:00', -25 * 60, lina.id, 'online');
  const notee = await visite('12:00', -26 * 60, lina.id, 'online');
  await visite('14:00', -27 * 60, lina.id, 'walk_in');
  const recente = await visite('16:00', -5 * 60, lina.id, 'online');

  const t0 = await trust();
  ok(t0?.honored === 3, `rendez-vous honorés : en ligne seulement (${t0?.honored})`);
  ok(t0?.noIssue === true, 'aucun problème signalé');

  const avis = await call('POST', `/v1/bookings/${notee}/review`, lina.token, { rating: 5, comment: 'Parfait' });
  ok(avis.status === 201, `avis donné (${avis.status})`);
  const t = await tick();
  ok(!t.erreurs?.includes('relance avis'), 'l’étape du cron passe sans erreur');
  await tick();
  ok((await relances(muette)).length === 1, 'visite non notée : une seule relance après deux passages');
  ok((await relances(notee)).length === 0, 'visite notée : aucune relance');
  ok((await relances(recente)).length === 0, 'visite de moins de 24 h : aucune relance');
  ok(((await db.from('reviews').select('id').eq('salon_id', salon.json.id)).data ?? []).length === 1, 'aucun avis créé à la place du client');

  ok((await call('GET', `/v1/bookings/${notee}/review`, lina.token)).json?.comment === 'Parfait', 'son avis se relit');
  ok((await call('PATCH', `/v1/bookings/${notee}/review`, autre.token, { rating: 1 })).status === 404, 'une autre personne ne peut pas le modifier');
  const modif = await call('PATCH', `/v1/bookings/${notee}/review`, lina.token, { rating: 2, comment: 'Finalement non' });
  ok(modif.status === 200 && modif.json?.rating === 2, `modification acceptée (${modif.status})`);
  ok(Number((await salonNote()).rating_avg) === 2, 'la note du salon suit');
  ok((await trust())?.noIssue === false, 'une note de 2 retire « Aucun problème signalé »');

  await db.from('reviews').update({ created_at: inMin(-8 * 24 * 60) }).eq('booking_id', notee);
  const tard = await call('PATCH', `/v1/bookings/${notee}/review`, lina.token, { rating: 5 });
  ok(tard.status === 409 && /REVIEW_LOCKED/.test(tard.text), `après 7 jours : refusé (${tard.status})`);
} catch (err) {
  failures++;
  console.error('\nÉCHEC :', err?.message ?? err);
} finally {
  if (proId) await db.auth.admin.deleteUser(proId);
  for (const id of clients) await db.auth.admin.deleteUser(id);
  console.log('\nNettoyage : comptes jetables supprimés.');
}
if (failures) {
  console.error(`\n${failures} vérification(s) en échec.`);
  process.exit(1);
}
console.log('\nToutes les vérifications passent.');
