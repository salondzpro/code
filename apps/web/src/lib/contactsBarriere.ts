/**
 * Passage de relais entre la fenêtre « contacts » (`ContactsGate`) et la demande de notifications :
 * les deux ne se superposent jamais, les contacts passent d'abord. Petit magasin en module, lu par
 * `useSyncExternalStore` côté notifications.
 */
let actif = false;
const ecouteurs = new Set<() => void>();

export const contactsBarriere = {
  get: () => actif,
  set(v: boolean) {
    if (actif === v) return;
    actif = v;
    ecouteurs.forEach((f) => f());
  },
  subscribe(f: () => void) {
    ecouteurs.add(f);
    return () => {
      ecouteurs.delete(f);
    };
  },
};
