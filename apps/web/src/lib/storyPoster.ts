/**
 * L'AFFICHE DE « MA STORY » (14 déc. 2026, demande du propriétaire : « une image et non une vidéo, avec
 * un très beau design »). Une image fixe 1080 × 1920 aux couleurs de Salon DZ : fond clair pêche et
 * lavande, la photo du salon en grande carte, « Places disponibles », le jour en grand (Lora), les heures
 * libres en pastilles nettes, et le lien de réservation en bas. Les zones que recouvre Instagram (haut
 * ≈ 250 px, bas ≈ 300 px) restent sans information essentielle. Sans photo, la mise en page se resserre.
 */
import type { StoryArt } from './storyArt';
import { dessinerNom } from './logo';

const W = 1080;
const H = 1920;
const M = 72;
const INK = '#2f2c28';
const SOUS = '#6a675f';
const TRAIT = '#ececef';
const NOIR = '#141416';
const OK = '#4b6e3d';
const OK_FOND = '#e7eedf';
const LORA = '"Lora", Georgia, serif';
const SANS = '"Poppins", "Cairo", system-ui, sans-serif';
const f = (w: number, s: number, fam = SANS) => `${w} ${s}px ${fam}`;

function boite(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

/** La plus grande taille qui tient dans `max`. */
function ajuste(g: CanvasRenderingContext2D, txt: string, poids: number, taille: number, max: number, fam = SANS): string {
  let px = taille;
  g.font = f(poids, px, fam);
  while (px > 22 && g.measureText(txt).width > max) {
    px -= 2;
    g.font = f(poids, px, fam);
  }
  return g.font;
}

function ombre(g: CanvasRenderingContext2D, flou: number, dy: number, a: number, dessin: () => void) {
  g.save();
  g.shadowColor = `rgba(40,30,40,${a})`;
  g.shadowBlur = flou;
  g.shadowOffsetY = dy;
  dessin();
  g.restore();
}

function coche(g: CanvasRenderingContext2D, cx: number, cy: number, s: number, couleur: string) {
  g.save();
  g.strokeStyle = couleur;
  g.lineWidth = s * 0.16;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(cx - s * 0.32, cy + s * 0.02);
  g.lineTo(cx - s * 0.08, cy + s * 0.26);
  g.lineTo(cx + s * 0.34, cy - s * 0.24);
  g.stroke();
  g.restore();
}

/** Le rond du salon : son logo, sinon ses initiales. */
function rond(g: CanvasRenderingContext2D, a: StoryArt, cx: number, cy: number, r: number) {
  g.save();
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fillStyle = NOIR;
  g.fill();
  g.clip();
  if (a.logo) {
    const k = Math.max((r * 2) / a.logo.width, (r * 2) / a.logo.height);
    g.drawImage(a.logo, cx - (a.logo.width * k) / 2, cy - (a.logo.height * k) / 2, a.logo.width * k, a.logo.height * k);
  } else {
    const ini = a.salon
      .split(/\s+/)
      .slice(0, 2)
      .map((m) => m[0] ?? '')
      .join('')
      .toUpperCase();
    g.fillStyle = '#fff';
    g.font = f(600, r * 0.8);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(ini, cx, cy + 2);
  }
  g.restore();
  g.strokeStyle = '#fff';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.stroke();
}

export function drawStoryPoster(g: CanvasRenderingContext2D, a: StoryArt, textes: { reservation: string; dispo: string; reserver: string }) {
  g.textBaseline = 'alphabetic';
  // le fond : blanc chaud, halos pêche en haut à gauche, lavande et rose en bas à droite
  g.fillStyle = '#faf7f5';
  g.fillRect(0, 0, W, H);
  for (const [x, y, r, c] of [
    [-80, 260, 760, '241,217,198'],
    [1160, 1180, 820, '216,221,241'],
    [140, 1820, 620, '242,195,207'],
  ] as const) {
    const d = g.createRadialGradient(x, y, 0, x, y, r);
    d.addColorStop(0, `rgba(${c},0.85)`);
    d.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = d;
    g.fillRect(0, 0, W, H);
  }

  // l'en-tête : le rond du salon, son nom, « Réservation en ligne »
  const yTete = 300;
  rond(g, a, M + 48, yTete, 48);
  g.textAlign = 'left';
  g.font = ajuste(g, a.salon, 600, 40, W - 2 * M - 130);
  g.fillStyle = INK;
  g.fillText(a.salon, M + 124, yTete - 4);
  g.font = f(400, 28);
  g.fillStyle = SOUS;
  g.fillText(textes.reservation, M + 124, yTete + 36);

  // les heures libres, la première en encre (la plus proche)
  // Des plages (« 15:00 – 18:00 ») prennent deux colonnes ; des heures seules, trois.
  const cols = a.times.some((x) => x.length > 6) ? 2 : 3;
  const gap = 24;
  const cw = (W - 2 * M - gap * (cols - 1)) / cols;
  const ch = 110;
  const lignesMax = a.photo ? 2 : 4;
  const max = cols * lignesMax;
  const heures = a.times.length > max ? [...a.times.slice(0, max - 1), `+${a.times.length - (max - 1)}`] : a.times;
  // tout le bloc (photo, jour, heures) centré entre l'en-tête et le lien
  const photoH = a.photo ? 600 : 0;
  const rangs = Math.ceil(heures.length / cols);
  const hauteur = (a.photo ? photoH + 150 : 66 + 230) + (a.dateLabel ? 130 : 70) + rangs * (ch + gap) - gap;
  const haut = yTete + 92;
  const bas = H - 360 - 70;
  let y = haut + Math.max(0, (bas - haut - hauteur) / 2);
  // la photo en grande carte, avec « Places disponibles » posé dessus
  if (a.photo) {
    const img = a.photo;
    ombre(g, 60, 30, 0.22, () => {
      boite(g, M, y, W - 2 * M, photoH, 56);
      g.fillStyle = '#ddd';
      g.fill();
    });
    g.save();
    boite(g, M, y, W - 2 * M, photoH, 56);
    g.clip();
    const k = Math.max((W - 2 * M) / img.width, photoH / img.height);
    g.drawImage(img, M + (W - 2 * M - img.width * k) / 2, y + (photoH - img.height * k) / 2, img.width * k, img.height * k);
    g.restore();
  }
  // la pastille « Places disponibles » (icône coche, jamais un point)
  g.font = f(600, 30);
  const wDispo = g.measureText(textes.dispo).width + 104;
  const yDispo = a.photo ? y + photoH - 92 : y + 10;
  ombre(g, 24, 10, 0.12, () => {
    boite(g, M + 28, yDispo, wDispo, 66, 33);
    g.fillStyle = '#fff';
    g.fill();
  });
  g.fillStyle = OK_FOND;
  g.beginPath();
  g.arc(M + 28 + 37, yDispo + 33, 21, 0, Math.PI * 2);
  g.fill();
  coche(g, M + 28 + 37, yDispo + 33, 26, OK);
  g.fillStyle = INK;
  g.fillText(textes.dispo, M + 28 + 72, yDispo + 44);

  // le jour en grand, la date dessous
  y = a.photo ? y + photoH + 150 : yDispo + 230;
  g.font = ajuste(g, a.dayLabel, 500, a.photo ? 120 : 150, W - 2 * M, LORA);
  g.fillStyle = INK;
  g.fillText(a.dayLabel, M, y);
  if (a.dateLabel) {
    g.font = f(400, 36);
    g.fillStyle = SOUS;
    g.fillText(a.dateLabel, M + 4, y + 70);
  }

  y += a.dateLabel ? 130 : 70;
  heures.forEach((h, i) => {
    const x = M + (i % cols) * (cw + gap);
    const yy = y + Math.floor(i / cols) * (ch + gap);
    const premier = i === 0;
    ombre(g, premier ? 30 : 18, premier ? 14 : 8, premier ? 0.28 : 0.08, () => {
      boite(g, x, yy, cw, ch, 32);
      g.fillStyle = premier ? NOIR : '#fff';
      g.fill();
    });
    if (!premier) {
      boite(g, x, yy, cw, ch, 32);
      g.strokeStyle = TRAIT;
      g.lineWidth = 2;
      g.stroke();
    }
    g.font = ajuste(g, h, 600, 46, cw - 40);
    g.textAlign = 'center';
    g.fillStyle = premier ? '#fff' : INK;
    g.fillText(h, x + cw / 2, yy + ch / 2 + 16);
    g.textAlign = 'left';
  });

  // le lien de réservation, en bas (au-dessus de la zone de réponse d'Instagram)
  const yLien = H - 360;
  ombre(g, 40, 18, 0.3, () => {
    boite(g, M, yLien, W - 2 * M, 128, 64);
    g.fillStyle = NOIR;
    g.fill();
  });
  g.font = f(400, 26);
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.fillText(textes.reserver, M + 52, yLien + 52);
  g.font = ajuste(g, a.link.replace(/^https?:\/\//, ''), 600, 38, W - 2 * M - 200);
  g.fillStyle = '#fff';
  g.fillText(a.link.replace(/^https?:\/\//, ''), M + 52, yLien + 96);
  // la flèche, dans un rond blanc
  const fx = W - M - 72;
  const fy = yLien + 64;
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(fx, fy, 40, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = NOIR;
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(fx - 14, fy);
  g.lineTo(fx + 14, fy);
  g.moveTo(fx + 2, fy - 12);
  g.lineTo(fx + 14, fy);
  g.lineTo(fx + 2, fy + 12);
  g.stroke();

  // la marque, discrète
  dessinerNom(g, 18, W / 2, H - 196, 'rgba(47,44,40,0.55)');
}
