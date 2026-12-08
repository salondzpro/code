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
  // ---- Ajoutés le 8 déc. 2026 (demande du propriétaire : plus de messages prédéfinis).
  {
    id: 'horaires',
    label: 'Vérifier ses horaires',
    pushTitle: 'Vos horaires sont-ils à jour ?',
    pushBody: 'Vos clientes réservent sur vos horaires : vérifiez vos jours et heures d’ouverture.',
    subject: '{salon} : vos horaires sont-ils à jour ?',
    paragraphs: [
      'Vos clientes ne peuvent réserver que sur les créneaux de vos horaires d’ouverture.',
      'Prenez une minute pour vérifier vos jours et vos heures : un horaire juste, ce sont des rendez-vous qui tombent au bon moment.',
    ],
    cta: 'Vérifier mes horaires',
    path: '/pro/profil/horaires',
  },
  {
    id: 'avis',
    label: 'Répondre aux avis',
    pushTitle: 'Des clientes ont laissé un avis',
    pushBody: 'Une réponse courte et polie montre que vous êtes à l’écoute : répondez à vos avis.',
    subject: '{salon} : répondez à vos avis',
    paragraphs: [
      'Des clientes ont laissé un avis sur votre salon.',
      'Une réponse courte et polie, même à un avis positif, montre aux futures clientes que vous êtes à l’écoute.',
    ],
    cta: 'Voir mes avis',
    path: '/pro/avis',
  },
  {
    id: 'affiche',
    label: 'Imprimer son affiche QR',
    pushTitle: 'Votre affiche QR est prête',
    pushBody: 'Posez-la à l’accueil ou sur le miroir : vos clientes réservent leur prochain rendez-vous en la scannant.',
    subject: '{salon} : votre affiche QR est prête à imprimer',
    paragraphs: [
      'Votre affiche avec code QR est prête. Posée à l’accueil ou sur le miroir, elle permet à vos clientes de réserver leur prochain rendez-vous avant même de partir.',
      'Choisissez votre modèle et téléchargez-la en haute qualité depuis Étiquettes.',
    ],
    cta: 'Voir mon affiche',
    path: '/pro/qr',
  },
  {
    id: 'notifications',
    label: 'Activer les notifications',
    pushTitle: 'Ne manquez aucune réservation',
    pushBody: 'Gardez les notifications de Salon DZ Pro activées : chaque demande arrive aussitôt sur votre téléphone.',
    subject: '{salon} : ne manquez aucune réservation',
    paragraphs: [
      'Chaque nouvelle demande de rendez-vous vous est envoyée par notification sur votre téléphone.',
      'Vérifiez que les notifications de l’application Salon DZ Pro sont bien activées : une demande vue tout de suite, c’est une cliente qui ne réserve pas ailleurs.',
    ],
    cta: 'Ouvrir mon compte',
    path: '/pro/compte',
  },
  {
    id: 'fidelite',
    label: 'Lancer la fidélité',
    pushTitle: 'Faites revenir vos clientes',
    pushBody: 'Un cadeau après quelques visites : lancez votre programme fidélité en deux gestes.',
    subject: '{salon} : faites revenir vos clientes',
    paragraphs: [
      'Une cliente qui revient vaut plus qu’une nouvelle cliente.',
      'Avec le programme fidélité, offrez un cadeau après quelques visites : il se règle en deux gestes et vos clientes le voient sur votre page.',
    ],
    cta: 'Lancer ma fidélité',
    path: '/pro/profil/fidelite',
  },
  {
    id: 'promotion',
    label: 'Créer une promotion',
    pushTitle: 'Remplissez vos jours calmes',
    pushBody: 'Une promotion sur une prestation, pour une semaine : le moyen le plus simple d’attirer de nouvelles clientes.',
    subject: '{salon} : remplissez vos jours calmes',
    paragraphs: [
      'Une promotion sur une prestation, pour une semaine ou un mois, attire de nouvelles clientes et remplit les jours calmes.',
      'Elle s’affiche avec le prix barré sur votre page et dans la place de marché.',
    ],
    cta: 'Créer une promotion',
    path: '/pro/promotions',
  },
  {
    id: 'offre',
    label: 'Découvrir les offres',
    pushTitle: 'Plus de clientes avec l’offre Pro',
    pushBody: 'Versement à la réservation, fidélité, promotions et mise en avant : découvrez ce que l’offre Pro change.',
    subject: '{salon} : ce que l’offre Pro change pour vous',
    paragraphs: [
      'L’offre Pro ajoute ce qui fait revenir les clientes et réduit les rendez-vous manqués : versement à la réservation, programme fidélité, promotions et mise en avant dans votre ville.',
      'Vous pouvez la découvrir et la choisir depuis votre espace.',
    ],
    cta: 'Voir les offres',
    path: '/pro/abonnement',
  },
] as const;

/** Remplace `{prenom}` et `{salon}` ; sans prénom, la formule reste correcte. */
export function fillProMessage(s: string, v: { prenom?: string | null; salon: string }): string {
  return s.replace(/\{prenom\}/g, v.prenom?.trim() || '').replace(/\{salon\}/g, v.salon).replace(/\s+([,.:;!?])/g, '$1').trim();
}
