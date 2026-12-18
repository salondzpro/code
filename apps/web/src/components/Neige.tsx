/**
 * NOËL DANS L'ESPACE PRO (11 déc. 2026, demande du propriétaire : « l'application des professionnels un
 * peu en mode Noël, pour l'occasion uniquement »). Réglé par le super admin (/admin/theme : automatique
 * du 1er décembre au 7 janvier, original, ou Noël) — `useThemeNoel`.
 *
 * `Neige` : une neige fine qui tombe dans l'en-tête de l'accueil — points et petits flocons gris-bleu
 * (`--wallet-neige`), lents, à peine visibles, jamais sous le doigt (`pointer-events: none`). Positions et
 * vitesses fixes (pas de hasard : l'écran ne « saute » pas d'un rendu à l'autre). Rien ne tombe sous
 * `prefers-reduced-motion`.
 */
import { useTheme } from '@salondz/api-client';

export function useThemeNoel(enabled = true): boolean {
  return useTheme(enabled).data?.theme === 'noel';
}

/** x (%), durée (s), décalage (s), taille (px), opacité, dérive (px), flocon (sinon point). */
const FLOCONS: [number, number, number, number, number, number, boolean][] = [
  [4, 13, -2, 3, 0.7, 14, false],
  [11, 17, -9, 9, 0.6, -10, true],
  [19, 12, -5, 2.5, 0.8, 8, false],
  [27, 15, -12, 4, 0.55, -12, false],
  [35, 19, -3, 10, 0.5, 12, true],
  [43, 14, -8, 3, 0.75, -8, false],
  [51, 16, -14, 2.5, 0.6, 10, false],
  [58, 18, -6, 8, 0.55, -14, true],
  [66, 13, -11, 3.5, 0.7, 9, false],
  [73, 17, -1, 2.5, 0.65, -9, false],
  [80, 15, -7, 11, 0.5, 11, true],
  [87, 12, -13, 3, 0.75, -7, false],
  [93, 18, -4, 4, 0.6, 13, false],
  [97, 16, -10, 8, 0.5, -11, true],
];

export function Neige() {
  return (
    <div className="neige" aria-hidden>
      {/* Plus aucun flocon dessiné (19 déc. 2026, demande du propriétaire) : de simples points. */}
      {FLOCONS.filter((f) => !f[6]).map(([x, d, t, s, o, dx, flocon], i) => (
        <i
          key={i}
          className={flocon ? 'fl' : undefined}
          style={{ ['--x' as string]: `${x}%`, ['--d' as string]: `${d}s`, ['--t' as string]: `${t}s`, ['--s' as string]: `${s}px`, ['--o' as string]: o, ['--dx' as string]: `${dx}px` }}
        >
          {flocon && (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M12 5.5l-2-2M12 5.5l2-2M12 18.5l-2 2M12 18.5l2 2" />
            </svg>
          )}
        </i>
      ))}
    </div>
  );
}
