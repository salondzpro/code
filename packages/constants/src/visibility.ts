/**
 * Ce que la cliente voit, ou ne voit pas, de la fiche d'un salon.
 */

/**
 * Coordonnées directes du salon montrées à la cliente : numéro affiché, bouton d'appel,
 * bouton WhatsApp.
 *
 * Coupé volontairement. Tant que la réservation doit rester dans Salon DZ, donner le numéro
 * revient à envoyer la cliente conclure ailleurs : le rendez-vous n'existe alors ni dans
 * l'agenda du professionnel, ni dans son chiffre d'affaires, ni dans ses statistiques, et
 * la plateforme ne sert plus à rien pour cette visite.
 *
 * Le professionnel continue de voir le numéro de sa cliente : c'est lui qui a besoin de
 * joindre en cas d'imprévu, jamais l'inverse.
 *
 * Conséquence assumée : une cliente dont la réservation en ligne est suspendue n'a plus de
 * recours direct depuis l'application. Repasser cette constante à `true` réaffiche tout,
 * d'un seul endroit.
 */
export const SHOW_SALON_CONTACT_TO_CLIENTS = false;

/**
 * MODE TEST TEMPORAIRE (8 déc. 2026, demande du propriétaire) : le super administrateur (niveau
 * `owner`) peut OUVRIR le contenu du carnet « Mes contacts » d'un compte depuis sa fiche, pour
 * vérifier l'import avant l'ouverture au public (aucun vrai utilisateur à ce jour : la table
 * `user_contacts` était vide). Chaque ouverture est inscrite au journal (`view_contacts`).
 *
 * À PASSER À `false` AVANT L'OUVERTURE AU PUBLIC : le serveur refuse alors la route et la fiche
 * n'affiche plus que les deux compteurs. Règle de fond du propriétaire : le contenu d'un carnet
 * n'est jamais montré à l'administration en production.
 */
export const ADMIN_CAN_VIEW_CONTACTS_TEST = true;
