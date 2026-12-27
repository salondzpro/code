export * from './i18n';
export * from './wilayas';
export * from './geocode';
export * from './hours';
export * from './services';
export * from './categories';
export * from './money';
export * from './dates';
export * from './lateness';
export * from './booking';
export * from './phone';
export * from './demo';
export * from './brandLogos';
export * from './realtime';
export * from './reasons';
export * from './reports';
export * from './visibility';
export * from './reviewSummary';
export * from './reviews';
export * from './labels';
export * from './deposit';
export * from './alias';

export const APP_NAME = 'SalonDZ';
export const DEFAULT_LOCALE = 'fr' as const;
export const SUPPORTED_LOCALES = ['fr', 'ar'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

/** Limites images (4G moyenne → on compresse côté client avant upload). */
export const IMAGE_MAX_DIMENSION = 1600;
export const IMAGE_MAX_BYTES = 600 * 1024;
/** 6 photos de couverture et 6 réalisations au plus (19 déc. 2026, demande du propriétaire). */
export const SALON_MAX_PHOTOS = 6;
/** Réalisations (photos du travail réel), section séparée des couvertures et des prestations. */
export const SALON_MAX_WORKS = 6;
/** Plafonds du SERVEUR, plus larges : un salon qui en avait davantage avant le 19 déc. peut encore en retirer. */
export const SALON_PHOTOS_SERVER_MAX = 8;
export const SALON_WORKS_SERVER_MAX = 40;

/** Buckets Supabase Storage. */
export const STORAGE_BUCKETS = { salons: 'salons', avatars: 'avatars', deposits: 'deposits', marketing: 'marketing', references: 'references' } as const;
/** Photo d'exemple jointe à une réservation : image allégée par le site, seau privé, effacée 90 jours après le rendez-vous. */
export const REFERENCE_PHOTO_MAX_BYTES = 4 * 1024 * 1024;
export const REFERENCE_PHOTO_TYPES = ['image/webp', 'image/jpeg', 'image/png'] as const;
export const REFERENCE_PHOTO_TTL_DAYS = 90;
/** Photos d'exemple au plus par rendez-vous. */
export const REFERENCE_PHOTO_MAX = 2;
export * from './acquisition';
export * from './serviceTemplates';
export * from './publicLinks';
export * from './loyalty';
export * from './promos';
export * from './plans';
export * from './bookingGuard';
export * from './proMessages';
export * from './notifModels';
export * from './metiers';
export * from './moteur';
export * from './email';
export * from './reseaux';
export * from './reelCollab';
export * from './saison';
