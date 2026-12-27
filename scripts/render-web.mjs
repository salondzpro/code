#!/usr/bin/env node
// Met le front web en ligne sur Render (site statique gratuit, CDN) sans passer par le dashboard.
//   node --env-file=.env scripts/render-web.mjs           → crée le site s'il manque, aligne CORS de l'API, suit le déploiement
//   node --env-file=.env scripts/render-web.mjs --deploy  → force un nouveau déploiement du site
//   node --env-file=.env scripts/render-web.mjs --redeploy-api → force un redéploiement de l'API (ex. après un changement de variable)
// Requiert dans .env : RENDER_API_KEY, VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY.
// Idempotent : relançable sans risque (le site existant est réutilisé, les variables sont réécrites).

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { REECRITURES_SEO } from '../apps/web/scripts/seo-pages.mjs';

const API = 'https://api.render.com/v1';
const OWNER_ID = 'tea-dag6rklbedkc73fmbv2g'; // workspace Render « My Workspace »
const REPO = 'https://github.com/salondzpro/code';
const SITE_NAME = 'salondz'; // → https://salondz.com (alias https://salondz.onrender.com)
const API_SERVICE_NAME = 'salondz-api';
const API_URL = 'https://api.salondz.com'; // domaine propre ; https://salondz-api.onrender.com reste servi

const key = process.env.RENDER_API_KEY;
if (!key) fail('RENDER_API_KEY manquante dans .env');
for (const k of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY']) if (!process.env[k]) fail(`${k} manquante dans .env`);

const headers = { Authorization: `Bearer ${key}`, Accept: 'application/json', 'Content-Type': 'application/json' };
const forceDeploy = process.argv.includes('--deploy');
const redeployApi = process.argv.includes('--redeploy-api');

const envVars = [
  { key: 'NODE_VERSION', value: '22' },
  { key: 'PNPM_VERSION', value: '10.15.0' },
  { key: 'VITE_SUPABASE_URL', value: process.env.VITE_SUPABASE_URL },
  { key: 'VITE_SUPABASE_PUBLISHABLE_KEY', value: process.env.VITE_SUPABASE_PUBLISHABLE_KEY },
  { key: 'VITE_API_URL', value: API_URL },
];
if (process.env.VITE_SENTRY_DSN) envVars.push({ key: 'VITE_SENTRY_DSN', value: process.env.VITE_SENTRY_DSN });
// Clé publique Web Push : sans elle, le site ne propose plus les notifications navigateur.
if (process.env.VITE_VAPID_PUBLIC_KEY) envVars.push({ key: 'VITE_VAPID_PUBLIC_KEY', value: process.env.VITE_VAPID_PUBLIC_KEY });

// Une seule source de vérité pour les en-têtes du site (reprise dans render.yaml) : appliqués à la
// création ET resynchronisés à chaque lancement (le site a été créé par ce script, hors Blueprint).
const SITE_HEADERS = [
  { path: '/assets/*', name: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
  { path: '/fonts/*', name: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
  // L'index doit être revalidé à chaque visite : sinon le téléphone garde l'ancien bundle.
  { path: '/', name: 'Cache-Control', value: 'no-cache' },
  { path: '/index.html', name: 'Cache-Control', value: 'no-cache' },
  { path: '/manifest.webmanifest', name: 'Content-Type', value: 'application/manifest+json' },
  { path: '/admin.webmanifest', name: 'Content-Type', value: 'application/manifest+json' },
  // Liens universels iOS : Apple exige `application/json` sur un fichier SANS extension, et refuse
  // silencieusement l'association si le type est autre — le lien s'ouvre alors dans Safari, sans
  // la moindre erreur pour le dire.
  { path: '/.well-known/apple-app-site-association', name: 'Content-Type', value: 'application/json' },
  { path: '/.well-known/apple-app-site-association', name: 'Cache-Control', value: 'no-cache' },
  { path: '/.well-known/assetlinks.json', name: 'Cache-Control', value: 'no-cache' },
  // Mise à jour automatique des applications embarquées (`apps/web/src/lib/liveUpdate.ts`) : lue
  // depuis l'origine de l'application (`https://localhost`, `capacitor://localhost`), donc CORS ;
  // `latest.json` jamais gardé en cache, sinon une application raterait la version du jour.
  { path: '/ota/*', name: 'Access-Control-Allow-Origin', value: '*' },
  { path: '/ota/client/latest.json', name: 'Cache-Control', value: 'no-cache' },
  { path: '/ota/pro/latest.json', name: 'Cache-Control', value: 'no-cache' },
  { path: '/*', name: 'X-Content-Type-Options', value: 'nosniff' },
  { path: '/*', name: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { path: '/*', name: 'X-Frame-Options', value: 'DENY' },
  { path: '/*', name: 'Permissions-Policy', value: 'geolocation=(self), camera=(self), microphone=()' },
  // ANTI-COPIE PAR IA (12 déc. 2026) : avis de propriété lisible (llms.txt, ai.txt) et réservation TDM.
  { path: '/*', name: 'X-Robots-Tag', value: 'noai, noimageai' },
  { path: '/*', name: 'tdm-reservation', value: '1' },
  { path: '/llms.txt', name: 'Content-Type', value: 'text/plain; charset=utf-8' },
  { path: '/ai.txt', name: 'Content-Type', value: 'text/plain; charset=utf-8' },
  { path: '/.well-known/tdmrep.json', name: 'Content-Type', value: 'application/json' },
];

// Adresses d'un seul segment qui ne sont PAS des salons : lues dans la source unique
// (`RESERVED_ROOT_SEGMENTS`), elles gardent la coquille du site.
const reserves = (() => {
  const src = readFileSync(new URL('../packages/constants/src/publicLinks.ts', import.meta.url), 'utf8');
  const bloc = /RESERVED_ROOT_SEGMENTS[^=]*=\s*\[([\s\S]*?)\n\];/.exec(src)?.[1];
  if (!bloc) fail('RESERVED_ROOT_SEGMENTS introuvable dans packages/constants/src/publicLinks.ts');
  return [...new Set([...bloc.replace(/\/\/.*$/gm, '').matchAll(/'([^']+)'/g)].map((m) => m[1]))];
})();

// Réécritures du site : les pages salon passent par l'API qui renvoie le même index.html enrichi des
// balises de partage (aperçu WhatsApp/Instagram), tout le reste est l'application.
const SITE_ROUTES = [
  { type: 'rewrite', source: '/s/*', destination: `${API_URL}/share/s/*` },
  // Flyers suivis un par un (27 déc. 2026) : le QR imprimé `salondz.com/f/<code>` compte le scan et renvoie au store.
  { type: 'rewrite', source: '/f/*', destination: `${API_URL}/f/*` },
  { type: 'rewrite', source: '/sitemap.xml', destination: `${API_URL}/sitemap.xml` },
  { type: 'rewrite', source: '/moi', destination: `${API_URL}/moi` },
  // Pages publiques : chacune son en-tête pour Google (`apps/web/scripts/seo-pages.mjs`).
  ...REECRITURES_SEO.map((r) => ({ type: 'rewrite', source: r.source, destination: r.fichier })),
  // ADRESSE OFFICIELLE UNIQUE des campagnes : salondz.com/app, fichier autonome sans le code du site
  // (`apps/web/scripts/make-app-page.mjs`). L'ancienne adresse /telecharger y renvoie en 301.
  { type: 'redirect', source: '/telecharger', destination: '/app' },
  { type: 'rewrite', source: '/app', destination: '/app-page.html' },
  // LIEN COURT D'UN SALON (23 déc. 2026) : `salondz.com/<slug>` porte le même aperçu WhatsApp/Facebook
  // que `/s/<slug>`. Les pages du site d'abord, puis tout autre segment unique = un salon.
  ...reserves.map((r) => ({ type: 'rewrite', source: `/${r}`, destination: '/app.html' })),
  { type: 'rewrite', source: '/:slug', destination: `${API_URL}/share/s/:slug` },
  // Le reste est l'application : coquille sans adresse canonique.
  { type: 'rewrite', source: '/*', destination: '/app.html' },
];

const siteSpec = {
  type: 'static_site',
  name: SITE_NAME,
  ownerId: OWNER_ID,
  repo: REPO,
  branch: 'main',
  autoDeploy: 'yes',
  rootDir: '.',
  buildFilter: {
    paths: ['apps/web/**', 'packages/**', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', '.npmrc', 'render.yaml'],
    ignoredPaths: [],
  },
  envVars,
  serviceDetails: {
    buildCommand: 'pnpm install --frozen-lockfile --filter "@salondz/web..." && pnpm --filter @salondz/web build:site',
    publishPath: 'apps/web/dist',
    pullRequestPreviewsEnabled: 'no',
    routes: SITE_ROUTES,
    headers: SITE_HEADERS,
  },
};

// ---------------------------------------------------------------------------
const services = await get('/services?limit=50');
const byName = (n) => services.find((s) => s.service.name === n)?.service;
const apiService = byName(API_SERVICE_NAME);
let site = byName(SITE_NAME);
let deployId;

if (!site) {
  const res = await call('POST', '/services', siteSpec);
  site = res.service;
  deployId = res.deployId;
  console.log(`Site créé : ${site.name} (${site.id}) → ${site.serviceDetails?.url}`);
} else {
  console.log(`Site existant : ${site.name} (${site.id}) → ${site.serviceDetails?.url}`);
  // Fusion avec l'existant : une variable posée à la main dans le dashboard ne doit jamais disparaître
  // parce qu'elle manque dans le .env local.
  const existing = (await call('GET', `/services/${site.id}/env-vars`)) ?? [];
  const merged = new Map(existing.map((e) => [e.envVar.key, e.envVar.value]));
  for (const v of envVars) merged.set(v.key, v.value);
  await call('PUT', `/services/${site.id}/env-vars`, [...merged].map(([key, value]) => ({ key, value })));
  await call('PUT', `/services/${site.id}/headers`, SITE_HEADERS);
  await call('PUT', `/services/${site.id}/routes`, SITE_ROUTES);
  console.log(`Réécritures resynchronisées (${SITE_ROUTES.length}).`);
  console.log(`En-têtes resynchronisés (${SITE_HEADERS.length}).`);
  console.log(`Variables de build fusionnées (${merged.size}).`);
  if (forceDeploy) {
    deployId = (await call('POST', `/services/${site.id}/deploys`, { clearCache: 'do_not_clear' })).id;
  }
}
const siteUrl = site.serviceDetails?.url ?? `https://${SITE_NAME}.onrender.com`;

// CORS de l'API : le site web doit figurer dans CORS_ORIGINS.
if (apiService) {
  const vars = (await get(`/services/${apiService.id}/env-vars?limit=100`)).map((e) => e.envVar);
  const cors = vars.find((v) => v.key === 'CORS_ORIGINS');
  const origins = new Set((cors?.value ?? '').split(',').map((s) => s.trim()).filter(Boolean));
  let changed = false;
  if (!origins.has(siteUrl)) {
    origins.add(siteUrl);
    await call('PUT', `/services/${apiService.id}/env-vars/CORS_ORIGINS`, { value: [...origins].join(',') });
    console.log(`CORS_ORIGINS de l'API mis à jour : ${[...origins].join(',')}.`);
    changed = true;
  } else {
    console.log(`CORS_ORIGINS de l'API contient déjà ${siteUrl}.`);
  }

  // Secrets de l'API tenus dans le `.env` local et recopiés sur Render à l'identique. Ils ne sont
  // jamais affichés — seulement leur nom et le fait qu'ils aient changé. Un secret absent du `.env`
  // est ignoré : on ne l'efface pas sur Render, où il a pu être posé à la main.
  const SECRETS_API = ['APNS_KEY', 'APNS_KEY_ID', 'APNS_TEAM_ID', 'FCM_SERVICE_ACCOUNT'];
  for (const cle of SECRETS_API) {
    const local = process.env[cle];
    if (!local) continue;
    if (vars.find((v) => v.key === cle)?.value === local) {
      console.log(`${cle} : déjà à jour.`);
      continue;
    }
    await call('PUT', `/services/${apiService.id}/env-vars/${cle}`, { value: local });
    console.log(`${cle} : posé sur Render.`);
    changed = true;
  }
  // Une variable modifiée par l'API Render ne redéploie PAS le service : on le fait explicitement.
  if (changed || redeployApi) {
    const dep = await call('POST', `/services/${apiService.id}/deploys`, { clearCache: 'do_not_clear' });
    await follow(apiService.id, dep.id, "Redéploiement de l'API");
  }
  const pre = await fetch(`${API_URL}/v1/salons`, { method: 'OPTIONS', headers: { Origin: siteUrl, 'Access-Control-Request-Method': 'GET' } });
  const allow = pre.headers.get('access-control-allow-origin');
  console.log(`CORS ${siteUrl} → API : ${allow === siteUrl ? 'ok' : `KO (allow-origin=${allow})`}`);
}
else {
  console.warn(`Service ${API_SERVICE_NAME} introuvable : CORS_ORIGINS non modifié.`);
}

// Suivi du déploiement du site.
if (deployId) await follow(site.id, deployId, 'Déploiement du site');

// Vérification HTTP.
const r = await fetch(`${siteUrl}/`, { redirect: 'manual' });
const html = await r.text();
console.log(`GET ${siteUrl}/ → ${r.status} ${/<div id="root">/.test(html) ? '(index Vite ok)' : '(contenu inattendu)'}`);
const deep = await fetch(`${siteUrl}/favoris`, { redirect: 'manual' });
console.log(`GET ${siteUrl}/favoris → ${deep.status} (règle SPA ${deep.status === 200 ? 'ok' : 'KO'})`);

/**
 * LE SITE EST L'APPLICATION. Depuis que la coque grand public tourne en mode EN LIGNE, ce qui part
 * ici part aussi, dans la minute, sur tous les téléphones — sans que le Play Store serve de filet.
 * On ne quitte donc pas ce script sans avoir vérifié que le site se comporte encore correctement
 * vu PAR la coque. `--sans-controle` pour s'en passer (déploiement de l'API seule, mise au point).
 */
if (deployId && !process.argv.includes('--sans-controle')) {
  console.log('\nContrôle de la coque mobile…');
  const { execFileSync } = await import('node:child_process');
  const controle = fileURLToPath(new URL('check-coque.mjs', import.meta.url));
  try {
    execFileSync(process.execPath, [controle, '--url', siteUrl], { stdio: 'inherit' });
  } catch {
    console.error('\n✖ Le site ne se comporte plus correctement dans la coque, et il EST l’application de tout le monde.');
    fail('  Corriger et redéployer, ou revenir en arrière.');
  }
}

// ---------------------------------------------------------------------------
async function get(path) {
  return call('GET', path);
}
async function follow(serviceId, id, label) {
  process.stdout.write(`${label} `);
  for (let i = 0; i < 90; i++) {
    const d = await get(`/services/${serviceId}/deploys/${id}`);
    process.stdout.write(`${d.status} `);
    if (d.status === 'live') break;
    if (/failed|canceled|deactivated/.test(d.status)) fail(`\n${label} : ${d.status} — voir les logs sur https://dashboard.render.com`);
    await new Promise((r) => setTimeout(r, 10_000));
  }
  console.log();
}
async function call(method, path, body) {
  const res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) fail(`${method} ${path} → ${res.status} ${typeof json === 'string' ? json : json?.message ?? text}`);
  return json;
}
function fail(msg) {
  console.error(msg);
  process.exit(1);
}
