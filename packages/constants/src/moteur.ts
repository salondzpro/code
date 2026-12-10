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
 */
export type MoteurPolitique = 'retour' | 'favori' | 'panier';
export const MOTEUR_POLITIQUES: readonly MoteurPolitique[] = ['retour', 'favori', 'panier'];

/** Variantes de message mises en concurrence (échantillonnage de Thompson). */
export const MOTEUR_BRAS: Record<MoteurPolitique, readonly string[]> = {
  retour: ['simple', 'creneau'],
  favori: ['creneau', 'avis'],
  panier: ['rappel', 'rarete'],
};

/** Fenêtre d'attribution : un rendez-vous pris dans ce délai après la décision lui revient. */
export const MOTEUR_FENETRE_JOURS: Record<MoteurPolitique, number> = { retour: 7, favori: 7, panier: 2 };

/** Délai minimal avant de reconsidérer la même personne pour la même politique et le même salon. */
export const MOTEUR_RECHARGE_JOURS: Record<MoteurPolitique, number> = { retour: 21, favori: 14, panier: 1 };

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
}

/**
 * Par défaut TOUT EN OMBRE : le moteur calcule et journalise ce qu'il aurait envoyé, sans rien
 * envoyer. Le propriétaire passe une politique en « réel » depuis `/admin/moteur` après avoir lu
 * ce qu'elle aurait fait. Rien de nouveau n'atteint un téléphone sans ce geste.
 */
export const MOTEUR_REGLAGES_DEFAUT: MoteurReglages = {
  politiques: { retour: 'shadow', favori: 'shadow', panier: 'shadow' },
  temoinPct: 10,
  plafondSemaine: 2,
  ecartJours: 3,
  heureDebut: 10,
  heureFin: 20,
};

/**
 * Rythme habituel entre deux visites, par métier (jours). Sert tant qu'une cliente n'a pas assez
 * d'historique ; ensuite son propre rythme prend le dessus (moyenne pondérée, voir la migration 0078).
 * `null` = pas de retour attendu (piercing).
 */
export const MOTEUR_RYTHME_JOURS: Record<string, number | null> = {
  barbe: 10,
  barbier: 14,
  'coiffure-homme': 21,
  coiffure: 28,
  tresses: 42,
  lissage: 90,
  'coloration-meches': 42,
  'soins-peau': 30,
  'coiffure-femme': 35,
  'coiffure-lissage': 90,
  esthetique: 30,
  onglerie: 21,
  ongles: 21,
  manucure: 21,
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
