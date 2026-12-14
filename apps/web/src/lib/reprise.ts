/**
 * REPRENDRE L'ÉCRAN APRÈS UN RECHARGEMENT (14 déc. 2026, signalé par le propriétaire : « j'ai touché la
 * notification et je n'ai pas été redirigé »). Toucher une notification ouvre l'application sur son
 * écran (`/pro?pub=1`), mais la mise à jour automatique (`liveUpdate.ts`) s'applique TOUT DE SUITE tant
 * que la personne n'a rien touché : l'application se recharge et repart de son accueil, la destination
 * est perdue. On retient donc l'écran (la destination d'une notification, ou l'écran courant au moment
 * de recharger) et on y retourne au redémarrage — une seule fois, et seulement s'il date de moins d'une
 * minute.
 */
const CLE = 'salondz:reprise';
const VALIDITE_MS = 60_000;

/**
 * Retient un écran à rouvrir après un rechargement imminent. `garderRecent` : ne remplace pas un écran
 * retenu il y a moins d'une minute (la destination d'une notification prime sur l'écran courant, dont
 * l'adresse a déjà pu perdre son paramètre une fois l'écran ouvert).
 */
export function retenirEcran(chemin: string, garderRecent = false): void {
  if (!chemin.startsWith('/') || chemin.startsWith('//')) return;
  try {
    if (garderRecent) {
      const v = JSON.parse(localStorage.getItem(CLE) ?? 'null') as { t?: number } | null;
      if (v?.t && Date.now() - v.t < VALIDITE_MS) return;
    }
    localStorage.setItem(CLE, JSON.stringify({ chemin, t: Date.now() }));
  } catch {
    /* stockage indisponible */
  }
}

/** L'écran courant, tel quel (adresse et paramètres). */
export const ecranCourant = (): string => `${location.pathname}${location.search}${location.hash}`;

/** Au démarrage : rouvre l'écran retenu s'il est récent, puis l'oublie. */
export function reprendreEcran(go: (chemin: string) => void): void {
  let v: { chemin?: string; t?: number } | null = null;
  try {
    v = JSON.parse(localStorage.getItem(CLE) ?? 'null');
    localStorage.removeItem(CLE);
  } catch {
    return;
  }
  if (!v?.chemin || !v.t || Date.now() - v.t > VALIDITE_MS) return;
  if (v.chemin !== ecranCourant()) go(v.chemin);
}
