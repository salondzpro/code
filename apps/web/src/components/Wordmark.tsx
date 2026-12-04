/**
 * Logo « Salon DZ », en UN SEUL endroit (règle « zéro doublon »). LOGO DÉFINITIF du 4 déc. 2026,
 * fourni par le propriétaire : le « S » à barres horizontales et « SALON DZ » en capitales larges
 * très espacées, une seule couleur (encre sur fond clair, blanc sur fond foncé avec `light`). L'espace
 * professionnel ajoute « PRO » DESSOUS (`pro`). Tracés et proportions : `lib/logo.ts` (mêmes tracés
 * que les icônes des applications, l'écran de démarrage et les images de partage).
 *
 * `size` garde son ancienne échelle (taille de police en rem) : la hauteur des capitales en découle.
 */
import { useMemo } from 'react';
import { logoSvg, type FormeLogo } from '@/lib/logo';

export function Wordmark({
  size = 1.429,
  className = '',
  light = false,
  pro = false,
  forme = 'nom',
}: {
  size?: number;
  className?: string;
  /** Posé sur une photo ou un fond sombre. */
  light?: boolean;
  /** Application professionnelle : « PRO » sous le logo. */
  pro?: boolean;
  /** `nom` (ligne), `symbole` (le « S » seul) ou `empile` (le « S » au-dessus du nom). */
  forme?: FormeLogo;
}) {
  const logo = useMemo(() => logoSvg({ forme, pro, couleur: 'currentColor' }), [forme, pro]);
  // Hauteur des capitales ≈ 0,62 de l'ancienne taille de police ; le reste suit les proportions.
  const cap = forme === 'nom' ? size * 0.62 : size * 0.62 * (forme === 'symbole' ? 4.6 : 1);
  const unite = forme === 'symbole' ? 460 : 100;
  return (
    // La marque s'écrit de gauche à droite dans toutes les langues.
    <span
      dir="ltr"
      role="img"
      aria-label={pro ? 'Salon DZ Pro' : 'Salon DZ'}
      className={`sdz-logo${light ? ' light' : ''} ${className}`}
      style={{ height: `${((cap * logo.h) / unite).toFixed(3)}rem` }}
      dangerouslySetInnerHTML={{ __html: logo.svg.replace(/ role="img" aria-label="[^"]*"/, ' aria-hidden="true"') }}
    />
  );
}
