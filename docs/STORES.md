# Salon DZ — publication sur Google Play et l'App Store

Textes et réponses à copier dans les consoles. Écrit le 21 septembre 2026 ; à tenir à jour avec l'application.

- Identifiant de l'application : **`dz.salondz.app`** (Android `package` et iOS `bundleIdentifier`). Définitif dès le premier envoi.
- Éditeur : le compte développeur du propriétaire. Contact public : `support@salondz.com`. Site : `https://salondz.com`.
- URL de confidentialité : `https://salondz.com/confidentialite` · Aide : `https://salondz.com/aide` · CGU : `https://salondz.com/cgu`.
- Images de marque : `node scripts/play-visuels.mjs --icone` (icône et visuels à partir du logo définitif, `apps/web/src/lib/logo.ts`).

## 1. Fiche (français)

| | Play Store | App Store |
|---|---|---|
| Nom (30 max) | `Salon DZ – coiffeur et barbier` (script `play-fiche.mjs`) | `Salon DZ` (sinon `Salon DZ – Réservation`) |
| Sous-titre (30 max) | — | `Coiffeur, barbier, réservation` (script `asc-fiche.mjs`) |
| Description courte (80 max) | `Réservez coiffeur, barbier, institut ou ongles en Algérie, sans appeler.` | — |
| Texte promotionnel (170 max) | — | `Trouvez un salon près de vous, réservez en quelques secondes et recevez vos rappels par notification. Pour les professionnels : agenda, demandes et rappels en direct.` |
| Mots-clés (100 max) | — | `salon da,salondz,coiffure,esthetique,ongles,cils,institut,rdv,beaute,alger,oran,constantine,algerie` (98 car. ; « salon da » attrape la faute de frappe la plus courante) |

Description longue (Play) : la première phrase devient « Salon DZ, c’est la réservation de salon en ligne en Algérie : coiffeur, barbier, esthétique, ongles, cils et institut à Alger, Oran, Constantine et partout en Algérie. » (écrite par `play-fiche.mjs`, idempotente).

**Apple verrouille le sous-titre et les mots-clés** tant que la version en vente (ou sa révision) est en cours : `asc-fiche.mjs` les signale en 409. Les valeurs ci-dessus sont dans le script ; le relancer quand la fiche est déverrouillée.
| Catégorie | Beauté | Style de vie |
| Langue | Français | Français |

### Description longue (identique sur les deux)

```
Salon DZ, c'est la réservation de salon en Algérie : simple, et sans avoir à appeler.

POUR LES CLIENTS
• Trouvez barbiers, coiffeurs, instituts, ongles, cils et soins près de chez vous, avec les disponibilités en temps réel
• Réservez en quelques secondes, en dinars algériens
• Recevez la confirmation du salon et vos rappels (1 h puis 30 min avant) directement par notification
• Reportez ou annulez en un geste, et retrouvez tous vos rendez-vous au même endroit
• Réservez aussi pour un proche
• Laissez un avis après votre rendez-vous

POUR LES PROFESSIONNELS
• Votre agenda, votre équipe et vos prestations dans votre poche
• Recevez chaque nouvelle demande en direct, confirmez ou refusez d'un geste
• Un rappel une heure avant chaque rendez-vous : plus besoin de vous envoyer un message pour ne pas oublier
• Votre page en ligne, votre lien et votre QR code à partager avec vos clients
• Fiche client, historique et chiffre d'affaires

Les confirmations, les demandes et les rappels passent par les notifications de l'application : fini les messages à recopier.
```

## 1 bis. Salon DZ Pro — seconde fiche Google Play (1er oct. 2026)

L'application professionnelle est une application **à part** sur Play : identifiant **`pro.salondz.app`**, sa propre fiche, ses propres visuels, sa propre file de versions (`version-pro.properties`). Elle ne contient **que** l'espace professionnel — les routes clientes ne sont pas livrées dans le bundle (`VITE_APP_FLAVOR=pro`).

| | Valeur |
|---|---|
| Nom (30 max) | `Salon DZ Pro` |
| Description courte (80 max) | `L’agenda de votre salon : réservations, clientèle et chiffre d’affaires.` |
| Catégorie | Entreprise |
| Public cible | 18 ans et plus |
| Accès à l'application | restreint — compte **professionnel** (`relecteur-pro@salondz.com`, mot de passe dans `secrets/store-review.txt`) |

```
Salon DZ Pro, c'est votre salon dans votre poche. Réservé aux professionnels de la beauté en Algérie : barbiers, coiffeurs, coiffeuses, ongleries, instituts, cils et soins.

VOTRE JOURNÉE, D'UN COUP D'ŒIL
• Les rendez-vous du jour, les demandes à confirmer et le prochain client dès l'ouverture
• Agenda en colonnes, une par personne de l'équipe : un appui sur un creux crée le rendez-vous
• Fermetures, congés et pauses, sans qu'un client puisse réserver dessus

LES DEMANDES, EN DIRECT
• Chaque nouvelle demande arrive en notification, à l'instant où elle est faite
• Confirmez, reportez ou refusez d'un geste — ou laissez la confirmation automatique
• Un rappel une heure avant chaque rendez-vous

VOS CLIENTS RÉSERVENT SANS VOUS APPELER
• Votre page, votre lien et votre QR code à mettre sur Instagram, WhatsApp, Snapchat ou en vitrine
• Vos prestations, vos durées, vos prix en dinars, vos photos de réalisations
• Vos avis, auxquels vous pouvez répondre publiquement

VOTRE CLIENTÈLE ET VOS CHIFFRES
• Une fiche par client : historique, notes, numéro
• Chiffre d'affaires du jour, de la semaine et du mois, encaissé et prévisionnel
• Export de votre clientèle et de vos chiffres

Gratuit, en français, en arabe et en anglais. Vos clients réservent depuis l'application Salon DZ ou depuis votre lien.
```

**Visuels** : `node scripts/make-play-pro-assets.mjs` (ou `--format tablette-10` pour n'en refaire qu'un) → `apps/web/android/store/pro/`.

| Emplacement de la fiche | Dossier | Taille | Rendu capturé |
|---|---|---|---|
| Téléphone | `telephone/` | 1080×1920 | 360×640 points × 3 — barre d'onglets flottante |
| Tablette 7 pouces | `tablette-7/` | 1920×1200 | 960×600 points × 2 — encore sous 1 024, donc barre d'onglets |
| Tablette 10 pouces | `tablette-10/` | 2560×1600 | 1280×800 points × 2 — **rail permanent** |
| Image de présentation | racine | 1024×500 | imposé par Google |
| Icône | `store/icone-play-store-512-pro.png` | 512×512 | `make-capacitor-icons.mjs --pro` |

**Ne pas réutiliser les visuels iPhone** : ils font 1290×2796, soit un rapport de 2,167, et Google refuse au-delà de 2:1. **Ne pas non plus agrandir les visuels téléphone** : à partir de 1 024 px l'espace professionnel échange sa barre d'onglets contre un rail permanent, et c'est précisément cette adaptation que l'emplacement tablette sert à montrer. La densité fait la taille, jamais la largeur de fenêtre : poser 2 560 px de large donnerait une mise en page de très grand écran.

Cinquième volet différent selon le format : **Lien et QR code** sur téléphone, **Catalogue** sur tablette — l'écran du lien est une colonne de lecture sans rail, qui sur 2 560 px n'est qu'un QR code au milieu d'une grande surface grise.

**Sécurité des données** : la même déclaration qu'en § 2, moins la position (l'espace professionnel ne géolocalise pas) et moins les avis (le professionnel y répond, il n'en dépose pas).

**Reste à faire** : `apps/web/public/.well-known/assetlinks.json` ne déclare que `dz.salondz.app`. L'empreinte de signature de `pro.salondz.app` n'est connue qu'après le premier envoi sur Play (clé de Google) — ajouter une seconde entrée alors, sinon les liens `salondz.com` n'ouvriront pas l'application professionnelle.

### Salon DZ Pro sur iPhone (10 oct. 2026)

La variante professionnelle existe aussi pour l'App Store : flux Codemagic **`ios-pro`** (`git tag ios-pro-1 && git push origin ios-pro-1`), même projet Xcode, identifiant **`pro.salondz.app`**, nom « Salon DZ Pro », icône `AppIcon-Pro.appiconset` (bandeau PRO, produite par `node scripts/make-capacitor-icons.mjs --pro`). Le bundle web est compilé en variante pro (les écrans clients ne sont pas livrés) et le flux refuse de continuer s'il y trouve le parcours de réservation.

| Fait | Par |
|---|---|
| App ID `pro.salondz.app` (id `5Y3QVRSQUC`) avec Push Notifications et Associated Domains | `node scripts/asc-app-id-pro.mjs` (10 oct. 2026) |
| `apple-app-site-association` déclare `PRB75K5S58.pro.salondz.app` | déjà en place |
| `apns-topic` par application côté serveur (`push_tokens.app_id`, migration 0051) | API |
| Profil App Store | récupéré ou créé par Codemagic (`fetch-signing-files --create`) à la première compilation |

**12 oct. 2026 — la fiche existe et est remplie.** Le propriétaire a créé l'application dans App Store Connect : id **`6821947874`**, bundle `pro.salondz.app`, nom « Salon DZ PRO », SKU `Salon`, `fr-FR`, version 1.0. Tout le reste a été posé par l'API avec le mode `--pro` des scripts du § 3 bis : sous-titre « L'agenda de votre salon », confidentialité, catégories **Entreprise / Productivité**, description du § 1 bis, mots-clés, liens, copyright, classification 4+, notes et compte de revue `relecteur-pro@salondz.com` (numéro de revue repris de la fiche grand public), gratuit, 175 pays, et **six visuels 1290×2796** (série `APP_IPHONE_67`, produits par `node scripts/make-play-pro-assets.mjs --format iphone-6-7` → `apps/web/ios/store/pro/presentation-6-7/`, envoyés par `node scripts/asc-captures.mjs --pro`).

**Compilation** : `node --env-file=.env scripts/codemagic.mjs --lancer --pro` (flux `ios-pro`, sans étiquette Git), ou `git tag ios-pro-N && git push origin ios-pro-N`. Puis `node scripts/asc-attendre-build.mjs --pro` et `node scripts/asc-soumettre.mjs --pro`.

**13 oct. 2026** : build 1 (Codemagic `ios-pro`, 12 oct.) traité par Apple et rattaché à la version 1.0 ; trois séries de visuels en ligne (6,7 / 6,5 / 5,5 pouces, 18 images). Première soumission refusée `STATE_ERROR.APP_DATA_USAGES_REQUIRED` (« You must have published answers to your app's data usages ») : remplir les étiquettes de confidentialité ne suffit pas, il faut cliquer **Publier** dans App Store Connect → l'app → Confidentialité de l'app. Une fois fait par le propriétaire, `node scripts/asc-soumettre.mjs --pro` a repris la soumission ouverte : **Salon DZ Pro est en revue depuis le 13 oct. 2026** (`WAITING_FOR_REVIEW`). La fiche grand public l'est **depuis le 12 oct. 2026** (build 11).

## 2. Google Play — questionnaires

**Contenu de l'application**
- *Accès à l'application* : **restreint** (compte requis). Identifiants de test : `secrets/store-review.txt` (cliente `relecteur-client@salondz.com`, professionnel `relecteur-pro@salondz.com`), créés le 21 sept. par `scripts/store-review.mjs`.
- *Annonces* : **non**.
- *Public cible* : **18 ans et plus** (évite les exigences « Familles »).
- *Classification (IARC)* : catégorie « Utilitaire / autre ». Violence, sexualité, langage, drogues, jeux d'argent : **non**. Contenu généré par les utilisateurs : **oui** (avis sur les salons). Partage de position avec d'autres utilisateurs : **non**. Achats numériques : **non**. Résultat attendu : tous publics.
- *Application d'actualités, gouvernementale, santé, finance* : **non**.

**Sécurité des données**

| Donnée | Collectée | Partagée | Pourquoi | Facultative |
|---|---|---|---|---|
| Nom | oui | oui — le salon réservé | Fonctionnement, gestion du compte | non |
| Adresse e-mail | oui | non | Gestion du compte, connexion | non |
| Numéro de téléphone | oui | oui — le salon réservé | Fonctionnement (le salon appelle en cas de retard) | non |
| Position approximative et précise | oui | non | Fonctionnement (salons autour de soi) | **oui** |
| Photos (logo, réalisations, avatar) | oui | non | Fonctionnement (page publique du salon) | oui |
| Avis et notes | oui | oui — public | Fonctionnement | oui |
| Identifiants de l'appareil (jeton de notification) | oui | non | Fonctionnement (notifications) | oui |

- Données **chiffrées en transit** : oui (HTTPS partout).
- **Suppression** : oui. Depuis l'application (clients : Réglages → « Supprimer mon compte » ; professionnels : Compte → « Supprimer mon compte et mon salon », **dans le build v4 et suivants, pas dans le v3**) et sur demande à `support@salondz.com`. URL de suppression à déclarer : `https://salondz.com/supprimer` (page dédiée, détaille ce qui est supprimé et ce qui est conservé).
- Aucune donnée vendue. Aucun pistage publicitaire.

## 3. App Store — questionnaires

**Confidentialité de l'app (étiquettes)** : mêmes données que ci-dessus. Toutes « liées à l'identité de l'utilisateur », **aucune utilisée pour le pistage**. Position : « utilisée pour le fonctionnement de l'app », facultative.

**Classification par âge** : contenu généré par les utilisateurs = **oui** (avis) ; tout le reste = **non**. Résultat attendu : 4+.

**Notes pour la revue** : identifiants de `secrets/store-review.txt` (e-mail + mot de passe ; les deux comptes sont déjà confirmés, aucun e-mail à ouvrir). Préciser que la position n'est utilisée qu'app ouverte, et que les notifications servent aux rappels de rendez-vous.

**Coordonnées de revue** : nom, téléphone et e-mail du propriétaire (Apple exige un numéro).

## 3 bis. App Store Connect par l'API (29 sept. 2026)

L'application « Salon DZ » existe dans App Store Connect : id **`6817317513`**, bundle `dz.salondz.app`, SKU `salondz`, langue principale `fr-FR`, version `1.0`.

Trois scripts remplissent la fiche sans passer par l'interface web (clé ASC de `secrets/`, client dans `scripts/asc-lib.mjs`) :

| Script | Ce qu'il fait |
|---|---|
| `node scripts/asc-fiche.mjs` | sous-titre, confidentialité, catégories, description, mots-clés, liens, copyright, classification par âge, notes de revue, tarif gratuit, disponibilité (175 pays). Idempotent. `--telephone "+213 …"` pose le numéro de revue (sans l'option, un numéro réel déjà en place est conservé), `--lire` n'écrit rien. |
| `node scripts/make-store-panels.mjs` | les six visuels de présentation 1290×2796 (panorama continu, `apps/web/ios/store/presentation-6-7/`) |
| `node scripts/make-store-derives.mjs` | dérive des volets 6,7 pouces les séries **6,5 pouces** (1242×2688) et **5,5 pouces** (1242×2208), pour les deux fiches (`--pro` / `--client` pour une seule) : Apple n'exige que la 6,7 mais réduit lui-même pour les anciens iPhone, très répandus en Algérie — on livre donc les trois séries, comme téléphone + tablettes sur Google Play |
| `node scripts/asc-captures.mjs` | les envoie sur la fiche (série `APP_IPHONE_67`), en quatre temps comme l'exige Apple ; `--serie 6-5` / `--serie 5-5` pour les deux autres séries ; `--lire` montre l'état |
| `node scripts/asc-builds.mjs` | les builds reçus par Apple et leur état de traitement |
| `node scripts/asc-signature.mjs` | capacités de l'App ID et profils : dit si la signature passera |
| `node scripts/asc-soumettre.mjs` | rattache le dernier build traité à la version et l'envoie EN REVUE ; `--verifier` ne fait que dire ce qui manque |
| `node --env-file=.env scripts/codemagic.mjs` | `--lancer` compile l'app client sur Codemagic sans étiquette Git, `--lancer --pro` l'app pro, `--suivre [id]` suit une compilation, sans option : l'état des cinq dernières |

**Deux fiches, un même jeu de scripts** : `asc-fiche`, `asc-captures`, `asc-builds`, `asc-attendre-build` et `asc-soumettre` acceptent `--pro` et visent alors « Salon DZ Pro » (`6821947874`) avec ses propres textes, son compte de revue et son dossier de visuels. Sans l'option : « Salon DZ » (`6817317513`).
| `node --env-file=.env scripts/check-review-accounts.mjs` | les deux comptes que le relecteur va utiliser s'ouvrent-ils vraiment, et leur profil est-il complet |
| `node --env-file=.env scripts/check-apns.mjs` | la clé APNs est-elle acceptée par Apple (sans appareil) |

**Lancer une compilation iOS** : `node --env-file=.env scripts/codemagic.mjs --lancer [--pro]` (jeton `CODEMAGIC_API_TOKEN` dans `.env`), ou `git tag ios-N && git push origin ios-N` (`ios-pro-N` pour la pro). Le déclenchement automatique se fait sur l'étiquette et non sur chaque poussée — une machine macOS se paie à la minute. L'intégration Codemagic doit s'appeler **`salondz_asc`**.

**Diagnostiquer un refus de mise en revue** : Apple répond « cette ressource ne peut pas être relue, voyez les erreurs associées » — un message qui ne dit rien. Les VRAIES raisons sont dans `meta.associatedErrors` de la réponse ; `asc-soumettre.mjs` les déplie désormais systématiquement. **C'est ce qui a permis de trouver le vrai blocage** après l'avoir attribué à tort aux étiquettes de confidentialité.

**Ce que l'API ne peut PAS faire, et qui reste à la main** :
- **la déclaration « dispositif médical réglementé »** (`CANNOT_SUBMIT_MISSING_REGULATED_MEDICAL_DEVICE_APP_DECLARATION`). Ajoutée par Apple au questionnaire de classification par âge, elle n'est exposée NULLE PART dans l'API — vérifié : ni attribut de `appInfos`, de `appStoreVersions` ou de `ageRatingDeclarations`, ni chemin dédié. À répondre dans App Store Connect → **Informations sur l'app** → **Classification par âge** → **Modifier** → « Votre app est-elle un dispositif médical réglementé ? » → **Non** ;
- **créer la fiche** (fait par le propriétaire le 29 sept.) ;
- **les étiquettes de confidentialité** (« App Privacy ») : Apple a retiré `appDataUsages` de l'API — les six chemins répondent 404, vérifié. Le contenu à cocher est au § 3 ci-dessus ;
- **le numéro de téléphone de revue** : Apple l'exige et il n'est écrit nulle part dans le dépôt.

**iPhone seulement** (`TARGETED_DEVICE_FAMILY = "1"`) : le site a bien une mise en page tablette, mais l'application n'a jamais été essayée sur iPad, et déclarer l'iPad obligerait à fournir une série de captures 13". À rouvrir après la 1.0, en connaissance de cause.

## 4. Risques connus avant une revue

1. ~~Marketplace vide~~ — **traité le 21 sept.** : « Salon Démonstration » (Alger Centre, publié, réservation confirmée d'office, 6 prestations, 2 membres, photos) et deux comptes de revue, par `node --env-file=.env scripts/store-review.mjs`. Aucun avis fabriqué. Le salon est clairement présenté comme une démonstration ; à retirer (`--remove`) quand de vrais salons existent, ou à laisser : décision du propriétaire.
2. ~~Suppression du compte d'un professionnel~~ — **traité le 21 sept.** : « Supprimer mon compte et mon salon » (web et mobile), `DELETE /v1/me` avec `{ withSalon: true }`. Les rendez-vous à venir sont annulés et leurs clients prévenus ; l'historique des rendez-vous passés disparaît aussi chez les clients (l'écran le dit). Ce contrôle a révélé que l'effacement de compte — client compris — n'avait **jamais abouti** (colonne `favorites.client_id` inexistante) : corrigé, vérifié par `pnpm check:pro-deletion`.
3. ~~Signalement d'un avis~~ — **traité le 21 sept.** : « Signaler » sous chaque avis (web : page salon, tous les avis, avis du professionnel ; application : liste des avis), un motif parmi quatre ; file `/admin/signalements` (masquer avec motif, ou sans suite) ; migration 0047 ; vérifié par `pnpm check:review-report`. Contact publié : `support@salondz.com`. **Dans le build v5 et suivants** de l'application.
4. ~~**Captures d'écran** à prendre depuis un vrai téléphone~~ — **caduc depuis la bascule Capacitor (24 sept.)** : l'application EST le site embarqué, donc un rendu du site à la taille d'un iPhone est l'application au pixel près. `node scripts/make-ios-screenshots.mjs` ouvre la production en 430×932 à densité 3 (= 1290×2796), se connecte aux comptes de démonstration et prend six écrans ; il injecte les marges de sécurité de l'iPhone (59 pt en haut, 34 pt en bas) dans les mêmes variables CSS que le natif, sinon la mise en page serait celle d'un navigateur de bureau. Il ÉCHOUE bruyamment si la connexion ne prend pas — sans ce garde-fou, les six captures seraient six fois l'écran de connexion.
5. **Application non essayée sur appareil** avant le premier envoi : le test interne (Play) et TestFlight (Apple) servent à ça, pas la production.
6. **iOS** — clés en place (App Store Connect, APNs, Team ID, certificat de distribution), les deux fiches « Salon DZ » et « Salon DZ Pro » remplies ; la compilation se fait sur Codemagic (`scripts/codemagic.mjs --lancer [--pro]` depuis ce PC, ou étiquette `ios-N` / `ios-pro-N`) et part sur TestFlight ; vérifier ensuite le build dans App Store Connect (`node scripts/asc-builds.mjs [--pro]`).
