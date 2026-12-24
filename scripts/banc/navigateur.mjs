/**
 * LE SITE SANS RÉSEAU, dans un vrai Chrome, sur le banc local (`banc.mjs serve` lancé).
 *   BANC_WEB=<dossier du site construit vers le banc> node scripts/banc/navigateur.mjs
 */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { chromium } from 'playwright-core';
import { PORTS, jeton } from './banc.mjs';

const WEB = process.env.BANC_WEB;
const T = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.json': 'application/json', '.txt': 'text/plain', '.webmanifest': 'application/json' };
const site = http.createServer(async (q, r) => {
  const c = decodeURIComponent(q.url.split('?')[0]);
  const f = path.join(WEB, path.extname(c) ? c : 'index.html');
  try { const d = await readFile(f); r.setHeader('content-type', T[path.extname(f)] ?? 'application/octet-stream'); r.end(d); } catch { r.statusCode = 404; r.end(); }
}).listen(9000, '127.0.0.1');
const base = new pg.Pool({ connectionString: `postgres://postgres@127.0.0.1:${PORTS.pg}/banc`, max: 2 });
let ok = true;
const verdict = (n, b, d = '') => { ok &&= !!b; console.log(`${b ? 'OK   ' : 'ÉCHEC'} ${n} ${d}`); };
const attendre = async (f, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 200)); } return null; };

await base.query(`update bookings set status='pending' where id = (select id from bookings where status='confirmed' and client_id is not null and starts_at > now() + interval '1 day' order by starts_at limit 1) and not exists (select 1 from bookings where status='pending' and starts_at > now() + interval '1 day')`);
const rdv = (await base.query(`select b.id, b.client_name, s.owner_id from bookings b join salons s on s.id=b.salon_id where b.status='pending' and b.starts_at > now() + interval '1 day' order by b.starts_at limit 1`)).rows[0];
const uid = rdv.owner_id;
const session = async (exp) => {
  const maintenant = Math.floor(Date.now() / 1000);
  const access_token = await jeton({ sub: uid, role: 'authenticated', email: 'pro@banc.invalid', portail: 'pro', amr: [{ method: 'password', timestamp: maintenant }] });
  return JSON.stringify({ access_token, refresh_token: 'banc', token_type: 'bearer', expires_in: exp, expires_at: maintenant + exp, user: { id: uid, email: 'pro@banc.invalid', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } });
};
const nav = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' });
const page = await ctx.newPage();
const erreurs = []; page.on('pageerror', (e) => erreurs.push(e.message));
let recu = 0; page.on('response', async (r) => { if (r.url().includes(':' + PORTS.api)) recu += (await r.body().catch(() => Buffer.alloc(0))).length; });
let coupe = false, tentatives = 0;
await ctx.route((u) => [String(PORTS.api), String(PORTS.passerelle)].includes(u.port), (r) => { if (coupe) { tentatives++; return r.abort('internetdisconnected'); } return r.continue(); });
await page.goto('http://localhost:9000/robots.txt').catch(() => {});
await page.evaluate((s) => { localStorage.setItem('salondz-auth', s); localStorage.setItem('salondz:locale', 'fr'); }, await session(36000));
const voir = (t) => page.evaluate((x) => document.body.innerText.includes(x), t);
const cap = (n) => page.screenshot({ path: path.join(process.env.BANC_DIR, `log/nav-${n}.png`) });

const fiche = `http://localhost:9000/pro/rendez-vous/${rdv.id}`;
await page.goto(fiche);
verdict('en ligne : la fiche s’ouvre', await attendre(() => voir('Prestation')), `· ${(recu / 1024).toFixed(0)} Ko d’API`);
await cap('1-fiche');
await page.goto('http://localhost:9000/pro/agenda'); await page.waitForTimeout(4000); await cap('2-agenda');
await page.waitForTimeout(1500);
const cles = () => page.evaluate(() => Object.keys(localStorage).filter((k) => /copie|:file:/.test(k)).map((k) => [k.split(':').slice(0, 2).join(':'), localStorage.getItem(k).length]));
verdict('copie gardée sur l’appareil', (await cles()).some(([k]) => k === 'salondz:copie'), JSON.stringify(await cles()));

await page.goto('http://localhost:9000/robots.txt');
await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('salondz:copie')) { const c = JSON.parse(localStorage.getItem(k)); c.q.forEach((x) => (x.t -= 3600e3)); localStorage.setItem(k, JSON.stringify(c)); } }); // vue il y a une heure
coupe = true;
let t = Date.now();
await page.goto(fiche);
const autre = (await base.query(`select b.id from bookings b where b.salon_id=(select salon_id from bookings where id=$1) and b.id<>$1 and b.status='confirmed' and b.starts_at::date = now()::date limit 1`, [rdv.id])).rows[0];
verdict('réseau coupé, application rouverte : la fiche s’affiche', await attendre(() => voir('Prestation')), `en ${Date.now() - t} ms`);
await cap('3-coupe');
verdict('le message « Pas de réseau » apparaît', await attendre(() => voir('Pas de réseau'), 12000));
if (autre) { await page.goto(`http://localhost:9000/pro/rendez-vous/${autre.id}`); verdict('fiche JAMAIS ouverte, réseau coupé : lue dans l’agenda gardé', await attendre(() => voir('Prestation'), 12000)); await page.goto(fiche); await page.waitForTimeout(1500); }
await cap('4-message');

const bouton = page.getByRole('button', { name: /^(Confirmer|Accepter|Valider)/ }).first();
await bouton.click({ timeout: 5000 }).catch((e) => console.log('   bouton :', e.message.split('\n')[0]));
t = Date.now();
const enFile = () => page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('salondz:file:') && localStorage.getItem(k).includes('/status')));
verdict('« Confirmer » sans réseau : geste gardé', await attendre(enFile, 12000), `en ${Date.now() - t} ms`);
verdict('un message le dit', await attendre(() => voir('Action gardée'), 3000));
await page.waitForTimeout(600); await cap('5-garde');
await page.goto(fiche); await page.waitForTimeout(1500);
verdict('la file survit à la fermeture de l’application', await enFile());

await page.evaluate((s) => localStorage.setItem('salondz-auth', s), await session(-3600));
await page.goto(fiche);
verdict('jeton expiré ET réseau coupé : toujours connecté', await attendre(() => voir('Prestation'), 12000), `· ${page.url().replace('http://localhost:9000', '')}`);
await cap('6-expire');
await page.evaluate((s) => localStorage.setItem('salondz-auth', s), await session(36000));

await page.goto(fiche); await page.waitForTimeout(1500);
coupe = false; // sans prévenir : aucun événement « online »
const st = await attendre(async () => { const s = (await base.query('select status from bookings where id=$1', [rdv.id])).rows[0].status; return s === 'confirmed' && s; }, 15000);
verdict('réseau revenu : le geste part tout seul', st, `· statut ${st}`);
await page.waitForTimeout(800); await cap('7-retour');
verdict('file vidée', await attendre(async () => !(await cles()).some(([k]) => k === 'salondz:file'), 5000));

await page.goto('http://localhost:9000/pro'); await page.waitForTimeout(4000); await cap('8-accueil');
await page.goto('http://localhost:9000/pro/compte'); await page.waitForTimeout(2500); await cap('9-compte');
const dec = page.getByText(/^(Se déconnecter|Déconnexion)$/).first();
await dec.click({ timeout: 6000 }).catch((e) => console.log('   déconnexion :', e.message.split('\n')[0]));
await page.waitForTimeout(1500);
const encore = page.getByRole('button', { name: /déconnecter|Déconnexion/i }).last();
if ((await cles()).length) await encore.click({ timeout: 3000 }).catch(() => {});
verdict('déconnexion : plus aucune donnée sur l’appareil', await attendre(async () => (await cles()).length === 0, 10000), JSON.stringify(await cles()));
await cap('10-sortie');
verdict('aucune erreur JavaScript', !erreurs.length, erreurs.slice(0, 3).join(' | '));
await base.query(`update bookings set status='pending' where id=$1`, [rdv.id]);
await nav.close(); site.close(); await base.end(); process.exit(ok ? 0 : 1);
