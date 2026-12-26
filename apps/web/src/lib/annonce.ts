/**
 * MOTEUR DES ANNONCES INSTAGRAM (26 déc. 2026, demande du propriétaire ; écran `/admin/ugc`) :
 * story 9:16 ou post 3:4, image et vidéo.
 * Tout est dessiné au repère 1080 de large puis agrandi (4K = vrai 2160 × 3840, rien n'est étiré).
 * Style des posts publiés le 24 déc. (scratch-tarifs/epingles.mjs) : aplat, Archivo, téléphone en relief.
 */
import { INSTAGRAM_GRADIENT, INSTAGRAM_PATH, TIKTOK_CYAN, TIKTOK_PATH, TIKTOK_RED } from '@salondz/constants';
import { dessinerNom, dessinerSymbole, lettresNom, nomLargeur, S_RATIO } from './logo';

export type FormatAnnonce = 'story' | 'post';
export type VisuelAnnonce = 'camera' | 'ecran' | 'photo' | 'texte';
export type FondAnnonce = 'noir' | 'vert' | 'creme' | 'rose' | 'bleu' | 'lilas';
export type Annonce = {
  titre: string;
  phrase: string;
  /** Un point coché par ligne. */
  points: string;
  bouton: string;
  visuel: VisuelAnnonce;
  fond: FondAnnonce;
  format: FormatAnnonce;
  style: 'affiche' | 'elegant';
};
export type Media = HTMLImageElement | HTMLVideoElement;
type Source = Media | HTMLCanvasElement;
type G = CanvasRenderingContext2D;
type Mat = Float32Array;
type Bloc = { l: string[]; px: number; h: number; ar: boolean; poids: number; total: number; y: number; haut: number };
type Stock = { ecran: Media; carte: Media; filme: Media; salon: Media };

export const W = 1080;
export const FORMATS: Record<FormatAnnonce, number> = { story: 1920, post: 1440 };
export const FONDS: Record<FondAnnonce, { nom: string; bg: string; fg: string; ombre: number }> = {
  noir: { nom: 'Noir', bg: '#0b0b0c', fg: '#ffffff', ombre: 0.8 },
  vert: { nom: 'Vert', bg: '#4b7a40', fg: '#ffffff', ombre: 0.4 },
  creme: { nom: 'Crème', bg: '#f3efe8', fg: '#17161a', ombre: 0.34 },
  rose: { nom: 'Rose', bg: '#f06a9b', fg: '#17161a', ombre: 0.4 },
  bleu: { nom: 'Bleu', bg: '#e3ecf5', fg: '#17161a', ombre: 0.32 },
  lilas: { nom: 'Lilas', bg: '#efebf6', fg: '#17161a', ombre: 0.32 },
};

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const expo = (x: number) => (clamp(x) >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(x)));
const cubic = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const inOut = (x: number) => { const k = clamp(x); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ARABE = /[؀-ۿ]/;

const image = (src: string) =>
  new Promise<HTMLImageElement>((ok, non) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => non(new Error(`Image absente : ${src}`));
    i.src = src;
  });
const toile = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };

let polices: Promise<unknown> | null = null;
export async function chargerAnnonces(): Promise<Stock> {
  // Archivo (titres) et l'arabe ne servent qu'ici : chargées à l'ouverture de l'écran, sous un nom à part.
  polices ??= Promise.all(
    [new FontFace('Archivo Annonce', "url(/fonts/archivo.woff2) format('woff2')", { weight: '100 900' }), new FontFace('Cairo Annonce', "url(/fonts/cairo-arabic.woff2) format('woff2')", { weight: '200 1000' })].map((p) => p.load().then((x) => document.fonts.add(x))),
  ).catch((e: unknown) => { polices = null; throw e; });
  await polices;
  await Promise.all([
    document.fonts.load('600 60px Lora', 'Aé'),
    document.fonts.load('600 20px Poppins', '0'),
  ]);
  const [ecran, carte, filme, salon] = await Promise.all(['/site/ecrans/p-accueil.webp', '/site/journee/c-rdv.webp', '/site/journee/photo-brushing.webp', '/site/journee/salon-photo.webp'].map(image));
  return { ecran: ecran!, carte: carte!, filme: filme!, salon: salon! };
}

/* ------------------------------------------------ Texte ------------------------------------------------ */

const police = (c: Annonce, poids: number, px: number) => (c.style === 'elegant' && poids === 800 ? `600 ${px}px Lora, "Cairo Annonce", serif` : `${poids} ${px}px "Archivo Annonce", "Cairo Annonce", sans-serif`);
function reglerTexte(g: G, c: Annonce, poids: number, px: number, ar: boolean) {
  g.font = police(c, poids, px);
  if ('letterSpacing' in g) g.letterSpacing = ar ? '0px' : `${(c.style === 'elegant' && poids === 800 ? -0.015 : poids === 800 ? -0.04 : -0.02) * px}px`;
  g.direction = ar ? 'rtl' : 'ltr';
  g.textBaseline = 'alphabetic';
}
function couper(g: G, texte: string, max: number): string[] {
  const lignes: string[] = [];
  // « ? », « ! », « : » et « ; » restent collés au mot qui les précède.
  for (const par of texte.replace(/ +([?!:;»])/g, '\u00a0$1').replace(/« +/g, '«\u00a0').split('\n')) {
    let l = '';
    for (const mot of par.trim().split(/[ \t]+/).filter(Boolean)) {
      const essai = l ? `${l} ${mot}` : mot;
      if (l && g.measureText(essai).width > max) { lignes.push(l); l = mot; } else l = essai;
    }
    if (l) lignes.push(l);
  }
  return lignes;
}
/** Lignes équilibrées : la largeur la plus petite qui garde le même nombre de lignes. */
function equilibrer(g: G, texte: string, max: number) {
  const n = couper(g, texte, max).length;
  let bas = max * 0.45, haut = max;
  for (let i = 0; i < 9; i += 1) {
    const m = (bas + haut) / 2;
    const l = couper(g, texte, m);
    if (l.length <= n && l.every((x) => g.measureText(x).width <= m + 1)) haut = m; else bas = m;
  }
  return couper(g, texte, haut);
}
/** La plus grande taille qui tient dans la hauteur, sans couper un mot. */
function ajuster(g: G, c: Annonce, texte: string, poids: number, { max, hauteur, px, min, inter, lignes }: { max: number; hauteur: number; px: number; min: number; inter: number; lignes: number }): Bloc {
  const ar = ARABE.test(texte);
  const k = ar ? inter * 1.28 : inter;
  let premier: Bloc | null = null;
  for (let t = px; ; t -= 2) {
    reglerTexte(g, c, poids, t, ar);
    const l = equilibrer(g, texte, max);
    const tient = l.length <= lignes && l.length * t * k <= hauteur && l.every((x) => g.measureText(x).width <= max);
    if (!tient && t > min) continue;
    const r: Bloc = { l, px: t, h: t * k, ar, poids, total: l.length * t * k, y: 0, haut: 0 };
    premier ??= r;
    // Un petit mot seul sur sa ligne (« ta », « dans ») : on réduit un peu pour le réunir aux autres.
    const larges = l.map((x) => g.measureText(x).width);
    const seul = poids === 800 && l.length > 1 && Math.min(...larges) < Math.max(...larges) * 0.42;
    if (!seul) return r;
    if (t <= min || t < premier.px * 0.7) return premier;
  }
}

/* ------------------------------------------------ Mise en page ------------------------------------------------ */


export type Plan = ReturnType<typeof preparer>;
let mesureur: G | null = null;
export function preparer(c: Annonce) {
  const mesure = (mesureur ??= toile(8, 8).getContext('2d')!);
  const H = FORMATS[c.format];
  const story = c.format === 'story';
  const M = 68;
  const haut = story ? 262 : 84;
  const bas = story ? H - 330 : H - 84;
  const titre = (c.titre || '').trim();
  const points = (c.points || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 5);
  const ar = ARABE.test(titre + (c.phrase || ''));
  const objet = c.visuel === 'camera' || c.visuel === 'ecran';
  const larg = W - 2 * M;
  const yT = haut + 30 + (story ? 84 : 64);
  const place = bas - yT - (c.bouton ? 150 : 0);
  const T = titre ? ajuster(mesure, c, titre, 800, { max: larg, hauteur: objet ? (story ? 470 : 340) : place * (points.length || c.phrase ? 0.6 : 0.9), px: objet ? 138 : 190, min: 46, inter: 0.98, lignes: objet ? 4 : 6 }) : null;
  let y = yT + (T ? T.total : 0);
  let P: Bloc | null = null;
  if ((c.phrase || '').trim()) {
    P = ajuster(mesure, c, c.phrase.trim(), 600, { max: larg - 40, hauteur: 190, px: 50, min: 30, inter: 1.2, lignes: 4 });
    P.y = y + 34;
    y = P.y + P.total;
  }
  const yV = y + (story ? 72 : 48);
  const colonne = objet ? 452 : larg;
  const fin = c.bouton ? bas - 104 - 40 : bas;
  let L: Bloc[] = [];
  if (points.length) {
    for (let px = objet ? 46 : 54; px >= 24; px -= 2) {
      L = points.map((p) => ajuster(mesure, c, p, 600, { max: colonne - px * 2, hauteur: 9999, px, min: px, inter: 1.12, lignes: 9 }));
      if (L.reduce((t, l) => t + Math.max(l.total, px * 1.4) + px * 0.65, 0) <= fin - yV) break;
    }
    let py = yV;
    for (const l of L) { l.haut = Math.max(l.total, l.px * 1.4); l.y = py; py += l.haut + l.px * 0.65; }
  }
  const mots = T ? T.l.reduce((n, l) => n + (T.ar ? 2 : l.split(' ').length), 0) : 0;
  const tTitre = 1050;
  const tPhrase = tTitre + mots * 70 + 200;
  const tObjet = 1200;
  const tPoints = Math.max(tPhrase + (P ? 350 : 0), 1900);
  const tBouton = tPoints + points.length * 220 + 250;
  // Le temps de lire : environ 3 mots par seconde une fois tout affiché, entre 7 et 12 s.
  const tousMots = [titre, c.phrase, ...points, c.bouton].join(' ').split(/\s+/).filter(Boolean).length;
  const duree = Math.round(Math.min(12000, Math.max(7000, tBouton + 1800 + tousMots * 130)) / 500) * 500;
  return { H, M, haut, bas, story, ar, objet, T, yT, P, L, yV, points, duree, pose: duree - 500, tTitre, tPhrase, tObjet, tPoints, tBouton };
}

/* ------------------------------------------------ Relief (WebGL) ------------------------------------------------ */

const mul = (a: Mat, b: Mat): Mat => { const o = new Float32Array(16); for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) for (let k = 0; k < 4; k += 1) o[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!; return o; };
const M4 = {
  t: (x: number, y: number, z: number) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]),
  s: (x: number, y = x) => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  x: (a: number) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); },
  y: (a: number) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); },
  z: (a: number) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
};
const chaine = (...m: Mat[]) => m.reduce((a, b) => mul(a, b));
const deg = Math.PI / 180;
const FOYER = 2400;

function relief(w: number, h: number) {
  const c = toile(w, h);
  const gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true });
  if (!gl) return null;
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const p = gl.createProgram()!;
  gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 a;uniform mat4 m;uniform vec4 q;out vec2 v;void main(){v=a;gl_Position=m*vec4(q.xy+a*q.zw,0.,1.);}'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;in vec2 v;uniform sampler2D t;uniform float o;out vec4 c;void main(){c=texture(t,v)*o;}'));
  gl.linkProgram(p);
  gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(p, 'a'));
  gl.vertexAttribPointer(gl.getAttribLocation(p, 'a'), 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const U = (n: string) => gl.getUniformLocation(p, n);
  const um = U('m'), uq = U('q'), uo = U('o');
  const textures = new Map<HTMLCanvasElement, WebGLTexture>();
  return {
    canvas: c,
    debut() { gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); },
    /** Une carte plate : `src` (canvas) posé en (x, y, l, h) dans le repère `m`. `neuf` : le dessin a changé. */
    plan(src: HTMLCanvasElement, m: Mat, x: number, y: number, l: number, ht: number, o = 1, neuf = false) {
      let t = textures.get(src);
      const creer = !t;
      if (creer) { t = gl.createTexture()!; textures.set(src, t); }
      gl.bindTexture(gl.TEXTURE_2D, t!);
      if (creer || neuf) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
        gl.generateMipmap(gl.TEXTURE_2D);
        if (creer) {
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        }
      }
      gl.uniformMatrix4fv(um, false, m);
      gl.uniform4f(uq, x, y, l, ht);
      gl.uniform1f(uo, o);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    fermer() { textures.forEach((t) => gl.deleteTexture(t)); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

/* ------------------------------------------------ Dessins des objets ------------------------------------------------ */

const rond = (g: G, x: number, y: number, w: number, h: number, r: number, f: string | CanvasGradient) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = f; g.fill(); };
const taille = (m: Source): [number, number] =>
  m instanceof HTMLVideoElement ? [m.videoWidth, m.videoHeight] : m instanceof HTMLImageElement ? [m.naturalWidth, m.naturalHeight] : [m.width, m.height];
function couvrir(g: G, m: Source, x: number, y: number, w: number, h: number, zoom = 1) {
  const [iw, ih] = taille(m);
  if (!iw) return;
  const k = Math.max(w / iw, h / ih) * zoom;
  g.drawImage(m, x + (w - iw * k) / 2, y + (h - ih * k) / 2, iw * k, ih * k);
}
function coche(g: G, cx: number, cy: number, s: number, k: number, couleur: string, lw: number) {
  if (k <= 0) return;
  g.save(); g.strokeStyle = couleur; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
  g.setLineDash([s * 2, s * 2]); g.lineDashOffset = s * 2 * (1 - clamp(k) * 0.9);
  g.beginPath(); g.moveTo(cx - s * 0.46, cy + s * 0.02); g.lineTo(cx - s * 0.12, cy + s * 0.36); g.lineTo(cx + s * 0.48, cy - s * 0.32); g.stroke(); g.restore();
}
const TL = 500, TH = 1040, PAD = 8;

/** Une plaque unie arrondie avec une marge transparente : bords lisses une fois inclinée. */
function plaque(w: number, h: number, r: number, couleur: string, res: number) {
  const c = toile((w + PAD * 2) * res, (h + PAD * 2) * res);
  const g = c.getContext('2d')!; g.scale(res, res); rond(g, PAD, PAD, w, h, r, couleur);
  return c;
}
/** Ombre douce, sans `filter` (absent de Safari) : la forme est hors champ, seule son ombre se voit. */
function ombre(w: number, h: number, r: number, flou: number) {
  const res = 0.25, m = flou * 2;
  const c = toile((w + m * 2) * res, (h + m * 2) * res);
  const g = c.getContext('2d')!;
  g.shadowColor = '#0c090b'; g.shadowBlur = flou * res * 2; g.shadowOffsetX = 4000;
  g.beginPath(); g.roundRect(m * res - 4000, m * res, w * res, h * res, r * res); g.fill();
  return { c, m };
}
function tuile(quoi: 'instagram' | 'tiktok', res: number) {
  const c = toile((160 + PAD * 2) * res, (160 + PAD * 2) * res);
  const g = c.getContext('2d')!; g.scale(res, res); g.translate(PAD, PAD);
  if (quoi === 'instagram') {
    const d = g.createRadialGradient(43, 172, 0, 43, 172, 200);
    INSTAGRAM_GRADIENT.forEach((s) => d.addColorStop(s.offset, s.color));
    rond(g, 0, 0, 160, 160, 40, d);
  } else rond(g, 0, 0, 160, 160, 40, '#0f0f12');
  g.translate(38, 38); g.scale(3.5, 3.5);
  if (quoi === 'instagram') { g.fillStyle = '#fff'; g.fill(new Path2D(INSTAGRAM_PATH)); }
  else {
    const t = new Path2D(TIKTOK_PATH);
    ([[-0.7, 0.4, TIKTOK_CYAN], [0.7, -0.3, TIKTOK_RED], [0, 0, '#fff']] as const).forEach(([x, y, f]) => { g.save(); g.translate(x, y); g.fillStyle = f; g.fill(t); g.restore(); });
  }
  return c;
}

function viseur(g: G, media: Media, t: number) {
  const w = TL - 26, h = TH - 26;
  couvrir(g, media, 0, 0, w, h, 1.12 - 0.08 * cubic(t / 9000));
  g.fillStyle = 'rgba(0,0,0,.34)'; g.fillRect(0, h - 214, w, 214); g.fillRect(0, 0, w, 118);
  g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 1;
  g.beginPath(); [1, 2].forEach((i) => { const x = (w * i) / 3, y = 118 + ((h - 332) * i) / 3; g.moveTo(x, 118); g.lineTo(x, h - 214); g.moveTo(0, y); g.lineTo(w, y); }); g.stroke();
  // La mise au point : le cadre se resserre sur le sujet.
  const k = expo((t - 1900) / 700);
  if (k > 0) {
    const s = mix(230, 138, k), cx = w * 0.52, cy = h * 0.42;
    g.globalAlpha = Math.min(1, k * 2) * (t > 3600 ? 0.55 : 1);
    g.strokeStyle = '#ffd60a'; g.lineWidth = 3; g.strokeRect(cx - s / 2, cy - s / 2, s, s);
    g.beginPath(); ([[0, -1], [0, 1], [-1, 0], [1, 0]] as const).forEach(([a, b]) => { g.moveTo(cx + (a * s) / 2, cy + (b * s) / 2); g.lineTo(cx + a * (s / 2 - 12), cy + b * (s / 2 - 12)); }); g.stroke();
    g.globalAlpha = 1;
  }
  const sec = Math.max(0, Math.floor((t - 2400) / 1000)), tourne = t > 2400;
  g.textAlign = 'center'; g.direction = 'ltr'; if ('letterSpacing' in g) g.letterSpacing = '0px';
  rond(g, w / 2 - 62, 66, 124, 38, 10, tourne ? '#ff3b30' : 'rgba(0,0,0,.35)');
  g.font = '600 23px Poppins'; g.fillStyle = '#fff'; g.fillText(`00:${String(sec).padStart(2, '0')}`, w / 2, 93);
  // Déclencheur : le rond devient carré quand l'enregistrement part.
  const cy = h - 104, r = cubic((t - 2300) / 350);
  g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, cy, 50, 0, 7); g.stroke();
  const q = mix(80, 40, r); rond(g, w / 2 - q / 2, cy - q / 2, q, q, mix(40, 9, r), '#ff3b30');
  g.save(); g.beginPath(); g.roundRect(44, cy - 33, 66, 66, 14); g.clip(); couvrir(g, media, 44, cy - 33, 66, 66); g.restore();
  g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.arc(w - 77, cy, 33, 0, 7); g.fill();
  g.save(); g.translate(w - 77 - 17, cy - 17); g.scale(1.42, 1.42); g.strokeStyle = '#fff'; g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round';
  g.stroke(new Path2D('M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5')); g.restore();
}

/* ------------------------------------------------ Le peintre ------------------------------------------------ */

/** `largeur` : 540 pour l'aperçu, 1080 ou 2160 pour le fichier. */
export function peintre(largeur: number, stock: Stock) {
  const K = largeur / W;
  const res = Math.min(3.2, K * 1.6);
  let gl: ReturnType<typeof relief> = null, glH = 0;
  const ombres = new Map<string, ReturnType<typeof ombre>>();
  const dessins = new Map<string, HTMLCanvasElement>();
  const retenir = <T,>(ou: Map<string, T>, cle: string, f: () => T): T => { let v = ou.get(cle); if (!v) ou.set(cle, (v = f())); return v; };
  const garde = (cle: string, f: () => HTMLCanvasElement) => retenir(dessins, cle, f);

  function telephone(g: G, c: Annonce, d: Plan, t: number, media: Media | null) {
    if (!gl || glH !== d.H) { gl?.fermer(); gl = relief(largeur, d.H * K); glH = d.H; }
    const rel = gl;
    if (!rel) return;
    const L = d.L.length > 0;
    const e = expo((t - d.tObjet) / 1300);
    if (e <= 0) return;
    const place = d.H - d.yV;
    const ech = L ? 1 : Math.min(1.24, Math.max(0.92, place / 940));
    const sens = d.ar ? -1 : 1;
    const flotte = Math.sin((t - d.tObjet) / 1500);
    const cx = W / 2 + sens * (L ? 312 : 60);
    const cy = d.yV + (TH * ech) / 2 + (L ? 14 : 34) + (1 - e) * 1150 + flotte * 7;
    const ry = sens * (mix(-64, L ? -24 : -21, e) + flotte * 2.2 + ((t - d.tObjet) / 1000) * 0.5);
    const rx = mix(26, 8, e) + Math.cos((t - d.tObjet) / 1800) * 1.1;
    const rz = sens * mix(16, L ? 5 : 6, e);
    // Repère 1080 × H vers l'écran, avec perspective au centre du téléphone.
    const proj = new Float32Array([2 / W, 0, 0, 0, 0, -2 / d.H, 0, 0, 0, 0, 0, 0, -1, 1, 0, 1]);
    const persp = chaine(M4.t(cx, cy, 0), new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1 / FOYER, 0, 0, 0, 1]));
    const base = chaine(proj, persp, M4.s(ech), M4.z(rz * deg), M4.y(ry * deg), M4.x(rx * deg));
    const z = (v: number, x = 0, y = 0) => chaine(base, M4.t(x, y, v));
    const f = FONDS[c.fond];

    rel.debut();
    const om = retenir(ombres, 'ombre', () => ombre(TL, TH, 80, 60));
    rel.plan(om.c, z(-90, sens * 34, 70), -TL / 2 - om.m, -TH / 2 - om.m, TL + om.m * 2, TH + om.m * 2, f.ombre * e);
    const clair = garde('cote1', () => plaque(TL, TH, 80, '#96969d', res / 2)), sombre = garde('cote2', () => plaque(TL, TH, 80, '#3b3b41', res / 2));
    for (let i = 0; i < 34; i += 1) rel.plan(i < 3 || i > 30 ? clair : sombre, z(i - 34), -TL / 2 - PAD, -TH / 2 - PAD, TL + PAD * 2, TH + PAD * 2);

    const face = garde('face', () => toile((TL + PAD * 2) * res, (TH + PAD * 2) * res));
    const q = face.getContext('2d')!;
    q.setTransform(1, 0, 0, 1, 0, 0); q.clearRect(0, 0, face.width, face.height); q.scale(res, res); q.translate(PAD, PAD);
    rond(q, 0, 0, TL, TH, 80, '#85858c'); rond(q, 2, 2, TL - 4, TH - 4, 78, '#141417');
    q.save(); q.beginPath(); q.roundRect(13, 13, TL - 26, TH - 26, 67); q.clip(); q.translate(13, 13);
    const w = TL - 26;
    if (c.visuel === 'camera') viseur(q, media || stock.filme, t);
    else {
      q.fillStyle = '#fafafb'; q.fillRect(0, 0, w, TH);
      if (media) couvrir(q, media, 0, 0, w, TH - 26);
      else { const [iw, ih] = taille(stock.ecran); q.drawImage(stock.ecran, 0, 54, w, (ih * w) / iw); q.fillStyle = '#17161a'; q.font = '600 19px Poppins'; q.textAlign = 'left'; q.direction = 'ltr'; if ('letterSpacing' in q) q.letterSpacing = '0px'; q.fillText('9:41', 46, 38); }
    }
    rond(q, w / 2 - 66, 14, 132, 36, 18, '#000'); q.restore();
    rel.plan(face, z(0), -TL / 2 - PAD, -TH / 2 - PAD, TL + PAD * 2, TH + PAD * 2, 1, true);

    // Ce qui sort de l'écran.
    const sortir = (cle: string, dessin: () => HTMLCanvasElement, cote: string, lw: number, lh: number, r: number, x: number, y: number, zf: number, debut: number, rot = 0) => {
      const k = expo((t - debut) / 900);
      if (k <= 0) return;
      const fl = Math.sin((t - debut) / 1300 + x) * 6;
      const o = Math.min(1, k * 1.6), s = mix(0.55, 1, k);
      const m = (dz: number) => chaine(z(mix(4, zf, k) + dz, x, y + fl), M4.z(rot * deg), M4.s(s));
      const so = retenir(ombres, cle, () => ombre(lw, lh, r, 28));
      rel.plan(so.c, chaine(z(6, x + 8, y + fl + 34), M4.z(rot * deg), M4.s(s)), -lw / 2 - so.m, -lh / 2 - so.m, lw + so.m * 2, lh + so.m * 2, 0.5 * o);
      const tr = garde(`${cle}t`, () => plaque(lw, lh, r, cote, res));
      for (let i = 0; i < 16; i += 1) rel.plan(tr, m(i - 16), -lw / 2 - PAD, -lh / 2 - PAD, lw + PAD * 2, lh + PAD * 2, o);
      rel.plan(garde(`${cle}f`, dessin), m(0), -lw / 2 - PAD, -lh / 2 - PAD, lw + PAD * 2, lh + PAD * 2, o);
    };
    const gauche = -sens;
    if (c.visuel === 'camera') {
      sortir('ig', () => tuile('instagram', res), '#8a2268', 160, 160, 40, gauche * 246, L ? -330 : -190, 96, d.tObjet + 1500, -8 * sens);
      sortir('tt', () => tuile('tiktok', res), '#3c3c44', 160, 160, 40, (L ? gauche : -gauche) * (L ? 262 : 244), L ? -120 : 40, 120, d.tObjet + 1750, 9 * sens);
    } else if (!media) {
      const lw = 500, lh = Math.round((579 / 1068) * lw);
      sortir('rdv', () => {
        const k = toile((lw + PAD * 2) * res, (lh + PAD * 2) * res), x = k.getContext('2d')!;
        x.scale(res, res); rond(x, PAD, PAD, lw, lh, 26, '#fff'); x.beginPath(); x.roundRect(PAD, PAD, lw, lh, 26); x.clip(); x.drawImage(stock.carte, PAD, PAD, lw, lh);
        return k;
      }, '#cfcacd', lw, lh, 26, gauche * (L ? 24 : 40), L ? 10 : -190, 96, d.tObjet + 1300);
    }
    g.drawImage(rel.canvas, 0, 0, W, d.H);
  }

  function lignes(g: G, c: Annonce, T: Bloc, y: number, t: number, debut: number, pas: number, couleur: string, x: number, fin = 700, alpha = 1) {
    reglerTexte(g, c, T.poids, T.px, T.ar);
    let n = 0;
    T.l.forEach((l, i) => {
      const base = y + i * T.h + T.h * (T.ar ? 0.7 : 0.8);
      g.save();
      g.beginPath(); g.rect(-20, y + i * T.h - T.px * 0.12, W + 40, T.h + T.px * 0.3); g.clip();
      g.fillStyle = couleur;
      // En arabe (lettres liées, sens mêlés), la ligne se lève d'un bloc ; sinon mot à mot.
      const larg = g.measureText(l).width, d0 = T.ar ? x - larg : x;
      let px = d0;
      const morceaux = T.ar || T.poids !== 800 ? [l] : l.split(' ');
      const espace = g.measureText('a b').width - g.measureText('ab').width;
      morceaux.forEach((mot) => {
        const k = expo((t - debut - n * pas) / fin);
        n += T.ar ? 2 : 1;
        if (k > 0) { g.textAlign = T.ar ? 'right' : 'left'; g.globalAlpha = Math.min(1, k * 2) * alpha; g.fillText(mot, T.ar ? x : px, base + (1 - k) * T.h * 1.15); }
        px += g.measureText(mot).width + espace;
      });
      g.restore();
    });
  }

  return {
    dispose() { gl?.fermer(); gl = null; ombres.clear(); dessins.clear(); },
    dessiner(ctx: G, c: Annonce, d: Plan, t: number, media: Media | null) {
      const { H, M } = d;
      const g = ctx;
      const photo = c.visuel === 'photo';
      const f = photo ? { bg: '#0b0b0c', fg: '#ffffff', ombre: 0.6 } : FONDS[c.fond];
      const intro = f.bg === '#0b0b0c' && !photo ? { bg: '#f3efe8', fg: '#17161a' } : { bg: '#0b0b0c', fg: '#ffffff' };
      const x0 = d.ar ? W - M : M;
      g.setTransform(K, 0, 0, K, 0, 0);
      g.globalAlpha = 1; g.imageSmoothingQuality = 'high';

      /* Ouverture : le nom se lève lettre à lettre au centre, puis l'aplat monte et le nom prend sa place. */
      const p = inOut((t - 700) / 650);
      const cap = mix(48, 30, p), larg = nomLargeur(cap);
      const lx = mix(W / 2, d.ar ? W - M - nomLargeur(30) / 2 : M + nomLargeur(30) / 2, p);
      const ly = mix(H / 2 - 24, d.haut, p);
      const nom = (couleur: string) => {
        if (t >= 700) { dessinerNom(g, cap, lx, ly, couleur); return; }
        g.save(); g.beginPath(); g.rect(0, ly - 4, W, cap + 8); g.clip();
        const ls = lettresNom(cap); let px = lx - larg / 2;
        ls.forEach((l, i) => {
          const k = expo((t - i * 45) / 480);
          g.save(); g.beginPath(); g.rect(px - 3, ly - 4, l.pas, cap + 8); g.clip(); g.translate(0, (1 - k) * (cap + 10)); dessinerNom(g, cap, lx, ly, couleur); g.restore();
          px += l.pas;
        });
        g.restore();
      };
      if (p < 1) { g.fillStyle = intro.bg; g.fillRect(0, 0, W, H); nom(intro.fg); }
      if (p <= 0) return;
      g.save();
      if (p < 1) { g.beginPath(); g.roundRect(0, H * (1 - p), W, H + 200, 90 * (1 - p)); g.clip(); }
      g.fillStyle = f.bg; g.fillRect(0, 0, W, H);

      if (photo) {
        couvrir(g, media || stock.salon, 0, 0, W, H, 1.16 - 0.12 * cubic(t / d.duree));
        g.fillStyle = 'rgba(11,11,12,.52)'; g.fillRect(0, 0, W, H);
      } else if (c.visuel === 'texte') {
        // Le S de la marque, immense et ton sur ton, glisse dans le bas.
        const k = expo((t - 900) / 1500), h = 620;
        g.globalAlpha = 0.08 * k;
        dessinerSymbole(g, h, (d.ar ? -0.1 : 0.3) * W + (1 - k) * 260 * (d.ar ? -1 : 1) - (d.ar ? h * S_RATIO * 0.1 : 0) + (t / 1000) * (d.ar ? 5 : -5), H - h * 0.95, f.fg);
        g.globalAlpha = 1;
      }
      nom(f.fg);
      if (d.objet) telephone(g, c, d, t, media);
      if (d.T) lignes(g, c, d.T, d.yT, t, d.tTitre, 70, f.fg, x0, 800);
      if (d.P) lignes(g, c, d.P, d.P.y, t, d.tPhrase, 90, f.fg, x0, 700, 0.82);

      d.L.forEach((l, i) => {
        const k = expo((t - d.tPoints - i * 220) / 700);
        if (k <= 0) return;
        const r = l.px * 0.7, dx = (1 - k) * -50 * (d.ar ? -1 : 1), cx = x0 + (d.ar ? -r : r) + dx;
        g.save(); g.globalAlpha = k;
        g.fillStyle = f.fg; g.beginPath(); g.arc(cx, l.y + l.haut / 2, r * mix(0.4, 1, k), 0, 7); g.fill();
        coche(g, cx, l.y + l.haut / 2, r * 0.95, (t - d.tPoints - i * 220 - 200) / 450, photo ? '#0b0b0c' : f.bg, l.px * 0.13);
        reglerTexte(g, c, 600, l.px, d.ar); g.textAlign = d.ar ? 'right' : 'left'; g.fillStyle = f.fg;
        l.l.forEach((s, j) => g.fillText(s, x0 + (d.ar ? -1 : 1) * l.px * 1.9 + dx, l.y + (l.haut - l.total) / 2 + j * l.h + l.h * 0.78));
        g.restore();
      });

      const b = (c.bouton || '').trim();
      if (b) {
        const k = expo((t - d.tBouton) / 800);
        if (k > 0) {
          const ab = ARABE.test(b) || d.ar;
          let px = 42; reglerTexte(g, c, 600, px, ab);
          while (px > 24 && g.measureText(b).width > W - 2 * M - 190) { px -= 2; reglerTexte(g, c, 600, px, ab); }
          const tw = g.measureText(b).width, h = 104, w = tw + 48 + 24 + 72 + 16, y = d.bas - h + (1 - k) * 90, x = d.ar ? W - M - w : M;
          g.save(); g.globalAlpha = Math.min(1, k * 1.5);
          if (d.objet) { g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = 40 * K; g.shadowOffsetY = 14 * K; }
          rond(g, x, y, w, h, h / 2, f.fg); g.shadowColor = 'transparent';
          const inv = photo ? '#0b0b0c' : f.bg;
          g.fillStyle = inv; g.textAlign = d.ar ? 'right' : 'left'; g.fillText(b, d.ar ? x + w - 48 : x + 48, y + h / 2 + px * 0.34);
          const ax = d.ar ? x + 16 + 36 : x + w - 16 - 36, s = d.ar ? -1 : 1;
          const pousse = t > d.tBouton + 900 ? Math.max(0, Math.sin((t - d.tBouton - 900) / 380)) * 5 : 0;
          g.beginPath(); g.arc(ax, y + h / 2, 36, 0, 7); g.fill();
          g.strokeStyle = f.fg; g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round';
          g.translate(ax + pousse * s, y + h / 2); g.scale(s, 1); g.beginPath(); g.moveTo(-14, 0); g.lineTo(13, 0); g.moveTo(2, -11); g.lineTo(13, 0); g.lineTo(2, 11); g.stroke();
          g.restore();
        }
      }
      g.restore();
    },
  };
}
