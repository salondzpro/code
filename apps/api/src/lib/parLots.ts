/**
 * LISTES D'IDENTIFIANTS PAR LOTS (24 déc. 2026). `.in('id', ids)` écrit chaque identifiant dans l'ADRESSE de
 * la requête : mesuré en production, 300 passent, 400 échouent. Toute liste qui grandit avec le nombre de
 * salons, de comptes ou de rendez-vous passe par ici, jamais par un `.in` direct.
 */
export const TAILLE_LOT = 100;

export function enLots<T>(liste: readonly T[], taille = TAILLE_LOT): T[][] {
  const lots: T[][] = [];
  for (let i = 0; i < liste.length; i += taille) lots.push(liste.slice(i, i + taille));
  return lots;
}

/** Même forme de réponse qu'une requête Supabase ; s'arrête à la première erreur. */
export async function parLots<I, T>(
  liste: readonly I[],
  requete: (lot: I[]) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<{ data: T[]; error: unknown }> {
  const data: T[] = [];
  for (const lot of enLots(liste)) {
    const r = await requete(lot);
    if (r.error) return { data, error: r.error };
    data.push(...(r.data ?? []));
  }
  return { data, error: null };
}
