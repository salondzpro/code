/**
 * RÉEL EN COLLABORATION INSTAGRAM (22 déc. 2026, demande du propriétaire).
 *
 * @salondz.officiel publie le Réel de « Ma pub » et invite le compte du pro comme collaborateur : il
 * touche « Accepter » dans Instagram et le Réel paraît aussi sur son profil. Instagram ne nous dit pas
 * s'il a accepté : on sait seulement qu'il a ouvert le Réel depuis l'application (`ouvert`).
 */
export const REEL_COMPTE = 'salondz.officiel';
/** En dessous, un petit compteur de vues découragerait : on ne l'affiche pas. */
export const REEL_VUES_MIN = 100;
/** « Plus tard » : la fenêtre se repose autant de jours, et ne revient pas plus de fois que le maximum. */
export const REEL_REPOS_JOURS = 3;
export const REEL_REPORTS_MAX = 3;

export interface ReelCollab {
  etat: 'invite' | 'ouvert';
  /** Faut-il ouvrir la fenêtre d'elle-même à l'arrivée sur l'accueil ? */
  montrer: boolean;
  /** Compte Instagram invité, sans « @ ». */
  compte: string;
  /** Adresse du Réel sur Instagram. */
  lien: string;
  /** Abonnés du pro + ceux de Salon DZ ; `null` tant que le nombre réel n'est pas connu. */
  audience: number | null;
  /** Vraies vues du Réel ; `null` si inconnues ou sous `REEL_VUES_MIN`. */
  vues: number | null;
  /** Depuis la publication : visites de la page et rendez-vous venus d'Instagram. */
  visites: number;
  rendezVous: number;
}
