/**
 * RÉSEAU INSTABLE, vu du téléphone — sur le banc local seulement (`banc.mjs serve` lancé).
 *   npx tsx scripts/banc/reseau.mts
 * Le vrai client de l'API passe par un réseau saboté : demande perdue, réponse perdue, corps coupé, 503.
 */
import pg from 'pg';
import { ApiError, createApiClient, type ActionEnAttente } from '../../packages/api-client/src/index';
import { PORTS, jeton } from './banc.mjs';

const base = new pg.Pool({ connectionString: `postgres://postgres@127.0.0.1:${PORTS.pg}/banc`, max: 2 });
const id = (l: string, n: number) => `00000000-0000-4000-${l}000-${String(n).padStart(12, '0')}`;
type Panne = 'ok' | 'demande' | 'reponse' | 'corps' | '503';
let plan: Panne[] = [];
let envois = 0;
const reseau: typeof fetch = async (url, init) => {
  envois++;
  const p = plan.shift() ?? 'ok';
  const h = new Headers(init?.headers);
  h.set('x-forwarded-for', `10.77.${envois % 250}.${Math.floor(Math.random() * 250)}`);
  if (p === 'demande') throw new TypeError('Failed to fetch');
  if (p === '503') return new Response('<html>portail wifi</html>', { status: 503 });
  const r = await fetch(url, { ...init, headers: h });
  if (p === 'reponse') { await r.text(); throw new TypeError('Failed to fetch'); }
  if (p === 'corps') { const t = await r.text(); return new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(t.slice(0, 40))); setTimeout(() => c.error(new TypeError('network error')), 20); } }), { status: r.status }); }
  return r;
};
const client = (l: string, n: number, garder?: (a: ActionEnAttente) => boolean) =>
  createApiClient({ baseUrl: `http://127.0.0.1:${PORTS.api}`, getAccessToken: () => jeton({ sub: id(l, n), role: 'authenticated', email: `${l}${n}@banc.invalid`, portail: l === 'a' ? 'pro' : 'client', amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }] }), fetch: reseau, garder } as never);
const creneau = async (salon: number, rang = 0) => {
  const sv = (await base.query('select id from services where salon_id=$1 order by sort_order limit 1', [id('c', salon)])).rows[0].id as string;
  const r = await base.query(`select distinct slot_start from get_available_slots_for($1, 30, ((now() at time zone 'Africa/Algiers')::date + 7)) order by 1 offset $2 limit 1`, [id('c', salon), rang]);
  return { salonId: id('c', salon), serviceIds: [sv], startsAt: r.rows[0].slot_start.toISOString() as string, notes: 'banc' };
};
const nb = async (c: { salonId: string; startsAt: string }) => (await base.query(`select count(*)::int n from bookings where salon_id=$1 and starts_at=$2 and status in ('pending','confirmed')`, [c.salonId, c.startsAt])).rows[0].n as number;
const nettoyer = () => base.query(`delete from bookings where notes='banc' and created_at > now() - interval '3 hours'; delete from booking_attempts; delete from idempotency_keys;`);
let ok = true;
const verdict = (nom: string, bon: boolean, d: string) => { ok &&= bon; console.log(`${bon ? 'OK   ' : 'ÉCHEC'} ${nom} — ${d}`); };

await nettoyer();
let n = 0;
for (const p of [['demande'], ['reponse'], ['corps'], ['503'], ['demande', 'reponse', 'corps'], ['reponse', 'reponse', 'reponse']] as Panne[][]) {
  const c = await creneau(600 + n);
  plan = [...p]; envois = 0; const t = Date.now();
  const r = await client('b', 8000 + n++).bookings.create(c as never).catch((e) => e as ApiError);
  verdict(`réserver, pannes : ${p.join(' + ')}`, 'id' in r && (await nb(c)) === 1, `${envois} envois · ${Date.now() - t} ms · ${await nb(c)} rendez-vous`);
}
{ // Toutes les reprises échouent alors que la réservation A ABOUTI ; la personne appuie de nouveau.
  const c = await creneau(650); const moi = client('b', 8050);
  plan = ['reponse', 'reponse', 'reponse', 'reponse'];
  const e = await moi.bookings.create(c as never).catch((x) => x as ApiError);
  const r = await moi.bookings.create(c as never).catch((x) => x as ApiError);
  verdict('nouvel appui après échec total : le rendez-vous déjà pris, pas un refus', e instanceof ApiError && 'id' in r && (await nb(c)) === 1, `1er : ${(e as ApiError).code} · 2e : ${'id' in r ? 'rendez-vous rendu' : (r as ApiError).code} · ${await nb(c)} rendez-vous`);
}
{ // Lecture coupée au milieu du corps : reprise, jamais un écran figé.
  plan = ['corps', 'demande']; envois = 0;
  const r = await client('a', 7).pro.bookings.pending().catch((e) => e as ApiError);
  verdict('lecture coupée au milieu', !(r instanceof ApiError), `${envois} envois`);
}
{ // Geste du pro sans réseau : gardé, puis rejoué trois fois → exécuté une fois.
  const c = await creneau(660);
  await client('b', 8060).bookings.create(c as never);
  const rdv = (await base.query('select id from bookings where salon_id=$1 and starts_at=$2', [c.salonId, c.startsAt])).rows[0].id as string;
  const file: ActionEnAttente[] = [];
  const pro = client('a', 660, (a) => (file.push(a), true));
  plan = ['reponse', 'demande', 'demande', 'demande']; // la 1re est ARRIVÉE, le téléphone ne le sait pas
  const e = await pro.pro.bookings.cancel(rdv, 'banc').catch((x) => x as ApiError);
  const avant = (await base.query('select count(*)::int n from notifications where booking_id=$1', [rdv])).rows[0].n;
  plan = [];
  for (let i = 0; i < 3; i++) await pro.rejouer(file[0]!);
  const apres = (await base.query('select count(*)::int n from notifications where booking_id=$1', [rdv])).rows[0].n;
  const s = (await base.query('select status from bookings where id=$1', [rdv])).rows[0].status;
  verdict('geste du pro gardé puis rejoué 3 fois : exécuté une fois', (e as ApiError).code === 'QUEUED' && s === 'cancelled' && avant === apres, `${(e as ApiError).code} · ${s} · notifications ${avant} → ${apres}`);
}
await nettoyer();
await base.end();
process.exit(ok ? 0 : 1);
