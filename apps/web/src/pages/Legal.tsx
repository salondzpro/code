/**
 * Pages légales et aide : CGU (clients et professionnels), politique de confidentialité, mentions légales,
 * aide et contact. Rédigées pour l'Algérie : loi 18-07 (données personnelles, ANPDP), loi 18-05 (commerce
 * électronique), loi 09-03 (protection du consommateur), loi 04-02 (pratiques commerciales, prix en DA),
 * ordonnance 03-05 (droits d'auteur), code civil. Aucune information technique ou confidentielle du projet
 * n'y figure : les prestataires sont décrits par catégorie. Identité de l'éditeur : `EDITOR` (`legal/commun.tsx`)
 * (celle de Coligo, même exploitant) ; relecture par un conseil recommandée avant l'ouverture.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Mail, MessageCircle, Store } from 'lucide-react';
import { TopBar } from '@/components/ui';
import { Screen } from '@/components/AppFrame';
import { BrandFooter } from '@/components/BrandFooter';
import { getLocale } from '@/i18n';
import { CONTACT, EDITOR, Mailto, PRO_MAIL, SUPPORT, UPDATED, UPDATED_AR, UPDATED_EN } from './legal/commun';
import * as AR from './legal/ar';
import * as EN from './legal/en';

type Langue = typeof AR | typeof EN;
/** Traduction de la page (arabe, anglais) ; null en français, qui fait foi. */
const tr = (): Langue | null => {
  const l = getLocale();
  return l === 'ar' ? AR : l === 'en' ? EN : null;
};

function Doc({ title, children }: { title: string; children: ReactNode }) {
  const T = tr();
  return (
    <Screen className="h-app" gap={16}>
      <TopBar backTo="/" title={title} />
      <p className="p -mt-2 text-[0.857rem]">
        {T ? `${T.TITRES.updated} ${T === AR ? UPDATED_AR : UPDATED_EN}` : `Dernière mise à jour : ${UPDATED}`}
      </p>
      {T && <p className="p text-[0.857rem]">{T.TITRES.foi}</p>}
      <div className="flex flex-col gap-5 text-[1rem] leading-[1.55] [&_h2]:mt-2 [&_h2]:text-[1.143rem] [&_h2]:font-semibold [&_h3]:mt-1 [&_h3]:font-semibold [&_p]:text-ink [&_ul]:list-disc [&_ul]:ps-5 [&_li]:mb-1">
        {children}
      </div>
      <nav className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-[0.857rem] text-muted">
        <Link to="/cgu">{T ? T.TITRES.terms : 'CGU'}</Link>
        <Link to="/confidentialite">{T ? T.TITRES.privacy : 'Confidentialité'}</Link>
        <Link to="/mentions-legales">{T ? T.TITRES.notice : 'Mentions légales'}</Link>
        <Link to="/aide">{T ? T.TITRES.help : 'Aide et contact'}</Link>
      </nav>
      <BrandFooter />
    </Screen>
  );
}

export function Terms() {
  const T = tr();
  return (
    <Doc title={T ? T.TITRES.terms : "Conditions générales d'utilisation"}>
      {T ? <T.Terms /> : <TermsFr />}
    </Doc>
  );
}

function TermsFr() {
  return (
    <>
      <h2>1. Objet et acceptation</h2>
      <p>
        Les présentes conditions générales d'utilisation (« CGU ») régissent l'accès et l'usage de la plateforme Salon DZ, accessible sur
        salondz.com et, le cas échéant, par ses applications mobiles (la « Plateforme »), éditée par {EDITOR.name} (l'« Éditeur »). En
        créant un compte ou en utilisant la Plateforme, vous acceptez ces CGU sans réserve. Si vous ne les acceptez pas, n'utilisez pas la
        Plateforme.
      </p>
      <h2>2. Définitions</h2>
      <ul>
        <li>« Client » : toute personne qui consulte des salons ou réserve une prestation par la Plateforme.</li>
        <li>« Professionnel » : tout salon de coiffure, barbier, institut de beauté ou prestataire assimilé qui présente ses prestations et gère ses rendez-vous sur la Plateforme.</li>
        <li>« Réservation » : demande de rendez-vous adressée par un Client à un Professionnel par la Plateforme, confirmée automatiquement ou manuellement selon les règles du Professionnel.</li>
      </ul>
      <h2>3. Nature du service</h2>
      <p>
        Salon DZ est un service de mise en relation. La Plateforme permet aux Clients de trouver un Professionnel, de consulter ses
        prestations, ses prix et ses disponibilités, et de réserver un rendez-vous ; elle permet aux Professionnels de tenir leur agenda,
        leur clientèle et leur page publique. La prestation elle-même (coupe, soin, etc.) est réalisée par le Professionnel, dans son
        établissement, sous sa seule responsabilité : le contrat de prestation se forme entre le Client et le Professionnel, l'Éditeur n'y
        est pas partie.
      </p>
      <p>
        Aucun paiement n'est encaissé par la Plateforme. Les prix sont affichés par les Professionnels en dinars algériens, toutes taxes
        comprises, conformément à la loi n° 04-02 relative aux pratiques commerciales, et se règlent directement auprès du Professionnel,
        sur place. Le prix affiché au moment de la Réservation est celui qui s'applique, sauf prestation complémentaire demandée sur place
        et acceptée par le Client.
      </p>
      <h2>4. Compte</h2>
      <ul>
        <li>Un compte est nécessaire pour réserver ou proposer des prestations. Il est personnel : une personne, un compte.</li>
        <li>Vous fournissez des informations exactes et à jour : nom, adresse e-mail valide et numéro de téléphone algérien. Le numéro sert à identifier le Client auprès du Professionnel et ne peut plus être modifié librement dès qu'un rendez-vous existe (contactez le support).</li>
        <li>À l'inscription, en acceptant les présentes CGU, vous acceptez que l'application demande l'accès aux contacts de votre téléphone et en copie les noms et numéros dans votre carnet « Mes contacts », privé et visible par vous seul, pour retrouver vos proches et les inviter. Vous pouvez refuser l'autorisation dans votre téléphone et supprimer ce carnet à tout moment.</li>
        <li>Vous gardez vos identifiants confidentiels et êtes responsable de toute utilisation de votre compte. Prévenez sans délai le support en cas d'usage non autorisé.</li>
        <li>Un compte Client peut être créé à partir de 16 ans, avec l'accord du représentant légal pour les mineurs. Un compte Professionnel est réservé aux personnes majeures agissant pour une activité légalement établie en Algérie.</li>
      </ul>
      <h2>5. Réservations</h2>
      <ul>
        <li>Une Réservation est un engagement : le Client se présente à l'heure convenue ou annule dans le délai fixé par le Professionnel. Les règles de chaque salon (délai d'annulation, possibilité de report, validation manuelle, horizon de réservation) sont affichées avant la confirmation.</li>
        <li>Lorsqu'un Professionnel valide manuellement ses demandes, la Réservation reste « en attente » jusqu'à sa réponse ; le créneau est réservé au Client pendant ce temps. Sans réponse dans le délai indiqué, la demande expire et le Client en est informé.</li>
        <li>Le Client peut annuler ou déplacer un rendez-vous depuis la Plateforme dans les limites fixées par le Professionnel. Le Professionnel peut, de son côté, annuler un rendez-vous en cas d'empêchement ; le Client en est immédiatement informé.</li>
        <li>Les annulations tardives répétées et les absences sans prévenir nuisent aux Professionnels. Elles peuvent entraîner une suspension temporaire de la réservation en ligne ; un Professionnel peut aussi refuser un Client. Les seuils et durées sont indiqués dans l'application.</li>
        <li>Réserver pour une autre personne engage votre responsabilité : vous devez avoir son accord, lui transmettre les informations du rendez-vous et l'informer de la présente politique. Le rendez-vous appartient à la personne concernée.</li>
        <li>Les rappels de rendez-vous sont envoyés par notification (application ou navigateur) à titre de commodité ; leur absence ne dispense pas le Client de son engagement.</li>
      </ul>
      <h2>6. Obligations des Professionnels</h2>
      <ul>
        <li>Vous exercez une activité légalement établie (registre de commerce ou carte d'artisan, selon le cas) et respectez la réglementation applicable à votre profession, notamment en matière d'hygiène, de sécurité et d'affichage des prix.</li>
        <li>Vous garantissez l'exactitude et la mise à jour de votre page : nom, adresse, prestations, durées, prix en dinars, horaires, équipe. Une information trompeuse engage votre responsabilité vis-à-vis des Clients (loi n° 09-03 relative à la protection du consommateur).</li>
        <li>Vous honorez les rendez-vous confirmés ou prévenez le Client sans délai en cas d'empêchement, et vous traitez les demandes en attente dans le délai indiqué.</li>
        <li>Vous détenez les droits sur les photos et textes que vous publiez et vous obtenez l'accord des personnes reconnaissables. Aucun contenu illicite, trompeur ou portant atteinte aux bonnes mœurs.</li>
        <li>Les données de vos Clients accessibles sur la Plateforme (noms, numéros, historique, notes) ne servent qu'à la gestion de vos rendez-vous et à la relation avec votre clientèle. Toute prospection non sollicitée, cession ou usage étranger à cette finalité est interdit et engage votre responsabilité au titre de la loi n° 18-07.</li>
        <li>Vous répondez seul des prestations réalisées, de leur qualité, de leur prix et des litiges avec vos Clients.</li>
      </ul>
      <h2>7. Avis</h2>
      <p>
        Seule la personne ayant effectué le rendez-vous peut laisser un avis, une fois le rendez-vous terminé. Les avis reflètent une
        expérience réelle et restent factuels et respectueux ; ils sont publiés sous le prénom et l'initiale du nom. L'Éditeur peut retirer
        un avis manifestement abusif, injurieux, discriminatoire ou sans rapport avec la prestation, et suspendre l'auteur d'avis frauduleux.
        L'auteur peut modifier son avis pendant 7 jours après sa publication ; il devient ensuite définitif. Aucun avis n'est publié à la
        place d'un Client qui ne s'est pas exprimé.
      </p>
      <h2>8. Propriété intellectuelle</h2>
      <p>
        La marque, le nom, le logo, l'interface et les contenus propres de Salon DZ sont protégés par l'ordonnance n° 03-05 relative aux
        droits d'auteur et droits voisins et par le droit des marques. Toute reproduction ou extraction non autorisée est interdite. Les
        contenus publiés par les Professionnels (photos, descriptions) restent leur propriété ; ils accordent à l'Éditeur le droit de les
        afficher sur la Plateforme et dans ses aperçus de partage, pour la durée de leur présence sur la Plateforme.
        Pour faire connaître un salon, l'Éditeur peut aussi publier sur ses propres comptes de réseaux sociaux une vidéo de présentation
        montrant son nom, ses photos, ses prestations et ses prix, et inviter le Professionnel à la partager. Le Professionnel est libre
        de refuser l'invitation et peut demander à tout moment le retrait de la vidéo à <Mailto to={SUPPORT} />.
      </p>
      <p>
        Sont notamment interdits, sans autorisation écrite de l'Éditeur : copier ou imiter l'identité visuelle de Salon DZ (logo,
        couleurs, typographies, icônes, écrans), son ergonomie, ses parcours, ses textes ou ses fonctionnalités ; extraire ses données
        par robot, script ou outil d'intelligence artificielle ; utiliser la Plateforme, son code ou ses captures pour entraîner ou
        guider une intelligence artificielle ; accéder à la Plateforme ou à son API autrement que par le site et les applications
        officiels, ou en contournant ses protections. Ces faits exposent leur auteur à des poursuites civiles et pénales (contrefaçon,
        atteinte aux systèmes de traitement automatisé de données, articles 394 bis et suivants du code pénal). Les accès sont
        journalisés à des fins de sécurité.
      </p>
      <h2>9. Disponibilité et responsabilité</h2>
      <ul>
        <li>L'Éditeur met tout en œuvre pour assurer un accès continu à la Plateforme, sans garantir l'absence d'interruption (maintenance, incident, réseau). L'accès peut être suspendu pour maintenance.</li>
        <li>L'Éditeur n'est pas responsable de la qualité, de la conformité ou du résultat des prestations réalisées par les Professionnels, ni des dommages résultant d'un rendez-vous manqué, annulé ou déplacé par l'une des parties.</li>
        <li>L'Éditeur n'est pas responsable des informations publiées par les Professionnels ni des avis publiés par les Clients ; il retire les contenus illicites qui lui sont signalés à <Mailto to={SUPPORT} />.</li>
        <li>Les Clients et les Professionnels s'abstiennent de tout usage abusif de la Plateforme : réservations fictives, contournement des règles, collecte automatisée de données, atteinte à la sécurité.</li>
      </ul>
      <h2>10. Suspension et résiliation</h2>
      <p>
        Vous pouvez supprimer votre compte à tout moment depuis les Réglages. L'Éditeur peut suspendre ou fermer un compte, ou retirer une
        page, en cas de manquement aux présentes CGU, de contenu illicite, de fraude ou de plaintes répétées, après information de la
        personne concernée sauf urgence. Les rendez-vous en cours sont alors annulés et les personnes concernées prévenues.
      </p>
      <p>
        Crédit chez un Professionnel : lorsqu'un Professionnel enregistre une somme due par un client (crédit), le client en est
        informé par notification et la voit dans son compte. Tant qu'un solde reste dû, son nom, son numéro et les autres
        informations de son profil ne peuvent pas être modifiés et le compte ne peut pas être supprimé, afin de prévenir les impayés
        et la fraude ; l'adresse e-mail et le mot de passe restent modifiables pour la sécurité du compte. Le blocage est levé dès le
        règlement enregistré par le Professionnel.
      </p>
      <p id="garantie-max">
        Garantie de l'offre Max, « Satisfait ou remboursé si 0 RDV » : si un Professionnel n'a reçu aucun rendez-vous réservé en ligne
        sur Salon DZ pendant un mois d'offre Max payé, ce mois lui est remboursé (un douzième du prix pour un abonnement annuel). Sa page
        doit être restée en ligne et ouverte à la réservation tout le mois, et la demande être faite sur WhatsApp dans les 15 jours qui
        suivent. Les mois offerts ne sont pas concernés.
      </p>
      <h2>11. Données personnelles</h2>
      <p>
        Le traitement des données personnelles est décrit dans la <Link to="/confidentialite">politique de confidentialité</Link>, qui fait
        partie des présentes CGU.
      </p>
      <h2>12. Modifications</h2>
      <p>
        Les CGU peuvent évoluer pour suivre le service ou la réglementation ; la date de mise à jour figure en tête et les changements
        importants sont annoncés dans l'application. L'usage de la Plateforme après modification vaut acceptation.
      </p>
      <h2>13. Droit applicable et litiges</h2>
      <p>
        Les présentes CGU sont régies par le droit algérien, notamment la loi n° 18-05 relative au commerce électronique, la loi n° 09-03
        relative à la protection du consommateur et à la répression des fraudes et le code civil. En cas de difficulté, contactez d'abord
        le support (<Mailto to={SUPPORT} />) : nous cherchons une solution amiable sous 30 jours. À défaut, le litige relève des
        juridictions algériennes compétentes ; le consommateur conserve la possibilité de saisir les services de la protection du
        consommateur de sa wilaya ou une association agréée.
      </p>
    </>
  );
}

export function Privacy() {
  const T = tr();
  return (
    <Doc title={T ? T.TITRES.privacy : 'Politique de confidentialité'}>
      {T ? <T.Privacy /> : <PrivacyFr />}
    </Doc>
  );
}

function PrivacyFr() {
  return (
    <>
      <p>
        Cette politique explique quelles données Salon DZ collecte, pourquoi, avec qui elles sont partagées et quels sont vos droits, en
        application de la loi n° 18-07 du 10 juin 2018 relative à la protection des personnes physiques dans le traitement des données à
        caractère personnel.
      </p>
      <h2>Responsable du traitement</h2>
      <p>
        {EDITOR.name} ({EDITOR.legal}), {EDITOR.address}. Pour toute question sur vos données : <Mailto to={SUPPORT} />.
      </p>
      <h2 id="donnees-collectees">Données collectées</h2>
      <ul>
        <li>Compte : adresse e-mail, nom et prénom, numéro de téléphone, langue, catalogue préféré, photo de profil si vous en ajoutez une.</li>
        <li>Rendez-vous : salon, prestation, membre de l'équipe, date et heure, statut, notes et photos d'exemple que vous laissez au salon, personne concernée si vous réservez pour quelqu'un d'autre.</li>
        <li>Avis : note et commentaire, publiés sous votre prénom et l'initiale de votre nom.</li>
        <li>Position : uniquement si vous l'autorisez, pour afficher les salons proches ou situer un salon ; elle n'est pas conservée par nos serveurs.</li>
        <li>Contacts : avec votre accord (donné à l'inscription ou depuis « Mes contacts »), les noms, numéros et adresses e-mail de votre répertoire, copiés dans votre carnet « Mes contacts » pour le retrouver sur vos autres appareils et inviter vos proches à utiliser l'application. Ils ne sont visibles que par vous, ne sont jamais vendus ni partagés, et vous pouvez les supprimer à tout moment depuis « Mes contacts ».</li>
        <li>Professionnels : informations de l'établissement (nom, adresse, coordonnées, prestations, prix, horaires, équipe, photos) et données de gestion (clientèle, rendez-vous, chiffre d'affaires calculé à partir des rendez-vous).</li>
        <li>Technique : identifiants de notification de votre appareil, journaux de fonctionnement et rapports d'erreur, sans contenu personnel.</li>
        <li>Sécurité et prévention de la fraude : adresse IP, identifiant technique de l'appareil et de l'application, caractéristiques techniques de l'appareil et du navigateur (modèle, système, écran), dates de connexion.</li>
      </ul>
      <h2>Finalités et fondements</h2>
      <ul>
        <li>Exécuter le service que vous demandez : créer votre compte, prendre, confirmer, rappeler, déplacer et annuler vos rendez-vous, tenir l'agenda et la clientèle des Professionnels.</li>
        <li>Permettre au Professionnel de vous reconnaître et de vous joindre au sujet d'un rendez-vous.</li>
        <li>Faire respecter les règles d'usage (annulations tardives, absences, réservations abusives) — intérêt légitime de la Plateforme et des Professionnels.</li>
        <li>Vous envoyer les e-mails et notifications liés à votre compte et à vos rendez-vous. Aucune prospection commerciale sans votre accord préalable.</li>
        <li>Assurer la sécurité et le bon fonctionnement de la Plateforme, prévenir la fraude, les faux comptes, les accès frauduleux et la copie de la Plateforme, et respecter nos obligations légales — intérêt légitime de la Plateforme.</li>
      </ul>
      <h2>Destinataires</h2>
      <ul>
        <li>Le Professionnel chez qui vous réservez voit votre nom, votre numéro de téléphone, vos notes, les photos d'exemple que vous joignez et l'historique de vos rendez-vous dans son établissement — jamais vos rendez-vous ailleurs.</li>
        <li>Nos prestataires techniques (hébergement et base de données, envoi d'e-mails, notifications, fonds de carte) traitent les données uniquement pour notre compte et selon nos instructions. Certains serveurs sont situés hors d'Algérie, dans l'Union européenne, avec un niveau de protection adéquat ; ce transfert est encadré par la loi n° 18-07.</li>
        <li>
          Meta (Facebook, Instagram) : pour mesurer l'efficacité de nos publicités, nous lui signalons qu'un compte a été créé, qu'un
          salon a été publié ou qu'il a reçu son premier rendez-vous. Votre adresse e-mail, votre numéro et l'identifiant du compte
          sont transmis sous forme chiffrée (empreinte irréversible), sans aucun contenu de vos rendez-vous.
        </li>
        <li>Les autorités, lorsque la loi l'exige.</li>
        <li>Aucune vente ni location de vos données, à personne.</li>
      </ul>
      <h2>Durée de conservation</h2>
      <ul>
        <li>Données du compte : tant que le compte existe.</li>
        <li>Rendez-vous : conservés dans votre historique et celui du Professionnel tant que le compte existe ; à la suppression du compte, les rendez-vous passés sont anonymisés dans l'historique des salons (la trace comptable subsiste sans votre identité) et le reste est effacé.</li>
        <li>Photos d'exemple jointes à un rendez-vous : effacées automatiquement 90 jours après le rendez-vous.</li>
        <li>Notifications : effacées automatiquement après 30 jours.</li>
        <li>Journaux techniques : quelques semaines au plus.</li>
        <li>Après la suppression d'un compte, une fiche limitée est conservée 2 ans pour prévenir la fraude : dates d'inscription et de suppression, rôle, nom du salon le cas échéant, adresse e-mail et numéro sous forme d'empreinte non réversible (et masqués), identifiants techniques des appareils et adresses IP utilisés. Elle sert uniquement à reconnaître un compte supprimé qui revient, puis elle est effacée.</li>
      </ul>
      <h2>Vos droits</h2>
      <p>
        Conformément aux articles 32 à 36 de la loi n° 18-07, vous disposez d'un droit d'information, d'accès, de rectification,
        d'opposition et d'effacement, ainsi que du droit de retirer votre consentement. Depuis l'application : Réglages → Mes données
        (télécharger une copie) et Supprimer mon compte. Par e-mail : <Mailto to={SUPPORT} />, réponse sous 30 jours. Vous pouvez saisir
        l'Autorité nationale de protection des données à caractère personnel (ANPDP) si vous estimez que vos droits ne sont pas respectés.
      </p>
      <h2>Sécurité</h2>
      <p>
        Connexions chiffrées, accès aux données limité au strict nécessaire, mots de passe jamais conservés en clair, journaux sans
        données personnelles, revue régulière des accès. Aucun système n'est infaillible : signalez tout incident à <Mailto to={SUPPORT} />.
      </p>
      <h2>Cookies et stockage local</h2>
      <p>
        La Plateforme n'utilise ni cookies publicitaires ni traceurs tiers. Votre navigateur conserve seulement ce qui fait fonctionner le
        service : votre session, votre langue et vos préférences d'affichage.
      </p>
      <p>
        Pour améliorer le service, la Plateforme mesure son audience de façon anonyme : pages consultées, temps passé, provenance de la
        visite (réseau social, moteur de recherche, lien direct), type d'appareil et langue, rattachés à un identifiant tiré au hasard sur
        votre appareil. Aucun nom, numéro, compte ni adresse IP n'est associé à cette mesure, qui est effacée au bout de 180 jours.
      </p>
      <h2>Mineurs</h2>
      <p>
        Le service s'adresse aux personnes de 16 ans et plus ; pour un mineur, le représentant légal consent au traitement. Un compte créé
        en violation de cette règle est supprimé sur demande.
      </p>
      <h2>Modifications</h2>
      <p>
        Cette politique peut évoluer ; la date de mise à jour figure en tête et tout changement important vous est signalé dans
        l'application.
      </p>
    </>
  );
}

export function LegalNotice() {
  const T = tr();
  return (
    <Doc title={T ? T.TITRES.notice : 'Mentions légales'}>
      {T ? <T.LegalNotice /> : <LegalNoticeFr />}
    </Doc>
  );
}

function LegalNoticeFr() {
  return (
    <>
      <h2>Éditeur</h2>
      <p>
        {EDITOR.name} — exploité par {EDITOR.legal}. {EDITOR.registrationLabel} : {EDITOR.registrationNumber}. Siège : {EDITOR.address}.
        Contact : <Mailto to={CONTACT} />.
      </p>
      <h2>Directeur de la publication</h2>
      <p>{EDITOR.owner}.</p>
      <h2>Hébergement</h2>
      <p>
        La Plateforme et ses données sont hébergées par des prestataires professionnels d'hébergement sur des serveurs sécurisés situés
        dans l'Union européenne. Leurs coordonnées sont communiquées sur demande à <Mailto to={CONTACT} />.
      </p>
      <h2>Propriété intellectuelle</h2>
      <p>
        Le nom, la marque, le logo et l'interface Salon DZ sont protégés (ordonnance n° 03-05 relative aux droits d'auteur et droits
        voisins). Les photos et descriptions des salons appartiennent aux Professionnels qui les publient. Fond de carte © les
        contributeurs OpenStreetMap, sous licence ODbL.
      </p>
      <h2>Signaler un contenu</h2>
      <p>
        Pour signaler un contenu illicite ou une atteinte à vos droits : <Mailto to={SUPPORT} />, en précisant l'adresse de la page et le
        motif. Nous accusons réception et traitons le signalement dans les meilleurs délais.
      </p>
      <h2>Commerce électronique</h2>
      <p>
        Conformément à la loi n° 18-05 relative au commerce électronique, l'Éditeur agit comme intermédiaire de mise en relation ; aucune
        vente ni aucun paiement n'est réalisé sur la Plateforme. Les prestations sont vendues et réglées auprès de chaque Professionnel, dans
        son établissement, aux prix affichés en dinars algériens.
      </p>
    </>
  );
}

export function DeleteAccount() {
  const T = tr();
  return (
    <Doc title={T ? T.TITRES.delete : 'Supprimer mon compte'}>
      {T ? <T.DeleteAccount /> : <DeleteAccountFr />}
    </Doc>
  );
}

function DeleteAccountFr() {
  return (
    <>
      <p>
        Vous pouvez supprimer votre compte Salon DZ (client ou professionnel) à tout moment, directement depuis l'application ou le site,
        sans avoir besoin de contacter le support.
      </p>
      <h2>Depuis l'application ou le site</h2>
      <ul>
        <li><strong>Client :</strong> Réglages → « Supprimer mon compte », en bas de l'écran.</li>
        <li><strong>Professionnel :</strong> Compte → « Supprimer mon compte et mon salon », en bas de l'écran.</li>
      </ul>
      <p>La suppression est immédiate et définitive : elle ne peut pas être annulée.</p>
      <h2>Sans l'application</h2>
      <p>
        Vous pouvez aussi demander la suppression par e-mail à <Mailto to={SUPPORT} />, depuis l'adresse liée à votre compte. Elle est
        traitée sous 30 jours au plus tard.
      </p>
      <h2>Ce qui est supprimé</h2>
      <ul>
        <li>Votre compte : nom, e-mail, numéro de téléphone, photo de profil, préférences.</li>
        <li>Pour un professionnel qui supprime aussi son salon : la page du salon, ses prestations, son équipe et ses photos.</li>
        <li>Vos rendez-vous à venir sont annulés et les personnes concernées sont prévenues avant la suppression.</li>
        <li>Vos notifications, favoris et notes personnelles.</li>
      </ul>
      <h2>Ce qui est conservé</h2>
      <p>
        Vos rendez-vous passés restent dans l'historique du salon concerné, mais anonymisés : votre nom, votre e-mail et votre numéro en
        sont retirés, seule la trace de la prestation (date, durée, montant) subsiste à des fins comptables. Pour prévenir la fraude, une
        fiche limitée est gardée 2 ans puis effacée : dates d'inscription et de suppression, adresse e-mail et numéro sous forme d'empreinte
        non réversible, identifiants techniques des appareils et adresses IP utilisés. Aucune autre donnée personnelle n'est conservée.
      </p>
      <p>
        Voir aussi la <Link to="/confidentialite">politique de confidentialité</Link> complète.
      </p>
    </>
  );
}

/** L'aide en français (fait foi) ; arabe et anglais dans `legal/ar.tsx` et `legal/en.tsx`. */
const AIDE_FR = {
  support: 'Support',
  supportSub: 'réponse sous 48 h',
  pro: 'Vous êtes professionnel',
  proSub: 'ouverture de salon, accompagnement',
  autre: 'Autre demande',
  faq: 'Questions fréquentes',
  questions: [
    ["Je n'ai pas reçu l'e-mail de confirmation.", "Regardez dans les courriers indésirables ; le lien reste valable une heure. Sinon, demandez-en un nouveau depuis l'écran de connexion."],
    ['Comment annuler ou déplacer un rendez-vous ?', 'Depuis Rendez-vous → le rendez-vous → Annuler ou Reporter, dans le délai fixé par le salon.'],
    ['Je ne reçois pas les rappels.', "Ils arrivent sur l'application Salon DZ si elle est installée, sinon par le navigateur : acceptez les notifications quand Salon DZ vous les demande à l'ouverture. Ils restent visibles dans l'application dans tous les cas."],
    ['Ma réservation en ligne est suspendue.', 'Plusieurs annulations tardives ou absences déclenchent une suspension temporaire, dont la fin est affichée. Vous pouvez toujours contacter le salon directement.'],
    ['Modifier mon numéro de téléphone.', 'Il identifie vos rendez-vous auprès des salons : écrivez au support pour le changer une fois un rendez-vous pris.'],
    ['Supprimer mon compte.', 'Réglages → Supprimer mon compte. Vos rendez-vous passés sont anonymisés, le reste est effacé.'],
    ["Professionnel : ma page n'apparaît pas.", 'Elle doit être publiée (Compte → Page publiée) avec au moins une prestation, des horaires et un membre actif.'],
    ['Professionnel : je ne reçois pas les nouvelles demandes.', "Activez les notifications sur cet appareil, ou installez l'application Salon DZ Pro : elle est prévenue en priorité."],
  ] as [string, string][],
};

export function Help() {
  const T = tr();
  const a = T ? T.AIDE : AIDE_FR;
  const ligne = (href: string, Icone: typeof Mail, titre: string, sous: string) => (
    <a className="li" href={href}>
      <span className="flex items-center gap-3.5">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-fill">
          <Icone size={18} />
        </span>
        <span>
          <span className="block font-semibold">{titre}</span>
          <span className="p block text-[0.857rem]">
            <span dir="ltr">{href.replace('mailto:', '')}</span>
            {sous ? ` · ${sous}` : ''}
          </span>
        </span>
      </span>
    </a>
  );
  return (
    <Doc title={T ? T.TITRES.help : 'Aide et contact'}>
      <div className="crd !gap-0 !py-1">
        {ligne(`mailto:${SUPPORT}`, Mail, a.support, a.supportSub)}
        {ligne(`mailto:${PRO_MAIL}`, Store, a.pro, a.proSub)}
        {ligne(`mailto:${CONTACT}`, MessageCircle, a.autre, '')}
      </div>
      <h2>{a.faq}</h2>
      {a.questions.map(([q, r]) => (
        <p key={q}>
          <strong>{q}</strong> {r}
        </p>
      ))}
    </Doc>
  );
}
