/**
 * LOGO DE SALON DZ — SOURCE UNIQUE (4 déc. 2026, logo définitif fourni par le propriétaire).
 *
 * Le « S » (barres horizontales, boucle du haut à gauche, boucle du bas plus large à droite, bouts
 * biseautés) et « SALON DZ » en capitales larges très espacées (Archivo 125 %, en tracés : aucune
 * police à charger). L'application professionnelle ajoute « PRO » DESSOUS.
 *
 * Tout ce qui montre la marque passe par ici : `components/Wordmark.tsx` (site et applications),
 * `launchAnimation.ts`, et les scripts d'images (`scripts/make-capacitor-icons.mjs`,
 * `scripts/make-og-image.mjs`, favicon) qui importent ce fichier tel quel (Node retire les types).
 * Tracés dans `logo.data.json`, refaits par `maquettes/logo/final/make_final.py`.
 */
import data from './logo.data.json' with { type: 'json' };

export const LOGO_INK = '#111214';

interface Glyph {
  ch: string;
  d: string;
  adv: number;
  track: number;
  x0: number;
}

const NOM = data.nom as Glyph[];
const PRO = data.pro as Glyph[];
/** Largeur / hauteur du « S ». */
export const S_RATIO = data.s.w / data.s.h;

/** Largeur d'une ligne de capitales, pour une hauteur de capitale `cap` (sans l'approche finale). */
function largeur(glyphs: Glyph[], cap: number): number {
  const k = cap / 100;
  const total = glyphs.reduce((s, g, i) => s + g.adv + (i < glyphs.length - 1 ? g.track : 0), 0);
  return (total - glyphs[0]!.x0 - 6) * k;
}
export const nomLargeur = (cap: number) => largeur(NOM, cap);
export const proLargeur = (cap: number) => largeur(PRO, cap);

/** Une ligne de capitales : haut des capitales en `y`, bord gauche de la première lettre en `x`. */
function ligne(glyphs: Glyph[], cap: number, x: number, y: number, couleur: string): string {
  const k = cap / 100;
  let cx = -glyphs[0]!.x0;
  const d: string[] = [];
  glyphs.forEach((g, i) => {
    if (g.d) d.push(`<path transform="translate(${(x + cx * k).toFixed(2)} ${y.toFixed(2)}) scale(${k.toFixed(4)})" d="${g.d}"/>`);
    cx += g.adv + (i < glyphs.length - 1 ? g.track : 0);
  });
  return `<g fill="${couleur}">${d.join('')}</g>`;
}
export const nomLigne = (cap: number, x: number, y: number, couleur: string) => ligne(NOM, cap, x, y, couleur);
export const proLigne = (cap: number, x: number, y: number, couleur: string) => ligne(PRO, cap, x, y, couleur);

/** Le « S » de hauteur `h`, coin haut-gauche en (`x`, `y`). */
export function symbole(h: number, x: number, y: number, couleur: string): string {
  const k = h / data.s.h;
  return `<path fill="${couleur}" transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${k.toFixed(4)})" d="${data.s.d}"/>`;
}

/** Les lettres de « SALON DZ » une à une (animation d'ouverture) : tracé et place de chacune. */
export function lettresNom(cap: number): { ch: string; svg: string; w: number; pas: number }[] {
  const k = cap / 100;
  return NOM.map((g, i) => ({
    ch: g.ch,
    w: g.adv * k,
    pas: (g.adv + (i < NOM.length - 1 ? g.track : 0)) * k,
    svg: g.d
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g.adv.toFixed(1)} 100" width="${(g.adv * k).toFixed(2)}" height="${cap}"><path fill="currentColor" d="${g.d}"/></svg>`
      : '',
  }));
}

export type FormeLogo = 'symbole' | 'nom' | 'empile';

/**
 * Le logo complet en SVG autonome. `nom` : la ligne « SALON DZ » (+ « PRO » dessous en `pro`) ;
 * `symbole` : le « S » seul (+ « PRO ») ; `empile` : le « S » au-dessus du nom, comme le logo fourni.
 * Hauteur de capitale du nom = 100 : la taille réelle se règle par `width`/`height` du `<svg>`.
 */
export function logoSvg({ forme = 'nom', couleur = LOGO_INK, pro = false, fond }: { forme?: FormeLogo; couleur?: string; pro?: boolean; fond?: string } = {}): {
  svg: string;
  w: number;
  h: number;
} {
  const cap = 100;
  const capPro = 62;
  let w = 0;
  let h = 0;
  let corps = '';
  if (forme === 'nom') {
    w = nomLargeur(cap);
    corps = nomLigne(cap, 0, 0, couleur);
    h = cap;
    if (pro) {
      corps += proLigne(capPro, (w - proLargeur(capPro)) / 2, cap + 70, couleur);
      h = cap + 70 + capPro;
    }
  } else if (forme === 'symbole') {
    const sh = 460;
    w = sh * S_RATIO;
    corps = symbole(sh, 0, 0, couleur);
    h = sh;
    if (pro) {
      const pc = 96;
      const pw = proLargeur(pc);
      w = Math.max(w, pw);
      corps = symbole(sh, (w - sh * S_RATIO) / 2, 0, couleur) + proLigne(pc, (w - pw) / 2, sh + 120, couleur);
      h = sh + 120 + pc;
    }
  } else {
    // Proportions du logo fourni : « S » de 211 au-dessus d'un nom de capitale 45,4, écart 92,7.
    const sh = (cap * 211) / 45.4;
    const gap = (cap * 92.7) / 45.4;
    w = nomLargeur(cap);
    corps = symbole(sh, (w - sh * S_RATIO) / 2, 0, couleur) + nomLigne(cap, 0, sh + gap, couleur);
    h = sh + gap + cap;
    if (pro) {
      corps += proLigne(capPro, (w - proLargeur(capPro)) / 2, h + 80, couleur);
      h += 80 + capPro;
    }
  }
  const bg = fond ? `<rect x="-1" y="-1" width="${(w + 2).toFixed(1)}" height="${(h + 2).toFixed(1)}" fill="${fond}"/>` : '';
  return {
    w,
    h,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" role="img" aria-label="Salon DZ${pro ? ' Pro' : ''}">${bg}${corps}</svg>`,
  };
}

/**
 * Icône d'application carrée de côté `taille` : fond d'encre, « S » blanc ; « PRO » dessous pour
 * l'application professionnelle. `zone` = part du carré occupée par le dessin (adaptatif Android :
 * zone sûre plus petite ; `fond` nul = transparent, pour le premier plan adaptatif).
 */
export function iconeSvg({ taille, pro = false, zone = 0.6, fond = LOGO_INK, couleur = '#ffffff' }: { taille: number; pro?: boolean; zone?: number; fond?: string | null; couleur?: string }): string {
  const t = taille;
  const sh = t * zone * (pro ? 0.52 : 0.68);
  const sw = sh * S_RATIO;
  let corps: string;
  if (pro) {
    const pc = sh * 0.22;
    const pw = proLargeur(pc);
    const gap = sh * 0.26;
    const top = (t - (sh + gap + pc)) / 2;
    corps = symbole(sh, (t - sw) / 2, top, couleur) + proLigne(pc, (t - pw) / 2, top + sh + gap, couleur);
  } else {
    corps = symbole(sh, (t - sw) / 2, (t - sh) / 2, couleur);
  }
  const bg = fond ? `<rect width="${t}" height="${t}" fill="${fond}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" width="${t}" height="${t}">${bg}${corps}</svg>`;
}

/* ---------- Sur un canvas (étiquettes à imprimer, images générées dans le navigateur) ---------- */

/** Le « S » de hauteur `h`, coin haut-gauche en (`x`, `y`). */
export function dessinerSymbole(ctx: CanvasRenderingContext2D, h: number, x: number, y: number, couleur: string): void {
  const k = h / data.s.h;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.fillStyle = couleur;
  ctx.fill(new Path2D(data.s.d));
  ctx.restore();
}

/** « SALON DZ » (capitales de hauteur `cap`), centré horizontalement sur `cx`, haut des capitales en `y`. */
export function dessinerNom(ctx: CanvasRenderingContext2D, cap: number, cx: number, y: number, couleur: string): void {
  const k = cap / 100;
  let x = cx - nomLargeur(cap) / 2 - NOM[0]!.x0 * k;
  ctx.save();
  ctx.fillStyle = couleur;
  NOM.forEach((g, i) => {
    if (g.d) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(k, k);
      ctx.fill(new Path2D(g.d));
      ctx.restore();
    }
    x += (g.adv + (i < NOM.length - 1 ? g.track : 0)) * k;
  });
  ctx.restore();
}
