/**
 * Fabrique `public/app-page.html` (page autonome de l'adresse officielle salondz.com/app) à partir de
 * `scripts/app.modele.html` : y incruste le logo de `src/lib/logo.ts` (source unique), les logos des
 * stores et les QR codes (ordinateur), pour que la page n'ait AUCUN fichier à charger en plus d'elle-même.
 * Usage : node scripts/make-app-page.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { iconeSvg } from '../src/lib/logo.ts';

const ici = (p) => fileURLToPath(new URL(p, import.meta.url));
const APPLE =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.72-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.87-.76-1.47.02-2.83.86-3.59 2.18-1.53 2.66-.39 6.59 1.1 8.75.73 1.05 1.6 2.24 2.73 2.2 1.1-.05 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.13.84-1.22 1.18-2.4 1.2-2.46-.03-.01-2.3-.88-2.33-3.5zM14.2 6.13c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.54 1.31-.56.64-1.05 1.68-.92 2.67.97.08 1.96-.49 2.56-1.22z"/></svg>';
const PLAY =
  '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.6 1.8 13.4 12 3.6 22.2c-.35-.2-.6-.6-.6-1.1V2.9c0-.5.25-.9.6-1.1Z" fill="#00d7fe"/><path d="M16.9 8.5 13.4 12 3.6 1.8c.3-.2.75-.2 1.15.02L16.9 8.5Z" fill="#00f076"/><path d="m16.9 15.5-12.15 6.68c-.4.22-.85.22-1.15.02L13.4 12l3.5 3.5Z" fill="#ff3a44"/><path d="m20.4 10.4-3.5-1.9L13.4 12l3.5 3.5 3.5-1.9c.95-.53.95-1.67 0-2.2Z" fill="#ffd500"/></svg>';
const sansXmlns = (s) => s.replace(' xmlns="http://www.w3.org/2000/svg"', '');
const ic = sansXmlns(iconeSvg({ taille: 96 })).replace(/ width="96" height="96"/, '');
const icPro = sansXmlns(iconeSvg({ taille: 96, pro: true })).replace(/ width="96" height="96"/, '');
const qr = (url) => QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1d1d20', light: '#ffffff' } }).then((x) => x.replace(/\s*\n\s*/g, ''));
const QRPRO = await qr('https://salondz.com/app?src=qr');
const QRCLIENT = await qr('https://salondz.com/app?audience=client&src=qr');
const js = (s) => s.replace(/'/g, "\'");

const html = readFileSync(ici('./app.modele.html'), 'utf8')
  .replaceAll("'{{APPLE}}'", `'${js(APPLE)}'`)
  .replaceAll("'{{PLAY}}'", `'${js(PLAY)}'`)
  .replaceAll("'{{IC_JS}}'", `'${js(ic)}'`)
  .replaceAll("'{{ICPRO_JS}}'", `'${js(icPro)}'`)
  .replaceAll("'{{QRPRO_JS}}'", `'${js(QRPRO)}'`)
  .replaceAll("'{{QRCLIENT_JS}}'", `'${js(QRCLIENT)}'`)
  .replaceAll('{{APPLE}}', APPLE)
  .replaceAll('{{PLAY}}', PLAY)
  .replaceAll('{{ICPRO}}', icPro);
if (/\{\{\w+\}\}/.test(html)) throw new Error('app : un repère {{…}} n’a pas été remplacé');
writeFileSync(ici('../public/app-page.html'), html);
console.log(`[app] public/app-page.html — ${(Buffer.byteLength(html) / 1024).toFixed(1)} Ko`);
