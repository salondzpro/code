/**
 * Icônes de l'APPLICATION WEB « Salon DZ Admin » (16 déc. 2026, demande du propriétaire) : le super
 * admin s'installe depuis le navigateur (« Ajouter à l'écran d'accueil ») et s'ouvre sur /admin.
 * Même marque que les applications (« S » blanc sur encre, `lib/logo.ts`), « ADMIN » dessous en
 * capitales espacées : voisine de Salon DZ et de Salon DZ Pro sur l'écran d'accueil, elle se repère
 * sans lire.
 *
 *   node scripts/make-admin-icons.mjs   → apps/web/public/admin-app/*.png
 */
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pw from 'playwright-core';
import { symbole, S_RATIO, LOGO_INK } from '../apps/web/src/lib/logo.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'apps', 'web', 'public', 'admin-app');
mkdirSync(OUT, { recursive: true });
const inter = readFileSync(path.join(ROOT, 'apps', 'web', 'public', 'fonts', 'inter-600.woff2')).toString('base64');
const CAP = 0.7275; // hauteur de capitale d'Inter, en em

/** `zone` = part du carré occupée par le dessin (0,6 icône pleine ; 0,42 zone sûre « maskable »). */
function icone(t, zone = 0.6) {
  const sh = t * zone * 0.52;
  const sw = sh * S_RATIO;
  const cap = sh * 0.22;
  const fs = cap / CAP;
  const gap = sh * 0.26;
  const top = (t - (sh + gap + cap)) / 2;
  const largeur = sh * 1.25;
  const texte =
    `<text x="${t / 2}" y="${top + sh + gap + cap}" text-anchor="middle" font-family="Inter" font-weight="600" ` +
    `font-size="${fs}" fill="#fff" textLength="${largeur}" lengthAdjust="spacing">ADMIN</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" width="${t}" height="${t}">` +
    `<rect width="${t}" height="${t}" fill="${LOGO_INK}"/>${symbole(sh, (t - sw) / 2, top, '#fff')}${texte}</svg>`;
}

const browser = await pw.chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
async function shoot(nom, t, zone) {
  await page.setViewportSize({ width: t, height: t });
  await page.setContent(
    `<style>@font-face{font-family:Inter;font-weight:600;src:url(data:font/woff2;base64,${inter}) format('woff2')}` +
      `html,body{margin:0;width:${t}px;height:${t}px;overflow:hidden}</style>${icone(t, zone)}`,
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(OUT, nom), clip: { x: 0, y: 0, width: t, height: t } });
}
try {
  await shoot('icon-192.png', 192);
  await shoot('icon-512.png', 512);
  await shoot('icon-maskable-512.png', 512, 0.42);
  await shoot('apple-touch-icon.png', 180);
} finally {
  await browser.close();
}
console.log('Icônes écrites dans', OUT);
