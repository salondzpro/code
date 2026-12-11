/**
 * BANDEAU DE LA CARTE WALLET : les tampons (passages) ou la barre (points), dessinés comme
 * `LoyaltyCardView` (components/Loyalty.tsx) — ce que la cliente voit dans Salon DZ est ce qu'elle
 * retrouve dans Wallet : ronds pleins bleus pour les visites faites, ronds en pointillés pour les
 * suivantes, le dernier rond porte le cadeau et passe au vert quand il est gagné.
 *
 * Aucune bibliothèque d'image sur le serveur : chaque forme est une distance signée (disque, anneau,
 * trait, rectangle arrondi), lissée sur un pixel, puis encodée en PNG avec zlib. Mis en cache : il n'y
 * a que quelques centaines de bandeaux possibles.
 */
import zlib from 'node:zlib';
import { crc32 } from './pkpass';

/** Couleurs de la charte (tokens.css) : passages bleu, points orange, cadeau gagné vert. */
const C = {
  fond: [255, 255, 255],
  trait: [224, 224, 228], // --color-line-strong
  gris: [143, 141, 134], // --color-subtle
  bleu: [106, 155, 204], // --color-info
  orange: [255, 149, 0], // --color-fast
  orangePale: [246, 236, 220], // --color-pending-bg
  vert: [95, 138, 78], // --color-ok
  blanc: [255, 255, 255],
} as const;
type Rgb = readonly [number, number, number];

/** Taille du bandeau d'une carte de magasin : 375 × 123 points. */
export const STRIP_W = 375;
export const STRIP_H = 123;

type Shape = { d: (x: number, y: number) => number; color: Rgb; dash?: { cx: number; cy: number; n: number } };

const disque = (cx: number, cy: number, r: number) => (x: number, y: number) => Math.hypot(x - cx, y - cy) - r;
const anneau = (cx: number, cy: number, r: number, e: number) => (x: number, y: number) => Math.abs(Math.hypot(x - cx, y - cy) - r) - e / 2;
const trait = (ax: number, ay: number, bx: number, by: number, e: number) => (x: number, y: number) => {
  const px = x - ax;
  const py = y - ay;
  const vx = bx - ax;
  const vy = by - ay;
  const h = Math.max(0, Math.min(1, (px * vx + py * vy) / (vx * vx + vy * vy)));
  return Math.hypot(px - vx * h, py - vy * h) - e / 2;
};
const rect = (x0: number, y0: number, x1: number, y1: number, r: number) => (x: number, y: number) => {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const qx = Math.abs(x - cx) - (x1 - x0) / 2 + r;
  const qy = Math.abs(y - cy) - (y1 - y0) / 2 + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const contour = (f: (x: number, y: number) => number, e: number) => (x: number, y: number) => Math.abs(f(x, y)) - e / 2;

/** L'icône cadeau de lucide (24 × 24, trait 2), placée au centre (cx, cy) à la taille `s`. */
function cadeau(cx: number, cy: number, s: number, color: Rgb): Shape[] {
  const k = s / 24;
  const X = (v: number) => cx + (v - 12) * k;
  const Y = (v: number) => cy + (v - 12) * k;
  const e = 2 * k;
  return [
    { d: contour(rect(X(3), Y(8), X(21), Y(12), 1 * k), e), color },
    { d: contour(rect(X(5), Y(12), X(19), Y(21), 0.5 * k), e), color },
    { d: trait(X(12), Y(8), X(12), Y(21), e), color },
    // Les deux boucles du nœud : deux anneaux coupés à leur moitié basse (approximation fidèle à 15 px).
    { d: (x, y) => (y > Y(8) ? 1e9 : anneau(X(9.5), Y(5.5), 2.5 * k, e)(x, y)), color },
    { d: (x, y) => (y > Y(8) ? 1e9 : anneau(X(14.5), Y(5.5), 2.5 * k, e)(x, y)), color },
  ];
}

export interface StripInput {
  mode: 'visits' | 'points';
  threshold: number;
  progress: number;
  gift: boolean;
}

function shapes(p: StripInput): Shape[] {
  const out: Shape[] = [];
  const marge = 20;
  const largeur = STRIP_W - marge * 2;
  if (p.mode === 'points') {
    const r = 17;
    const gx = STRIP_W - marge - r;
    const cy = STRIP_H / 2;
    const x0 = marge;
    const x1 = gx - r - 14;
    const pct = p.gift ? 1 : Math.max(0, Math.min(1, p.progress / Math.max(1, p.threshold)));
    out.push({ d: rect(x0, cy - 6, x1, cy + 6, 6), color: C.orangePale });
    if (pct > 0) out.push({ d: rect(x0, cy - 6, x0 + Math.max(12, (x1 - x0) * pct), cy + 6, 6), color: C.orange });
    if (p.gift) {
      out.push({ d: disque(gx, cy, r), color: C.vert }, ...cadeau(gx, cy, 18, C.blanc));
    } else {
      out.push({ d: anneau(gx, cy, r - 1, 2), color: C.trait }, ...cadeau(gx, cy, 18, C.gris));
    }
    return out;
  }
  const n = p.threshold + 1; // le dernier rond porte le cadeau
  const rangs = n > 11 ? 2 : 1;
  const parRang = Math.ceil(n / rangs);
  const ecart = 10;
  const diam = Math.min(44, (largeur - (parRang - 1) * ecart) / parRang);
  const r = diam / 2;
  const hauteur = rangs * diam + (rangs - 1) * 12;
  const y0 = (STRIP_H - hauteur) / 2;
  for (let i = 0; i < n; i++) {
    const rang = Math.floor(i / parRang);
    const col = i % parRang;
    const dansRang = rang === rangs - 1 ? n - rang * parRang : parRang;
    const total = dansRang * diam + (dansRang - 1) * ecart;
    const cx = (STRIP_W - total) / 2 + r + col * (diam + ecart);
    const cy = y0 + r + rang * (diam + 12);
    const estCadeau = i === n - 1;
    if (estCadeau) {
      if (p.gift) out.push({ d: disque(cx, cy, r), color: C.vert }, ...cadeau(cx, cy, r * 0.95, C.blanc));
      else out.push({ d: anneau(cx, cy, r - 1, 2), color: C.trait }, ...cadeau(cx, cy, r * 0.95, C.gris));
    } else if (i < p.progress || p.gift) {
      out.push({ d: disque(cx, cy, r), color: C.bleu });
    } else {
      out.push({ d: anneau(cx, cy, r - 1, 2), color: C.trait, dash: { cx, cy, n: Math.max(10, Math.round(r * 0.9)) } });
    }
  }
  return out;
}

function png(w: number, h: number, rgb: Uint8Array): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  }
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
  ihdr[9] = 2; // couleurs RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** Le bandeau à l'échelle `scale` (1, 2 ou 3), en PNG. */
export function renderStrip(p: StripInput, scale: number): Buffer {
  const w = STRIP_W * scale;
  const h = STRIP_H * scale;
  const px = new Uint8Array(w * h * 3);
  for (let i = 0; i < w * h; i++) px.set(C.fond, i * 3);
  const list = shapes(p);
  for (const s of list) {
    for (let y = 0; y < h; y++) {
      const fy = (y + 0.5) / scale;
      for (let x = 0; x < w; x++) {
        const fx = (x + 0.5) / scale;
        let d = s.d(fx, fy);
        if (d > 1.5) continue;
        if (s.dash) {
          // Pointillés : un tiret sur deux le long du cercle.
          const a = (Math.atan2(fy - s.dash.cy, fx - s.dash.cx) + Math.PI) / (2 * Math.PI);
          if (Math.floor(a * s.dash.n * 2) % 2 === 1) continue;
        }
        d *= scale;
        const cov = Math.max(0, Math.min(1, 0.5 - d));
        if (cov <= 0) continue;
        const o = (y * w + x) * 3;
        for (let c = 0; c < 3; c++) px[o + c] = Math.round(px[o + c]! * (1 - cov) + s.color[c]! * cov);
      }
    }
  }
  return png(w, h, px);
}

const cache = new Map<string, Buffer>();
/** Bandeau mis en cache (clé : mode, seuil, progression, cadeau, échelle). */
export function strip(p: StripInput, scale: number): Buffer {
  const k = `${p.mode}:${p.threshold}:${p.gift ? 'g' : p.progress}:${scale}`;
  let b = cache.get(k);
  if (!b) {
    b = renderStrip(p, scale);
    if (cache.size > 400) cache.clear();
    cache.set(k, b);
  }
  return b;
}
