/**
 * ACCORD DONNÉ À L'INSCRIPTION (8 déc. 2026, demande du propriétaire) : la case « J'accepte les CGU »
 * de l'inscription mentionne l'import des contacts dans le carnet privé ; la cocher vaut accord.
 * Le drapeau est posé au moment de créer le compte (le compte n'est connu qu'après), puis consommé
 * par `ContactsGate` à la première ouverture de l'application : une seule question du système, sans
 * fenêtre intermédiaire. Un compte créé sans cette case (Google, Apple, ancien compte) n'a PAS donné
 * cet accord : rien n'est demandé, l'écran « Mes contacts » reste le seul endroit pour importer.
 */
const CLE = 'salondz:contacts:accord';

export function accordContacts(): void {
  try {
    localStorage.setItem(CLE, '1');
  } catch {
    /* rien */
  }
}
export const accordDonne = (): boolean => {
  try {
    return localStorage.getItem(CLE) === '1';
  } catch {
    return false;
  }
};
export function accordConsomme(): void {
  try {
    localStorage.removeItem(CLE);
  } catch {
    /* rien */
  }
}
