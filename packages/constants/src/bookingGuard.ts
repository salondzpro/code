import type { GenderTarget } from './booking';

/**
 * BOUCLIER DE RÉSERVATION (26 nov. 2026, demande du propriétaire : « un client ne doit pas pouvoir
 * remplir le planning d'un professionnel ; détection des fraudes façon Uber »).
 *
 * Deux étages :
 *   1. Les LIMITES DU SALON, réglables par le pro (Règles de réservation) : nombre de prestations
 *      par rendez-vous (3 par défaut, 1 jusqu’au 5 déc. 2026) et nombre de rendez-vous à venir par client chez lui (2 par
 *      défaut). Gardées dans `app_settings` (`booking_guard:<salon>`), appliquées par le serveur.
 *   2. Le MOTEUR DE FRAUDE de la plateforme (`apps/api/src/lib/fraud.ts`) : un score de risque à
 *      chaque tentative (vitesse, rafales depuis une même adresse, demandes en attente empilées,
 *      réserver-annuler en boucle, compte neuf, refus répétés). Au-delà d'un seuil la tentative est
 *      refusée ; au-delà d'un second, le compte est SUSPENDU de toute réservation en ligne et ses
 *      réservations de rafale sont annulées au nom de la plateforme.
 */

export interface BookingGuard {
  /** Prestations au plus dans UN rendez-vous pris en ligne. */
  maxServices: number;
  /** Rendez-vous à venir (en attente ou confirmés) au plus par client chez ce salon. */
  maxUpcoming: number;
  /** La cliente peut joindre une photo d'exemple à sa réservation (22 déc. 2026). */
  clientPhotos: boolean;
}

// Assoupli le 5 déc. 2026 (demande du propriétaire) : 3 prestations (coupe + barbe + soin) et 2 rendez-vous
// à venir par client, par défaut ; chaque pro peut resserrer ou élargir dans ses Règles de réservation.
export const BOOKING_GUARD_DEFAULT: BookingGuard = { maxServices: 3, maxUpcoming: 2, clientPhotos: true };
export const BOOKING_GUARD_SERVICES_CHOICES = [1, 2, 3, 4, 5] as const;
/** Délai entre deux rendez-vous (`salons.buffer_minutes`), en minutes ; 0 = enchaîner. Choix rapides ; « Autre » se saisit à la minute. */
export const BUFFER_CHOICES = [0, 10] as const;
/** Maximum en base (0008). */
export const BUFFER_MAX = 120;
/** Annulation gratuite (`salons.cancel_min_hours`), en heures ; 0 = jusqu'au rendez-vous. « Autre » se saisit à l'heure. */
export const CANCEL_HOURS_CHOICES = [0, 1] as const;
export const CANCEL_HOURS_MAX = 168;

/**
 * Réglages de DÉPART d'un nouveau salon selon sa clientèle (22 déc. 2026, demande du propriétaire). Hommes :
 * prestations courtes (25 min en médiane), beaucoup d'heures au choix. Femmes : prestations plus longues, heures au
 * rythme de la prestation et annulation plus tôt (un trou de 2 h ne se remplit pas en une heure). Les salons
 * existants ne changent jamais tout seuls : l'écran Règles leur signale seulement le choix recommandé.
 */
export const reglesConseillees = (cible: GenderTarget | null | undefined) =>
  cible === 'women' ? { slotsByDuration: true, bufferMinutes: 0, cancelMinHours: 3 } : { slotsByDuration: false, bufferMinutes: 0, cancelMinHours: 1 };
export const BOOKING_GUARD_UPCOMING_CHOICES = [1, 2, 3, 5] as const;

export function cleanBookingGuard(x: Partial<BookingGuard> | null | undefined): BookingGuard {
  const pick = (v: unknown, choices: readonly number[], d: number) => {
    const n = Math.round(Number(v));
    return choices.includes(n) ? n : d;
  };
  return {
    maxServices: pick(x?.maxServices, BOOKING_GUARD_SERVICES_CHOICES, BOOKING_GUARD_DEFAULT.maxServices),
    maxUpcoming: pick(x?.maxUpcoming, BOOKING_GUARD_UPCOMING_CHOICES, BOOKING_GUARD_DEFAULT.maxUpcoming),
    clientPhotos: x?.clientPhotos !== false,
  };
}

/**
 * Seuils du moteur de fraude. Score = somme des signaux ; REFUS à partir de `refuse`, SUSPENSION
 * du compte à partir de `block`. Réglés pour qu'un client normal (une réservation, un report, une
 * annulation) reste à 0, et qu'un robot ou une personne qui remplit une journée dépasse `block`
 * en quelques tentatives.
 */
export const FRAUD = {
  refuse: 60,
  /** 100 jusqu'au 5 déc. 2026 : une suspension doit rester l'exception. */
  block: 150,
  /** Tentatives d'un même compte. */
  burst10min: 5,
  perHour: 6,
  perDay: 12,
  /** Comptes différents depuis une même adresse IP en une heure. */
  ipAccountsHour: 3,
  /** Demandes en attente de validation, tous salons confondus. */
  pendingMax: 5,
  /** Réservations annulées par le client moins d'une heure après les avoir prises, sur 24 h. */
  churnDay: 3,
  /** Tentatives refusées sur 24 h. */
  refusedDay: 4,
  /** Un compte de moins de 24 h est surveillé de plus près. */
  newAccountHours: 24,
} as const;

/** Motif montré à la personne dont le compte est suspendu automatiquement. */
export const FRAUD_SUSPENSION_REASON =
  'Activité de réservation inhabituelle détectée automatiquement. Contactez le support Salon DZ pour rétablir votre compte.';
