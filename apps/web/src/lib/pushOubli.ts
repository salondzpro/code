/**
 * DÉCONNECTÉ = PLUS DE NOTIFICATIONS, MÊME HORS RÉSEAU (4 déc. 2026, demande du propriétaire).
 *
 * À la déconnexion, l'appareil est retiré des notifications du compte (`disableNativePush`,
 * `disableWebPush`). Sans réseau, ce retrait échoue : le jeton de l'appareil est alors gardé ICI, et
 * l'application le fait oublier par le serveur dès qu'elle retrouve le réseau (au démarrage et au
 * retour du réseau), sans session — `POST /v1/push-tokens/forget`. Rien d'autre n'est gardé.
 */
import type { ApiClient } from '@salondz/api-client';

const CLE = 'salondz:push:a-oublier';

function liste(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(CLE) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function ecrire(l: string[]): void {
  try {
    if (l.length) localStorage.setItem(CLE, JSON.stringify(l.slice(-10)));
    else localStorage.removeItem(CLE);
  } catch {
    /* stockage indisponible : rien de mieux à faire */
  }
}

/** Le retrait n'a pas pu partir : on le refera dès que possible. */
export function retenirAOublier(token: string): void {
  const l = liste();
  if (!l.includes(token)) ecrire([...l, token]);
}

/** Le jeton est de nouveau inscrit (nouvelle connexion) : il ne faut plus l'oublier. */
export function nePlusOublier(token: string): void {
  const l = liste();
  if (l.includes(token)) ecrire(l.filter((t) => t !== token));
}

let enCours = false;
/** Fait oublier par le serveur les appareils retenus. Jamais bloquant. */
export async function oublierEnAttente(api: ApiClient): Promise<void> {
  if (enCours) return;
  const l = liste();
  if (!l.length) return;
  enCours = true;
  try {
    const restent: string[] = [];
    for (const t of l) {
      try {
        await api.auth.forgetPushToken(t);
      } catch {
        restent.push(t);
      }
    }
    // Un jeton réinscrit entre-temps a été retiré de la liste : on ne le remet pas.
    const maintenant = liste();
    ecrire(restent.filter((t) => maintenant.includes(t)));
  } finally {
    enCours = false;
  }
}
