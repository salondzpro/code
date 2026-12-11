/**
 * Images FIXES des cartes Apple Wallet (11 déc. 2026, refaites le même soir au style « vitrine » à la
 * demande du propriétaire) : icône (notifications, écran verrouillé), logo « S + SALON DZ » en haut à
 * gauche de la carte, et l'ATLAS de la police Plus Jakarta Sans 600 (titres de la vitrine) avec lequel
 * le serveur écrit le nom du salon dans le bandeau (`lib/wallet/strip.ts`) — Wallet n'accepte aucune
 * police dans ses champs, le style passe donc par l'image.
 *
 *   node scripts/make-wallet-images.mjs
 *
 * Écrit `apps/api/src/lib/wallet/images.ts` (PNG et atlas en base64) : tout voyage dans le bundle de
 * l'API, rien à copier dans l'image Docker.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import pw from 'playwright-core';
import { iconeSvg, nomLargeur, nomLigne, symbole, S_RATIO } from '../apps/web/src/lib/logo.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'apps', 'api', 'src', 'lib', 'wallet', 'images.ts');
const FONT = path.join(ROOT, 'apps', 'web', 'public', 'fonts', 'jakarta-latin.woff2');
const INK = '#1d1d20'; // --color-ink

/** Logo : le « S » puis « SALON DZ », à l'encre, sur fond transparent ; zone du logo Apple : 160 × 50 points. */
function logoSvg(scale) {
  const h = 50 * scale;
  const sh = 26 * scale;
  const sw = sh * S_RATIO;
  const cap = 8.6 * scale;
  const gap = 9 * scale;
  const w = Math.ceil(2 * scale + sw + gap + nomLargeur(cap) + 4 * scale);
  const corps = symbole(sh, 2 * scale, (h - sh) / 2, INK) + nomLigne(cap, 2 * scale + sw + gap, (h - cap) / 2, INK);
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${corps}</svg>`, w, h };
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

// ------------------------------------------------------------------ atlas de Plus Jakarta Sans 600
const SIZE = 96;
const CHARS =
  Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') +
  'àâäáãçéèêëíìîïñóòôöõúùûüÿœæÀÂÄÁÇÉÈÊËÍÎÏÑÓÔÖÚÙÛÜŸŒÆ’‘“”«»–—−·…€°';
await page.setContent('<html><body></body></html>');
const atlas = await page.evaluate(
  async ({ fontB64, chars, size }) => {
    const face = new FontFace('J', `url(data:font/woff2;base64,${fontB64})`, { weight: '600' });
    await face.load();
    document.fonts.add(face);
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    const font = `600 ${size}px J`;
    ctx.font = font;
    const probe = ctx.measureText('Hg');
    const asc = Math.ceil(probe.fontBoundingBoxAscent);
    const desc = Math.ceil(probe.fontBoundingBoxDescent);
    const H = asc + desc + 4;
    const pad = 2;
    const glyphs = [];
    let x = 0;
    for (const ch of chars) {
      ctx.font = font;
      const m = ctx.measureText(ch);
      const left = Math.ceil(m.actualBoundingBoxLeft);
      const w = ch === ' ' ? 0 : Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight) + pad * 2;
      glyphs.push({ ch, x, w, adv: m.width, ox: -(left + pad) });
      x += w;
    }
    c.width = Math.max(1, x);
    c.height = H;
    ctx.font = font;
    ctx.fillStyle = '#000';
    ctx.textBaseline = 'alphabetic';
    for (const g of glyphs) if (g.w) ctx.fillText(g.ch, g.x - g.ox, asc + 2);
    const data = ctx.getImageData(0, 0, c.width, H).data;
    const alpha = new Array(c.width * H);
    for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
    return { W: c.width, H, asc: asc + 2, glyphs, alpha };
  },
  { fontB64: fs.readFileSync(FONT).toString('base64'), chars: CHARS, size: SIZE },
);
await browser.close();

const packed = zlib.deflateSync(Buffer.from(atlas.alpha), { level: 9 }).toString('base64');
const glyphs = Object.fromEntries(atlas.glyphs.map((g) => [g.ch, [g.x, g.w, Math.round(g.adv * 100) / 100, g.ox]]));

const lignes = Object.entries(images).map(([n, b]) => `  '${n}': '${b.toString('base64')}',`);
fs.writeFileSync(
  OUT,
  `/** FICHIER GÉNÉRÉ par \`node scripts/make-wallet-images.mjs\` — ne pas modifier à la main. */\n` +
    `export const WALLET_IMAGES: Record<string, string> = {\n${lignes.join('\n')}\n};\n\n` +
    `/** Plus Jakarta Sans 600 à ${SIZE} px : glyphe → [x dans l'atlas, largeur, avance, décalage]. Alpha dégonflé (zlib). */\n` +
    `export const WALLET_FONT = {\n  size: ${SIZE},\n  width: ${atlas.W},\n  height: ${atlas.H},\n  ascent: ${atlas.asc},\n` +
    `  glyphs: ${JSON.stringify(glyphs)} as Record<string, [number, number, number, number]>,\n  atlas: '${packed}',\n};\n`,
);
console.log(`${Object.keys(images).length} images, ${atlas.glyphs.length} glyphes (${Math.round(packed.length / 1024)} Ko) → ${path.relative(ROOT, OUT)}`);
