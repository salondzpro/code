/**
 * LA RÉSERVATION ARRIVE À L'ÉCRAN DU PRO SANS RIEN TOUCHER (24 déc. 2026) — contre la PRODUCTION.
 *   node --env-file=.env scripts/check-direct-ecran.mjs [site]
 * Vrai site, vrai Chrome, comptes et salon jetables (`@salondz.test`, supprimés dans un `finally`) :
 * écran ouvert ; écran qui vient de s'ouvrir ; réservation tombée AVANT que Supabase écoute la base (annonce
 * perdue, provoquée exprès) ; réseau vraiment coupé (temps réel compris) puis revenu.
 * DIST=apps/web/dist : essaie un site construit ici, servi à la place de la prod, AVANT de le publier.
 * Puis la même demande rejouée
 * (un seul rendez-vous) et une réservation pour quelqu'un d'autre.
 */
import { createClient } from '@supabase/supabase-js';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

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
const call = async (method, path, token, body, cle) => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...(cle ? { 'idempotency-key': cle } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* pas du JSON */ }
  return { status: res.status, json, text };
};
const users = [];
async function account(label, role, fullName, phone) {
  const email = `check-ecran-${label}-${RUN}@salondz.test`;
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
  return { id, token: login.access_token, session: login };
}
const dayKey = () => {
  for (let k = 2; k < 9; k++) {
    const d = new Date(Date.now() + k * 86_400_000);
    if (new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Algiers', weekday: 'short' }).format(d) !== 'Fri')
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(d);
  }
};

const SITE = process.argv[2] ?? 'https://salondz.com';
let nav = null;
try {
  const pro = await account('pro', 'pro', 'Karim Direct', '+213550990173');
  const clientes = [await account('a', 'client', 'Amel Direct', '+213550990171'), await account('b', 'client', 'Bilal Direct', '+213550990172')];
  const salon = await call('POST', '/v1/pro/salon', pro.token, { name: `Direct Ecran ${RUN}`, wilayaCode: 16, city: 'Alger Centre', address: '12 rue Test', phone: '05 51 23 45 67', genderTarget: 'men', categoryIds: ['barbier'] });
  if (salon.status !== 201) throw new Error(`salon : ${salon.status} ${salon.text.slice(0, 200)}`);
  const svc = await call('POST', '/v1/pro/services', pro.token, { name: 'Coupe', durationMinutes: 30, priceDa: 800 });
  await db.from('salons').update({ is_published: true, auto_confirm: false }).eq('id', salon.json.id);
  const limite = await call('PUT', '/v1/pro/booking-guard', pro.token, { maxServices: 3, maxUpcoming: 5 });
  if (limite.status >= 300) console.log('  (limites du salon inchangées :', limite.status, limite.text.slice(0, 160), ')');
  const jour = dayKey();
  const reserver = (c, h, cle, plus = {}) => call('POST', '/v1/bookings', c.token, { salonId: salon.json.id, serviceIds: [svc.json.id], startsAt: `${jour}T${h}:00+01:00`, ...plus }, cle);

  nav = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' });
  const page = await ctx.newPage();
  // Entre le site et Supabase : `muet` avale les annonces et retient « j'écoute la base » ; `coupe` ferme tout.
  let muet = false, coupe = false, retenus = [];
  const lignes = new Set();
  await page.routeWebSocket(/supabase\.co\/realtime/, (ws) => {
    if (coupe) return void ws.close({ code: 1001 });
    const serveur = ws.connectToServer();
    lignes.add(ws);
    ws.onMessage((m) => { if (!coupe) serveur.send(m); });
    serveur.onMessage((m) => {
      if (coupe) return;
      if (muet && String(m).includes('"postgres_changes",{')) return;
      if (muet && String(m).includes('"system"')) return void retenus.push(() => ws.send(m));
      ws.send(m);
    });
  });
  const couper = async () => { coupe = true; await ctx.setOffline(true); for (const w of lignes) await w.close({ code: 1001 }).catch(() => undefined); lignes.clear(); };
  const retablir = async () => { coupe = false; await ctx.setOffline(false); };
  if (process.env.DIST) {
    await ctx.route(`${SITE}/**`, (r) => {
      const p = join(process.env.DIST, decodeURIComponent(new URL(r.request().url()).pathname));
      return r.fulfill({ path: /\.[a-z0-9]+$/i.test(p) && existsSync(p) ? p : join(process.env.DIST, 'index.html') });
    });
  }
  if (process.env.CAPTURE) {
    page.on('websocket', (w) => { console.log('    ws ouvert'); w.on('framereceived', (d) => { const t = String(d.payload); if (/system|postgres_changes|error/.test(t)) console.log('    ws', t.slice(0, 220)); }); w.on('close', () => console.log('    ws fermé')); });
    page.on('response', (x) => { if (x.url().includes('api.salondz.com') && x.status() >= 400) console.log('    api', x.status(), x.url().slice(0, 120)); });
    page.on('pageerror', (e) => console.log('    erreur page', e.message.slice(0, 160)));
  }
  await page.goto(`${SITE}/robots.txt`);
  await page.evaluate((s) => localStorage.setItem('salondz-auth', JSON.stringify(s)), pro.session);
  const ecran = () => page.goto(`${SITE}/pro/reservations`, { waitUntil: 'commit' });
  const visible = async (h, max = 25_000) => { const t = Date.now(); while (Date.now() - t < max) { if (await page.evaluate((x) => document.body.innerText.includes(x), h).catch(() => false)) return Date.now() - t; await page.waitForTimeout(100); }
    if (process.env.CAPTURE) { await page.screenshot({ path: `${process.env.CAPTURE}/ecran-${h.replace(':', 'h')}.png` }); console.log('    vu :', page.url(), '|', (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 500)); }
    return null; };
  const dire = (ms, quoi) => ok(ms !== null, ms !== null ? `${quoi} : affiché en ${(ms / 1000).toFixed(1)} s` : `${quoi} : rien à temps`);

  await ecran(); await page.waitForTimeout(8_000);
  let r = await reserver(clientes[0], '10:15', `ecran-${RUN}-aaaaaaaa`);
  ok(r.status === 201, `réservation 10:15 (${r.status})`); dire(await visible('10:15'), 'écran déjà ouvert');
  const encore = await reserver(clientes[0], '10:15', `ecran-${RUN}-aaaaaaaa`);
  ok(encore.status === 201 && encore.json?.id === r.json?.id, 'même demande rejouée : le même rendez-vous, pas un second');

  await ecran(); await page.waitForTimeout(1_200);
  r = await reserver(clientes[1], '11:15');
  ok(r.status === 201, `réservation 11:15 (${r.status})`); dire(await visible('11:15'), 'écran en train de s’ouvrir');

  muet = true; await ecran(); await page.waitForTimeout(6_000);
  r = await reserver(clientes[0], '12:15');
  ok(r.status === 201, `réservation 12:15 (${r.status})`); await page.waitForTimeout(1_500);
  muet = false; retenus.forEach((f) => f()); dire(await visible('12:15'), 'annonce perdue avant l’écoute réelle');

  await page.waitForTimeout(3_000); await couper();
  r = await reserver(clientes[1], '14:15');
  ok(r.status === 201, `réservation 14:15 pendant la coupure (${r.status})`); await page.waitForTimeout(4_000);
  await retablir(); dire(await visible('14:15'), 'réseau revenu');

  // Fermée puis rouverte dans la minute : la copie de l'appareil s'affiche, mais doit être relue aussitôt.
  await page.waitForTimeout(3_000); await page.goto(`${SITE}/robots.txt`);
  r = await reserver(clientes[0], '16:15');
  ok(r.status === 201, `réservation 16:15, application fermée (${r.status})`);
  await ecran(); dire(await visible('16:15', 6_000), 'application rouverte dans la minute');

  r = await reserver(clientes[1], '15:15', undefined, { beneficiary: { fullName: 'Nadia Autre', phone: '0550990179' } });
  const ligne = (await db.from('bookings').select('client_id, client_name, booked_by, booked_by_name').eq('id', r.json?.id ?? '00000000-0000-0000-0000-000000000000').maybeSingle()).data;
  ok(r.status === 201 && ligne?.client_id === null && ligne?.client_name === 'Nadia Autre' && ligne?.booked_by === clientes[1].id && ligne?.booked_by_name === 'Bilal Direct', `pour quelqu’un d’autre : la personne et qui a réservé sont conservées (${r.status})`);
} catch (err) {
  failures++;
  console.error('\nÉCHEC :', err?.message ?? err);
} finally {
  if (nav) await nav.close().catch(() => undefined);
  for (const id of users.reverse()) await db.auth.admin.deleteUser(id).catch(() => undefined);
  const reste = await db.from('profiles').select('id', { count: 'exact', head: true }).in('id', users);
  console.log(`\nNettoyage : comptes jetables supprimés (reste ${reste.count ?? '?'}).`);
}
console.log(failures ? `\n${failures} vérification(s) en échec.` : '\nToutes les vérifications passent.');
process.exit(failures ? 1 : 0);
