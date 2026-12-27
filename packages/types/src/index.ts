import type {
  BookingSource,
  BookingStatus,
  CancelledBy,
  CategoryId,
  DayOfWeek,
  GenderTarget,
  NotificationType,
  UserRole,
  CancellationKind,
  DepositMethod,
  DepositMode,
  DepositScope,
  DepositStatus,
} from '@salondz/constants';

export type UUID = string;
/** ISO 8601 avec fuseau (timestamptz). */
export type ISODateTime = string;
/** "YYYY-MM-DD" (date locale Algérie). */
export type DateKey = string;
/** "HH:mm" (heure locale Algérie). */
export type TimeHM = string;

// ---------- Entités ----------

export interface Profile {
  id: UUID;
  role: UserRole;
  fullName: string | null;
  phone: string | null;
  avatarUrl: string | null;
  gender: 'male' | 'female' | null;
  locale: 'fr' | 'ar' | 'en';
  market: 'men' | 'women' | null;
  /** Rappels de rendez-vous (la veille et 2 h avant) par notification. */
  remindersEnabled: boolean;
  /** Push pour réservation, confirmation, report, annulation (les notifications restent dans l'app). */
  notifyConfirmations: boolean;
  createdAt: ISODateTime;
  /**
   * Suspendu par la PLATEFORME (migration 0045) : plus de réservation en ligne nulle part. Le
   * blocage d'un salon, lui, est propre à ce salon (`blocked_clients`) — ce sont deux choses.
   */
  suspendedAt: ISODateTime | null;
  suspendedReason: string | null;
}

export interface Category {
  id: CategoryId | string;
  labelFr: string;
  labelAr: string;
  icon: string;
  sortOrder: number;
  market: 'men' | 'women' | null;
}

export interface Salon {
  id: UUID;
  ownerId: UUID;
  slug: string;
  name: string;
  description: string | null;
  phone: string | null;
  wilayaCode: number;
  city: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  coverUrl: string | null;
  logoUrl: string | null;
  /** Zone d'activité (quartier) affichée sur la page. */
  zone: string | null;
  genderTarget: GenderTarget;
  isPublished: boolean;
  slotIntervalMinutes: number;
  bookingLeadTimeMinutes: number;
  bookingHorizonDays: number;
  autoConfirm: boolean;
  cancelMinHours: number;
  bufferMinutes: number;
  /** Heures proposées au rythme de la prestation (migration 0088) au lieu de toutes les 15 min. */
  slotsByDuration: boolean;
  homeService: boolean;
  /** Le client peut déplacer lui-même son rendez-vous (design PRO-F 13 « Report client »). */
  allowClientReschedule: boolean;
  /** Acompte demandé sur place (information affichée au client). */
  depositRequired: boolean;
  /** Versement exigé pour réserver en ligne (migration 0057) : montant fixe (DA) ou pourcentage. Public : annoncé avant de réserver. */
  depositMode: DepositMode;
  depositValue: number;
  /** Toutes les clientes, ou les nouvelles seulement (aucun rendez-vous terminé chez ce salon). */
  depositScope: DepositScope;
  ratingAvg: number;
  ratingCount: number;
  categoryIds: string[];
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface SalonPhoto {
  id: UUID;
  salonId: UUID;
  url: string;
  sortOrder: number;
  /** 'cover' = couverture (cartes, en-tête) ; 'work' = réalisation (section « Réalisations »). */
  kind: 'cover' | 'work';
}

export interface Service {
  id: UUID;
  salonId: UUID;
  name: string;
  description: string | null;
  durationMinutes: number;
  priceDa: number;
  categoryId: string | null;
  /** Groupe libre du catalogue (« Coupes », « Barbe », « Soins »…) — créé par le professionnel. */
  groupName: string | null;
  isActive: boolean;
  sortOrder: number;
  /** Photos de la prestation (design « Prestations illustrées ») — présentes dans les vues salon. */
  photos?: ServicePhoto[];
  /** Prix « à partir de » : `priceDa` est un minimum (migration 0076). */
  priceFrom?: boolean;
  /** Suppléments facultatifs cochés par la cliente en réservant (prix en plus, même durée). */
  options?: ServiceOption[];
}

export interface ServiceOption {
  id: UUID;
  name: string;
  priceDa: number;
  /** Temps en plus (minutes), 0 ou absent = même durée. */
  minutes?: number;
}

export interface ServicePhoto {
  id: UUID;
  url: string;
  sortOrder: number;
}

export interface Staff {
  id: UUID;
  salonId: UUID;
  userId: UUID | null;
  displayName: string;
  /** Téléphone du membre (E.164), visible du pro seulement. */
  phone: string | null;
  avatarUrl: string | null;
  isActive: boolean;
  sortOrder: number;
  /** true = réalise toutes les prestations du salon ; sinon `serviceIds` liste celles affectées. */
  allServices: boolean;
  serviceIds: string[];
}

export interface OpeningHour {
  id: UUID;
  salonId: UUID;
  dayOfWeek: DayOfWeek;
  opensAt: TimeHM;
  closesAt: TimeHM;
  isClosed: boolean;
}

export interface StaffHour {
  id: UUID;
  staffId: UUID;
  dayOfWeek: DayOfWeek;
  startsAt: TimeHM;
  endsAt: TimeHM;
}

export interface TimeBlock {
  id: UUID;
  salonId: UUID;
  staffId: UUID | null;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  reason: string | null;
}

export interface Booking {
  id: UUID;
  salonId: UUID;
  clientId: UUID | null;
  staffId: UUID;
  serviceId: UUID;
  serviceName: string;
  durationMinutes: number;
  priceDa: number;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  status: BookingStatus;
  source: BookingSource;
  origin?: BookingOrigin | null;
  clientName: string;
  clientPhone: string | null;
  notes: string | null;
  cancelledAt: ISODateTime | null;
  cancelledBy: CancelledBy | null;
  cancellationReason: string | null;
  /** 'late' = annulé par le salon pour retard (> LATE_TOLERANCE_MINUTES), sinon null. */
  cancellationKind: CancellationKind | null;
  /** Reports en ligne déjà effectués par le client (limite MAX_CLIENT_RESCHEDULES). */
  clientReschedules: number;
  /** Compte qui a pris le rendez-vous pour quelqu'un d'autre (nul quand on réserve pour soi). */
  bookedBy: UUID | null;
  /** Nom de cette personne, en instantané. */
  bookedByName: string | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  /** Prestations cumulées (absent = une seule prestation, cf. serviceName). */
  items?: BookingItem[];
  /** Pris sur un prix « à partir de » (migration 0076) : `priceDa` est un minimum. */
  priceFrom?: boolean;
  /** Suppléments retenus à la réservation (figés), déjà comptés dans `priceDa`. */
  options?: ServiceOption[] | null;
  /** VERSEMENT (migration 0057) : montant demandé à la réservation, nul si aucun. */
  depositAmount?: number | null;
  depositStatus?: DepositStatus | null;
  /** Nature du justificatif envoyé (type MIME) ; le fichier lui-même ne se lit que par adresse signée. */
  depositProofType?: string | null;
  depositSubmittedAt?: ISODateTime | null;
  depositReviewedAt?: ISODateTime | null;
  depositRejectReason?: string | null;
  /** Photo d'exemple de la cliente (migration 0086) : chemin privé, lu seulement par adresse signée. */
  referencePhotoPath?: string | null;
  /** Deuxième photo d'exemple (migration 0087), jamais sans la première. */
  secondReferencePhotoPath?: string | null;
}

/** Compte sur lequel verser (jamais public : propriétaire, et cliente d'un rendez-vous qui attend son versement). */
export interface DepositAccount {
  method: DepositMethod;
  holder: string | null;
  account: string | null;
  note: string | null;
}

/** Réglage complet du versement, côté professionnel. */
export interface DepositSettings extends DepositAccount {
  mode: DepositMode;
  value: number;
  scope: DepositScope;
}

/** Ce que la cliente voit pour verser : montant, compte, état, échéance. */
export interface BookingDepositInfo {
  amount: number;
  status: DepositStatus;
  account: DepositAccount | null;
  rejectReason: string | null;
  submittedAt: ISODateTime | null;
  /** Le justificatif doit arriver avant cette heure, sinon la demande expire et le créneau est libéré. */
  deadline: ISODateTime;
}

export interface Review {
  id: UUID;
  salonId: UUID;
  bookingId: UUID;
  clientId: UUID;
  rating: 1 | 2 | 3 | 4 | 5;
  comment: string | null;
  createdAt: ISODateTime;
}

export interface Notification {
  id: UUID;
  userId: UUID;
  type: NotificationType;
  title: string;
  body: string;
  data: Record<string, unknown>;
  /** Rendez-vous concerné (toutes les notifications actuelles en ont un) : cible à l'ouverture. */
  bookingId: UUID | null;
  readAt: ISODateTime | null;
  createdAt: ISODateTime;
}

// ---------- DTOs API (vues composées) ----------

/** Carte salon dans les résultats de recherche (légère pour la 4G). */
export interface SalonSummary {
  id: UUID;
  slug: string;
  name: string;
  city: string;
  wilayaCode: number;
  coverUrl: string | null;
  genderTarget: GenderTarget;
  ratingAvg: number;
  ratingCount: number;
  categoryIds: string[];
  minPriceDa: number | null;
  distanceKm?: number | null;
  /** Quartier et logo (design : « Barbier · Alger-Centre · 0,8 km », vignette ronde). */
  zone: string | null;
  logoUrl: string | null;
  /** Prestations phares : « Coupe 900 DA · Barbe 500 DA ». */
  topServices: { name: string; priceDa: number }[];
  /** Prochains créneaux du jour (HH:mm, heure d'Alger), 3 au plus. */
  nextSlots: string[];
  /** Photos de couverture (5 au plus, la première = couverture) pour le carrousel de la carte. */
  photoUrls: string[];
  /** Première journée avec des créneaux (aujourd'hui, sinon les 7 jours suivants) : date locale + heures. */
  nextAvailable: {
    date: string;
    slots: string[];
    /** 3 premiers créneaux libres du matin (< 13 h) et de l'après-midi (≥ 13 h). */ morning?: string[];
    afternoon?: string[];
  } | null;
  isOpenNow: boolean;
  lat?: number | null;
  lng?: number | null;
}

/** Compteurs du profil client. */
export interface MeStats {
  bookings: number;
  favorites: number;
  reviews: number;
}

/**
 * Une ligne du carnet « Mes contacts » (privé au compte, synchronisé entre appareils).
 * Jamais lu par l'administration ; voir la migration 0071.
 */
export interface UserContact {
  id: string;
  /** Nom EXACT du répertoire du téléphone (ou saisi à la main). */
  displayName: string;
  /** Nom choisi dans l'application ; le répertoire du téléphone n'est jamais modifié. */
  customName: string | null;
  phones: string[];
  emails: string[];
  source: 'device' | 'manual';
  importedAt: string;
  createdAt: string;
}

/** Situation d'un client vis-à-vis des règles anti-abus (annulations récentes, absences, suspension en cours). */
/** Peut-on réserver en ligne chez CE salon ? Connu avant de confirmer (bouton grisé, message en haut). */
export interface BookingStanding extends ClientStanding {
  /** Bloqué par ce salon (liste noire du professionnel). */
  blocked: boolean;
  canBook: boolean;
  /** Raison lisible quand canBook est faux, sinon null. */
  message: string | null;
}

export interface ClientStanding {
  /** Annulations par le client sur la fenêtre CANCEL_ABUSE_WINDOW_DAYS. */
  cancellations: number;
  /** Absences signalées par les salons sur la fenêtre NO_SHOW_ABUSE_WINDOW_DAYS. */
  noShows: number;
  /** Réservation en ligne suspendue jusqu'à cette date, sinon null. */
  suspendedUntil: ISODateTime | null;
}

/** Quartier / ville avec le nombre de professionnels publiés (design « Localisation »). */
export interface CityCount {
  /** Quartier (zone) ou ville — valeur à passer au filtre `city` de la recherche. */
  city: string;
  /** Ville parente quand `city` est un quartier (« Hydra » → « Alger »). */
  parentCity: string | null;
  wilayaCode: number;
  salonCount: number;
  distanceKm: number | null;
}

/** Suggestions de recherche (design C-H 07) : salons, prestations et lieux correspondant à la saisie. */
export interface SearchSuggestions {
  /** Catégories reconnues dans la saisie (synonymes fr/ar/en/darija, fautes tolérées) — 25 nov. 2026. */
  categories: { id: string; label: string; salonCount: number }[];
  salons: {
    id: UUID;
    slug: string;
    name: string;
    city: string;
    zone: string | null;
    wilayaCode: number;
    logoUrl: string | null;
    coverUrl: string | null;
    ratingAvg: number;
    ratingCount: number;
    categoryId: string | null;
  }[];
  services: { name: string; salonCount: number; minPriceDa: number | null }[];
  places: { city: string; parentCity: string | null; wilayaCode: number; salonCount: number }[];
}

/** Ligne d'une réservation multi-prestations (snapshot). */
export interface BookingItem {
  id: UUID;
  serviceId: UUID | null;
  serviceName: string;
  durationMinutes: number;
  priceDa: number;
  sortOrder: number;
}

/** Page publique du salon : tout ce qu'il faut en UNE requête. */
/** Fiche publique : sans l'identifiant du propriétaire (compte auth). */
export interface SalonPublic extends Omit<Salon, 'ownerId'> {
  /** Couvertures (kind 'cover'). */
  photos: SalonPhoto[];
  /** Réalisations (kind 'work'). */
  works: SalonPhoto[];
  services: Service[];
  staff: Pick<Staff, 'id' | 'displayName' | 'avatarUrl'>[];
  openingHours: OpeningHour[];
}

/** Salon vu par son propriétaire (inclut le personnel inactif, etc.). */
export interface SalonOwnerView extends Salon {
  photos: SalonPhoto[];
  works: SalonPhoto[];
  services: Service[];
  staff: Staff[];
  openingHours: OpeningHour[];
}

/** Rendez-vous à venir qui ne tient plus dans les horaires enregistrés (conservé, à traiter par le pro). */
export interface OutsideBooking {
  id: UUID;
  clientName: string;
  serviceName: string;
  startsAt: ISODateTime;
}

/** Réponse d'un enregistrement d'horaires : la vue du salon et les rendez-vous laissés hors plage. */
export interface SetHoursResult extends SalonOwnerView {
  outsideBookings: OutsideBooking[];
}

export interface AvailabilitySlot {
  /** ISO — début du créneau. */
  startsAt: ISODateTime;
  /** Membres disponibles pour ce créneau. */
  staffIds: UUID[];
}

export interface AvailabilityResponse {
  salonId: UUID;
  serviceId: UUID;
  serviceIds: UUID[];
  date: DateKey;
  slotIntervalMinutes: number;
  durationMinutes: number;
  slots: AvailabilitySlot[];
  /** Journée complète : prochaine journée avec des créneaux libres pour ces prestations (après `date`), sinon null. */
  nextAvailable: { date: DateKey; slots: string[] } | null;
}

/** Réservation enrichie côté client (nom du salon, etc.). */
export interface BookingWithSalon extends Booking {
  salon: Pick<
    Salon,
    | 'id'
    | 'slug'
    | 'name'
    | 'city'
    | 'coverUrl'
    | 'logoUrl'
    | 'address'
    | 'cancelMinHours'
    | 'allowClientReschedule'
  > & {
    /**
     * Téléphone du salon : envoyé UNIQUEMENT si `SHOW_SALON_CONTACT_TO_CLIENTS` est vrai —
     * aujourd'hui il est faux, l'API ne le sélectionne donc pas (`pnpm check:contact`). Optionnel
     * pour que le type dise la vérité : un écran qui l'affiche doit tester sa présence.
     */
    phone?: string | null;
  };
  staff: Pick<Staff, 'id' | 'displayName'> | null;
  /** Note déjà donnée par le client pour ce rendez-vous (un seul avis par rendez-vous), sinon null. */
  reviewRating: number | null;
}

/** Ce qui dit la confiance d'un salon à côté de sa note, sans jamais entrer dedans (27 déc. 2026). */
export interface SalonTrust {
  /** Rendez-vous pris en ligne et terminés, notés ou non. */
  honored: number;
  /** Au moins un rendez-vous honoré, et aucune note de 1 ou 2 étoiles. */
  noIssue: boolean;
}

/** Réservation enrichie côté pro. */
export interface BookingWithStaff extends Booking {
  staff: Pick<Staff, 'id' | 'displayName'> | null;
}

/** Fiche client agrégée côté pro (un client = compte, sinon numéro, sinon nom). */
export interface ProClient {
  clientKey: string;
  clientId: UUID | null;
  name: string;
  phone: string | null;
  bookingsCount: number;
  completedCount: number;
  cancelledCount: number;
  noShowCount: number;
  lastAt: string | null;
  nextAt: string | null;
  lastBookingId: UUID | null;
  blocked: boolean;
  blockedReason: string | null;
  /** E-mail du compte (null pour un client de passage ou un compte technique). */
  email: string | null;
  /** Montant des rendez-vous terminés (DA). */
  spentDa: number;
  /** Notes privées du salon (jamais visibles du client). */
  notes: string | null;
}

/** Ligne d'historique d'un client chez un salon. */
export interface ProClientHistoryItem {
  id: UUID;
  startsAt: string;
  endsAt: string;
  serviceName: string;
  priceDa: number;
  status: BookingStatus;
  cancelledBy: CancelledBy | null;
  staffName: string | null;
}

export interface ProDashboardStats {
  todayCount: number;
  pendingCount: number;
  weekCount: number;
  weekRevenueDa: number;
  todayRevenueDa: number;
  monthCount: number;
  monthRevenueDa: number;
}

/** Statistiques d'une période (design « Chiffre d'affaires » jour / semaine / mois). */
/** Visites de la page publique sur une période (carte « Votre page », 1er nov. 2026). */
export type PageViewSource = 'link' | 'instagram' | 'snapchat' | 'qr' | 'marketplace' | 'other';
/** D'où vient une réservation en ligne. Le réseau seulement : jamais l'identité de la personne. */
export type BookingOrigin = 'link' | 'instagram' | 'snapchat' | 'qr' | 'marketplace';
export interface ProPageStats {
  total: number;
  byDay: { date: DateKey; views: number }[];
  bySource: Record<PageViewSource, number>;
  /** Réservations EN LIGNE reçues sur la période. */
  bookings: number;
  /**
   * Par provenance (13 nov. 2026) : réservations en ligne, NOUVEAUX clients (première réservation dans
   * ce salon) et chiffre d'affaires (rendez-vous non annulés) — ce que chaque canal rapporte, place de
   * marché Salon DZ comprise. Une réservation sans provenance connue compte en « lien ».
   */
  origins?: Record<BookingOrigin, { bookings: number; newClients: number; revenueDa: number }>;
}

export interface ProStatsRange {
  from: DateKey;
  to: DateKey;
  revenueDa: number;
  bookings: number;
  pending: number;
  collectedDa: number;
  remainingDa: number;
  remainingCount: number;
  byDay: { date: DateKey; revenueDa: number; bookings: number }[];
  byService: { name: string; bookings: number; revenueDa: number }[];
}

export interface Paginated<T> {
  items: T[];
  /** Nombre total de résultats quand la source le fournit (recherche). */
  total?: number;
  nextCursor: string | null;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

/** Codes d'erreur métier renvoyés par l'API (stables pour le front). */
export type BookingErrorCode =
  | 'SLOT_TAKEN'
  | 'OUTSIDE_OPENING_HOURS'
  | 'TOO_SOON'
  | 'TOO_FAR'
  | 'SALON_NOT_PUBLISHED'
  | 'SERVICE_INACTIVE'
  | 'STAFF_UNAVAILABLE'
  | 'NOT_SLOT_ALIGNED'
  | 'IN_TIME_BLOCK'
  | 'BOOKING_NOT_CANCELLABLE'
  | 'CANCEL_TOO_LATE'
  | 'IN_PAST';
