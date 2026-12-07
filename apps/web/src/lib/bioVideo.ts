/**
 * « MA PUB » — la vidéo qui fait réserver chez ce professionnel, à publier en story / Reel.
 *
 * REFONTE « MOTION » DU 7 DÉC. 2026 (demande du propriétaire : « au style » de la vidéo marketing
 * des pros — sans humain, rapide, typographie animée, composants de l'interface refaits en 3D) :
 * 19 s, 9:16, sept scènes qui alternent noir et crème, chacune remontant par-dessus la précédente
 * avec un trait de la couleur du salon :
 *   1. « Tu cherches » + les VRAIES prestations du salon qui tombent une à une, « à <ville> ? » ;
 *   2. la photo du salon qui se retourne comme une carte, son rond, son nom, sa note ;
 *   3. son PROFIL INSTAGRAM (le nom du compte = celui de son profil Salon DZ, sinon son lien), le
 *      lien de réservation dans la bio, touché du doigt ;
 *   4. ses prestations en cartes avec ses vrais prix ; 5. son jour et ses vraies heures libres, puis
 *      « Confirmer » qui devient « Rendez-vous confirmé » (ou « Demande envoyée ») en éclats ;
 *   6. « Sans appeler. 24h/24. » ; 7. la fin : nom, @compte, lien, « Lien dans ma bio », boutiques.
 * Tout vient du salon : rien d'inventé (ni chiffre, ni cliente). Couleur d'accent : rose pour un salon
 * de femmes, bleu doux pour un salon d'hommes. Plus de voix off (le texte animé parle) ; le son
 * (`bioVideoSound.ts`) suit les mêmes instants (`bioSoundCues`). Dessinée sur le téléphone du pro,
 * rien sur un serveur ; `DESIGN` refait les vidéos déjà préparées.
 */
import { formatDA, formatLocale } from '@salondz/constants';
import type { SalonOwnerView } from '@salondz/types';
import { proProfile, profileJob, profilePhotos } from './proProfile';
import { loadImage } from './storyImage';
import { formatDuration } from './format';
import { getLocale, t } from '@/i18n';
import type { VoiceLine } from './bioVideoSound';
import { dessinerNom } from './logo';

const W = 720;
const H = 1280;
export const BIO_VIDEO_SIZE = { width: W, height: H };
export const BIO_VIDEO_MS = 26000;
/** Change avec le dessin : les vidéos déjà préparées sont refaites. */
const DESIGN = 12;

/* Charte (styles/claude.css, tokens.css) + les noirs et couleurs d'état de la vidéo des pros. */
const CREAM = '#faf9f5';
const INK = '#2f2c28';
const MUTED = '#77726a';
const LINE = '#e8e6dc';
const FILL = '#f0eee6';
const GOLD = '#e3a233';
const DARK = '#111214';
const GREY = '#8e8e93';
const GREEN = '#34c759';
const ORANGE = '#ff9500';
const IG = ['#feda75', '#fa7e1e', '#d62976', '#962fbf', '#4f5bd5'];
const IG_MUTED = '#6e6e76';
const SANS = '"Poppins", "Cairo", system-ui, sans-serif';
const f = (weight: number, size: number) => `${weight} ${size}px ${SANS}`;

type Picture = HTMLImageElement | null;

export type BioVideoData = {
  salon: string;
  link: string;
  /** Le compte Instagram du profil Salon DZ (sans @), sinon le lien du salon sans tirets. */
  handle: string;
  job: string;
  city: string;
  address: string;
  rating: string;
  ratingValue: number;
  initials: string;
  /** Sans validation manuelle, le rendez-vous est pris tout de suite. */
  confirmed: boolean;
  /** Salon d'hommes : couleur d'accent bleue, sinon rose. */
  men: boolean;
  accent: string;
  services: { name: string; price: string; meta: string }[];
  picked: { name: string; price: string; meta: string };
  /** Le jour proposé puis les trois suivants (« Jeudi 26 novembre »…). */
  days: string[];
  dateLong: string;
  hours: string[];
  logo: Picture;
  cover: Picture;
  grid: Picture[];
};

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const pretty = (key: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(formatLocale(), { ...o, timeZone: 'UTC' }).format(new Date(`${key}T12:00:00Z`));
const plusJours = (key: string, n: number) => new Date(Date.parse(`${key}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Sans heure libre ce jour-là, la vidéo montre les heures d'ouverture du salon. */
function openingHours(salon: SalonOwnerView): string[] {
  const day = salon.openingHours.find((h) => !h.isClosed);
  const from = Number(day?.opensAt.slice(0, 2) ?? 9);
  const to = Number(day?.closesAt.slice(0, 2) ?? 18);
  return Array.from({ length: Math.max(1, to - from) }, (_, i) => `${String(from + i).padStart(2, '0')}:00`);
}

/** `date` et `hours` : le jour proposé et ses vraies heures libres. */
export async function loadBioVideo(salon: SalonOwnerView, link: string, date: string, hours: string[], instagram: string | null): Promise<BioVideoData> {
  const active = salon.services.filter((s) => s.isActive).sort((a, b) => a.sortOrder - b.sortOrder);
  const services = active.slice(0, 4).map((s) => ({ name: s.name, price: formatDA(s.priceDa), meta: formatDuration(s.durationMinutes) }));
  const photos = profilePhotos(salon);
  const [logo, cover, ...grid] = await Promise.all([salon.logoUrl ? loadImage(salon.logoUrl) : null, loadImage(photos[0]!), ...photos.slice(0, 3).map((p) => loadImage(p))]);
  const men = salon.genderTarget === 'men';
  const jour = (k: string) => capitalize(pretty(k, { weekday: 'long', day: 'numeric', month: 'long' }));
  return {
    salon: salon.name,
    // Le lien COURT (`useLabelUrl` : salondz.com/<lien du salon>), jamais l'ancien chemin en « /s/ ».
    link,
    handle: (instagram || salon.slug.replace(/-/g, '')).replace(/^@/, ''),
    job: profileJob(proProfile(salon)),
    city: salon.city,
    // Quartier et ville, sans doublon (« Hydra, Hydra » quand les deux portent le même nom).
    address: [...new Set([salon.zone, salon.city].filter(Boolean))].join(', ') || salon.city,
    rating: salon.ratingCount ? `${salon.ratingAvg.toFixed(1).replace('.', ',')} (${salon.ratingCount})` : '',
    ratingValue: salon.ratingCount ? salon.ratingAvg : 0,
    initials: salon.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase(),
    confirmed: salon.autoConfirm,
    men,
    // Rose de l'espace féminin (--color-women), bleu doux de la charte pour les salons d'hommes.
    accent: men ? '#6a9bcc' : '#f06a9b',
    services,
    picked: services[0] ?? { name: salon.name, price: '', meta: '' },
    days: [0, 1, 2, 3].map((n) => jour(plusJours(date, n))),
    dateLong: jour(date),
    hours: (hours.length ? hours : openingHours(salon)).slice(0, 6),
    logo,
    cover,
    grid: grid.filter((x): x is HTMLImageElement => !!x),
  };
}

/** Le lien, la photo, TOUTES les prestations actives, et le dessin : la vidéo est refaite si l'un change. */
export function bioVideoVersion(salon: SalonOwnerView, link: string, instagram: string | null = null): string {
  const services = salon.services
    .filter((s) => s.isActive)
    .map((s) => `${s.id}:${s.name}:${s.priceDa}`)
    .sort();
  // La langue aussi : les textes changent avec elle ; le compte Instagram aussi.
  return JSON.stringify([DESIGN, getLocale(), salon.genderTarget, link, instagram ?? '', salon.coverUrl, salon.logoUrl, salon.autoConfirm, salon.ratingCount, services]);
}

/**
 * Formats à essayer, du meilleur au dernier recours : Instagram et WhatsApp veulent du MP4. Pas de H.264
 * niveau 3.0 (`42E01E`) : il s'arrête à 720 × 576, et l'enregistrement sortait vide à 720 × 1280.
 */
export function bioVideoTypes(): string[] {
  if (typeof MediaRecorder === 'undefined') return [];
  return ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].filter((x) =>
    MediaRecorder.isTypeSupported(x),
  );
}
/* ------------------------------ Courbes d'animation ------------------------------ */

const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** Décélération (ce qui arrive). */
const out = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
/** Arrivée avec un léger dépassement : l'élément « se pose ». */
const back = (x: number) => {
  const k = clamp(x);
  const c = 1.70158;
  return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Hasard reproductible : la même vidéo est dessinée pareil à chaque fabrication. */
const rand = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/* ------------------------------ Outils de dessin ------------------------------ */

function box(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string | null, stroke?: string, lw = 1) {
  g.beginPath();
  g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = lw;
    g.stroke();
  }
}

/** Une ligne de texte, coupée par « … » si elle dépasse. Rend la largeur dessinée. */
function line(g: CanvasRenderingContext2D, text: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left', max = 0): number {
  g.font = font;
  g.fillStyle = color;
  g.textAlign = align;
  let s = text;
  if (max && g.measureText(s).width > max) {
    while (s.length > 1 && g.measureText(`${s}…`).width > max) s = s.slice(0, -1);
    s += '…';
  }
  g.fillText(s, x, y);
  return g.measureText(s).width;
}

/** La plus grande taille qui tient : un long nom de salon reste entier. */
function fit(g: CanvasRenderingContext2D, text: string, weight: number, size: number, max: number): string {
  let px = size;
  g.font = f(weight, px);
  while (px > 20 && g.measureText(text).width > max) {
    px -= 2;
    g.font = f(weight, px);
  }
  return f(weight, px);
}
const sizeOf = (font: string) => Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 40);

/** Image recadrée (« cover »), avec un zoom facultatif. */
function picture(g: CanvasRenderingContext2D, img: Picture, x: number, y: number, w: number, h: number, r = 0, zoom = 1) {
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.clip();
  if (img) {
    const k = Math.max(w / img.width, h / img.height) * zoom;
    g.drawImage(img, x + (w - img.width * k) / 2, y + (h - img.height * k) / 2, img.width * k, img.height * k);
  } else {
    g.fillStyle = FILL;
    g.fillRect(x, y, w, h);
  }
  g.restore();
}

/** Le rond du salon : son logo, sinon sa photo, sinon ses initiales. */
function avatar(g: CanvasRenderingContext2D, d: BioVideoData, x: number, y: number, r: number) {
  const img = d.logo ?? d.cover;
  if (img) {
    picture(g, img, x - r, y - r, r * 2, r * 2, r);
    return;
  }
  g.fillStyle = INK;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  line(g, d.initials, x, y + r * 0.34, f(600, Math.round(r * 0.9)), '#ffffff', 'center');
}

/** Étoile à cinq branches. */
function star(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  g.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.45;
    g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

/** Coche dessinée progressivement (`k` de 0 à 1). */
function check(g: CanvasRenderingContext2D, cx: number, cy: number, s: number, k: number, color: string, lw: number) {
  if (k <= 0) return;
  const pts: [number, number][] = [
    [cx - s * 0.5, cy],
    [cx - s * 0.12, cy + s * 0.38],
    [cx + s * 0.55, cy - s * 0.4],
  ];
  const l1 = Math.hypot(pts[1]![0] - pts[0]![0], pts[1]![1] - pts[0]![1]);
  const l2 = Math.hypot(pts[2]![0] - pts[1]![0], pts[2]![1] - pts[1]![1]);
  const dist = (l1 + l2) * clamp(k);
  g.save();
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(pts[0]![0], pts[0]![1]);
  if (dist <= l1) g.lineTo(mix(pts[0]![0], pts[1]![0], dist / l1), mix(pts[0]![1], pts[1]![1], dist / l1));
  else {
    g.lineTo(pts[1]![0], pts[1]![1]);
    const k2 = (dist - l1) / l2;
    g.lineTo(mix(pts[1]![0], pts[2]![0], k2), mix(pts[1]![1], pts[2]![1], k2));
  }
  g.stroke();
  g.restore();
}

/**
 * Carte « en 3D » : rotation autour de l'axe vertical (`ry`) et horizontal (`rx`) simulée par un
 * écrasement et un cisaillement — le canvas 2D n'a pas de perspective, l'œil n'y voit que du feu.
 */
function tilt(g: CanvasRenderingContext2D, cx: number, cy: number, ry: number, rx: number, s: number, draw: () => void) {
  g.save();
  g.translate(cx, cy);
  g.transform(Math.cos(ry) * s, Math.sin(ry) * 0.2 * s, -Math.sin(rx) * 0.2 * s, Math.cos(rx) * s, 0, 0);
  draw();
  g.restore();
}

/** Ombre portée douce sous une carte (aplat, jamais de halo coloré). */
function shadowed(g: CanvasRenderingContext2D, blur: number, dy: number, alpha: number, draw: () => void) {
  g.save();
  g.shadowColor = `rgba(0,0,0,${alpha})`;
  g.shadowBlur = blur;
  g.shadowOffsetY = dy;
  draw();
  g.restore();
}

const ARABE = /[؀-ۿ]/;

/** Typographie cinétique : chaque mot monte de derrière un cache, l'un après l'autre (centré). */
function words(g: CanvasRenderingContext2D, text: string, cx: number, y: number, font: string, color: string, l: number, stagger = 95, dur = 620) {
  if (l <= 0) return;
  const size = sizeOf(font);
  g.font = font;
  // En arabe, la phrase monte d'un bloc : couper les mots casserait les liaisons.
  if (ARABE.test(text)) {
    const k = out(l / dur);
    g.save();
    g.globalAlpha = k;
    line(g, text, cx, y + (1 - k) * size * 0.6, font, color, 'center', W - 60);
    g.restore();
    return;
  }
  const ws = text.split(' ');
  const space = g.measureText(' ').width;
  const widths = ws.map((w) => g.measureText(w).width);
  const total = widths.reduce((a, b) => a + b, 0) + space * (ws.length - 1);
  let x = cx - total / 2;
  ws.forEach((w, i) => {
    const k = out((l - i * stagger) / dur);
    if (k > 0) {
      g.save();
      g.beginPath();
      g.rect(x - 6, y - size * 1.1, widths[i]! + 12, size * 1.45);
      g.clip();
      line(g, w, x, y + (1 - k) * size * 1.2, font, color);
      g.restore();
    }
    x += widths[i]! + space;
  });
}

/** Un mot qui « tombe » sur l'écran : arrive en grand et se pose. */
function slam(g: CanvasRenderingContext2D, text: string, cx: number, y: number, font: string, color: string, l: number, dur = 420) {
  if (l <= 0) return;
  const s = mix(1.5, 1, out(l / dur));
  g.save();
  g.globalAlpha = clamp(l / 90);
  g.translate(cx, y);
  g.scale(s, s);
  line(g, text, 0, 0, font, color, 'center', W - 60);
  g.restore();
}

/**
 * La MAIN qui clique (7 déc. 2026, demande du propriétaire : jamais de rond pour un clic, une vraie
 * icône de clic façon 👆, dessinée — jamais l'emoji). Index tendu, blanche à contour encre ; elle
 * arrive en glissant, s'enfonce au clic, trois petits traits de clic jaillissent du bout du doigt.
 */
const HAND = new Path2D(
  'M8 1.2c1.2 0 2.1.9 2.1 2.1v6.2c.4-.6 1-.9 1.8-.9 1.1 0 2 .8 2.1 1.9.4-.5 1-.8 1.7-.8 1.1 0 2 .8 2.1 1.9.4-.4.9-.6 1.5-.6 1.2 0 2.1.9 2.1 2.1v3.6c0 3.9-2.9 6.9-6.8 6.9h-2.3c-2.2 0-3.6-.7-5-2.2l-4-4.3c-.8-.9-.8-2.2.1-3 .9-.8 2.2-.7 3 .1l1.5 1.6V3.3c0-1.2.9-2.1 2.1-2.1z',
);
const FINGERS = new Path2D('M10.1 9.5v3.4M14 10.4v2.7M17.8 11.5v2');

/** Dessine la main, le bout de l'index en (`x`, `y`). */
function pointerHand(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
  g.save();
  g.translate(x, y);
  g.rotate(-0.18);
  g.scale(s, s);
  g.translate(-8, -1.2);
  g.save();
  g.translate(1.4, 1.8);
  g.fillStyle = 'rgba(0,0,0,.28)';
  g.fill(HAND);
  g.restore();
  g.fillStyle = '#ffffff';
  g.fill(HAND);
  g.strokeStyle = '#111214';
  g.lineWidth = 1.3;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke(HAND);
  g.lineWidth = 1.05;
  g.stroke(FINGERS);
  g.restore();
}

function finger(g: CanvasRenderingContext2D, x: number, y: number, l: number, tap: number) {
  const arrive = out((l - (tap - 500)) / 450);
  if (arrive <= 0) return;
  const leave = clamp((l - tap - 320) / 240);
  if (leave >= 1) return;
  const down = Math.abs(l - tap) < 150;
  // Traits de clic autour du bout du doigt, juste au moment du toucher.
  const c = (l - tap) / 360;
  if (c > 0 && c < 1) {
    g.save();
    g.globalAlpha = 1 - c;
    g.strokeStyle = '#111214';
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (const a of [-2.4, -1.57, -0.75]) {
      const r0 = 18 + c * 10;
      const r1 = r0 + 14;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
      g.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
      g.stroke();
    }
    g.restore();
  }
  g.save();
  g.globalAlpha = arrive * (1 - leave);
  pointerHand(g, x + (1 - arrive) * 110, y + (1 - arrive) * 150 + (down ? 4 : 0), 3.4 * (down ? 0.9 : 1));
  g.restore();
}

/** Éclats d'aplats qui jaillissent d'un point (la réservation est faite). */
function burst(g: CanvasRenderingContext2D, cx: number, cy: number, l: number, colors: string[]) {
  if (l <= 0 || l > 1400) return;
  const tb = l / 1000;
  for (let i = 0; i < 44; i += 1) {
    const a = rand(i) * Math.PI * 2;
    const v = 700 + rand(i + 50) * 1100;
    const w = 10 + rand(i + 9) * 16;
    const x = cx + Math.cos(a) * v * tb;
    const y = cy + Math.sin(a) * v * tb * 0.8 + 1500 * tb * tb;
    g.save();
    g.globalAlpha = clamp(1.4 - tb * 1.1);
    g.translate(x, y);
    g.rotate((rand(i + 3) - 0.5) * 18 * tb);
    g.fillStyle = colors[i % colors.length]!;
    g.fillRect(-w / 2, -w / 4, w, w / 2);
    g.restore();
  }
}

const bg = (g: CanvasRenderingContext2D, color: string) => {
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
};
const shortLink = (link: string) => link.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');

/* ------------------------------ Les scènes ------------------------------ */

/** Début de chaque scène (ms). Une scène nouvelle remonte par-dessus la précédente. */
const S = { hook: 0, salon: 3200, insta: 6000, services: 10000, heure: 14400, promesse: 19800, fin: 21800 };
const TAP = { lien: 1900, prestation: 3000, heure: 2500, confirmer: 3900 };

/** 1 · Accroche : « Tu cherches » + les vraies prestations du salon qui tombent une à une. */
function sceneHook(g: CanvasRenderingContext2D, l: number, d: BioVideoData) {
  bg(g, DARK);
  words(g, t('Tu cherches'), W / 2, 470, f(500, 46), GREY, l - 80);
  const names = d.services.length ? d.services.map((s) => s.name) : [d.job || d.salon];
  const per = names.length > 1 ? Math.max(520, 2200 / names.length) : 2200;
  const t0 = l - 450;
  if (t0 >= 0) {
    const idx = Math.min(names.length - 1, Math.floor(t0 / per));
    const li = t0 - idx * per;
    const name = names[idx]!;
    const font = fit(g, name, 600, 92, W - 90);
    slam(g, name, W / 2, 650, font, '#ffffff', li, 380);
    g.font = font;
    const w = Math.min(W - 90, g.measureText(name).width) * out(li / 320);
    box(g, W / 2 - w / 2, 690, w, 10, 5, d.accent);
  }
  if (d.city) words(g, t('à {ville} ?', { ville: d.city }), W / 2, 810, f(500, 46), GREY, l - 2300);
}

/** 2 · Le salon : sa photo se retourne comme une carte, son rond, son nom, sa note. */
function sceneSalon(g: CanvasRenderingContext2D, l: number, d: BioVideoData) {
  bg(g, CREAM);
  const cw = 480;
  const ch = 500;
  const cy = 500;
  const k = out(l / 700);
  tilt(g, W / 2, cy + (1 - k) * 120, (1 - k) * -1.35 + Math.sin(l / 700) * 0.03, 0, mix(0.82, 1, back(l / 700)), () => {
    shadowed(g, 50, 26, 0.22, () => box(g, -cw / 2, -ch / 2, cw, ch, 34, '#ffffff'));
    picture(g, d.cover, -cw / 2, -ch / 2, cw, ch, 34, 1.14 - l * 0.00005);
  });
  const ka = back((l - 450) / 450);
  if (ka > 0) {
    g.save();
    g.translate(W / 2, cy + ch / 2);
    g.scale(ka, ka);
    shadowed(g, 24, 8, 0.2, () => {
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(0, 0, 76, 0, Math.PI * 2);
      g.fill();
    });
    // Le logo s'il existe ; sinon les initiales (la photo est déjà juste au-dessus).
    if (d.logo) avatar(g, d, 0, 0, 68);
    else avatar(g, { ...d, cover: null }, 0, 0, 68);
    g.restore();
  }
  words(g, d.salon, W / 2, 900, fit(g, d.salon, 600, 64, W - 80), INK, l - 650, 70);
  const sub = [d.job, d.city].filter(Boolean).join(' · ');
  words(g, sub, W / 2, 955, f(400, 28), MUTED, l - 850, 50);
  if (d.ratingValue > 0) {
    g.font = f(600, 28);
    const sx = W / 2 - (5 * 44 + 4 + g.measureText(d.rating).width) / 2 + 17;
    for (let i = 0; i < 5; i += 1) {
      const ks = back((l - 1100 - i * 80) / 300);
      if (ks <= 0) continue;
      g.save();
      g.translate(sx + i * 44, 1012);
      g.scale(ks, ks);
      star(g, 0, 0, 17, i < Math.round(d.ratingValue) ? GOLD : LINE);
      g.restore();
    }
    g.globalAlpha = out((l - 1500) / 300);
    line(g, d.rating, sx + 5 * 44 - 13, 1023, f(600, 28), INK, 'left');
    g.globalAlpha = 1;
  }
}

/** Courbe d'une bosse : 0 → 1 → 0 sur `x` de 0 à 1 (rebond du lien de fin). */
const bump = (x: number) => Math.sin(Math.PI * clamp(x));

/**
 * Lévitation d'un composant : une rotation 3D lente et douce, propre à chaque élément (`phase`),
 * pour que l'interface « flotte » sans jamais s'agiter.
 */
const floatRy = (l: number, phase = 0) => Math.sin(l / 1300 + phase) * 0.09;
const floatRx = (l: number, phase = 0) => Math.sin(l / 1700 + phase * 1.7) * 0.06;
const floatY = (l: number, phase = 0) => Math.sin(l / 1500 + phase) * 6;

/**
 * 3 · Le HAUT de son profil Instagram, et rien d'autre : rond, compte, nom, bio, lien. Le lien est
 * touché, puis il SORT de la carte comme un composant à part et vient se poser devant (aucun zoom).
 */
function sceneInsta(g: CanvasRenderingContext2D, l: number, d: BioVideoData) {
  bg(g, DARK);
  words(g, t('Mon lien de réservation'), W / 2, 240, f(600, 52), '#ffffff', l - 80);
  words(g, t('est dans ma bio'), W / 2, 306, f(600, 52), d.accent, l - 380);
  const cw = 600;
  const ch = 300;
  const x0 = -cw / 2;
  const y0 = -ch / 2;
  const cy = 620;
  const ly = y0 + 258;
  const link = shortLink(d.link);
  g.font = f(600, 24);
  const lw = Math.min(cw - 120, g.measureText(link).width);
  const k = out(l / 900);
  // Après le toucher, la carte recule doucement et le lien s'en détache.
  const lift = out((l - (TAP.lien + 350)) / 900);
  tilt(g, W / 2, cy + (1 - k) * 260 + floatY(l) - lift * 30, (1 - k) * 0.8 + floatRy(l), (1 - k) * 0.3 + floatRx(l), mix(0.9, 1, k) * (1 - lift * 0.06), () => {
    g.globalAlpha = 1 - lift * 0.45;
    shadowed(g, 60, 30, 0.45, () => box(g, x0, y0, cw, ch, 32, '#ffffff'));
    const ax = x0 + 92;
    const ay = y0 + 96;
    const ring = g.createLinearGradient(ax - 58, ay + 58, ax + 58, ay - 58);
    IG.forEach((c, i) => ring.addColorStop(i / (IG.length - 1), c));
    g.fillStyle = ring;
    g.beginPath();
    g.arc(ax, ay, 58, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(ax, ay, 53, 0, Math.PI * 2);
    g.fill();
    avatar(g, { ...d, cover: null }, ax, ay, 48);
    line(g, d.handle, x0 + 172, y0 + 88, f(600, 30), '#111214', 'left', cw - 200);
    line(g, d.salon, x0 + 172, y0 + 126, f(400, 22), IG_MUTED, 'left', cw - 200);
    line(g, [d.job, d.city].filter(Boolean).join(' · '), x0 + 40, y0 + 205, f(400, 23), '#111214', 'left', cw - 80);
    // Le lien reste dessiné dans la carte tant qu'il n'en est pas sorti.
    if (lift <= 0) {
      const lk = out((l - TAP.lien) / 260);
      if (lk > 0) box(g, x0 + 32, ly - 32, (lw + 70) * lk, 46, 23, d.accent);
      const on = l >= TAP.lien;
      chain(g, x0 + 54, ly - 8, on ? '#ffffff' : '#00376b');
      line(g, link, x0 + 80, ly, f(600, 24), on ? '#ffffff' : '#00376b', 'left', cw - 120);
      finger(g, x0 + 80 + lw * 0.82, ly + 12, l, TAP.lien);
    } else {
      // Sa place vide dans la carte, à peine marquée.
      box(g, x0 + 32, ly - 32, lw + 70, 46, 23, 'rgba(17,18,20,.06)');
    }
    g.globalAlpha = 1;
  });
  // Le lien, devenu composant : il glisse devant la carte, grandit et flotte.
  if (lift > 0) {
    const sx = W / 2 + x0 + 32 + (lw + 70) / 2;
    const sy = cy + ly - 9;
    const px = mix(sx, W / 2, lift);
    const py = mix(sy, cy + 260, lift);
    const s = mix(1, 1.45, back((l - (TAP.lien + 350)) / 900));
    tilt(g, px, py + floatY(l, 2), floatRy(l, 2) * 1.4, floatRx(l, 2), s, () => {
      shadowed(g, 40, 18 * lift, 0.5 * lift, () => box(g, -(lw + 70) / 2, -23, lw + 70, 46, 23, d.accent));
      chain(g, -(lw + 70) / 2 + 22, 1, '#ffffff');
      line(g, link, -(lw + 70) / 2 + 48, 9, f(600, 24), '#ffffff', 'left', lw + 10);
    });
  }
}

/** Petit maillon de chaîne (icône du lien Instagram). */
function chain(g: CanvasRenderingContext2D, x: number, y: number, color: string) {
  g.save();
  g.translate(x, y);
  g.rotate(-Math.PI / 4);
  g.strokeStyle = color;
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(-13, -5, 15, 10, 5);
  g.roundRect(-2, -5, 15, 10, 5);
  g.stroke();
  g.restore();
}

/**
 * 4 · Le menu de ses prestations, comme dans l'application : un panneau qui flotte, et les lignes
 * qui s'y AJOUTENT une à une — le nom seulement. La première est choisie.
 */
function sceneServices(g: CanvasRenderingContext2D, l: number, d: BioVideoData) {
  bg(g, CREAM);
  words(g, t('Choisis ta prestation'), W / 2, 230, fit(g, t('Choisis ta prestation'), 600, 54, W - 80), INK, l - 80);
  const names = (d.services.length ? d.services : [d.picked]).map((s) => s.name);
  const rowH = 96;
  const head = 96;
  const pw = 560;
  const added = (i: number) => out((l - 600 - i * 420) / 520);
  const rows = names.reduce((a, _, i) => a + added(i), 0);
  const ph = head + rows * rowH + 18;
  const k = out(l / 800);
  const sel = l >= TAP.prestation;
  tilt(g, W / 2, 300 + ph / 2 + (1 - k) * 200 + floatY(l, 1), (1 - k) * -0.7 + floatRy(l, 1), floatRx(l, 1), mix(0.92, 1, k), () => {
    const x0 = -pw / 2;
    const y0 = -ph / 2;
    g.globalAlpha = clamp(l / 300);
    shadowed(g, 50, 24, 0.12, () => box(g, x0, y0, pw, ph, 28, '#ffffff'));
    line(g, d.salon, x0 + 32, y0 + 60, fit(g, d.salon, 600, 30, pw - 64), INK, 'left');
    g.save();
    g.beginPath();
    g.roundRect(x0, y0, pw, ph, 28);
    g.clip();
    let y = y0 + head;
    names.forEach((name, i) => {
      const a = added(i);
      if (a <= 0) return;
      const h = rowH * a;
      const on = i === 0 && sel;
      g.save();
      g.globalAlpha = a;
      if (on) {
        g.globalAlpha = a * out((l - TAP.prestation) / 260);
        box(g, x0 + 12, y + 6, pw - 24, rowH - 12, 18, `${d.accent}22`);
        g.globalAlpha = a;
      }
      box(g, x0 + 32, y, pw - 64, 1.5, 0, LINE);
      const tx = x0 + 32 + (1 - a) * 80;
      line(g, name, tx, y + h / 2 + 11, f(500, 30), INK, 'left', pw - 160);
      // Le rond « + » du menu, qui devient une coche à la couleur du salon.
      const cx = x0 + pw - 60;
      const cyy = y + h / 2;
      g.fillStyle = on ? d.accent : FILL;
      g.beginPath();
      g.arc(cx, cyy, 22, 0, Math.PI * 2);
      g.fill();
      if (on) check(g, cx, cyy, 22, out((l - TAP.prestation - 80) / 300), '#ffffff', 4);
      else {
        g.strokeStyle = INK;
        g.lineWidth = 3;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(cx - 9, cyy);
        g.lineTo(cx + 9, cyy);
        g.moveTo(cx, cyy - 9);
        g.lineTo(cx, cyy + 9);
        g.stroke();
      }
      g.restore();
      if (i === 0) finger(g, cx, cyy, l, TAP.prestation);
      y += h;
    });
    g.restore();
    g.globalAlpha = 1;
  });
}

/**
 * 5 · Le parcours de réservation en trois composants qui flottent, l'un après l'autre : la
 * prestation choisie, le jour et ses heures libres, puis « Confirmer » qui devient la réservation.
 */
function sceneHeure(g: CanvasRenderingContext2D, l: number, d: BioVideoData) {
  bg(g, DARK);
  words(g, t('Réserve en 3 étapes'), W / 2, 220, f(600, 54), '#ffffff', l - 80);
  const step = (n: number, x: number, y: number, a: number) => {
    g.save();
    g.globalAlpha = a;
    g.fillStyle = d.accent;
    g.beginPath();
    g.arc(x, y, 20, 0, Math.PI * 2);
    g.fill();
    line(g, String(n), x, y + 8, f(600, 22), '#ffffff', 'center');
    g.restore();
  };
  // 1 · La prestation choisie, en pastille.
  const k1 = back((l - 300) / 700);
  if (k1 > 0) {
    tilt(g, W / 2, 330 + floatY(l, 0.5), floatRy(l, 0.5), floatRx(l, 0.5), k1, () => {
      g.font = f(600, 28);
      const w = Math.min(520, g.measureText(d.picked.name).width) + 124;
      shadowed(g, 30, 14, 0.4, () => box(g, -w / 2, -40, w, 80, 40, '#ffffff'));
      step(1, -w / 2 + 44, 0, 1);
      line(g, d.picked.name, -w / 2 + 80, 10, f(600, 28), '#111214', 'left', 520);
    });
  }
  // 2 · Le jour et ses vraies heures libres.
  const hours = (d.hours.length ? d.hours : ['10:00']).slice(0, 3);
  const pick = Math.min(1, hours.length - 1);
  const k2 = back((l - 1000) / 800);
  if (k2 > 0) {
    tilt(g, W / 2, 560 + floatY(l, 1.4), floatRy(l, 1.4), floatRx(l, 1.4), mix(0.85, 1, k2), () => {
      g.globalAlpha = clamp((l - 1000) / 250);
      shadowed(g, 40, 18, 0.4, () => box(g, -290, -120, 580, 240, 30, '#ffffff'));
      step(2, -246, -66, 1);
      line(g, d.dateLong, -210, -57, f(600, 28), '#111214', 'left', 470);
      const cw = 160;
      const gx = -(hours.length * cw + (hours.length - 1) * 20) / 2;
      hours.forEach((h, i) => {
        const p = back((l - 1450 - i * 140) / 500);
        if (p <= 0) return;
        const on = i === pick && l >= TAP.heure;
        const x = gx + i * (cw + 20) + cw / 2;
        const s = p * (on ? 1 + bump((l - TAP.heure) / 300) * 0.08 : 1);
        g.save();
        g.translate(x, 40);
        g.scale(s, s);
        box(g, -cw / 2, -42, cw, 84, 20, on ? '#111214' : FILL);
        line(g, h, 0, 12, f(600, 32), on ? '#ffffff' : '#111214', 'center');
        g.restore();
        if (i === pick) finger(g, x, 40, l, TAP.heure);
      });
      g.globalAlpha = 1;
    });
  }
  // 3 · Confirmer, qui devient la réservation.
  const k3 = back((l - (TAP.heure + 500)) / 700);
  if (k3 <= 0) return;
  const done = l >= TAP.confirmer + 140;
  const color = d.confirmed ? GREEN : ORANGE;
  const press = Math.abs(l - TAP.confirmer) < 150 ? 0.95 : 1;
  const by = 800;
  tilt(g, W / 2, by + floatY(l, 2.6), floatRy(l, 2.6), floatRx(l, 2.6), k3 * press, () => {
    shadowed(g, 40, 18, 0.45, () => box(g, -290, -52, 580, 104, 52, done ? color : '#ffffff'));
    if (!done) {
      step(3, -246, 0, 1);
      line(g, t('Confirmer · {heure}', { heure: hours[pick]! }), 20, 12, f(600, 32), '#111214', 'center', 440);
    } else {
      const label = d.confirmed ? t('Rendez-vous confirmé') : t('Demande envoyée');
      g.globalAlpha = out((l - TAP.confirmer - 140) / 300);
      g.font = f(600, 32);
      const lw = Math.min(440, g.measureText(label).width);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(-lw / 2 - 12, 0, 24, 0, Math.PI * 2);
      g.fill();
      check(g, -lw / 2 - 12, 0, 26, out((l - TAP.confirmer - 220) / 360), color, 5);
      line(g, label, 26, 12, f(600, 32), '#ffffff', 'center', 440);
      g.globalAlpha = 1;
    }
    if (!done) finger(g, 150, 0, l, TAP.confirmer);
  });
  burst(g, W / 2, by, l - TAP.confirmer - 140, [color, '#ffffff', d.accent, GOLD]);
}

/** 6 · La promesse, en deux mots qui tombent. */
function scenePromesse(g: CanvasRenderingContext2D, l: number, d: BioVideoData) {
  bg(g, DARK);
  const shake = l > 380 && l < 560 ? Math.sin(l * 0.9) * 8 * (1 - (l - 380) / 180) : 0;
  g.save();
  g.translate(shake, 0);
  slam(g, t('Sans appeler.'), W / 2, 560, fit(g, t('Sans appeler.'), 600, 96, W - 80), '#ffffff', l - 40);
  slam(g, t('24h/24.'), W / 2, 718, fit(g, t('24h/24.'), 600, 130, W - 80), d.accent, l - 380);
  g.restore();
  words(g, t('Réservation en ligne'), W / 2, 800, f(500, 34), GREY, l - 700);
}

/** 7 · La fin : le salon, son lien, sa bio, l'application. */
function sceneFin(g: CanvasRenderingContext2D, l: number, d: BioVideoData) {
  bg(g, CREAM);
  const ka = back(l / 500);
  if (ka > 0) {
    g.save();
    g.translate(W / 2, 330);
    g.scale(ka, ka);
    avatar(g, d, 0, 0, 84);
    g.restore();
    g.strokeStyle = d.accent;
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(W / 2, 330, 98, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * out((l - 200) / 700));
    g.stroke();
  }
  words(g, d.salon, W / 2, 495, fit(g, d.salon, 600, 58, W - 80), INK, l - 300, 70);
  words(g, `@${d.handle}`, W / 2, 545, f(400, 28), MUTED, l - 480);
  // Le lien : il TOMBE de très haut (boom), rebondit en boomerang, puis respire.
  if (l >= 650) {
    const slamK = out((l - 650) / 360);
    const rebond = 0.14 * bump((l - 1010) / 260) + 0.06 * bump((l - 1270) / 220);
    const pulse = l > 1500 ? 1 + Math.sin((l - 1500) / 260) * 0.015 : 1;
    const s = (mix(3.2, 1, slamK) + rebond) * pulse;
    g.save();
    g.globalAlpha = clamp((l - 650) / 120);
    g.translate(W / 2, 652);
    g.rotate((1 - slamK) * -0.08);
    g.scale(s, s);
    shadowed(g, 24, 10, 0.25, () => box(g, -290, -52, 580, 104, 52, '#1b1b1e'));
    const lf = fit(g, shortLink(d.link), 600, 30, 470);
    line(g, shortLink(d.link), 0, 11, lf, '#ffffff', 'center');
    g.restore();
    // Onde d'impact et éclair à l'instant où il touche.
    const e = (l - 1010) / 420;
    if (e > 0 && e < 1) {
      g.save();
      g.globalAlpha = (1 - e) * 0.6;
      g.strokeStyle = d.accent;
      g.lineWidth = 6;
      box(g, W / 2 - 290 - e * 70, 600 - e * 40, 580 + e * 140, 104 + e * 80, 52 + e * 40, null, d.accent, 6 * (1 - e) + 1);
      g.restore();
    }
  }
  // « Lien dans ma bio » avec la flèche qui monte vers le haut de la story.
  const ku = out((l - 1050) / 400);
  if (ku > 0) {
    g.save();
    g.globalAlpha = ku;
    const label = t('Lien dans ma bio');
    g.font = f(600, 30);
    const lw = g.measureText(label).width;
    const ax = W / 2 - lw / 2 - 26;
    const bob = Math.sin(l / 220) * 5;
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(ax, 790 + bob);
    g.lineTo(ax, 762 + bob);
    g.moveTo(ax - 11, 773 + bob);
    g.lineTo(ax, 762 + bob);
    g.lineTo(ax + 11, 773 + bob);
    g.stroke();
    line(g, label, ax + 26, 788, f(600, 30), INK, 'left');
    g.restore();
  }
  words(g, t('Réserve aussi sur l’application Salon DZ'), W / 2, 880, f(400, 24), MUTED, l - 1250, 40);
  const bw = 290;
  const bx = (W - 2 * bw - 24) / 2;
  (['apple', 'google'] as const).forEach((kind, i) => {
    const kb = back((l - 1450 - i * 130) / 420);
    if (kb <= 0) return;
    g.save();
    g.translate(bx + i * (bw + 24) + bw / 2, 950);
    g.scale(kb, kb);
    storeBadge(g, -bw / 2, -42, bw, 84, kind);
    g.restore();
  });
  const kl = out((l - 1900) / 500);
  if (kl > 0) {
    g.globalAlpha = kl;
    dessinerNom(g, 16, W / 2, 1050, INK);
    g.globalAlpha = 1;
  }
}

/* ------------------------------ Les boutiques ------------------------------ */

/** Logos officiels des boutiques (tracés 24 × 24, Simple Icons, CC0). */
const APPLE = new Path2D(
  'M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701',
);
const PLAY: [string, Path2D][] = [
  ['#00a0ff', new Path2D('M1.337.924a1.486 1.486 0 0 0-.112.568v21.017c0 .217.045.419.124.6l11.155-11.087L1.337.924z')],
  ['#00f076', new Path2D('M13.544 10.989l3.258-3.238L3.45.195a1.466 1.466 0 0 0-.946-.179l11.04 10.973z')],
  ['#ffd500', new Path2D('M22.018 13.298l-3.919 2.218-3.515-3.493 3.543-3.521 3.891 2.202a1.49 1.49 0 0 1 0 2.594z')],
  ['#ff3a44', new Path2D('M13.544 13.056l-11 10.933c.298.036.612-.016.906-.183l13.324-7.54-3.23-3.21z')],
];

/** Badge de boutique, noir comme les badges officiels : logo, petite ligne, nom de la boutique. */
function storeBadge(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, kind: 'apple' | 'google') {
  box(g, x, y, w, h, 16, '#000000');
  box(g, x + 1, y + 1, w - 2, h - 2, 15, null, '#a6a6a6', 1.5);
  const s = 1.85;
  g.save();
  g.translate(x + 22, y + (h - 24 * s) / 2);
  g.scale(s, s);
  if (kind === 'apple') {
    g.fillStyle = '#ffffff';
    g.fill(APPLE);
  } else {
    PLAY.forEach(([c, p]) => {
      g.fillStyle = c;
      g.fill(p);
    });
  }
  g.restore();
  const tx = x + 22 + 24 * s + 14;
  const max = w - (tx - x) - 12;
  const store = kind === 'apple' ? t('l’App Store') : 'Google Play';
  line(g, kind === 'apple' ? t('Télécharger dans') : t('DISPONIBLE SUR'), tx, y + 31, `500 15px system-ui, sans-serif`, '#ffffff', 'left', max);
  g.font = '700 28px system-ui, sans-serif';
  let px = 28;
  while (px > 16 && g.measureText('Google Play').width > max) {
    px -= 1;
    g.font = `700 ${px}px system-ui, sans-serif`;
  }
  line(g, store, tx, y + 60, `700 ${px}px system-ui, sans-serif`, '#ffffff', 'left', max);
}

/* ------------------------------ Le son ------------------------------ */

/** Les instants du son, tirés du minutage de l'image : un clic tombe pile sur son toucher. */
export type BioSoundCues = {
  pop: number;
  taps: number[];
  whooshes: number[];
  /** [début, fin, nombre de lettres] de chaque saisie. */
  typing: [number, number, number][];
  success: number;
  stores: number;
  impact?: number;
  riser?: number;
  zooms?: number[];
};

export function bioSoundCues(_d: BioVideoData): BioSoundCues {
  return {
    pop: 460,
    taps: [S.insta + TAP.lien, S.services + TAP.prestation, S.heure + TAP.heure, S.heure + TAP.confirmer],
    whooshes: [S.salon, S.insta, S.services, S.heure, S.promesse, S.fin],
    typing: [],
    success: S.heure + TAP.confirmer + 140,
    stores: S.fin + 1500,
    impact: S.promesse + 400,
    riser: S.heure + TAP.confirmer - 700,
    zooms: [S.insta + TAP.lien + 350],
  };
}

/** Plus de voix off : le montage parle par le texte animé (voix possible plus tard). */
export function bioVoiceLines(_d: BioVideoData): VoiceLine[] {
  return [];
}

/* ------------------------------ L'image ------------------------------ */

type Scene = (g: CanvasRenderingContext2D, l: number, d: BioVideoData) => void;
const SCENES: [number, Scene][] = [
  [S.hook, sceneHook],
  [S.salon, sceneSalon],
  [S.insta, sceneInsta],
  [S.services, sceneServices],
  [S.heure, sceneHeure],
  [S.promesse, scenePromesse],
  [S.fin, sceneFin],
];
const WIPE = 560;

/** Dessine l'image de la vidéo à l'instant `at` (ms). */
export function drawBioFrame(g: CanvasRenderingContext2D, at: number, d: BioVideoData) {
  const ms = Math.min(Math.max(0, at), BIO_VIDEO_MS);
  g.textBaseline = 'alphabetic';
  g.globalAlpha = 1;
  g.filter = 'none';
  let i = 0;
  SCENES.forEach(([start], n) => {
    if (ms >= start) i = n;
  });
  const [start, draw] = SCENES[i]!;
  const l = ms - start;
  const p = i === 0 ? 1 : out(l / WIPE);
  // La scène qui s'en va glisse vers le haut ; la nouvelle remonte par-dessus, bordée d'un trait d'accent.
  if (p < 1) {
    const [ps, prev] = SCENES[i - 1]!;
    g.save();
    g.translate(0, -p * 180);
    prev(g, ms - ps, d);
    g.restore();
  }
  g.save();
  if (p < 1) {
    const top = H * (1 - p);
    g.beginPath();
    g.rect(0, top, W, H - top);
    g.clip();
    g.translate(0, (1 - p) * 140);
  }
  draw(g, l, d);
  g.restore();
  g.globalAlpha = 1;
  if (p < 1) box(g, 0, H * (1 - p) - 14, W, 14, 0, d.accent);
}
