/**
 * COMPTES ET SALON JETABLES des contrôles de production (24 déc. 2026). La connexion de démonstration
 * (`/auth/dev-login`) est coupée sur le serveur, exprès, et le « Salon Démonstration » est masqué : un
 * contrôle ne dépend plus d'eux. Tout porte `@salondz.test` et part dans `nettoyer()`, à appeler dans un
 * `finally` ; supprimer les comptes emporte salon et rendez-vous, sans annulation cliente.
 */
import { createClient } from '@supabase/supabase-js';

export const API = process.env.CHECK_API_URL ?? 'https://api.salondz.com';
export const WEB = process.env.CHECK_WEB_URL ?? 'https://salondz.com';
export const CHROME = process.env.PLAYWRIGHT_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const { SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PUBLISHABLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !SUPABASE_PUBLISHABLE_KEY) {
  console.error('SUPABASE_URL, SUPABASE_SECRET_KEY et SUPABASE_PUBLISHABLE_KEY sont requis (--env-file=.env).');
  process.exit(1);
}
export const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
export const RUN = Date.now().toString(36);
const PASSWORD = `Check-${RUN}-Aa1!`;

let echecs = 0;
export const ok = (cond, msg) => {
  if (!cond) echecs++;
  console.log(`  ${cond ? '✔' : '✘'} ${msg}`);
};

export async function call(method, path, token, body, cle) {
  const res = await fetch(`${API}/v1${path}`, {
    method,
    headers: { ...(cle ? { 'idempotency-key': cle } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* pas du JSON */ }
  return { status: res.status, json, text, headers: res.headers };
}

const comptes = [];
export async function compte(label, role, fullName, phone) {
  const email = `check-${label}-${RUN}@salondz.test`;
  const cree = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { role, full_name: fullName } });
  if (cree.error) throw cree.error;
  const id = cree.data.user.id;
  comptes.push(id);
  const up = await db.from('profiles').update({ full_name: fullName, role, phone, ...(role === 'client' ? { market: 'men' } : {}) }).eq('id', id);
  if (up.error) throw up.error;
  const session = await (await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }),
  })).json();
  if (!session.access_token) throw new Error(`connexion ${label} impossible`);
  return { id, phone, fullName, token: session.access_token, session };
}

/** Salon de barbier publié, une prestation de 30 min, validation manuelle au choix. */
export async function salonDe(pro, { autoConfirm = false } = {}) {
  const s = await call('POST', '/pro/salon', pro.token, { name: `Controle ${RUN}`, wilayaCode: 16, city: 'Alger Centre', address: '12 rue Test', phone: '05 51 23 45 67', genderTarget: 'men', categoryIds: ['barbier'] });
  if (s.status !== 201) throw new Error(`salon : ${s.status} ${s.text.slice(0, 200)}`);
  const p = await call('POST', '/pro/services', pro.token, { name: 'Coupe', durationMinutes: 30, priceDa: 800 });
  if (!p.json?.id) throw new Error(`prestation : ${p.status}`);
  const up = await db.from('salons').update({ is_published: true, auto_confirm: autoConfirm }).eq('id', s.json.id);
  if (up.error) throw up.error;
  return { ...s.json, serviceId: p.json.id };
}

/** Un jour ouvert (jamais vendredi), dans deux jours au plus tôt. */
export function jourOuvert() {
  for (let k = 2; ; k++) {
    const d = new Date(Date.now() + k * 86_400_000);
    if (new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Algiers', weekday: 'short' }).format(d) !== 'Fri')
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(d);
  }
}
export const reserver = (qui, salon, heure, plus = {}, cle) =>
  call('POST', '/bookings', qui.token, { salonId: salon.id, serviceIds: [salon.serviceId], startsAt: `${jourOuvert()}T${heure}:00+01:00`, ...plus }, cle);

/** Page de téléphone ouverte sur le site, déjà connectée. */
export async function pageConnectee(navigateur, qui) {
  const ctx = await navigateur.newContext({ viewport: { width: 412, height: 915 }, locale: 'fr-DZ', timezoneId: 'Africa/Algiers' });
  const page = await ctx.newPage();
  await page.goto(`${WEB}/robots.txt`);
  await page.evaluate((s) => localStorage.setItem('salondz-auth', JSON.stringify(s)), qui.session);
  return page;
}

/** Déroule le contrôle, supprime TOUT quoi qu'il arrive, puis rend le verdict. */
export async function controle(fn) {
  try {
    await fn();
  } catch (err) {
    echecs++;
    console.error('\nÉCHEC :', err?.message ?? err);
  } finally {
    for (const id of comptes.reverse()) await db.auth.admin.deleteUser(id).catch(() => undefined);
    const reste = comptes.length ? (await db.from('profiles').select('id', { count: 'exact', head: true }).in('id', comptes)).count : 0;
    if (reste !== 0) echecs++;
    console.log(`\nNettoyage : comptes jetables supprimés (reste ${reste ?? '?'}).`);
  }
  console.log(echecs ? `\n${echecs} vérification(s) en échec.` : '\nToutes les vérifications passent.');
  process.exit(echecs ? 1 : 0);
}
