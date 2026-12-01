# PROJECT STATE

Mis à jour le 2026-10-15 (fiche projet Maison complète).

## Version

- Version du cache du service worker : `envie-cache-v293` (à incrémenter à chaque livraison).

## Architecture

- Application web installable (PWA), JavaScript sans framework, hébergée sur Cloudflare Pages.
- Racine : `index.html`, `app.js`, `sw.js`, `styles.css`, `ni.css`, `manifest.json`, pages de partage (`partage.html`, `photo-partage.html`, `share-target.html`).
- Tous les modules sont dans `js/` ; `app.js` les importe depuis `./js/`.
- `functions/` : fonctions Cloudflare Pages. `services/` : géocodage. `vendor/` : bibliothèque Firebase.
- `worker/` : service d'envoi des notifications (Worker Cloudflare, projet séparé `mes-envies-notifications` relié au même dépôt, répertoire racine `worker`). Adresse : `https://mes-envies.choudayer34.workers.dev`. Voir `worker/LISEZMOI.md`.
- Authentification : Firebase Authentication (e-mail et mot de passe).
- Données : Firestore par foyer (`foyers/{foyerId}/...`), avec cache hors ligne.
- Photos : Cloudinary.
- Nouvelle interface : active par défaut ; un réglage de secours dans Plus permet de revenir à l'ancien affichage.
- Changelog : publié automatiquement dans Firestore par `.github/workflows/changelog.yml` à chaque envoi sur `main` ayant une description détaillée.

## Règles Firestore (publiées le 2026-10-13)

- Accès limité aux membres du foyer.
- Envies « privées » réservées à leur propriétaire.
- Partages publics (`partagePublic`, `collecteActivee`) en lecture.
- `changelog` : création ouverte, limitée aux champs `titre`, `items`, `date`, `version`.
- Abonnements d'appareil : `users/{uid}/appareils/{id}`, propriétaire seul.

## Rappels existants

- `rappels.js` : rappels de voyage calculés à l'ouverture (papiers, départ proche, billets hors ligne).
- `rappels-calendrier.js` : fichier `.ics` dont les alarmes sont déclenchées par le calendrier du téléphone.

## Notifications sur téléphone (terminé le 2026-10-13)

Décisions :

- Voie retenue : Firestore + Worker Cloudflare (déclencheur natif toutes les 15 minutes) + Web Push (VAPID). Pas de ntfy.
- Appareils : iPhone (application installée sur l'écran d'accueil obligatoire, iOS 16.4 minimum).
- Destinataires : tous les membres du foyer, réglages par appareil, heure de Paris pour tout.
- Une envie privée (`visibilite: "prive"`, `proprietaireId`) ne notifie que son propriétaire.
- Écarté : rappel par lieu proche en arrière-plan (impossible pour une page web).

Fonctionnement :

- Application : `js/notifications.js` (abonnement, réglages, tests, mode d'emploi, version, ouverture au toucher), gestionnaires `push` et `notificationclick` dans `sw.js`, menu « Me prévenir avant » dans `js/fiche-hub.js`.
- Appareil : document `users/{uid}/appareils/{idAppareil}` avec `uid`, `foyerId`, `endpoint`, `cles {p256dh, auth}`, `reglages`, `majLe`, `creeLe`, et `envoyes` (écrit par le Worker, empêche les doublons).
- Envie : champ optionnel `rappelAvantJours` (entier, absent si aucun rappel supplémentaire).
- Charge d'une notification : `titre`, `corps`, `tag`, `voyageId` (id de l'envie), `billetId`, `vue`, `mode`. Ouverture : `?ouvrir=&billet=` ou `?vue=trier&mode=voyage|maison`.
- Worker : dates (semaine, veille, jour J, délai propre), billets (délai par type avant le départ), relances (lundi ou 1er du mois, Voyages et Maison séparés). Secrets Cloudflare : `FIREBASE_SERVICE_ACCOUNT`, `VAPID_PRIVATE`. Variables publiques dans `worker/wrangler.jsonc`.
- Point d'entrée `POST /test` : jeton Firebase de l'utilisateur, envoi d'un test à son appareil (boutons de l'écran Notifications).
- Quota : une passe ne lit que les envies utiles (datées des 60 derniers jours, ou tout le foyer le matin d'une relance) ; 30 envois maximum par passe.

## Le voyage au bon moment (lot 1, 2026-10-15)

- Worker : `worker/voyage.js` (fonctions pures), appelé par `planifier` de `worker/rappels.js`. Outils partagés dans `worker/commun.js`.
- Notifications : papiers (30 et 7 jours avant), enregistrement des vols (24 h avant, aller et retour, ouvre le billet), valise (J-2 s'il reste des éléments non cochés), « Le jour du départ » (2 h avant le rappel du premier billet de transport du jour du départ, sinon le matin du départ à l'heure des dates), programme du jour (chaque matin du voyage, 08:00 réglable), dépenses du soir (20:00 réglable), retour (2 jours après la fin).
- Liste du départ (automatique, rien à saisir) : éléments non cochés des catégories de liste dont le nom contient « départ » ou « jour J » ; à défaut, tous les éléments non cochés des listes du voyage (5 cités, les autres comptés) ; si tout est coché, rappel fixe « Clés, chargeurs, papiers, billets ».
- Réglages de l'appareil : bloc `voyage` { actif, papiers, enregistrement, depart, valise, programme, heureProgramme, depenses, heureDepenses, retour }, identique dans `js/notifications.js` et `worker/reglages.js`.
- Lectures en plus : `personnes` et `checklistCategories` du foyer, seulement si un voyage commence dans les 31 jours ou est en cours.
- Ouverture : charge `voyageId` + `vue` (listes, programme, depense, souvenirs, voyageurs) ; `sw.js` transmet `vue` ; `ouvrirEcranVoyage` dans `js/notifications.js`.
- Clés d'envoi : `vp:`, `ve:`, `vd:`, `vv:`, `vg:`, `vm:`, `vr:`.
- Tests : `cd worker && node --test tests/voyage.test.mjs` (données factices).
- Écartés : date limite d'annulation (pas de nouveau champ), capture par Siri.

## Ne rien perdre (lot 2, 2026-10-15)

- `js/tri-outils.js` (fonctions pures) : dates « Plus tard », idée en pause, idée dormante (plus de 30 jours), doublons de titre.
- Trier les idées (`js/trier.js`) : affichage « Une à la fois » (par défaut, glisser à droite = Retenir, à gauche = Plus tard) ou « Toutes » (mémorisé sur l'appareil) ; Plus tard = Demain, Ce week-end (samedi suivant), Dans 1 semaine, Dans 1 mois ; section repliable « En pause » avec « Maintenant » ; « Toujours envie ? » sur les idées de plus de 30 jours : garder (`revueLe`) ou corbeille.
- Champs d'envie facultatifs : `revoirLe` (AAAA-MM-JJ, l'idée sort d'À trier jusqu'à cette date), `revueLe` (horodatage de la dernière réponse « oui, toujours envie »). Fonctions `updateEnvieRevoirLe`, `marquerEnvieRevue` dans `js/storage.js`.
- « Annuler » 5 s à la place des confirmations : `showToast(message, { action, surAction })` dans `js/toast.js` ; utilisé dans Trier (retenir, plus tard, corbeille) et Listes (suppression d'un article, remis à sa place).
- Capturer : doublon repéré (idée active ou corbeille) ; « Ouvrir l'existante » / « La restaurer » ou « Noter quand même ».
- Worker : les relances ignorent les idées en pause et comptent l'ancienneté depuis `revueLe` si plus récent (aucune lecture en plus).
- Tests : `node --test tests/tri-outils.test.mjs` (racine) et `cd worker && node --test tests/voyage.test.mjs`.
- Choix : une idée abandonnée va dans la corbeille (pas d'espace « Idées écartées »).

## Se recentrer (lot 3, 2026-10-15)

- `js/prochaine-etape.js` : choix de la prochaine étape Maison (fonction pure : en retard la plus ancienne, puis du jour, puis la suivante du projet le plus avancé, puis à venir) ; « Pas maintenant » mémorisé pour la session ; dernière fiche ouverte (`envie_derniere_fiche`, 7 jours) ; `basculerVersMode`.
- Aujourd'hui Maison (`js/maison.js`) : bouton ✈️ Voyages et loupe dans l'en-tête ; ligne « Reprendre » (dernier projet ouvert) ; carte « Prochaine étape » (Fait, Pas maintenant, Découper : une étape par ligne, remplace la tâche dans le même projet, Annuler 5 s) ; « Reporter » sur chaque tâche en retard (Demain, Ce week-end, Dans 1 semaine) et « Tout à demain ».
- Aujourd'hui Voyages (`js/aujourdhui.js`) : bouton 🛠️ Maison ; ligne « Reprendre » si le dernier voyage ouvert n'est pas celui affiché.
- Dernière fiche notée par `ouvrirHub` (`js/fiche-hub.js`) et `openMaisonFiche` (`js/maison-fiche.js`).
- Recherche (`js/recherche.js`) : aussi les projets et tâches Maison.
- Menu Plus : visibles = mode, Notifications, Urgence, Corbeille, Jeux, Administration ; le reste dans « Autres » repliable (rangement refait à chaque ouverture, rien supprimé) : `rangerMenuPlus` dans `js/nouvelle-interface.js`.
- Tests : `node --test tests/prochaine-etape.test.mjs`.

## Maison au bon moment (lot 4, 2026-10-15)

- Rendez-vous d'artisan (devis `rdv_planifie` avec `dateRdv`, non retenu) : notification la veille et le jour même à l'heure des dates (réglages « La veille », « Le jour même »). Toucher ouvre la fiche du projet Maison (`vue: "projet"`, bascule en mode Maison si besoin).
- Champ d'envie `datesRdv` (tableau de dates AAAA-MM-JJ) tenu à jour par `updateEnvieDevis` (`datesRdvDe` dans `js/storage.js`) ; rattrapage des anciens devis par `synchroniserDatesRdv` à la première ouverture d'Aujourd'hui Maison (sans toucher `updatedAt`). Le Worker lit seulement les envies `datesRdv` ARRAY_CONTAINS_ANY [aujourd'hui, demain], et seulement à l'heure des rappels.
- Relance Maison : ajoute les devis à suivre (à contacter, reçus sans choix) et les projets en sommeil ; part aussi s'il n'y a rien à trier (« Maison : à suivre »). Calcul dans `worker/maison.js` (aucune lecture en plus : la relance lit déjà tout le foyer).
- Projet en sommeil : tâches ouvertes et aucune activité (`updatedAt` du projet et de ses tâches, `revueLe`) depuis 21 jours. Étiquette « en sommeil » dans Projets ; section « En sommeil » dans Aujourd'hui Maison (Ouvrir, Plus tard = `revueLe`).
- En magasin (`js/magasin.js`) : produits retenus des comparateurs (par magasin), planches, peinture à prévoir ; cocher « acheté » enregistre `achete` sur le produit ou la planche (la peinture : session seulement). Accès : ligne « 🛒 En magasin » d'Aujourd'hui Maison.
- Bonne météo : bandeau dans Aujourd'hui Maison si le prochain week-end est sec (code météo ≤ 3, pluie ≤ 30 %) et qu'un projet d'une zone extérieure a des tâches ouvertes. Open-Meteo appelé par l'appli (`fetchMeteoSemaine` dans `js/meteo.js`), une fois par jour et par session ; position de la maison mémorisée sur l'appareil (`envie_position_maison`, arrondie au centième) à la première ouverture.

## Enrichir les envies (lot 5, 2026-10-15)

- Envie de saison : « Plus tard » → « À la saison… » → mois ; champs `moisIdeal` (1 à 12) et `revoirLe` = 1er de ce mois (l'an prochain si le mois est commencé) ; `updateEnvieSaison` (`js/storage.js`), `dateSaison` et `MOIS` (`js/tri-outils.js`). Affiché « idéale en mars » sur l'idée.
- Intérêt du foyer : cœur par membre sur les idées de Trier ; champ `interets.{uid}` (booléen) ; `basculerInteret`.
- Lancer une envie : Voyages : « En faire un voyage » dans Trier ouvre Nouveau voyage prérempli (titre, lieu), l'idée est rattachée au voyage créé (`openNouveauVoyage({ idee })`). Maison : bouton « En projet » sur les tâches à trier d'Aujourd'hui Maison (projet créé, la tâche en devient la première).
- Revue de la semaine (`js/revue.js`) : ouverte par la relance (nouvelle interface) et par Plus > Autres. Voyages : idées à trier, prochains départs à 30 jours (score et premier manque). Maison : à trier, en retard (tout à demain), devis à suivre, projets en sommeil. Étapes vides sautées. `resumeMaison` et `toutReporterADemain` exportés par `js/maison.js`.
- Dernière action : « dernière action il y a X jours » sur les cartes Projets (`derniereActivite`) ; section « Historique » (6 derniers : projet créé, tâches ajoutées, terminées) dans la fiche projet Maison.
- Écarté : « Pourquoi j'en ai envie ».

## Temps de calcul du service de notifications (2026-10-15)

- Limite gratuite Cloudflare : 10 ms de calcul par passe. Une passe mesurait 34 ms : l'essentiel venait d'Intl.DateTimeFormat (heure de Paris).
- `worker/temps.js` : décalage de Paris calculé sans Intl (règle européenne, dernier dimanche de mars et d'octobre à 1 h UTC), résultats d'`instantParis` et `ajouterJours` mémorisés ; vérifié contre Intl de 2025 à 2030 (`worker/tests/temps.test.mjs`).
- `worker/voyage.js` : programme et dépenses n'examinent que le jour en cours (et la veille pour la fenêtre de 3 h).
- Journal du service : onglet Observability du Worker « mes-envies » (adresse mes-envies.choudayer34.workers.dev) ; ligne « Passe terminée » avec le bilan toutes les 15 minutes.

## Fiche projet Maison complète (2026-10-15)

- Plus besoin de l'ancienne fiche : `js/maison-fiche-plus.js` ajoute à la fiche projet (`js/maison-fiche.js`) : Infos (titre, dates, budget prévu, feuille « Modifier »), Photos (ajout via Cloudinary, visionneuse, suppression avec Annuler), Notes et liens (écran `js/notes-liens.js`, désormais générique), Outils (Croquis, Simulation IA : ouvrent l'ancienne fiche directement sur la rubrique).
- Tâches : feuille simple (titre, date, terminer, supprimer avec Annuler), aussi depuis Aujourd'hui Maison ; lien « Photos, devis ou outils propres à cette tâche » vers l'ancienne fiche de la tâche.
- Anciennes rubriques « Checklist » et « À faire » : leurs éléments non cochés sont repris une fois en tâches du projet (date conservée) ; champ `listesConverties: true` sur le projet ou la tâche d'origine ; listes d'origine conservées en base.
- Lieu et Évaluation ne sont plus proposés pour les projets Maison (données conservées).
- L'ancienne fiche reste accessible en bas : « Ancienne fiche (secours) ».

## Listes d'un voyage (2026-10-15)

- `js/listes.js` : par défaut « À prendre » n'affiche que les éléments non cochés, par catégorie ; les cochés sont repliés dans « Déjà pris (n) » en bas ; filtres « À prendre » et « Déjà pris » ; cocher affiche « Annuler » 5 s ; en-tête « Reste N à prendre ».

## Notes des billets (2026-10-16)

- Champ facultatif `notes` sur un billet (chauffeur, téléphone, code, consignes), saisi dans le formulaire (`js/billet-form.js`). Un billet peut n'avoir qu'une note.
- Affichage : billet en grand (`js/visionneuse.js`), avec liens et numéros cliquables (`notesEnHtml` dans `js/types-reservation.js`) ; aperçu 📝 dans Réservations.
- Un billet sans fichier s'ouvre quand même (résumé, notes, « Aucun fichier joint ») depuis Réservations, Documents, Aujourd'hui et les notifications.
- Bouton « ✏️ Modifier » en haut du billet affiché en grand (`options.voyageId`, sinon retrouvé par l'identifiant du billet).

## Import d'un voyage complet (2026-12-01)

- L'import « Importer des idées avec l'IA » (`js/voyage-import.js`) accepte en plus, sans changer l'ancien format :
  - pour chaque idée : `"jour": "AAAA-MM-JJ"` et `"moment": "matin" | "midi" | "apres-midi" | "soir"` → l'étape est placée dans le Programme (`creerEnvieDansVoyage` reçoit `date` et `moment`) ;
  - `"reservations": [{ "type", "nom", "debut", "heure", "fin", "adresse", "reference", "lien", "notes" }]` → ajoutées aux billets du voyage, sans doublon (même type, nom et date).
- Logique dans `js/import-complet.js` (fonctions pures, `tests/import-complet.test.mjs`). Valeurs invalides ignorées sans bloquer l'import.

## Préparer sur grand écran (2026-12-01)

- `js/espace-pc.js` : dans le calendrier, un clic ouvre l'élément pour l'ajuster : réservation (billet, logement…) → formulaire du billet ; étape → sa fiche (le clic qui suit un glissement est ignoré) ; séjour → sa fiche. Les lignes de la carte « Réservations » s'ouvrent aussi. Avant : double-clic sur les étapes seulement, réservations non cliquables.
- Planning (`js/planning-sejours.js`, fonctions pures, `tests/planning-sejours.test.mjs`) : chaque jour = 2 colonnes de grille ; les séjours (logement, parking, location de voiture avec date de fin, étape sur plusieurs jours) sont des bandes alignées, du milieu du jour d'arrivée au milieu du jour de départ, sur des lignes partagées (logements enchaînés sur la même ligne) ; ils ne sont plus répétés dans les colonnes (aller et « retour »). Les trajets (avion, train, bus) gardent aller et retour sur leurs jours.
- Couleurs par typologie (classes `niTypo-*` dans `ni.css`, légende au-dessus) : étape, logement, transport, voiture/parking, restaurant, activité, autre. Lieu des étapes raccourci au premier morceau de l'adresse.

## Export du voyage vers Outlook (2026-12-01)

- `js/calendrier-ics.js` : construction du calendrier (fonctions pures). `worker/calendrier-ics.js` en est une copie exacte (test qui le vérifie) : toute modification se fait dans les deux.
- `js/calendrier-voyage.js` : feuille « 📅 Exporter vers Outlook » (Préparer, en-tête ; menu « … » de la fiche voyage) : « Télécharger le fichier » (iPhone : feuille de partage ; ordinateur : téléchargement) ou « S'abonner » (lien privé).
- Fichier : événements privés (`CLASS:PRIVATE`), car importés dans l'agenda principal. Abonnement : sans `CLASS:PRIVATE` (option `prive: false`), car Outlook classique affiche alors « Rendez-vous privé » sans contenu, même pour soi ; le calendrier abonné n'est visible que par la personne abonnée (v293).
- Titres : « [Nom du voyage] <emoji> <Catégorie> · <détail> » (Voyage, Logement, Vol, Train, Bus / ferry, Voiture, Parking, Restaurant, Activité, Réservation, Étape) ; la catégorie est aussi ajoutée dans CATEGORIES (v293).
- Contenu : le voyage (journée entière), les séjours (journées entières sur les nuits + « Arrivée » à l'heure prévue), les trajets (aller et retour à leurs heures), restaurants et activités, les étapes datées (créneau du moment : matin 9-12 h, midi 12-14 h, après-midi 14-18 h, soir 19-22 h ; sinon journée entière). Les idées sans jour sont listées dans la description du voyage.
- Repérage : titre « [Nom du voyage] … », catégorie « EnVie · Nom du voyage », nom de calendrier identique ; UID stable `envie-<sorte>-<id>@mes-envies.pages.dev`.
- Chaque événement : adresse (LOCATION), description, notes, liens nommés, lien direct vers l'élément (`?ouvrir=<id>&billet=<id>`). Heures en Europe/Paris (VTIMEZONE fourni). Tests : `tests/calendrier-voyage.test.mjs`.

## Abonnement Outlook au voyage (2026-12-01)

- Lien : `https://mes-envies.choudayer34.workers.dev/calendrier/<foyer>/<voyage>/<jeton>.ics` (variante `webcal://` pour le Calendrier de l'iPhone). Outlook : Ajouter un calendrier › S'abonner à partir du web.
- Le jeton (256 bits, base64url) est rangé dans le voyage : champ `calendrier: { jeton, creeLe, creePar }` (`updateEnvieCalendrier` dans storage.js). « Couper le lien » le remet à `null` : le service répond 404.
- Service (`worker/abonnement.js`, route dans `worker/index.js`) : chemin vérifié strictement, jeton comparé en temps constant, 404 sans détail si jeton faux, lien coupé ou voyage supprimé. Seuls les éléments visibles par `creePar` sont servis (les éléments privés des autres membres restent dehors). `Cache-Control: private, max-age=900`.
- Coût : 1 lecture du voyage + 1 par étape, à chaque rafraîchissement d'Outlook (toutes les quelques heures). Calcul ≈ 2 ms (repli des lignes linéaire, dates sans Intl).
- Tests : `tests/calendrier-voyage.test.mjs`, `worker/tests/abonnement.test.mjs` (faux Firestore, clé jetable générée pendant le test).

## À faire (prochaine fois)

- Billets : ajouter un bouton « Modifier » sur chaque ligne de l'écran Documents (le billet affiché en grand l'a depuis le 16/10).

## Règles de livraison

- Tests avant livraison.
- Incrémenter `CACHE_NAME` dans `sw.js` à chaque livraison.
- Zip des seuls fichiers modifiés, avec leur chemin exact (modules dans `js/`).
- Aucun secret dans les fichiers versionnés.
