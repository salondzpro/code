#!/usr/bin/env node
/**
 * ESSAIS SUR LE BANC LOCAL (`banc.mjs serve` lancé) — jamais sur la production.
 *   node scripts/banc/essais.mjs [lectures|charge|concurrence|reponsePerdue|rappels|panne|tout]
 * Mesure le temps et le NOMBRE de requêtes base par appel, puis rejoue ce qui casse en vrai : trente
 * personnes sur le même créneau, reprises en parallèle, serveur tué au milieu d'une réservation.
 */
import pg from 'pg';
import { PORTS, jeton } from './banc.mjs';

const API = `http://127.0.0.1:${PORTS.api}`;
const base = new pg.Pool({ connectionString: `postgres://postgres@127.0.0.1:${PORTS.pg}/banc`, max: 4 });
const id = (l, n) => `00000000-0000-4000-${l}000-${String(n).padStart(12, '0')}`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const jetons = new Map();
const acces = async (l, n) => {
  const k = l + n;
  if (!jetons.has(k)) jetons.set(k, await jeton({ sub: id(l, n), role: 'authenticated', email: `${l}${n}@banc.invalid`, portail: l === 'a' ? 'pro' : 'client', amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }] }));
  return jetons.get(k);
};
let ip = 0;
async function appel(methode, chemin, { qui, corps, cle } = {}) {
  const t = performance.now();
  const h = { 'x-forwarded-for': `10.${(++ip >> 16) & 255}.${(ip >> 8) & 255}.${ip & 255}` };
  if (qui) h.authorization = `Bearer ${await acces(...qui)}`;
  if (corps) h['content-type'] = 'application/json';
  if (cle) h['idempotency-key'] = cle;
  try {
    const r = await fetch(API + chemin, { method: methode, headers: h, body: corps ? JSON.stringify(corps) : undefined });
    const texte = await r.text();
    return { s: r.status, ms: performance.now() - t, o: texte.length, rejoue: r.headers.get('idempotency-replayed') === 'true', j: texte ? JSON.parse(texte) : null };
  } catch (e) {
    return { s: 0, ms: performance.now() - t, o: 0, j: { error: { code: String(e.cause?.code ?? e.message) } } };
  }
}
const compte = async () => (await fetch(`http://127.0.0.1:${PORTS.passerelle}/_banc`)).json();
const p = (t, q) => t.sort((a, b) => a - b)[Math.min(t.length - 1, Math.floor(t.length * q))];
const resume = (t) => `p50 ${p(t, 0.5).toFixed(0)} ms · p95 ${p(t, 0.95).toFixed(0)} ms`;
const bilan = (rs) => JSON.stringify(rs.reduce((m, r) => { const k = r.s + (r.j?.error ? ' ' + r.j.error.code : r.rejoue ? ' rejouée' : ''); m[k] = (m[k] ?? 0) + 1; return m; }, {}));

/** Un créneau vraiment libre d'un salon, dans `jours` jours. */
async function creneau(salon, jours, rang = 0) {
  const sv = (await base.query('select id from services where salon_id=$1 order by sort_order limit 1', [id('c', salon)])).rows[0].id;
  const r = await base.query(`select distinct slot_start from get_available_slots_for($1, 30, ((now() at time zone 'Africa/Algiers')::date + $2::int)) order by 1 offset $3 limit 1`, [id('c', salon), jours, rang]);
  return { salonId: id('c', salon), serviceIds: [sv], startsAt: r.rows[0].slot_start.toISOString() };
}
const nettoyer = () => base.query(`delete from bookings where created_at > now() - interval '3 hours' and notes = 'banc'; delete from booking_attempts; delete from idempotency_keys;`);
let ok = true;
const verdict = (nom, bon, detail) => { ok &&= bon; console.log(`${bon ? 'OK   ' : 'ÉCHEC'} ${nom} — ${detail}`); };

async function lectures() {
  const jour = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  const de = new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10), a = new Date(Date.now() + 23 * 864e5).toISOString().slice(0, 10);
  const sv = (await base.query('select id from services where salon_id=$1 order by sort_order limit 1', [id('c', 7)])).rows[0].id;
  const routes = [
    ['Place de marché', '/v1/salons?limit=10'],
    ['Page d’un salon', '/v1/salons/banc-7'],
    ['Disponibilités', `/v1/salons/${id('c', 7)}/availability?serviceId=${sv}&date=${jour}`],
    ['Mes rendez-vous', '/v1/me/bookings?scope=upcoming&limit=20', ['b', 7]],
    ['Agenda (mois)', `/v1/pro/bookings?from=${de}&to=${a}&limit=200`, ['a', 7]],
    ['Demandes non vues', '/v1/pro/bookings/unseen', ['a', 7]],
    ['Mon salon', '/v1/pro/salon', ['a', 7]],
  ];
  for (const [nom, chemin, qui] of routes) {
    await appel('GET', chemin, { qui });
    await compte();
    const t = []; let r;
    for (let i = 0; i < 25; i++) { r = await appel('GET', chemin, { qui }); t.push(r.ms); }
    const n = await compte();
    console.log(`${nom.padEnd(20)} ${r.s} ${resume(t)} · ${(n.total / 25).toFixed(1)} requêtes base · ${(r.o / 1024).toFixed(1)} Ko`);
    if (r.s >= 400) console.log('   ', JSON.stringify(r.j).slice(0, 300));
  }
  await nettoyer();
  const t = []; let total = 0, routesB = {};
  for (let i = 0; i < 20; i++) {
    const c = await creneau(100 + i, 3);
    await compte();
    const r = await appel('POST', '/v1/bookings', { qui: ['b', 5100 + i], corps: { ...c, notes: 'banc' }, cle: `banc-lecture-${Date.now()}-${i}` });
    await pause(400);
    const n = await compte(); total += n.total; routesB = n.routes;
    if (r.s !== 201) console.log('   ', r.s, JSON.stringify(r.j).slice(0, 300));
    t.push(r.ms);
  }
  console.log(`${'Réserver'.padEnd(20)} ${resume(t)} · ${(total / 20).toFixed(1)} requêtes base (envoi des notifications compris)`);
  console.log('   ', JSON.stringify(routesB));
}

async function charge() {
  const jour = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  const svs = (await base.query('select distinct on (salon_id) salon_id, id from services order by salon_id, sort_order')).rows;
  for (const simultanes of [10, 40]) {
    const t = []; const rs = []; const fin = Date.now() + 10_000; let n = 0;
    await Promise.all(Array.from({ length: simultanes }, async (_, k) => {
      while (Date.now() < fin) {
        const i = (n++ * 17 + k) % 1000; const s = svs[i];
        const r = await [
          () => appel('GET', `/v1/salons/${s.salon_id}/availability?serviceId=${s.id}&date=${jour}`),
          () => appel('GET', '/v1/salons?limit=10'),
          () => appel('GET', '/v1/me/bookings?scope=upcoming&limit=20', { qui: ['b', 1 + i] }),
          () => appel('GET', `/v1/pro/bookings?from=${jour}&to=${jour}&limit=200`, { qui: ['a', 1 + i] }),
        ][n % 4]();
        t.push(r.ms); rs.push(r);
      }
    }));
    console.log(`Charge ${simultanes} simultanés : ${(t.length / 10).toFixed(0)} req/s · ${resume(t)} · ${bilan(rs)}`);
  }
}

async function concurrence() {
  await nettoyer();
  const nb = async (c) => (await base.query(`select count(*)::int n from bookings where salon_id=$1 and starts_at=$2 and status in ('pending','confirmed')`, [c.salonId, c.startsAt])).rows[0].n;
  let c = await creneau(201, 4);
  let rs = await Promise.all(Array.from({ length: 30 }, (_, i) => appel('POST', '/v1/bookings', { qui: ['b', 6000 + i], corps: { ...c, notes: 'banc' }, cle: `banc-meme-creneau-${Date.now()}-${i}` })));
  verdict('30 personnes, même créneau', (await nb(c)) === 1 && rs.filter((r) => r.s === 201).length === 1 && rs.every((r) => [201, 409].includes(r.s)), bilan(rs));

  c = await creneau(202, 4);
  const cle = `banc-meme-cle-${Date.now()}`;
  rs = await Promise.all(Array.from({ length: 10 }, () => appel('POST', '/v1/bookings', { qui: ['b', 6100], corps: { ...c, notes: 'banc' }, cle })));
  const reprise = await appel('POST', '/v1/bookings', { qui: ['b', 6100], corps: { ...c, notes: 'banc' }, cle });
  verdict('même demande × 10 en parallèle, puis reprise', (await nb(c)) === 1 && reprise.s === 201 && reprise.rejoue, `${bilan(rs)} ; reprise ${bilan([reprise])}`);

  c = await creneau(203, 4);
  rs = [];
  for (let i = 0; i < 2; i++) rs.push(await appel('POST', '/v1/bookings', { qui: ['b', 6101], corps: { ...c, notes: 'banc' }, cle: `banc-nouvel-appui-${Date.now()}-${i}` }));
  verdict('nouvel appui avec une AUTRE clé : aucun doublon', (await nb(c)) === 1, bilan(rs));

  // 40 clientes sur 10 créneaux voisins d'un même salon : jamais deux rendez-vous qui se chevauchent.
  const cs = await Promise.all(Array.from({ length: 10 }, (_, i) => creneau(204, 5, i)));
  rs = await Promise.all(Array.from({ length: 40 }, (_, i) => appel('POST', '/v1/bookings', { qui: ['b', 6200 + i], corps: { ...cs[i % 10], notes: 'banc' }, cle: `banc-voisins-${Date.now()}-${i}` })));
  const chev = (await base.query(`select count(*)::int n from bookings a join bookings b on a.staff_id=b.staff_id and a.id<b.id and a.status in ('pending','confirmed') and b.status in ('pending','confirmed') and tstzrange(a.starts_at,a.ends_at) && tstzrange(b.starts_at,b.ends_at) where a.salon_id=$1`, [id('c', 204)])).rows[0].n;
  verdict('40 personnes, 10 créneaux qui se touchent', chev === 0 && rs.every((r) => [201, 409].includes(r.s)), `${chev} chevauchement · ${bilan(rs)}`);
}

/** Le pire moment : rendez-vous écrit, réponse jamais partie. Puis les notifications restées en plan. */
async function reponsePerdue() {
  await nettoyer();
  let bons = 0, coupes = 0; const detail = {};
  for (let i = 0; i < 12; i++) {
    const c = await creneau(400 + i, 6); const cle = `banc-perdue-${Date.now()}-${i}`; const depart = new Date();
    const demande = () => appel('POST', '/v1/bookings', { qui: ['b', 7500 + i], corps: { ...c, notes: 'banc' }, cle });
    const premier = demande();
    let ecrit; do { ecrit = (await base.query('select booking_id from booking_requests where request_key=$1', [cle])).rows[0]; } while (!ecrit && Date.now() - depart < 5000);
    await fetch(`http://127.0.0.1:${PORTS.api + 1}/tuer`, { method: 'POST' });
    if ((await premier).s === 0) coupes++;
    let r; const fin = Date.now() + 30_000;
    do { r = await demande(); if (r.s === 201) break; await pause(1000); } while (Date.now() < fin);
    const n = (await base.query(`select count(*)::int n from bookings where salon_id=$1 and starts_at=$2 and status in ('pending','confirmed')`, [c.salonId, c.startsAt])).rows[0].n;
    if (n === 1 && r.s === 201 && r.j.id === ecrit?.booking_id) bons++; else detail[r.j?.error?.code ?? r.s] = n;
  }
  verdict('serveur tué juste APRÈS l’écriture : la reprise rend le MÊME rendez-vous', bons === 12, `${bons}/12, dont ${coupes} réponses réellement perdues ${JSON.stringify(detail)}`);
  // Une notification réservée par un serveur mort (posée, sans issue) repart au passage du cron.
  await base.query(`update notifications set pushed_at = now() - interval '10 minutes', push_outcome = null, created_at = now() - interval '11 minutes' where id in (select id from notifications where created_at > now() - interval '20 minutes' order by created_at desc limit 10)`);
  const avant = (await base.query("select count(*)::int n from notifications where pushed_at < now() - interval '5 minutes' and push_outcome is null and created_at > now() - interval '1 hour'")).rows[0].n;
  const t = await fetch(`${API}/internal/cron/tick`, { method: 'POST', headers: { authorization: 'Bearer banc-cron-token', 'x-cron-token': 'banc-cron-token' } });
  await pause(1500);
  const apres = (await base.query("select count(*)::int n from notifications where pushed_at < now() - interval '5 minutes' and push_outcome is null and created_at > now() - interval '1 hour'")).rows[0].n;
  verdict('notifications laissées en plan par un serveur mort : reprises par le cron', t.status < 300 && avant > 0 && apres === 0, `cron ${t.status} · ${avant} en plan → ${apres}`);
}

/** 450 rendez-vous dans une heure : chacun rappelé UNE fois, même si le cron passe trois fois. */
async function rappels() {
  const cron = async () => { const r = await fetch(`${API}/internal/cron/tick`, { method: 'POST', headers: { authorization: 'Bearer banc-cron-token' } }); return { s: r.status, j: await r.json() }; };
  await cron(); // vide d'abord les rappels de l'heure réelle
  await base.query(`create table if not exists banc_rappels as select id, client_id, staff_id, starts_at, ends_at from bookings where false; truncate banc_rappels;
    insert into banc_rappels select distinct on (b.salon_id) b.id, b.client_id, b.staff_id, b.starts_at, b.ends_at from bookings b where b.status='confirmed' and b.starts_at > now() + interval '1 day' order by b.salon_id, b.starts_at limit 450;
    insert into staff (salon_id, display_name) select distinct b.salon_id, 'banc-rappel' from bookings b join banc_rappels r on r.id = b.id;
    update bookings b set staff_id = (select st.id from staff st where st.salon_id = b.salon_id and st.display_name = 'banc-rappel'), starts_at = now() + interval '62 minutes', ends_at = now() + interval '92 minutes', created_at = now() - interval '2 days',
      client_id = ('00000000-0000-4000-b000-' || lpad((8200 + r.n)::text, 12, '0'))::uuid from (select id, row_number() over () n from banc_rappels) r where b.id = r.id;
    delete from notifications where booking_id in (select id from banc_rappels);`);
  const dus = (await base.query('select count(*)::int n from banc_rappels')).rows[0].n;
  const passages = []; for (let i = 0; i < 3; i++) passages.push(await cron());
  const r = (await base.query(`select count(*)::int total, count(distinct booking_id)::int rdv, max(n)::int au_plus from (select booking_id, user_id, count(*) n from notifications where type='booking_reminder' and booking_id in (select id from banc_rappels) group by 1, 2) z`)).rows[0];
  verdict(`${dus} rappels dus d’un coup, cron passé 3 fois`, passages.every((x) => x.s === 200 && !x.j.erreurs?.length) && r.rdv === dus && r.total === dus * 2 && r.au_plus === 1, `cron ${passages.map((x) => x.s).join(' ')} · ${r.rdv} rendez-vous, cliente et pro prévenus, au plus ${r.au_plus} fois chacun`);
  await base.query(`delete from notifications where booking_id in (select id from banc_rappels); update bookings b set starts_at=r.starts_at, ends_at=r.ends_at, client_id=r.client_id, staff_id=r.staff_id from banc_rappels r where r.id=b.id; delete from staff where display_name='banc-rappel'; drop table banc_rappels;`);
}

async function panne() {
  await nettoyer();
  const faits = { un: 0, zero: 0, plusieurs: 0, bloquees: 0, refus: {} };
  const essais = 24;
  for (let i = 0; i < essais; i++) {
    const c = await creneau(300 + i, 6);
    const cle = `banc-panne-${Date.now()}-${i}`;
    const demande = () => appel('POST', '/v1/bookings', { qui: ['b', 7000 + i], corps: { ...c, notes: 'banc' }, cle });
    const premier = demande();
    await pause(15 + i * 12);
    await fetch(`http://127.0.0.1:${PORTS.api + 1}/tuer`, { method: 'POST' });
    await premier;
    for (let k = 0; k < 60; k++) { try { await fetch(`${API}/health`); break; } catch { await pause(150); } }
    // Le téléphone reprend, avec la même clé, jusqu'à avoir une vraie réponse.
    let r; const fin = Date.now() + 45_000;
    do { r = await demande(); if (r.j?.error?.code === 'IDEMPOTENCY_IN_PROGRESS' || r.s === 0 || r.s >= 500) await pause(1500); else break; } while (Date.now() < fin);
    const n = (await base.query(`select count(*)::int n from bookings where salon_id=$1 and starts_at=$2 and status in ('pending','confirmed')`, [c.salonId, c.startsAt])).rows[0].n;
    faits[n === 1 ? 'un' : n ? 'plusieurs' : 'zero']++;
    if (r.s !== 201) { faits.bloquees++; const k = r.j?.error?.code ?? r.s; faits.refus[k] = (faits.refus[k] ?? 0) + 1; }
  }
  verdict(`serveur tué pendant ${essais} réservations, puis reprise`, faits.un === essais && faits.bloquees === 0, JSON.stringify(faits));
}

const quoi = process.argv[2] ?? 'tout';
for (const [nom, f] of Object.entries({ lectures, charge, concurrence, reponsePerdue, rappels, panne })) if (quoi === 'tout' || quoi === nom) { console.log(`\n== ${nom}`); await f(); }
await nettoyer();
await base.end();
process.exit(ok ? 0 : 1);
