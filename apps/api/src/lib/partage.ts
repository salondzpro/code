/**
 * RÉPONSE PARTAGÉE (24 déc. 2026) : une même lecture PUBLIQUE et coûteuse, demandée par plusieurs personnes
 * au même instant, n'est calculée qu'une fois, puis resservie quelques secondes. Sans cela, une publicité
 * qui amène quarante visiteurs lançait quarante recherches identiques, et la base saturait.
 * Passé `dureeMs`, la réponse est encore servie TOUT DE SUITE jusqu'à `encoreMs`, pendant qu'UN seul calcul
 * la rafraîchit : personne n'attend. Un rafraîchissement raté garde l'ancienne, qui finit par expirer.
 * Jamais pour une réponse qui dépend de la personne. Une erreur n'est jamais retenue.
 */
const MAX = 300;

interface Entree<T> {
  frais: number;
  fin: number;
  valeur: Promise<T>;
  enCours: boolean;
}

export function partager<T>(dureeMs: number, encoreMs = dureeMs): (cle: string, calcul: () => Promise<T>) => Promise<T> {
  const memo = new Map<string, Entree<T>>();
  const retenir = (e: Entree<T>) => {
    e.frais = Date.now() + dureeMs;
    e.fin = Date.now() + Math.max(dureeMs, encoreMs);
  };
  return (cle, calcul) => {
    const vu = memo.get(cle);
    const t = Date.now();
    if (vu && vu.fin > t) {
      if (vu.frais <= t && !vu.enCours) {
        vu.enCours = true;
        const neuve = calcul();
        neuve
          .then(
            () => {
              vu.valeur = neuve;
              retenir(vu);
            },
            () => undefined,
          )
          .finally(() => (vu.enCours = false));
      }
      return vu.valeur;
    }
    const valeur = calcul();
    const entree: Entree<T> = { frais: Infinity, fin: Infinity, valeur, enCours: false };
    memo.delete(cle);
    memo.set(cle, entree);
    if (memo.size > MAX) memo.delete(memo.keys().next().value!);
    valeur.then(
      () => retenir(entree),
      () => memo.get(cle) === entree && memo.delete(cle),
    );
    return valeur;
  };
}
