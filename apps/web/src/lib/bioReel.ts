/**
 * LE RÉEL « SON TRAVAIL D'ABORD » (22 déc. 2026, demande du propriétaire : « un Réel encore meilleur ») — pour
 * les publications en collaboration Instagram (`scripts/reel-collab.mjs`). 15 s, 9:16, coupé sur la musique
 * (104 BPM) : ses vraies réalisations plein écran, son nom, la réservation en trois gestes, son lien.
 * Aucun chiffre ni promotion inventés, aucune date (la vidéo ne vieillit pas). Le bas de l'image reste libre :
 * Instagram y pose sa légende et ses boutons.
 */
import { avatar, badge, box, carteOmbree, check, finger, fit, line, picture, shadowed, tilt, type BioSoundCues, type BioVideoData } from './bioVideo';
import { dessinerNom } from './logo';

type Img = HTMLImageElement | HTMLCanvasElement;
export type BioReelData = { base: BioVideoData; photos: Img[]; accroche: [string, string]; prestations: { name: string; price: string; meta: string }[] };

const W = 720;
const H = 1280;
const T = 60_000 / 104;
export const BIO_REEL_MS = Math.round(T * 26);
const INK = '#2f2c28';
const SOUS = '#6a675f';
const BOUTON = '#29292c';
const sans = (w: number, s: number) => `${w} ${s}px "Poppins", "Cairo", system-ui, sans-serif`;
const cl = (x: number) => Math.min(1, Math.max(0, x));
const out = (x: number) => 1 - Math.pow(1 - cl(x), 3);
const back = (x: number) => 1 + 2.4 * Math.pow(cl(x) - 1, 3) + 1.4 * Math.pow(cl(x) - 1, 2);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Les actes, en temps de la musique. */
const NOM = 5 * T;
const CHOIX = 9 * T;
const HEURE = 12.5 * T;
const OK = 16 * T;
const FIN = 19.5 * T;
const TAP = { choix: CHOIX + 1300, heure: HEURE + 1300, lien: FIN + 2500 };

const flous = new Map<Img, HTMLCanvasElement>();
function flou(img: Img): HTMLCanvasElement {
  let c = flous.get(img);
  if (!c) {
    c = document.createElement('canvas');
    c.width = 180;
    c.height = 320;
    const g = c.getContext('2d')!;
    g.filter = 'blur(9px)';
    picture(g, img, -20, -36, 220, 392);
    flous.set(img, c);
  }
  return c;
}

function voile(g: CanvasRenderingContext2D, a: number) {
  g.fillStyle = `rgba(18,18,21,${a})`;
  g.fillRect(0, 0, W, H);
}
function fondFlou(g: CanvasRenderingContext2D, img: Img, l: number, a = 0.42) {
  const z = 1.04 + l * 0.000012;
  g.drawImage(flou(img), (W - W * z) / 2, (H - H * z) / 2, W * z, H * z);
  voile(g, a);
}
/** Apparition : fondu et montée. */
function monte(g: CanvasRenderingContext2D, l: number, dur: number, dy: number, draw: () => void) {
  const k = out(l / dur);
  if (k <= 0) return;
  g.save();
  g.globalAlpha *= k;
  g.translate(0, (1 - k) * dy);
  draw();
  g.restore();
}
/** Titre d'un acte : un numéro, un mot. */
function titre(g: CanvasRenderingContext2D, l: number, n: string, txt: string) {
  monte(g, l, 380, 26, () => {
    box(g, W / 2 - 30, 186, 60, 60, 30, '#ffffff');
    line(g, n, W / 2, 227, sans(600, 30), INK, 'center');
  });
  monte(g, l - 90, 420, 40, () => line(g, txt, W / 2, 338, fit(g, txt, 500, 78, 600).replace(/"Poppins".*$/, '"Lora", Georgia, serif'), '#ffffff', 'center'));
}
/** Une carte blanche qui arrive en 3D puis flotte doucement. */
function carte(g: CanvasRenderingContext2D, l: number, cy: number, w: number, h: number, draw: () => void) {
  const k = back(l / 620);
  if (l <= 0) return;
  const flotte = Math.sin(l / 900);
  g.save();
  g.globalAlpha *= cl(l / 200);
  tilt(g, W / 2, cy + (1 - k) * 260 + flotte * 5, mix(0.5, 0, k) + flotte * 0.045, mix(-0.4, 0, k), mix(0.82, 1, k), () => {
    carteOmbree(g, -w / 2, -h / 2, w, h, 36, '#ffffff', 50, 30, 0.38);
    g.translate(-w / 2, -h / 2);
    draw();
  });
  g.restore();
}

function acteTravail(g: CanvasRenderingContext2D, ms: number, d: BioReelData) {
  const i = Math.min(4, Math.floor(ms / T));
  const l = ms - i * T;
  const img = d.photos[i % d.photos.length]!;
  // chaque photo « claque » sur le temps puis avance lentement
  picture(g, img, 0, 0, W, H, 0, 1 + 0.12 * (1 - out(l / 260)) + 0.05 * (l / T));
  voile(g, 0.26);
  const [a, b] = d.accroche;
  shadowed(g, 24, 4, 0.45, () => {
    // lisible dès la première image : c'est aussi la couverture
    line(g, a, W / 2, 850, sans(500, 42), '#ffffff', 'center', 620);
    line(g, b, W / 2, 958, fit(g, b, 500, 104, 620).replace(/"Poppins".*$/, '"Lora", Georgia, serif'), '#ffffff', 'center');
  });
}

function acteNom(g: CanvasRenderingContext2D, ms: number, d: BioReelData) {
  const l = ms - NOM;
  const b = d.base;
  const [p0, p1, p2] = [0, 1, 2].map((i) => d.photos[(i + 1) % d.photos.length]!) as [Img, Img, Img];
  fondFlou(g, p0, l);
  const ouvre = back((l - 120) / 700);
  const cartes: [Img, number, number][] = [
    [p1, -1, 60],
    [p2, 1, 60],
    [p0, 0, 0],
  ];
  cartes.forEach(([img, sens, dy], i) => {
    const k = back((l - (i === 2 ? 0 : 120)) / 620);
    g.save();
    g.globalAlpha = cl(l / 180);
    g.translate(W / 2 + sens * 176 * ouvre, 470 + dy * ouvre + (1 - k) * 320 + Math.sin(l / 800 + i) * 5);
    g.rotate(sens * 0.17 * ouvre);
    const s = sens ? 0.84 : 1;
    g.scale(s, s);
    carteOmbree(g, -186, -248, 372, 496, 34, '#ffffff', 40, 24, 0.4);
    picture(g, img, -178, -240, 356, 480, 27, 1.06);
    g.restore();
  });
  monte(g, l - 420, 420, 50, () => {
    line(g, b.salon, W / 2, 868, fit(g, b.salon, 500, 74, 620).replace(/"Poppins".*$/, '"Lora", Georgia, serif'), '#ffffff', 'center');
  });
  monte(g, l - 560, 420, 40, () => line(g, `${b.job} · ${b.city}`, W / 2, 924, sans(400, 32), '#ffffff', 'center', 600));
}

function acteChoix(g: CanvasRenderingContext2D, ms: number, d: BioReelData) {
  const l = ms - CHOIX;
  fondFlou(g, d.photos[2 % d.photos.length]!, l);
  titre(g, l, '1', 'Votre prestation');
  const lignes = d.prestations;
  const h = 40 + lignes.length * 136;
  const cy = 660;
  const pris = ms >= TAP.choix;
  carte(g, l - 160, cy, 600, h, () => {
    lignes.forEach((s, i) => {
      const y = 20 + i * 136;
      if (i) {
        g.fillStyle = '#ececef';
        g.fillRect(36, y, 528, 2);
      }
      monte(g, l - 420 - i * 110, 340, 24, () => {
        line(g, s.name, 36, y + 62, fit(g, s.name, 500, 32, 352), INK, 'left', 356);
        line(g, `${s.price} · ${s.meta}`, 36, y + 104, sans(400, 26), SOUS, 'left', 340);
        const on = pris && i === 0;
        const r = on ? back((ms - TAP.choix) / 320) : 1;
        g.save();
        g.translate(486, y + 68);
        g.scale(0.9 + 0.1 * r, 0.9 + 0.1 * r);
        box(g, -78, -32, 156, 64, 16, on ? '#4b6e3d' : BOUTON);
        if (on) check(g, 0, 0, 26, out((ms - TAP.choix) / 260), '#ffffff', 6);
        else line(g, 'Choisir', 0, 10, sans(600, 28), '#ffffff', 'center');
        g.restore();
      });
    });
  });
  finger(g, W / 2 + 186, cy - h / 2 + 92, ms, TAP.choix);
}

function acteHeure(g: CanvasRenderingContext2D, ms: number, d: BioReelData) {
  const l = ms - HEURE;
  fondFlou(g, d.photos[3 % d.photos.length]!, l);
  titre(g, l, '2', 'Votre heure');
  const heures = d.base.hours.slice(0, 9);
  const choisi = Math.min(4, heures.length - 1);
  const rangs = Math.ceil(heures.length / 3);
  const h = 48 + rangs * 112;
  const cy = 640;
  carte(g, l - 160, cy, 600, h, () => {
    heures.forEach((t, i) => {
      const x = 32 + (i % 3) * 182;
      const y = 32 + Math.floor(i / 3) * 112;
      const on = ms >= TAP.heure && i === choisi;
      monte(g, l - 380 - i * 45, 280, 18, () => {
        const r = on ? 1 + 0.1 * Math.sin(Math.PI * cl((ms - TAP.heure) / 360)) : 1;
        g.save();
        g.translate(x + 86, y + 48);
        g.scale(r, r);
        box(g, -86, -48, 172, 96, 18, on ? BOUTON : '#f1f1f3');
        line(g, t, 0, 12, sans(on ? 600 : 500, 34), on ? '#ffffff' : INK, 'center');
        g.restore();
      });
    });
  });
  finger(g, W / 2 - 300 + 32 + (choisi % 3) * 182 + 86, cy - h / 2 + 32 + Math.floor(choisi / 3) * 112 + 60, ms, TAP.heure);
}

function acteOk(g: CanvasRenderingContext2D, ms: number, d: BioReelData) {
  const l = ms - OK;
  const b = d.base;
  const s = d.prestations[0]!;
  fondFlou(g, d.photos[1 % d.photos.length]!, l);
  titre(g, l, '3', 'C’est réservé');
  carte(g, l - 60, 660, 600, 500, () => {
    const k = back((l - 200) / 520);
    // l'onde de la confirmation
    const u = cl((l - 350) / 900);
    if (u > 0 && u < 1) {
      g.save();
      g.globalAlpha *= (1 - u) * 0.6;
      g.strokeStyle = '#5f8a4e';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(300, 116, 66 + u * 70, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
    g.fillStyle = '#e7eedf';
    g.beginPath();
    g.arc(300, 116, 66 * Math.max(0, k), 0, Math.PI * 2);
    g.fill();
    check(g, 300, 116, 58, out((l - 380) / 380), '#4b6e3d', 8);
    line(g, 'Rendez-vous confirmé', 300, 252, sans(600, 40), INK, 'center', 530);
    g.fillStyle = '#ececef';
    g.fillRect(40, 296, 520, 2);
    line(g, b.salon, 40, 352, fit(g, b.salon, 500, 32, 390).replace(/"Poppins".*$/, '"Lora", Georgia, serif'), INK, 'left', 400);
    line(g, b.hour, 560, 352, sans(600, 34), INK, 'right');
    line(g, s.name, 40, 412, sans(400, 28), SOUS, 'left', 340);
    line(g, s.price, 560, 412, sans(500, 28), INK, 'right');
    line(g, 'Rappel avant l’heure', 40, 460, sans(400, 24), SOUS, 'left', 400);
  });
}

function acteFin(g: CanvasRenderingContext2D, ms: number, d: BioReelData) {
  const l = ms - FIN;
  const b = d.base;
  const img = d.photos[0]!;
  picture(g, img, 0, 0, W, H, 0, 1.12 - 0.05 * cl(l / 3800));
  voile(g, 0.5);
  const k = back(l / 560);
  g.save();
  g.translate(W / 2, 300);
  g.scale(Math.max(0, k), Math.max(0, k));
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(0, 0, 92, 0, Math.PI * 2);
  g.fill();
  avatar(g, b, 0, 0, 85);
  g.restore();
  monte(g, l - 180, 420, 40, () => line(g, b.salon, W / 2, 470, fit(g, b.salon, 500, 66, 620).replace(/"Poppins".*$/, '"Lora", Georgia, serif'), '#ffffff', 'center'));
  monte(g, l - 320, 420, 40, () => line(g, 'Réservez en ligne, 24h/24', W / 2, 528, sans(400, 34), '#ffffff', 'center', 620));
  monte(g, l - 560, 460, 50, () => {
    const lien = b.link.replace(/^https?:\/\//, '');
    const bat = 1 + 0.025 * Math.sin(Math.max(0, l - 1100) / 210) * cl((l - 1100) / 300);
    const appui = Math.abs(ms - TAP.lien) < 110 ? 0.96 : 1;
    g.save();
    g.translate(W / 2, 640);
    g.scale(bat * appui, bat * appui);
    shadowed(g, 40, 18, 0.35, () => box(g, -310, -56, 620, 112, 56, '#ffffff'));
    line(g, lien, 0, 13, fit(g, lien, 600, 38, 560), INK, 'center');
    g.restore();
  });
  [true, false].forEach((apple, i) =>
    monte(g, l - 900 - i * 120, 420, 40, () => {
      g.save();
      g.translate(apple ? 118 : 360, 756);
      g.scale(0.68, 0.68);
      badge(g, 0, 0, apple);
      g.restore();
    }),
  );
  monte(g, l - 1200, 420, 24, () => dessinerNom(g, 24, W / 2, 890, '#ffffff'));
  finger(g, W / 2 + 150, 664, ms, TAP.lien);
}

/** Dessine l'image du Réel à l'instant `at` (ms). */
export function drawBioReel(g: CanvasRenderingContext2D, at: number, d: BioReelData) {
  const ms = Math.min(Math.max(0, at), BIO_REEL_MS);
  g.textBaseline = 'alphabetic';
  g.globalAlpha = 1;
  g.save();
  g.scale(g.canvas.width / W, g.canvas.width / W);
  g.imageSmoothingQuality = 'high';
  const actes: [number, (g: CanvasRenderingContext2D, ms: number, d: BioReelData) => void][] = [
    [0, acteTravail],
    [NOM, acteNom],
    [CHOIX, acteChoix],
    [HEURE, acteHeure],
    [OK, acteOk],
    [FIN, acteFin],
  ];
  const i = actes.filter(([a]) => ms >= a).length - 1;
  const [debut, dessin] = actes[i]!;
  // la scène suivante remonte sur la précédente, sans fondu mou
  const k = i > 1 ? out((ms - debut) / 340) : 1;
  if (k < 1) {
    actes[i - 1]![1](g, debut - 1, d);
    g.translate(0, (1 - k) * H);
    g.beginPath();
    g.rect(0, 0, W, H);
    g.clip();
  }
  dessin(g, ms, d);
  g.restore();
}

export const bioReelSound: BioSoundCues = {
  pop: 60,
  taps: [TAP.choix, TAP.heure, TAP.lien],
  whooshes: [NOM - 60, FIN - 60],
  typing: [],
  success: OK + 380,
  stores: FIN + 950,
};
