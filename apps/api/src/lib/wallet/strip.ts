/**
 * BANDEAU DE LA CARTE WALLET — style « VITRINE » (11 déc. 2026, demande du propriétaire d'après la
 * fiche App Store de Salon DZ Pro : « ce fond, cette écriture, ce style, des textes bien grands »).
 *
 * Wallet n'accepte aucune police dans ses champs : tout ce qui porte le style est donc DESSINÉ ici,
 * dans l'image du bandeau (375 × 144 points, contenu tenu dans la bande centrale de 123 points, la
 * hauteur que certains iPhone réservent aux cartes de magasin) :
 *   - le fond de la vitrine : gris très clair et trois halos flous (beige, gris-bleu, sable), fondus
 *     vers le haut et le bas pour se raccorder sans couture à la couleur de la carte ;
 *   - le titre en DEUX TONS, Plus Jakarta Sans 600 serrée (atlas `WALLET_FONT`) : le nom du salon à
 *     l'encre, puis le cadeau en gris (`--vitrine-gris`) ;
 *   - les tampons (passages) ou la barre (points) à l'encre ; le cadeau gagné reste VERT (couleur de sens).
 *
 * Aucune bibliothèque d'image : formes en distances signées, lettres échantillonnées dans l'atlas,
 * PNG encodé avec zlib. Mis en cache (clé : tout ce qui se voit).
 */
import zlib from 'node:zlib';
import { crc32 } from './pkpass';
import { WALLET_FONT } from './images';

type Rgb = readonly [number, number, number];
const C = {
  fond: [246, 246, 248] as Rgb, // couleur de la carte (pass.json backgroundColor)
  encre: [29, 29, 32] as Rgb, // --color-ink
  gris: [157, 157, 164] as Rgb, // --vitrine-gris (seconde ligne des titres)
  trait: [200, 200, 206] as Rgb, // tampons à venir
  piste: [228, 228, 233] as Rgb, // barre des points
  vert: [95, 138, 78] as Rgb, // --color-ok : cadeau gagné
  blanc: [255, 255, 255] as Rgb,
};
/** Halos de la vitrine (tokens.css --vitrine-halo-*), centre et rayons en points. */
const HALOS: { cx: number; cy: number; rx: number; ry: number; c: Rgb; a: number }[] = [
  { cx: 30, cy: 118, rx: 200, ry: 105, c: [239, 226, 210], a: 0.85 },
  { cx: 350, cy: 18, rx: 190, ry: 100, c: [223, 228, 238], a: 0.9 },
  { cx: 215, cy: 150, rx: 150, ry: 75, c: [246, 236, 226], a: 0.8 },
];

export const STRIP_W = 375;
export const STRIP_H = 144;
const MARGE = 20;

export interface StripInput {
  /** Première ligne, à l'encre (le nom du salon). */
  title: string;
  /** Seconde ligne, en gris (le cadeau, le code). */
  subtitle: string;
  /** Tampons, barre, ou rien (code promo, pas de programme). */
  mode: 'visits' | 'points' | null;
  threshold: number;
  progress: number;
  gift: boolean;
}

// ------------------------------------------------------------------------------- police (atlas)
let atlas: Uint8Array | null = null;
const alphaAtlas = () => (atlas ??= new Uint8Array(zlib.inflateSync(Buffer.from(WALLET_FONT.atlas, 'base64'))));
/** Resserrement des titres de la vitrine : −0,048 em. */
const TRACK = -0.048;

/** Le texte peut-il s'écrire avec l'atlas (latin) ? Sinon le salon garde son nom dans `logoText`. */
export const ecrivable = (s: string) => [...s].every((ch) => ch in WALLET_FONT.glyphs);

function largeur(text: string, size: number): number {
  const k = size / WALLET_FONT.size;
  let w = 0;
  const chars = [...text];
  chars.forEach((ch, i) => {
    const g = WALLET_FONT.glyphs[ch] ?? WALLET_FONT.glyphs['?']!;
    w += g[2] * k + (i < chars.length - 1 && ch !== ' ' ? TRACK * size : 0);
  });
  return w;
}

/** Coupe avec « … » pour tenir dans `max` points. */
function tenir(text: string, size: number, max: number): string {
  if (largeur(text, size) <= max) return text;
  let t = [...text];
  while (t.length > 1 && largeur(`${t.join('').trimEnd()}…`, size) > max) t = t.slice(0, -1);
  return `${t.join('').trimEnd()}…`;
}

type Px = { w: number; h: number; scale: number; data: Uint8Array };
function blend(px: Px, x: number, y: number, c: Rgb, a: number) {
  if (a <= 0 || x < 0 || y < 0 || x >= px.w || y >= px.h) return;
  const o = (y * px.w + x) * 3;
  const b = Math.min(1, a);
  for (let i = 0; i < 3; i++) px.data[o + i] = Math.round(px.data[o + i]! * (1 - b) + c[i]! * b);
}

/** Alpha de l'atlas pour le glyphe qui commence en `gx` (0 hors du glyphe). */
const lire = (A: Uint8Array, gx: number, gw: number, x: number, y: number) => (x < 0 || y < 0 || x >= gw || y >= WALLET_FONT.height ? 0 : A[y * WALLET_FONT.width + gx + x]!);

/** Écrit `text` centré sur `cx`, ligne de base `base` (points). */
function ecrire(px: Px, text: string, cx: number, base: number, size: number, color: Rgb) {
  const A = alphaAtlas();
  const k = (size / WALLET_FONT.size) * px.scale;
  let pen = (cx - largeur(text, size) / 2) * px.scale;
  const top = base * px.scale - WALLET_FONT.ascent * k;
  for (const ch of text) {
    const g = WALLET_FONT.glyphs[ch] ?? WALLET_FONT.glyphs['?']!;
    const [gx, gw, adv, ox] = g;
    if (gw > 0) {
      const left = pen + ox * k;
      const x0 = Math.max(0, Math.floor(left));
      const x1 = Math.min(px.w - 1, Math.ceil(left + gw * k));
      const y0 = Math.max(0, Math.floor(top));
      const y1 = Math.min(px.h - 1, Math.ceil(top + WALLET_FONT.height * k));
      for (let y = y0; y <= y1; y++) {
        const v = (y + 0.5 - top) / k - 0.5;
        const vy = Math.floor(v);
        const fy = v - vy;
        if (vy < -1 || vy >= WALLET_FONT.height) continue;
        for (let x = x0; x <= x1; x++) {
          const u = (x + 0.5 - left) / k - 0.5;
          const ux = Math.floor(u);
          const fx = u - ux;
          if (ux < -1 || ux >= gw) continue;
          const a = (lire(A, gx, gw, ux, vy) * (1 - fx) + lire(A, gx, gw, ux + 1, vy) * fx) * (1 - fy) + (lire(A, gx, gw, ux, vy + 1) * (1 - fx) + lire(A, gx, gw, ux + 1, vy + 1) * fx) * fy;
          if (a > 0) blend(px, x, y, color, a / 255);
        }
      }
    }
    pen += (adv + (ch === ' ' ? 0 : TRACK * WALLET_FONT.size)) * k;
  }
}

// ------------------------------------------------------------------------------- formes
type Sdf = (x: number, y: number) => number;
const disque = (cx: number, cy: number, r: number): Sdf => (x, y) => Math.hypot(x - cx, y - cy) - r;
const anneau = (cx: number, cy: number, r: number, e: number): Sdf => (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r) - e / 2;
const trait = (ax: number, ay: number, bx: number, by: number, e: number): Sdf => (x, y) => {
  const px = x - ax;
  const py = y - ay;
  const vx = bx - ax;
  const vy = by - ay;
  const h = Math.max(0, Math.min(1, (px * vx + py * vy) / (vx * vx + vy * vy)));
  return Math.hypot(px - vx * h, py - vy * h) - e / 2;
};
const rect = (x0: number, y0: number, x1: number, y1: number, r: number): Sdf => (x, y) => {
  const qx = Math.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + r;
  const qy = Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const contour = (f: Sdf, e: number): Sdf => (x, y) => Math.abs(f(x, y)) - e / 2;

/** Dessine une forme dans sa boîte (points) ; `pointilles` : un tiret sur deux autour de (cx, cy). */
function forme(px: Px, d: Sdf, color: Rgb, box: [number, number, number, number], pointilles?: { cx: number; cy: number; n: number }) {
  const s = px.scale;
  for (let y = Math.max(0, Math.floor(box[1] * s)); y < Math.min(px.h, Math.ceil(box[3] * s)); y++) {
    for (let x = Math.max(0, Math.floor(box[0] * s)); x < Math.min(px.w, Math.ceil(box[2] * s)); x++) {
      const fx = (x + 0.5) / s;
      const fy = (y + 0.5) / s;
      if (pointilles) {
        const a = (Math.atan2(fy - pointilles.cy, fx - pointilles.cx) + Math.PI) / (2 * Math.PI);
        if (Math.floor(a * pointilles.n * 2) % 2 === 1) continue;
      }
      const cov = Math.max(0, Math.min(1, 0.5 - d(fx, fy) * s));
      if (cov > 0) blend(px, x, y, color, cov);
    }
  }
}

/** L'icône cadeau de lucide (24 × 24, trait 2) au centre (cx, cy), côté `taille`. */
function cadeau(px: Px, cx: number, cy: number, taille: number, color: Rgb) {
  const k = taille / 24;
  const X = (v: number) => cx + (v - 12) * k;
  const Y = (v: number) => cy + (v - 12) * k;
  const e = 2 * k;
  const box: [number, number, number, number] = [cx - taille / 2 - 1, cy - taille / 2 - 1, cx + taille / 2 + 1, cy + taille / 2 + 1];
  forme(px, contour(rect(X(3), Y(8), X(21), Y(12), k), e), color, box);
  forme(px, contour(rect(X(5), Y(12), X(19), Y(21), 0.5 * k), e), color, box);
  forme(px, trait(X(12), Y(8), X(12), Y(21), e), color, box);
  const boucle = (bx: number): Sdf => (x, y) => (y > Y(8) ? 1e9 : anneau(X(bx), Y(5.5), 2.5 * k, e)(x, y));
  forme(px, boucle(9.5), color, box);
  forme(px, boucle(14.5), color, box);
}

/** Coche blanche dans un tampon plein. */
function coche(px: Px, cx: number, cy: number, r: number) {
  const e = Math.max(1.6, r * 0.16);
  const box: [number, number, number, number] = [cx - r, cy - r, cx + r, cy + r];
  forme(px, trait(cx - r * 0.38, cy + r * 0.02, cx - r * 0.1, cy + r * 0.3, e), C.blanc, box);
  forme(px, trait(cx - r * 0.1, cy + r * 0.3, cx + r * 0.4, cy - r * 0.3, e), C.blanc, box);
}

// ------------------------------------------------------------------------------- composition
function fond(px: Px) {
  const s = px.scale;
  for (let y = 0; y < px.h; y++) {
    const fy = (y + 0.5) / s;
    // Fondu haut et bas : les halos s'éteignent à 18 points des bords (raccord avec la carte).
    const bord = Math.min(1, Math.min(fy, STRIP_H - fy) / 18);
    const attenue = bord * bord * (3 - 2 * bord);
    for (let x = 0; x < px.w; x++) {
      const fx = (x + 0.5) / s;
      let r = C.fond[0];
      let g = C.fond[1];
      let b = C.fond[2];
      for (let i = 0; i < HALOS.length; i++) {
        const h = HALOS[i]!;
        const dx = (fx - h.cx) / h.rx;
        const dy = (fy - h.cy) / h.ry;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 1) continue;
        const a = h.a * (1 - Math.sqrt(d2)) * attenue;
        r += (h.c[0] - r) * a;
        g += (h.c[1] - g) * a;
        b += (h.c[2] - b) * a;
      }
      const o = (y * px.w + x) * 3;
      px.data[o] = Math.round(r);
      px.data[o + 1] = Math.round(g);
      px.data[o + 2] = Math.round(b);
    }
  }
}

function png(w: number, h: number, rgb: Uint8Array): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

export function renderStrip(p: StripInput, scale: number): Buffer {
  const px: Px = { w: STRIP_W * scale, h: STRIP_H * scale, scale, data: new Uint8Array(STRIP_W * STRIP_H * scale * scale * 3) };
  fond(px);

  // Titre : une taille commune aux deux lignes, la plus grande qui tient (28 → 19 points), puis « … ».
  const utile = STRIP_W - MARGE * 2;
  let size = 28;
  while (size > 19 && (largeur(p.title, size) > utile || largeur(p.subtitle, size) > utile)) size -= 1;
  const l1 = tenir(p.title, size, utile);
  const l2 = p.subtitle ? tenir(p.subtitle, size, utile) : '';
  const ligne = size * 1.06;
  const lignes = l2 ? 2 : 1;
  const hTexte = lignes * ligne;
  const hTampons = p.mode ? 26 : 0;
  const ecart = p.mode ? 14 : 0;
  const top = (STRIP_H - (hTexte + ecart + hTampons)) / 2;
  const base1 = top + size * 0.86;
  ecrire(px, l1, STRIP_W / 2, base1, size, C.encre);
  if (l2) ecrire(px, l2, STRIP_W / 2, base1 + ligne, size, C.gris);

  const cy = top + hTexte + ecart + hTampons / 2;
  if (p.mode === 'points') {
    const r = 13;
    const largeurBarre = Math.min(240, utile - 2 * r - 12);
    const x0 = (STRIP_W - (largeurBarre + 12 + 2 * r)) / 2;
    const x1 = x0 + largeurBarre;
    const gx = x1 + 12 + r;
    const pct = p.gift ? 1 : Math.max(0, Math.min(1, p.progress / Math.max(1, p.threshold)));
    const boxB: [number, number, number, number] = [x0 - 2, cy - 8, x1 + 2, cy + 8];
    forme(px, rect(x0, cy - 4, x1, cy + 4, 4), C.piste, boxB);
    if (pct > 0) forme(px, rect(x0, cy - 4, x0 + Math.max(8, (x1 - x0) * pct), cy + 4, 4), C.encre, boxB);
    const boxG: [number, number, number, number] = [gx - r - 2, cy - r - 2, gx + r + 2, cy + r + 2];
    if (p.gift) {
      forme(px, disque(gx, cy, r), C.vert, boxG);
      cadeau(px, gx, cy, 15, C.blanc);
    } else {
      forme(px, anneau(gx, cy, r - 0.75, 1.5), C.encre, boxG);
      cadeau(px, gx, cy, 15, C.encre);
    }
  } else if (p.mode === 'visits') {
    const n = p.threshold + 1; // le dernier rond porte le cadeau
    const ecartT = 8;
    const diam = Math.min(26, (utile - (n - 1) * ecartT) / n);
    const r = diam / 2;
    const total = n * diam + (n - 1) * ecartT;
    for (let i = 0; i < n; i++) {
      const cx = (STRIP_W - total) / 2 + r + i * (diam + ecartT);
      const box: [number, number, number, number] = [cx - r - 2, cy - r - 2, cx + r + 2, cy + r + 2];
      if (i === n - 1) {
        if (p.gift) {
          forme(px, disque(cx, cy, r), C.vert, box);
          cadeau(px, cx, cy, r * 1.15, C.blanc);
        } else {
          forme(px, anneau(cx, cy, r - 0.75, 1.5), C.encre, box);
          cadeau(px, cx, cy, r * 1.15, C.encre);
        }
      } else if (i < p.progress || p.gift) {
        forme(px, disque(cx, cy, r), C.encre, box);
        coche(px, cx, cy, r);
      } else {
        forme(px, anneau(cx, cy, r - 0.75, 1.5), C.trait, box, { cx, cy, n: Math.max(8, Math.round(r * 0.9)) });
      }
    }
  }
  return png(px.w, px.h, px.data);
}

const cache = new Map<string, Buffer>();
/** Bandeau mis en cache (clé : tout ce qui se voit, et l'échelle). */
export function strip(p: StripInput, scale: number): Buffer {
  const k = JSON.stringify([p.title, p.subtitle, p.mode, p.threshold, p.gift ? 'g' : p.progress, scale]);
  let b = cache.get(k);
  if (!b) {
    b = renderStrip(p, scale);
    if (cache.size > 300) cache.clear();
    cache.set(k, b);
  }
  return b;
}
