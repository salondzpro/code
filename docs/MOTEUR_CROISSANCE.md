# Moteur de croissance — audit, architecture, feuille de route

10 décembre 2026. Code : `apps/api/src/lib/moteur/`, `apps/api/src/lib/latence.ts`, migration `0078_moteur_croissance.sql`,
écran `/admin/moteur` (`apps/web/src/pages/admin/AdminMoteur.tsx`), constantes `packages/constants/src/moteur.ts`,
tests `apps/api/test/moteur-unite.test.ts`.

## 1. Audit (chiffres réels de la base, 10 déc. 2026)

| Mesure | Valeur |
|---|---|
| Comptes clients / pros | 19 / 20 |
| Salons visibles | 10 (4 masqués : démonstrations ; 1 non publié) |
| Rendez-vous depuis août | 92 (60 en ligne, 26 de passage, 6 par téléphone) |
| Clientes ayant au moins une visite réalisée | 8 |
| Salons visibles avec au moins une réservation en ligne | 5 sur 10 |
| Agendas remplis sur les 7 prochains jours | **0 %** |
| Katia beauty (1er salon) : demandes en ligne sur 90 j | 16, dont **5 expirées sans réponse** + 1 refusée (37 %) |
| Visites mesurées 8-10 déc. | 7 762 sessions, dont 7 331 TikTok/Pangle → **0 réservation** |
| Appareils inscrits aux notifications | 8 |

Constats qui commandent les priorités :

1. **Le goulot est la liquidité, pas l'algorithme.** 10 salons éparpillés dans plusieurs wilayas : une cliente
   venue d'une publicité trouve rarement un salon près d'elle. Aucun modèle ne convertit un visiteur sans offre locale.
2. **La demande perdue la plus chère est celle qui arrive déjà** : 37 % des demandes en ligne du premier salon
   n'ont jamais été confirmées. Chaque demande expirée est une cliente qui ne revient pas.
3. **Le trafic payant TikTok/Pangle ne réserve pas** (0 sur 7 331 sessions) : il sert la notoriété pro, pas la demande.
4. **Peu de canaux pour recontacter** : 8 appareils inscrits. Tout moteur de relance est plafonné par ce chiffre ;
   la liste in-app reçoit tout, mais seule l'application ouverte la lit.
5. **Mesure** : la mesure du site (`site_events`) est anonyme par promesse (politique de confidentialité) — elle ne
   peut pas servir à apprendre par personne. Le moteur apprend donc sur les données de COMPTE : réservations, issues,
   favoris, intentions de réservation (nouvelles), décisions et leurs résultats.

Performance : les fonctions de recherche (`search_salons_v2`, `next_slots_many`) calculent les créneaux salon par salon
à chaque requête ; indolore à 10 salons, coûteux au-delà de quelques centaines. La latence réelle est désormais mesurée
(p50/p95/p99 par route, `/admin/moteur`) : c'est elle qui dira quand pré-calculer les disponibilités.

Sécurité : les trois nouvelles tables sont sous RLS sans politique, droits retirés à `anon`/`authenticated` ; les
fonctions sont réservées à `service_role` (vérifié). Aucune identité de cliente ne sort de l'API d'administration.
Doublons : un passage du moteur à la fois par instance (cron), une décision au plus par personne, politique, salon et
jour (index unique) — deux passages simultanés n'envoient qu'une fois.

## 2. Architecture

```
 réservations, favoris, intentions ──► candidats (SQL)  ──► garde-fous ──► choix (Thompson) ──► mode
 (Postgres)                            retour / favori /     plafonds,       valeur attendue      off │ ombre │ réel
                                       panier                recharge,       = p × panier         │      │   ├─ témoin (10 %) : journalisé, rien envoyé
                                                             fatigue         + propension         │      │   └─ envoyé (notification + push)
                                                                                                   ▼      ▼
                                                    journal des décisions (growth_decisions) ◄── attribution SQL : vu → réservé → RÉALISÉ
```

- **Cron** (`/internal/cron/tick`, étape 3 quinquies) : `runMoteur` une fois par heure au plus. Jamais sur le chemin
  d'une réservation ; la seule écriture côté parcours client est `POST /v1/me/intention` (un upsert, sans attente).
- **Politiques** :
  - `retour` — la cliente arrive au moment habituel de sa prochaine visite chez un salon déjà fréquenté. Rythme du
    métier (`MOTEUR_RYTHME_JOURS`), rapproché de son propre rythme dès la 2e visite. Bras : rappel simple / créneau précis.
  - `favori` — salon gardé, jamais réservé depuis 60 j, qui a de la place sous 48 h. Bras : créneau / note du salon.
  - `panier` — « Confirmer » atteint, aucune réservation 40 min plus tard. Bras : rappel / places restantes.
- **Garde-fous identiques pour tous les groupes** (sinon la comparaison au témoin ment) : heures 10 h – 20 h (Alger),
  2 messages par semaine au plus, 3 jours d'écart, recharge par politique et salon (21 / 14 / 1 j), pause après
  3 décisions sans réservation, jamais si un rendez-vous est à venir, jamais pour un salon qui a bloqué la cliente,
  compte suspendu exclu. Aucune remise n'est jamais proposée par le moteur.
- **Succès** = rendez-vous en ligne pris dans la fenêtre (7 j, 2 j pour le panier) PUIS réalisé. Lu, cliqué ou annulé
  ne comptent pas.
- **Mesure de l'effet réel** : groupe témoin stable (10 % des comptes, seau SHA-256), effet = taux contactées − taux
  témoin, intervalle crédible à 90 % et probabilité d'effet positif (Bêta-binomial).
- **Propension journalisée** à chaque décision : permet d'évaluer hors ligne une autre politique (pondération inverse)
  avant de la déployer.
- **Latence** : `lib/latence.ts`, anneau de 500 mesures par route, en mémoire.

## 3. Déploiement progressif

| Étage | Condition | État |
|---|---|---|
| Règles + Thompson par bras | — | **en place, en OMBRE** (rien n'est envoyé) |
| Passage en réel d'une politique | lecture des décisions en ombre dans `/admin/moteur`, geste du propriétaire | à décider |
| Thompson par segment (étape × marché) | 300 décisions réelles, 30 réalisés | seuil affiché |
| Modèle prédictif (régression logistique) | 2 000 décisions, 150 réalisés | seuil affiché |
| Apprentissage par renforcement (évaluation hors ligne par propensions, puis déploiement canari) | 10 000 décisions, 800 réalisés | seuil affiché |

À 19 clientes, un modèle appris n'apprendrait que du bruit : les seuils sont affichés dans le pilotage et rien ne
s'allume avant eux.

## 4. Feuille de route priorisée (impact ÷ effort)

1. **Demandes sans réponse** (impact immédiat, effort faible) : relance du pro plus tôt et plus forte, proposition
   d'un autre créneau au lieu d'une expiration silencieuse, confirmation automatique par défaut pour les nouveaux salons.
2. **Densité locale** : concentrer acquisition pros ET clientes sur une seule wilaya (Alger) tant qu'elle n'a pas
   ~30 salons actifs, comme un lancement ville par ville.
3. **Boucle « le pro amène ses clientes »** : chaque cliente d'un pro qui réserve par son lien devient cliente de la
   plateforme ; mesurer la part `origin = lien` par salon, pousser Ma pub / QR aux salons sans réservation.
4. **Parrainage pro → pro** : 1 mois de Pro offert au parrain quand le filleul a son premier rendez-vous RÉALISÉ
   (coût marginal nul, anti-fraude par la réalisation). Écrans à dessiner puis valider avant code.
5. **Passer `retour` puis `panier` en réel** dès que le propriétaire a relu leurs décisions en ombre.
6. **Réglage « Suggestions personnalisées »** côté cliente (opposition aux messages du moteur, loi 18-07) avant
   d'élargir au-delà des clientes déjà venues dans le salon concerné. Écran à valider.
7. **Pré-calcul des disponibilités** quand le p95 de `GET /v1/salons` dépasse 400 ms.
8. Vision professionnelle : remplissage et clientes « à faire revenir » dans l'espace pro (écran à dessiner).

## 5. Deuxième lot (11 décembre 2026)

### Rupture du parcours TikTok/Pangle (7 331 sessions, 8-10 déc.)

| Constat | Chiffre |
|---|---|
| Page d'arrivée | 88 % sur `/telecharger` (ancienne page de téléchargement **pro**, sans aucun chemin de réservation), 4 % `/`, 4 % `/app` |
| Une seule page vue | 96,7 % |
| Départ en moins de 2 s | 57 % (4 149) — touchers accidentels Pangle ; 82 % des sessions le seul 8 déc. |
| Même appareil revenu | 1 370 visiteurs sur 3 430, jusqu'à 36 sessions pour un seul |
| Ont vu une page de salon | **0** |
| Clic « Rejoindre » (pro) | 4 · inscription pro 1 · salon en ligne 1 |

Conclusion : il n'y a pas de « rupture du parcours client » à corriger dans l'application — ce trafic n'y est jamais
entré. La campagne visait des pros, atterrissait sur une page de téléchargement, et Pangle produisait des clics
accidentels. Toute publicité CLIENTE doit mener à une page de salon ou à la place de marché de SA wilaya. À l'inverse,
Instagram (liens des pros) : 59 sessions → 28 voient un salon → 12 choisissent un créneau → 1 réservation.

### Ajouts

- **Politique `alternative`** : demande refusée ou expirée → salon de la même wilaya, du même côté et du même métier,
  le plus proche qui a de la place sous 48 h (SQL `growth_alternative_candidates`).
- **Bras `promo`** : seulement si le PRO a une promotion en cours (offre payante) ; le moteur n'invente jamais de remise.
- **Relance du pro après une expiration** : notification « Une cliente n'a pas eu de réponse » → règles (confirmation
  automatique), une fois par semaine et par salon (`lib/moteur/demandes.ts`). Relance à 15 min pour une demande prise
  moins de 3 h avant (lot 1).
- **Temps de réponse des pros** : `bookings.pro_responded_at` posé par déclencheur (confirmation ou refus du salon).
- **Liquidité par zone** (`growth_liquidity`) : wilaya × côté, score 0-100 = profondeur 50 % (salons réservables / 10),
  couverture 30 % (métiers couverts), activité 20 % (réservations en ligne 30 j par salon / 4) ; métiers absents.
- **Suivi des pros** (`growth_pro_funnel`) : inscrit → salon → horaires → en ligne → 1re demande → 1re prestation.
- **Segments de clientes** (`growth_client_segments`) : à venir, à jour, à revoir, à risque, perdues, sans visite, jamais
  réservé ; prochaines visites attendues sous 7 et 30 j.
- **Trafic par canal** (`growth_traffic`) et **valeur par canal** (`growth_channels`) : coût par première réservation et
  par pro en ligne avec les dépenses saisies dans `/admin/marketing`.
- **Recommandations automatiques** (`lib/moteur/recommandations.ts`) : classées par impact × confiance ÷ coût.
- **Opposition** « Suggestions personnalisées » (Réglages de la cliente, `growth_optouts`) : coupe tous les messages du
  moteur, jamais ceux de ses rendez-vous ; données du moteur ajoutées à l'export personnel.

### Étages d'apprentissage, versions, retour arrière

- `regles` : Thompson par message (bras). `contextuel` : Thompson par segment étape × marché, a priori tiré du bras
  (10 pseudo-cas). `predictif` : régression logistique (`lib/moteur/modele.ts`) entraînée une fois par jour au-delà de
  2 000 décisions réelles et 150 réalisés, évaluée sur 20 % mis de côté, **promue seulement si elle bat la référence**
  (AUC ≥ 0,60 et perte logarithmique < 98 % de la référence) ; sa prédiction sert d'a priori à Thompson (30 pseudo-cas),
  l'exploration continue.
- Chaque décision journalise `version` (`MOTEUR_VERSION`), `etage`, `modele` et sa propension.
- **Retour arrière** sans redéploiement : baisser l'« étage maximal » dans `/admin/moteur`, ou retirer / changer le modèle
  en service (versions conservées, 12 dernières).
- **Évaluation hors ligne** (SNIPS, pondération par propension) affichée par politique : valeur du « meilleur message
  connu » contre la politique journalisée — préalable à tout apprentissage par renforcement, qui reste fermé sous
  10 000 décisions et 800 réalisés.

### Modes au 11 déc. 2026

`retour`, `panier`, `alternative` en **réel** (10 % de témoins) ; `favori` en **ombre** (pas de relation préalable avec le salon).

## 6. Marketing ciblé (11 décembre 2026, migration 0080)

- **Tous les pros inscrits d'office** aux relances de leurs clientes (sans remise). Le pro peut les couper
  (Paramètres → Marketing ciblé, `GET/PUT /v1/pro/marketing`, `app_settings` `marketing:<salon>`).
- **Offres avec réduction = autorisation du pro** : coupées par défaut ; une fois autorisées, entre **10 %**
  (minimum) et le **maximum du pro** (20 % par défaut, 50 % au plus). Le moteur choisit le niveau (bras
  `remise10` … `remise50`) qui maximise le **chiffre NET du pro** = probabilité de venue × panier × (1 − réduction) :
  une réduction n'est choisie que si elle rapporte plus qu'un simple rappel.
- **Qui reçoit une offre** : clientes hésitantes (réservation non terminée, salon favori jamais réservé),
  absentes depuis longtemps (≥ 1,3 × leur rythme), ou visées pour remplir un créneau libre. Jamais une cliente
  « à jour », jamais deux offres actives, une offre par salon et par cliente sur 30 jours, jamais en plus d'une
  promotion du salon sur la même prestation.
- **Offre** (`growth_offers`) : valable pour un rendez-vous qui commence dans les 3 jours (remplir l'agenda
  maintenant) ; rattachée au rendez-vous à sa création (`attacherOffre`), libérée s'il est annulé ; affichée sur
  « Confirmer » (« Votre offre −15 % ») et chez le pro (« Offre Salon DZ −15 % », à déduire). Le prix enregistré ne
  change pas.
- **Politique `remplissage`** : clientes qui APPROCHENT de leur moment (0,6 à 0,9 × leur rythme) chez un salon
  dont l'agenda des 7 prochains jours est rempli à moins de 60 % et qui a une place sous 48 h.
- **Rythmes par métier** revus avec le propriétaire : barbier et barbe 7 j, coupe homme 10 j, ongles 24 j
  (3 semaines à 1 mois), cils et sourcils 21 j, coiffure femme 30 j ; le rythme propre de la cliente prend le
  relais dès sa 2e visite (5 à 120 j).
- **Bon moment** : à l'heure où la cliente réserve d'habitude (≥ 2 cas), sinon aux pics mesurés de Salon DZ
  (10 h et 20 h, Alger) ; pour un jour de rendez-vous régulier, la veille ou le matin même. Réservation non
  terminée et alternative : tout de suite.
- **Fidéliser le pro** : chaque dimanche, « Salon DZ vous a ramené N clientes cette semaine · X DA » ; si son agenda
  reste vide et qu'il n'a pas autorisé d'offres, l'invitation à le faire.
