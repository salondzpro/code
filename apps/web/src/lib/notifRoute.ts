/**
 * OÙ OUVRIR UNE NOTIFICATION (2 déc. 2026, demande du propriétaire : « au bon endroit, vers la bonne
 * cible, pour chaque type »). Le serveur pose `data.url` dans l'espace du destinataire
 * (`apps/api/src/lib/pushContent.ts`) ; ceci est le FILET côté application : une adresse de l'autre
 * espace (notification ancienne, type oublié) est ramenée dans le bon — un rendez-vous reste le même
 * rendez-vous, vu côté pro ou côté client — plutôt que d'afficher « Page introuvable ».
 */
import { estCheminPro } from './portail';

const RDV = /^\/(?:pro\/)?rendez-vous\/([^/?#]+)/;

export function cheminNotif(url: unknown, bookingId: string | null | undefined, pro: boolean): string {
  const u = typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') ? url : null;
  if (u && estCheminPro(u) === pro) return u;
  const id = (u && RDV.exec(u)?.[1]) || bookingId || null;
  if (id) return pro ? `/pro/rendez-vous/${id}` : `/rendez-vous/${id}`;
  return pro ? '/pro' : '/notifications';
}
