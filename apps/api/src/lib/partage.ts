/**
 * RÉPONSE PARTAGÉE (24 déc. 2026) : une même lecture PUBLIQUE et coûteuse, demandée par plusieurs personnes
 * au même instant, n'est calculée qu'une fois, puis resservie quelques secondes. Sans cela, une publicité
 * qui amène quarante visiteurs lançait quarante recherches identiques, et la base saturait.
 * Jamais pour une réponse qui dépend de la personne. Une erreur n'est jamais retenue.
 */
const MAX = 300;

export function partager<T>(dureeMs: number): (cle: string, calcul: () => Promise<T>) => Promise<T> {
  const memo = new Map<string, { fin: number; valeur: Promise<T> }>();
  return (cle, calcul) => {
    const vu = memo.get(cle);
    if (vu && vu.fin > Date.now()) return vu.valeur;
    const valeur = calcul();
    const entree = { fin: Infinity, valeur };
    memo.delete(cle);
    memo.set(cle, entree);
    if (memo.size > MAX) memo.delete(memo.keys().next().value!);
    valeur.then(
      () => (entree.fin = Date.now() + dureeMs),
      () => memo.get(cle) === entree && memo.delete(cle),
    );
    return valeur;
  };
}
