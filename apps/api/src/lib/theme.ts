/**
 * THÈME DE SAISON (11 déc. 2026) — règles dans `packages/constants/src/saison.ts`.
 * Le réglage du super admin vit dans `app_settings.theme_saison` (`{ mode }`), gardé 30 s en mémoire :
 * il est lu à chaque carte Wallet fabriquée et à chaque ouverture de l'espace pro.
 */
import { normalizeThemeMode, themeActif, type ThemeActif, type ThemeMode } from '@salondz/constants';
import { db } from './supabase';

const KEY = 'theme_saison';
let cache: { mode: ThemeMode; at: number } | null = null;

export async function readThemeMode(): Promise<ThemeMode> {
  if (cache && Date.now() - cache.at < 30_000) return cache.mode;
  const r = await db.from('app_settings').select('value').eq('key', KEY).maybeSingle();
  let mode: ThemeMode = 'auto';
  try {
    mode = normalizeThemeMode(r.data?.value ? (JSON.parse(r.data.value as string) as { mode?: unknown }).mode : undefined);
  } catch {
    /* valeur illisible : automatique */
  }
  cache = { mode, at: Date.now() };
  return mode;
}

export async function writeThemeMode(mode: ThemeMode): Promise<void> {
  const r = await db.from('app_settings').upsert({ key: KEY, value: JSON.stringify({ mode }), updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (r.error) throw r.error;
  cache = { mode, at: Date.now() };
}

/** Le thème à afficher maintenant (réglage du super admin + date). */
export async function themeCourant(): Promise<ThemeActif> {
  return themeActif(await readThemeMode());
}
