/**
 * LOGO DU PROFESSIONNEL SUR LA CARTE WALLET (24 déc. 2026, demande du propriétaire) : sa photo de profil
 * (`salons.logo_url`), recadrée en carré et réduite aux trois échelles du bandeau (`strip.ts` la pose en rond).
 *
 * Jamais bloquant : image absente, illisible ou trop lente → `null`, la carte garde son dessin sans logo.
 * Seules les images de NOTRE stockage sont lues : `logo_url` est une adresse libre, le serveur n'a pas à
 * visiter n'importe quel site à la demande.
 */
import { config } from '../../config';
import type { StripLogo } from './strip';

/** Côté du logo dans le bandeau, en points. */
export const LOGO_PT = 62;
const MAX_OCTETS = 8 * 1024 * 1024;
const cache = new Map<string, StripLogo>();

function autorisee(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.host === new URL(config.SUPABASE_URL).host && u.pathname.startsWith('/storage/v1/object/public/');
  } catch {
    return false;
  }
}

export async function chargerLogo(url: string | null): Promise<StripLogo | null> {
  if (!url || !autorisee(url)) return null;
  const connu = cache.get(url);
  if (connu) return connu;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: 'error' });
    if (!r.ok || Number(r.headers.get('content-length') ?? 0) > MAX_OCTETS) return null;
    const src = Buffer.from(await r.arrayBuffer());
    if (src.length > MAX_OCTETS) return null;
    // Chargé à la demande : si la bibliothèque manquait, seule cette carte perdrait son logo.
    const { default: sharp } = await import('sharp');
    const rendu = (n: number) =>
      sharp(src, { limitInputPixels: 40_000_000 }).rotate().resize(n, n, { fit: 'cover' }).flatten({ background: '#ffffff' }).toColourspace('srgb').removeAlpha().raw().toBuffer();
    const [x1, x2, x3] = await Promise.all([rendu(LOGO_PT), rendu(LOGO_PT * 2), rendu(LOGO_PT * 3)]);
    const logo: StripLogo = { cle: url, px: { 1: x1!, 2: x2!, 3: x3! } };
    if (cache.size >= 100) cache.clear();
    cache.set(url, logo);
    return logo;
  } catch {
    return null;
  }
}
