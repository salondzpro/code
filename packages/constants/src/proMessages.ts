/**
 * MESSAGES PRÉDÉFINIS AUX PROFESSIONNELS (5 déc. 2026, demande du propriétaire). Depuis la fiche d'un
 * salon dans l'administration : un message choisi ici part par E-MAIL et/ou par NOTIFICATION sur le
 * téléphone du pro (application Salon DZ Pro). Une seule source pour l'écran (aperçu) et le serveur.
 *
 * Variables remplacées à l'envoi : `{prenom}` (prénom du pro, sinon rien), `{salon}` (nom du salon).
 * Ton : vouvoiement, sobre, sans emoji ; une action concrète et un lien vers le bon écran.
 */
export interface ProMessage {
  id: string;
  /** Nom court dans la liste de l'administration. */
  label: string;
  /** Notification : titre (65 car. au plus) et texte (court). */
  pushTitle: string;
  pushBody: string;
  /** E-mail : objet, paragraphes, liste d'étapes facultative, bouton. */
  subject: string;
  paragraphs: string[];
  steps?: { title: string; text: string }[];
  cta: string;
  /** Écran de l'application pro ouvert par la notification et le bouton de l'e-mail. */
  path: string;
}

export const PRO_MESSAGES: readonly ProMessage[] = [
  {
    id: 'completer',
    label: 'Compléter son salon',
    pushTitle: 'Complétez {salon}',
    pushBody: 'Prestations, présentation et photos : quelques minutes pour que les clientes réservent.',
    subject: '{salon} : quelques minutes pour compléter votre salon',
    paragraphs: [
      'Merci d’avoir inscrit {salon} sur Salon DZ. Votre salon est en ligne : les clientes de votre quartier peuvent déjà le trouver.',
      'Pour qu’elles réservent en toute confiance, il reste trois choses à compléter :',
    ],
    steps: [
      { title: 'Vos prestations', text: 'Ajoutez celles que vous proposez, avec leur prix et leur durée.' },
      { title: 'Une courte présentation', text: 'Deux ou trois phrases sur votre salon et votre savoir-faire.' },
      { title: 'Des photos de vos réalisations', text: 'Ce sont elles qui donnent envie de réserver.' },
    ],
    cta: 'Compléter mon salon',
    path: '/pro/catalogue',
  },
  {
    id: 'prestations',
    label: 'Ajouter ses prestations',
    pushTitle: 'Ajoutez vos prestations',
    pushBody: 'Vos clientes réservent ce qu’elles voient : ajoutez vos prestations avec leur prix et leur durée.',
    subject: '{salon} : ajoutez vos prestations',
    paragraphs: [
      'Vos clientes ne peuvent réserver que les prestations affichées sur votre page.',
      'Ajoutez celles que vous proposez, avec leur prix et leur durée : c’est ce qui leur permet de choisir et de réserver en quelques secondes.',
    ],
    cta: 'Ajouter mes prestations',
    path: '/pro/catalogue',
  },
  {
    id: 'photos',
    label: 'Ajouter des photos',
    pushTitle: 'Montrez votre travail',
    pushBody: 'Ajoutez quelques photos de vos réalisations : elles donnent envie de réserver.',
    subject: '{salon} : montrez votre travail en photos',
    paragraphs: [
      'Une page avec des photos de vos réalisations inspire confiance et donne envie de réserver.',
      'Ajoutez-en quelques-unes depuis Ma page : vos plus belles coiffures, vos ongles, votre salon.',
    ],
    cta: 'Ajouter des photos',
    path: '/pro/ma-page',
  },
  {
    id: 'lien',
    label: 'Partager son lien',
    pushTitle: 'Partagez votre lien de réservation',
    pushBody: 'Mettez-le dans votre bio Instagram, TikTok et votre statut WhatsApp : vos clientes réservent seules.',
    subject: '{salon} : votre lien de réservation est prêt',
    paragraphs: [
      'Votre lien de réservation est prêt. Placé dans votre bio Instagram, TikTok ou votre statut WhatsApp, il permet à vos clientes de réserver seules, à toute heure, sans vous appeler.',
      'Vous le trouverez dans Ma page, prêt à copier, avec votre code QR.',
    ],
    cta: 'Voir mon lien',
    path: '/pro/ma-page',
  },
  {
    id: 'demandes',
    label: 'Demandes en attente',
    pushTitle: 'Des clientes attendent votre réponse',
    pushBody: 'Vous avez des demandes de rendez-vous en attente : acceptez-les en un geste.',
    subject: '{salon} : des clientes attendent votre réponse',
    paragraphs: [
      'Des clientes ont demandé un rendez-vous et attendent votre réponse.',
      'Une demande acceptée rapidement, c’est une cliente qui ne va pas réserver ailleurs.',
    ],
    cta: 'Voir les demandes',
    path: '/pro/reservations',
  },
  {
    id: 'bienvenue',
    label: 'Bienvenue',
    pushTitle: 'Bienvenue sur Salon DZ Pro',
    pushBody: 'Nous sommes là pour vous aider à remplir votre agenda. Une question ? Répondez à notre e-mail.',
    subject: 'Bienvenue sur Salon DZ, {salon}',
    paragraphs: [
      'Bienvenue sur Salon DZ. Votre agenda, vos réservations en ligne et vos clientes sont désormais au même endroit.',
      'Nous sommes là pour vous aider à bien démarrer : si vous avez la moindre question, répondez simplement à cet e-mail.',
    ],
    cta: 'Ouvrir mon espace',
    path: '/pro',
  },
] as const;

/** Remplace `{prenom}` et `{salon}` ; sans prénom, la formule reste correcte. */
export function fillProMessage(s: string, v: { prenom?: string | null; salon: string }): string {
  return s.replace(/\{prenom\}/g, v.prenom?.trim() || '').replace(/\{salon\}/g, v.salon).replace(/\s+([,.:;!?])/g, '$1').trim();
}
