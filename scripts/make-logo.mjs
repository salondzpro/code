/**
 * IMAGES DU LOGO DÉFINITIF (4 déc. 2026) pour le SITE, depuis la source unique `apps/web/src/lib/logo.ts` :
 *
 *   node scripts/make-logo.mjs
 *
 *   public/favicon.svg            icône d'onglet : « S » blanc sur carré d'encre arrondi
 *   public/icon-192.png, icon-512.png, apple-touch-icon.png (180)   icônes d'écran d'accueil
 *   public/icon-maskable.svg, icon-maskable-512.png                  icône masquable (zone sûre 80 %)
 *   public/logo/app-client.png, app-pro.png (256)                   icônes des deux applications (bandeaux)
 *   public/logo/salondz.svg, salondz-blanc.svg, salondz-pro.svg, salondz-empile.svg   logos à télécharger
 *
 * Les icônes des APPLICATIONS (Android, iPhone, Play Store) : `scripts/make-capacitor-icons.mjs`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pw from 'playwright-core';
import { iconeSvg, logoSvg, symbole, S_RATIO, LOGO_INK } from '../apps/web/src/lib/logo.ts';

const PUB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'web', 'public');
fs.mkdirSync(path.join(PUB, 'logo'), { recursive: true });

// Icône d'onglet : le « S » occupe plus de place que sur l'icône d'application, elle est minuscule.
const fav = (() => {
  const h = 30;
  const w = h * S_RATIO;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${LOGO_INK}"/>${symbole(h, (64 - w) / 2, (64 - h) / 2, '#ffffff')}</svg>`;
})();
fs.writeFileSync(path.join(PUB, 'favicon.svg'), fav + '\n');
fs.writeFileSync(path.join(PUB, 'icon-maskable.svg'), iconeSvg({ taille: 512, zone: 0.5 }) + '\n');
for (const [nom, o] of [
  ['salondz.svg', { forme: 'nom' }],
  ['salondz-blanc.svg', { forme: 'nom', couleur: '#ffffff' }],
  ['salondz-pro.svg', { forme: 'nom', pro: true }],
  ['salondz-empile.svg', { forme: 'empile' }],
]) fs.writeFileSync(path.join(PUB, 'logo', nom), logoSvg(o).svg + '\n');

const browser = await pw.chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
async function png(fichier, taille, svg) {
  await page.setViewportSize({ width: taille, height: taille });
  await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${taille}px;height:${taille}px}</style>${svg}`);
  await page.screenshot({ path: path.join(PUB, fichier), clip: { x: 0, y: 0, width: taille, height: taille } });
  console.log('✔', fichier);
}
try {
  await png('icon-192.png', 192, iconeSvg({ taille: 192 }));
  await png('icon-512.png', 512, iconeSvg({ taille: 512 }));
  await png('apple-touch-icon.png', 180, iconeSvg({ taille: 180 }));
  await png('icon-maskable-512.png', 512, iconeSvg({ taille: 512, zone: 0.5 }));
  await png('logo/app-client.png', 256, iconeSvg({ taille: 256 }));
  await png('logo/app-pro.png', 256, iconeSvg({ taille: 256, pro: true }));
} finally {
  await browser.close();
}
