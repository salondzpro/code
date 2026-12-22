/**
 * PHOTO D'EXEMPLE et DÉLAI ENTRE DEUX RENDEZ-VOUS (22 déc. 2026, migration 0086) — contre la PRODUCTION.
 *
 *   node --env-file=.env scripts/check-photo-exemple.mjs
 *
 * Pro, cliente, autre cliente et salon jetables (`@salondz.test`), supprimés dans un `finally`.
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
  const email = `check-photo-${label}-${RUN}@salondz.test`;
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

let photo = null;
let photo2 = null;
try {
  const pro = await account('pro', 'pro', 'Karim Photo');
  const client = await account('client', 'client', 'Amel Photo', '+213550990178');
  const autre = await account('autre', 'client', 'Lina Photo', '+213550990179');
  const salon = await call('POST', '/v1/pro/salon', pro.token, {
    name: `Photo Barber ${RUN}`, wilayaCode: 16, city: 'Alger Centre', address: '12 rue Test', phone: '05 51 23 45 68', genderTarget: 'men', categoryIds: ['barbier'],
  });
  if (salon.status !== 201) throw new Error(`salon : ${salon.status} ${salon.text.slice(0, 200)}`);
  const sid = salon.json.id;
  const svc = await call('POST', '/v1/pro/services', pro.token, { name: 'Barbe', durationMinutes: 20, priceDa: 500 });
  if (!svc.json?.id) throw new Error(`prestation : ${svc.status}`);
  await db.from('salons').update({ is_published: true }).eq('id', sid);
  const jour = dayKey();
  const bk = await call('POST', '/v1/bookings', client.token, { salonId: sid, serviceIds: [svc.json.id], startsAt: `${jour}T10:00:00+01:00` });
  ok(bk.status === 201, `rendez-vous 10:00-10:20 (${bk.status})`);
  const id = bk.json.id;

  console.log('\n1. Délai entre deux rendez-vous');
  const heures = async () => {
    const r = await call('GET', `/v1/salons/${sid}/availability?serviceIds=${svc.json.id}&date=${jour}`);
    if (!r.json?.slots) throw new Error(`disponibilités : ${r.status} ${r.text.slice(0, 200)}`);
    return r.json.slots.map((x) => new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Algiers' }).format(new Date(x.startsAt)));
  };
  const suivante = (l) => l.find((h) => h > '10:00');
  ok(suivante(await heures()) === '10:20', 'aucun délai : 10:20 proposé (enchaîner)');
  const reg = await call('PATCH', '/v1/pro/salon', pro.token, { bufferMinutes: 30 });
  ok(reg.status === 200 && reg.json?.bufferMinutes === 30, `délai de 30 min enregistré (${reg.status})`);
  ok(suivante(await heures()) === '10:50', '30 min : 10:50 proposé');
  await call('PATCH', '/v1/pro/salon', pro.token, { bufferMinutes: 7 });
  ok(suivante(await heures()) === '10:27', '7 min (saisi à la minute) : 10:27 proposé');

  console.log('\n1 bis. Heures selon la prestation');
  const horaires = await db.from('opening_hours').select('opens_at, closes_at').eq('salon_id', sid).eq('day_of_week', new Date(`${jour}T12:00:00Z`).getUTCDay()).eq('is_closed', false);
  if (horaires.error) throw horaires.error;
  const min = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  const txt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const attendues = (duree, delai) => {
    const out = new Set();
    for (const h of horaires.data) {
      const [a, b] = [min(h.opens_at), min(h.closes_at)];
      // Rendez-vous de 10:00 à 10:20.
      for (const [x, y] of a <= 600 && b >= 620 ? [[a, 600 - delai], [620 + delai, b]] : [[a, b]]) {
        for (let m = x; m + duree <= y; m += duree + delai) out.add(txt(m));
        if (y === b && y - duree >= x) out.add(txt(y - duree));
      }
    }
    return [...out].sort();
  };
  ok(salon.json.slotsByDuration === false && salon.json.cancelMinHours === 1, 'nouveau salon hommes : toutes les 15 min, annulation 1 h');
  const pro2 = await account('pro2', 'pro', 'Samia Photo');
  const sf = await call('POST', '/v1/pro/salon', pro2.token, {
    name: `Photo Beauty ${RUN}`, wilayaCode: 16, city: 'Alger Centre', address: '12 rue Test', phone: '05 51 23 45 69', genderTarget: 'women', categoryIds: ['onglerie'],
  });
  ok(sf.status === 201 && sf.json?.slotsByDuration === true && sf.json?.cancelMinHours === 3, `nouveau salon femmes : selon la prestation, annulation 3 h (${sf.status})`);
  const longue = await call('POST', '/v1/pro/services', pro.token, { name: 'Soin long', durationMinutes: 120, priceDa: 3000 });
  const listeDe = async (sv) => {
    const r = await call('GET', `/v1/salons/${sid}/availability?serviceIds=${sv}&date=${jour}`);
    if (!r.json?.slots) throw new Error(`disponibilités : ${r.status} ${r.text.slice(0, 200)}`);
    return r.json.slots.map((x) => new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Algiers' }).format(new Date(x.startsAt)));
  };
  ok((await listeDe(longue.json.id)).length > 12, 'par défaut : toutes les 15 min');
  const mode = await call('PATCH', '/v1/pro/salon', pro.token, { bufferMinutes: 0, slotsByDuration: true });
  ok(mode.json?.slotsByDuration === true, `« selon la prestation » enregistré (${mode.status})`);
  for (const delai of [0, 10]) {
    await call('PATCH', '/v1/pro/salon', pro.token, { bufferMinutes: delai });
    for (const [nom, sv, duree] of [['2 h', longue.json.id, 120], ['20 min', svc.json.id, 20]]) {
      const l = await listeDe(sv);
      ok(l.length > 0 && l.join() === attendues(duree, delai).join(), `${nom}, délai ${delai} : ${l.slice(0, 5).join(' ')}${l.length > 5 ? ' …' : ''} ${l.at(-1)}`);
    }
  }
  const dernier = (await listeDe(longue.json.id)).at(-1);
  const rv = await call('POST', '/v1/bookings', autre.token, { salonId: sid, serviceIds: [longue.json.id], startsAt: `${jour}T${dernier}:00+01:00` });
  ok(rv.status === 201, `dernier créneau ${dernier} réservable (${rv.status})`);

  console.log('\n2. Photo d’exemple');
  const webp = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');
  const demande = { contentType: 'image/webp', size: webp.length };
  ok((await call('POST', `/v1/bookings/${id}/photo/upload-url`, autre.token, demande)).status === 404, 'autre cliente refusée');
  const u = await call('POST', `/v1/bookings/${id}/photo/upload-url`, client.token, demande);
  ok(u.status === 200 && !!u.json?.token, `adresse d’envoi (${u.status})`);
  ok((await call('POST', `/v1/bookings/${id}/photo`, client.token, { path: u.json.path })).status === 400, 'photo déclarée sans fichier refusée');
  photo = u.json.path;
  const pub = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const env = await pub.storage.from('references').uploadToSignedUrl(photo, u.json.token, webp, { contentType: 'image/webp' });
  ok(!env.error, `fichier déposé${env.error ? ` : ${env.error.message}` : ''}`);
  const dec = await call('POST', `/v1/bookings/${id}/photo`, client.token, { path: photo });
  ok(dec.status === 200 && dec.json?.referencePhotoPath === photo, `photo rattachée (${dec.status})`);
  const vue = await call('GET', `/v1/pro/bookings/${id}/photo`, pro.token);
  ok(vue.status === 200 && (await fetch(vue.json.url)).status === 200, 'le salon voit la photo');
  ok((await call('GET', `/v1/bookings/${id}/photo`, autre.token)).status === 404, 'une autre cliente ne la voit pas');
  ok(!(await fetch(`${SUPABASE_URL}/storage/v1/object/public/references/${photo}`)).ok, 'aucun accès public au fichier');

  const u2 = await call('POST', `/v1/bookings/${id}/photo/upload-url`, client.token, demande);
  photo2 = u2.json?.path ?? null;
  const env2 = await pub.storage.from('references').uploadToSignedUrl(photo2, u2.json.token, webp, { contentType: 'image/webp' });
  ok(!env2.error, 'deuxième fichier déposé');
  const dec2 = await call('POST', `/v1/bookings/${id}/photo`, client.token, { path: photo2, place: 2 });
  ok(dec2.status === 200 && dec2.json?.referencePhotoPath === photo && dec2.json?.secondReferencePhotoPath === photo2, `deuxième photo rattachée, la première gardée (${dec2.status})`);
  const vue2 = await call('GET', `/v1/pro/bookings/${id}/photo`, pro.token);
  ok(vue2.json?.urls?.length === 2 && vue2.json.url === vue2.json.urls[0], 'le salon voit les deux photos');

  console.log('\n3. Le salon désactive les photos');
  const off = await call('PUT', '/v1/pro/booking-guard', pro.token, { maxServices: 3, maxUpcoming: 2, clientPhotos: false });
  ok(off.json?.clientPhotos === false, 'réglage enregistré');
  const vieux = await call('PUT', '/v1/pro/booking-guard', pro.token, { maxServices: 3, maxUpcoming: 2 });
  ok(vieux.json?.clientPhotos === false, 'une ancienne application ne le rallume pas');
  ok((await call('GET', `/v1/salons/${sid}/booking-limits`)).json?.clientPhotos === false, 'la cliente ne voit plus l’option');
  ok((await call('POST', `/v1/bookings/${id}/photo/upload-url`, client.token, demande)).status === 403, 'envoi refusé par le serveur');
} catch (err) {
  failures++;
  console.error('\nÉCHEC :', err?.message ?? err);
} finally {
  if (photo) await db.storage.from('references').remove([photo, photo2].filter(Boolean)).catch(() => undefined);
  for (const id of users.reverse()) await db.auth.admin.deleteUser(id).catch(() => undefined);
  console.log('\nNettoyage : comptes jetables supprimés.');
}
if (failures) {
  console.error(`\n${failures} vérification(s) en échec.`);
  process.exit(1);
}
console.log('\nToutes les vérifications passent.');
process.exit(0);
