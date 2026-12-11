/**
 * Images FIXES des cartes Apple Wallet (11 déc. 2026) : icône (notifications, écran verrouillé) et logo
 * (en haut à gauche de la carte), tirées du LOGO DÉFINITIF (`apps/web/src/lib/logo.ts`).
 *
 *   node scripts/make-wallet-images.mjs
 *
 * Écrit `apps/api/src/lib/wallet/images.ts` (PNG en base64) : les images voyagent dans le bundle de
 * l'API, rien à copier dans l'image Docker. Le bandeau des tampons, lui, est dessiné à la demande
 * (`lib/wallet/strip.ts`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pw from 'playwright-core';
import { iconeSvg, symbole, S_RATIO } from '../apps/web/src/lib/logo.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'apps', 'api', 'src', 'lib', 'wallet', 'images.ts');
const INK = '#1d1d20'; // --color-ink

/** Logo : le « S » à l'encre sur fond transparent, 50 points de haut (zone du logo Apple). */
function logoSvg(scale) {
  const h = 50 * scale;
  const sh = 30 * scale;
  const sw = sh * S_RATIO;
  const w = Math.ceil(sw + 4 * scale);
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${symbole(sh, 2 * scale, (h - sh) / 2, INK)}</svg>`, w, h };
}

const browser = await pw.chromium.launch(process.env.PLAYWRIGHT_CHROME ? { executablePath: process.env.PLAYWRIGHT_CHROME } : { channel: 'chrome' });
const page = await browser.newPage({ deviceScaleFactor: 1 });
async function shot(svg, w, h, transparent) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  return page.screenshot({ omitBackground: transparent, clip: { x: 0, y: 0, width: w, height: h } });
}

const images = {};
for (const [suffix, scale] of [['', 1], ['@2x', 2], ['@3x', 3]]) {
  const t = 29 * scale;
  images[`icon${suffix}.png`] = await shot(iconeSvg({ taille: t, fond: INK }), t, t, false);
  const l = logoSvg(scale);
  images[`logo${suffix}.png`] = await shot(l.svg, l.w, l.h, true);
}
await browser.close();

const lignes = Object.entries(images).map(([n, b]) => `  '${n}': '${b.toString('base64')}',`);
fs.writeFileSync(
  OUT,
  `/** FICHIER GÉNÉRÉ par \`node scripts/make-wallet-images.mjs\` — ne pas modifier à la main. */\nexport const WALLET_IMAGES: Record<string, string> = {\n${lignes.join('\n')}\n};\n`,
);
console.log(`${Object.keys(images).length} images → ${path.relative(ROOT, OUT)}`);
