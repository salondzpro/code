/**
 * MONTRER LA FAUTE (11 déc. 2026, demande du propriétaire : « focus là où il y a le problème, et
 * clignotant ») — UNE fonction pour tout le projet, appelée APRÈS un envoi refusé (jamais à
 * l'ouverture d'un écran : la règle « pas de focus automatique » reste entière).
 *
 * 1. fait défiler jusqu'à la ligne (centrée) ;
 * 2. la fait clignoter trois fois (`.ligne-clignote`, fin de `claude.css`, coupé sous
 *    `prefers-reduced-motion`) ;
 * 3. place le curseur dans le champ à corriger, s'il est donné (le clavier s'ouvre : c'est la suite
 *    logique du geste de la personne).
 */
export function montrerFaute(ligne: HTMLElement | null, champ?: HTMLElement | null): void {
  if (!ligne) return;
  requestAnimationFrame(() => {
    ligne.scrollIntoView({ behavior: 'smooth', block: 'center' });
    // Relancer l'animation même si la ligne clignotait déjà (deuxième essai raté).
    ligne.classList.remove('ligne-clignote');
    void ligne.offsetWidth;
    ligne.classList.add('ligne-clignote');
    window.setTimeout(() => ligne.classList.remove('ligne-clignote'), 2200);
    if (champ) window.setTimeout(() => champ.focus({ preventScroll: true }), 350);
  });
}
