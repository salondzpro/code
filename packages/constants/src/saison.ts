/**
 * THÈME DE SAISON (11 déc. 2026, demande du propriétaire) — UN réglage du super admin pour tout ce qui
 * se décore à Noël : l'espace des professionnels (neige sur l'accueil, « Bonnes fêtes ») et les cartes
 * Apple Wallet des clientes (flocons, éclats dorés).
 *   - `auto`     : Noël du 1er décembre au 7 janvier (heure d'Alger), l'original le reste de l'année ;
 *   - `original` : jamais de décor de Noël ;
 *   - `noel`     : décor de Noël quelle que soit la date.
 * Réglé dans /admin/theme (`app_settings.theme_saison`), lu par `GET /v1/theme`.
 */
export type ThemeMode = 'auto' | 'original' | 'noel';
export type ThemeActif = 'original' | 'noel';

export const THEME_MODES: readonly ThemeMode[] = ['auto', 'original', 'noel'];
export const THEME_MODE_DEFAUT: ThemeMode = 'auto';

/** Du 1er décembre au 7 janvier inclus, heure d'Alger. */
export function enPeriodeDeFetes(now: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat('en-CA', { month: 'numeric', day: 'numeric', timeZone: 'Africa/Algiers' }).formatToParts(now);
  const m = Number(parts.find((p) => p.type === 'month')?.value);
  const d = Number(parts.find((p) => p.type === 'day')?.value);
  return m === 12 || (m === 1 && d <= 7);
}

/** Le thème à afficher maintenant pour un réglage donné. */
export function themeActif(mode: ThemeMode, now: Date = new Date()): ThemeActif {
  if (mode === 'original') return 'original';
  if (mode === 'noel') return 'noel';
  return enPeriodeDeFetes(now) ? 'noel' : 'original';
}

export const normalizeThemeMode = (x: unknown): ThemeMode => (x === 'original' || x === 'noel' || x === 'auto' ? x : THEME_MODE_DEFAUT);
