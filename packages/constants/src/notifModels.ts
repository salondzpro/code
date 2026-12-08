/**
 * MODÈLES DE NOTIFICATION PRÉDÉFINIS (8 déc. 2026, demande du propriétaire : « garder les
 * notifications prédéfinies, ça aide beaucoup, et laisser le choix personnalisé »). Proposés dans
 * l'administration : fiche d'un compte, fiche d'un salon (messages aux pros, `PRO_MESSAGES`) et
 * campagnes. Un modèle REMPLIT le titre, le texte et la destination, qui restent modifiables ;
 * « Personnalisé » part d'une page blanche.
 *
 * Variables : `{prenom}` et `{salon}`, remplacées sur une fiche. En campagne, chaque personne reçoit
 * le même texte : seuls les modèles SANS variable y sont proposés. Vouvoiement, sobre, sans emoji.
 */
import { PRO_MESSAGES } from './proMessages';

export interface NotifModele {
  id: string;
  label: string;
  title: string;
  body: string;
  /** Écran ouvert au toucher ('' = ouvrir l'application). */
  path: string;
}

/** Pros : les mêmes que « Contacter le professionnel » (zéro doublon). */
export const PRO_MODELES: readonly NotifModele[] = PRO_MESSAGES.map((m) => ({ id: m.id, label: m.label, title: m.pushTitle, body: m.pushBody, path: m.path }));

export const CLIENT_MODELES: readonly NotifModele[] = [
  { id: 'c-bienvenue', label: 'Bienvenue', title: 'Bienvenue sur Salon DZ', body: 'Coiffure, ongles, cils, soins : trouvez un salon près de chez vous et réservez en quelques secondes.', path: '/salons' },
  { id: 'c-reserver', label: 'Prochain rendez-vous', title: 'C’est le moment de vous faire plaisir', body: 'Des créneaux sont libres aujourd’hui près de chez vous. Réservez sans appeler.', path: '/salons' },
  { id: 'c-avis', label: 'Laisser un avis', title: 'Comment s’est passé votre rendez-vous ?', body: 'Votre avis aide les autres clientes à choisir et le salon à s’améliorer.', path: '/rendez-vous' },
  { id: 'c-fidelite', label: 'Cadeaux fidélité', title: 'Vos cadeaux fidélité vous attendent', body: 'Chaque visite vous rapproche d’un cadeau dans vos salons préférés.', path: '/fidelite' },
  { id: 'c-favoris', label: 'Salons favoris', title: 'Vos salons favoris ont des créneaux', body: 'Retrouvez vos salons favoris et réservez votre prochain rendez-vous.', path: '/favoris' },
  { id: 'c-nouveaux', label: 'Nouveaux salons', title: 'De nouveaux salons près de chez vous', body: 'Découvrez les derniers salons arrivés sur Salon DZ dans votre ville.', path: '/salons' },
  { id: 'c-profil', label: 'Compléter son profil', title: 'Complétez votre profil', body: 'Votre nom et votre numéro à jour : vos salons vous reconnaissent et vous préviennent.', path: '/compte/informations' },
];

/** Pour tout le monde : fêtes et nouvelles de l'application. */
export const TOUS_MODELES: readonly NotifModele[] = [
  { id: 't-maj', label: 'Nouvelle version', title: 'Salon DZ s’améliore', body: 'Une nouvelle version est disponible : mettez à jour l’application pour en profiter.', path: '' },
  { id: 't-ramadan', label: 'Ramadan', title: 'Ramadan Moubarak', body: 'Toute l’équipe Salon DZ vous souhaite un bon Ramadan. Pensez à réserver vos rendez-vous à l’avance.', path: '' },
  { id: 't-aid', label: 'Aïd', title: 'Aïd Moubarak', body: 'Toute l’équipe Salon DZ vous souhaite une belle fête, entourée de vos proches.', path: '' },
  { id: 't-nouvel-an', label: 'Nouvel an', title: 'Bonne année', body: 'Toute l’équipe Salon DZ vous souhaite une belle année, pleine de beaux moments.', path: '' },
];

/** Remplit `{prenom}` et `{salon}` ; sans valeur, la phrase reste correcte. */
export function fillModele(s: string, v: { prenom?: string | null; salon?: string | null }): string {
  return s
    .replace(/\{prenom\}/g, v.prenom?.trim() || '')
    .replace(/\{salon\}/g, v.salon?.trim() || '')
    .replace(/\s+([,.:;!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Un modèle sans variable : utilisable en campagne. */
export const sansVariable = (m: NotifModele) => !/\{(prenom|salon)\}/.test(m.title + m.body);
