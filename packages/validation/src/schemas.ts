import { z } from 'zod';
import {
  EMAIL_CODE_LENGTH, nettoyerEmail,
  CATEGORY_IDS,
  BOOKING_SOURCES,
  BOOKING_STATUSES,
  GENDER_TARGETS,
  MAX_TIME_BLOCK_DAYS,
  REPORT_REASONS,
  SALON_PHOTOS_SERVER_MAX,
  USER_ROLES,
  SALON_WORKS_SERVER_MAX,
  DEPOSIT_METHODS,
  DEPOSIT_MODES,
  DEPOSIT_PROOF_MAX_BYTES,
  DEPOSIT_PROOF_TYPES,
  REFERENCE_PHOTO_MAX_BYTES,
  REFERENCE_PHOTO_TYPES,
  DEPOSIT_SCOPES,
} from '@salondz/constants';
import * as p from './primitives';

// ---------- Profil ----------
export const updateProfileSchema = z.object({
  fullName: p.shortText(80).optional(),
  phone: p.phoneDZ.nullable().optional(),
  gender: z.enum(['male', 'female']).nullable().optional(),
  locale: z.enum(['fr', 'ar', 'en']).optional(),
  avatarUrl: p.httpUrl.nullable().optional(),
  /** Marché affiché par défaut (« Pour Hommes » / « Pour Femmes »), modifiable depuis le profil. */
  market: z.enum(['men', 'women']).nullable().optional(),
  /** Rappels de rendez-vous (la veille et 2 h avant) par notification : application mobile, sinon navigateur. */
  remindersEnabled: z.boolean().optional(),
  /** Push des confirmations (réservation, report, annulation) ; les notifications restent dans l'app. */
  notifyConfirmations: z.boolean().optional(),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const chooseRoleSchema = z.object({ role: z.enum(USER_ROLES) });

// ---------- Carnet « Mes contacts » (privé au compte) ----------
/**
 * Import du carnet : on REMPLACE l'ensemble du carnet par ce qui est envoyé (une re-synchronisation
 * repart du répertoire actuel). Les numéros ne sont PAS contraints au format algérien : un répertoire
 * contient des numéros de tous pays. On nettoie seulement (trim, longueurs, un nom obligatoire).
 */
const contactString = z.string().trim().min(1).max(120);
export const importContactsSchema = z.object({
  contacts: z
    .array(
      z.object({
        name: contactString,
        phones: z.array(contactString).max(20).default([]),
        emails: z.array(z.string().trim().max(160)).max(20).default([]),
        source: z.enum(['device', 'manual']).default('device'),
      }),
    )
    .max(5000),
  /**
   * `replace` (défaut, anciennes versions) : le carnet devient exactement cet ensemble ;
   * `merge` : on ajoute / met à jour sans rien retirer (sélecteur du navigateur, ajout à la main) ;
   * `mirror` : reprise COMPLÈTE du répertoire — met à jour, ajoute, et retire les contacts du
   *   téléphone qui n'y sont plus ; les contacts ajoutés à la main restent.
   * Dans les trois cas, un nom choisi dans l'application est conservé.
   */
  mode: z.enum(['replace', 'merge', 'mirror']).default('replace'),
});
export type ImportContactsInput = z.input<typeof importContactsSchema>;

/** Renommer un contact dans l'application (null ou vide = retour au nom du répertoire). */
export const renameContactSchema = z.object({
  customName: z.string().trim().max(120).nullable(),
});

/** Numéros d'un contact du carnet à rapprocher des clients du salon (espace pro). */
export const matchContactSchema = z.object({
  phones: z.array(z.string().trim().min(1).max(120)).min(1).max(20),
});

// ---------- Salon (pro) ----------
export const createSalonSchema = z.object({
  name: p.shortText(80),
  description: p.longText(1500).optional(),
  phone: p.phoneDZ.optional(),
  wilayaCode: p.wilayaCode,
  city: p.shortText(80),
  address: p.shortText(200).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  genderTarget: z.enum(GENDER_TARGETS).default('unisex'),
  /**
   * Spécialités du salon : TOUTES celles de ses prestations (11 déc. 2026 : plafonnées à 6, une pro à
   * plusieurs métiers — piercing, épilation, coiffure… — ne pouvait pas mettre son salon en ligne).
   */
  categoryIds: z.array(p.categoryId).min(1, 'Choisissez au moins une spécialité.').max(CATEGORY_IDS.length).transform((l) => [...new Set(l)]),
  logoUrl: p.httpUrl.nullable().optional(),
  zone: p.shortText(80).nullable().optional(),
});
export type CreateSalonInput = z.infer<typeof createSalonSchema>;

/** Le lien (slug) ne passe pas par ici : `PUT /pro/salon/slug` (anciens liens gardés, migration 0084). */
export const updateSalonSchema = createSalonSchema.partial().extend({
  coverUrl: p.httpUrl.nullable().optional(),
  isPublished: z.boolean().optional(),
  slotIntervalMinutes: p.slotInterval.optional(),
  bookingLeadTimeMinutes: z
    .number()
    .int()
    .min(0)
    .max(7 * 24 * 60)
    .optional(),
  bookingHorizonDays: z.number().int().min(1).max(90).optional(),
  autoConfirm: z.boolean().optional(),
  /** Annulation client gratuite jusqu'à N h avant (design « Règles de réservation »). */
  cancelMinHours: z.number().int().min(0).max(168).optional(),
  /** Temps de battement entre deux rendez-vous (minutes). */
  bufferMinutes: z.number().int().min(0).max(120).optional(),
  /** Heures proposées selon la durée de la prestation (migration 0088). */
  slotsByDuration: z.boolean().optional(),
  /** Se déplacer à domicile. */
  homeService: z.boolean().optional(),
  /** Report par le client autorisé (règle « Report client »). */
  allowClientReschedule: z.boolean().optional(),
  /** Acompte demandé sur place (information client). */
  depositRequired: z.boolean().optional(),
});
export type UpdateSalonInput = z.infer<typeof updateSalonSchema>;

export const setSalonPhotosSchema = z.object({
  photos: z.array(z.object({ url: p.httpUrl })).max(SALON_PHOTOS_SERVER_MAX),
});
/** Réalisations du salon (plusieurs photos du travail réel). */
export const setSalonWorksSchema = z.object({
  photos: z.array(z.object({ url: p.httpUrl })).max(SALON_WORKS_SERVER_MAX),
});

// ---------- Services ----------
/** Une prestation = une seule image représentative (les exemples vont dans les réalisations du salon). */
export const setServicePhotosSchema = z.object({
  photos: z.array(z.object({ url: p.httpUrl })).max(1),
});

/** Renommer une catégorie du catalogue : toutes les prestations du groupe `from` passent sous `name`. */
export const renameCategorySchema = z.object({
  from: p.shortText(60),
  name: p.shortText(60),
});

/**
 * Supprimer une catégorie : soit avec ses prestations, soit seule (les prestations passent « Sans catégorie »).
 * Une prestation déjà réservée n'est jamais effacée : elle est archivée (désactivée) pour préserver l'historique.
 */
export const deleteCategorySchema = z.object({
  name: p.shortText(60),
  mode: z.enum(['with-services', 'keep-services']),
});

/** Un supplément d'une prestation : nom et prix en plus (la durée ne change pas). */
export const serviceOptionSchema = z.object({
  id: p.uuid,
  name: p.shortText(40),
  priceDa: p.priceDa.refine((v) => v > 0, 'Indiquez le prix du supplément'),
  /** Temps en plus (minutes) : allonge le rendez-vous quand la cliente prend le supplément. */
  minutes: z.number().int().min(0).max(240).optional(),
});
export const createServiceSchema = z.object({
  name: p.shortText(80),
  description: p.longText(500).optional(),
  durationMinutes: p.durationMinutes,
  priceDa: p.priceDa,
  categoryId: p.categoryId.nullable().optional(),
  /** Groupe libre du catalogue (catégorie créée par le pro). */
  groupName: p.shortText(40).nullable().optional(),
  isActive: z.boolean().default(true),
  /** Rang dans le catalogue (création en parallèle à l'inscription, 22 nov. 2026) ; sinon à la suite. */
  sortOrder: z.number().int().min(0).max(1000).optional(),
  /** Prix « à partir de » : `priceDa` est un minimum. */
  priceFrom: z.boolean().optional(),
  /** Suppléments facultatifs (« Avec motif » + 500 DA), cochés par la cliente en réservant. */
  options: z.array(serviceOptionSchema).max(10).optional(),
});
export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export const updateServiceSchema = createServiceSchema.partial().extend({
  sortOrder: z.number().int().min(0).optional(),
});
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;

// ---------- Horaires ----------
export const openingHourSchema = z
  .object({
    dayOfWeek: p.dayOfWeek,
    opensAt: p.timeHM,
    closesAt: p.timeHM,
    isClosed: z.boolean().default(false),
  })
  .refine((h) => h.isClosed || h.opensAt < h.closesAt, {
    message: "L'heure d'ouverture doit précéder la fermeture",
    path: ['closesAt'],
  });
/** Remplace l'intégralité des horaires (jusqu'à 5 plages par jour : une ou plusieurs pauses). */
export const setOpeningHoursSchema = z.object({
  hours: z.array(openingHourSchema).min(1).max(35),
});
export type SetOpeningHoursInput = z.infer<typeof setOpeningHoursSchema>;

// ---------- Équipe ----------
export const createStaffSchema = z.object({
  displayName: p.shortText(60),
  /** Coordonnées du membre (E.164), jamais exposées côté public. */
  phone: p.phoneDZ.nullable().optional(),
  avatarUrl: p.httpUrl.nullable().optional(),
  /** Toutes les prestations (défaut) ou une sélection (`serviceIds`). */
  allServices: z.boolean().default(true),
  serviceIds: z.array(p.uuid).max(200).optional(),
});
export const updateStaffSchema = createStaffSchema.partial().extend({
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});
export const setStaffHoursSchema = z.object({
  hours: z
    .array(
      z
        .object({ dayOfWeek: p.dayOfWeek, startsAt: p.timeHM, endsAt: p.timeHM })
        .refine((h) => h.startsAt < h.endsAt, { message: 'Plage invalide', path: ['endsAt'] }),
    )
    .max(35),
});

// ---------- Clients bloqués ----------
/**
 * On bloque une IDENTITÉ, la même que celle de la fiche client (`clientKey`) : le compte et le
 * numéro sont retrouvés côté serveur, jamais déclarés par l'appelant. Un client de passage connu
 * du seul salon, sans compte ni numéro, est donc blocable lui aussi.
 */
/**
 * Réponse publique du salon à un avis. Une seule par avis : répondre à nouveau remplace la
 * réponse, et une réponse vide l'efface. Le professionnel répond, il ne corrige jamais l'avis.
 */
export const replyReviewSchema = z.object({
  reply: z.string().trim().max(600),
});
export type ReplyReviewInput = z.infer<typeof replyReviewSchema>;

export const blockClientSchema = z.object({
  clientKey: z.string().min(1).max(200),
  reason: p.shortText(200).optional(),
});
export type BlockClientInput = z.infer<typeof blockClientSchema>;
export const clientNotesSchema = z.object({ notes: z.string().trim().max(2000) });
export type ClientNotesInput = z.infer<typeof clientNotesSchema>;

// ---------- Blocages (congés, pauses) ----------
export const createTimeBlockSchema = z
  .object({
    staffId: p.uuid.nullable().optional(),
    startsAt: p.isoDateTime,
    endsAt: p.isoDateTime,
    reason: p.shortText(120).optional(),
    /** Des rendez-vous tombent dans la plage : true = les annuler (clients prévenus) et fermer quand même. */
    cancelBookings: z.boolean().optional(),
  })
  .refine((b) => new Date(b.startsAt) < new Date(b.endsAt), {
    message: 'La fin doit être après le début',
    path: ['endsAt'],
  })
  .refine(
    (b) =>
      new Date(b.endsAt).getTime() - new Date(b.startsAt).getTime() <=
      MAX_TIME_BLOCK_DAYS * 86_400_000,
    {
      message: 'Un blocage ne peut pas dépasser un an',
      path: ['endsAt'],
    },
  );
export type CreateTimeBlockInput = z.infer<typeof createTimeBlockSchema>;

// ---------- Réservations ----------
export const createBookingSchema = z
  .object({
    salonId: p.uuid,
    serviceId: p.uuid.optional(),
    /** Prestations cumulées (design C-F 08) : ordre = ordre de réalisation. */
    serviceIds: z.array(p.uuid).min(1).max(8).optional(),
    /** null/absent = "n'importe quel membre disponible". */
    staffId: p.uuid.nullable().optional(),
    startsAt: p.isoDateTime,
    notes: p.longText(300).optional(),
    /** Requis si le client n'a pas de nom sur son profil. */
    clientName: p.shortText(80).optional(),
    clientPhone: p.phoneDZ.optional(),
    /**
     * Rendez-vous pris POUR QUELQU'UN D'AUTRE : absent = pour soi. Le rendez-vous
     * appartient alors à cette personne (son compte s'il existe, retrouvé par son numéro)
     * et les règles métier se lisent sur elle. Le numéro est donc obligatoire : c'est lui
     * qui l'identifie.
     */
    beneficiary: z
      .object({ fullName: p.shortText(80), phone: p.phoneDZ })
      .optional(),
    /** D'où vient la personne : le réseau seulement. */
    origin: z.enum(['link', 'instagram', 'snapchat', 'qr', 'marketplace']).optional(),
    /** Code promo du salon (programme fidélité « code promo ») : vérifié côté serveur, une fois par client. */
    promoCode: z.string().trim().max(20).optional(),
    /** Suppléments cochés (identifiants pris dans `options` des prestations choisies). */
    optionIds: z.array(p.uuid).max(10).optional(),
  })
  .refine((b) => !!b.serviceId || (b.serviceIds?.length ?? 0) > 0, {
    message: 'Choisissez au moins une prestation',
    path: ['serviceIds'],
  });
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

/**
 * Réservation créée par le pro (client de passage / téléphone). Comme côté client, plusieurs
 * prestations font UN rendez-vous et non plusieurs : un seul bloc dans l'agenda, un seul
 * historique pour le client, une seule chose à annuler ou à déplacer.
 */
export const createWalkInBookingSchema = z
  .object({
    serviceId: p.uuid.optional(),
    /** Prestations enchaînées, dans l'ordre de réalisation. */
    serviceIds: z.array(p.uuid).min(1).max(8).optional(),
    staffId: p.uuid,
    startsAt: p.isoDateTime,
    clientName: p.shortText(80),
    clientPhone: p.phoneDZ.optional(),
    notes: p.longText(300).optional(),
    source: z.enum(BOOKING_SOURCES).default('walk_in'),
  })
  .refine((b) => !!b.serviceId || (b.serviceIds?.length ?? 0) > 0, {
    message: 'Choisissez au moins une prestation',
    path: ['serviceIds'],
  });
export type CreateWalkInBookingInput = z.infer<typeof createWalkInBookingSchema>;

/** Signalement d'un avis (migration 0047) : un motif parmi quatre, et un mot facultatif. */
export const reportReviewSchema = z.object({
  reason: z.enum(REPORT_REASONS),
  message: p.longText(300).optional(),
});
export type ReportReviewInput = z.infer<typeof reportReviewSchema>;

export const cancelBookingSchema = z.object({
  reason: p.shortText(200).optional(),
});
/** Annulation par le pro : `late` = pour retard (autorisée seulement une fois le retard toléré dépassé). */
export const proCancelBookingSchema = cancelBookingSchema.extend({
  late: z.boolean().optional(),
});

export const rescheduleBookingSchema = z.object({
  startsAt: p.isoDateTime,
  staffId: p.uuid.nullable().optional(),
});

export const updateBookingStatusSchema = z.object({
  status: z.enum(['confirmed', 'completed', 'no_show']),
  /** « Terminé » d'un prix « à partir de » : le montant réellement encaissé (migration 0076). */
  priceDa: p.priceDa.optional(),
});

/** Clients du salon : recherche et pagination côté serveur (jamais toute la base). */
export const proClientsQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type ProClientsQuery = z.infer<typeof proClientsQuerySchema>;
export const pageQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/** Historique d'un client : page + filtre de statut (Terminés / Annulés / Absences). */
export const clientHistoryQuerySchema = pageQuerySchema.extend({
  status: z.enum(['completed', 'cancelled', 'no_show']).optional(),
});
export type ClientHistoryStatus = NonNullable<z.infer<typeof clientHistoryQuerySchema>['status']>;

export const listBookingsQuerySchema = z.object({
  from: p.dateKey.optional(),
  to: p.dateKey.optional(),
  status: z.enum(BOOKING_STATUSES).optional(),
  staffId: p.uuid.optional(),
  /** Seulement les rendez-vous de la même personne que celui-ci (même numéro, sinon même nom). */
  sameClientAs: p.uuid.optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});
export type ListBookingsQuery = z.infer<typeof listBookingsQuerySchema>;

export const myBookingsQuerySchema = z.object({
  scope: z.enum(['upcoming', 'past', 'cancelled']).default('upcoming'),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type MyBookingsQuery = z.infer<typeof myBookingsQuerySchema>;

// ---------- Recherche & disponibilité (public) ----------
export const searchSalonsQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  wilaya: z.coerce.number().int().min(1).max(58).optional(),
  city: z.string().trim().max(80).optional(),
  category: p.categoryId.optional(),
  gender: z.enum(GENDER_TARGETS).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  /** Rayon autour de (lat, lng) en km — design « Localisation et rayon » (1, 2, 5, 10). */
  radiusKm: z.coerce.number().min(0.5).max(100).optional(),
  /** Tri — design « Trier les résultats ». */
  sort: z.enum(['relevance', 'rating', 'price_asc', 'price_desc']).optional(),
  /** « Dispo aujourd'hui ». */
  availableToday: z
    .enum(['1', '0', 'true', 'false'])
    .transform((v) => v === '1' || v === 'true')
    .optional(),
  /** « Note 4,5+ » : note moyenne minimale (salons notés uniquement). */
  ratingMin: z.coerce.number().min(1).max(5).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(1000).default(0),
});
export type SearchSalonsQuery = z.infer<typeof searchSalonsQuerySchema>;

export const availabilityQuerySchema = z
  .object({
    serviceId: p.uuid.optional(),
    /** Prestations cumulées : ids séparés par des virgules (durée = somme). */
    serviceIds: z
      .string()
      .regex(/^[0-9a-f-]{36}(,[0-9a-f-]{36}){0,7}$/i)
      .optional(),
    date: p.dateKey,
    staffId: p.uuid.optional(),
    /** Suppléments cochés : leur temps en plus allonge le créneau cherché. */
    optionIds: z
      .string()
      .regex(/^[0-9a-f-]{36}(,[0-9a-f-]{36}){0,9}$/i)
      .optional(),
  })
  .refine((q) => !!q.serviceId || !!q.serviceIds, {
    message: 'serviceId ou serviceIds requis',
    path: ['serviceId'],
  });

export const citiesQuerySchema = z.object({
  wilaya: z.coerce.number().int().min(1).max(58).optional(),
  gender: z.enum(GENDER_TARGETS).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  q: z.string().trim().max(80).optional(),
});
export type CitiesQuery = z.infer<typeof citiesQuerySchema>;

export const suggestQuerySchema = z.object({
  q: z.string().trim().min(1).max(80),
  gender: z.enum(GENDER_TARGETS).optional(),
  wilaya: z.coerce.number().int().min(1).max(58).optional(),
  /** Même périmètre que la liste des résultats (26 nov. 2026) : les compteurs doivent dire vrai. */
  city: z.string().trim().max(80).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(0.5).max(100).optional(),
  category: p.categoryId.optional(),
  ratingMin: z.coerce.number().min(1).max(5).optional(),
  availableToday: z
    .enum(['1', '0', 'true', 'false'])
    .transform((v) => v === '1' || v === 'true')
    .optional(),
});
export type SuggestQuery = z.infer<typeof suggestQuerySchema>;
export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;

// ---------- Avis ----------
export const createReviewSchema = z.object({
  bookingId: p.uuid,
  rating: z.number().int().min(1).max(5),
  comment: p.longText(600).optional(),
});
export type CreateReviewInput = z.infer<typeof createReviewSchema>;

// ---------- Push ----------
/**
 * Jeton de notification. Sur mobile c'est un jeton Expo (~50 caractères) ; sur le web c'est
 * l'abonnement Web Push sérialisé (endpoint + deux clés), qui dépasse régulièrement 350
 * caractères. Le plafond de 300 rejetait donc tout abonnement navigateur.
 */
export const registerPushTokenSchema = z.object({
  token: z.string().min(10).max(1000),
  platform: z.enum(['ios', 'android', 'web']),
  deviceName: z.string().max(80).optional(),
  /** Application qui enregistre le jeton : sur iPhone, Apple exige le `apns-topic` de la bonne application. */
  appId: z.enum(['dz.salondz.app', 'pro.salondz.app']).optional(),
});

// ---------- Auth ----------
/**
 * Adresse e-mail tapée par une personne : nettoyée (`nettoyerEmail`, caractères invisibles des claviers
 * de téléphone, point final…) PUIS contrôlée, avec un message français (11 déc. 2026).
 */
const emailSaisi = z.preprocess((v) => (typeof v === 'string' ? nettoyerEmail(v) : v), z.string().email('Adresse e-mail invalide.'));
export const emailOtpRequestSchema = z.object({
  email: emailSaisi,
  role: z.enum(USER_ROLES).optional(),
});
export const emailOtpVerifySchema = z.object({
  email: emailSaisi,
  token: z
    .string()
    .trim()
    .regex(/^\d{4,8}$/),
});

/** Connexion de démonstration (comptes à accès direct, sans SMS). */
/** Chemin de retour dans l'application après un lien e-mail (relatif, jamais une URL externe). */
const nextPath = z.string().trim().max(300).regex(/^\/(?!\/)/, 'Chemin invalide').default('/');
/** Chemin de retour d'une INSCRIPTION : un chemin inattendu ramène à l'accueil, il ne bloque jamais la création du compte. */
const nextPathSouple = nextPath.catch('/');
/** Inscription par e-mail : compte créé côté API, lien de confirmation envoyé par nos soins. */
export const emailSignupSchema = z.object({
  email: emailSaisi,
  password: z.string().min(8, 'Mot de passe trop court : 8 caractères au minimum.').max(200, 'Mot de passe trop long.'),
  role: z.enum(USER_ROLES).default('client'),
  next: nextPathSouple,
  /**
   * INSCRIPTION CLIENTE DIRECTE (14 nov. 2026, demande du propriétaire) : nom + « femme / homme »
   * donnés sur le même écran que l'adresse et le mot de passe ; le compte s'ouvre au code ou au lien reçu.
   */
  fullName: z.string().trim().max(200).transform((v) => v.replace(/\s+/g, ' ').slice(0, 80)).pipe(z.string().min(2, 'Indiquez votre prénom et votre nom.')).optional(),
  gender: z.enum(['male', 'female']).optional().catch(undefined),
  /** Numéro algérien, avec ou sans le 0 du début (17 nov. 2026) : obligatoire à l'écran, contrôlé ici. */
  phone: p.phoneDZ.optional(),
  /** Provenance de campagne retenue sur l'appareil (23 nov. 2026) : compteur seulement, rien sur la personne. */
  acq: z.object({ src: z.string().trim().max(30), c: z.string().trim().max(40).optional(), at: z.number().int().positive().optional() })
    .optional()
    .catch(undefined),
  /** Preuve anti-robots (`GET /auth/challenge`, `apps/api/src/lib/antibot.ts`). */
  challenge: z.string().max(200).optional(),
  nonce: z.string().max(32).optional(),
});
export type EmailSignupInput = z.infer<typeof emailSignupSchema>;
/** Lien de connexion, renvoi de confirmation, mot de passe oublié : une adresse (+ retour). */
export const emailLinkSchema = z.object({
  email: emailSaisi,
  next: nextPath,
  /** Portail d'où part la demande (client ou pro) : un lien n'ouvre jamais l'autre application. */
  role: z.enum(USER_ROLES).optional(),
  /** Preuve anti-robots (`GET /auth/challenge`, `apps/api/src/lib/antibot.ts`). */
  challenge: z.string().max(200).optional(),
  nonce: z.string().max(32).optional(),
});
export type EmailLinkInput = z.infer<typeof emailLinkSchema>;
/** Code reçu par e-mail à l'inscription ; `password` : celui tapé sur le même écran. */
export const emailCodeSchema = z.object({
  email: emailSaisi,
  role: z.enum(USER_ROLES).default('client'),
  code: z.string().trim().regex(new RegExp(`^\\d{${EMAIL_CODE_LENGTH}}$`), `Entrez les ${EMAIL_CODE_LENGTH} chiffres du code.`),
  password: z.string().min(8).max(200).optional(),
});
export type EmailCodeInput = z.infer<typeof emailCodeSchema>;
/** Vérification d'une adresse AVANT l'inscription (dès la première étape) : libre, ou déjà prise. */
export const emailCheckSchema = z.object({
  email: emailSaisi,
  role: z.enum(USER_ROLES).default('client'),
  /** Preuve anti-robots (`GET /auth/challenge`, `apps/api/src/lib/antibot.ts`). */
  challenge: z.string().max(200).optional(),
  nonce: z.string().max(32).optional(),
});
/** Connexion par mot de passe via l'API (anti-robots, 23 nov. 2026). `proofFor` : l'adresse tapée (la preuve vaut aussi pour ses adresses internes). */
export const passwordLoginSchema = z.object({
  email: emailSaisi,
  password: z.string().min(1).max(200),
  proofFor: emailSaisi.optional(),
  /** Preuve anti-robots (`GET /auth/challenge`, `apps/api/src/lib/antibot.ts`). */
  challenge: z.string().max(200).optional(),
  nonce: z.string().max(32).optional(),
});
export type PasswordLoginInput = z.infer<typeof passwordLoginSchema>;
export type EmailCheckInput = z.infer<typeof emailCheckSchema>;
/**
 * `available` : aucune inscription ; `pro` / `client` : un compte CONFIRMÉ de ce rôle existe ;
 * `pending` : une inscription a commencé mais le lien de confirmation n'a pas été ouvert.
 */
export type EmailCheckStatus = 'available' | 'pro' | 'client' | 'pending';

/** Relais d'un lien e-mail : jeton haché Supabase, type de vérification, retour sur le site. */
export const authGoQuerySchema = z.object({
  t: z.string().min(10).max(200),
  type: z.enum(['signup', 'magiclink', 'recovery', 'invite', 'email_change']),
  r: z.string().max(500),
});

/** Compte de démonstration : par adresse e-mail (accès direct) ou, pour l'application mobile, ancien numéro + code fixe. */
export const devLoginSchema = z
  .object({
    email: emailSaisi.optional(),
    phone: p.phoneDZ.optional(),
    code: z.string().trim().min(1).max(8).optional(),
  })
  .refine((b) => !!b.email || (!!b.phone && !!b.code), { message: 'E-mail, ou numéro et code' });
export type DevLoginInput = z.infer<typeof devLoginSchema>;

/** Connexion par numéro : envoi d'un code par WhatsApp (23 nov. 2026). */
export const phoneCodeSchema = z.object({
  phone: p.phoneLogin,
  role: z.enum(USER_ROLES).default('client'),
  lang: z.enum(['fr', 'ar', 'en']).default('fr'),
  /** Preuve de travail anti-robots (`GET /auth/phone/challenge`) : casse-tête signé + solution. */
  challenge: z.string().max(200).optional(),
  nonce: z.string().max(32).optional(),
});
export type PhoneCodeInput = z.input<typeof phoneCodeSchema>;
/** Vérification du code reçu : le ticket (signé par l'API) porte l'échéance, jamais le code. */
export const phoneVerifySchema = z.object({
  phone: p.phoneLogin,
  role: z.enum(USER_ROLES).default('client'),
  code: z.string().trim().regex(/^\d{6}$/, 'Code à 6 chiffres'),
  /** Ancien écran (ticket signé) : ignoré depuis les codes en base (migration 0060). */
  ticket: z.string().max(200).optional(),
});
export type PhoneVerifyInput = z.input<typeof phoneVerifySchema>;

// ---------- Versement à la réservation (migration 0057) ----------
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v.length ? v : null))
    .nullable()
    .optional();

/** Réglage du versement. Un versement exigé sans compte où verser est refusé : la cliente serait bloquée. */
export const depositSettingsSchema = z
  .object({
    mode: z.enum(DEPOSIT_MODES),
    value: z.number().int().min(0).max(1_000_000),
    scope: z.enum(DEPOSIT_SCOPES).default('all'),
    method: z.enum(DEPOSIT_METHODS).default('ccp'),
    holder: optText(80),
    account: optText(60),
    note: optText(200),
  })
  .superRefine((v, ctx) => {
    if (v.mode === 'off') return;
    if (v.value < 1) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Indiquez le montant du versement.' });
    if (v.mode === 'percent' && v.value > 100) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Un pourcentage va de 1 à 100.' });
    if (!v.account) ctx.addIssue({ code: 'custom', path: ['account'], message: 'Indiquez votre numéro CCP (BaridiMob).' });
  });
export type DepositSettingsInput = z.infer<typeof depositSettingsSchema>;

/** Demande d'adresse d'envoi du justificatif. */
export const depositUploadSchema = z.object({
  contentType: z.enum(DEPOSIT_PROOF_TYPES),
  size: z.number().int().min(1).max(DEPOSIT_PROOF_MAX_BYTES),
});

/** Justificatif envoyé : le chemin rendu par l'adresse d'envoi. */
export const depositProofSchema = z.object({
  path: z.string().min(10).max(200),
});

/** Photo d'exemple d'une réservation (migration 0086) : adresse d'envoi, puis chemin déposé. */
export const referencePhotoUploadSchema = z.object({
  contentType: z.enum(REFERENCE_PHOTO_TYPES),
  size: z.number().int().min(1).max(REFERENCE_PHOTO_MAX_BYTES),
});
export const referencePhotoSchema = z.object({
  path: z.string().min(10).max(200),
  /** 1 = première photo (défaut : anciennes applications), 2 = deuxième. */
  place: z.union([z.literal(1), z.literal(2)]).default(1),
});

/** Décision du salon sur un justificatif. */
export const depositDecisionSchema = z.object({
  decision: z.enum(['accept', 'reject']),
  reason: z.string().trim().max(200).optional(),
});
