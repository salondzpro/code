/**
 * Contrôle du BOUCLIER ANTI-FRAUDE DES APPAREILS contre la prod (11 déc. 2026, `lib/appareils.ts`).
 *   node --env-file=.env scripts/check-fraude.mjs
 * 1. un appareil neuf passe ; 2. un interdit de test (appareil) est refusé en 403 DEVICE_BLOCKED ;
 * 3. EN CHAÎNE : l'empreinte et le second identifiant portés par la requête refusée deviennent
 *    interdits ; 4. l'empreinte ne bloque qu'avec une IP déjà vue ; 5. `/v1/device/status`.
 * Tout ce qui est créé porte le préfixe `zzcheck` et est supprimé à la fin.
 */
import pg from 'pg';

const API = process.env.API_URL ?? 'https://api.salondz.com';
const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await c.connect();
const id = (p) => `zzcheck${p}${Math.random().toString(36).slice(2, 10)}`;
const banni = id('b');
const second = id('s');
const empreinte = id('f');
const neuf = id('n');
let echecs = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? '✔' : '✘'} ${msg}`);
  if (!cond) echecs++;
};
const appel = (device, path = '/v1/plans') => fetch(`${API}${path}`, { headers: { 'X-Salondz-Device': device } });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let r = await appel(`v=${neuf}`);
  ok(r.status === 200, `appareil neuf accepté (${r.status})`);

  await c.query(`insert into public.fraud_bans (kind, value, reason) values ('device', $1, 'zzcheck contrôle')`, [`v:${banni}`]);
  await pause(32_000); // les interdits sont relus toutes les 30 s

  r = await appel(`v=${banni}`);
  const corps = await r.json().catch(() => ({}));
  ok(r.status === 403 && corps?.error?.code === 'DEVICE_BLOCKED', `appareil interdit refusé (${r.status} ${corps?.error?.code})`);

  r = await appel(`n=${second};v=${banni};f=${empreinte}`);
  ok(r.status === 403, `requête mêlée refusée (${r.status})`);
  await pause(2500);
  const chaine = await c.query(`select kind, value, ips from public.fraud_bans where value = any($1) and lifted_at is null`, [[`n:${second}`, `f:${empreinte}`]]);
  ok(chaine.rows.some((x) => x.value === `n:${second}`), 'en chaîne : le second identifiant est interdit');
  const fp = chaine.rows.find((x) => x.value === `f:${empreinte}`);
  ok(!!fp && fp.ips.length > 0, `en chaîne : l'empreinte est interdite avec l'IP vue (${fp?.ips?.join(', ')})`);

  await pause(32_000);
  r = await appel(`v=${id('x')};f=${empreinte}`);
  ok(r.status === 403, `même empreinte, même IP, autre navigateur : refusé (${r.status})`);

  r = await appel(`v=${banni}`, '/v1/device/status');
  const st = await r.json().catch(() => ({}));
  ok(r.status === 200 && st.blocked === true, `/v1/device/status dit bloqué (${r.status} ${JSON.stringify(st)})`);
  r = await appel(`v=${id('y')}`, '/v1/device/status');
  const st2 = await r.json().catch(() => ({}));
  ok(st2.blocked === false, 'appareil propre : non bloqué');
} finally {
  await c.query(`delete from public.fraud_bans where value like '%zzcheck%' or reason like 'zzcheck%'`);
  await c.query(`delete from public.fraud_events where exists (select 1 from unnest(devices) d where d like '%zzcheck%')`);
  await c.query(`delete from public.device_sightings where device like '%zzcheck%'`);
  await c.end();
}
console.log(echecs ? `\n${echecs} échec(s)` : '\nTout est bon.');
process.exit(echecs ? 1 : 0);
