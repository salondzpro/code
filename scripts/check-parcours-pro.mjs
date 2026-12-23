/**
 * TEST RÉEL DU PARCOURS PRO, DE BOUT EN BOUT, CONTRE LA PRODUCTION (9 déc. 2026).
 * ÉCRIT EN PRODUCTION : à lancer seulement avec l'accord du propriétaire.
 *
 *   node --env-file=.env scripts/check-parcours-pro.mjs            → affiche le plan, n'écrit RIEN
 *   node --env-file=.env scripts/check-parcours-pro.mjs --go       → exécute puis nettoie
 *   node --env-file=.env scripts/check-parcours-pro.mjs --nettoyer → ne fait que le nettoyage
 *
 * Ce qui est créé (puis supprimé dans un `finally`, et rattrapable par `scripts/test-cleanup.mjs --yes`) :
 *   - 1 compte pro `parcours-<horodatage>@salondz.test` (domaine inexistant), nom « Test Parcours »,
 *     numéro +213 5 50 0x xx xx tiré au hasard ;
 *   - 1 salon « Test Parcours <horodatage> » (Alger), ses horaires, son membre, l'essai offert
 *     (`app_settings` `plan:<salon>`, `plan_trial:<salon>`) et les prestations cochées d'office ;
 *   - le salon est PUBLIÉ quelques secondes (le temps de vérifier sa page publique), puis supprimé.
 * Ce qui n'est PAS touché : la mesure d'audience (envois `/v1/t` coupés dans le navigateur), le compteur
 * de provenance (`acq_stats` : aucune source transmise), les relances (domaine de test ignoré).
 *
 * Étapes vérifiées : /app → « Rejoindre » → formulaire (Étape 1 sur 3) → compte → « Votre salon »
 * → prestations (Étape 3 sur 3) → « Mettre mon salon en ligne » → « Votre salon est en ligne » → écran
 * de l'application ; page publique du salon joignable ; spécialités = prestations cochées ; puis,
 * comme l'application Pro (`X-Salondz-App: pro`), connexion avec la même adresse : MÊME compte, MÊME
 * salon, pas d'inscription à refaire ; enfin aucun doublon (1 compte, 1 salon).
 */
import { createClient } from '@supabase/supabase-js';
import { chromium, devices } from 'playwright-core';

const SITE = process.env.CHECK_SITE ?? 'https://salondz.com';
const API = process.env.CHECK_API ?? 'https://api.salondz.com';
const go = process.argv.includes('--go');
const seulNettoyage = process.argv.includes('--nettoyer');
const CHROME = process.env.PLAYWRIGHT_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const stamp = new Date().toISOString().slice(0, 16).replace(/\D/g, '');
const email = `parcours-${stamp}@salondz.test`;
const password = `Parcours-${Math.random().toString(36).slice(2, 10)}9`;
const tel = `550${String(Math.floor(Math.random() * 1e6)).padStart(6, '0')}`;
const nomSalon = `Test Parcours ${stamp}`;

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

async function nettoyer() {
  // Tous les comptes de CE test (parcours-…@salondz.test), adresses internes comprises.
  const out = [];
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    out.push(...data.users);
    if (data.users.length < 200) break;
  }
  const comptes = out.filter((u) => /parcours-\d+@salondz\.test$/.test(u.email ?? '') || /parcours-\d+@salondz\.test/.test(String(u.user_metadata?.contact_email ?? '')));
  const ids = comptes.map((u) => u.id);
  const salons = ids.length ? (await db.from('salons').select('id, slug').in('owner_id', ids)).data ?? [] : [];
  for (const s of salons) {
    const r = await db.from('app_settings').delete().like('key', `%${s.id}%`);
    if (r.error) console.log('  réglages', s.slug, ':', r.error.message);
  }
  for (const u of comptes) {
    const { error } = await db.auth.admin.deleteUser(u.id);
    console.log(error ? `  échec ${u.email} : ${error.message}` : `  supprimé ${u.email} (salon, prestations, horaires, équipe compris)`);
  }
  for (const s of salons) {
    const r = await fetch(`${API}/v1/salons/${s.slug}`);
    console.log(`  page publique /s/${s.slug} après nettoyage : ${r.status} (attendu 404)`);
  }
  if (!comptes.length) console.log('  rien à nettoyer');
}

if (seulNettoyage) {
  await nettoyer();
  process.exit(0);
}
if (!go) {
  console.log(`PLAN (rien n'est écrit sans --go)\n  compte : ${email}\n  numéro : +213 ${tel}\n  salon  : ${nomSalon} (Alger, publié quelques secondes)\n  site   : ${SITE}`);
  process.exit(0);
}

const ok = [];
const ko = [];
const verifier = (cond, quoi) => (cond ? ok : ko).push(quoi);
const coupeMesure = () => {
  const f = window.fetch;
  // SEULE l'adresse de mesure : `/auth/v1/token` de Supabase contient aussi « /v1/t » (premier essai faussé).
  window.fetch = (u, o) => (/api\.salondz\.com\/v1\/t(\?|$)/.test(String(u?.url ?? u)) ? Promise.resolve(new Response(null, { status: 204 })) : f(u, o));
};

const b = await chromium.launch({ executablePath: CHROME });
let pageCourante = null;
try {
  // ------------------------------------------------------------ 1. Le site, comme depuis une pub
  const ctx = await b.newContext({ ...devices['Pixel 7'], locale: 'fr-FR' });
  await ctx.addInitScript(coupeMesure);
  const p = await ctx.newPage();
  pageCourante = p;
  const reponses = [];
  p.on('response', (r) => { if (/\/v1\/auth\/|\/auth\/v1\//.test(r.url())) reponses.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  p.diag = reponses;
  p.on('requestfailed', (r) => reponses.push(`ÉCHEC ${new URL(r.url()).pathname} (${r.failure()?.errorText})`));
  p.on('console', (m) => { if (m.type() === 'error') reponses.push(`console: ${m.text().slice(0, 160)}`); });
  const erreurs = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  // `/app` renvoie à l'accueil depuis le 10 déc. : on ouvre directement la création de compte.
  await p.goto(`${SITE}/pro/acces/creer?mail=1`);
  await p.waitForSelector('#pa-creer-nom');
  verifier(new URL(p.url()).pathname === '/pro/acces/creer', 'la création de compte s’ouvre');
  verifier((await p.locator('text=Étape 1 sur 3').count()) === 1, 'progression Étape 1 sur 3');
  await p.fill('#pa-creer-nom', 'Test Parcours');
  await p.fill('#pa-creer-tel', tel);
  await p.fill('#pa-creer-mail', email);
  await p.locator('#pa-creer-mail').blur();
  await p.fill('#pa-creer-i', password);
  await p.check('.pl-auth-cgu input');
  await p.click('button[type=submit]');
  // Code reçu par e-mail (23 déc. 2026) : un code neuf est lu par l'administration de Supabase.
  await p.waitForSelector('#pa-mail-code-i', { timeout: 60000 });
  verifier(true, 'écran du code affiché après l’inscription');
  const gen = await db.auth.admin.generateLink({ type: 'magiclink', email });
  await p.screenshot({ path: 'node_modules/.shots/parcours-code.png' }).catch(() => {});
  await p.fill('#pa-mail-code-i', gen.data.properties.email_otp);
  await p.waitForURL(/\/pro\/onboarding\/1/, { timeout: 60000, waitUntil: 'commit' });
  await p.waitForSelector('#salon-name');
  verifier(true, 'compte créé, arrivée directe sur « Votre salon »');
  await p.locator('.obm-c').nth(1).click();
  await p.fill('#salon-name', nomSalon);
  await p.click('#ob-wilaya');
  await p.locator('.wls-l [role=radio]').filter({ hasText: /Alger/ }).first().click();
  await p.waitForSelector('#ob-commune:enabled');
  await p.selectOption('#ob-commune', await p.locator('#ob-commune option').nth(1).getAttribute('value'));
  await p.getByRole('button', { name: /Continuer/ }).last().click();
  await p.waitForURL(/\/pro\/onboarding\/prestations/, { timeout: 60000, waitUntil: 'commit' });
  await p.waitForSelector('text=Étape 3 sur 3');
  // « Votre métier » (9 déc. 2026) : la 1re tuile (Onglerie côté femmes), puis ses prestations de départ.
  await p.locator('.vm-t').first().click();
  await p.getByRole('button', { name: /Continuer/ }).last().click(); // plusieurs métiers possibles (10 déc.)
  await p.waitForSelector('.vm-puce');
  verifier((await p.locator('.obs-r.on').count()) === 3, 'métier choisi, 3 prestations de départ proposées (Étape 3 sur 3)');
  await p.getByRole('button', { name: /Mettre mon salon en ligne/ }).click();
  await p.waitForSelector('text=Votre salon est en ligne', { timeout: 60000 });
  verifier(true, '« Votre salon est en ligne »');
  await p.getByRole('button', { name: /Continuer/ }).click();
  verifier((await p.locator('text=Télécharger Salon DZ Pro').count()) === 1, 'écran de l’application proposé');
  verifier(!erreurs.length, `aucune erreur JavaScript${erreurs.length ? ` (${erreurs.join(' | ')})` : ''}`);

  // ------------------------------------------------------------ 2. Ce que la base contient
  const { data: users } = await db.auth.admin.listUsers({ perPage: 200 });
  const u = users.users.find((x) => x.email === email);
  const salons = (await db.from('salons').select('id, slug, is_published').eq('owner_id', u?.id ?? '-')).data ?? [];
  const prof = (await db.from('profiles').select('role, full_name, phone').eq('id', u?.id ?? '-').single()).data;
  verifier(!!u && prof?.role === 'pro' && prof.phone === `+213${tel}`, 'un compte PRO avec nom et numéro');
  verifier(salons.length === 1 && salons[0].is_published, 'un seul salon, publié');
  const s = salons[0];
  const pub = await fetch(`${API}/v1/salons/${s?.slug}`).then((r) => (r.ok ? r.json() : null));
  verifier(!!pub && (pub.services?.length ?? 0) > 0, 'page publique joignable, avec ses prestations');
  const cats = (await db.from('salon_categories').select('category_id').eq('salon_id', s?.id ?? '-')).data ?? [];
  const servCats = new Set((await db.from('services').select('category_id').eq('salon_id', s?.id ?? '-')).data?.map((x) => x.category_id));
  verifier(cats.length > 0 && cats.every((c) => servCats.has(c.category_id)), 'spécialités = prestations cochées');

  // ------------------------------------------------------------ 3. Comme l'application Pro, sur un autre appareil
  const app = await b.newContext({ ...devices['Pixel 7'], locale: 'fr-FR', extraHTTPHeaders: { 'X-Salondz-App': 'pro' } });
  await app.addInitScript(coupeMesure);
  const a = await app.newPage();
  await a.goto(`${SITE}/pro/acces`);
  await a.fill('input[type=email]', email);
  await a.fill('input[type=password]', password);
  await a.getByRole('button', { name: /Se connecter/ }).first().click();
  await a.waitForURL((x) => /^\/pro\/?$/.test(new URL(x).pathname), { timeout: 60000, waitUntil: 'commit' });
  await a.waitForTimeout(2500);
  verifier(!/onboarding|acces\/creer/.test(a.url()), 'connexion « application » : espace pro direct, rien à refaire');
  const apres = (await db.from('salons').select('id').eq('owner_id', u?.id ?? '-')).data ?? [];
  const memes = users.users.filter((x) => x.email === email || x.user_metadata?.contact_email === email);
  verifier(apres.length === 1 && apres[0].id === s?.id && memes.length === 1, 'même compte, même salon, aucun doublon');
  await app.close();
  await ctx.close();
} catch (err) {
  ko.push(`arrêt : ${err.message.split('\n')[0]}`);
  if (pageCourante) {
    const txt = await pageCourante.locator('[role=alert]').allInnerTexts().catch(() => []);
    console.log('DIAGNOSTIC adresse :', pageCourante.url(), '\n  message :', txt.join(' | ') || '(aucun)', '\n  réponses :', (pageCourante.diag ?? []).join(', '));
    await pageCourante.screenshot({ path: 'node_modules/.shots/parcours-echec.png', fullPage: true }).catch(() => {});
  }
} finally {
  await b.close();
  console.log('\nNETTOYAGE');
  await nettoyer().catch((e) => console.log('  ÉCHEC du nettoyage — lancer scripts/test-cleanup.mjs --yes :', e.message));
  console.log(`\nRÉUSSI (${ok.length})\n${ok.map((x) => '  ✓ ' + x).join('\n')}`);
  if (ko.length) console.log(`ÉCHEC (${ko.length})\n${ko.map((x) => '  ✗ ' + x).join('\n')}`);
  process.exitCode = ko.length ? 1 : 0;
}
