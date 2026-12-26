/**
 * ABONNEMENTS DES PROFESSIONNELS (20 nov. 2026, demande du propriétaire). Les clientes ne paient
 * jamais. Trois offres : Gratuit (tag « Free » sur le compte), Pro et Max (identifiants `free`, `pro`, `salon`). Lancement
 * « Black Friday » : −40 % À VIE pour tout pro inscrit avant la fin de `PLAN_PROMO_END`.
 *
 * L'abonnement d'un salon est posé par le SUPER ADMIN (`/admin/abonnements`) après paiement
 * (BaridiMob / CCP) ; sans réglage, un salon est en Découverte. Le pro choisit son offre en écrivant
 * sur WhatsApp (`SUPPORT_WHATSAPP`) : plus direct que tout formulaire.
 */
export type PlanId = 'free' | 'pro' | 'salon';

export interface PlanDef {
  id: PlanId;
  /** Nom affiché (traduit par l'écran). */
  name: string;
  /** Prix normal, en dinars par mois. */
  price: number;
  /** Prix de lancement (Black Friday), en dinars par mois. */
  promo: number;
  /** Prix à l'année au tarif de lancement (2 mois offerts). */
  yearly: number;
  /** Pour qui, une ligne. */
  tagline: string;
  /** Ce que l'offre donne, du plus utile au moins utile. */
  features: string[];
}

export const PLANS: PlanDef[] = [
  {
    id: 'free',
    name: 'Gratuit',
    price: 0,
    promo: 0,
    yearly: 0,
    tagline: 'Pour démarrer seul(e)',
    features: ['Réservations en ligne illimitées', 'Agenda, demandes et rappels', 'Page publique, lien bio et QR code', 'Visible sur la place de marché', 'Stories et vidéo de réservation'],
  },
  {
    id: 'pro',
    name: 'Pro',
    price: 1200,
    promo: 690,
    yearly: 6900,
    tagline: 'Coiffeur ou esthéticienne indépendant(e)',
    features: [
      'Tout Gratuit',
      'Mis en avant dans votre ville',
      'Versement à la réservation (CCP)',
      'Programme fidélité',
      'Promotions sur vos prestations',
      'Crédit client',
    ],
  },
  {
    id: 'salon',
    name: 'Max',
    price: 1500,
    promo: 890,
    yearly: 8900,
    // 11 déc. 2026 (demande du propriétaire : pousser Max) : l'IA en avant, plus « avec une équipe » (95 % de solos).
    tagline: 'Votre agenda rempli par l’IA',
    // 26 déc. 2026 (demande du propriétaire) : ce que fait l'IA, dit clairement ; tout est réservé à Max par le
    // serveur (`lireMarketing` coupe les autres offres). Les remises exigent l'accord du pro (`/pro/marketing`).
    features: ['Tout Pro', 'Marketing ciblé IA', 'Relance des clients absents', 'Relance pour remplir vos créneaux vides', 'Remises ciblées, avec votre accord', 'Équipe : jusqu’à 8 personnes', 'Un agenda par personne', 'En tête de votre ville'],
  },
];

/**
 * MARKETING CIBLÉ IA = OFFRE MAX (11 déc. 2026, demande du propriétaire). Avantage affiché dans Max
 * (avec ses étincelles, `Plans.tsx`) ET verrouillé par le serveur (`lib/moteur/marketing.ts`).
 */
export const PLAN_FEATURE_MARKETING_IA = 'Marketing ciblé IA';

/**
 * GARANTIE DE L'OFFRE MAX (26 déc. 2026, demande du propriétaire). Conditions : CGU § 10 (`/cgu#garantie-max`),
 * à modifier ensemble. Remboursement fait à la main par le propriétaire, sur demande WhatsApp.
 */
export const PLAN_GARANTIE_MAX = 'Satisfait ou remboursé si 0 RDV';

/** Essai offert à chaque nouveau professionnel : mois de Max gratuits, une fois par salon (6 déc. 2026). */
export const PLAN_TRIAL_MONTHS = 3;

/** Personnes actives au plus dans l'équipe avec l'offre Max (Gratuit et Pro : une). */
export const PLAN_TEAM_MAX = 8;

/** Dernier jour du tarif de lancement (inclus, heure d'Alger). Ignoré tant que `PLAN_PROMO_UNLIMITED`. */
export const PLAN_PROMO_END = '2027-12-31';

/**
 * Promo de lancement SANS échéance (6 déc. 2026, demande du propriétaire) : le tarif de lancement
 * 690 / 890 DA est le prix courant, le prix normal reste barré, indéfiniment. Pour revenir à une
 * promo datée : mettre `false` et une date dans `PLAN_PROMO_END`.
 */
export const PLAN_PROMO_UNLIMITED = true;

/** La promo de lancement est-elle active à cette date (clé AAAA-MM-JJ, heure d'Alger) ? */
export function planPromoActive(todayKey: string): boolean {
  return PLAN_PROMO_UNLIMITED || todayKey <= PLAN_PROMO_END;
}

/** Le numéro WhatsApp du support professionnel (questions, choix d'une offre). */
export const SUPPORT_WHATSAPP = '+33603044618';

/** Lien WhatsApp avec un message déjà écrit. */
export function supportWhatsAppUrl(text?: string): string {
  const n = SUPPORT_WHATSAPP.replace(/\D/g, '');
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export function planById(id: string | null | undefined): PlanDef {
  return PLANS.find((p) => p.id === id) ?? PLANS[0]!;
}
