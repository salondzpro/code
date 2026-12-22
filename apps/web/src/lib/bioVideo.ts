/**
 * « MA PUB » — la vidéo qui fait réserver chez ce professionnel, à publier en Reel, story ou Statut.
 *
 * REEL « DE SA BIO INSTAGRAM AU RENDEZ-VOUS » (13 déc. 2026, maquette validée par le propriétaire :
 * salondz.com/maquettes/reel-reservation-2/) — 23,4 s, 9:16 : sa page Instagram (son logo ; ses photos
 * floutées, jamais inventées), le doigt touche le lien de sa bio, puis le vrai parcours Salon DZ (sa page,
 * « Choisir », « Choisir un créneau », Quand ?, Presque fini), « Rendez-vous confirmé » (ou « Demande
 * envoyée ») qui se sépare en couches, puis « Téléchargez l'application SALON DZ » : l'iPhone en gros plan, les
 * « % », promos et carte de fidélité qui tombent dans l'icône SALON DZ, et les badges App Store et Google Play. Tout vient du salon. Le son (`bioVideoSound.ts`) suit les mêmes instants (`bioSoundCues`).
 * Dessinée sur le téléphone du pro, rien sur un serveur ; `DESIGN` refait les vidéos déjà préparées.
 */
import {
  categoryLabel,
  formatDA,
  formatLocale,
  INSTAGRAM_GRADIENT,
  INSTAGRAM_PATH,
  SNAPCHAT_COLOR,
  SNAPCHAT_PATH,
  TIKTOK_CYAN,
  TIKTOK_CYAN_OFFSET,
  TIKTOK_PATH,
  TIKTOK_RED,
  TIKTOK_RED_OFFSET,
  WHATSAPP_COLOR,
  WHATSAPP_PATH,
} from '@salondz/constants';
import type { SalonOwnerView } from '@salondz/types';
import { proProfile, profileJob, profilePhotos } from './proProfile';
import { loadImage } from './storyImage';
import { formatDuration } from './format';
import { getLocale, t } from '@/i18n';
import type { VoiceLine } from './bioVideoSound';
import { dessinerNom, nomLargeur } from './logo';

const W = 720;
const H = 1280;
/** Le fichier : 1080 × 1920 (Full HD vertical, ce qu'attendent Instagram et TikTok). Tout est dessiné en
 * vectoriel au repère 720 × 1280 (`W`, `H`), agrandi au moment de dessiner : rien n'est une image agrandie. */
export const BIO_VIDEO_SIZE = { width: 1080, height: 1920 };
const ECHELLE = 1080 / W;
export const BIO_VIDEO_MS = 25600;
/** Change avec le dessin : les vidéos déjà préparées sont refaites. */
const DESIGN = 24;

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
  /** Salon d'hommes ou mixte : version bleue ; salon de femmes : version rose. */
  men: boolean;
  accent: string;
  /** Ses 5 premières prestations : prix écrit, montant (pour le compteur), « à partir de », photo. */
  services: { name: string; price: string; meta: string; amount: number; from: boolean; photo: Picture }[];
  picked: { name: string; price: string; meta: string };
  /** Les six jours de « Quand ? » à partir du jour proposé (« Auj. » / « 13 » / « déc. »). */
  chips: { d: string; n: string; m: string }[];
  /** Les catégories de ses prestations (la première est ouverte dans la vidéo) et ses prestations. */
  categories: string[];
  rangee: { name: string; price: string; meta: string }[];
  /** Son compte Instagram s'il l'a renseigné (sans @), sinon null. */
  instagram: string | null;
  /** « Ouvert jusqu'à 18h » aujourd'hui, sinon null. */
  ouvert: string | null;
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
  ])).map((img, i) => reduire(img, i < 2 ? 1280 : 400));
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
  const hourIndex = Math.min(heures.length - 1, 4);
  const cats = [...new Set(active.map((s) => s.categoryId).filter((c): c is string => !!c))];
  const premiere = cats[0] ?? null;
  const rangee = active
    .filter((s) => s.categoryId === premiere)
    .slice(0, 4)
    .map((s) => ({ name: s.name, price: `${s.priceFrom ? `${t('dès')} ` : ''}${formatDA(s.priceDa)}`, meta: formatDuration(s.durationMinutes) }));
  const jourSemaine = new Date().getDay();
  const ferme = salon.openingHours.find((h) => h.dayOfWeek === jourSemaine && !h.isClosed)?.closesAt ?? null;
  const ouvert = ferme ? t('Ouvert jusqu’à {time}', { time: ferme.endsWith(':00') ? `${Number(ferme.slice(0, 2))}h` : ferme.replace(':', 'h') }) : null;
  const today = new Date().toISOString().slice(0, 10);
  const men = salon.genderTarget !== 'women';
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
    // Un reel montre toujours la réservation aboutie : « Rendez-vous confirmé » (13 déc. 2026, demande du propriétaire).
    confirmed: true,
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
    categories: cats.map((c) => categoryLabel(c, getLocale() === 'ar' ? 'ar' : 'fr')),
    rangee: rangee.length ? rangee : services.slice(0, 4),
    instagram: instagram ? instagram.replace(/^@/, '') : null,
    ouvert,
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
  return JSON.stringify([DESIGN, getLocale(), salon.genderTarget, link, instagram ?? '', salon.coverUrl, salon.logoUrl, salon.ratingCount, services]);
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
  const res = ECHELLE * 1.4;
  if (!c) {
    c = document.createElement('canvas');
    c.width = Math.ceil((w + pad * 2) * res);
    c.height = Math.ceil((h + pad * 2) * res);
    const cg = c.getContext('2d')!;
    cg.scale(res, res);
    shadowed(cg, blur, dy, alpha, () => box(cg, pad, pad, w, h, r, fill));
    if (stroke) box(cg, pad, pad, w, h, r, null, stroke, lw);
    cartes.set(key, c);
  }
  g.drawImage(c, x - pad, y - pad, w + pad * 2, h + pad * 2);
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

/* ------------------------------ Le reel « De sa bio Instagram au rendez-vous » ------------------------------ */
/*
 * Maquette validée le 13 déc. 2026 : salondz.com/maquettes/reel-reservation-2/. 23,4 s, repère de la
 * maquette (360 × 640) × 2. 1. sa page Instagram (son logo, sa bio, son lien ; ses publications et ses
 * stories à la une FLOUTÉES : Salon DZ ne lit pas son album, rien n'est inventé), la caméra s'approche de
 * la bio, le doigt touche le lien, on plonge ; 2. sa page Salon DZ dans le navigateur d'Instagram,
 * la catégorie, « Choisir », la fenêtre « Choisir un créneau » ; 3. Quand ? ; 4. Presque fini ;
 * 5. confirmé, l'écran se sépare en couches ; 6. le coupon « Gagnez des réductions… » en 3D et les
 * badges officiels App Store / Google Play. Petit mot + grand mot lettre par lettre au-dessus.
 */
const TAP = { lien: 2950, categorie: 5850, choisir: 6550, creneau: 8600, heure: 11200, google: 13600 };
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
const IG_BLEU = '#0095f6';
const IG_LIEN = '#00376b';
const IG_GRIS = '#efefef';
const LORA = '"Lora", Georgia, serif';
const IOS = '-apple-system, "SF Pro Text", "Helvetica Neue", system-ui, sans-serif';
const ios = (weight: number, size: number) => `${weight} ${size}px ${IOS}`;
const serif = (weight: number, size: number) => `${weight} ${size}px ${LORA}`;
const fitSerif = (g: CanvasRenderingContext2D, text: string, size: number, max: number) => fit(g, text, 500, size, max).replace(SANS, LORA);
const deg = (x: number) => (x * Math.PI) / 180;
const ei = (x: number) => {
  const k = clamp(x);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
};
/** Visible entre `a` et `b` (ms), avec fondu d'entrée et de sortie. */
const fenetre = (ms: number, a: number, b: number, fin = 200) => Math.min(out((ms - a) / 250), 1 - out((ms - (b - fin)) / fin));

/*
 * L'ARRIÈRE-PLAN VIVANT (22 déc. 2026, demande du propriétaire : « juste changer le background, mieux animé, sans
 * rien changer d'autre »). De grandes nappes de couleur qui coulent derrière le téléphone, une teinte par scène, et
 * une onde douce qui part du doigt à chaque toucher. Peint en tout petit puis agrandi : lisse, et presque gratuit.
 */
type Teintes = [string, string, string, string];
/**
 * DEUX VERSIONS (22 déc. 2026, demande du propriétaire : « les hommes ne sont pas trop rose ») : rose clair pour les
 * salons de femmes, bleu nuit pour les salons d'hommes et mixtes, sans aucun rose jusqu'à la fin.
 * L'ouverture « le lien EN BIO » : le fond et ses nappes, la lumière du téléphone, le titre ; `accent` : les offres.
 */
const VERSIONS: Record<'femme' | 'homme', { fond: Teintes; lueur: string[]; texte: string; accent: string }> = {
  femme: { fond: ['253,243,246', '248,176,204', '252,206,170', '206,204,250'], lueur: ['#ffc7a8', '#f9729f', '#c86be0', '#7f8cf5', '#f9a0bd', '#ffc7a8'], texte: INK, accent: '#e0457b' },
  homme: { fond: ['9,15,38', '26,66,168', '16,112,150', '40,56,150'], lueur: ['#d9efff', '#5fb4ff', '#2f6bff', '#3f8cff', '#4fd2f0', '#d9efff'], texte: '#ffffff', accent: '#2f62c8' },
};
const version = (men: boolean) => VERSIONS[men ? 'homme' : 'femme'];
/** [début de la scène (ms), le fond, trois nappes] */
const teintes = (men: boolean): [number, Teintes][] =>
  men
    ? [
        [0, VERSIONS.homme.fond],
        [3300, ['245,249,253', '168,204,238', '206,222,236', '176,218,232']],
        [9200, ['244,248,254', '160,192,246', '170,218,238', '204,216,240']],
        [12400, ['247,249,250', '196,212,226', '232,222,200', '176,206,236']],
        [14400, ['246,252,248', '178,220,184', '176,220,226', '206,226,214']],
        [FIN, ['246,249,253', '170,204,240', '208,220,232', '180,216,236']],
      ]
    : [
        [0, VERSIONS.femme.fond],
        [3300, ['253,247,249', '250,190,212', '252,214,186', '214,214,248']],
        [9200, ['247,248,254', '190,202,250', '246,198,224', '222,212,250']],
        [12400, ['254,250,245', '252,210,170', '250,196,206', '248,228,190']],
        [14400, ['248,252,246', '190,222,176', '250,222,186', '200,226,222']],
        [FIN, ['253,248,249', '250,196,214', '250,214,190', '212,214,248']],
      ];
const melange = (a: string, b: string, k: number) => {
  const y = b.split(',').map(Number);
  return a.split(',').map((v, i) => Math.round(mix(Number(v), y[i]!, k))).join(',');
};
let petitFond: HTMLCanvasElement | null = null;
function fondVivant(g: CanvasRenderingContext2D, ms: number, men: boolean) {
  if (!petitFond) {
    petitFond = document.createElement('canvas');
    petitFond.width = 180;
    petitFond.height = 320;
  }
  const c = petitFond.getContext('2d')!;
  const scenes = teintes(men);
  const i = scenes.filter(([debut]) => ms >= debut).length - 1;
  const k = i > 0 ? ei((ms - scenes[i]![0]) / (i === 1 ? 420 : 900)) : 1;
  const de = scenes[Math.max(0, i - 1)]![1];
  const vers = scenes[i]![1];
  const [fond, ...nappes] = vers.map((v, n) => melange(de[n]!, v, k)) as Teintes;
  c.globalAlpha = 1;
  c.fillStyle = `rgb(${fond})`;
  c.fillRect(0, 0, 180, 320);
  const s = ms / 1000;
  // chaque nappe suit sa propre courbe, sur un tour de 7 à 11 s : le fond ne repasse jamais deux fois pareil
  const places: [number, number, number, number][] = [
    [30 + 62 * Math.sin(s * 0.83), 210 + 74 * Math.cos(s * 0.61), 132, 0.95],
    [152 + 52 * Math.cos(s * 0.71 + 1), 78 + 66 * Math.sin(s * 0.89 + 0.6), 122, 0.9],
    [94 + 80 * Math.sin(s * 0.57 + 2.4), 286 + 46 * Math.cos(s * 0.77 + 1.7), 118, 0.85],
    [70 + 66 * Math.cos(s * 0.66 + 3.6), 24 + 44 * Math.sin(s * 0.93 + 2.2), 92, 0.6],
  ];
  places.forEach(([x, y, r, a], n) => {
    const d = c.createRadialGradient(x, y, 0, x, y, r);
    const col = nappes[n % 3]!;
    d.addColorStop(0, `rgba(${col},${a})`);
    d.addColorStop(0.55, `rgba(${col},${a * 0.45})`);
    d.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = d;
    c.fillRect(0, 0, 180, 320);
  });
  g.save();
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(petitFond, 0, 0, W, H);
  // l'onde qui s'ouvre derrière le téléphone à chaque toucher, et deux fois à la confirmation
  const ondes = [...Object.values(TAP), 14650, 15100];
  ondes.forEach((t0) => {
    const u = (ms - t0) / 1300;
    if (u <= 0 || u >= 1) return;
    const e = out(u);
    if (t0 === TAP.lien) return; // l'ouverture a sa propre lumière (`lueurInstagram`)
    g.globalAlpha = (1 - u) * 0.75;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 5 + 46 * (1 - e);
    g.beginPath();
    g.roundRect(360 - 250 - 330 * e, 820 - 520 - 330 * e, 500 + 660 * e, 1040 + 660 * e, 80 + 220 * e);
    g.stroke();
  });
  g.restore();
}

/*
 * L'OUVERTURE « le lien EN BIO » (22 déc. 2026, demande du propriétaire : « change-la un
 * peu ») : une lumière tourne derrière le téléphone, le suit quand la caméra s'approche,
 * et s'intensifie au toucher du lien. Traits superposés, sans filtre de flou (absent de Safari).
 */
function lueurInstagram(g: CanvasRenderingContext2D, ms: number, cx: number, cy: number, sc: number, men: boolean) {
  const nait = out((ms - 150) / 900);
  if (nait <= 0) return;
  const toucher = clamp((ms - TAP.lien) / 120) * (1 - 0.4 * clamp((ms - TAP.lien - 120) / 400));
  const force = nait * (0.82 + 0.18 * Math.sin(ms / 420) + 0.5 * toucher);
  const angle = ms / 1000 * 1.5 - 1.2;
  let couleur: CanvasGradient;
  if (typeof g.createConicGradient === 'function') couleur = g.createConicGradient(angle, 0, 0);
  else couleur = g.createLinearGradient(-420 * Math.cos(angle), -420 * Math.sin(angle), 420 * Math.cos(angle), 420 * Math.sin(angle));
  const { lueur } = version(men);
  lueur.forEach((c, i) => couleur.addColorStop(i / (lueur.length - 1), c));
  g.save();
  g.translate(cx, cy);
  g.scale(sc, sc);
  g.strokeStyle = couleur;
  const N = 26;
  for (let n = 0; n < N; n += 1) {
    const e = n / (N - 1);
    g.globalAlpha = Math.min(1, 0.052 * force);
    g.lineWidth = 8 + 210 * e * e;
    g.beginPath();
    g.roundRect(-250, -520, 500, 1040, 80);
    g.stroke();
  }
  // le liseré net, au ras du téléphone
  g.globalAlpha = Math.min(1, 0.9 * force);
  g.lineWidth = 7;
  g.beginPath();
  g.roundRect(-251, -521, 502, 1042, 81);
  g.stroke();
  g.restore();
}

/** Petit mot (Poppins) + grand mot (Lora) qui s'écrit lettre par lettre. */
function mots(g: CanvasRenderingContext2D, ms: number, a: number, b: number, petit: string, grand: string, couleur: string) {
  const o = fenetre(ms, a, b);
  if (o <= 0) return;
  const l = ms - a;
  const pe = out(l / 350);
  g.save();
  g.globalAlpha = o * pe;
  line(g, petit, W / 2, 114 + (1 - pe) * 16, f(500, 32), couleur, 'center', W - 60);
  g.restore();
  const font = fitSerif(g, grand, 100, W - 70);
  if (ARABE.test(grand)) {
    const k = out((l - 150) / 450);
    g.save();
    g.globalAlpha = o * k;
    line(g, grand, W / 2, 222 + (1 - k) * 50, font, couleur, 'center', W - 60);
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
      g.translate(x + largeurs[i]! / 2, 222 + (1 - u) * 52);
      g.scale(0.7 + 0.3 * u, 0.7 + 0.3 * u);
      line(g, c, 0, 0, font, couleur, 'center');
      g.restore();
    }
    x += largeurs[i]!;
  });
}

/** Texte en capitales espacées (« S A L O N  D Z »). */
function espace(g: CanvasRenderingContext2D, text: string, x: number, y: number, font: string, color: string, pas: number) {
  g.font = font;
  g.fillStyle = color;
  g.textAlign = 'left';
  let cx = x;
  for (const c of text) {
    g.fillText(c, cx, y);
    cx += g.measureText(c).width + pas;
  }
}

/** Le « G » de Google en quatre arcs, aux couleurs de la marque. */
function logoGoogle(g: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  const arcs: [number, number, string][] = [
    [0, 0.25, '#4285F4'],
    [0.25, 0.75, '#34A853'],
    [0.75, 1.15, '#FBBC05'],
    [1.15, 1.72, '#EA4335'],
  ];
  g.save();
  g.lineWidth = r * 0.42;
  for (const [a, b, c] of arcs) {
    g.strokeStyle = c;
    g.beginPath();
    g.arc(cx, cy, r * 0.78, a * Math.PI, b * Math.PI);
    g.stroke();
  }
  g.fillStyle = '#4285F4';
  g.fillRect(cx, cy - r * 0.2, r * 0.98, r * 0.4);
  g.restore();
}

/* ---------- les écrans du téléphone (repère 390 × 833) ---------- */

/** Barre d'état du téléphone : l'heure, le réseau, la batterie. */
function barreEtat(g: CanvasRenderingContext2D) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 390, 48);
  line(g, '9:41', 36, 34, ios(600, 15), '#000');
  line(g, '5G', 318, 34, ios(600, 13), '#000');
  box(g, 340, 24, 24, 12, 3.5, null, '#111', 1.4);
  box(g, 342.5, 26.5, 16, 7, 1.5, '#111');
}

/** Sa page Instagram. */
function ecranInstagram(g: CanvasRenderingContext2D, d: BioVideoData, ms: number) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 390, 833);
  barreEtat(g);
  // en-tête : retour, compte, menu
  g.strokeStyle = '#000';
  g.lineWidth = 2.3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(27, 64);
  g.lineTo(20, 71);
  g.lineTo(27, 78);
  g.stroke();
  line(g, d.handle, 44, 78, ios(700, 19), '#000', 'left', 270);
  for (const x of [348, 356, 364]) {
    g.beginPath();
    g.arc(x, 71, 2, 0, Math.PI * 2);
    g.fillStyle = '#000';
    g.fill();
  }
  // le rond : son logo professionnel, cerclé aux couleurs d'Instagram
  const ring = g.createLinearGradient(16, 198, 108, 106);
  ['#feda75', '#fa7e1e', '#d62976', '#962fbf', '#4f5bd5'].forEach((c, i) => ring.addColorStop(i / 4, c));
  g.fillStyle = ring;
  g.beginPath();
  g.arc(62, 152, 46, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(62, 152, 42.5, 0, Math.PI * 2);
  g.fill();
  avatar(g, d, 62, 152, 39.5);
  line(g, d.salon, 126, 158, ios(600, 16), '#000', 'left', 250);
  // sa bio : ses métiers et sa ville (Salon DZ), puis son lien
  line(g, d.job, 16, 227, ios(400, 14.5), '#000', 'left', 358);
  line(g, d.city, 16, 247, ios(400, 14.5), '#000', 'left', 358);
  const lien = shortLink(d.link);
  g.font = ios(600, 14.5);
  const lw = g.measureText(lien).width;
  if (ms > TAP.lien - 100 && ms < TAP.lien + 350) box(g, 10, 256, lw + 34, 24, 6, 'rgba(0,55,107,0.12)');
  chain(g, 25, 268, IG_LIEN);
  line(g, lien, 38, 274, ios(600, 14.5), IG_LIEN, 'left', 340);
  // boutons
  box(g, 16, 300, 172, 34, 9, IG_BLEU);
  line(g, t('Suivre'), 102, 322, ios(600, 14), '#ffffff', 'center');
  box(g, 196, 300, 136, 34, 9, IG_GRIS);
  line(g, t('Message'), 264, 322, ios(600, 14), '#000', 'center');
  box(g, 340, 300, 34, 34, 9, IG_GRIS);
  line(g, '+', 357, 324, ios(500, 18), '#000', 'center');
  // stories à la une et publications : floutées (jamais de photo inventée)
  for (let i = 0; i < 5; i += 1) {
    g.strokeStyle = '#dbdbdb';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(49 + i * 78, 385, 33, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#ececee';
    g.beginPath();
    g.arc(49 + i * 78, 385, 29, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = IG_GRIS;
  g.fillRect(0, 501, 390, 1);
  g.fillStyle = '#000';
  g.fillRect(0, 499, 130, 1.5);
  for (const [x, k] of [
    [65, 0],
    [195, 1],
    [325, 2],
  ] as const) {
    g.strokeStyle = k ? '#8e8e8e' : '#000';
    g.lineWidth = 1.6;
    if (k === 0) {
      g.strokeRect(x - 9, 471, 18, 18);
      g.beginPath();
      g.moveTo(x - 3, 471);
      g.lineTo(x - 3, 489);
      g.moveTo(x + 3, 471);
      g.lineTo(x + 3, 489);
      g.moveTo(x - 9, 477);
      g.lineTo(x + 9, 477);
      g.moveTo(x - 9, 483);
      g.lineTo(x + 9, 483);
      g.stroke();
    } else box(g, x - 9, 471, 18, 18, 5, null, '#8e8e8e', 1.6);
  }
  for (let i = 0; i < 9; i += 1) {
    g.fillStyle = `rgba(226,226,230,${0.55 + (i % 4) * 0.1})`;
    g.fillRect((i % 3) * 130.5, 503 + Math.floor(i / 3) * 173, 129, 172);
  }
  g.fillStyle = '#ffffff';
  g.fillRect(0, 785, 390, 48);
  g.fillStyle = IG_GRIS;
  g.fillRect(0, 785, 390, 1);
  [39, 117, 195, 273].forEach((x) => box(g, x - 12, 797, 24, 24, 7, null, '#000', 2));
  avatar(g, d, 351, 809, 12);
  // la caméra s'approche : tout s'efface sauf la bio et le lien
  const focus = ei((ms - 1500) / 800) * (1 - out((ms - 3100) / 300));
  if (focus > 0) {
    g.fillStyle = `rgba(255,255,255,${focus * 0.78})`;
    g.fillRect(0, 0, 390, 202);
    g.fillRect(0, 290, 390, 543);
  }
}

/** Le navigateur d'Instagram : fermer, le salon et « salondz.com », menu. */
function navigateur(g: CanvasRenderingContext2D, d: BioVideoData) {
  barreEtat(g);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 48, 390, 46);
  g.fillStyle = IG_GRIS;
  g.fillRect(0, 93, 390, 1);
  g.strokeStyle = '#000';
  g.lineWidth = 2;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(17, 63);
  g.lineTo(31, 77);
  g.moveTo(31, 63);
  g.lineTo(17, 77);
  g.stroke();
  line(g, d.salon, 195, 70, ios(600, 15), '#000', 'center', 260);
  line(g, 'salondz.com', 195, 86, ios(400, 11.5), '#737373', 'center');
  for (const x of [358, 366, 374]) {
    g.beginPath();
    g.arc(x, 71, 2, 0, Math.PI * 2);
    g.fillStyle = '#000';
    g.fill();
  }
}

/** L'en-tête de Salon DZ (menu, logo, compte), en haut de `y`. */
function enTete(g: CanvasRenderingContext2D, y: number) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, y, 390, 57);
  g.fillStyle = TRAIT;
  g.fillRect(0, y + 56, 390, 1);
  g.fillStyle = INK;
  for (const dy of [21, 27, 33]) g.fillRect(20, y + dy, 17, 2);
  dessinerNom(g, 9, 195, y + 23, INK);
  box(g, 326, y + 8, 48, 40, 10, BOUTON);
}

const Y0 = 94;
const RANGEE = 696;
const DEFILE = 430;

/** Une ligne de prestation (nom, prix · durée, « Choisir »), en haut de `y`. */
function lignePrestation(g: CanvasRenderingContext2D, s: { name: string; price: string; meta: string }, y: number, choisi: boolean) {
  if (choisi) {
    g.fillStyle = '#f7f7f9';
    g.fillRect(0, y, 390, 80);
  }
  g.fillStyle = TRAIT;
  g.fillRect(16, y, 358, 1);
  line(g, s.name, 16, y + 34, f(400, 15), INK, 'left', 250);
  const wp = line(g, s.price, 16, y + 60, f(400, 14.5), INK);
  line(g, ` · ${s.meta}`, 16 + wp, y + 60, f(400, 14.5), SOUS);
  g.font = f(600, 14);
  const bw = g.measureText(t('Choisir')).width + 26;
  box(g, 374 - bw, y + 22, bw, 32, 9, BOUTON);
  line(g, t('Choisir'), 374 - bw / 2, y + 43, f(600, 14), '#ffffff', 'center');
}

/** Un créneau horaire (gris, ou noir s'il est choisi). */
function creneau(g: CanvasRenderingContext2D, h: string, x: number, y: number, on: boolean) {
  box(g, x, y, 114, 40, 6, on ? BOUTON : GRIS_UI);
  line(g, h, x + 57, y + 26, f(on ? 500 : 400, 14.5), on ? '#ffffff' : INK, 'center');
}

/** La page du salon dans le navigateur d'Instagram ; `defile` en px. */
function ecranSalon(g: CanvasRenderingContext2D, d: BioVideoData, defile: number, ouvert: boolean, choisi: boolean) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 390, 833);
  g.save();
  g.translate(0, -defile);
  enTete(g, Y0);
  ([t('Prendre RDV'), t('Avis'), t('À-propos')] as const).forEach((s, i) => line(g, s, 65 + i * 130, Y0 + 95, f(i ? 400 : 500, 14.5), i ? SOUS : INK, 'center'));
  g.fillStyle = INK;
  g.fillRect(0, Y0 + 113, 130, 4);
  picture(g, d.cover, 0, Y0 + 117, 390, 170);
  line(g, d.salon, 16, Y0 + 338, f(600, 24), INK, 'left', 358);
  const wa = line(g, d.address, 34, Y0 + 372, f(400, 14), SOUS, 'left', 330);
  g.fillStyle = SOUS;
  g.fillRect(34, Y0 + 375, wa, 1);
  g.strokeStyle = SOUS;
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(23, Y0 + 365, 4.5, 0, Math.PI * 2);
  g.stroke();
  let x = 16;
  if (d.rating) {
    star(g, 23, Y0 + 395, 7, SOUS);
    x = 36 + line(g, `${d.rating}`, 36, Y0 + 400, f(400, 14), SOUS) + 6;
  }
  if (d.ouvert) line(g, `${d.rating ? '· ' : ''}${d.ouvert}`, x, Y0 + 400, f(500, 14), OK_ENCRE, 'left', 380 - x);
  if (d.instagram) {
    g.font = f(600, 14.5);
    const w = Math.max(140, g.measureText(`@${d.instagram}`).width) + 76;
    box(g, 16, Y0 + 420, w, 50, 25, '#ffffff', TRAIT, 1);
    const ig = g.createLinearGradient(30, Y0 + 456, 52, Y0 + 434);
    ['#feda75', '#fa7e1e', '#d62976', '#4f5bd5'].forEach((c, i) => ig.addColorStop(i / 3, c));
    box(g, 30, Y0 + 434, 22, 22, 7, null, ig as unknown as string, 2);
    line(g, t('Instagram'), 64, Y0 + 440, f(400, 11.5), SOUS);
    line(g, `@${d.instagram}`, 64, Y0 + 459, f(600, 14.5), INK, 'left', w - 76);
  }
  line(g, t('Choix de la prestation'), 16, Y0 + 522, f(500, 19), INK);
  const categorie = (y: number, nom: string, ouvre: boolean) => {
    g.fillStyle = TRAIT;
    g.fillRect(0, y, 390, 1);
    line(g, nom, 16, y + 34, f(400, 16), INK, 'left', 320);
    g.strokeStyle = INK;
    g.lineWidth = 1.6;
    g.beginPath();
    if (ouvre) {
      g.moveTo(363, y + 32);
      g.lineTo(368, y + 26);
      g.lineTo(373, y + 32);
    } else {
      g.moveTo(363, y + 25);
      g.lineTo(368, y + 31);
      g.lineTo(373, y + 25);
    }
    g.stroke();
  };
  categorie(Y0 + 546, d.categories[0] ?? t('Prestations'), ouvert);
  if (ouvert) {
    d.rangee.forEach((s, i) => lignePrestation(g, s, RANGEE + i * 80, choisi && i === 0));
  } else {
    d.categories.slice(1, 3).forEach((c, i) => categorie(RANGEE + i * 56, c, false));
  }
  g.restore();
  navigateur(g, d);
}

/** La fenêtre « Choisir un créneau » qui monte (`u` de 0 à 1). */
function feuille(g: CanvasRenderingContext2D, d: BioVideoData, u: number, appui: boolean) {
  g.fillStyle = `rgba(0,0,0,${0.35 * u})`;
  g.fillRect(0, 0, 390, 833);
  const y = 833 - 330 * u;
  box(g, 0, y, 390, 360, 24, '#fafafa');
  box(g, 175, y + 14, 40, 4, 2, '#d6d6d9');
  line(g, d.picked.name, 20, y + 62, f(600, 17), INK, 'left', 330);
  line(g, `${d.picked.price} · ${d.picked.meta}`, 20, y + 88, f(400, 14.5), SOUS, 'left', 350);
  line(g, `${t('Total')} · ${d.picked.meta}`, 20, y + 162, f(400, 14), SOUS);
  line(g, d.picked.price, 370, y + 162, f(600, 17), INK, 'right');
  g.save();
  if (appui) {
    g.translate(195, y + 213);
    g.scale(0.96, 0.96);
    g.translate(-195, -y - 213);
  }
  box(g, 20, y + 188, 350, 50, 12, BOUTON);
  const txt = t('Choisir un créneau');
  g.font = f(600, 16.5);
  const tw = g.measureText(txt).width;
  const x0 = 195 - (tw + 28) / 2;
  g.strokeStyle = '#ffffff';
  g.lineWidth = 1.8;
  box(g, x0, y + 205, 17, 15, 4, null, '#ffffff', 1.8);
  g.beginPath();
  g.moveTo(x0, y + 211);
  g.lineTo(x0 + 17, y + 211);
  g.stroke();
  line(g, txt, x0 + 28, y + 219, f(600, 16.5), '#ffffff');
  g.restore();
}

/** Le récapitulatif (salon, prestation, prix ; la date si `date`). */
function carteRecap(g: CanvasRenderingContext2D, d: BioVideoData, y: number, date: boolean, lien: string | null, modifier = true) {
  box(g, 16, y, 358, date ? 176 : 150, 16, '#ffffff', TRAIT, 1);
  line(g, d.salon, 32, y + 32, serif(400, 17), INK, 'left', 326);
  g.fillStyle = TRAIT;
  g.fillRect(32, y + 48, 326, 1);
  line(g, d.picked.name, 32, y + 78, f(400, 15), INK, 'left', 200);
  line(g, d.picked.meta, 32, y + 97, f(400, 13.5), SOUS);
  line(g, d.picked.price, 358, y + 78, f(500, 15), INK, 'right');
  if (date) {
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
    const wl = line(g, lien, 32, y + 132, f(400, 14.5), INK);
    g.fillStyle = INK;
    g.fillRect(32, y + 136, wl, 1);
  }
}

/** « Quand ? » : le récapitulatif, les jours, puis les heures libres. */
function ecranQuand(g: CanvasRenderingContext2D, d: BioVideoData, ms: number) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 390, 833);
  navigateur(g, d);
  enTete(g, Y0);
  line(g, t('Quand ?'), 16, Y0 + 102, f(600, 25), INK);
  carteRecap(g, d, Y0 + 124, false, t('Changer de prestation'));
  d.chips.forEach((c, i) => {
    const x = 16 + i * 66;
    const on = i === 0;
    if (on) shadowed(g, 16, 8, 0.35, () => box(g, x, Y0 + 290, 57, 73, 12, BOUTON));
    else box(g, x, Y0 + 290, 57, 73, 12, '#ffffff', TRAIT, 1);
    line(g, c.d, x + 28.5, Y0 + 311, f(400, 12), on ? '#d8d8dc' : SOUS, 'center', 54);
    line(g, c.n, x + 28.5, Y0 + 335, f(600, 19), on ? '#ffffff' : INK, 'center');
    line(g, c.m, x + 28.5, Y0 + 353, f(400, 12), on ? '#d8d8dc' : SOUS, 'center', 54);
  });
  d.hours.forEach((h, i) => {
    const k = out((ms - 9750 - i * 60) / 300);
    if (k <= 0) return;
    const x = 16 + (i % 3) * 122;
    const y = Y0 + 388 + Math.floor(i / 3) * 48 + (1 - k) * 12;
    const on = ms >= TAP.heure && i === d.hourIndex;
    g.save();
    g.globalAlpha = k;
    creneau(g, h, x, y, on);
    g.restore();
  });
}

/** « Presque fini » : le récapitulatif daté, puis Google, compte, connexion. */
function ecranFini(g: CanvasRenderingContext2D, d: BioVideoData, ms: number) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 390, 833);
  navigateur(g, d);
  enTete(g, Y0);
  line(g, t('Presque fini'), 16, Y0 + 102, f(600, 25), INK);
  carteRecap(g, d, Y0 + 124, true, null);
  g.save();
  if (Math.abs(ms - TAP.google) < 100) {
    g.translate(195, Y0 + 368);
    g.scale(0.97, 0.97);
    g.translate(-195, -Y0 - 368);
  }
  box(g, 32, Y0 + 340, 326, 56, 12, '#ffffff', TRAIT, 1);
  const txt = t('Continuer avec Google');
  g.font = f(500, 16);
  const w = g.measureText(txt).width + 30;
  logoGoogle(g, 195 - w / 2 + 10, Y0 + 368, 10);
  line(g, txt, 195 - w / 2 + 30, Y0 + 374, f(500, 16), INK);
  g.restore();
  box(g, 32, Y0 + 412, 326, 56, 12, '#ffffff', TRAIT, 1);
  line(g, t('Créer mon compte'), 195, Y0 + 446, f(500, 16), INK, 'center');
  box(g, 32, Y0 + 484, 326, 56, 12, BOUTON);
  line(g, t('Se connecter'), 195, Y0 + 518, f(600, 16), '#ffffff', 'center');
}

/** La confirmation : fond seul (les blocs sont dessinés en couches par `couchesOk`). */
function ecranOkFond(g: CanvasRenderingContext2D, d: BioVideoData) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 390, 833);
  navigateur(g, d);
  enTete(g, Y0);
}

/** Les blocs de la confirmation ; `eclat` (0 → 1) les détache de l'écran, chacun à sa profondeur. */
function couchesOk(g: CanvasRenderingContext2D, d: BioVideoData, ms: number, eclat: number) {
  const couche = (cx: number, cy: number, z: number, draw: () => void) => {
    const k = z * eclat;
    g.save();
    // chaque bloc s'avance vers nous, sans se décaler : tout reste aligné
    g.translate(cx, cy);
    g.scale(1 + k / 2400, 1 + k / 2400);
    g.translate(-cx, -cy);
    draw();
    g.restore();
  };
  // la coche (ou l'horloge d'une demande), ses ondes
  couche(195, Y0 + 130, 120, () => {
    const w = clamp((ms - 14650) / 1200);
    for (const dl of [0, 0.35]) {
      const u = clamp(w - dl);
      if (u > 0 && u < 1) {
        g.save();
        g.globalAlpha = (1 - u) * 0.6;
        g.strokeStyle = d.confirmed ? '#5f8a4e' : '#d39a4a';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(195, Y0 + 130, 40 + u * 50, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
    }
    const s = 0.6 + 0.4 * back((ms - 14550) / 500);
    g.save();
    g.translate(195, Y0 + 130);
    g.scale(s, s);
    g.fillStyle = d.confirmed ? OK_FOND : ATTENTE_FOND;
    g.beginPath();
    g.arc(0, 0, 40, 0, Math.PI * 2);
    g.fill();
    const k = out((ms - 14750) / 500);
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
  });
  couche(195, Y0 + 218, 80, () => line(g, d.confirmed ? t('Rendez-vous confirmé') : t('Demande envoyée'), 195, Y0 + 226, f(600, 24), INK, 'center', 360));
  couche(195, Y0 + 340, 55, () => {
    if (eclat > 0) shadowed(g, 50 * eclat, 30 * eclat, 0.3, () => box(g, 16, Y0 + 252, 358, 176, 16, '#ffffff'));
    carteRecap(g, d, Y0 + 252, true, null, false);
  });
  couche(195, Y0 + 490, 95, () => {
    shadowed(g, 30 * eclat, 20 * eclat, 0.35, () => box(g, 16, Y0 + 466, 171, 48, 12, BOUTON));
    line(g, t('Mon rendez-vous'), 101.5, Y0 + 496, f(500, 15), '#ffffff', 'center', 160);
    box(g, 203, Y0 + 466, 171, 48, 12, '#ffffff', TRAIT, 1);
    line(g, t('Itinéraire'), 288.5, Y0 + 496, f(500, 15), INK, 'center', 160);
  });
}

/**
 * Le téléphone : centre (cx, cy), rotations en degrés. L'écran est dessiné en vectoriel dans sa propre image
 * À LA RÉSOLUTION OÙ IL SERA VU (taille du fichier × zoom de la caméra), puis posé d'un coup : toujours net.
 */
const ECRAN_K = 476 / 390;
let ecranCache: HTMLCanvasElement | null = null;
function telephone(g: CanvasRenderingContext2D, cx: number, cy: number, ry: number, rx: number, rz: number, s: number, alpha: number, ecran: (e: CanvasRenderingContext2D) => void, dessus: () => void) {
  if (alpha <= 0) return;
  const res = ECHELLE * Math.min(3, Math.max(1, Math.ceil(s * 4) / 4));
  const w = Math.round(476 * res);
  const h = Math.round(1016 * res);
  if (!ecranCache || ecranCache.width !== w || ecranCache.height !== h) {
    ecranCache = document.createElement('canvas');
    ecranCache.width = w;
    ecranCache.height = h;
  }
  const e = ecranCache.getContext('2d')!;
  e.setTransform(1, 0, 0, 1, 0, 0);
  e.globalAlpha = 1;
  e.textBaseline = 'alphabetic';
  e.fillStyle = '#ffffff';
  e.fillRect(0, 0, w, h);
  e.scale(ECRAN_K * res, ECRAN_K * res);
  ecran(e);
  g.save();
  g.globalAlpha = alpha;
  tilt(g, cx, cy, deg(ry), deg(rx), s, () => {
    g.rotate(deg(rz));
    carteOmbree(g, -250, -520, 500, 1040, 80, '#0e0e10', 70, 50, 0.4);
    g.save();
    g.beginPath();
    g.roundRect(-238, -508, 476, 1016, 68);
    g.clip();
    g.drawImage(ecranCache!, -238, -508, 476, 1016);
    g.restore();
    box(g, -74, -480, 148, 40, 20, '#0e0e10');
    g.save();
    g.translate(-238, -508);
    g.scale(ECRAN_K, ECRAN_K);
    dessus();
    g.restore();
  });
  g.restore();
}

/**
 * Un élément de l'interface qui sort de l'écran EN 3D : il est REDESSINÉ en vectoriel (jamais une découpe
 * agrandie), s'avance, pivote légèrement, et montre son épaisseur (tranche) et son ombre portée.
 * `dessin` trace l'élément à sa place, au repère de l'écran (390 × 833).
 */
function soulever(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, lift: number, zoom: number, dessin: () => void) {
  if (lift <= 0) return;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const ep = 7 * lift;
  g.save();
  g.translate(cx + lift * 10, cy - lift * 6);
  g.scale(1 + lift * zoom, 1 + lift * zoom);
  // léger pivot : le bord droit s'avance vers nous
  g.transform(1, -0.05 * lift, 0.04 * lift, 1, 0, 0);
  // l'ombre portée au sol
  shadowed(g, 28 * lift, 22 * lift, 0.32, () => box(g, -w / 2, -h / 2 + ep, w, h, r, '#ffffff'));
  // la tranche : l'épaisseur de l'élément
  for (let i = Math.ceil(ep); i > 0; i -= 1) box(g, -w / 2, -h / 2 + i, w, h, r, i > ep - 1.5 ? '#c9c9cf' : '#dcdce1');
  // le dessus : l'élément lui-même, net
  g.beginPath();
  g.roundRect(-w / 2, -h / 2, w, h, r);
  g.fillStyle = '#ffffff';
  g.fill();
  g.save();
  g.clip();
  g.translate(-cx, -cy);
  dessin();
  g.restore();
  // un fin liseré de lumière sur le bord haut
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(-w / 2 + r, -h / 2 + 0.5);
  g.lineTo(w / 2 - r, -h / 2 + 0.5);
  g.stroke();
  g.restore();
}

/* ---------- le final : « Téléchargez l'application SALON DZ » (13 déc. 2026, d'après le visuel validé ----------
   /maquettes/pub-appli/) : le titre, l'iPhone en gros plan avec l'icône SALON DZ parmi les applications connues, et
   les « % », les promos et la carte de fidélité qui TOMBENT en 3D et rentrent dans l'icône (« c'est dans l'appli »),
   puis les badges officiels. Dessiné au repère du visuel (1080 × 1920), ramené au repère de la vidéo. */

const S_LOGO = new Path2D('M231 0H79A55 48.4 0 0 0 24 48.4A55 48.4 0 0 0 79 96.8H220A44.8 44.5 0 0 1 264.8 141.3A44.8 44.5 0 0 1 220 185.8H0L25.2 211H220A76 67.9 0 0 0 296 143.1A76 67.9 0 0 0 220 75.2H79A29.8 28 0 0 1 49.2 47.2A29.8 28 0 0 1 79 19.2H240.5L243 12Z');
const POMME = new Path2D('M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.72-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.87-.76-1.47.02-2.83.86-3.59 2.18-1.53 2.66-.39 6.59 1.1 8.75.73 1.05 1.6 2.24 2.73 2.2 1.1-.05 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.13.84-1.22 1.18-2.4 1.2-2.46-.03-.01-2.3-.88-2.33-3.5zM14.2 6.13c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.54 1.31-.56.64-1.05 1.68-.92 2.67.97.08 1.96-.49 2.56-1.22z');
const JOUER_P = (
  [
    ['M3.6 1.8 13.4 12 3.6 22.2c-.35-.2-.6-.6-.6-1.1V2.9c0-.5.25-.9.6-1.1Z', '#00d7fe'],
    ['M16.9 8.5 13.4 12 3.6 1.8c.3-.2.75-.2 1.15.02L16.9 8.5Z', '#00f076'],
    ['m16.9 15.5-12.15 6.68c-.4.22-.85.22-1.15.02L13.4 12l3.5 3.5Z', '#ff3a44'],
    ['m20.4 10.4-3.5-1.9L13.4 12l3.5 3.5 3.5-1.9c.95-.53.95-1.67 0-2.2Z', '#ffd500'],
  ] as const
).map(([p, c]) => [new Path2D(p), c] as const);
const P_IG = new Path2D(INSTAGRAM_PATH);
const P_WA = new Path2D(WHATSAPP_PATH);
const P_TT = new Path2D(TIKTOK_PATH);
const P_SC = new Path2D(SNAPCHAT_PATH);

/** Début du final, et instant où chaque élément rentre dans l'icône (ms). */
const FIN = 18600;
const CHUTES = [20600, 21200, 21800, 22400, 23000, 23600];
const CHUTE_MS = 1150;
/** Centre de l'icône SALON DZ sur l'écran d'accueil du téléphone posé (repère 1080 × 1920). */
const ICONE = { x: 724, y: 1382 };
const R1080 = 720 / 1080;

/** Une icône d'application (176 px, arrondi iOS), coin haut-gauche en (x, y). */
function iconeApp(g: CanvasRenderingContext2D, x: number, y: number, k: string) {
  g.save();
  g.translate(x, y);
  g.beginPath();
  g.roundRect(0, 0, 176, 176, 40);
  g.clip();
  const glyphe = (p: Path2D, taille: number, couleur: string) => {
    g.save();
    g.translate(88 - taille / 2, 88 - taille / 2);
    g.scale(taille / 24, taille / 24);
    g.fillStyle = couleur;
    g.fill(p);
    g.restore();
  };
  if (k === 'salondz') {
    g.fillStyle = NOIR;
    g.fillRect(0, 0, 176, 176);
    g.save();
    g.translate(88 - 49, 88 - 34.5);
    g.scale(98 / 300, 98 / 300);
    g.fillStyle = '#ffffff';
    g.fill(S_LOGO);
    g.restore();
  } else if (k === 'instagram') {
    const d = g.createLinearGradient(0, 176, 176, 0);
    INSTAGRAM_GRADIENT.forEach((s) => d.addColorStop(s.offset, s.color));
    g.fillStyle = d;
    g.fillRect(0, 0, 176, 176);
    glyphe(P_IG, 108, '#ffffff');
  } else if (k === 'tiktok') {
    g.fillStyle = '#000000';
    g.fillRect(0, 0, 176, 176);
    for (const [c, o] of [
      [TIKTOK_CYAN, TIKTOK_CYAN_OFFSET],
      [TIKTOK_RED, TIKTOK_RED_OFFSET],
      ['#ffffff', { x: 0, y: 0 }],
    ] as const) {
      g.save();
      g.translate((o.x * 100) / 24, (o.y * 100) / 24);
      glyphe(P_TT, 100, c);
      g.restore();
    }
  } else if (k === 'chrome') {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 176, 176);
    const c = 88;
    const r = 64;
    for (const [a0, a1, col] of [
      [-150, -30, '#ea4335'],
      [-30, 90, '#fbbc04'],
      [90, 210, '#34a853'],
    ] as const) {
      g.beginPath();
      g.moveTo(c, c);
      g.arc(c, c, r, deg(a0), deg(a1));
      g.closePath();
      g.fillStyle = col;
      g.fill();
    }
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(c, c, 27, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#4285f4';
    g.beginPath();
    g.arc(c, c, 21, 0, Math.PI * 2);
    g.fill();
  } else if (k === 'whatsapp') {
    g.fillStyle = WHATSAPP_COLOR;
    g.fillRect(0, 0, 176, 176);
    glyphe(P_WA, 112, '#ffffff');
  } else {
    g.fillStyle = SNAPCHAT_COLOR;
    g.fillRect(0, 0, 176, 176);
    g.save();
    g.translate(88 - 60, 88 - 60);
    g.scale(120 / 24, 120 / 24);
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#111214';
    g.lineWidth = 1;
    g.fill(P_SC);
    g.stroke(P_SC);
    g.restore();
  }
  g.restore();
}

/** Le gros plan de l'iPhone, son écran d'accueil ; `pouls` fait battre l'icône SALON DZ. */
function iphoneAccueil(g: CanvasRenderingContext2D, pouls: number) {
  const corps = g.createLinearGradient(0, 0, 980, 1980);
  corps.addColorStop(0, '#3b3b40');
  corps.addColorStop(0.4, '#121214');
  corps.addColorStop(1, '#26262a');
  shadowed(g, 120, 60, 0.45, () => box(g, 0, 0, 980, 1980, 150, '#121214'));
  box(g, 0, 0, 980, 1980, 150, corps as unknown as string, '#55555c', 3);
  for (const [y, h] of [
    [330, 120],
    [490, 200],
    [720, 200],
  ] as const)
    box(g, -10, y, 12, h, 6, '#2b2b2f');
  g.save();
  g.beginPath();
  g.roundRect(26, 26, 928, 1928, 126);
  g.clip();
  const fond = g.createRadialGradient(120, 26, 0, 120, 26, 1500);
  fond.addColorStop(0, '#4a3240');
  fond.addColorStop(0.55, '#16121a');
  fond.addColorStop(1, '#0b0b0e');
  g.fillStyle = fond;
  g.fillRect(26, 26, 928, 1928);
  line(g, '9:41', 96, 186, ios(600, 104), '#ffffff');
  [
    ['salondz', 'Salon DZ'],
    ['instagram', 'Instagram'],
    ['tiktok', 'TikTok'],
    ['chrome', 'Chrome'],
    ['whatsapp', 'WhatsApp'],
    ['snapchat', 'Snapchat'],
  ].forEach(([k, nom], i) => {
    const x = 96 + (i % 3) * 236;
    const y = 296 + Math.floor(i / 3) * 270;
    g.save();
    if (k === 'salondz') {
      const s = 1.08 + pouls * 0.12;
      g.translate(x + 88, y + 88);
      g.scale(s, s);
      g.translate(-x - 88, -y - 88);
      shadowed(g, 34, 26, 0.6, () => box(g, x, y, 176, 176, 40, NOIR));
    }
    iconeApp(g, x, y, k!);
    g.restore();
    line(g, nom!, x + 88, y + 176 + 46, ios(500, 28), '#ffffff', 'center');
  });
  g.restore();
}

/* ---------- les offres qui tombent dans l'application : minimalistes et très dessinées (13 déc. 2026) ----------
   Aplats blancs ou encre, UNE couleur d'accent (le rose de l'espace clientes), grands chiffres en Lora,
   petites étiquettes en capitales espacées, ombre douce. Aucun relief, aucun dégradé, aucun emoji. Repère 1080. */

let ACCENT = VERSIONS.femme.accent;

/** Petite étiquette en capitales espacées. */
function etiquette(g: CanvasRenderingContext2D, txt: string, x: number, y: number, couleur: string, align: 'left' | 'center' = 'center') {
  g.font = f(600, 19);
  let w = 0;
  for (const c of txt) w += g.measureText(c).width + 5;
  espace(g, txt, align === 'center' ? x - (w - 5) / 2 : x, y, f(600, 19), couleur, 5);
}

/** Ce qui tombe dans l'icône : de VRAIS avantages (22 déc. 2026 ; avant : « -25 % », « BIENVENUE10 »… qui n'existaient pas). */
function objetOffre(g: CanvasRenderingContext2D, k: number) {
  const carte = (w: number, h: number, fond: string, r = 32) => shadowed(g, 40, 22, 0.16, () => box(g, -w / 2, -h / 2, w, h, r, fond));
  if (k === 0) {
    carte(300, 300, '#ffffff');
    etiquette(g, t('RÉSERVEZ'), 0, -84, SOUS);
    line(g, '24h/24', 0, 34, serif(500, 80), INK, 'center');
    box(g, -34, 74, 68, 4, 2, ACCENT);
  } else if (k === 1) {
    carte(380, 230, NOIR);
    check(g, 0, -44, 58, 1, '#ffffff', 8);
    line(g, t('Sans appeler'), 0, 62, serif(500, 48), '#ffffff', 'center', 340);
  } else if (k === 2) {
    carte(360, 300, '#ffffff');
    line(g, t('Rappel'), 0, 10, serif(500, 88), ACCENT, 'center', 320);
    line(g, t('avant votre rendez-vous'), 0, 72, f(500, 25), SOUS, 'center', 320);
  } else if (k === 3) {
    carte(420, 170, '#ffffff', 85);
    g.strokeStyle = '#d8d8de';
    g.lineWidth = 2.5;
    g.setLineDash([9, 8]);
    box(g, -196, -71, 392, 142, 71, null, '#d8d8de', 2.5);
    g.setLineDash([]);
    etiquette(g, t('EN LIGNE'), 0, -24, SOUS);
    line(g, 'salondz.com', 0, 36, f(600, 42), INK, 'center');
  } else if (k === 4) {
    shadowed(g, 40, 22, 0.2, () => {
      g.fillStyle = ACCENT;
      g.beginPath();
      g.arc(0, 0, 130, 0, Math.PI * 2);
      g.fill();
    });
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, 0, 112, 0, Math.PI * 2);
    g.stroke();
    check(g, 0, 0, 100, 1, '#ffffff', 13);
  } else {
    carte(420, 240, '#ffffff');
    etiquette(g, t('RENDEZ-VOUS'), 0, -66, ACCENT);
    line(g, t('En 3 gestes'), 0, -6, serif(500, 48), INK, 'center', 380);
    for (let i = 0; i < 3; i += 1) {
      g.fillStyle = i < 2 ? INK : ACCENT;
      g.beginPath();
      g.arc(-70 + i * 70, 62, 25, 0, Math.PI * 2);
      g.fill();
      check(g, -70 + i * 70, 62, 20, 1, '#ffffff', 4);
    }
  }
}

/** Badge officiel de boutique (330 × 118, repère 1080). */
function badge(g: CanvasRenderingContext2D, x: number, y: number, apple: boolean) {
  box(g, x, y, apple ? 330 : 368, 118, 24, '#000000', '#a6a6a6', 2);
  g.save();
  if (apple) {
    g.translate(x + 28, y + 31);
    g.scale(56 / 24, 56 / 24);
    g.fillStyle = '#ffffff';
    g.fill(POMME);
  } else {
    g.translate(x + 30, y + 33);
    g.scale(52 / 24, 52 / 24);
    JOUER_P.forEach(([p, c]) => {
      g.fillStyle = c;
      g.fill(p);
    });
  }
  g.restore();
  line(g, apple ? t('Télécharger dans') : t('DISPONIBLE SUR'), x + 106, y + 48, ios(400, 22), '#ffffff', 'left', 240);
  line(g, apple ? 'App Store' : 'Google Play', x + 106, y + 92, ios(600, 42), '#ffffff', 'left', 250);
}

function finalApp(g: CanvasRenderingContext2D, ms: number) {
  const l = ms - FIN;
  g.save();
  g.scale(R1080, R1080);
  // le logo, le titre, la phrase
  const apparait = (a: number, dy: number, draw: () => void) => {
    const k = out((l - a) / 500);
    if (k <= 0) return;
    g.save();
    g.globalAlpha = k;
    g.translate(0, (1 - k) * dy);
    draw();
    g.restore();
  };
  apparait(100, 24, () => {
    box(g, 90, 200, 96, 96, 24, NOIR);
    g.save();
    g.translate(90 + 48 - 27, 200 + 48 - 19);
    g.scale(54 / 300, 54 / 300);
    g.fillStyle = '#ffffff';
    g.fill(S_LOGO);
    g.restore();
    dessinerNom(g, 30, 212 + nomLargeur(30) / 2, 233, INK);
  });
  apparait(250, 36, () => {
    [t('Téléchargez'), t('l’application'), 'SALON DZ'].forEach((s, i) => line(g, s, 90, 422 + i * 104, serif(500, 96), INK, 'left', 900));
  });
  apparait(420, 24, () => {
    lignes(g, t('Réservez votre salon en quelques secondes, sans appeler.'), f(400, 34), 640).forEach((s, i) => line(g, s, 94, 708 + i * 48, f(400, 34), SOUS));
  });
  // les badges officiels, après la pluie d'offres
  [true, false].forEach((apple, i) => {
    const k = back((ms - 23650 - i * 150) / 550);
    if (k <= 0) return;
    g.save();
    g.globalAlpha = clamp(k * 2);
    const x = apple ? 90 : 452;
    g.translate(x, 840 + (1 - k) * 80);
    g.scale(1, Math.cos(deg((1 - clamp(k)) * 60)));
    badge(g, 0, 0, apple);
    g.restore();
  });
  // le trait pointillé qui mène des badges au téléphone, l'avion en papier, l'étoile
  const trace = clamp((ms - 24050) / 800);
  if (trace > 0) {
    g.save();
    g.strokeStyle = 'rgba(47,44,40,0.55)';
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.setLineDash([2, 18]);
    const p = new Path2D('M250 985 C 240 1100 300 1150 360 1132 C 425 1112 405 1048 362 1064 C 320 1080 330 1190 405 1225');
    g.beginPath();
    g.rect(0, 960, 90 + 340 * trace, 300);
    g.clip();
    g.stroke(p);
    g.restore();
    g.setLineDash([]);
    if (trace >= 1) {
      g.save();
      g.globalAlpha = clamp((ms - 24850) / 300);
      g.translate(414, 1224);
      g.rotate(deg(-10));
      g.scale(0.85, 0.85);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(58, -22);
      g.lineTo(40, 34);
      g.lineTo(28, 12);
      g.closePath();
      g.fillStyle = '#ffffff';
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 3.5;
      g.lineJoin = 'round';
      g.stroke();
      g.beginPath();
      g.moveTo(58, -22);
      g.lineTo(28, 12);
      g.stroke();
      g.restore();
    }
  }
  // le téléphone qui se pose, en gros plan, penché
  const pose = back((l - 200) / 900);
  if (pose > 0) {
    // l'icône bat à chaque offre qui rentre dedans
    let pouls = 0;
    CHUTES.forEach((c) => {
      const u = (ms - c) / 280;
      if (u > 0 && u < 1) pouls = Math.max(pouls, Math.sin(Math.PI * u));
    });
    g.save();
    g.translate(470, 1040 + (1 - pose) * 900);
    g.rotate(deg(-11));
    iphoneAccueil(g, pouls);
    g.restore();
    // l'onde de lumière douce autour de l'icône, à chaque offre absorbée
    CHUTES.forEach((c) => {
      const u = (ms - c) / 600;
      if (u <= 0 || u >= 1) return;
      g.save();
      g.globalAlpha = (1 - u) * 0.7;
      g.strokeStyle = '#ffffff';
      g.lineWidth = 6 * (1 - u) + 1;
      g.beginPath();
      g.arc(ICONE.x, ICONE.y, 110 + u * 110, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    });
  }
  // la pluie d'offres : chaque offre tombe, se présente en grand au centre (lisible), puis plonge dans l'icône
  CHUTES.forEach((fin, i) => {
    const u = (ms - (fin - CHUTE_MS)) / CHUTE_MS;
    if (u <= 0 || u >= 1) return;
    const x0 = [820, 600, 900, 700, 560, 860][i]!;
    const xs = 790;
    const ys = 700;
    let x: number;
    let y: number;
    let s: number;
    let rot: number;
    let flip: number;
    if (u < 0.5) {
      const v = back(u / 0.5);
      x = mix(x0, xs, v);
      y = mix(-260, ys, v) + Math.sin((u / 0.5) * Math.PI) * -20;
      s = 0.95;
      rot = mix((i % 2 ? -1 : 1) * 38, (i % 2 ? -1 : 1) * 7, clamp(v));
      flip = 0.86 + 0.14 * Math.cos((u / 0.5) * Math.PI * 2);
    } else {
      const w = ei((u - 0.5) / 0.5);
      x = mix(xs, ICONE.x, w);
      y = mix(ys, ICONE.y, w);
      s = mix(0.95, 0.08, Math.pow(w, 1.6));
      rot = mix((i % 2 ? -1 : 1) * 7, 0, w);
      flip = 1;
    }
    g.save();
    g.globalAlpha = clamp((1 - u) * 8) * clamp(u * 8);
    g.translate(x, y);
    g.rotate(deg(rot));
    g.scale(s * flip, s);
    objetOffre(g, i);
    g.restore();
  });
  g.restore();
}

/** Coupe une phrase en lignes qui tiennent dans `max`. */
function lignes(g: CanvasRenderingContext2D, text: string, font: string, max: number): string[] {
  g.font = font;
  const out2: string[] = [];
  let cur = '';
  for (const w of text.split(' ')) {
    const essai = cur ? `${cur} ${w}` : w;
    if (g.measureText(essai).width > max && cur) {
      out2.push(cur);
      cur = w;
    } else cur = essai;
  }
  if (cur) out2.push(cur);
  return out2;
}

/* ---------- la séquence ---------- */

function sequence(g: CanvasRenderingContext2D, ms: number, d: BioVideoData) {
  const s = ms / 1000;
  // fond : l'ouverture, puis une teinte par scène
  fondVivant(g, ms, d.men);
  ACCENT = version(d.men).accent;
  mots(g, ms, 250, 1750, t('le lien'), t('EN BIO'), version(d.men).texte);
  mots(g, ms, 4100, 9200, t('sa'), t('PAGE'), INK);
  mots(g, ms, 9200, 12400, t('le'), t('CRÉNEAU'), INK);
  mots(g, ms, 12400, 14400, t('presque'), t('FINI'), INK);
  mots(g, ms, 14400, 18700, d.confirmed ? t("c'est") : t('demande'), d.confirmed ? t('RÉSERVÉ') : t('ENVOYÉE'), INK);

  // le téléphone : entrée, flottement, plongée dans le lien, final en couches, sortie
  const inn = back(s / 0.8);
  // Téléphone DROIT et stable (13 déc. 2026, demande du propriétaire) : aucune inclinaison ni balancement,
  // l'écran Salon DZ se lit comme sur un vrai téléphone. Seule la sortie finale le fait pivoter.
  let ry = 0;
  let rx = 0;
  let rz = 0;
  let sc = 0.55 + 0.45 * inn;
  let ty = (1 - inn) * 200;
  let tx = 0;
  const zoom1 = ei((s - 1.5) / 1.0) * (1 - ei((s - 3.05) / 0.45));
  const plonge = s >= 3.05 && s < 3.5 ? ei((s - 3.05) / 0.45) : 0;
  const recul = s >= 3.5 ? 1 - out((s - 3.5) / 0.7) : 0;
  const cam = Math.max(zoom1, plonge, recul);
  sc *= 1 + zoom1 * 0.9 + plonge * 2.5 + recul * 0.9;
  ty += (zoom1 + plonge + recul) * 150;
  tx += (zoom1 + plonge + recul) * 60;
  const eclat = ei((s - 16.1) / 1.3);
  sc *= 1 - eclat * 0.08;
  ty += eclat * -10;
  const part = ei((s - 18.4) / 0.7);
  ry += part * -70;
  tx += part * -260;
  sc *= 1 - part * 0.35;
  rz += part * -8;
  // la caméra s'approche d'un point de la bio (58 % × 46 % du téléphone) pendant Instagram
  const ox = s < 3.5 ? 40 : 0;
  const oy = s < 3.5 ? -42 : 0;
  const cx = 360 + tx * 2 + ox * (1 - sc);
  const cy = 820 + ty * 2 + oy * (1 - sc);

  let ecran: (e: CanvasRenderingContext2D) => void;
  let dessus: () => void = () => undefined;
  if (ms < 3500) {
    ecran = (e) => ecranInstagram(e, d, ms);
    dessus = () => finger(g, 200, 278, ms, TAP.lien);
  } else if (ms < 9200) {
    const defile = ei((ms - 4700) / 900) * DEFILE;
    const ouvert = ms >= TAP.categorie + 100;
    const choisi = ms >= TAP.choisir;
    const uf = ms >= 7450 ? out((ms - 7450) / 450) : 0;
    ecran = (e) => {
      ecranSalon(e, d, defile, ouvert, choisi);
      if (uf > 0) feuille(e, d, uf, Math.abs(ms - TAP.creneau) < 100);
    };
    dessus = () => {
      if (ms < TAP.categorie + 400) finger(g, 200, Y0 + 546 + 28 - DEFILE, ms, TAP.categorie);
      const p = ms > TAP.choisir + 70 && ms < 7400 ? back((ms - TAP.choisir - 70) / 400) * (1 - out((ms - 7150) / 250)) : 0;
      soulever(g, 6, RANGEE - DEFILE, 378, 80, 12, p, 0.16, () => lignePrestation(g, d.rangee[0] ?? d.picked, RANGEE - DEFILE, true));
      finger(g, 340, RANGEE + 38 - DEFILE, ms, TAP.choisir);
      if (ms >= 7450) finger(g, 195, 716, ms, TAP.creneau);
    };
  } else if (ms < 12400) {
    const k = ei((ms - 9200) / 450);
    ecran = (e) => {
      if (k < 1) {
        e.save();
        e.globalAlpha = 1 - k;
        e.translate(0, k * 100);
        ecranSalon(e, d, DEFILE, true, true);
        feuille(e, d, 1, false);
        e.restore();
        e.globalAlpha = 1;
      }
      e.save();
      e.translate((1 - k) * 390, 0);
      ecranQuand(e, d, ms);
      e.restore();
    };
    const hx = 16 + (d.hourIndex % 3) * 122;
    const hy = Y0 + 388 + Math.floor(d.hourIndex / 3) * 48;
    dessus = () => {
      const p = ms > TAP.heure + 100 && ms < 12200 ? back((ms - TAP.heure - 100) / 400) * (1 - out((ms - 11900) / 250)) : 0;
      soulever(g, hx, hy, 114, 40, 6, p, 0.32, () => creneau(g, d.hours[d.hourIndex] ?? d.hour, hx, hy, true));
      finger(g, hx + 57, hy + 20, ms, TAP.heure);
    };
  } else if (ms < 14400) {
    const k = ei((ms - 12400) / 450);
    ecran = (e) => {
      e.save();
      e.translate(-k * 120, 0);
      ecranQuand(e, d, 12000);
      e.restore();
      e.save();
      e.translate((1 - k) * 390, 0);
      ecranFini(e, d, ms);
      e.restore();
      const voile = out((ms - 13850) / 450);
      if (voile > 0) {
        e.fillStyle = `rgba(255,255,255,${voile * 0.92})`;
        e.fillRect(0, 0, 390, 833);
      }
    };
    dessus = () => finger(g, 195, Y0 + 368, ms, TAP.google);
  } else {
    ecran = (e) => ecranOkFond(e, d);
    dessus = () => couchesOk(g, d, ms, eclat);
  }
  if (ms < 3500) lueurInstagram(g, ms, cx, cy, sc, d.men);
  if (part < 1) telephone(g, cx, cy, ry, rx, rz, sc, 1 - part * 0.6, ecran, dessus);
  // le flash blanc de la plongée dans le lien
  const fl = s > 3.2 && s < 3.9 ? Math.min(out((s - 3.2) / 0.2), 1 - out((s - 3.5) / 0.4)) : 0;
  if (fl > 0) {
    g.save();
    g.globalAlpha = fl;
    bg(g, '#ffffff');
    g.restore();
  }
  if (ms >= FIN) finalApp(g, ms);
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
  /** Les offres qui rentrent dans l'icône de l'application (petite goutte cristalline). */
  gouttes?: number[];
};

export function bioSoundCues(_d: BioVideoData): BioSoundCues {
  // Sobre (13 déc. 2026, demande du propriétaire) : des souffles SEULEMENT là où ils servent, la plongée dans
  // le lien et l'arrivée du final ; plus de souffle à chaque changement d'écran ni de montée.
  return {
    pop: 300,
    taps: [TAP.lien, TAP.categorie, TAP.choisir, TAP.creneau, TAP.heure, TAP.google],
    whooshes: [3050, FIN],
    typing: [],
    success: 14750,
    stores: 23700,
    gouttes: CHUTES,
  };
}

/** Plus de voix off : le montage parle par le texte animé (voix possible plus tard). */
export function bioVoiceLines(_d: BioVideoData): VoiceLine[] {
  return [];
}

/* ------------------------------ L'image ------------------------------ */

/** Dessine l'image de la vidéo à l'instant `at` (ms). */
export function drawBioFrame(g: CanvasRenderingContext2D, at: number, d: BioVideoData) {
  const ms = Math.min(Math.max(0, at), BIO_VIDEO_MS);
  g.textBaseline = 'alphabetic';
  g.globalAlpha = 1;
  g.filter = 'none';
  g.save();
  const k = g.canvas.width / W;
  g.scale(k, k);
  sequence(g, ms, d);
  g.restore();
  g.globalAlpha = 1;
}
