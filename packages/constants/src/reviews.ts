/**
 * Règles des avis (27 déc. 2026). Un avis vient TOUJOURS de la personne : aucun avis par défaut, aucune
 * étoile présélectionnée. Sans réponse, rien ne s'affiche et la note ne bouge pas.
 */
/** L'auteur peut modifier son avis pendant ce délai, puis il est définitif (contrôlé par le serveur). */
export const REVIEW_EDIT_DAYS = 7;
/** Relance unique, tant d'heures après la fin du rendez-vous, si la personne n'a pas noté. */
export const REVIEW_REMINDER_HOURS = 24;
/** Au-delà, la relance n'a plus de sens : on ne rattrape pas l'historique. */
export const REVIEW_REMINDER_MAX_HOURS = 36;
/** La relance ne part que le jour, à l'heure d'Alger : la fenêtre de 36 h laisse passer la nuit. */
export function reviewReminderHour(now = Date.now()): boolean {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Algiers', hour: '2-digit', hourCycle: 'h23' }).format(new Date(now)));
  return h >= 9 && h < 21;
}

const DAY_MS = 86_400_000;

/** Instant (ms) où l'avis devient définitif. */
export function reviewEditableUntil(createdAt: string): number {
  return new Date(createdAt).getTime() + REVIEW_EDIT_DAYS * DAY_MS;
}

/** Jours restants pour modifier (arrondi au jour supérieur), 0 quand l'avis est définitif. */
export function reviewEditDaysLeft(createdAt: string, now = Date.now()): number {
  return Math.max(0, Math.ceil((reviewEditableUntil(createdAt) - now) / DAY_MS));
}
