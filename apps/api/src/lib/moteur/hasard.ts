/**
 * Statistique bayésienne du moteur de croissance — sans dépendance.
 *
 *  - `tirageBeta` : loi Bêta par deux lois Gamma (Marsaglia-Tsang), base de l'échantillonnage de Thompson.
 *  - `thompson`   : choisit un bras en tirant une probabilité dans le posterior de chacun ; rend aussi la
 *                   PROPENSION (probabilité de choisir ce bras, estimée par tirages) — indispensable pour
 *                   évaluer plus tard une autre politique sur les décisions passées (pondération inverse).
 *  - `seau`       : seau stable 0-99 d'un compte (groupe témoin), le même à chaque passage.
 *  - `uplift`     : effet réel d'une politique = taux des personnes contactées − taux du groupe témoin,
 *                   avec un intervalle crédible à 90 % et la probabilité que l'effet soit positif.
 */
import { createHash } from 'node:crypto';

/** Loi normale centrée réduite (Box-Muller). */
function normale(): number {
  let u = 0;
  while (u === 0) u = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
}

/** Loi Gamma(k, 1), Marsaglia-Tsang ; k < 1 par le relèvement de k + 1. */
export function tirageGamma(k: number): number {
  if (k < 1) return tirageGamma(k + 1) * Math.random() ** (1 / k);
  const d = k - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number;
    let v: number;
    do {
      x = normale();
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = Math.random();
    if (u < 1 - 0.0331 * x ** 4) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

export function tirageBeta(a: number, b: number): number {
  const x = tirageGamma(a);
  const y = tirageGamma(b);
  return x / (x + y);
}

export interface Bras {
  bras: string;
  /** Succès + a priori. */
  a: number;
  /** Échecs + a priori. */
  b: number;
}

export interface Choix {
  bras: string;
  /** Probabilité tirée pour le bras choisi (sert de valeur attendue). */
  tirage: number;
  /** Moyenne du posterior du bras choisi. */
  moyenne: number;
  /** Probabilité de choisir ce bras sous la politique actuelle (≈ 300 tirages). */
  propension: number;
}

export function thompson(bras: Bras[], tiragesPropension = 300): Choix {
  if (!bras.length) throw new Error('thompson : aucun bras');
  const tirer = () => {
    let meilleur = 0;
    let max = -1;
    const valeurs = bras.map((x) => tirageBeta(x.a, x.b));
    valeurs.forEach((v, i) => {
      if (v > max) {
        max = v;
        meilleur = i;
      }
    });
    return { i: meilleur, v: max };
  };
  const decision = tirer();
  let gagne = 0;
  if (bras.length === 1) gagne = tiragesPropension;
  else for (let n = 0; n < tiragesPropension; n++) if (tirer().i === decision.i) gagne += 1;
  const x = bras[decision.i]!;
  return { bras: x.bras, tirage: decision.v, moyenne: x.a / (x.a + x.b), propension: Math.max(gagne, 1) / tiragesPropension };
}

/** Seau stable 0-99 : le même compte tombe toujours dans le même seau pour un même sel. */
export function seau(userId: string, sel = 'moteur-v1'): number {
  const h = createHash('sha256').update(`${sel}:${userId}`).digest();
  return h.readUInt32BE(0) % 100;
}

export interface Uplift {
  /** Différence de taux (contactés − témoin), moyenne a posteriori. */
  moyenne: number;
  bas: number;
  haut: number;
  /** Probabilité que l'effet soit positif. */
  probPositif: number;
}

/**
 * Effet réel : Bêta(1 + succès, 1 + échecs) pour chaque groupe, différence par tirages.
 * Sans assez de cas, l'intervalle est large : c'est voulu, il dit qu'on ne sait pas encore.
 */
export function uplift(succesT: number, totalT: number, succesH: number, totalH: number, tirages = 4000): Uplift | null {
  if (totalT <= 0 || totalH <= 0) return null;
  const d: number[] = [];
  for (let i = 0; i < tirages; i++) {
    d.push(tirageBeta(1 + succesT, 1 + totalT - succesT) - tirageBeta(1 + succesH, 1 + totalH - succesH));
  }
  d.sort((x, y) => x - y);
  const moyenne = d.reduce((s, x) => s + x, 0) / d.length;
  return {
    moyenne,
    bas: d[Math.floor(tirages * 0.05)]!,
    haut: d[Math.floor(tirages * 0.95)]!,
    probPositif: d.filter((x) => x > 0).length / d.length,
  };
}
