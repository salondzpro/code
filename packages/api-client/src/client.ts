import type { ReelCollab, ThemeActif, ThemeMode, ReseauPublic, ReseauxPro, BookingGuard, ClientCredit, CreditFile, CreditKind, LabelSettings, LabelSocial, LabelStyle, LoyaltyCard, LoyaltyClientRow, LoyaltyProgram, LoyaltyPublic, LoyaltyState, PlanDef, SalonCreditRow, SalonPromos, ServicePromo } from '@salondz/constants';

/** Fidélité d'un rendez-vous (fenêtre du pro) : la récompense à offrir, s'il y en a une. */
export interface BookingLoyalty {
  reward: string | null;
  discount: number;
  /** Promotion sur les prestations, active au moment de la réservation. */
  promo?: { label: string | null; discount: number } | null;
  /** Offre ciblée Salon DZ autorisée par le salon (marketing ciblé) : à déduire. */
  offre?: { pct: number; discount: number } | null;
}
/** Marketing ciblé du salon (11 déc. 2026). */
export interface ProMarketing {
  programme: boolean;
  remises: boolean;
  remiseMax: number;
  /** Offre Max (essai compris) : sans elle, le marketing ciblé IA ne tourne pas (11 déc. 2026). */
  max?: boolean;
  stats: { jours: number; relancees: number; rendezVous: number; realises: number; chiffre: number; offresEnvoyees: number; offresUtilisees: number };
}
export type ServicePromoInput = Omit<ServicePromo, 'id'> & { id?: string };
/** Ma carte Wallet chez un salon : `null` quand le portefeuille n'est pas proposé. */
export interface WalletPassLinks {
  serial: string;
  apple: string | null;
  google: string | null;
}
/** Cartes Wallet d'un salon (côté pro). */
export interface ProWallet {
  cards: number;
  devices: number;
  message: { text: string; at: string } | null;
  /** Date du prochain message possible (un par semaine), `null` si dès maintenant. */
  nextMessageAt: string | null;
}
export type LoyaltyInput = Pick<LoyaltyProgram, 'enabled' | 'mode' | 'threshold' | 'rewardKind' | 'rewardValue' | 'minSpend' | 'giftMonths' | 'code'>;
export type PromoCheck = { valid: true; program: LoyaltyPublic } | { valid: false; reason: 'invalid' | 'used' };
import type {
  ApiErrorBody,
  BookingDepositInfo,
  DepositSettings,
  PageViewSource,
  ProPageStats,
  AvailabilityResponse,
  Booking,
  BookingWithSalon,
  BookingWithStaff,
  Category,
  CityCount,
  Notification,
  Paginated,
  ProDashboardStats,
  ProStatsRange,
  Profile,
  Review,
  SalonTrust,
  SalonOwnerView,
  SetHoursResult,
  OutsideBooking,
  SalonPublic,
  SalonSummary,
  ClientStanding,
  MeStats,
  Service,
  Staff,
  StaffHour,
  TimeBlock,
  SearchSuggestions,
  ProClient,
  ProClientHistoryItem,
  BookingStanding,
  UserContact,
} from '@salondz/types';
import type { ReportReason, Wilaya } from '@salondz/constants';
import type {
  AvailabilityQuery,
  CreateBookingInput,
  CreateSalonInput,
  CreateServiceInput,
  CreateTimeBlockInput,
  CreateWalkInBookingInput,
  ListBookingsQuery,
  MyBookingsQuery,
  SearchSalonsQuery,
  SetOpeningHoursInput,
  UpdateProfileInput,
  UpdateSalonInput,
  UpdateServiceInput,
  BlockClientInput,
  ReplyReviewInput,
  ClientHistoryStatus,
  EmailSignupInput,
  EmailCodeInput,
  EmailCheckInput,
  PhoneCodeInput,
  PhoneVerifyInput,
  PasswordLoginInput,
  EmailCheckStatus,
  EmailLinkInput,
  ImportContactsInput,
} from '@salondz/validation';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
    /** Attente demandée par le serveur (`Retry-After`), 0 si aucune. */
    public readonly retryAfterMs: number = 0,
  ) {
    super(message);
    this.name = 'ApiError';
  }
  /** Erreur réseau (hors ligne, timeout) — pas une réponse serveur. */
  get isNetwork(): boolean {
    return this.status === 0;
  }
}

/** Une action qui n'a pas pu partir, avec SA clé : rejouée telle quelle, le serveur ne l'exécute qu'une fois. */
export interface ActionEnAttente {
  method: string;
  path: string;
  body?: unknown;
  cle: string;
}

export interface ApiClientOptions {
  /**
   * L'écriture n'a pas pu joindre le serveur, deux fois de suite. Rend `true` si l'action est
   * GARDÉE sur l'appareil et partira au retour du réseau : l'appelant reçoit alors `QUEUED`.
   */
  garder?: (action: ActionEnAttente) => boolean;
  baseUrl: string;
  /** Retourne le JWT Supabase courant (ou null si anonyme). */
  getAccessToken: () => Promise<string | null> | string | null;
  fetch?: typeof fetch;
  /** Timeout réseau (ms) — 4G moyenne : 15 s par défaut. */
  timeoutMs?: number;
  onUnauthorized?: () => void;
  /**
   * Jeton de contrôle d'un ADMINISTRATEUR qui pilote l'espace d'un professionnel, s'il y en a un
   * (voir `admin.control`).
   *
   * Lu à chaque requête (et non figé à la construction) : on entre et on sort de ce mode sans
   * reconstruire le client. Il n'est envoyé qu'aux routes `/pro/*`. Le serveur le vérifie à chaque
   * fois — signature, échéance, lien avec l'administrateur — et journalise chaque écriture faite
   * ainsi : personne ne travaille dans le dos d'un professionnel.
   */
  actingAsToken?: () => string | null;
  /**
   * Application qui appelle (16 nov. 2026, séparation stricte) : `client` ou `pro`, envoyé en
   * `X-Salondz-App` à chaque requête. Le serveur refuse alors tout compte de l'autre type
   * (`NO_CLIENT_ACCOUNT` / `NO_PRO_ACCOUNT`). Absent sur le site, qui sert les deux portails.
   */
  app?: 'client' | 'pro';
  /**
   * Identité de l'appareil pour le bouclier anti-fraude (11 déc. 2026), envoyée en
   * `X-Salondz-Device` à CHAQUE requête, publique comprise.
   */
  device?: () => Promise<string> | string;
  /** Appareil refusé par le bouclier (403 `DEVICE_BLOCKED`). */
  onBlocked?: () => void;
}

/** Bouclier anti-fraude des appareils (11 déc. 2026). */
export interface FraudBan {
  id: string;
  kind: 'device' | 'fingerprint' | 'user' | 'email' | 'phone' | 'ip';
  value: string;
  reason: string;
  sourceUserId?: string | null;
  createdAt: string;
  expiresAt: string | null;
  ips?: string[];
}
export interface AdminProfileFraud {
  banned: boolean;
  interdits: FraudBan[];
  appareils: { device: string; fingerprint: string | null; ips: string[]; app: string | null; ua: string | null; firstSeen: string; lastSeen: string; hits: number }[];
  sessions: { ip: string | null; userAgent: string | null; createdAt: string }[];
  voisins: { userKey: string; device: string; lastSeen: string }[];
}
export interface AdminFraud {
  interdits: FraudBan[];
  multi: { device: string; comptes: number; userIds: string[]; lastSeen: string; ip: string | null; app: string | null }[];
  tentatives: { id: number; at: string; userId: string | null; devices: string[]; ip: string | null; path: string | null; ua: string | null }[];
  noms: Record<string, string | null>;
}

/** Comptes supprimés : fiche gardée 2 ans et réinscriptions reconnues (12 déc. 2026). */
export interface DeletedAccount {
  id: string;
  userId: string;
  role: string | null;
  emailMasque: string | null;
  phoneMasque: string | null;
  nomMasque: string | null;
  salonName: string | null;
  salonSlug: string | null;
  signupAt: string | null;
  deletedAt: string;
  deletedVia: 'titulaire' | 'admin';
  suspendedReason: string | null;
  banned: boolean;
  devices: string[];
  ips: string[];
  ua: string | null;
}
export interface AdminDeleted {
  supprimes: DeletedAccount[];
  retours: { id: number; at: string; deletedId: string; newUserId: string; matchedOn: string[] }[];
  noms: Record<string, string | null>;
}

type Query = Record<string, string | number | boolean | undefined | null>;

/** Tri des avis publics : mieux notés d'abord (défaut) ou plus récents d'abord. */
export type ReviewSort = 'best' | 'recent';

export interface ReviewItem {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  authorName: string;
  /** Réponse publique du salon, nulle tant qu'il n'a pas répondu. */
  reply: string | null;
  repliedAt: string | null;
  /** Prestation notée (celle du rendez-vous) ; `serviceId` nul si elle a été retirée du catalogue. */
  serviceId: string | null;
  serviceName: string | null;
}

/** Avis vu par le professionnel : le même, plus le rendez-vous d'où il vient. */
export interface ProReviewItem extends Omit<ReviewItem, 'serviceId' | 'serviceName'> {
  bookingId: string;
  serviceName: string;
  startsAt: string;
}

// ---------------------------------------------------------------------------------------------
// Administration de la place de marché (conception : `docs/ADMIN.md`). Lot 1 : lecture seule.
// ---------------------------------------------------------------------------------------------

export type AdminLevel = 'support' | 'owner';

/**
 * Suspension d'un salon par la plateforme. Deux degrés, parce que les deux situations existent :
 * `frozen` gèle les réservations en laissant la page en ligne (mesure conservatoire), `hidden`
 * retire le salon de la place de marché. Dans les deux cas les rendez-vous déjà pris tiennent.
 */
export type SuspensionLevel = 'frozen' | 'hidden';

export interface Suspension {
  suspendedAt: string | null;
  suspensionLevel: SuspensionLevel | null;
  suspendedReason: string | null;
}

export interface AdminOverview {
  today: { bookings: number; cancelled: number; noShows: number; salons: number; signups: number };
  last30: { bookings: number; revenueDa: number; cancelRate: number; noShowRate: number };
  marketplace: {
    salons: number;
    salonsPublished: number;
    services: number;
    pros: number;
    clients: number;
    reviews: number;
    reviewsNoReply: number;
  };
  health: { lastCronTick: string | null; lastBookingAt: string | null; pendingOverdue: number };
}

/** Accueil de l'administration (13 déc. 2026) : `admin_overview` + ce qu'il faut traiter + courbe. */
export interface AdminTableau extends AdminOverview {
  serie: { jour: string; reservations: number; annulations: number; clientes: number; pros: number }[];
  statuts30: Record<string, number>;
  aTraiter: {
    signalements: number;
    paiementsEnAttente: number;
    salonsSansRdv: number;
    /** Réservations à venir que le pro n'a pas ouvertes, prises depuis plus d'une heure. */
    rdvNonVus: number;
    /** Salons en ligne qui partagent le même numéro de propriétaire. */
    doublons: { id: string; noms: string[]; telephone: string }[];
    /** Salons actifs dont le pro ne reçoit aucune notification. */
    prosSansNotif: { id: string; name: string }[];
    brouillonsActifs: { id: string; name: string; bookings30: number }[];
  };
  offres: { free: number; pro: number; salon: number; essai: number };
  derniersRdv: Omit<AdminBookingRow, 'clientPhone'>[];
  nouveauxSalons: { id: string; name: string; city: string | null; createdAt: string; isPublished: boolean; bookings30: number }[];
}

/** Campagnes pub (16 déc. 2026) : chiffres du réseau + ce que la campagne a amené chez nous. */

/** FLYERS SUIVIS UN PAR UN (27 déc. 2026, migration 0093). */
export interface FlyerEntonnoir {
  imprimes: number;
  distribues: number;
  scannes: number;
  scans: number;
  inscrits: number;
  enLigne: number;
  actifs: number;
}
export interface FlyerLot {
  id: string;
  numero: number;
  modele: 'hommes' | 'femmes';
  quantite: number;
  wilayaCode: number | null;
  commune: string | null;
  zone: string | null;
  distributeurNom: string | null;
  distributeurTel: string | null;
  terrainToken: string;
  note: string | null;
  createdAt: string;
  entonnoir: FlyerEntonnoir;
}
export interface AdminFlyers {
  total: FlyerEntonnoir;
  lots: FlyerLot[];
  zones: (FlyerEntonnoir & { wilayaCode: number | null; commune: string | null; zone: string | null })[];
  distributeurs: (FlyerEntonnoir & { nom: string; tel: string | null })[];
  /** Boutiques et salons où des flyers ont été laissés ; `rayonKm` = distance jusqu'au salon inscrit le plus éloigné. */
  lieux: (FlyerEntonnoir & { lat: number; lng: number; salon: string | null; lot: number; rayonKm: number | null; etat: 'distribue' | 'scanne' | 'inscrit' | 'actif' })[];
  scansParJour: { jour: string; n: number }[];
  /** Code d'accès à donner avec chaque lien terrain. */
  codeTerrain: string;
}
export interface FlyerDuLot {
  code: string;
  numero: number;
  distribueAt: string | null;
  distribueSalon: string | null;
  gps: boolean;
  scans: number;
  premierScanAt: string | null;
  pro: { id: string; nom: string; salon: string | null; enLigne: boolean; actif: boolean; par: string | null } | null;
}
export interface NouveauLotFlyers {
  modele: 'hommes' | 'femmes';
  quantite: number;
  wilayaCode?: number | null;
  commune?: string | null;
  zone?: string | null;
  distributeurNom?: string | null;
  distributeurTel?: string | null;
  note?: string | null;
}
export interface TerrainLot {
  lot: { numero: number; modele: 'hommes' | 'femmes'; quantite: number; commune: string | null; zone: string | null; wilayaCode: number | null; distributeur: string | null };
  distribues: number;
  scannes: number;
  /** Une remise = un flyer ou un paquet donné au même endroit. */
  derniers: { numero: number; jusqua: number; nombre: number; at: string; salon: string | null; scannes: number }[];
}

export interface AdminCampagnePub {
  id: string;
  reseau: 'instagram' | 'facebook' | 'tiktok' | 'snapchat';
  nom: string;
  statut: 'en_cours' | 'pause' | 'terminee';
  debut: string | null;
  fin: string | null;
  budget: { type: 'daily' | 'lifetime'; montant: number } | null;
  devise: string;
  depense: number;
  vues: number;
  touchees: number;
  clics: number;
  parClic: number | null;
  visuel: string | null;
  video: boolean;
  voir: string | null;
  gerer: string;
  source: string | null;
  visites: number;
  prosInscrits: number;
  salonsEnLigne: number;
  alerte: string | null;
}
export interface AdminPubs {
  branche: boolean;
  majA: string;
  campagnes: AdminCampagnePub[];
  erreurs: string[];
}

/** Finances de la plateforme (13 déc. 2026). */
export interface AdminFinances {
  encaisse: number;
  encaisse30: number;
  paiementsPayes: number;
  enAttente: number;
  modeTest: boolean;
  montantSalons30: number;
  abonnements: { payants: number; essais: number; pro: number; max: number };
  echeances: { salonId: string; name: string; plan: 'pro' | 'salon'; until: string | null; trial: boolean }[];
  paiements: {
    id: string;
    salonId: string;
    plan: 'pro' | 'salon';
    months: number;
    amountDa: number;
    livemode: boolean;
    status: 'pending' | 'paid' | 'failed' | 'canceled' | 'expired';
    paidAt: string | null;
    planUntil: string | null;
    createdAt: string;
    salons: { name: string; slug: string } | null;
  }[];
}

/** L'application d'un compte, d'après des PREUVES (passage de l'application, jeton de téléphone) — 17 déc. 2026. */
export interface AdminAppliEtat {
  appli: 'pro' | 'salondz' | null;
  systeme: 'ios' | 'android' | null;
  vueLe: string | null;
  notifications: boolean;
}

export interface AdminSalonRow {
  id: string;
  slug: string;
  name: string;
  city: string;
  wilayaCode: number;
  genderTarget: string;
  isPublished: boolean;
  suspendedAt: string | null;
  suspensionLevel: SuspensionLevel | null;
  suspendedReason: string | null;
  createdAt: string;
  ownerId: string;
  ownerName: string | null;
  ownerPhone: string | null;
  ownerEmail: string | null;
  servicesCount: number;
  staffCount: number;
  bookings30: number;
  revenue30: number;
  cancelled30: number;
  noShow30: number;
  lastBookingAt: string | null;
  ratingAvg: number;
  ratingCount: number;
  appli?: AdminAppliEtat | null;
}

export interface AdminProfileRow {
  id: string;
  role: 'client' | 'pro';
  fullName: string | null;
  phone: string | null;
  email: string | null;
  avatarUrl: string | null;
  market: string | null;
  createdAt: string;
  suspendedAt: string | null;
  suspendedReason: string | null;
  bookingsCount: number;
  cancelledCount: number;
  noShowCount: number;
  reviewsCount: number;
  blockedBy: number;
  lastBookingAt: string | null;
  salonId: string | null;
  salonName: string | null;
  /** Compteurs du carnet « Mes contacts » : importés depuis le téléphone, saisis à la main. */
  contactsDevice: number;
  contactsManual: number;
}

/** Vues de la liste des rendez-vous, chacune dans l'ordre du temps qui la concerne (0089). */
export type AdminRdvVue = 'recents' | 'a_venir' | 'non_vus' | 'annules';

export interface AdminBookingRow {
  salonPhone?: string | null;
  /** Le pro n'a pas encore ouvert cette réservation (preuve : notification non lue). */
  nonVu?: boolean;
  origin: string | null;
  id: string;
  startsAt: string;
  endsAt: string;
  status: string;
  serviceName: string;
  priceDa: number;
  source: string;
  clientName: string;
  clientPhone: string | null;
  clientId: string | null;
  salonId: string;
  salonName: string | null;
  salonSlug: string | null;
  staffName: string | null;
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancellationReason: string | null;
  createdAt: string;
}

export interface AdminAuditRow {
  id: string;
  adminId: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  reason: string | null;
  ip: string | null;
  createdAt: string;
  profiles: { fullName: string | null } | null;
}

/** Un signalement d'avis ouvert, avec l'avis et le salon concernés. */
export interface AdminReportRow {
  id: string;
  reason: ReportReason;
  message: string | null;
  createdAt: string;
  reviewId: string;
  reviews: {
    id: string;
    rating: number;
    comment: string | null;
    hiddenAt: string | null;
    salonId: string;
    salons: { id: string; name: string; slug: string } | null;
  } | null;
  reporter: { fullName: string | null } | null;
}

export interface AdminSalonSheet {
  salon: SalonOwnerView;
  suspension: Suspension;
  owner: { id: string; fullName: string | null; phone: string | null; avatarUrl: string | null; createdAt: string } | null;
  ownerEmail: string | null;
  appli?: AdminAppliEtat | null;
  bookings: AdminBookingRow[];
  reviews: { id: string; rating: number; comment: string | null; createdAt: string; reply: string | null; hiddenAt: string | null; hiddenReason: string | null }[];
  audit: AdminAuditRow[];
}

/** Une ligne du carnet d'un compte (mode test de l'administration). */
export interface AdminContactRow {
  id: string;
  displayName: string;
  customName: string | null;
  phones: string[];
  emails: string[];
  source: 'device' | 'manual';
  importedAt: string;
}

export interface AdminProfileSheet {
  profile: Profile;
  email: string | null;
  bookings: (AdminBookingRow & { salons: { name: string; slug: string } | null })[];
  reviews: { id: string; rating: number; comment: string | null; createdAt: string; hiddenAt: string | null; hiddenReason: string | null; salons: { name: string; slug: string } | null }[];
  blockedBy: { salonId: string; reason: string | null; createdAt: string; salons: { name: string; slug: string } | null }[];
  salon: { id: string; slug: string; name: string; isPublished: boolean } | null;
  /** Nombres seulement : le contenu du carnet n'est jamais montré à l'administration. */
  contacts: { device: number; manual: number; visible: boolean };
  appli?: AdminAppliEtat | null;
}

/**
 * `GET /pro/salon`. `owner` n'existe que lorsqu'un administrateur PILOTE le salon (jeton de
 * contrôle) : il porte l'identité du professionnel, que l'espace pro affiche à la place de celle
 * de l'administrateur, et ce champ absent signifie « c'est bien le propriétaire qui est là ».
 */
export interface ProSalonResponse {
  salon: SalonOwnerView | null;
  owner?: { id: string; fullName: string | null; phone: string | null; email: string | null } | null;
}

/** Accès délivré à un administrateur pour piloter l'espace d'un professionnel. */
export interface AdminControl {
  token: string;
  /** ISO — au-delà, le serveur refuse le jeton (`CONTROL_EXPIRED`). */
  expiresAt: string;
  salon: { id: string; name: string };
}

export interface MeResponse {
  profile: Profile;
  salon: ({ id: string; slug: string; name: string; isPublished: boolean } & Suspension) | null;
  /** Situation anti-abus du client (annulations / absences récentes, suspension) ; null pour un pro. */
  standing: ClientStanding | null;
}

export interface NotificationsResponse extends Paginated<Notification> {
  unreadCount: number;
}

export interface SlotAlert {
  id: string;
  salonId: string;
  serviceId: string | null;
  day: string;
  createdAt: string;
}

/** Prix et conditions d'une offre payante, réglés par le super admin. */
export interface PlanOverride {
  price: number;
  promo: number;
  yearly: number;
  tagline: string;
  features: string[];
}
export type PlanPromoMode = 'unlimited' | 'until' | 'off';
/** Réglages d'abonnement pilotés par le super admin (`/admin/abonnements`). */
export interface PlanSettings {
  promoMode: PlanPromoMode;
  promoEnd: string;
  trialMonths: number;
  teamMax: number;
  plans: { pro: PlanOverride; salon: PlanOverride };
}
/** Offres effectives servies au public (constantes + réglages du super admin). */
export interface PublicPlans {
  plans: PlanDef[];
  promoActive: boolean;
  promoMode: PlanPromoMode;
  promoEnd: string;
  trialMonths: number;
  teamMax: number;
}

export function createApiClient(opts: ApiClientOptions) {
  const base = opts.baseUrl.replace(/\/+$/, '');
  const doFetch = opts.fetch ?? globalThis.fetch.bind(globalThis);
  const timeoutMs = opts.timeoutMs ?? 15_000;

  /**
   * REPRISES. Sur un réseau mobile algérien, une requête échoue souvent sans que rien ne soit
   * cassé : coupure d'une seconde, passage 4G → 3G, réponse perdue en chemin. Réessayer est donc
   * la règle, pas l'exception.
   *
   * Une LECTURE se reprend toujours sans risque. Une ÉCRITURE ne se reprend que parce qu'elle
   * porte une clé d'idempotence : le serveur reconnaît la reprise et rejoue sa réponse d'origine
   * au lieu de refaire le travail (voir `plugins/idempotency.ts`). Sans cette clé, on ne reprend
   * rien — mieux vaut une erreur affichée que deux rendez-vous créés.
   */
  const ATTENTES = [400, 1200, 2500];
  /** Le serveur dit d'attendre : au-delà, on rend l'erreur plutôt que de figer l'écran. */
  const ATTENTE_MAX = 8_000;
  /** Écart au hasard : après une coupure du réseau, tous les téléphones ne reviennent pas à la même milliseconde. */
  const attente = (essai: number, demandee: number) => Math.max(demandee, ATTENTES[essai - 1]! * (0.75 + Math.random() * 0.5));

  /**
   * UN NOUVEL APPUI APRÈS UN ÉCHEC RÉSEAU = LA MÊME DEMANDE (24 déc. 2026). « Confirmer » a échoué, la
   * personne appuie de nouveau : avec une clé neuve, le serveur ne reconnaissait pas la demande et
   * répondait « Vous avez déjà un rendez-vous » à celle dont la réservation avait en fait abouti. La clé
   * d'une création de rendez-vous restée SANS RÉPONSE resservira donc, à corps identique, pendant 3 min —
   * et plus dès qu'une autre action sur un rendez-vous aboutit (annuler puis reprendre = nouvelle demande).
   */
  const SANS_REPONSE_MS = 3 * 60_000;
  const sansReponse = new Map<string, { cle: string; le: number }>();
  const signature = (method: string, path: string, body: unknown): string | null =>
    method === 'POST' && (path === '/bookings' || path === '/pro/bookings') ? `${path} ${JSON.stringify(body)}` : null;

  /** Un identifiant par APPEL LOGIQUE, réutilisé à chaque reprise du même appel. */
  const nouvelleCle = (): string =>
    globalThis.crypto?.randomUUID?.() ??
    `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`;

  /** Un échec passager : rien n'indique que la demande ait été refusée sur le fond. */
  function passager(err: unknown): boolean {
    if (!(err instanceof ApiError)) return false;
    if (err.status === 0) return true; // réseau coupé, délai dépassé
    // Trop de requêtes : on laisse retomber — sauf un refus de fond, que réessayer ne ferait qu'aggraver.
    if (err.status === 429) return err.code !== 'FLOOD_BLOCKED' && err.code !== 'BOOKING_TOO_FAST' && err.retryAfterMs <= ATTENTE_MAX;
    if (err.status >= 500) return true; // panne serveur
    // Une reprise arrivée pendant que la première est encore en cours.
    return err.status === 409 && err.code === 'IDEMPOTENCY_IN_PROGRESS';
  }

  async function request<T>(
    method: string,
    path: string,
    init: { query?: Query; body?: unknown; auth?: boolean } = {},
  ): Promise<T> {
    const ecriture = method !== 'GET' && method !== 'HEAD';
    // La clé est tirée UNE FOIS, hors de la boucle : c'est ce qui fait qu'une reprise est reconnue
    // comme telle. La tirer à chaque tentative reviendrait à n'avoir aucune protection.
    const sig = ecriture ? signature(method, path, init.body) : null;
    const gardee = sig ? sansReponse.get(sig) : undefined;
    const cle = !ecriture ? null : gardee && Date.now() - gardee.le < SANS_REPONSE_MS ? gardee.cle : nouvelleCle();
    const reprenable = !ecriture || cle !== null;

    let derniere: unknown;
    for (let essai = 0; essai <= (reprenable ? ATTENTES.length : 0); essai++) {
      if (essai > 0) {
        const demandee = derniere instanceof ApiError ? Math.min(derniere.retryAfterMs, ATTENTE_MAX) : 0;
        await new Promise((f) => setTimeout(f, attente(essai, demandee)));
      }
      try {
        const reponse = await envoyer<T>(method, path, init, cle);
        if (sig) sansReponse.delete(sig);
        else if (ecriture && path.includes('/bookings/')) sansReponse.clear();
        return reponse;
      } catch (err) {
        derniere = err;
        if (!reprenable || !passager(err)) {
          // Réponse illisible (portail Wi-Fi, page d'erreur) : on ne sait pas si la demande a abouti.
          if (sig && err instanceof ApiError && err.code === 'BAD_RESPONSE') break;
          if (sig) sansReponse.delete(sig);
          throw err;
        }
        // Deuxième échec réseau (ou un délai entier écoulé) : l'action se garde TOUT DE SUITE. Attendre la
        // fin des reprises, c'était la perdre si l'application se ferme entre-temps.
        const e = err as ApiError;
        if (cle && e.status === 0 && (essai > 0 || e.code === 'TIMEOUT') && opts.garder?.({ method, path, body: init.body, cle }))
          throw new ApiError(0, 'QUEUED', 'Pas de réseau. L’action partira seule au retour de la connexion.');
      }
    }
    if (sig) sansReponse.set(sig, { cle: cle!, le: Date.now() });
    throw derniere;
  }

  async function envoyer<T>(
    method: string,
    path: string,
    init: { query?: Query; body?: unknown; auth?: boolean },
    idempotencyKey: string | null,
  ): Promise<T> {
    const url = new URL(`${base}/v1${path}`);
    for (const [k, v] of Object.entries(init.query ?? {})) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    if (opts.device) {
      const d = await Promise.resolve(opts.device()).catch(() => '');
      if (d) headers['X-Salondz-Device'] = d;
    }
    if (init.auth !== false) {
      const token = await opts.getAccessToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    if (opts.app) headers['X-Salondz-App'] = opts.app;
      const control = opts.actingAsToken?.();
      if (control && path.startsWith('/pro/')) headers['X-Admin-Control'] = control;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    // Le délai court jusqu'à la FIN du corps : une réponse coupée au milieu est une coupure comme une
    // autre, reprise comme les autres (elle laissait l'écran attendre sans fin, ou une erreur brute).
    const coupure = (err: unknown) => {
      clearTimeout(timer);
      const lent = controller.signal.aborted || (err as Error)?.name === 'AbortError';
      return new ApiError(
        0,
        lent ? 'TIMEOUT' : 'NETWORK',
        lent ? 'Connexion trop lente. Réessayez.' : 'Pas de connexion. Vérifiez votre réseau.',
      );
    };
    let res: Response;
    let text: string;
    try {
      res = await doFetch(url.toString(), {
        method,
        headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        signal: controller.signal,
      });
      text = res.status === 204 ? '' : await res.text();
    } catch (err) {
      throw coupure(err);
    }
    clearTimeout(timer);

    if (res.status === 204) return undefined as T;
    let json: unknown = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        throw new ApiError(res.status, 'BAD_RESPONSE', 'Réponse invalide du serveur');
      }
    }
    if (!res.ok) {
      const body = json as ApiErrorBody | null;
      if (res.status === 401) opts.onUnauthorized?.();
      if (res.status === 403 && body?.error?.code === 'DEVICE_BLOCKED') opts.onBlocked?.();
      throw new ApiError(
        res.status,
        body?.error?.code ?? 'HTTP_ERROR',
        body?.error?.message ?? `Erreur ${res.status}`,
        body?.error?.details,
        Math.max(0, Number(res.headers.get('retry-after')) || 0) * 1000,
      );
    }
    return json as T;
  }

  const get = <T>(path: string, query?: Query, auth = true) =>
    request<T>('GET', path, { query, auth });
  const post = <T>(path: string, body?: unknown) => request<T>('POST', path, { body });
  const put = <T>(path: string, body?: unknown) => request<T>('PUT', path, { body });
  const patch = <T>(path: string, body?: unknown) => request<T>('PATCH', path, { body });
  // Une suppression peut porter un corps : l'administration y met le motif, qui part au journal.
  const del = <T>(path: string, body?: unknown) => request<T>('DELETE', path, body === undefined ? undefined : { body });

  return {
    request,
    /** Rejoue une action gardée, avec sa clé d'origine (une seule tentative). */
    rejouer: (a: ActionEnAttente) => envoyer<unknown>(a.method, a.path, { body: a.body }, a.cle),
    auth: {
      /** Retire cet appareil des notifications sans session (déconnexion faite hors réseau). */
      forgetPushToken: (token: string) => post<void>('/push-tokens/forget', { token }),
      /** Inscription par e-mail : le compte est créé, le lien de confirmation part par nos e-mails. */
      /** `null` : code et lien envoyés par e-mail (toujours, depuis le 23 déc. 2026). */
      // `login` : l'adresse de connexion (l'interne quand la vraie sert déjà à un compte de l'autre côté).
      signup: (body: EmailSignupInput) => post<{ opened: boolean; login?: string } | null>('/auth/signup', body),
      /** Code reçu par e-mail : confirme l'adresse et rend une session. `choosePassword` : mot de passe à choisir. */
      confirmCode: (body: EmailCodeInput) =>
        post<{ accessToken: string; refreshToken: string; expiresAt: number | null; choosePassword: boolean }>('/auth/confirm-code', body),
      /** L'adresse est-elle libre ? Appelée dès la saisie, avant toute création de compte. */
      emailCheck: (body: EmailCheckInput) => post<{ status: EmailCheckStatus }>('/auth/email-check', body),
      /** Connexion par numéro : code envoyé par WhatsApp, puis vérifié contre le ticket. */
      /** Casse-tête anti-robots commun (inscription, connexion, liens, codes). */
      challenge: () => get<{ challenge: string; bits: number }>('/auth/challenge', undefined, false),
      /** Connexion par mot de passe via l'API (preuve anti-robots, verrou par adresse). */
      login: (body: PasswordLoginInput) => post<{ accessToken: string; refreshToken: string; expiresAt: number | null }>('/auth/login', body),
      phoneChallenge: () => get<{ challenge: string; bits: number }>('/auth/phone/challenge', undefined, false),
      phoneAvailable: () => get<{ available: boolean }>('/auth/phone/available', undefined, false),
      phoneStatus: (ref: string) => get<{ status: 'pending' | 'sent' | 'delivered' | 'read' | 'failed' }>('/auth/phone/status', { ref }, false),
      phoneCode: (body: PhoneCodeInput) => post<{ expiresAt: string; resendIn: number | null; ref?: string }>('/auth/phone/code', body),
      phoneVerify: (body: PhoneVerifyInput) =>
        post<{ accessToken: string; refreshToken: string; expiresAt: number | null; isNew: boolean }>('/auth/phone/verify', body),
      /** Lien de connexion par e-mail (compte existant). */
      magicLink: (body: EmailLinkInput) => post<void>('/auth/magic-link', body),
      /** Renvoi du lien de confirmation (compte non confirmé). */
      resendConfirmation: (body: EmailLinkInput) => post<void>('/auth/resend-confirmation', body),
      /** E-mail de réinitialisation du mot de passe. */
      passwordReset: (body: EmailLinkInput) => post<void>('/auth/password-reset', body),
      /** Compte Google NEUF ouvert par le portail pro : il devient professionnel (21 nov. 2026). */
      googlePro: () => post<void>('/auth/google-pro'),
      /** Retour de Google/Apple : le compte DU PORTAIL emprunté (25 nov. 2026) — nouvelle session s'il faut changer de compte. */
      oauthPortail: (body: { portail: 'client' | 'pro'; acq?: { src: string; c?: string } }) =>
        post<{ switched: false } | { switched: true; accessToken: string; refreshToken: string; expiresAt: number | null; isNew: boolean }>('/auth/oauth-portail', body),
      /** Comptes de démonstration à accès direct : renvoie une vraie session Supabase (sans SMS). */
      devLogin: (body: { email?: string; phone?: string; code?: string }) =>
        request<{
          accessToken: string;
          refreshToken: string;
          expiresAt: number | null;
          role: 'client' | 'pro';
          phone: string;
        }>('POST', '/auth/dev-login', { body, auth: false }),
    },
    public: {
      categories: () => get<Category[]>('/categories', undefined, false),
      wilayas: () => get<Wilaya[]>('/wilayas', undefined, false),
      searchSalons: (q: Partial<SearchSalonsQuery>) =>
        get<Paginated<SalonSummary> & { total: number }>('/salons', q as Query, false),
      cities: (q: { wilaya?: number; gender?: string; lat?: number; lng?: number; q?: string }) =>
        get<{ items: CityCount[] }>('/salons/cities', q as Query, false),
      suggest: (q: {
        q: string;
        gender?: string;
        wilaya?: number;
        city?: string;
        lat?: number;
        lng?: number;
        radiusKm?: number;
        category?: string;
        ratingMin?: number;
        availableToday?: boolean;
      }) =>
        get<SearchSuggestions>('/salons/suggest', q as Query, false),
      salon: (slug: string) => get<SalonPublic>(`/salons/${encodeURIComponent(slug)}`),
      /** Limites du salon pour réserver en ligne (prestations par rendez-vous, rendez-vous à venir). */
      bookingLimits: (salonId: string) => get<BookingGuard>(`/salons/${salonId}/booking-limits`, undefined, false),
      /** Réseau social affiché sur la page du salon (un seul), ou `null`. */
      reseau: (salonId: string) => get<{ reseau: ReseauPublic | null }>(`/salons/${salonId}/reseau`, undefined, false),
      availability: (salonId: string, q: AvailabilityQuery) =>
        get<AvailabilityResponse>(`/salons/${salonId}/availability`, q as Query, false),
      /** Visite de la page d'un salon (compteur anonyme, jamais bloquant). */
      pageView: (salonId: string, source: PageViewSource) => post<void>(`/salons/${salonId}/view`, { source }),
      reviews: (salonId: string, offset = 0, limit = 20, sort: ReviewSort = 'best') =>
        get<Paginated<ReviewItem>>(`/salons/${salonId}/reviews`, { offset, limit, sort }, false),
      /** Rendez-vous honorés, aucun problème signalé. */
      trust: (salonId: string) => get<SalonTrust>(`/salons/${salonId}/trust`, undefined, false),
      /** Synthèse IA des avis (`null` sous le seuil ou tant qu'elle n'est pas calculée). */
      reviewSummary: (salonId: string, locale: string) =>
        get<{ summary: string | null }>(`/salons/${salonId}/reviews/summary`, { locale }, false),
      /** Fidélité : programmes actifs (icône sur les cartes des salons). */
      loyaltyPrograms: () => get<LoyaltyPublic[]>('/loyalty/programs', undefined, false),
      /** Cartes Wallet : quels boutons proposer (Apple, Google). */
      walletAvailable: () => get<{ apple: boolean; google: boolean }>('/wallet/available', undefined, false),
      /** Thème de saison (Noël ou original) : réglage du super admin + date. */
      theme: () => get<{ theme: ThemeActif; mode: ThemeMode }>('/theme', undefined, false),
      /** Offres (prix et conditions) telles que réglées par le super admin. */
      plans: () => get<PublicPlans>('/plans', undefined, false),
      /** Promotions en cours sur les prestations, tous salons. */
      promos: () => get<SalonPromos[]>('/promos', undefined, false),
    },
    me: {
      get: () => get<MeResponse>('/me'),
      bookingStanding: (salonId: string) => get<BookingStanding>(`/me/booking-standing/${salonId}`),
      /** Efface le compte (rendez-vous passés anonymisés). Un pro doit d'abord fermer son salon (HAS_SALON). */
      /** `withSalon` : un professionnel ferme son salon en même temps (rendez-vous à venir annulés, clients prévenus). */
      deleteAccount: (opts?: { withSalon?: boolean }) => del<void>('/me', opts),
      /** Toutes les données du compte en JSON. */
      exportData: () => get<Record<string, unknown>>('/me/export'),
      /** Alertes « prévenez-moi si un créneau se libère » (un salon, un jour). */
      slotAlerts: (salonId?: string) => get<{ items: SlotAlert[] }>('/me/slot-alerts', salonId ? { salonId } : undefined),
      addSlotAlert: (body: { salonId: string; day: string; serviceId?: string }) => post<SlotAlert>('/me/slot-alerts', body),
      removeSlotAlert: (id: string) => del<void>(`/me/slot-alerts/${id}`),
      update: (body: UpdateProfileInput) => patch<Profile>('/me', body),
      setRole: (role: 'client' | 'pro') => post<Profile>('/me/role', { role }),
      registerPushToken: (body: {
        token: string;
        platform: 'ios' | 'android' | 'web';
        deviceName?: string;
        /** Application qui enregistre (grand public ou pro) : sur iPhone, Apple exige le topic de la bonne application. */
        appId?: 'dz.salondz.app' | 'pro.salondz.app';
      }) => post<void>('/me/push-tokens', body),
      removePushToken: (token: string) => del<void>(`/me/push-tokens/${encodeURIComponent(token)}`),
      /** Appareils qui reçoivent les notifications de ce compte : application mobile et navigateurs. */
      pushDevices: () => get<{ app: number; web: number }>('/me/push-devices'),
      /** Modèles d'étiquettes à imprimer que la plateforme propose, et celui présenté d'abord. */
      labelSettings: () => get<LabelSettings>('/me/label-settings'),
      /** Notification de test vers tous les appareils du compte, avec la réponse de chaque fournisseur. */
      pushTest: () =>
        post<{ devices: { platform: string; device: string | null; outcome: 'sent' | 'gone' | 'failed' | 'disabled' }[] }>('/me/push-test', {}),
      notifications: (cursor = 0, limit = 30) =>
        get<NotificationsResponse>('/me/notifications', { cursor, limit }),
      /** Marquer lues : une liste précise, celles d'un rendez-vous, ou toutes (aucun argument). */
      markNotificationsRead: (scope?: { ids?: string[]; bookingId?: string }) =>
        post<void>('/me/notifications/read', scope ?? {}),
      /** Vider la boîte : les notifications déjà lues, ou toutes. */
      clearNotifications: (scope: 'read' | 'all') => post<{ deleted: number }>('/me/notifications/clear', { scope }),
      favorites: () => get<{ items: SalonSummary[] }>('/me/favorites'),
      /** Fidélité : toutes mes cartes, et ma carte chez un salon (`null` sans programme). */
      loyalty: () => get<LoyaltyCard[]>('/me/loyalty'),
      /** Ma carte Wallet chez un salon : liens « Ajouter à Apple Wallet / Google Wallet » (créée au besoin). */
      walletPass: (salonId: string) => post<WalletPassLinks>(`/me/wallet/${salonId}`),
      /** Crédits en cours chez les salons (gel des informations du compte). */
      credits: () => get<ClientCredit[]>('/me/credits'),
      loyaltyAt: (salonId: string) => get<(LoyaltyState & { program: LoyaltyPublic }) | null>(`/me/loyalty/${salonId}`),
      checkPromo: (salonId: string, code: string) => get<PromoCheck>(`/me/promo/${salonId}`, { code }),
      stats: () => get<MeStats>('/me/stats'),
      addFavorite: (salonId: string) => put<void>(`/me/favorites/${salonId}`),
      removeFavorite: (salonId: string) => del<void>(`/me/favorites/${salonId}`),
      /** « Confirmer » atteint (moteur de croissance, politique `panier`) : jamais bloquant. */
      intention: (body: { salonId: string; serviceIds: string[]; startsAt?: string | null }) => post<void>('/me/intention', body),
      /** « Suggestions personnalisées » (messages du moteur de croissance) : acceptées par défaut. */
      suggestions: () => get<{ enabled: boolean }>('/me/suggestions'),
      setSuggestions: (enabled: boolean) => put<{ enabled: boolean }>('/me/suggestions', { enabled }),
      /** Offres ciblées encore valables (marketing ciblé). */
      offres: () => get<{ items: { salonId: string; pct: number; validUntil: string }[] }>('/me/offres'),
      /** Carnet « Mes contacts » (privé au compte, jamais lu par l'administration). */
      contacts: () => get<{ items: UserContact[] }>('/me/contacts'),
      /** Remplace tout le carnet par cet ensemble (re-synchronisation depuis le répertoire). */
      replaceContacts: (body: ImportContactsInput) => put<{ count: number }>('/me/contacts', body),
      /** Renommer un contact dans l'application (null = nom du répertoire) ; le téléphone n'est pas touché. */
      renameContact: (id: string, customName: string | null) => patch<void>(`/me/contacts/${id}`, { customName }),
      /** Vider son carnet. */
      clearContacts: () => del<void>('/me/contacts'),
    },
    bookings: {
      create: (body: CreateBookingInput) => post<BookingWithSalon>('/bookings', body),
      mine: (q: Partial<MyBookingsQuery> = {}) =>
        get<Paginated<BookingWithSalon>>('/me/bookings', q as Query),
      get: (id: string) => get<BookingWithSalon>(`/bookings/${id}`),
      cancel: (id: string, reason?: string) =>
        post<BookingWithSalon>(`/bookings/${id}/cancel`, { reason }),
      reschedule: (id: string, body: { startsAt: string; staffId?: string | null }) =>
        post<BookingWithSalon>(`/bookings/${id}/reschedule`, body),
      review: (id: string, body: { rating: number; comment?: string }) =>
        post<Review>(`/bookings/${id}/review`, body),
      /** Son avis (relire, modifier pendant `REVIEW_EDIT_DAYS` jours). */
      myReview: (id: string) => get<Review>(`/bookings/${id}/review`),
      updateReview: (id: string, body: { rating: number; comment?: string }) =>
        patch<Review>(`/bookings/${id}/review`, body),
      /** Signaler un avis (Apple 1.2 / Google Play) : un motif, un mot facultatif. Un opérateur décide ensuite. */
      reportReview: (id: string, body: { reason: ReportReason; message?: string }) =>
        post<void>(`/reviews/${id}/report`, body),
      /** Versement (migration 0057) : montant, compte du salon, état, heure limite. */
      deposit: (id: string) => get<BookingDepositInfo>(`/bookings/${id}/deposit`),
      depositUploadUrl: (id: string, body: { contentType: string; size: number }) =>
        post<{ path: string; token: string; signedUrl: string }>(`/bookings/${id}/deposit/upload-url`, body),
      depositProof: (id: string, path: string) => post<BookingWithSalon>(`/bookings/${id}/deposit/proof`, { path }),
      /** Photo d'exemple (migration 0086) : adresse d'envoi, déclaration, lecture signée. */
      photoUploadUrl: (id: string, body: { contentType: string; size: number }) =>
        post<{ path: string; token: string }>(`/bookings/${id}/photo/upload-url`, body),
      savePhoto: (id: string, path: string, place: 1 | 2 = 1) => post<BookingWithSalon>(`/bookings/${id}/photo`, { path, place }),
      photo: (id: string) => get<{ url: string; urls?: string[] }>(`/bookings/${id}/photo`),
    },
    pro: {
      /** Conseils & nouveautés publiés par l'administration (en tête du rond « Conseil »). */
      news: () => get<{ items: ProNewsItem[] }>('/pro/news'),
      /** Abonnement du salon (Découverte par défaut, posé par le super admin). */
      plan: () => get<SalonPlanInfo>('/pro/plan'),
      planTrial: () => post<SalonPlanInfo>('/pro/plan/trial', {}),
      planChange: (plan: 'free' | 'pro' | 'salon') => post<SalonPlanInfo>('/pro/plan/change', { plan }),
      /** Versement à la réservation : montant (fixe ou %), portée, compte où verser. */
      depositSettings: () => get<DepositSettings>('/pro/deposit-settings'),
      /** Bouclier de réservation (26 nov. 2026). */
      bookingGuard: () => get<BookingGuard>('/pro/booking-guard'),
      /** Numéro visible par les clients (26 nov. 2026). */
      contactSettings: () => get<{ showPhone: boolean }>('/pro/contact-settings'),
      saveContactSettings: (body: { showPhone: boolean }) => put<{ showPhone: boolean }>('/pro/contact-settings', body),
      /** Réseaux sociaux (Instagram, Snapchat) et bouton de la page publique (11 déc. 2026). */
      reseaux: () => get<ReseauxPro>('/pro/reseaux'),
      saveReseaux: (body: Partial<ReseauxPro>) => put<ReseauxPro>('/pro/reseaux', body),
      /** Réel publié en collaboration Instagram (22 déc. 2026). */
      reelCollab: () => get<{ reel: ReelCollab | null }>('/pro/reel-collab'),
      reelCollabAction: (action: 'ouvert' | 'plus_tard') => post<{ reel: ReelCollab | null }>('/pro/reel-collab', { action }),
      /** Paiement de l'abonnement en ligne (Chargily Pay, 26 nov. 2026). */
      planPrices: () =>
        get<{ available: boolean; pro: Record<'1' | '12', number>; salon: Record<'1' | '12', number> }>('/pro/plan/prices'),
      planCheckout: (body: { plan: 'pro' | 'salon'; months: 1 | 12 }) =>
        post<{ paymentId: string; checkoutUrl: string; amount: number }>('/pro/plan/checkout', body),
      planPayment: (id: string) =>
        get<{ id: string; plan: string; months: number; amount: number; status: 'pending' | 'paid' | 'failed' | 'canceled' | 'expired'; until: string | null }>(
          `/pro/plan/payments/${id}`,
        ),
      saveBookingGuard: (body: BookingGuard) => put<BookingGuard>('/pro/booking-guard', body),
      /** Programme fidélité du salon. */
      loyalty: () => get<LoyaltyProgram>('/pro/loyalty'),
      saveLoyalty: (body: LoyaltyInput) => put<LoyaltyProgram & { announced: number }>('/pro/loyalty', body),
      bookingLoyalty: (id: string) => get<BookingLoyalty>(`/pro/bookings/${id}/loyalty`),
      loyaltyClients: () => get<LoyaltyClientRow[]>('/pro/loyalty/clients'),
      /** Cartes Wallet du salon : nombre, appareils, dernier message. */
      wallet: () => get<ProWallet>('/pro/wallet'),
      walletMessage: (text: string) => post<ProWallet & { sentTo: number }>('/pro/wallet/message', { text }),
      walletScan: (serial: string) => get<{ clientKey: string; name: string }>(`/pro/wallet/scan/${encodeURIComponent(serial)}`),
      promos: () => get<ServicePromo[]>('/pro/promos'),
      savePromos: (body: ServicePromoInput[]) => put<ServicePromo[]>('/pro/promos', body),
      marketing: () => get<ProMarketing>('/pro/marketing'),
      saveMarketing: (body: { programme: boolean; remises: boolean; remiseMax: number }) => put<Omit<ProMarketing, 'stats'>>('/pro/marketing', body),
      credits: () => get<SalonCreditRow[]>('/pro/credits'),
      clientCredit: (key: string) => get<CreditFile>(`/pro/clients/${encodeURIComponent(key)}/credit`),
      addCredit: (key: string, body: { kind: CreditKind; amount: number; note?: string }) => post<CreditFile>(`/pro/clients/${encodeURIComponent(key)}/credit`, body),
      removeCredit: (key: string, entryId: string) => del<CreditFile>(`/pro/clients/${encodeURIComponent(key)}/credit/${encodeURIComponent(entryId)}`),
      saveDepositSettings: (body: DepositSettings) => put<DepositSettings>('/pro/deposit-settings', body),
      /** Réseaux sociaux de l'étiquette « Vitrine noire ». */
      labelSocials: () => get<LabelSocial[]>('/pro/label-socials'),
      saveLabelSocials: (body: LabelSocial[]) => put<LabelSocial[]>('/pro/label-socials', body),
      labelStyle: () => get<LabelStyle>('/pro/label-style'),
      saveLabelStyle: (body: LabelStyle) => put<LabelStyle>('/pro/label-style', body),
      salon: () => get<ProSalonResponse>('/pro/salon'),
      createSalon: (body: CreateSalonInput) => post<SalonOwnerView>('/pro/salon', body),
      updateSalon: (body: UpdateSalonInput) => patch<SalonOwnerView>('/pro/salon', body),
      setPhotos: (photos: { url: string }[]) =>
        put<SalonOwnerView>('/pro/salon/photos', { photos }),
      setWorks: (photos: { url: string }[]) => put<SalonOwnerView>('/pro/salon/works', { photos }),
      setHours: (body: SetOpeningHoursInput) => put<SetHoursResult>('/pro/salon/hours', body),
      stats: () => get<ProDashboardStats>('/pro/stats'),
      statsRange: (from: string, to: string) =>
        get<ProStatsRange>('/pro/stats/range', { from, to }),
      pageStats: (from: string, to: string) => get<ProPageStats>('/pro/page-stats', { from, to }),
      slugCheck: (name: string) =>
        get<{ slug: string; available: boolean }>('/pro/salon/slug-check', { name }),
      /** Le lien saisi par le pro est-il libre ? (`current` = le sien). */
      linkCheck: (slug: string) =>
        get<{ slug: string; available: boolean; status: 'available' | 'current' | 'taken' | 'reserved' | 'invalid' }>(
          '/pro/salon/slug-check',
          { slug },
        ),
      /** Changer le lien du salon ; l'ancien continue de mener à la même page. */
      setSlug: (slug: string) => put<SalonOwnerView>('/pro/salon/slug', { slug }),
      services: {
        create: (body: CreateServiceInput) => post<Service>('/pro/services', body),
        update: (id: string, body: UpdateServiceInput) =>
          patch<Service>(`/pro/services/${id}`, body),
        remove: (id: string) =>
          del<{ deleted: boolean; deactivated: boolean }>(`/pro/services/${id}`),
        reorder: (ids: string[]) => put<void>('/pro/services/reorder', { ids }),
        setPhotos: (id: string, photos: { url: string }[]) =>
          put<void>(`/pro/services/${id}/photos`, { photos }),
        renameCategory: (body: { from: string; name: string }) =>
          post<{ renamed: number }>('/pro/services/rename-category', body),
        deleteCategory: (body: { name: string; mode: 'with-services' | 'keep-services' }) =>
          post<{ deleted: number; archived: number; moved: number }>(
            '/pro/services/delete-category',
            body,
          ),
      },
      staff: {
        create: (body: {
          displayName: string;
          avatarUrl?: string | null;
          allServices?: boolean;
          serviceIds?: string[];
        }) => post<Staff>('/pro/staff', body),
        update: (
          id: string,
          body: Partial<{
            displayName: string;
            phone: string | null;
            avatarUrl: string | null;
            isActive: boolean;
            sortOrder: number;
            allServices: boolean;
            serviceIds: string[];
          }>,
        ) => patch<Staff>(`/pro/staff/${id}`, body),
        remove: (id: string) => del<{ deleted: boolean; deactivated: boolean }>(`/pro/staff/${id}`),
        hours: (id: string) => get<StaffHour[]>(`/pro/staff/${id}/hours`),
        setHours: (id: string, hours: { dayOfWeek: number; startsAt: string; endsAt: string }[]) =>
          put<{ outsideBookings: OutsideBooking[] }>(`/pro/staff/${id}/hours`, { hours }),
      },
      reviews: {
        list: (q: { cursor?: string; limit?: number; unanswered?: boolean } = {}) =>
          get<Paginated<ProReviewItem>>('/pro/reviews', q as Query),
        unanswered: () => get<{ count: number }>('/pro/reviews/unanswered'),
        reply: (id: string, body: ReplyReviewInput) =>
          put<{ id: string; reply: string | null; repliedAt: string | null }>(
            `/pro/reviews/${id}/reply`,
            body,
          ),
      },
      clients: {
        list: (q: { q?: string; cursor?: string; limit?: number } = {}) =>
          get<Paginated<ProClient> & { total: number; blockedCount: number }>(
            '/pro/clients',
            q as Query,
          ),
        one: (key: string) => get<ProClient>(`/pro/clients/${encodeURIComponent(key)}`),
        /** Ce contact du carnet est-il déjà un client du salon ? (comparaison de numéros de tous pays) */
        matchContact: (phones: string[]) =>
          post<{ client: { clientKey: string; name: string; phone: string | null } | null }>('/pro/contacts/match', { phones }),
        block: (body: BlockClientInput) => post<void>('/pro/clients/block', body),
        unblock: (body: BlockClientInput) => post<void>('/pro/clients/unblock', body),
        history: (key: string, cursor?: string, limit = 50, status?: ClientHistoryStatus) =>
          get<Paginated<ProClientHistoryItem>>(`/pro/clients/${encodeURIComponent(key)}/history`, {
            cursor,
            limit,
            status,
          }),
        setNotes: (key: string, notes: string) =>
          put<void>(`/pro/clients/${encodeURIComponent(key)}/notes`, { notes }),
      },
      blocks: {
        list: (from?: string, to?: string) =>
          get<{ items: TimeBlock[] }>('/pro/blocks', { from, to }),
        create: (body: CreateTimeBlockInput) => post<TimeBlock>('/pro/blocks', body),
        remove: (id: string) => del<void>(`/pro/blocks/${id}`),
      },
      bookings: {
        list: (q: Partial<ListBookingsQuery> = {}) =>
          get<Paginated<BookingWithStaff>>('/pro/bookings', q as Query),
        pending: () => get<Paginated<BookingWithStaff>>('/pro/bookings/pending'),
        /** Rendez-vous pas encore vus, et le jour où ils tombent : compteurs de l'agenda. */
        unseen: () => get<{ total: number; byDate: Record<string, number>; bookingIds: string[] }>('/pro/bookings/unseen'),
        /** « J'ai vu ce rendez-vous » : fait baisser le compteur du jour et de l'onglet. */
        markSeen: (id: string) => post<void>(`/pro/bookings/${id}/seen`, {}),
        /** « J'ai vu ces rendez-vous » : ceux qu'un écran vient d'afficher (au plus 200). */
        markSeenMany: (ids: string[]) => post<void>('/pro/bookings/seen', { ids }),
        get: (id: string) => get<BookingWithStaff>(`/pro/bookings/${id}`),
        createWalkIn: (body: CreateWalkInBookingInput) =>
          post<BookingWithStaff>('/pro/bookings', body),
        /** Justificatif de versement (adresse signée 10 min). */
        depositProof: (id: string) => get<{ url: string; type: string | null }>(`/pro/bookings/${id}/deposit-proof`),
        /** Photo d'exemple de la cliente (adresse signée 10 min). */
        photo: (id: string) => get<{ url: string; urls?: string[] }>(`/pro/bookings/${id}/photo`),
        /** Valider (confirme le rendez-vous) ou refuser (avec motif) le justificatif. */
        decideDeposit: (id: string, body: { decision: 'accept' | 'reject'; reason?: string }) =>
          post<BookingWithStaff>(`/pro/bookings/${id}/deposit`, body),
        setStatus: (id: string, status: 'confirmed' | 'completed' | 'no_show', priceDa?: number) =>
          post<BookingWithStaff>(`/pro/bookings/${id}/status`, priceDa != null ? { status, priceDa } : { status }),
        cancel: (id: string, reason?: string, late?: boolean) =>
          post<BookingWithStaff>(`/pro/bookings/${id}/cancel`, { reason, late }),
        reschedule: (id: string, body: { startsAt: string; staffId?: string | null }) =>
          post<BookingWithStaff>(`/pro/bookings/${id}/reschedule`, body),
      },
    },

    /**
     * Administration de la place de marché. Toutes ces routes passent par `requireAdmin` côté
     * serveur : l'interface ne protège rien, une adresse devinée ne donne rien.
     */
    /** Page TERRAIN des distributeurs de flyers : lien personnel du lot, sans compte (27 déc. 2026). */
    terrain: {
      /** `pin` : code d'accès du lien (demandé une fois, retenu par l'appareil). */
      lot: (jeton: string, pin: string) => get<TerrainLot>(`/terrain/${jeton}`, { pin }, false),
      flyer: (jeton: string, code: string, pin: string) => get<{ numero: number; donne: boolean }>(`/terrain/${jeton}/flyer/${code}`, { pin }, false),
      distribuer: (jeton: string, body: { pin: string; code?: string; numero?: number; quantite?: number; jusqua?: number; salon?: string | null; lat?: number | null; lng?: number | null }) =>
        post<{ numero: number; jusqua: number; nombre: number; deja: number }>(`/terrain/${jeton}/distribuer`, body),
    },
    admin: {
      /** `mfa` faux : le code Google Authenticator n'a pas encore été saisi dans cette session (14 déc. 2026). */
      me: () => get<{ id: string; level: AdminLevel; mfa?: boolean }>('/admin/me'),
      overview: () => get<AdminOverview>('/admin/overview'),
      tableau: () => get<AdminTableau>('/admin/tableau'),
      finances: () => get<AdminFinances>('/admin/finances'),
      pubs: (frais?: boolean) => get<AdminPubs>('/admin/pubs', (frais ? { frais: '1' } : {}) as Query),
      flyers: () => get<AdminFlyers>('/admin/flyers'),
      flyerLot: (id: string) => get<{ lot: { id: string; numero: number; modele: 'hommes' | 'femmes'; quantite: number }; flyers: FlyerDuLot[] }>(`/admin/flyers/lots/${id}`),
      flyerCreerLot: (body: NouveauLotFlyers) => post<{ id: string; numero: number }>('/admin/flyers/lots', body),
      flyerImpression: (id: string) =>
        get<{ numero: number; modele: 'hommes' | 'femmes'; codes: { code: string; numero: number }[] }>(`/admin/flyers/lots/${id}/impression`),
      flyerLier: (code: string, cible: string | null) => put<{ ok: true }>(`/admin/flyers/${code}/pro`, { cible }),
      salons: (q: { q?: string; status?: 'published' | 'draft'; wilaya?: number; activite?: 'actifs' | 'sans'; cursor?: string; limit?: number } = {}) =>
        get<Paginated<AdminSalonRow> & { total: number }>('/admin/salons', q as Query),
      salon: (id: string) => get<AdminSalonSheet>(`/admin/salons/${id}`),
      profiles: (q: { q?: string; role?: 'client' | 'pro'; cursor?: string; limit?: number } = {}) =>
        get<Paginated<AdminProfileRow> & { total: number }>('/admin/profiles', q as Query),
      profile: (id: string) => get<AdminProfileSheet>(`/admin/profiles/${id}`),
      profileContacts: (id: string) => get<{ items: AdminContactRow[] }>(`/admin/profiles/${id}/contacts`),
      bookings: (q: { q?: string; status?: string; vue?: AdminRdvVue; cursor?: string; limit?: number } = {}) =>
        get<Paginated<AdminBookingRow> & { total: number }>('/admin/bookings', q as Query),
      audit: (q: { cursor?: string; limit?: number } = {}) => get<Paginated<AdminAuditRow>>('/admin/audit', q as Query),
      /** File des signalements d'avis ouverts, du plus récent au plus ancien. */
      reports: () => get<{ items: AdminReportRow[] }>('/admin/reports'),
      closeReport: (id: string, outcome: 'handled' | 'rejected', note?: string) =>
        post<void>(`/admin/reports/${id}/close`, { outcome, note }),
      /** Modèles d'étiquettes proposés aux professionnels (réglage de la plateforme, niveau owner pour écrire). */
      labelSettings: () => get<LabelSettings>('/admin/label-settings'),
      theme: () => get<{ theme: ThemeActif; mode: ThemeMode }>('/admin/theme'),
      saveTheme: (mode: ThemeMode) => put<{ theme: ThemeActif; mode: ThemeMode }>('/admin/theme', { mode }),
      /** Conseils & nouveautés pour les professionnels (20 nov. 2026). */
      news: () => get<{ items: ProNewsItem[] }>('/admin/news'),
      /** Abonnements de tous les salons (20 nov. 2026). */
      plans: () => get<{ items: AdminPlanRow[] }>('/admin/plans'),
      /** Marketing (23 nov. 2026) : inscriptions par provenance, vidéos du propriétaire. */
      /** Mesure d'audience anonyme (8 déc. 2026) : visites, pages, sorties, parcours, constats. */
      audience: (days: number) => get<AudienceStats>(`/admin/audience?days=${days}`),
      /** Moteur de croissance (10 déc. 2026) : indicateurs, politiques, effet réel, latence. */
      moteur: (days: number) => get<MoteurTableau>(`/admin/moteur?days=${days}`),
      setMoteurReglages: (body: MoteurReglagesApi) => put<MoteurReglagesApi>('/admin/moteur/reglages', body),
      runMoteur: () => post<Record<string, unknown>>('/admin/moteur/run', {}),
      setMoteurModele: (version: string | null) => put<{ version: string | null }>('/admin/moteur/modele', { version }),
      marketingStats: () => get<{ stats: Record<string, { client: number; pro: number; last: string }> }>('/admin/marketing/stats'),
      /** Acquisition des pros par réseau × métier : coûts, délai clic → publication, abandons (9 déc. 2026). */
      marketingAcquisition: (days = 30) => get<AcquisitionProStats>('/admin/marketing/acquisition', { days }),
      setAdSpend: (cle: string, eur: number | null) => put<{ ok: true }>('/admin/marketing/spend', { cle, eur }),
      marketingVideos: () => get<{ items: { name: string; size: number; createdAt: string | null }[] }>('/admin/marketing/videos'),
      marketingUploadUrl: (name: string) => post<{ path: string; token: string }>('/admin/marketing/videos/upload-url', { name }),
      marketingVideoUrl: (name: string) => get<{ url: string }>(`/admin/marketing/videos/${encodeURIComponent(name)}/url`),
      setPlan: (salonId: string, body: { plan: 'free' | 'pro' | 'salon'; until?: string | null; reason: string }) =>
        put<SalonPlanInfo>(`/admin/salons/${salonId}/plan`, body),
      /** Prix et conditions des abonnements (owner). */
      planSettings: () => get<PlanSettings>('/admin/plan-settings'),
      savePlanSettings: (body: PlanSettings & { reason: string }) => put<PlanSettings>('/admin/plan-settings', body),
      publishNews: (body: { title: string; body: string; url?: string; action?: string; notify: boolean }) =>
        post<{ item: ProNewsItem; notified: number }>('/admin/news', body),
      deleteNews: (id: string) => del<void>(`/admin/news/${id}`),
      /** Campagnes de notifications (25 nov. 2026) : publics filtrés, envoi immédiat / programmé / répété. */
      /** Message prédéfini (`PRO_MESSAGES`) à un salon : e-mail et/ou notification (5 déc. 2026). */
      messageSalon: (id: string, body: { message: string; email: boolean; push: boolean }) =>
        post<{ email: 'sent' | 'no_address' | 'skipped'; push: 'queued' | 'no_device' | 'skipped'; devices: number; appli?: AdminAppliEtat | null }>(`/admin/salons/${id}/message`, body),
      /** Notification écrite par le super admin, à UN compte (client ou pro), 7 déc. 2026. */
      notifyProfile: (id: string, body: { title: string; body: string; url?: string }) =>
        post<{ role: 'client' | 'pro'; devices: number; created: number; appli?: AdminAppliEtat | null }>(`/admin/profiles/${id}/notify`, body),
      campaigns: () => get<{ items: AdminCampaign[] }>('/admin/campaigns'),
      campaignPreview: (audience: CampaignAudience) =>
        post<{ total: number; clients: number; pros: number; reachable: number }>('/admin/campaigns/preview', { audience }),
      createCampaign: (body: CampaignInput & { audience: CampaignAudience; sendAt: string | null; repeat: CampaignRepeat }) =>
        post<{ campaign: AdminCampaign }>('/admin/campaigns', body),
      testCampaign: (body: CampaignInput) => post<{ targeted: number; created: number }>('/admin/campaigns/test', body),
      runCampaign: (id: string) => post<{ campaign: AdminCampaign }>(`/admin/campaigns/${id}/run`, {}),
      cancelCampaign: (id: string) => post<{ campaign: AdminCampaign }>(`/admin/campaigns/${id}/cancel`, {}),
      saveLabelSettings: (body: LabelSettings) => put<LabelSettings>('/admin/label-settings', body),
      salonLabelSocials: (salonId: string) => get<LabelSocial[]>(`/admin/salons/${salonId}/label-socials`),
      salonLabelStyle: (salonId: string) => get<LabelStyle>(`/admin/salons/${salonId}/label-style`),

      /**
       * Agir (lot 2). Chaque geste porte un MOTIF et laisse une ligne au journal : une suspension
       * se justifie devant la personne suspendue, et six mois plus tard il ne reste que l'écrit.
       */
      suspendSalon: (id: string, body: { level: SuspensionLevel; reason: string }) =>
        post<Suspension & { id: string }>(`/admin/salons/${id}/suspend`, body),
      unsuspendSalon: (id: string, reason?: string) =>
        post<Suspension & { id: string }>(`/admin/salons/${id}/unsuspend`, { reason }),
      /** Entrer dans l'espace d'un professionnel : délivre le jeton de contrôle (deux heures). */
      control: (id: string) => post<AdminControl>(`/admin/salons/${id}/control`),
      /** En sortir : le jeton meurt seul à son échéance, cet appel ne fait que dater la sortie au journal. */
      endControl: (id: string) => post<void>(`/admin/salons/${id}/control/end`),
      /** Bouclier anti-fraude : bloquer un fraudeur, son compte et ses appareils. */
      banProfile: (id: string, reason: string) =>
        post<{ interdits: number; email: string | null; phone: string | null; appareils: number; ips: string[] }>(`/admin/profiles/${id}/ban`, { reason }),
      profileFraud: (id: string) => get<AdminProfileFraud>(`/admin/profiles/${id}/fraud`),
      fraud: () => get<AdminFraud>('/admin/fraud'),
      deleted: (q?: string) => get<AdminDeleted>('/admin/fraud/deleted', q ? { q } : undefined),
      liftFraudBan: (id: string, reason: string) => post<{ ok: true }>(`/admin/fraud/bans/${id}/lift`, { reason }),
      suspendProfile: (id: string, reason: string) =>
        post<{ id: string; suspendedAt: string | null; suspendedReason: string | null }>(`/admin/profiles/${id}/suspend`, { reason }),
      unsuspendProfile: (id: string, reason?: string) =>
        post<{ id: string; suspendedAt: string | null; suspendedReason: string | null }>(`/admin/profiles/${id}/unsuspend`, { reason }),
      editProfile: (id: string, body: { fullName?: string; phone?: string; reason: string }) =>
        patch<{ id: string; fullName: string | null; phone: string | null }>(`/admin/profiles/${id}`, body),
      deleteProfile: (id: string, reason: string) => del<void>(`/admin/profiles/${id}`, { reason }),
      /** Santé de la plateforme (14 nov. 2026) : services branchés, notifications 24 h, activité. */
      health: () => get<AdminHealth>('/admin/health'),
      /** Équipe de la plateforme (niveau owner). */
      admins: () => get<{ items: AdminMember[] }>('/admin/admins'),
      grantAdmin: (body: { email: string; level: AdminLevel; reason: string }) => post<{ id: string; level: AdminLevel }>('/admin/admins', body),
      revokeAdmin: (id: string, reason: string) => post<{ id: string }>(`/admin/admins/${id}/revoke`, { reason }),
      hideReview: (id: string, reason: string) =>
        post<{ id: string; hiddenAt: string | null }>(`/admin/reviews/${id}/hide`, { reason }),
      unhideReview: (id: string, reason?: string) =>
        post<{ id: string; hiddenAt: string | null }>(`/admin/reviews/${id}/unhide`, { reason }),
      cancelBooking: (id: string, reason: string) =>
        post<BookingWithStaff>(`/admin/bookings/${id}/cancel`, { reason }),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
export type { Booking };

/** Santé de la plateforme, vue par l'administration (`GET /admin/health`). */
export interface AdminHealth {
  checkedAt: string;
  uptimeS: number;
  services: { key: 'db' | 'site' | 'email' | 'fcm' | 'apns' | 'webpush' | 'ia'; ok: boolean; ms?: number; status?: number; url?: string }[];
  push: { sent: number; no_device: number; opted_out: number; failed: number; waiting: number };
  activity: { bookings24: number; signups24: number; pendingAll: number; pendingOld: number; openReports: number };
}

/** Un membre de l'équipe de la plateforme (`GET /admin/admins`). */
export interface AdminMember {
  id: string;
  level: AdminLevel;
  createdAt: string;
  disabledAt: string | null;
  fullName: string | null;
  email: string | null;
  lastSignInAt: string | null;
  me: boolean;
}

/** Conseil ou nouveauté publié par l'administration pour les professionnels. */
export type CampaignRepeat = 'none' | 'daily' | 'weekly' | 'monthly';
export interface CampaignAudience {
  role: 'all' | 'client' | 'pro';
  device: 'any' | 'app' | 'no_app' | 'push' | 'no_push';
  plan: 'any' | 'free' | 'paid' | 'pro' | 'salon';
  market: 'any' | 'women' | 'men';
  newSinceDays: number | null;
  olderThanDays: number | null;
}
export interface CampaignInput {
  title: string;
  body: string;
  urlClient: string;
  urlPro: string;
}
export interface AdminCampaign {
  id: string;
  title: string;
  body: string;
  urlClient: string | null;
  urlPro: string | null;
  audience: CampaignAudience;
  status: 'scheduled' | 'sending' | 'done' | 'cancelled';
  repeat: CampaignRepeat;
  nextAt: string | null;
  createdAt: string;
  runs: { at: string; targeted: number; created: number }[];
}

export interface ProNewsItem {
  id: string;
  title: string;
  body: string;
  url: string | null;
  action: string | null;
  createdAt: string;
}

/** Abonnement d'un salon. */
export interface SalonPlanInfo {
  plan: 'free' | 'pro' | 'salon';
  until: string | null;
  note: string | null;
  updatedAt: string | null;
  /** Essai offert en cours (6 déc. 2026). */
  trial?: boolean;
  /** Le salon peut encore ouvrir ses 3 mois offerts. */
  trialAvailable?: boolean;
}

/** Une ligne de la gestion des abonnements (administration). */
/** Mesure d'audience (8 déc. 2026, `GET /v1/admin/audience`). Taux entre 0 et 1, durées en ms. */
/** Tunnel des professionnels, par VISITEUR (migration 0075) : de la page /app au salon en ligne. */
/** Une campagne pro (`réseau|campagne`) : de la visite au salon publié, et ce qu'elle a coûté. */
export interface LigneAcquisitionPro {
  cle: string;
  src: string;
  c: string;
  metier: string | null;
  metierNom: string | null;
  visiteurs: number;
  rejoindre: number;
  formulaire: number;
  inscriptions: number;
  salons: number;
  publies: number;
  delaiMedianMin: number | null;
  depenseEur: number | null;
  coutInscription: number | null;
  coutSalon: number | null;
  coutPublie: number | null;
}
export interface AcquisitionProStats {
  days: number;
  lignes: LigneAcquisitionPro[];
  /** « Votre métier » → salon en ligne, par métier choisi (abandon à l'étape 3). */
  metiers?: { metier: string; metierNom: string; choisis: number; publies: number }[];
}

export type TunnelPro = Record<'site' | 'acces' | 'creer' | 'inscrit' | 'salon', number> & {
  connexions?: number;
  landing?: number;
  cta?: number;
  store?: number;
  actif?: number;
  appli?: number;
};

export interface AudienceStats {
  days: number;
  total: { sessions: number; visiteurs: number; vues: number; pagesParSession: number; tauxRebond: number; reservations: number; tauxReservation: number; dureeMoyMs: number };
  jours: { jour: string; sessions: number; visiteurs: number; reservations: number }[];
  segments: { dim: string; val: string; sessions: number; reservations: number; rebonds: number }[];
  pages: { page: string; vues: number; sessions: number; dureeMoy: number; entrees: number; sorties: number; tauxSortie: number }[];
  tunnelClient: Record<'visite' | 'salon' | 'prestation' | 'quand' | 'confirmer' | 'reserve', number>;
  tunnelPro: TunnelPro;
  /** Le même tunnel par source (migration 0075), absent avant elle. */
  tunnelProSrc?: (TunnelPro & { src: string })[];
  constats: { sens: 'plus' | 'moins'; dim: string; val: string; sessions: number; mesure: 'reservation' | 'rebond' | 'sortie'; valeur: number; moyenne: number }[];
}

export interface AdminPlanRow extends SalonPlanInfo {
  salonId: string;
  name: string;
  slug: string;
  city: string | null;
  isPublished: boolean;
  createdAt: string;
}

/* ------------------------------------------------------------------ moteur de croissance (10 déc. 2026) */
export type MoteurModeApi = 'off' | 'shadow' | 'live';
export type MoteurEtageApi = 'regles' | 'contextuel' | 'predictif';
export interface MoteurReglagesApi {
  politiques: { retour: MoteurModeApi; favori: MoteurModeApi; panier: MoteurModeApi; alternative: MoteurModeApi; remplissage: MoteurModeApi };
  etageMax: MoteurEtageApi;
  temoinPct: number;
  plafondSemaine: number;
  ecartJours: number;
  heureDebut: number;
  heureFin: number;
}
export interface MoteurGroupe {
  decisions: number;
  closes: number;
  realisees: number;
  reservees: number;
  vues?: number;
  ca?: number;
}
export interface MoteurPolitiqueStats {
  politique: 'retour' | 'favori' | 'panier' | 'alternative' | 'remplissage';
  mode: MoteurModeApi;
  live: MoteurGroupe;
  temoin: MoteurGroupe;
  ombre: MoteurGroupe;
  effet: { moyenne: number; bas: number; haut: number; probPositif: number } | null;
  bras: { bras: string; decisions: number; closes: number; realisees: number; moyenne: number }[];
  horsLigne: { n: number; valeurJournal: number; valeurCible: number | null; tailleEffective: number } | null;
}
export interface MoteurKpis {
  days: number;
  clients: { total: number; nouveaux: number; premieresResa: number; avecResa: number; avecVisite: number; delaiPremiereResaJours: number | null };
  reservations: {
    creees: number;
    enLigne: number;
    parOrigine: Record<string, number>;
    realisees: number;
    annuleesClient: number;
    annuleesSalon: number;
    absences: number;
    tauxRealisation: number | null;
  };
  argent: { caRealise: number; panierMoyen: number | null; frequence: number | null; valeurVieClient: number | null; revenuPlateforme: number; revenuPlateformeTotal: number };
  retention: Record<string, { cohorte: number; revenus: number }>;
  remplissage: { ouvertMin: number; reserveMin: number; taux: number | null };
  canaux: { src: string; nouveaux: number; avecResa: number; avecVisite: number }[];
  salons: { id: string; nom: string; slug: string; enLigne: number; realisees: number; ca: number; vues: number; enLigne30: number; refus90: number; enLigne90: number; remplissage: number | null }[];
  semaines: { semaine: string; enLigne: number; realisees: number; nouveaux: number }[];
}
export interface MoteurDecision {
  id: string;
  at: string;
  politique: string;
  bras: string;
  mode: 'live' | 'shadow' | 'holdout';
  score: number | null;
  propension: number | null;
  salon: string | null;
  etape: string | null;
  etage: string | null;
  titre: string | null;
  corps: string | null;
  creneau: string | null;
  envoye: string | null;
  vu: string | null;
  reserve: string | null;
  issue: string | null;
  ca: number | null;
}
export interface MoteurTableau {
  kpis: MoteurKpis;
  moteur: {
    reglages: MoteurReglagesApi;
    politiques: MoteurPolitiqueStats[];
    portes: { etage: string; decisionsReelles: number; conversions: number; atteint: boolean }[];
    decisionsReelles: number;
    conversions: number;
    version: string;
    etage: MoteurEtageApi;
    modeleActif: string | null;
    modeles: { version: string; creeLe: string; valide: boolean; mesures: { n: number; nTest: number; aucTest: number; loglossTest: number; loglossReference: number; tauxBase: number } }[];
    dernier: { at: string; ms: number; saute?: string; candidats: Record<string, number>; ecartes: Record<string, number>; decisions: Record<string, number>; envoyes: number } | null;
  };
  decisions: MoteurDecision[];
  liquidite: { wilaya: number; nom: string; cote: 'women' | 'men'; salons: number; metiers: number; metiersCote: number; ouvertMin: number; reserveMin: number; enLigne30: number; vues30: number; favoris: number; intentions: number; perdues30: number; manques: string[]; score: number }[];
  pros: {
    total: number;
    salon: number;
    horaires: number;
    enLigne: number;
    demande: number;
    prestation: number;
    joursVersEnLigne: number | null;
    joursVersDemande: number | null;
    pros: { nom: string; slug: string | null; src: string; inscrit: string; etape: string; demandes30: number; autoConfirm: boolean | null }[];
  };
  requetes: { enLigne: number; aValider: number; expirees: number; refusees: number; derniereMinute: number; reponseMedianeMin: number | null; reponseP90Min: number | null; mesureDepuis: string | null };
  segments: { segments: Record<string, number>; attendues7: number; attendues30: number; optouts: number };
  trafic: { src: string; sessions: number; moins2s: number; plusUnePage: number; salon: number; quand: number; reserve: number; inscription: number; inscriptionPro: number; proEnLigne: number; entree: string | null }[];
  acquisition: {
    src: string;
    depenseEur: number | null;
    clientes: number;
    nouvellesClientes: number;
    premieresResa: number;
    venues: number;
    caSalons: number;
    pros: number;
    prosEnLigne: number;
    prosAvecDemande: number;
    coutPremiereResaEur: number | null;
    coutProEnLigneEur: number | null;
  }[];
  notifications: { comptes: number; joignables: number };
  recommandations: { id: string; categorie: string; titre: string; detail: string; impact: number; cout: 'faible' | 'moyen' | 'eleve'; confiance: number; score: number; lien?: string }[];
  latence: { depuis: string; global: { total: number; p50: number; p95: number; p99: number }; routes: { route: string; total: number; erreurs: number; p50: number; p95: number; p99: number }[] };
}
