## Version 0.9.36
- Reworked the performer-page Individual O marker sorting controls to match Stash’s native sort pattern.
- Replaced separate newest/oldest and most/fewest O choices with a single Date or O count field selector and an ascending/descending direction button.
- Removed marker-title sorting.
- Preserved the saved sort preferences and migrated existing 0.9.35 sorting preferences automatically.

## Version 0.9.35

- Ajustement de la barre de commandes de l’onglet Individual O pour reprendre les dimensions, la typographie et les espacements verticaux natifs de Stash.
- Réduction de l’écart entre la pagination et le compteur de marqueurs ; conservation de la barre de redimensionnement avec une largeur cohérente avec le contrôle natif.

## Version 0.9.31

- Ajout d’une barre de recherche et de commandes de navigation dans l’onglet « Individual O » des fiches de performeurs.
- Ajout du tri des marqueurs par date, nombre d’O individuels et titre.
- Ajout de filtres par période et par nombre d’O individuels associés.
- Ajout du choix du nombre de marqueurs par page, de la pagination et de la mémorisation du tri et du nombre de résultats par page.
- Conservation de la grille de marqueurs animés, des compteurs Individual O et du réglage mémorisé de la taille des marqueurs.

## Version 0.9.30

- Ajout d’un compteur à côté de l’onglet « Individual O » dans les fiches de performeurs.
- Le compteur indique le nombre de marqueurs distincts affichés dans la grille de l’onglet (et non le nombre d’O individuels).
- Le style du compteur reprend celui des badges natifs des onglets Stash.

## Version 0.9.29

- Ajout d’un onglet « Individual O » directement dans la fiche de chaque performer.
- Affichage des marqueurs associés aux O individuels du performer, avec vignette, scène, date et icône Individual O indiquant le nombre d’attributions liées à chaque marqueur.
- Ajout d’une section distincte pour les O individuels enregistrés sans marqueur associé, y compris ceux enregistrés sur des images.
- Les vignettes et titres permettent d’ouvrir directement la scène ou l’image correspondante ; pour les marqueurs, l’ouverture se fait à la position du marqueur.

## Version 0.9.27

- Nouvelle palette de couleurs pour l’agenda mensuel : 1 O conserve le vert actuel, puis les niveaux 2 et 3 passent progressivement par des nuances turquoise, jusqu’au bleu au niveau 4.
- À partir de 4 O, la couleur est plafonnée et reste identique pour 5 O ou davantage.

## Version 0.9.25

- Amélioration du code couleur de l’agenda mensuel : les journées avec 1, 2, 3 et 4 O individuels disposent désormais de quatre teintes nettement différenciées.
- À partir de 4 O, la couleur reste identique (4, 5, 6 O ou davantage).

## Version 0.9.24

- Renommage de l’entrée de navigation principale « Historique O individuel » en « Individual O », quelle que soit la langue de Stash.
- Ajout du paramètre « Sélectionner automatiquement tous les performeurs ».
- Lorsque l’option est activée, la case « Tout sélectionner » est cochée à l’ouverture de la fenêtre de création des O et tous les performeurs associés à la scène sont présélectionnés.
- L’option est désactivée par défaut ; la sélection manuelle et la possibilité de cocher/décocher individuellement les performeurs restent disponibles.
- Ajout de la traduction anglaise du nouveau paramètre et de sa description.

## Version 0.9.23

- Clarification de l’aide du paramètre « Filtrage des marqueurs dans la fenêtre des O individuels » : les trois valeurs acceptées (`tag`, `title` et `all`) sont explicitement énumérées dès le début de la description.
- Mise à jour de la traduction anglaise correspondante.

## Version 0.9.22

- Ajout du paramètre « Filtrage des marqueurs dans la fenêtre des O individuels » : `tag`, `title` ou `all`.
- Mode par défaut `tag` : la fenêtre propose les marqueurs portant le tag configuré comme étiquette principale ou secondaire, indépendamment de leur titre natif.
- Mode `title` : conserve le filtrage historique par correspondance exacte du titre configuré.
- Mode `all` : affiche tous les marqueurs de la scène ; l'association se fait uniquement par sélection manuelle afin d'éviter de lier automatiquement un marqueur arbitraire au timestamp courant.
- Les titres natifs des marqueurs ne sont jamais modifiés. Les associations existantes continuent d'utiliser l'identifiant unique du marqueur.
- Les compteurs de marqueurs et l'association automatique par proximité respectent également le mode de filtrage sélectionné.

## Version 0.9.20

- Refonte du barème : suppression de tout point direct pour « O individuels TOTAL (toutes périodes) ».
- Le compteur historique reste utilisé dans la formule de dégressivité de « Première fois sur une scène » : 10 / √(1 + O historiques / 10) points par première apparition. Plus le total historique est élevé, plus ce bonus diminue.
- Conservation des autres coefficients validés : 20 points par O sur la période, 0,1 point par point de note Stash sur 100, 0,1 point par scène ou image distincte et 0,1 point pour le favori.
- La formule est commune aux classements Monthly, Yearly et All Time ; le temps de visionnage reste exclu. Les calculs conservent leur précision et seul l’affichage est arrondi.
- Dans le détail du performer, la ligne du total historique reste visible à 0 point et précise son rôle dans la dégressivité du bonus.

## Version 0.9.19

- Correction de l'espace vertical entre le podium et le classement dans Monthly : réduction de la hauteur réservée à la zone du podium pour retrouver un espacement comparable à Yearly et All Time.
- L'agenda reste indépendant et ne modifie pas la position du podium lors du changement de mois.

## Version 0.9.17

- Suppression des intitulés redondants « Classement général des performers » et « Classement des performers » dans les vues All Time et Monthly.
- Harmonisation de l'espacement vertical entre le podium et le classement. La vue Monthly conserve un espace indépendant pour l'agenda, sans décaler le podium lors du changement de mois.
- Conservation de la largeur et du centrage communs du classement pour Monthly, Yearly et All Time.

## Version 0.8.95

- Déplacement du bouton « Actualiser les médailles des performers » sur la même ligne que les onglets Yearly et Monthly, à droite.
- Ajout à droite de l’onglet Yearly du compteur du nombre d’O individuels pour l’année sélectionnée, sur le même modèle que le compteur Monthly.

## Version 0.8.92

- Remplacement des petites médailles affichées directement sur la fiche performer par une icône unique de médaille avec le nombre de distinctions.
- Au clic, ouverture d’une fenêtre « Palmarès » reprenant le style de l’historique individuel, avec les distinctions annuelles et mensuelles séparées.
- Affichage de chaque distinction avec sa période et son classement ; les données enregistrées et le calcul des podiums restent inchangés.

## Version 0.8.91

- Affichage des médailles sur deux lignes sur la fiche performer : distinctions Yearly en haut et Monthly en dessous.
- Augmentation de la taille des médailles pour améliorer leur lisibilité, tout en conservant leur position à droite du compteur d’O individuels.

## Version 0.8.90

- Déplacement des médailles sur la fiche performer : elles s’affichent désormais à droite du compteur d’O individuels.
- Suppression du curseur « aide » en forme de point d’interrogation au survol des médailles ; les infobulles descriptives restent disponibles.

## Version 0.8.89

- Correctif de stabilité des fiches performers : le rendu des médailles est désormais idempotent et ne réécrit plus le titre à chaque passage de l’observateur DOM, ce qui évite une boucle de mutations pouvant bloquer l’interface. Les distinctions ne sont reconstruites que si elles changent.

## Version 0.8.88

- Correctif de l’actualisation des médailles : suppression d’un retour vers une variable inexistante après la sauvegarde et sa vérification.

## Version 0.8.87

- Correctif de fiabilité de la sauvegarde des médailles : lecture de la configuration compatible avec les deux formes d’identifiant exposées par Stash et vérification des distinctions sans dépendre de l’ordre des propriétés JSON.

## Version 0.8.86

- Ajout des distinctions persistantes Yearly et Monthly pour les trois premières places (or, argent, bronze).
- Ajout d’une actualisation manuelle depuis Historique des O individuels : les podiums de toutes les années et de tous les mois présents dans l’historique sont recalculés puis enregistrés dans la configuration serveur du plugin.
- Affichage des médailles sur les fiches performers, sans recalcul des classements ni requête d’historique à chaque ouverture ; les distinctions sont chargées depuis le cache du plugin.
- Une actualisation reconstruit intégralement le registre : les distinctions qui ne sont plus méritées sont retirées.

## Version 0.8.85

- Monthly : déplacement du compteur « O individuels » sur la ligne des sélecteurs du mois et de l’année, à droite.
- Interface : liseré de l’onglet actif passé au vert, assorti au vert de l’agenda.

## Version 0.8.84

- Monthly : remplace le sélecteur natif de date par deux listes déroulantes distinctes pour choisir le mois et l’année, sur le même principe visuel que Yearly. Les flèches de navigation entre les mois restent disponibles.

## Version 0.8.83

- Monthly : contraste renforcé entre les jours selon le nombre d’O individuels (1, 2, 3–4 et 5+).
- Monthly : ajout de flèches de navigation de part et d’autre des jours pour passer au mois précédent ou suivant, avec gestion automatique du changement d’année.

## Version 0.8.82

- Correctif visuel du podium : suppression de l’ombre extérieure qui donnait au portrait central doré l’apparence de deux liserés. Le contour doré simple est conservé.

## Version 0.8.81

- Correctif du portrait central du podium : le conteneur et l’image utilisent désormais les mêmes dimensions, évitant que la marche ne recouvre le bas du portrait.
- Le portrait de la première place est agrandi par rapport aux deux autres, avec adaptation sur mobile.

## Version 0.8.80

- Correctif du podium Yearly/Monthly : le nom du performer est désormais placé sous la marche, et non entre le portrait et la marche.
- Les marches occupent toute la largeur de leur colonne et sont rapprochées jusqu’à se toucher, sans grand espace horizontal.
- Les portraits, liserés et médailles sont conservés.

## Version 0.8.79

- Podium : portraits agrandis pour mieux mettre en valeur les performers.
- Podium : nom rapproché de la marche correspondante.
- Podium : score intégré dans la marche, sous le chiffre du classement.
- Podium : espacement horizontal entre les trois marches fortement réduit.

## Version 0.8.78

- Podium : alignement des trois bases sur une même ligne.
- Podium : suppression du caractère « # » et stylisation des chiffres de rang.
- Podium : portraits rectangulaires au format portrait, avec conservation des bordures métalliques et des médailles.

## Version 0.8.77

- Monthly : recentrage de l’ensemble agenda + podium dans la page.
- Monthly : cases du calendrier rendues carrées, avec adaptation sur les écrans plus étroits.

## Version 0.8.76

- Vue Monthly : agenda resserré en largeur pour une présentation plus proche du carré.
- Podium rapproché de l’agenda et aligné vers la gauche de sa colonne afin de supprimer l’espace vide excessif au milieu.
- Le classement complet reste affiché sous les deux éléments ; la disposition mobile conserve l’empilement vertical.

## Version 0.8.75

- Vue Monthly réorganisée : calendrier et podium affichés côte à côte sur grand écran, classement complet en dessous.
- Les jours comportant des O individuels affichent l’icône Individual O avec le nombre d’entrées.
- Les jours avec des entrées sont cliquables et ouvrent une fenêtre listant l’historique du jour (scènes et images, miniatures, titres, performeurs et dates).

## Version 0.8.74

- Vue Monthly : suppression du libellé de mois et d’année affiché à droite du nombre d’O individuels. Le sélecteur de période à gauche reste le seul affichage de la période.

## Version 0.8.73

- Interface : suppression des titres de section « Yearly » et « Monthly » sous les onglets. Les filtres de période restent disponibles.

## Version 0.8.72

- Suppression du dernier texte descriptif dans la vue des statistiques Yearly / Monthly : les deux vues ne comportent plus de description.

## Version 0.8.71

- Interface : renommage des onglets et titres « Yearly » et « Monthly » ; suppression des descriptions sous les titres.

## Version 0.8.70

- Interface : suppression des cadres des statistiques de la fiche performer. Les trois statistiques (O individuels, scènes et images) sont conservées et présentées sans tuiles, alignées et centrées.

## Version 0.8.69

- Suppression de la tuile « Mois actifs » dans la fiche détaillée du performer.
- Suppression du paragraphe explicatif du calcul des points.
- Suppression du compteur « 1 O » à droite des entrées de l’historique des O individuels dans la fiche détaillée. Les entrées et les données restent inchangées.

## Version 0.8.68

- Harmonisation visuelle du bouton de fermeture de la fiche performer : bouton rectangulaire arrondi, relief, dégradé et effets au survol assortis aux flèches de navigation. Il reste placé dans l’angle supérieur droit de la fenêtre.

## Version 0.8.67

- Navigation des fiches statistiques déplacée hors du conteneur défilant : les flèches restent fixes à l’écran pendant le défilement. Fenêtre élargie pour dégager les commandes sur les côtés, avec adaptation aux petits écrans.

## Version 0.8.66

- Amélioration visuelle de la navigation entre performers dans la fenêtre de statistiques : flèches positionnées sur les bords gauche et droit de la fenêtre, boutons arrondis et chevrons agrandis.

## Version 0.8.65

- Ajout de boutons fléchés dans la fiche détaillée des performers pour naviguer vers le performer précédent ou suivant dans le classement actif.

## Version 0.8.64

- Simplification de l’affichage du classement : le podium et la liste affichent désormais uniquement le score en points, sans le nombre d’O sur la période ni le total historique. Les détails restent disponibles dans la fenêtre du performer.

## Version 0.8.63

- Le bonus « Première fois sur une scène » est désormais pondéré en fonction du nombre total d’O individuels du performer : il reste plus élevé pour un performer ayant peu d’O au total et diminue progressivement avec son historique.
- La note du performer ne rapporte plus aucun point lorsqu’elle est absente ; aucune note neutre n’est appliquée.

## Version 0.8.62

- Simplification du barème des statistiques : chaque O individuel sur la période rapporte désormais un coefficient fixe de 20 points.
- Le bonus « Première fois sur une scène » passe de 1 à 10 points par scène concernée.
- Les autres coefficients secondaires sont conservés : 0,1 point par O individuel total, 0,1 point par point de note Stash sur 100, 0,1 point par scène distincte et 0,1 point pour le favori.
- Le poids du critère principal n’est plus recalculé dynamiquement ; l’explication affichée dans le détail du performer est mise à jour.

## Version 0.8.61

- Rééquilibrage du classement des statistiques : les O individuels sur la période restent le critère principal et conservent une priorité mathématique garantie.
- Renforcement des critères secondaires majeurs : première fois sur une scène (1 point par scène concernée), O individuels TOTAL (0,1 point par O historique) et note du performer (0,1 point par point sur 100).
- Réduction des critères secondaires mineurs : scènes distinctes (0,1 point par scène) et favori (0,1 point).
- Mise à jour de l’explication du calcul affichée dans la fenêtre de détail du performer.

## Version 0.8.60

- Ajustement du bonus de première fois sur une scène : 0,05 point par scène concernée, au même niveau unitaire que le critère O individuels TOTAL (toutes périodes).
- Le critère reste secondaire ; le nombre d'O individuels sur la période conserve sa nette priorité.

## Version 0.8.59

- Renforcement du critère principal : le score des O individuels sur la période est désormais calculé avec un poids égal à deux fois le plafond des critères secondaires, plus une marge, afin qu’il domine nettement le classement.
- Nouveau critère secondaire : bonus de 1 point pour le premier O jamais enregistré sur une scène. Les O ultérieurs sur cette scène ne rapportent pas ce bonus, même s’ils sont enregistrés dans une autre période.
- Les coefficients des critères secondaires existants sont conservés.

## Version 0.8.58

- Rééquilibrage du score : le nombre d’O individuels sur la période reste le critère principal et domine nettement le classement.
- Réduction des critères secondaires : 0,05 point par O individuel total toutes périodes confondues, 0,5 point par point de note sur 10 et 0,5 point par scène distincte.
- Le bonus favori reste fixé à 0,1 point. Le calcul du poids du critère principal garantit qu’un O supplémentaire sur la période reste prioritaire.

## Version 0.8.57

- Statistiques : poids de la note du performer Stash réduit de moitié dans le calcul du score.
- Suppression complète de la ligne « Temps de visionnage (informatif) » dans le détail du score du performer. Le watch time n’est plus calculé ni affiché dans cette fiche.

## Version 0.8.56

- Statistiques : le nombre d’O individuels sur la période sélectionnée reste le critère principal du classement.
- Ajout d’un compteur « O individuels TOTAL » calculé sur tout l’historique, toutes périodes, scènes et images confondues.
- Le total historique ajoute un bonus léger de 0,1 point par O. Ce bonus départage les égalités sans pouvoir dépasser le critère principal de la période.
- Affichage du total historique dans le classement, le podium et le détail du score du performer.

## Version 0.8.54

- Statistiques : le score global intègre désormais la note du performer Stash (sur 10, stockée sur 100) en complément du nombre d’O individuels.
- Hiérarchie du classement : nombre d’O individuels, note du performer, scènes distinctes, puis bonus favori.
- Le détail du score affiche séparément les points liés au volume d’O et à la note du performer. La moyenne des notes des scènes n’est plus utilisée comme note de classement.
- Un performer sans note Stash reçoit une valeur neutre de 6/10. Le watch time reste informatif et hors score.

## Version 0.8.53

- Refonte du score des statistiques : le temps de visionnage ne rapporte plus aucun point et n’influence plus le classement. Il reste visible dans la fiche performer à titre informatif.
- Nouveau classement hiérarchique identique pour les vues annuelle et mensuelle : nombre d’O individuels, nombre de scènes distinctes, note moyenne, puis statut favori. Les poids sont calculés pour garantir qu’un critère secondaire ne dépasse jamais le précédent.
- Suppression de l’estimation de points par événement, qui reposait en partie sur le watch time.

## Version 0.8.52

- Amélioration visuelle du podium des statistiques : portraits agrandis, podium resserré, marches plus hautes et couleurs plus vives, dans l’esprit de Stash+.

## Version 0.8.51

- Classements des statistiques : affichage initial limité aux 10 premiers performers, avec un bouton « Afficher les X performers » pour déplier la liste complète, puis possibilité de la réduire.
- Le comportement est identique dans « Performer of the Year » et « Monthly Breakdown » ; le podium reste visible indépendamment de la longueur du classement.

## Version 0.8.50

- Statistiques : remplacement du classement au simple nombre de O par le système de score pondéré de Stash+ (volume, qualité des scènes, temps de visionnage pondéré et bonus favori).
- Adaptation aux O individuels : chaque attribution individuelle compte pour le performer explicitement sélectionné ; les O sur images contribuent au volume sans inventer de note ni de durée de visionnage.
- Détail performer : ajout de la décomposition du score et d’une estimation des points par événement, sur le modèle de la fenêtre Stash+.

## Version 0.8.49

- Ajout des portraits des performers dans le podium et le classement des statistiques.
- Le clic sur un performer ouvre désormais une fenêtre de détails au lieu de rediriger vers sa fiche.
- La fenêtre présente le total d’O individuels attribués au performer, le nombre de scènes et d’images concernées, les mois actifs et la liste chronologique de ses entrées Individual O.
- Les entrées affichées sont filtrées exclusivement par `performer_ids`; chaque ligne correspond à une attribution pour ce performer. Aucun score ni compteur O natif Stash n’est utilisé.

## Version 0.8.48

- Ajout d’un onglet « Statistiques » dans l’historique global des O individuels, avec deux vues inspirées de Stash+ : « Performer of the Year » et « Monthly Breakdown ».
- Les classements et répartitions utilisent exclusivement les entrées Individual O des scènes et des images, jamais les compteurs ou historiques O natifs de Stash.
- Chaque entrée est comptée une fois pour chacun des performers explicitement sélectionnés dans son champ `performer_ids`. Une même entrée reste comptée une seule fois dans le total des O.
- Le classement annuel propose un podium et un classement complet ; la vue mensuelle propose un calendrier quotidien et le classement du mois sélectionné.

## Version 0.8.47\n\n- Aperçu des marqueurs en 16:9, avec affichage intégral (`object-fit: contain`) pour éviter toute découpe latérale. Les autres ratios sont affichés avec des bandes noires.\n- Largeur minimale des cartes portée à 280 px et largeur par défaut à 320 px ; plage du réglage étendue à 280–560 px pour obtenir une grille moins dense.\n\n## Version 0.8.46

- Ajustement des vignettes de l’historique : la zone d’aperçu adopte un ratio 3:2 afin d’afficher intégralement les marqueurs 1080x720 sans recadrage. La zone de texte est compactée et conserve une hauteur uniforme. L’onglet Images garde son affichage intégral.

## Version 0.8.45

- Correctif d’affichage : rétablit l’heure d’enregistrement de l’O individuel à côté de la date dans les vignettes des onglets Scènes et Images. La position du marqueur vidéo n’est pas affichée à cet endroit.

## Version 0.8.44

- Mise en ligne unique de la barre supérieure de l’historique : compteur à gauche, pagination centrée indépendamment, réglages à droite. Espacement vertical réduit au-dessus des vignettes.

## Version 0.8.43

- Ajustement de la couleur de fond des champs de recherche et du sélecteur « Résultats par page » : ils utilisent désormais exactement la même teinte bleu-gris que les boutons de pagination (`#2f424e`), y compris lorsqu’ils sont actifs.

## Version 0.8.42

- Harmonisation complète du panneau de recherche : son fond devient transparent pour reprendre exactement le fond de la page, les champs Performeur, Scène, dates et sélecteurs adoptent le thème sombre, et les bordures claires sont supprimées. Le focus conserve un contour bleu discret.

## Version 0.8.41

- Harmonisation visuelle des listes déroulantes de l’encart de recherche avec le thème sombre de Stash : fond bleu-gris, texte clair, bordure discrète et sélection bleue. La règle cible les filtres Année, Mois, Ordre et le sélecteur Résultats par page.

## Version 0.8.40

- Correctif ciblé sur l’onglet Images : les aperçus affichent désormais l’image entière avec `object-fit: contain` et un fond noir dans les espaces libres. L’onglet Scènes conserve le recadrage `cover` de la version 0.8.38.

## Version 0.8.38

- Uniformisation des vignettes de l’historique : hauteur identique pour toutes les cartes et zone d’aperçu fixe. Les images et vidéos de marqueurs sont recadrées avec `object-fit: cover`, sans déformation, indépendamment de leur ratio d’origine. Les textes longs sont limités pour préserver la hauteur commune.

## Version 0.8.37

- Correctif graphique : la pagination supérieure est centrée indépendamment des contrôles « Résultats par page » et « Taille des marqueurs », qui restent alignés à droite. La pagination inférieure conserve son centrage.

## Version 0.8.36

- Correctif de pagination : la fenêtre de saisie du numéro de page est positionnée en superposition sous le sélecteur, sans modifier la hauteur de la pagination ni décaler les vignettes. Elle se ferme désormais au clic extérieur ou avec Échap.

## Version 0.8.35

- Pagination de l’historique rapprochée du composant natif Stash : boutons première/précédente/suivante/dernière page, sélecteur déroulant des pages et saisie directe d’un numéro.

## 0.8.33

- Correctif graphique : force l’alignement à gauche du nom du performeur, de la date et du titre dans les cartes de résultats de l’historique global, sans affecter les autres pages.

## Version 0.8.32

- Correctif graphique : alignement systématique à gauche du nom du performeur, de la date et du titre dans les vignettes de l’historique global.

## Version 0.8.31

- Réorganisation des vignettes de l’historique : nom du performeur plus grand, date affichée en dessous, puis titre de la scène ou de l’image.
- Correction du débordement des titres : affichage sur deux lignes maximum avec troncature, sans élargir la vignette.

## Version 0.8.30

- Amélioration des cartes de l’historique : titres de scènes limités à trois lignes avec troncature, suppression de l’étiquette de marqueur et du timecode vidéo, affichage de la date seule avec une meilleure visibilité.

## Version 0.8.29

- Historique : le titre des scènes reste cliquable mais s’affiche en blanc. Les noms des performeurs deviennent des liens vers leurs fiches Stash.

## Version 0.8.28

- Ajustement graphique : le fond des cartes de résultats de l’historique des O individuels utilise désormais la même teinte que le panneau de recherche.

## Version 0.8.27

- Correctif de placement : déplacement du bouton « Actualiser » dans la dernière case du panneau de filtres de la page native « Historique O individuel », à côté de « Réinitialiser ». Suppression de son ancien emplacement au-dessus des onglets.

## Version 0.8.26

- Déplacement du bouton « Actualiser » dans le panneau de recherche, à côté de « Réinitialiser ». Son fonctionnement reste inchangé.

## Version 0.8.25

- Interface : suppression du titre « Historique des O individuels » et du texte descriptif en haut de la page d’historique. Le bouton « Actualiser » reste disponible.

## Version 0.8.24

- Correctif de l’intégration Advanced Marker Studio 0.6.16 : les associations de performeurs sont écrites dans `configuration.plugins.advanced-marker-studio.markerMeta`, qui est le stockage réellement utilisé par AMS.
- L’intégration ne s’exécute que si la configuration du plugin AMS existe déjà. Sans AMS, Individual O n’effectue aucune écriture de configuration AMS et continue normalement.
- Les paramètres AMS existants et les associations déjà présentes sont préservés.
- L’échec éventuel de l’intégration reste non bloquant pour l’enregistrement de l’O individuel.

## Version 0.8.23

- Lorsqu’un O individuel crée automatiquement un nouveau marqueur, les performeurs sélectionnés sont également ajoutés aux métadonnées de performeurs d’Advanced Marker Studio.
- Intégration facultative et sans dépendance : Individual O fonctionne de manière identique si Advanced Marker Studio n’est pas installé.
- L’association est non bloquante, préserve les métadonnées AMS existantes et ne modifie pas le marqueur natif Stash.
- Les marqueurs déjà existants sélectionnés manuellement ne sont pas modifiés.

## Version 0.8.22

- Correctif de fiabilité : une erreur temporaire lors du chargement d’une image indexée ne supprime plus son identifiant de l’index. Seule une mise à jour fondée sur un état effectivement lu peut modifier cet index.

## 0.8.16

- Suppression de la reconstruction automatique de l’index des images à l’ouverture de l’historique.
- L’historique des images utilise immédiatement l’index conservé côté serveur.
- Ajout d’une reconstruction manuelle, progressive (lots de 500 images) et interruptible depuis l’onglet Images.
- L’index précédent n’est remplacé qu’après une analyse complète réussie ; en cas d’erreur ou d’interruption, il reste intact.

## 0.8.15
- L’index des images est désormais reconstruit depuis les champs personnalisés réellement stockés dans Stash (une fois par session).
- L’index serveur devient la référence ; l’ancien index local n’est plus fusionné ni utilisé comme solution de repli.
- Une erreur temporaire de lecture d’image ne retire plus son identifiant de l’index.
- La reconstruction est annulée sans écriture si une page d’images ou un historique est illisible, afin de préserver l’index précédent.
- La sauvegarde et la relecture de l’index serveur sont vérifiées.

## 0.8.14
- Les écritures d’historique des scènes et des images sont sérialisées par entité dans l’instance du navigateur.
- Chaque sauvegarde est confirmée par Stash puis relue pour vérifier que le champ personnalisé contient exactement la valeur envoyée.
- En cas d’échec de confirmation ou de divergence à la relecture, le plugin signale une erreur au lieu d’annoncer une sauvegarde réussie.

## 0.8.13
- Protection des historiques : une erreur JSON ou un format invalide ne sera plus interprété comme un historique vide.
- Les chargements de scènes et d’images interrompent maintenant l’opération si l’historique est illisible, afin d’éviter tout écrasement silencieux.
- Les fonctions de sauvegarde refusent également les valeurs qui ne sont pas des tableaux.

## 0.8.12
- Refresh marker settings immediately before saving, so missing marker title/tag cannot bypass the confirmation dialog due to stale cached settings.
- When no marker is selected and marker creation cannot be configured, explicitly ask whether to save without a marker or cancel; saving without a marker captures the current video frame.

- Lorsque le titre du marqueur ou le tag principal est absent, la confirmation « Enregistrer sans marqueur » ou « Annuler » est maintenant affichée même si la proposition de création automatique est désactivée.
- When the marker title or primary tag is missing, the “Save without marker” / “Cancel” confirmation is now shown even if automatic marker creation is disabled.
## Version 0.8.10
- Lorsque aucun marqueur n'est sélectionné, l'enregistrement sans marqueur capture désormais toujours l'image vidéo actuelle, même si la proposition de création de marqueur est désactivée.
- Si la proposition est activée mais que le titre du marqueur ou son tag principal n'est pas configuré, le plugin propose tout de même « Enregistrer sans marqueur » ou « Annuler » ; la création de marqueur n'est proposée que lorsque les deux paramètres sont renseignés.

## Version 0.8.8
- When saving an Individual O using “Save without marker”, captures the current video frame and displays it in history thumbnails.

Version 0.8.7
- Corrige la détection de l’onglet Individual O des scènes sans dépendre du libellé traduit.
- Restaure l’affichage du bouton en français et en anglais et traduit son intitulé.

Version 0.8.5
- Amélioration des traductions anglaises de l’interface.

Version 0.8.4
- Renforce la gestion du compteur Individual O sur les fiches performeurs : invalidation des rendus asynchrones obsolètes et suppression de toutes les insertions en double.
- Aucun changement aux données, aux compteurs natifs Stash ou aux autres fonctionnalités.

Version 0.8.1
- Les trois options suivantes sont activées par défaut lors de la première installation : proposition de création de marqueur, synchronisation du O classique des images et synchronisation du O classique des scènes.
- Les choix déjà enregistrés par l’utilisateur (y compris les options désactivées) sont conservés lors des mises à jour.

Version 0.8.0
- Suppression du paramètre redondant « Titre des marqueurs à afficher » : le titre de recherche des marqueurs existants est désormais automatiquement identique au « Titre du marqueur créé automatiquement ».
- Il ne reste que deux paramètres à renseigner : le titre du marqueur et son étiquette principale.
- Les données existantes, marqueurs et associations ne sont pas modifiés.

Version 0.7.115
- Remplace les confirmations de suppression et le choix de création de marqueur Splooge par des fenêtres modales intégrées au thème Stash.
- Le choix de marqueur propose explicitement : créer le marqueur et l’O, enregistrer sans marqueur, ou annuler.
- Les opérations et la logique de stockage restent inchangées.

Version 0.7.98
- Actualisation en direct du compteur O natif sur les cartes des performeurs après la création automatique d’un O classique.

Version 0.7.95

- Après la création automatique de l’O classique, met à jour le cache Apollo de la scène (o_counter et o_history) pour actualiser immédiatement le compteur natif et son historique, sans recharger la page.
- Compatible avec l’architecture de Stash v0.31.1 : utilise le client Apollo fourni par le contexte React de l’onglet Individual O.
- La logique de création automatique de l’O classique et les autres fonctionnalités restent basées sur la version 0.7.90.

Version 0.7.90

- Lors de l’enregistrement d’un O individuel sur une scène avec « Maintenant (date et heure actuelles) », crée également un O classique natif Stash.
- L’événement natif reçoit exactement le même timestamp que l’entrée Individual O.
- La réutilisation d’un O classique existant ou toute date personnalisée ne déclenche pas de création supplémentaire.
- Si la création native échoue après l’enregistrement individuel, le plugin signale explicitement l’échec partiel.

Version 0.7.89\n\n- Historique des images : affichage intégral des images sans recadrage, en conservant leur ratio d’origine. Hauteur maximale d’affichage : 520 px.\n\nVersion 0.7.88

Optimisation du tri des performers : les O des images sont comptabilisés à partir de l’index local des images, sans parcourir toute la bibliothèque.

Version 0.7.86
- Index local des images avec O individuels : l’onglet Images ne parcourt plus toute la bibliothèque.
- L’index est alimenté à l’ouverture d’une image annotée et lors de l’enregistrement/suppression d’un O.

VERSION 0.7.85 — HISTORIQUES SCÈNES / IMAGES SÉPARÉS
- Deux onglets distincts dans l’historique global : Scènes et Images.
- L’onglet Scènes conserve la collecte et le traitement de la 0.7.84 sans requête d’images.
- L’onglet Images lance une recherche dédiée, limitée aux images, uniquement à son ouverture.
- Filtres performer, titre, année, mois et dates disponibles dans chaque onglet.
- Modification et suppression des O d’images depuis l’onglet Images.

Version 0.7.84

Réintégration isolée des O d’images dans les compteurs et l’historique des fiches performers. Les recherches d’images restent exclues de l’historique global et du tri des markers.


Version du plugin : 0.7.84

Correctif 0.7.84 : les O des images sont de nouveau inclus dans le compteur et l’historique des fiches performers, ainsi que dans leur tri. Ces requêtes sont isolées : elles ne sont pas utilisées par l’historique global ni par le tri des markers. En cas d’erreur GraphQL sur les images, les compteurs basés sur les scènes continuent de fonctionner.

Correctif 0.7.82 : les chargements simultanés de l’historique global partagent désormais la même promesse. Les recherches de marqueurs attendent la collecte complète au lieu de recevoir une liste vide lorsqu’un autre écran charge déjà l’historique.

Version du plugin : 0.7.76

Version du plugin : 0.7.72
Version 0.7.10

WHAT IT DOES
- Adds an "Enregistrer un O individuel" action inside the left scene-details panel, immediately below the performer cards (not floating over the video).
- Lets you assign one recorded O to one or several performers from that scene.
- Stores date, scene association, and performer IDs in the scene custom field individual_o_history_v1.
- Shows and allows deleting records for the current scene.
- Adds a separate "O individuels" counter to performer detail pages.
- Adds the individual O count beside the native O counter on performer wall cards.
- The wall-card count is clickable and opens the individual history.
- Clicking the performer counter opens the individual history with dates and links to the scenes.
- The native Stash O counter remains separate from individual attribution counts. In the “Maintenant” mode, the plugin also creates a native classic O and updates its scene cache.

INSTALLATION / UPDATE
1. Keep your Stash backup.
2. Close Stash only if you prefer; it is not required for replacing plugin files.
3. Replace the existing IndividualO plugin folder contents with these files.
4. In Stash, open Settings > Plugins and click Reload Plugins.
5. Open a performer page to see the separate counter; open a scene page to record O entries.

DATA STORAGE
The history is stored per scene in Stash's own database through sceneUpdate(custom_fields.partial).
The performer total is calculated by reading all scenes associated with that performer and summing only entries that include their performer ID. Wall-card totals reuse a short-lived in-memory cache to limit repeated GraphQL requests.

NOTES
- Native Stash O counters remain distinct from Individual O counts; the automatic “Maintenant” mode creates a corresponding native O.
- The profile counter requires GraphQL scene filtering and scene custom_fields support.
- The plugin has been syntax-checked but cannot be tested against your live Stash instance from here.


Version 0.3.1: restores the performer profile counter to the native quality-group row; uses a distinct individual O pill on performer cards, positioned immediately after the native O counter when present. Creates a card count row when Stash omits it because all native counters are zero.


Version 0.4.1: moves the scene action from the bottom-right floating position into the left scene-details panel, directly after the performer-card row. The existing individual O history and counters are unchanged.

Version 0.4.1: removes the small “i” marker from all individual O button and counter symbols; the symbol is now simply “O”.


Version 0.5.0: the scene history now lets you edit the local date and time of each individual O entry. The edit preserves the entry ID, scene, and assigned performers; the updated ISO timestamp is saved in the scene custom field and performer-card caches are invalidated.


VERSION 0.6.0 — POSITION DANS LA VIDÉO
- La position du lecteur est capturée au moment où la fenêtre de gestion s'ouvre (mode A).
- Chaque nouvel O enregistre cette position en secondes, indépendamment de la date/heure d'enregistrement.
- L'historique affiche un bouton de timestamp permettant de repositionner le lecteur sur cette scène.
- La modification d'une entrée permet aussi de corriger le timestamp (MM:SS ou HH:MM:SS).
- Les anciennes entrées sans timestamp restent compatibles et continuent de s'afficher normalement.


VERSION 0.7.1 — ASSOCIATION AU MARQUEUR SPLOOGE
- Lors de l'enregistrement d'un O individuel, le plugin recherche dans les marqueurs de la scène un marqueur dont le titre est exactement « Splooge » (sans tenir compte de la casse ni des espaces en début/fin).
- L'association est faite si le marqueur se trouve à 2 secondes ou moins du timestamp capturé à l'ouverture de la fenêtre. Si plusieurs marqueurs correspondent, le plus proche est retenu.
- L'identifiant du marqueur, son titre et sa position sont conservés dans l'entrée Individual O. Le marqueur Stash existant n'est ni modifié ni créé.
- L'historique affiche un badge « Marqueur Splooge » cliquable pour revenir à la position exacte du marqueur.
- Si aucun marqueur correspondant n'existe, l'O est tout de même enregistré et le plugin l'indique clairement.
- Si le timestamp d'un O est modifié, l'association est recalculée. Les anciennes entrées restent compatibles.


Version 0.7.1
- Le bouton de timestamp utilise désormais l'API Video.js de Stash pour synchroniser correctement la timeline et les marqueurs.
- Le lien textuel « Marqueur Splooge » a été retiré de l'historique. L'association reste stockée en interne.
- Un badge O avec le nombre d'attributions individuelles apparaît à côté du marqueur Splooge dans le panneau des marqueurs de la scène.


VERSION 0.7.2 — COMPTEUR SUR LA TIMELINE
- Le compteur O individuel reste affiché à côté du titre du marqueur Splooge dans le panneau latéral.
- Un second compteur O est maintenant affiché directement au-dessus du repère correspondant dans la barre de progression Video.js.
- Le repère est identifié par sa position réelle sur la timeline, et non par son ordre dans le DOM.
- Le badge ne capte aucun clic : le comportement natif du marqueur et du lecteur reste inchangé.
- Le compteur est masqué lorsqu'aucune attribution individuelle n'est associée au marqueur.


VERSION 0.7.3 — COMPTEUR SUR L'APERÇU VIDÉO DU MARQUEUR
- Retire complètement le compteur de la barre de progression Video.js.
- Conserve le compteur à côté du titre Splooge dans le panneau latéral.
- Affiche le compteur en surimpression en bas à droite de l'aperçu vidéo/image du marqueur Splooge correspondant.
- Le média est identifié par l'URL Stash /scene/{sceneId}/scene_marker/{markerId}/stream (ou preview/screenshot), puis vérifié contre le titre du marqueur et les attributions Individual O.
- Le badge ne capte pas les clics et ne modifie pas le lecteur ni le marqueur natif.


VERSION 0.7.10
- Fixes global marker page detection for Stash route /scenes/markers.
- Based on the stable 0.7.4 plugin files; no other behavior changed.


VERSION 0.7.11
- Adds marker counter scanning on tag marker pages (/tags/{id}/markers).
- Retains the global marker page support from 0.7.10.
- Based on 0.7.10; no other plugin behavior changed.


VERSION 0.7.12
- Adds a selector to reuse a scene's native Stash O-history date/time for an individual O.
- The same native O event can be selected for multiple individual performer attributions.
- If no native O event is selected, the current date/time remains the default.
- The captured video timestamp and Splooge marker association behavior are unchanged.


VERSION 0.7.14
- Adds scene Individual O history directly below Stash's native .o-history sidebar block.
- Uses the exact .o-history DOM structure observed in Stash v0.31.1.
- Shows date/time, assigned performers, and clickable video timestamps when available.
- Refreshes after adding, editing, or deleting an individual O.
- Based on stable 0.7.12; native O history remains untouched.


VERSION 0.7.15
- Moves the Individual O history above Stash's reading history (.play-history).
- Keeps the native O history and all 0.7.14 behavior unchanged.


VERSION 0.7.16 — HISTORIQUE GLOBAL
- Ajoute une entrée « Historique O individuel » dans la navigation Stash.
- Ouvre une vue dédiée en plein écran, sans remplacer ni manipuler les composants React de Stash.
- Parcourt la bibliothèque par pages GraphQL de 100 scènes et rassemble les entrées enregistrées dans le champ custom individuel.
- Filtres : performeur, titre de scène, année, mois et intervalle de dates ; tri chronologique ascendant ou descendant.
- Affiche le total filtré, le timestamp vidéo et le marqueur Splooge associé lorsqu'il existe.
- Permet de modifier la date/heure et le timestamp, ou de supprimer une entrée. Les données restent enregistrées dans le custom field de la scène d'origine.
- Les fonctions existantes de la version 0.7.15 sont conservées.


VERSION 0.7.17 — INTÉGRATION NATIVE STASH
- Remplace la fenêtre plein écran par une route React enregistrée via PluginApi.register.route.
- La page est rendue dans le shell natif Stash (navigation, thème et mise en page habituels).
- Les résultats affichent la vignette du marqueur associé via /scene/{sceneId}/scene_marker/{markerId}/stream.
- Les filtres, le tri, l'actualisation et les actions de modification/suppression sont conservés.
- L'entrée de navigation pointe vers /plugin/individual-o/history.


VERSION 0.7.18 — CORRECTION DE NAVIGATION
- Le lien de navigation intercepte le clic et effectue une navigation côté client via l'historique du navigateur.
- Évite le rechargement HTTP direct de /plugin/individual-o/history, qui n'est pas servi comme une page autonome par Stash.
- Pour ouvrir la page, utiliser le lien depuis la navigation Stash ; un rechargement direct de l'URL peut rester non pris en charge par le serveur.


VERSION 0.7.19 — VIGNETTES DES MARQUEURS
- Corrige la source de la vignette : utilise l'endpoint statique /screenshot du marqueur associé à l'entrée O.
- La version précédente utilisait /stream, qui renvoie un flux vidéo et ne peut pas être affiché dans une balise image.
- Si aucune capture du marqueur n'est disponible, affiche un emplacement explicite « Miniature indisponible ».
- La vignette est liée au marker_id enregistré avec l'O individuel, pas à la miniature générale de la scène.


VERSION 0.7.20 — VIGNETTES DANS LES HISTORIQUES LOCAUX
- Ajoute la vignette du marqueur lié à chaque O dans l'historique de la barre latérale du visualiseur de scène.
- Ajoute la même vignette dans la liste de l'historique de la fenêtre « Gestion des O ».
- Réutilise l'identifiant marker_id stocké sur l'entrée individuelle et l'endpoint screenshot du marqueur.
- Les entrées sans marqueur associé conservent une présentation sans vignette.


VERSION 0.7.21 — TAILLE DES VIGNETTES ET TYPOGRAPHIE
- Augmente les vignettes des marqueurs dans l'historique de la barre latérale à 124 × 70 px (108 × 61 px sur petits écrans).
- Augmente la typographie des dates à 14 px et des performeurs à 13 px.
- Agrandit légèrement les boutons de timestamp.
- Aligne la taille du texte de cet historique sur celle de l'historique de lecture natif de Stash.


VERSION 0.7.24 — ONGLET O INDIVIDUEL NATIF
- Repart de la base stable 0.7.21.
- Ajoute l'onglet dans ScenePage.Tabs et son panneau dans ScenePage.TabContent via patch.before.
- Les enfants React existants sont conservés et étendus via props.children.
- Le panneau reste dans l'arbre React de Stash; aucun déplacement DOM ni modification de route.
- L'historique de lecture natif reste dans son onglet.


VERSION 0.7.25 — ONGLET SANS COMPTEUR
- Retire le badge numérique à côté du titre « O individuel ».
- Aucun changement au contenu ou au fonctionnement de l'onglet.


VERSION 0.7.26 — MINIATURES PLUS GRANDES
- Agrandit les miniatures des marqueurs dans l'onglet O individuel du visualiseur de scène à 150 × 84 px.
- Format réduit à 120 × 68 px sur les écrans étroits.
- Aucun changement fonctionnel.


VERSION 0.7.27 — MINIATURES AGRANDIES ET CLIQUABLES
- Miniatures de l'onglet O individuel portées à 170 × 96 px (contre 124 × 70 px dans la version précédente).
- Format réduit à 140 × 79 px sur les écrans étroits.
- Clic sur une miniature : repositionnement du lecteur sur le temps du marqueur associé (marker_seconds, avec timestamp en repli).
- Les boutons timestamp existants restent inchangés.


VERSION 0.7.28 — BADGES DE MARQUEURS SANS PRÉFIXE
- Retire le préfixe « O » des badges de comptage des marqueurs.
- Affiche uniquement le chiffre sur les vignettes de marqueurs et dans le panneau des marqueurs.
- Les compteurs de sections et les libellés de profil ne sont pas modifiés.


VERSION 0.7.30 — AUTOCOMPLÉTION DU FILTRE PERFORMEUR
- La recherche de performeur dans l'historique global propose une liste de suggestions Stash après deux caractères.
- Chaque suggestion affiche la miniature et le nom du performeur.
- La sélection filtre les entrées sur l'identifiant exact du performeur.
- Le champ reste utilisable en recherche textuelle libre si aucune suggestion n'est sélectionnée.


VERSION 0.7.32 — AUTOCOMPLÉTION DANS LA PAGE REACT
- Le champ de recherche de performeur de la vraie route Stash utilise maintenant findPerformers.
- Suggestions avec miniatures et noms après deux caractères.
- Sélection exacte par identifiant de performeur.


VERSION 0.7.33 — MENU DE SUGGESTIONS AGRANDI
- Le menu d'autocomplétion peut maintenant dépasser du panneau de filtres sans être coupé.
- Hauteur maximale portée à 60vh (520 px), avec défilement interne si nécessaire.


VERSION 0.7.34 — MENU D’AUTOCOMPLÉTION NON TRONQUÉ
- Le menu des performeurs est positionné par rapport à la fenêtre du navigateur, et non au panneau de filtres.
- Il peut donc dépasser la limite du panneau sans être coupé par les conteneurs Stash.


VERSION 0.7.35 — AUTOCOMPLÉTION DES SCÈNES
- Suggestions de scènes dès deux caractères, avec miniature, titre et identifiant.
- Sélection d'une scène exacte pour filtrer les entrées de son historique.
- Menu positionné dans la fenêtre du navigateur afin d'éviter le rognage par les conteneurs Stash.


VERSION 0.7.36 — FERMETURE DES LISTES DE SUGGESTIONS
- Les listes de performeurs et de scènes se ferment lorsque le champ perd le focus (clic ailleurs).
- La sélection d'une suggestion reste fonctionnelle : le clic sur une suggestion conserve le focus jusqu'à son traitement.
- La touche Échap ferme également les listes.


VERSION 0.7.37 — NAVIGATION DE L’HISTORIQUE GLOBAL
- Le lien du menu utilise une URL d’entrée compatible avec l’ouverture dans un nouvel onglet.
- L’application charge d’abord Stash, puis rejoint la route interne de l’historique individuel.
- Le lien cloné ne récupère plus l’état actif/focus du lien de navigation d’origine.


VERSION 0.7.38 — GRILLE ET PAGINATION DE L’HISTORIQUE GLOBAL
- Résultats en grille responsive, de gauche à droite puis sur les lignes suivantes, comme les cartes de scènes de Stash.
- Pagination avec choix de 10, 20 ou 50 résultats par page, ou un nombre personnalisé (1 à 500).
- Retour automatique à la première page lorsque les filtres ou le tri changent.
- Les vignettes restent celles des marqueurs associés et ouvrent la scène au timecode enregistré.


VERSION 0.7.39 — MÉMORISATION DE LA PAGINATION
- Le choix du nombre de résultats par page (10, 20, 50 ou personnalisé) et la valeur personnalisée sont conservés dans le stockage local du navigateur.
- Le réglage est restauré lorsque la page Historique O individuel est rouverte, y compris après navigation dans Stash ou rechargement.


VERSION 0.7.44 — BARRE DE COMMANDES ALIGNÉE
La pagination supérieure, le curseur de taille des marqueurs et le réglage du nombre de résultats sont regroupés sur une seule ligne. La pagination inférieure est conservée.

VERSION 0.7.43 — DOUBLE NAVIGATION DES PAGES
La navigation des pages est désormais affichée au-dessus et au-dessous des résultats. Les deux commandes pilotent la même page courante.

VERSION 0.7.42 — DIMENSION DES CARTES RÉGLABLE
Ajout d’un curseur pour régler la largeur des cartes de marqueurs de 180 à 500 px. Le réglage est mémorisé localement et restauré lors du retour sur la page.

VERSION 0.7.41 — APERÇUS AUTOMATIQUES DES MARQUEURS
Les aperçus vidéo des marqueurs associés se lancent automatiquement, sans survol. Lecture muette et en boucle ; la miniature fixe reste utilisée si le flux vidéo ne peut pas être lu.

VERSION 0.7.40 — APERÇUS DYNAMIQUES DES MARQUEURS
- Les cartes de l'historique utilisent le flux vidéo d'aperçu du marqueur Stash au survol de la miniature.
- Lecture muette, en boucle et uniquement au survol ; arrêt et retour au début lorsque le pointeur quitte la miniature.
- La capture fixe reste affichée comme poster et sert de solution de repli si l'aperçu vidéo du marqueur n'est pas disponible ou n'a pas été généré.


VERSION 0.7.63 — TRI NATIF « O INDIVIDUELS »
- Ajoute une seule option « O individuels » au menu de tri natif des performeurs.
- Réutilise le bouton natif de direction ASC/DESC et conserve les cartes, filtres et la pagination Stash.
- Calcule le classement global à partir des entrées Individual O stockées dans les custom fields des scènes. Chaque attribution à un performeur compte pour une entrée.
- Applique le classement avant la pagination : les résultats sont cohérents sur l'ensemble de la bibliothèque, et pas uniquement sur la page affichée.
- Le chargement global est paginé par lots de 100 performeurs, avec une concurrence limitée à cinq requêtes. Les résultats sont mis en cache en mémoire pendant 60 secondes et invalidés lors de l'enregistrement d'un historique Individual O.
- Les autres critères de tri natifs ne sont pas modifiés.


VERSION 0.7.76 — O INDIVIDUELS SUR LES IMAGES

- Ajout d’une commande O individuel sur les pages d’images, avec une fenêtre de gestion reprenant l’interface des scènes.
- Historique propre à chaque image, stocké dans son champ personnalisé individual_o_history_v1.
- Les O d’images sont agrégés avec ceux des scènes dans le compteur des performeurs et dans le tri « O individuels ».
- Les historiques des performeurs et l’historique global incluent désormais les images et leurs miniatures.
- Modification et suppression des entrées d’image depuis la fenêtre de gestion et l’historique global.
- Les données et associations des scènes restent stockées séparément ; les marqueurs Splooge ne concernent pas les images.

Version 0.7.107: reduces the weight of individual O counter numerals to match the lighter typography of Stash native O counters.


## 0.8.17

- Protège `individual_o_history_v1` lors des modifications d'une scène depuis l'interface Stash : avant une mutation `sceneUpdate` qui transmet `custom_fields`, le plugin relit la valeur persistée et la réinjecte dans `full` ou `partial` afin qu'un état React obsolète ne puisse pas écraser l'historique.
- Si la lecture de protection échoue, la modification de scène est bloquée avec un message explicite plutôt que de risquer la perte des historiques.


## Version 0.8.94
- Added performer reassignment when editing an existing Individual O entry from a scene or image.
- Performer counters and history caches are refreshed for both the previous and newly selected performers after saving.


## Version 0.8.95
- The “Performeurs concernés” KPI on the global Individual O history statistics page is now clickable.
- Opens a dedicated performer directory sorted by current Stash rating (highest first), with exact /5 rating and five-star visualization.
- The list initially renders 30 performers and appends another 30 as the user scrolls near the bottom.
- Each performer row links directly to the Stash performer page.


## Version 0.8.96
- Removed the “Voir la liste” hint from the clickable “Performeurs concernés” KPI.
- Simplified the concerned-performers modal footer to show only the progressive count (for example, 30 / 720).


## Version 0.8.97
- Removed the podium performer-name underline hover effect.
- Added a subtle scale-up hover/focus effect to the full clickable podium item (performer thumbnail and podium block together).
- Reduced spacing between the three podium items to 5px.


## Version 0.8.98
- Fixed the first-place podium hover transform so the gold podium scales while preserving its raised position.
- Increased the visible spacing between podiums: 12px flex gap plus 5px inset on each colored podium block.


## Version 0.8.99
- Adjusted podium spacing to a small 8px flex gap.
- Added a 4px inset on both sides of each colored podium block, ensuring a visible narrow separation even if Stash global button/layout styles override flex gaps.


## Version 0.9.00
- Preserved the narrow visual gap between podium blocks while rounding the clipping inset, restoring the upper-left and upper-right rounded corners.


## Version 0.9.01
- Corrected the distinct-entity score in performer statistics: each distinct scene and each distinct image now contributes 0.1 point.
- Image counting is deduplicated by image ID, so multiple individual O entries on the same image do not inflate the distinct-image count.
- The “Scènes distinctes” row continues to display scenes and images separately, while its points total includes both.
- The ranking tie-breaker now considers the combined number of distinct scenes and images.


## Version 0.9.02
- Made all four statistics KPI cards clickable. The total opens the complete individual O history; the scene and image cards open their respective filtered histories; the performer card retains its Stash-rating-sorted directory.
- History dialogs are sorted newest-first, show the scene/image thumbnail, title, timestamp, and associated performer names, and load 30 additional entries as the user scrolls.
- Renamed the “Statistiques” tab to “Palmarès”.


## Version 0.9.03
- Restyled the main Scènes / Images / Palmarès navigation to match the Yearly / Monthly underline tabs, removing the boxed Bootstrap hover/active appearance.
- Added compact icons: 🎬 Scènes, 🖼️ Images, 🏆 Palmarès.


## Version 0.9.04
- Changed the Yearly tab icon to a medal (🏅).
- Fixed dynamic marker/video previews freezing when returning from Palmarès to Scènes: the preview activation observer now reinitializes when the active tab changes, even when the displayed page entries are unchanged.


## Version 0.9.05
- Added an All Time ranking tab aggregating every Individual O entry across all years and months, with a total O count, podium, and expandable performer ranking.
- Performer detail/history navigation follows the selected scope, so opening a performer from All Time shows their full Individual O history and adjacent performers in the All Time ranking.
- Added a silver/blue medal icon with a subtle animated sparkle for All Time.


## Version 0.9.06
- Replaced the All Time emoji medal with a custom CSS-drawn silver/ice-blue medal, including ribbon tails, a metallic circular center, and a subtle animated sparkle.


## Version 0.9.07
- All Time now uses the same medal glyph as Yearly, recolored with a static silver/ice-blue metallic finish and a fixed sparkle. Removed all animation from the All Time icon.


## Version 0.9.08
- Reordered the ranking tabs to Monthly, Yearly, All Time.
- Monthly is now selected by default when opening the Palmarès page.


## Version 0.9.09
- Widened the Palmarès ranking and podium to use more of the available page width.
- Increased podium portrait sizes and ranking row/avatar sizes, with responsive sizing on narrow screens.
- Added each performer's Individual O count after their points total in the ranking.


## Version 0.9.10
- Reduced the overall podium width to 840px and capped each podium block at 270px.
- Tightened the gap between the gold, silver, and bronze podiums to 8px (4px on narrow screens).
- Kept the enlarged performer portraits and the wider ranking list unchanged.


## Version 0.9.11
- Centered the Monthly calendar-plus-podium overview in the same 1,220px container as the ranking below.
- Kept the calendar and podium side by side on wide screens, with responsive stacking on narrower screens.
- Centered the podium within its grid column without changing its portrait or podium-block sizing.


## Version 0.9.12
- Moved the Monthly calendar into its own full-width section directly below the month/year selectors.
- Placed the Monthly podium below the calendar, no longer beside it.
- The podium and ranking now use the same centered layout as Yearly and All Time.


## Version 0.9.15
- Left-aligned the Monthly calendar directly below the month/year selectors.
- Kept the calendar at its intended compact width instead of centering it in the page.
- Explicitly centered the Monthly podium and ranking independently, matching the Yearly and All Time layout.


## Version 0.9.16

- Monthly: séparation structurelle de l’agenda et du podium. Le calendrier reste ancré sous les sélecteurs de dates, tandis que le podium est centré indépendamment à une position verticale fixe.
- Le changement de mois ne déplace plus le podium sur desktop ; le calendrier conserve une grille de six semaines. Sur les écrans plus étroits, les deux blocs repassent en disposition verticale adaptée.
- Les vues Yearly et All Time, les calculs de points et le classement ne sont pas modifiés.
