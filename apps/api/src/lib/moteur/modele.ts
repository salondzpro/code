/**
 * Étage PRÉDICTIF du moteur (11 déc. 2026) : régression logistique sur les décisions réelles closes,
 * cible = rendez-vous RÉALISÉ. Pur calcul, sans dépendance ni base (testable seul).
 *
 * Règles de mise en service (« ne déploie pas de modèle non validé ») :
 *   - entraînée seulement au-delà des seuils `MOTEUR_PORTES.predictif` ;
 *   - évaluée sur 20 % des décisions mises de côté (seau stable de l'identifiant) ;
 *   - PROMUE seulement si elle bat la référence (taux moyen) en perte logarithmique ET atteint une AUC
 *     de 0,60 ; sinon gardée pour lecture, jamais utilisée ;
 *   - chaque modèle est VERSIONNÉ (poids, variables, mesures) ; revenir en arrière = activer une autre
 *     version ou aucune (`/admin/moteur`).
 */
import { createHash } from 'node:crypto';

export interface Exemple {
  id: string;
  policy: string;
  arm: string;
  context: Record<string, unknown>;
  y: 0 | 1;
}

export interface Modele {
  version: string;
  creeLe: string;
  variables: string[];
  poids: number[];
  biais: number;
  mesures: { n: number; nTest: number; aucTest: number; loglossTest: number; loglossReference: number; tauxBase: number };
  valide: boolean;
}

const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d);

/** Variables d'une décision (avec le bras envisagé). Une valeur inconnue vaut 0. */
export function variables(policy: string, arm: string, c: Record<string, unknown>): Record<string, number> {
  const v: Record<string, number> = {
    [`politique=${policy}`]: 1,
    [`bras=${policy}:${arm}`]: 1,
    [`etape=${String(c.etape ?? '')}`]: 1,
    [`marche=${String(c.marche ?? '')}`]: 1,
    [`langue=${String(c.langue ?? 'fr')}`]: 1,
    valeur: Math.log1p(num(c.valeur)) / 10,
    jours: Math.min(num(c.jours), 365) / 100,
    visites: Math.log1p(num(c.visites)),
    ratio: Math.min(num(c.ratio), 6) / 3,
    creneau: c.creneau ? 1 : 0,
    soir: num(c.heure, 12) >= 17 ? 1 : 0,
  };
  return v;
}

const sigmoide = (z: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));

export function predire(m: Pick<Modele, 'variables' | 'poids' | 'biais'>, x: Record<string, number>): number {
  let z = m.biais;
  m.variables.forEach((nom, i) => {
    const xi = x[nom];
    if (xi) z += m.poids[i]! * xi;
  });
  return sigmoide(z);
}

function logloss(ps: number[], ys: number[]): number {
  let s = 0;
  ps.forEach((p, i) => {
    const q = Math.min(1 - 1e-6, Math.max(1e-6, p));
    s += ys[i] ? -Math.log(q) : -Math.log(1 - q);
  });
  return s / Math.max(1, ps.length);
}

/** AUC par les rangs (Mann-Whitney). 0,5 = hasard. */
export function auc(ps: number[], ys: number[]): number {
  const paires = ps.map((p, i) => ({ p, y: ys[i]! })).sort((a, b) => a.p - b.p);
  let rangPositifs = 0;
  let positifs = 0;
  paires.forEach((x, i) => {
    if (x.y) {
      rangPositifs += i + 1;
      positifs += 1;
    }
  });
  const negatifs = paires.length - positifs;
  if (!positifs || !negatifs) return 0.5;
  return (rangPositifs - (positifs * (positifs + 1)) / 2) / (positifs * negatifs);
}

const enTest = (id: string) => createHash('sha256').update(`test:${id}`).digest().readUInt8(0) % 5 === 0;

/** Entraîne, évalue et dit si le modèle mérite d'être utilisé. */
export function entrainer(exemples: Exemple[], opts: { iterations?: number; pas?: number; l2?: number } = {}): Modele {
  const iterations = opts.iterations ?? 400;
  const pas = opts.pas ?? 0.5;
  const l2 = opts.l2 ?? 0.01;
  const xs = exemples.map((e) => variables(e.policy, e.arm, e.context));
  const noms = [...new Set(xs.flatMap((x) => Object.keys(x)))].sort();
  const idx = new Map(noms.map((n, i) => [n, i]));
  const test = exemples.map((e) => enTest(e.id));
  const ap = exemples.map((_, i) => i).filter((i) => !test[i]);
  const te = exemples.map((_, i) => i).filter((i) => test[i]);
  const ys = exemples.map((e) => e.y);
  const tauxBase = ap.reduce((s, i) => s + ys[i]!, 0) / Math.max(1, ap.length);
  const w = new Array(noms.length).fill(0);
  let b = Math.log((tauxBase + 1e-3) / (1 - tauxBase + 1e-3));
  for (let it = 0; it < iterations; it++) {
    const g = new Array(noms.length).fill(0);
    let gb = 0;
    for (const i of ap) {
      const x = xs[i]!;
      let z = b;
      for (const [k, v] of Object.entries(x)) z += w[idx.get(k)!]! * v;
      const err = sigmoide(z) - ys[i]!;
      gb += err;
      for (const [k, v] of Object.entries(x)) g[idx.get(k)!] += err * v;
    }
    const n = Math.max(1, ap.length);
    for (let j = 0; j < w.length; j++) w[j] -= pas * (g[j]! / n + l2 * w[j]!);
    b -= pas * (gb / n);
  }
  const m = { variables: noms, poids: w.map((x) => Number(x.toFixed(5))), biais: Number(b.toFixed(5)) };
  const psTest = te.map((i) => predire(m, xs[i]!));
  const ysTest = te.map((i) => ys[i]!);
  const loglossTest = logloss(psTest, ysTest);
  const loglossReference = logloss(psTest.map(() => tauxBase), ysTest);
  const aucTest = auc(psTest, ysTest);
  return {
    version: `m-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}`,
    creeLe: new Date().toISOString(),
    ...m,
    mesures: { n: exemples.length, nTest: te.length, aucTest: Number(aucTest.toFixed(3)), loglossTest: Number(loglossTest.toFixed(4)), loglossReference: Number(loglossReference.toFixed(4)), tauxBase: Number(tauxBase.toFixed(4)) },
    valide: te.length >= 50 && aucTest >= 0.6 && loglossTest < loglossReference * 0.98,
  };
}

/**
 * ÉVALUATION HORS LIGNE (pondération inverse par la propension) : ce qu'aurait rapporté une politique
 * CIBLE si elle avait décidé à la place de la politique journalisée, sur les seules décisions où elle
 * aurait fait le même choix. Préalable à tout apprentissage par renforcement : on n'essaie jamais en
 * réel une politique qu'on n'a pas d'abord évaluée sur le passé.
 */
export function evaluationIPS(
  logs: { bras: string; propension: number; succes: 0 | 1; choixCible: string }[],
): { n: number; valeurJournal: number; valeurCible: number | null; tailleEffective: number } | null {
  const ok = logs.filter((l) => l.propension > 0);
  if (!ok.length) return null;
  const valeurJournal = ok.reduce((s, l) => s + l.succes, 0) / ok.length;
  const poids = ok.map((l) => (l.bras === l.choixCible ? 1 / l.propension : 0));
  const somme = poids.reduce((s, x) => s + x, 0);
  const sommeCarres = poids.reduce((s, x) => s + x * x, 0);
  // Estimateur auto-normalisé (SNIPS) : moins de variance quand les propensions sont petites.
  const valeurCible = somme > 0 ? ok.reduce((s, l, i) => s + poids[i]! * l.succes, 0) / somme : null;
  return { n: ok.length, valeurJournal, valeurCible, tailleEffective: sommeCarres > 0 ? (somme * somme) / sommeCarres : 0 };
}
