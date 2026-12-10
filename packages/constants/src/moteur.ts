/**
 * MOTEUR DE CROISSANCE (10 déc. 2026) — réglages UNIQUES, lus par l'API et par l'administration.
 *
 * Le moteur décide qui contacter, quand et avec quel message pour faire revenir un client ou lui
 * faire finir une réservation. Il ne compte comme succès qu'un rendez-vous RÉALISÉ (`completed`),
 * jamais un clic. Voir `docs/MOTEUR_CROISSANCE.md`.
 */

/** Ce que fait une politique : rien, calcul seul sans envoi (ombre), ou envoi réel. */
export type MoteurMode = 'off' | 'shadow' | 'live';

/**
 * Les politiques du moteur.
 *  - `retour`  : la cliente arrive au moment habituel de sa prochaine visite chez un salon déjà fréquenté.
 *  - `favori`  : un salon gardé en favori, jamais réservé (ou pas depuis 60 j), qui a de la place.
 *  - `panier`  : réservation commencée (écran « Confirmer ») et jamais terminée.
 *  - `alternative` : demande refusée ou expirée → un salon proche du même métier qui a de la place.
 */
export type MoteurPolitique = 'retour' | 'favori' | 'panier' | 'alternative' | 'remplissage';
export const MOTEUR_POLITIQUES: readonly MoteurPolitique[] = ['retour', 'favori', 'panier', 'alternative', 'remplissage'];

/**
 * Version de la logique de décision, journalisée avec chaque décision : on sait toujours quelle version
 * a produit quel résultat, et on compare deux versions sur des faits.
 */
export const MOTEUR_VERSION = '2026-12-11';

/**
 * Étages d'apprentissage, du plus simple au plus avancé. Chacun ne s'allume que si ses seuils de données
 * sont atteints (`MOTEUR_PORTES`) ET si l'étage maximal autorisé le permet (`etageMax`) : baisser
 * l'étage maximal = RETOUR ARRIÈRE immédiat, sans redéploiement.
 */
export type MoteurEtage = 'regles' | 'contextuel' | 'predictif';
export const MOTEUR_ETAGES: readonly MoteurEtage[] = ['regles', 'contextuel', 'predictif'];

/** Variantes de message mises en concurrence (échantillonnage de Thompson). */
export const MOTEUR_BRAS: Record<MoteurPolitique, readonly string[]> = {
  retour: ['simple', 'creneau', 'promo', 'remise10', 'remise15', 'remise20', 'remise25', 'remise30', 'remise40', 'remise50'],
  favori: ['creneau', 'avis', 'promo', 'remise10', 'remise15', 'remise20', 'remise25', 'remise30', 'remise40', 'remise50'],
  panier: ['rappel', 'rarete', 'remise10', 'remise15', 'remise20', 'remise25', 'remise30', 'remise40', 'remise50'],
  alternative: ['creneau', 'avis'],
  remplissage: ['creneau', 'remise10', 'remise15', 'remise20', 'remise25', 'remise30', 'remise40', 'remise50'],
};

/**
 * MARKETING CIBLÉ (11 déc. 2026, demande du propriétaire) : TOUS les pros sont inscrits d'office aux
 * relances de leurs clientes (sans remise). Une RÉDUCTION ne part qu'avec l'autorisation du pro : au moins
 * `MARKETING_REMISE_MIN` %, au plus le maximum qu'il choisit (`MARKETING_REMISE_DEFAUT` % par défaut,
 * `MARKETING_REMISE_PLAFOND` % au plus). Le moteur choisit le niveau (bras `remiseNN`) qui maximise le
 * chiffre NET du pro (probabilité de venue × panier × (1 − réduction)), pour les clientes hésitantes ou
 * absentes depuis longtemps et les créneaux qui risquent de rester vides — jamais pour une cliente qui
 * serait venue de toute façon.
 */
export interface MarketingSalon {
  /** Relances Salon DZ de ses clientes (sans remise) : oui par défaut. */
  programme: boolean;
  /** Offres ciblées avec réduction : seulement si le pro l'autorise. */
  remises: boolean;
  /** Réduction maximale autorisée, en %. */
  remiseMax: number;
}
export const MARKETING_REMISE_MIN = 10;
export const MARKETING_REMISE_DEFAUT = 20;
export const MARKETING_REMISE_PLAFOND = 50;
export const MARKETING_DEFAUT: MarketingSalon = { programme: true, remises: false, remiseMax: MARKETING_REMISE_DEFAUT };
/** Niveaux de réduction proposés au choix du moteur (filtrés par le maximum du pro). */
export const MARKETING_NIVEAUX = [10, 15, 20, 25, 30, 40, 50] as const;
/** Une offre vaut pour un rendez-vous qui commence dans les N jours (remplir l'agenda maintenant). */
export const MARKETING_OFFRE_JOURS = 3;
/** Une offre au plus par cliente et par salon sur N jours (anti-abus). */
export const MARKETING_OFFRE_RECHARGE_JOURS = 30;
/** Pourcentage d'un bras de remise (`remise20` → 20), sinon null. */
export function pctRemise(bras: string): number | null {
  const m = /^remise(\d+)$/.exec(bras);
  return m ? Number(m[1]) : null;
}

/** Fenêtre d'attribution : un rendez-vous pris dans ce délai après la décision lui revient. */
export const MOTEUR_FENETRE_JOURS: Record<MoteurPolitique, number> = { retour: 7, favori: 7, panier: 2, alternative: 2, remplissage: 3 };

/** Délai minimal avant de reconsidérer la même personne pour la même politique et le même salon. */
export const MOTEUR_RECHARGE_JOURS: Record<MoteurPolitique, number> = { retour: 21, favori: 14, panier: 1, alternative: 1, remplissage: 7 };

export interface MoteurReglages {
  politiques: Record<MoteurPolitique, MoteurMode>;
  /** Part des comptes tenus à l'écart pour mesurer l'effet réel (groupe témoin), en %. */
  temoinPct: number;
  /** Au plus N messages du moteur par personne sur 7 jours. */
  plafondSemaine: number;
  /** Au moins N jours entre deux messages du moteur à la même personne. */
  ecartJours: number;
  /** Heures d'envoi (heure d'Alger) : jamais la nuit. */
  heureDebut: number;
  heureFin: number;
  /** Étage d'apprentissage le plus avancé autorisé (retour arrière = le baisser). */
  etageMax: MoteurEtage;
}

/**
 * Par défaut TOUT EN OMBRE : le moteur calcule et journalise ce qu'il aurait envoyé, sans rien
 * envoyer. Le propriétaire passe une politique en « réel » depuis `/admin/moteur` après avoir lu
 * ce qu'elle aurait fait. Rien de nouveau n'atteint un téléphone sans ce geste.
 */
export const MOTEUR_REGLAGES_DEFAUT: MoteurReglages = {
  politiques: { retour: 'shadow', favori: 'shadow', panier: 'shadow', alternative: 'shadow', remplissage: 'shadow' },
  temoinPct: 10,
  plafondSemaine: 2,
  ecartJours: 3,
  heureDebut: 10,
  heureFin: 21,
  etageMax: 'predictif',
};

/**
 * Rythme habituel entre deux visites, par métier (jours) — revu le 11 déc. 2026 avec le propriétaire : les
 * hommes passent chez le barbier chaque semaine, les ongles se refont toutes les 3 semaines à 1 mois. Sert tant qu'une cliente n'a pas assez
 * d'historique ; ensuite son propre rythme prend le dessus (moyenne pondérée, voir la migration 0078).
 * `null` = pas de retour attendu (piercing).
 */
export const MOTEUR_RYTHME_JOURS: Record<string, number | null> = {
  barbe: 7,
  barbier: 7,
  'coiffure-homme': 10,
  coiffure: 14,
  tresses: 42,
  lissage: 90,
  'coloration-meches': 42,
  'soins-peau': 30,
  'coiffure-femme': 30,
  'coiffure-lissage': 90,
  esthetique: 30,
  onglerie: 24,
  ongles: 24,
  manucure: 24,
  cils: 21,
  sourcils: 21,
  soins: 30,
  'spa-hammam': 30,
  laser: 42,
  maquillage: 60,
  epilation: 28,
  piercing: null,
};
/** Rythme quand le métier de la prestation est inconnu. */
export const MOTEUR_RYTHME_DEFAUT = 30;

/**
 * Seuils de données avant d'allumer les étages d'apprentissage suivants. En dessous, le moteur reste
 * sur ses règles + Thompson simple : un modèle appris sur trop peu de cas apprend du bruit.
 */
export const MOTEUR_PORTES = {
  /** Thompson par segment (contexte : politique × étape × marché). */
  contextuel: { decisionsReelles: 300, conversions: 30 },
  /** Modèle prédictif de conversion (régression logistique sur les signaux). */
  predictif: { decisionsReelles: 2000, conversions: 150 },
  /** Apprentissage par renforcement (évaluation hors ligne pondérée par les propensions). */
  renforcement: { decisionsReelles: 10000, conversions: 800 },
} as const;

/**
 * BON MOMENT (11 déc. 2026) : une relance part à l'heure où la cliente réserve d'habitude (au moins 2 cas),
 * sinon aux pics réels de réservation de Salon DZ (10 h et 20 h, heure d'Alger, mesurés sur les
 * réservations en ligne). Pour une cliente au jour de rendez-vous régulier, la veille ou le matin même.
 * Une réservation non terminée et une alternative partent tout de suite : elles ne peuvent pas attendre.
 */
export const MOTEUR_HEURES_PIC = [10, 20] as const;
