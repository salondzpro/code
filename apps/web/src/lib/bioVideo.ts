/**
 * « MA PUB » — la vidéo qui fait réserver chez ce professionnel, à publier en Reel, story ou Statut.
 *
 * REEL « RÉSERVER CHEZ MOI » (13 déc. 2026, maquette validée par le propriétaire :
 * salondz.com/maquettes/reel-reservation/) — 22 s, 9:16 : 1. « réserver chez moi ? 20 s » ; 2. « nos
 * PRIX » : ses 5 premières prestations, les prix défilent ; 3. « le lien EN BIO » : la main touche son
 * lien, flash ; 4. sa page de réservation dans un téléphone en 3D, « Choisir » ; 5. « Quand ? » : le jour
 * puis une de SES heures libres, qui sort de l'écran ; 6. « Presque fini » ; 7. « Rendez-vous confirmé »
 * (ou « Demande envoyée » s'il valide à la main), puis son lien en grand. Tout vient du salon, rien
 * d'inventé. Le son (`bioVideoSound.ts`) suit les mêmes instants (`bioSoundCues`). Dessinée sur le
 * téléphone du pro, rien sur un serveur ; `DESIGN` refait les vidéos déjà préparées.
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
export const BIO_VIDEO_MS = 22000;
/** Change avec le dessin : les vidéos déjà préparées sont refaites. */
const DESIGN = 13;

/* Charte (styles/claude.css, tokens.css) + les noirs et couleurs d'état de la vidéo des pros. */
const INK = '#2f2c28';
const FILL = '#f0eee6';
const SANS = '"Poppins", "Cairo", system-ui, sans-serif';
const f = (weight: number, size: number) => `${weight} ${size}px ${SANS}`;

type Picture = HTMLImageElement | HTMLCanvasElement | null;

/** Photo réduite une fois (côté max `max` px) : la redessiner en grand à chaque image coûtait cher. */
function reduire(img: HTMLImageElement | null, max = 720): Picture {
  if (!img) return null;
  const k = Math.min(1, max / Math.max(img.width, img.height));
  if (k >= 1) return img;
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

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
  /** Ses 5 premières prestations : prix écrit, montant (pour le compteur), « à partir de », photo. */
  services: { name: string; price: string; meta: string; amount: number; from: boolean; photo: Picture }[];
  picked: { name: string; price: string; meta: string };
  /** Les six jours de « Quand ? » à partir du jour proposé (« Auj. » / « 13 » / « déc. »). */
  chips: { d: string; n: string; m: string }[];
  /** L'heure choisie dans la vidéo et sa place dans la grille. */
  hour: string;
  hourIndex: number;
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
  const cinq = active.slice(0, 5);
  const photos = profilePhotos(salon);
  const [logo, cover, ...rest] = (await Promise.all([
    salon.logoUrl ? loadImage(salon.logoUrl) : null,
    loadImage(photos[0]!),
    ...photos.slice(0, 3).map((p) => loadImage(p)),
    ...cinq.map((s) => (s.photos?.[0]?.url ? loadImage(s.photos[0].url) : null)),
  ])).map((img, i) => reduire(img, i < 2 ? 720 : 240));
  const grid = rest.slice(0, Math.min(3, photos.length));
  const servicePhotos = rest.slice(grid.length);
  const services = cinq.map((s, i) => ({
    name: s.name,
    price: `${s.priceFrom ? `${t('dès')} ` : ''}${formatDA(s.priceDa)}`,
    meta: formatDuration(s.durationMinutes),
    amount: s.priceDa,
    from: !!s.priceFrom,
    photo: servicePhotos[i] ?? null,
  }));
  const heures = (hours.length ? hours : openingHours(salon)).slice(0, 9);
  const hourIndex = Math.min(heures.length - 1, 5);
  const today = new Date().toISOString().slice(0, 10);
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
    chips: [0, 1, 2, 3, 4, 5].map((n) => {
      const k = plusJours(date, n);
      const d = k === today ? t('Auj.') : capitalize(pretty(k, { weekday: 'short' }));
      return { d, n: pretty(k, { day: 'numeric' }), m: pretty(k, { month: 'short' }) };
    }),
    hour: heures[hourIndex] ?? '',
    hourIndex,
    days: [0, 1, 2, 3].map((n) => jour(plusJours(date, n))),
    dateLong: jour(date),
    hours: heures,
    logo: logo ?? null,
    cover: cover ?? null,
    grid: grid.filter((x): x is HTMLImageElement | HTMLCanvasElement => !!x),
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

/**
 * Carte arrondie et son ombre douce, dessinées UNE fois dans une image puis recopiées (13 déc. 2026 :
 * une ombre floue recalculée à chaque image ralentissait toute la fabrication de la vidéo).
 */
const cartes = new Map<string, HTMLCanvasElement>();
function carteOmbree(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string, blur: number, dy: number, alpha: number, stroke?: string, lw = 1) {
  const key = [w, h, r, fill, blur, dy, alpha, stroke ?? '', lw].join('|');
  let c = cartes.get(key);
  const pad = blur * 2 + Math.abs(dy);
  if (!c) {
    c = document.createElement('canvas');
    c.width = Math.ceil(w + pad * 2);
    c.height = Math.ceil(h + pad * 2);
    const cg = c.getContext('2d')!;
    shadowed(cg, blur, dy, alpha, () => box(cg, pad, pad, w, h, r, fill));
    if (stroke) box(cg, pad, pad, w, h, r, null, stroke, lw);
    cartes.set(key, c);
  }
  g.drawImage(c, x - pad, y - pad);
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

const bg = (g: CanvasRenderingContext2D, color: string) => {
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
};
const shortLink = (link: string) => link.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');

/* ------------------------------ Le reel « Réserver chez moi » ------------------------------ */
/*
 * Maquette validée le 13 déc. 2026 : salondz.com/maquettes/reel-reservation/. Petit mot + grand mot
 * lettre par lettre, téléphone en 3D, main dessinée, élément qui sort de l'écran, fond clair (pêche et
 * lavande) ou noir de Salon DZ pour les temps forts. Les écrans du téléphone sont ceux de la page de
 * réservation actuelle (Prendre RDV, Quand ?, Presque fini, confirmation), redessinés au repère 390 × 844.
 */

/** Début de chaque temps et instant de chaque toucher (ms). */
const T = { prix: 2700, lien: 5500, page: 7600, quand: 11000, fini: 14300, ok: 16700, fin: 19200 };
const TAP = { lien: 6950, choisir: 10200, jour: 12100, heure: 13200, google: 15900 };
const BG = '#fafafb';
const NOIR = '#141416';
const BOUTON = '#29292c';
const GRIS_UI = '#f1f1f3';
const TRAIT = '#ececef';
const SOUS = '#6a675f';
const OK_FOND = '#e7eedf';
const OK_ENCRE = '#4b6e3d';
const ATTENTE_FOND = '#f6ecdc';
const ATTENTE_ENCRE = '#9a6420';
const LORA = '"Lora", Georgia, serif';
const serif = (weight: number, size: number) => `${weight} ${size}px ${LORA}`;
/** La plus grande taille en Lora qui tient. */
const fitSerif = (g: CanvasRenderingContext2D, text: string, size: number, max: number) => fit(g, text, 500, size, max).replace(SANS, LORA);
const ei = (x: number) => {
  const k = clamp(x);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
};
/** Visible entre `a` et `b` (ms), avec fondu d'entrée et de sortie. */
const fenetre = (ms: number, a: number, b: number, fin = 200) => Math.min(out((ms - a) / 300), 1 - out((ms - (b - fin)) / fin));

/** Le fond clair de l'accueil : blanc, halo pêche à gauche, halo lavande à droite. */
let fondCache: HTMLCanvasElement | null = null;
function fondClair(g: CanvasRenderingContext2D) {
  if (!fondCache) {
    fondCache = document.createElement('canvas');
    fondCache.width = W;
    fondCache.height = H;
    peindreFond(fondCache.getContext('2d')!);
  }
  g.drawImage(fondCache, 0, 0);
}
function peindreFond(g: CanvasRenderingContext2D) {
  bg(g, BG);
  for (const [x, y, c] of [
    [-40, 760, '241,217,198'],
    [760, 480, '216,221,241'],
  ] as const) {
    const r = g.createRadialGradient(x, y, 0, x, y, 420);
    r.addColorStop(0, `rgba(${c},0.85)`);
    r.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = r;
    g.fillRect(0, 0, W, H);
  }
}

/** Petit mot (Poppins) + grand mot (Lora) qui s'écrit lettre par lettre. */
function mots(g: CanvasRenderingContext2D, ms: number, a: number, b: number, petit: string, grand: string, couleur: string) {
  const o = fenetre(ms, a, b);
  if (o <= 0) return;
  const l = ms - a;
  const pe = out(l / 350);
  g.save();
  g.globalAlpha = o * pe;
  line(g, petit, W / 2, 152 + (1 - pe) * 16, f(500, 34), couleur, 'center', W - 60);
  g.restore();
  const font = fitSerif(g, grand, 108, W - 70);
  if (ARABE.test(grand)) {
    const k = out((l - 150) / 450);
    g.save();
    g.globalAlpha = o * k;
    line(g, grand, W / 2, 276 + (1 - k) * 50, font, couleur, 'center', W - 60);
    g.restore();
    return;
  }
  g.font = font;
  const lettres = [...grand];
  const largeurs = lettres.map((c) => g.measureText(c).width);
  let x = W / 2 - largeurs.reduce((s, w) => s + w, 0) / 2;
  lettres.forEach((c, i) => {
    const li = l - 150 - i * 60;
    if (li > 0) {
      const u = back(li / 380);
      g.save();
      g.globalAlpha = o * clamp(li / 200);
      g.translate(x + largeurs[i]! / 2, 276 + (1 - u) * 52);
      g.scale(0.7 + 0.3 * u, 0.7 + 0.3 * u);
      line(g, c, 0, 0, font, couleur, 'center');
      g.restore();
    }
    x += largeurs[i]!;
  });
}

/** Le « G » de Google en quatre arcs, aux couleurs de la marque. */
function logoGoogle(g: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  const arcs: [number, number, string][] = [
    [-0.25, 0.25, '#4285F4'],
    [0.25, 0.75, '#34A853'],
    [0.75, 1.15, '#FBBC05'],
    [1.15, 1.72, '#EA4335'],
  ];
  g.save();
  g.lineWidth = r * 0.42;
  for (const [a, b, c] of arcs) {
    g.strokeStyle = c;
    g.beginPath();
    g.arc(cx, cy, r * 0.78, (a < 0 ? 0 : a) * Math.PI, b * Math.PI);
    g.stroke();
  }
  g.fillStyle = '#4285F4';
  g.fillRect(cx, cy - r * 0.2, r * 0.98, r * 0.4);
  g.restore();
}

/* ---------- les écrans du téléphone (repère 390 × 844) ---------- */

function enTete(g: CanvasRenderingContext2D) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 390, 60);
  g.fillStyle = TRAIT;
  g.fillRect(0, 59, 390, 1);
  g.fillStyle = INK;
  for (const y of [22, 28, 34]) g.fillRect(20, y, 18, 2);
  dessinerNom(g, 9, 195, 25, INK);
  box(g, 326, 10, 48, 40, 10, BOUTON);
}

function carteRecap(g: CanvasRenderingContext2D, d: BioVideoData, y: number, avecDate: boolean, lien: string | null, modifier = true) {
  box(g, 16, y, 358, avecDate ? 176 : 150, 16, '#ffffff', TRAIT, 1);
  line(g, d.salon, 32, y + 30, serif(400, 17), INK, 'left', 326);
  g.fillStyle = TRAIT;
  g.fillRect(32, y + 46, 326, 1);
  line(g, d.picked.name, 32, y + 74, f(400, 15), INK, 'left', 200);
  line(g, d.picked.meta, 32, y + 93, f(400, 13), SOUS);
  line(g, d.picked.price, 358, y + 74, f(400, 15), INK, 'right');
  if (avecDate) {
    g.fillStyle = TRAIT;
    g.fillRect(32, y + 116, 326, 1);
    const w = line(g, `${d.dateLong}  `, 32, y + 148, f(400, 14.5), INK, 'left', 230);
    line(g, d.hour, 32 + w, y + 148, f(600, 14.5), INK);
    if (modifier) {
      const wm = line(g, t('Modifier'), 358, y + 148, f(400, 14.5), INK, 'right');
      g.fillStyle = INK;
      g.fillRect(358 - wm, y + 152, wm, 1);
    }
  }
  if (lien) {
    const wl = line(g, lien, 32, y + 130, f(400, 14.5), INK);
    g.fillStyle = INK;
    g.fillRect(32, y + 134, wl, 1);
  }
}

/** La page du salon : photo, nom, adresse, « Choix de la prestation » et ses prestations ; `defile` en px. */
function ecranSalon(g: CanvasRenderingContext2D, d: BioVideoData, defile: number, choisie: boolean) {
  g.save();
  g.translate(0, -defile);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 390, 1300);
  enTete(g);
  g.fillStyle = TRAIT;
  g.fillRect(0, 119, 390, 1);
  [t('Prendre RDV'), t('Avis'), t('À-propos')].forEach((s, i) => line(g, s, 65 + i * 130, 95, f(i ? 400 : 500, 14.5), i ? SOUS : INK, 'center'));
  g.fillStyle = INK;
  g.fillRect(0, 116, 130, 4);
  picture(g, d.cover, 0, 120, 390, 230);
  line(g, d.salon, 16, 394, f(600, 24), INK, 'left', 358);
  line(g, d.address, 16, 428, f(400, 14), SOUS, 'left', 358);
  if (d.rating) {
    star(g, 23, 451, 7, INK);
    line(g, d.rating, 36, 456, f(400, 14), SOUS);
  }
  line(g, t('Choix de la prestation'), 16, 516, f(500, 19), INK);
  d.services.forEach((s, i) => {
    const y = 540 + i * 76;
    if (i === 0 && choisie) {
      g.fillStyle = '#f6f6f8';
      g.fillRect(0, y, 390, 76);
    }
    g.fillStyle = TRAIT;
    g.fillRect(0, y, 390, 1);
    line(g, s.name, 16, y + 32, f(400, 15.5), INK, 'left', 170);
    line(g, s.meta, 16, y + 54, f(400, 13), SOUS);
    line(g, s.price, 290, y + 32, f(500, 15), INK, 'right');
    box(g, 300, y + 18, 74, 40, 10, BOUTON);
    line(g, t('Choisir'), 337, y + 43, f(600, 13.5), '#ffffff', 'center');
  });
  g.restore();
}

/** « Quand ? » : le récapitulatif, les jours, puis les heures libres. */
function ecranQuand(g: CanvasRenderingContext2D, d: BioVideoData, ms: number) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 390, 844);
  enTete(g);
  line(g, t('Quand ?'), 16, 166, f(600, 26), INK);
  carteRecap(g, d, 186, false, t('Changer de prestation'));
  const jour = ms >= TAP.jour;
  d.chips.forEach((c, i) => {
    const x = 16 + i * 66;
    const on = jour && i === 0;
    box(g, x, 356, 58, 74, 12, on ? BOUTON : '#ffffff', on ? BOUTON : TRAIT, 1);
    line(g, c.d, x + 29, 376, f(400, 12), on ? '#d8d8dc' : SOUS, 'center', 54);
    line(g, c.n, x + 29, 401, f(600, 19), on ? '#ffffff' : INK, 'center');
    line(g, c.m, x + 29, 420, f(400, 12), on ? '#d8d8dc' : SOUS, 'center', 54);
  });
  if (!jour) return;
  d.hours.forEach((h, i) => {
    const k = out((ms - TAP.jour - 120 - i * 45) / 260);
    if (k <= 0) return;
    const x = 16 + (i % 3) * 122;
    const y = 452 + Math.floor(i / 3) * 48 + (1 - k) * 14;
    const on = ms >= TAP.heure && i === d.hourIndex;
    g.save();
    g.globalAlpha = k;
    box(g, x, y, 114, 40, 8, on ? BOUTON : GRIS_UI);
    line(g, h, x + 57, y + 26, f(on ? 500 : 400, 14.5), on ? '#ffffff' : INK, 'center');
    g.restore();
  });
}

/** « Presque fini » : le récapitulatif avec le jour et l'heure, puis Google, compte, connexion. */
function ecranFini(g: CanvasRenderingContext2D, d: BioVideoData) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 390, 844);
  enTete(g);
  line(g, t('Presque fini'), 16, 166, f(600, 26), INK);
  carteRecap(g, d, 186, true, null);
  box(g, 32, 408, 326, 56, 12, '#ffffff', TRAIT, 1);
  const txt = t('Continuer avec Google');
  g.font = f(500, 16);
  const w = g.measureText(txt).width + 30;
  logoGoogle(g, 195 - w / 2 + 10, 436, 10);
  line(g, txt, 195 - w / 2 + 30, 442, f(500, 16), INK);
  box(g, 32, 480, 326, 56, 12, '#ffffff', TRAIT, 1);
  line(g, t('Créer mon compte'), 195, 514, f(500, 16), INK, 'center');
  box(g, 32, 552, 326, 56, 12, BOUTON);
  line(g, t('Se connecter'), 195, 586, f(600, 16), '#ffffff', 'center');
}

/** La confirmation : la coche se dessine, ondes vertes, le récapitulatif et les deux boutons. */
function ecranOk(g: CanvasRenderingContext2D, d: BioVideoData, ms: number) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 390, 844);
  enTete(g);
  const w = clamp((ms - T.ok - 300) / 1200);
  for (const dl of [0, 0.35]) {
    const u = clamp(w - dl);
    if (u > 0 && u < 1) {
      g.save();
      g.globalAlpha = (1 - u) * 0.6;
      g.strokeStyle = d.confirmed ? '#5f8a4e' : '#d39a4a';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(195, 218, 40 + u * 50, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
  }
  const s = 0.6 + 0.4 * back((ms - T.ok - 200) / 500);
  g.save();
  g.translate(195, 218);
  g.scale(s, s);
  // Comme l'écran de confirmation : coche verte si c'est confirmé, horloge ambre si la demande attend le pro.
  g.fillStyle = d.confirmed ? OK_FOND : ATTENTE_FOND;
  g.beginPath();
  g.arc(0, 0, 40, 0, Math.PI * 2);
  g.fill();
  const k = out((ms - T.ok - 350) / 500);
  if (d.confirmed) check(g, 0, 0, 34, k, OK_ENCRE, 4.5);
  else if (k > 0) {
    g.strokeStyle = ATTENTE_ENCRE;
    g.lineWidth = 3.6;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(0, 0, 15, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
    g.stroke();
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -9 * k);
    g.moveTo(0, 0);
    g.lineTo(6 * k, 4 * k);
    g.stroke();
  }
  g.restore();
  line(g, d.confirmed ? t('Rendez-vous confirmé') : t('Demande envoyée'), 195, 312, f(600, 24), INK, 'center', 360);
  carteRecap(g, d, 340, true, null, false);
  box(g, 16, 560, 171, 48, 12, BOUTON);
  line(g, t('Mon rendez-vous'), 101.5, 590, f(500, 15), '#ffffff', 'center', 160);
  box(g, 203, 560, 171, 48, 12, '#ffffff', TRAIT, 1);
  line(g, t('Itinéraire'), 288.5, 590, f(500, 15), INK, 'center', 160);
}

/** Le téléphone penché, centre (cx, cy) ; `ecran` dessine au repère 390 × 844 ; `dessus` au même repère, hors de l'écran. */
const ECRAN_K = 416 / 390;
/** L'écran est dessiné à plat dans sa propre image, puis posé d'un coup dans le téléphone penché : bien plus rapide. */
let ecranCache: HTMLCanvasElement | null = null;
function telephone(g: CanvasRenderingContext2D, cx: number, cy: number, ry: number, rx: number, rz: number, s: number, alpha: number, ecran: (e: CanvasRenderingContext2D) => void, dessus: () => void) {
  if (alpha <= 0) return;
  if (!ecranCache) {
    ecranCache = document.createElement('canvas');
    ecranCache.width = 416;
    ecranCache.height = 896;
  }
  const e = ecranCache.getContext('2d')!;
  e.setTransform(1, 0, 0, 1, 0, 0);
  e.globalAlpha = 1;
  e.textBaseline = 'alphabetic';
  e.fillStyle = '#ffffff';
  e.fillRect(0, 0, 416, 896);
  e.scale(ECRAN_K, ECRAN_K);
  ecran(e);
  g.save();
  g.globalAlpha = alpha;
  tilt(g, cx, cy, ry, rx, s, () => {
    g.rotate(rz);
    carteOmbree(g, -220, -460, 440, 920, 72, '#101012', 80, 50, 0.35);
    g.save();
    g.beginPath();
    g.roundRect(-208, -448, 416, 896, 60);
    g.clip();
    g.drawImage(ecranCache!, -208, -448);
    g.restore();
    g.save();
    g.translate(-208, -448);
    g.scale(ECRAN_K, ECRAN_K);
    dessus();
    g.restore();
  });
  g.restore();
}

/** L'écran de l'image en cours, recopié (au repère 390 × 844). */
const ecranCopie = (g: CanvasRenderingContext2D) => ecranCache && g.drawImage(ecranCache, 0, 0, 416 / ECRAN_K, 896 / ECRAN_K);

/** Un morceau de l'écran qui se soulève hors du téléphone (`lift` de 0 à 1). */
function soulever(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, lift: number, ecran: () => void) {
  if (lift <= 0) return;
  g.save();
  g.translate(x + w / 2 + lift * 16, y + h / 2);
  g.scale(1 + lift * 0.22, 1 + lift * 0.22);
  carteOmbree(g, -w / 2, -h / 2, w, h, r, '#ffffff', 30, 18, 0.4);
  g.beginPath();
  g.roundRect(-w / 2, -h / 2, w, h, r);
  g.clip();
  g.translate(-x - w / 2, -y - h / 2);
  ecran();
  g.restore();
}

/** Le rond du salon cerclé d'un trait (logo, sinon photo, sinon initiales). */
function rond(g: CanvasRenderingContext2D, d: BioVideoData, cx: number, cy: number, r: number, trait: string) {
  g.strokeStyle = trait;
  g.lineWidth = 4;
  g.beginPath();
  g.arc(cx, cy, r + 8, 0, Math.PI * 2);
  g.stroke();
  avatar(g, d, cx, cy, r);
}

/* ---------- les temps ---------- */

function tempsAccroche(g: CanvasRenderingContext2D, ms: number, d: BioVideoData) {
  mots(g, ms, 100, T.prix, t('réserver chez moi ?'), t('20 s'), '#ffffff');
  const k = out((ms - 600) / 400);
  const o = Math.min(k, 1 - out((ms - 2450) / 250));
  if (o <= 0) return;
  g.save();
  g.globalAlpha = o;
  g.translate(0, (1 - k) * 40);
  rond(g, d, W / 2, 700, 96, '#ffffff');
  line(g, d.salon, W / 2, 870, fitSerif(g, d.salon, 44, W - 80), '#ffffff', 'center', W - 80);
  line(g, [d.job, d.city].filter(Boolean).join(' · '), W / 2, 916, f(400, 26), '#a9a8ad', 'center', W - 80);
  g.restore();
}

function tempsPrix(g: CanvasRenderingContext2D, ms: number, d: BioVideoData) {
  mots(g, ms, T.prix + 50, T.lien + 50, t('nos'), t('PRIX'), INK);
  d.services.forEach((s, i) => {
    const a = T.prix + 250 + i * 220;
    if (ms < a) return;
    const u = back((ms - a) / 500);
    const sortie = out((ms - T.lien + 250 - i * 40) / 300);
    const y = 352 + i * 156;
    g.save();
    g.globalAlpha = clamp((ms - a) / 150) * (1 - sortie);
    tilt(g, 360 + (1 - u) * 520 - sortie * 600, y + 64, (1 - u) * -0.6, 0, 1, () => {
      g.rotate((1 - u) * 0.07);
      carteOmbree(g, -300, -64, 600, 128, 36, '#ffffff', 50, 24, 0.18, TRAIT, 2);
      picture(g, s.photo ?? d.grid[i % Math.max(1, d.grid.length)] ?? d.cover, -264, -40, 80, 80, 24);
      line(g, s.name, -160, -4, serif(500, 33), INK, 'left', 270);
      line(g, s.meta, -160, 34, f(400, 24), SOUS);
      const v = s.amount * out((ms - a - 100) / 600);
      line(g, `${s.from ? `${t('dès')} ` : ''}${formatDA(Math.round(v / 100) * 100)}`, 264, 12, f(600, 32), INK, 'right');
    });
    g.restore();
  });
}

function tempsLien(g: CanvasRenderingContext2D, ms: number, d: BioVideoData) {
  mots(g, ms, T.lien + 50, T.page + 150, t('le lien'), t('EN BIO'), '#ffffff');
  const u = back((ms - T.lien - 100) / 550);
  const z = out((ms - TAP.lien - 300) / 500);
  const o = clamp((ms - T.lien - 100) / 200) * (1 - z);
  if (o > 0) {
    g.save();
    g.globalAlpha = o;
    g.translate(360, 602 + (1 - u) * 320);
    g.scale(1 + z * 0.5, (1 + z * 0.5) * mix(0.82, 1, clamp(u)));
    carteOmbree(g, -328, -210, 656, 420, 48, '#ffffff', 120, 60, 0.6);
    rond(g, d, 0, -82, 84, INK);
    line(g, d.salon, 0, 62, fitSerif(g, d.salon, 42, 600), INK, 'center', 600);
    line(g, [d.job, d.city].filter(Boolean).join(' · '), 0, 102, f(400, 26), SOUS, 'center', 600);
    const appui = Math.abs(ms - TAP.lien) < 120 ? 0.95 : 1;
    g.scale(appui, appui);
    box(g, -288, 120, 576, 96, 48, BOUTON);
    const lien = shortLink(d.link);
    const font = fit(g, lien, 500, 25, 470);
    g.font = font;
    const lw = g.measureText(lien).width;
    chain(g, -lw / 2 - 8, 168, '#ffffff');
    line(g, lien, 14, 177, font, '#ffffff', 'center', 470);
    g.restore();
  }
  finger(g, 360, 808, ms, TAP.lien);
  // Le flash du toucher : le lien s'ouvre.
  const fl = ms >= TAP.lien + 50 && ms < TAP.lien + 650 ? 1 - out((ms - TAP.lien - 50) / 600) : 0;
  if (fl > 0) {
    const r = g.createRadialGradient(360, 808, 0, 360, 808, 200 + (1 - fl) * 900);
    r.addColorStop(0, `rgba(255,255,255,${fl})`);
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, W, H);
  }
}

/** La page du salon, la réservation, la confirmation : le même téléphone, qui jaillit du lien touché. */
function tempsTelephone(g: CanvasRenderingContext2D, ms: number, d: BioVideoData) {
  mots(g, ms, T.page + 150, T.quand, t('ma'), t('PAGE'), INK);
  mots(g, ms, T.quand, T.fini, t('votre'), t('CRÉNEAU'), INK);
  mots(g, ms, T.fini, T.ok, t('presque'), t('FINI'), INK);
  mots(g, ms, T.ok, T.fin, d.confirmed ? t("c'est") : t('demande'), d.confirmed ? t('RÉSERVÉ') : t('ENVOYÉE'), '#ffffff');
  const s = ms / 1000;
  const inn = back((ms - TAP.lien - 250) / 700);
  const sortie = out((ms - T.fin + 200) / 400);
  const zoom = 0.3 + 0.7 * inn;
  const ry = -0.2 + Math.sin(s * 1.1) * 0.05;
  const rx = 0.13 - Math.sin(s * 0.9) * 0.035;
  const rz = -0.05 + Math.sin(s * 0.7) * 0.025;
  const defile = ei((ms - T.page - 1000) / 900) * 290;
  const ligne0 = 540 - 290;
  let ecran: (e: CanvasRenderingContext2D) => void;
  let dessus: () => void;
  if (ms < T.quand) {
    ecran = (e) => ecranSalon(e, d, defile, ms >= TAP.choisir);
    dessus = () => {
      const p = ms > TAP.choisir ? back((ms - TAP.choisir) / 400) * (1 - out((ms - TAP.choisir - 550) / 200)) : 0;
      soulever(g, 0, ligne0, 390, 76, 10, p, () => ecranCopie(g));
      finger(g, 337, ligne0 + 38, ms, TAP.choisir);
    };
  } else if (ms < T.fini) {
    const k = ei((ms - T.quand) / 450);
    ecran = (e) => {
      if (k < 1) {
        e.save();
        e.translate(-k * 120, 0);
        ecranSalon(e, d, 290, true);
        e.restore();
      }
      e.save();
      e.translate((1 - k) * 390, 0);
      ecranQuand(e, d, ms);
      e.restore();
    };
    const hx = 16 + (d.hourIndex % 3) * 122;
    const hy = 452 + Math.floor(d.hourIndex / 3) * 48;
    dessus = () => {
      const p = ms > TAP.heure + 100 ? back((ms - TAP.heure - 100) / 400) * (1 - out((ms - TAP.heure - 700) / 250)) : 0;
      soulever(g, hx, hy, 114, 40, 8, p, () => ecranCopie(g));
      finger(g, 45, 393, ms, TAP.jour);
      finger(g, hx + 57, hy + 20, ms, TAP.heure);
    };
  } else if (ms < T.ok) {
    const k = ei((ms - T.fini) / 450);
    ecran = (e) => {
      if (k < 1) {
        e.save();
        e.translate(-k * 120, 0);
        ecranQuand(e, d, ms);
        e.restore();
      }
      e.save();
      e.translate((1 - k) * 390, 0);
      ecranFini(e, d);
      e.restore();
      const voile = out((ms - TAP.google - 300) / 500);
      if (voile > 0) {
        e.fillStyle = `rgba(255,255,255,${voile * 0.9})`;
        e.fillRect(0, 0, 390, 844);
      }
    };
    dessus = () => finger(g, 195, 436, ms, TAP.google);
  } else {
    ecran = (e) => ecranOk(e, d, ms);
    dessus = () => undefined;
  }
  telephone(g, 360, 796 + (1 - clamp(inn)) * 120 + sortie * 240, ry, rx, rz, zoom, clamp((ms - TAP.lien - 250) / 150) * (1 - sortie), ecran, dessus);
}

function tempsFin(g: CanvasRenderingContext2D, ms: number, d: BioVideoData) {
  const l = ms - T.fin;
  const u = back(l / 600);
  g.save();
  g.globalAlpha = clamp(l / 250);
  g.translate(0, (1 - u) * 80);
  rond(g, d, W / 2, 392, 92, INK);
  line(g, d.salon, W / 2, 566, fitSerif(g, d.salon, 54, W - 80), INK, 'center', W - 80);
  line(g, t('Réservez en ligne, 24 h / 24'), W / 2, 616, f(400, 28), SOUS, 'center', W - 80);
  g.restore();
  if (l > 400) {
    const u2 = back((l - 400) / 550);
    const lien = shortLink(d.link);
    const font = fit(g, lien, 500, 30, W - 180);
    g.font = font;
    const lw = Math.min(W - 80, g.measureText(lien).width + 96);
    g.save();
    g.globalAlpha = clamp((l - 400) / 200);
    g.translate(W / 2, 820);
    g.scale(0.7 + 0.3 * u2, 0.7 + 0.3 * u2);
    box(g, -lw / 2, -56, lw, 112, 56, BOUTON);
    line(g, lien, 0, 11, font, '#ffffff', 'center', lw - 60);
    g.restore();
    g.save();
    g.globalAlpha = clamp((l - 600) / 250);
    line(g, t('Lien en bio'), W / 2, 930, f(400, 28), SOUS, 'center');
    g.restore();
  }
  g.save();
  g.globalAlpha = clamp((l - 900) / 300);
  dessinerNom(g, 20, W / 2, 1180, INK);
  g.restore();
}

/** Petite icône de lien (deux maillons). */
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
    taps: [TAP.lien, TAP.choisir, TAP.jour, TAP.heure, TAP.google],
    whooshes: [T.prix, T.lien, T.page, T.quand, T.fini, T.ok, T.fin],
    typing: [],
    success: T.ok + 350,
    stores: T.fin + 900,
    impact: TAP.lien + 50,
    riser: TAP.google - 700,
    zooms: [TAP.lien + 300],
  };
}

/** Plus de voix off : le montage parle par le texte animé (voix possible plus tard). */
export function bioVoiceLines(_d: BioVideoData): VoiceLine[] {
  return [];
}

/* ------------------------------ L'image ------------------------------ */

/** Dessine l'image de la vidéo à l'instant `at` (ms) : fond clair, noir pour les temps forts, puis les temps. */
export function drawBioFrame(g: CanvasRenderingContext2D, at: number, d: BioVideoData) {
  const ms = Math.min(Math.max(0, at), BIO_VIDEO_MS);
  g.textBaseline = 'alphabetic';
  g.globalAlpha = 1;
  g.filter = 'none';
  fondClair(g);
  const noir = (a: number, b: number) => (ms >= a && ms < b ? Math.min(out((ms - a) / 300), 1 - out((ms - (b - 200)) / 200)) : 0);
  const fn = Math.max(ms < T.prix ? 1 - out((ms - (T.prix - 200)) / 200) : 0, noir(T.lien, T.page), noir(T.ok, T.fin + 100));
  if (fn > 0) {
    g.save();
    g.globalAlpha = fn;
    bg(g, NOIR);
    g.restore();
  }
  if (ms < T.prix + 100) tempsAccroche(g, ms, d);
  if (ms >= T.prix - 100 && ms < T.lien + 300) tempsPrix(g, ms, d);
  if (ms >= T.lien && ms < T.page + 400) tempsLien(g, ms, d);
  if (ms >= TAP.lien + 200 && ms < T.fin + 300) tempsTelephone(g, ms, d);
  if (ms >= T.fin) tempsFin(g, ms, d);
  g.globalAlpha = 1;
}
