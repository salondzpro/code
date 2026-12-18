import { getLocale } from '@/i18n';

/** « Sam. 19 » comme sur la maquette. */
export function jourCourt(iso: string): string {
  const d = new Date(iso);
  const loc = getLocale() === 'ar' ? 'ar-DZ' : getLocale() === 'en' ? 'en-GB' : 'fr-FR';
  const j = d.toLocaleDateString(loc, { weekday: 'short', timeZone: 'Africa/Algiers' });
  const n = d.toLocaleDateString(loc, { day: 'numeric', timeZone: 'Africa/Algiers' });
  return `${j.charAt(0).toUpperCase()}${j.slice(1)} ${n}`;
}
