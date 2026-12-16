# Tableaux de bord

Ce que l’utilisateur peut faire avec les tableaux de bord et leurs graphiques : onglets de tableaux, graphiques sur les tâches, la facturation, la trésorerie et les budgets, jeux de données et comparaisons, exports. Sources : `apps/web/src/features/dashboards/**`, `apps/api/src/services/dashboards/**`. Règles : [Règles des tableaux de bord](../../business-rules/resources/dashboards.md) ; code : [Code web des tableaux de bord](../../web/features/resources/dashboards.md).

## Où se trouvent les tableaux de bord

| Endroit                                                    | Route                               | Portée des données                                                                                                                                                                                        |
| ---------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page « Tableaux de bord » (menu « Ressources »)            | `/dashboards`                       | Tableaux généraux : toutes les tâches, tous les documents, tous les mouvements. Titre des exports : « Tous les projets ».                                                                                 |
| Onglet « Vue d’ensemble » d’un projet, sous la description | `/projects/:id` (onglet `overview`) | Tableaux du projet : seules les tâches du projet **et de ses sous-projets** comptent ; pour la facturation et la trésorerie, seuls les documents et mouvements rattachés au projet ou à ses sous-projets. |
| Onglet « Tableau de bord » de la page Trésorerie, sous les chiffres clés et l’évolution du solde | `/treasury` (onglet `dashboard`) | Tableaux de la trésorerie : graphiques de trésorerie et de budgets seulement, tous les mouvements. Titre des exports : « Trésorerie ». Voir [Trésorerie](../finances/treasury.md#tableau-de-bord). |
| Onglet « Tableau de bord » de la page Facturation, sous les chiffres clés | `/accounting` (onglet `dashboard`, PRO) | Tableaux de la facturation : graphiques de facturation seulement, tous les documents. Titre des exports : « Facturation ». Voir [Facturation](../finances/accounting.md#tableau-de-bord). |

Tous ces endroits affichent le même composant (`DashboardBoard`) ; seule la portée change. Les tableaux généraux, ceux de chaque projet, ceux de la trésorerie et ceux de la facturation sont des listes distinctes : la page « Tableaux de bord » ne montre pas ceux de la trésorerie ni de la facturation.

## Onglets de tableaux

Chaque tableau de bord est un onglet. L’onglet ouvert est gardé dans l’adresse (`?dashboard=<id>`) ; sans paramètre, c’est le premier.

- **Créer** : bouton « + » des onglets ou « Nouveau tableau de bord » (état vide). Formulaire de libellé (« Nouveau tableau de bord », placeholder « KPI, Sprint, Mensuel… ») ; le premier tableau d’une portée propose « KPI » par défaut. Le tableau créé est ouvert.
- **Renommer** : menu de l’onglet, « Renommer » (« Renommer le tableau de bord »). Absent sur un tableau archivé.
- **Réordonner** : glisser-déposer des onglets (ou depuis leur menu). Un tableau archivé ne bouge pas (notification « Élément archivé : restaurez-le pour le modifier. »).
- **Archiver / restaurer** : menu de l’onglet. Un tableau archivé est masqué tant que « Afficher les archivés » n’est pas activé ; il porte le badge archivé, une bannière « Tableau de bord archivé : restaurez-le pour le modifier. » et ses graphiques sont en lecture seule (seuls les exports restent).
- **Projet archivé** : ses tableaux sont en lecture seule avec lui : ni « Nouveau tableau de bord » (ni le « + » des onglets), ni « Renommer », « Archiver » / « Restaurer » ou « Supprimer » dans le menu d’un onglet, ni « Nouveau graphique » ; ses graphiques n’ont que leurs exports.
- **Supprimer** : menu de l’onglet, après confirmation « Supprimer le tableau de bord » : « « X » et ses N graphiques seront supprimés définitivement. Les données affichées ne sont pas modifiées. » Notification « Tableau de bord supprimé. »

État vide (aucun tableau visible), avec l’interrupteur « Afficher les archivés » et « Nouveau tableau de bord » :

- général et projets : « Aucun tableau de bord. Créez-en un pour suivre vos indicateurs : tâches fermées par semaine, vélocité par sprint, burndown, charge par assigné… » ;
- trésorerie : « Aucun tableau de bord. Créez-en un pour suivre votre trésorerie : entrées et sorties par mois, dépenses par catégorie, solde… » ;
- facturation : « Aucun tableau de bord. Créez-en un pour suivre votre facturation : chiffre d’affaires par mois, par client, reste dû… ».

## Barre d’actions du tableau ouvert

- « Afficher les archivés » (interrupteur, visible quand il y a des archivés).
- « Exporter en PDF » : tous les graphiques du tableau dans un PDF A4 paysage, un graphique par page (désactivé sans graphique).
- « Nouveau graphique » (désactivé sur un tableau archivé), menu de source : « Tâches », « Facturation (devis, factures…) » (pas dans un espace PERSO), « Trésorerie », « Budgets ». Sur un tableau de la trésorerie : « Trésorerie », « Budgets », puis, sous « Graphiques proposés », « Budget et réel » (pleine largeur : pour chaque sens, barres « Budget · Entrées » et « Budget · Sorties », barres « Réel · Entrées » et « Réel · Sorties » avec « Prévu » empilé dessus, courbes « Écart · Entrées » et « Écart · Sorties » (réel + prévu − budget, de ce que montrent les barres), chaque mois de l’année en cours) : l’éditeur s’ouvre réglé ainsi, le graphique n’est ajouté qu’avec « Ajouter le graphique ». Sur un tableau de la facturation, un simple bouton : le graphique prend la source du tableau.

## Grille de graphiques

- Deux colonnes sur grand écran, une sur petit. Un graphique est en demi-largeur ou en « Pleine largeur ».
- Chaque carte : poignée de déplacement, titre, sous-titre décrivant le graphique (ex. « Tâches · Nombre · par date de création · par semaine, 3 derniers mois ») suivi du nombre d’éléments comptés (« 12 tâches », « 4 documents », « 30 mouvements », « 12 budgets » (les budgets de chaque mois), ou « points » pour un solde), puis le dessin (hauteur 288 px).
- Réordonner : glisser-déposer par la poignée (ou clavier), ou les entrées de déplacement du menu.
- Sur un axe de dates, et pour la trésorerie et les budgets sur tout axe, la période du graphique se déplace depuis sa carte (voir [Période d’un graphique](#période-dun-graphique)).
- État vide du tableau : « Ce tableau de bord n’a pas encore de graphique. »
- Graphique sans donnée : « Aucune donnée ne correspond à ce graphique. » (burndown sans sprint : « Choisissez le sprint suivi. »).
- Squelette pendant le chargement ; erreur de chargement en alerte.

### Menu « … » d’un graphique

| Action                                      | Effet                                                                                                                                       |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| « Modifier »                                | Ouvre l’éditeur dans le panneau latéral (« Modifier le graphique »).                                                                        |
| « Renommer »                                | Formulaire de libellé « Renommer le graphique ».                                                                                            |
| « Dupliquer »                               | Copie au même nom placée juste après.                                                                                                        |
| « Demi-largeur » / « Pleine largeur »       | Bascule la largeur.                                                                                                                         |
| Entrées de déplacement (monter, descendre…) | Réordonne dans le tableau.                                                                                                                  |
| « Déplacer vers… »                          | Panneau « Déplacer « X » » (voir plus bas).                                                                                                 |
| « Exporter en image… »                      | Panneau de réglages de l’image PNG.                                                                                                         |
| « Exporter en PDF »                         | PDF A4 paysage du graphique seul, couleurs claires.                                                                                         |
| « Exporter les données (CSV) »              | Tableau des valeurs en CSV.                                                                                                                 |
| « Exporter les données (PDF) »              | Tableau des valeurs en PDF.                                                                                                                 |
| « Supprimer »                               | Confirmation « Supprimer le graphique » : « Le graphique « X » sera supprimé définitivement. Les données affichées ne sont pas modifiées. » |

Sur un tableau archivé, seuls les quatre exports restent. Les exports sont désactivés quand le graphique est vide ou pas encore calculé.

### Période d’un graphique

Dans l’en-tête de la carte, à droite du titre (en dessous sur une carte étroite ; le nom de la période coupé, entier en infobulle), pour un graphique qui lit une période : sur un axe de dates, ou de trésorerie sur tout axe (un anneau par catégorie ; sa source ou un jeu de données) ; pas un burndown, pas « Toute la période » ; aussi sur un tableau archivé :

- « Revenir à la période enregistrée » (icône de « Aujourd’hui ») : revient à la période enregistrée ; inactif quand elle est affichée.
- « Période précédente » / « Période suivante » : un mois, un trimestre ou une année de plus ou de moins pour une période calendaire ; la même durée avant ou après pour une période glissante (« 3 derniers mois » → les 3 mois d’avant). Un graphique d’une autre source dont seul le jeu de trésorerie ou de budgets suit la période (hors axe de dates) le dit, en nommant ce jeu : « Période précédente de la trésorerie » (ou « des budgets »), « Revenir à la période enregistrée de la trésorerie », et son sous-titre « trésorerie : … » (ou « budgets : … »).
- Le nom de la période affichée (« Ce mois-ci », « Novembre 2026 », « T3 2026 », « Du 11 juin au 9 sept. 2026 ») ouvre un sélecteur : un mois (un trimestre par l’un de ses mois) ou une année pour une période calendaire, le dernier jour (« Dernier jour de la période ») pour une période glissante.
- Affichage seulement : la période enregistrée ne change pas (elle se change dans l’éditeur) ; la page rechargée, chaque graphique revient à la sienne. Chaque graphique se déplace seul, dans tous les tableaux de bord (généraux, de projet, de la trésorerie, de la facturation).
- Le dessin, ses autres jeux de données et comparaisons, le sous-titre et les données des exports suivent la période affichée ; seuls les exports PDF la nomment.

## Éditeur de graphique

Ouvert dans le panneau latéral (taille large), en deux colonnes : réglages à gauche, « Aperçu » en direct à droite (avec le nombre d’éléments comptés et des remarques : « l’effort d’une tâche parente est celui de ses sous-tâches », « une tâche à plusieurs assignés compte pour chacun »). Un nouveau graphique : boutons « Ajouter le graphique » et « Annuler », notification « Graphique ajouté. ». Un graphique existant s’enregistre dès qu’il change, sans bouton : chaque choix aussitôt, un texte (recherche, libellés des jeux et des comparaisons) en le quittant ; « Enregistrement… » / « Enregistré » en haut des réglages. La première erreur de validation s’affiche en alerte et bloque l’enregistrement (rien n’est enregistré tant qu’elle reste). Sur un tableau archivé, l’éditeur est en lecture seule.

Le titre n’est pas dans l’éditeur : il se change par « Renommer ». Un nouveau graphique prend un titre par défaut selon sa source, qui suit la source tant qu’il n’a pas été renommé :

| Source      | Titre par défaut                   | Réglages par défaut                                                                                     |
| ----------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Tâches      | « Tâches créées par semaine »      | Barres, axe date de création, par semaine, 3 derniers mois, nombre.                                     |
| Facturation | « Chiffre d’affaires HT par mois » | Barres, date du document, par mois, cette année, montant HT, types facture + facture d’acompte + avoir. |
| Trésorerie  | « Entrées et sorties par mois »    | Barres, date, par mois, cette année, montant net, séries entrée / sortie.                               |
| Budgets     | « Écart au budget par mois »       | Barres, date, par mois, cette année, écart.                                                             |

### Champs

- **Source** (contrôle segmenté) : « Tâches », « Facturation », « Trésorerie », « Budgets ». Changer de source repart des réglages par défaut de la nouvelle source. Dans un espace PERSO, « Facturation » n’est pas proposée. Sur un tableau de la trésorerie : « Trésorerie » et « Budgets » ; absente sur un tableau de la facturation (une seule source permise ; de même pour chaque jeu de données).
- **Type** : « Barres », « Barres empilées » (pas avec des séries « Budget » : « Les séries par budget ne s’empilent pas : « Global » compte déjà tous les budgets. »), « Courbes », « Aires » (séries « Budget » non empilées), « Anneau » (pas pour les budgets), « Burndown de sprint » (tâches seulement). Avec des jeux de données supplémentaires ou des comparaisons, ni anneau ni burndown.
- **Burndown** : « Sprint » (requis ; placeholder « Aucun sprint : créez-en dans l’onglet Sprints d’un projet » s’il n’y en a pas ; dans un projet, ses sprints seulement ; les sprints archivés ne sont plus proposés sauf celui du graphique) et « Reste à faire » : « Tâches » ou « Effort ».
- **Axe** (« Parts » pour un anneau), groupé en « Dates » et « Champs » selon la source (voir tableau ci-dessous).
- **Mesure** selon la source.
- Sur un axe de dates : **« Regrouper par »** (jour, semaine, mois, trimestre, année ; mois, trimestre ou année seulement avec des budgets) et **« Période »** ; pour la trésorerie et les budgets (sa source ou un jeu de données) sur un autre axe, **« Période »** seule (ses mouvements sont ceux de la période ; les tâches et la facturation sur un autre axe comptent tout, sans période). Pour les tâches, période glissante : « 4 dernières semaines », « 3 derniers mois », « 6 derniers mois », « 12 derniers mois », « 24 derniers mois », « 3 prochains mois », « 6 prochains mois », « 12 prochains mois », « Toute la période ». Pour la facturation et la trésorerie, une liste en deux groupes : « Calendaire » (mois, trimestre ou année, au choix « courant », « précédent » ou « choisi » ; sélecteur de mois ou d’année, un trimestre se choisit par l’un de ses mois) et « Glissante » (les mêmes que pour les tâches). L’éditeur montre et garde la période enregistrée, celle que montre la carte.
- **« Séries »** (« Séries du jeu principal » avec plusieurs jeux) : un champ de la source autre que l’axe, ou « Aucune (une seule série) ». Absent pour un anneau et pour le solde de trésorerie.
- **« Cumulé (total depuis le début de la période) »** : sur un axe de dates, sauf anneau et solde.
- **« Pleine largeur »**.
- **Filtres des éléments comptés** (« Jeu principal — tâches comptées », « documents comptés » ou « mouvements comptés ») :
  - Tâches : « Recherche » (libellé, description), constructeur de filtres des vues de tâches, « Inclure les tâches archivées ».
  - Facturation : « Types de documents », « Clients », « Statuts de suivi » (libellé suivi de « (devis) » ou « (factures) »), « Avoirs en négatif (chiffre d’affaires net) » (activé par défaut), « Inclure les documents importés » (activé), « Inclure les brouillons » (désactivé).
  - Trésorerie : « Comptes », « Catégories » (une seule arborescence ; une catégorie inclut ses sous-catégories ; un mouvement est compté s’il a l’une d’elles), « Catégorie à détailler » (seulement quand l’axe ou les séries sont « Détail d’une catégorie » ; requise : « Choisissez la catégorie à détailler. » ; « Une part par combinaison de ses autres catégories (« Maison + Informatique », « … seul ») »), « Mouvements » : « Tous », « Entrées », « Sorties », « Inclure le prévisionnel (prévisions, factures à encaisser, factures récurrentes à venir) ».
  - Budgets : « Budgets » : « Tous », « Entrées », « Sorties » (un seul sens : ses sorties se lisent en positif) ; et un rappel : « Budgets, mouvements réels et prévus comme dans l’onglet « Budgets » ; un mois passé n’a que son réel. Par budget : chaque budget, « Hors budget » et « Global » (tous les budgets et tous les mouvements). Écart = réel + prévu − budget. » (dans un tableau de projet : « Tableau de bord d’un projet : les budgets restent ceux de tout l’espace. »).
  - Les valeurs archivées (clients, statuts, catégories) ne sont plus proposées, mais celles déjà choisies restent.
- Dans un tableau de projet, pour la facturation et la trésorerie, rappel : seuls les éléments rattachés au projet ou à ses sous-projets comptent (« le solde reste celui de tous les comptes »).

### Axes, séries et mesures par source

| Source      | Dates                                                                   | Champs (axe ou séries)                                                                                          | Mesures                                                          |
| ----------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Tâches      | Date de création, Date de fermeture, Date de début, Date de fin         | Sprint, Jalon, Projet, Statut, Catégorie de statut, Priorité, Type, Assigné, Catégorie, État (ouverte / fermée) | Nombre, Effort, Temps passé (h)                                  |
| Facturation | Date du document, Échéance / validité, Date d’envoi, Date d’acceptation | Type de document, Statut de suivi, Client, Projet, Paiement, Brouillon / définitif, Ordo / importé              | Montant HT, Montant TTC, Montant payé, Reste dû, Nombre          |
| Trésorerie  | Date                                                                    | Catégorie, Détail d’une catégorie, Membre ou relation, Contexte, Compte, Entrée / sortie, Projet, Réel / prévu  | Montant net (entrées − sorties), Entrées, Sorties, Solde, Nombre |
| Budgets     | Date (le mois)                                                          | Budget, Membre ou relation, Contexte, Entrée / sortie                                                           | Budget, Réel, Prévu, Écart, Consommé (%)                         |

### Jeux de données et comparaisons

Section « Jeux de données et comparaisons » (absente pour un burndown, un anneau ou le solde de trésorerie) :

- « Dupliquer le jeu principal » : copie du jeu principal nommée « <libellé> (filtré) », pour resserrer son filtre et comparer un sous-ensemble à l’ensemble (aide affichée).
- « Nouveau jeu » : un jeu de la source du graphique, nommé « <Source> N ».
- Avec au moins un jeu : « Libellé du jeu principal » (par défaut le nom de la mesure) et un accordéon par jeu : « Libellé » (requis), source, « Mesure » (pas de solde de trésorerie), « Date » sur un axe de dates (« Date des éléments sur l’axe. »), « Type de graphique » (« Comme le graphique », « Barres », « Courbe », « Aire »), « Empiler sur » (un autre jeu : ses barres ou aires s’empilent sur les siennes, « Prévu » sur « Réel » ; barres ou aires, même axe ; seuls les jeux qui ne sont pas eux-mêmes empilés, ni en courbe, ni par budget sont proposés ; « Aucun » par défaut ; un jeu sur lequel d’autres s’empilaient les emmène sur sa nouvelle pile), « Séries », filtres de sa source ; bouton « Retirer » (retire aussi les comparaisons qui l’utilisent).
- « Comparer deux jeux » : une comparaison « Pourcentage (A / B) » (part du total de A dans celui de B, en %, sur l’axe de droite) ou « Différence (A − B) », dessinée en barres, courbe (pointillés) ou aire ; choix de A et B ; libellé par défaut « % <A> / <principal> ».
- Ajouter un jeu à un anneau ou un burndown le passe en barres. Au plus 8 jeux supplémentaires et 8 comparaisons.

## Déplacer un graphique vers un autre tableau

Panneau « Déplacer « X » » : « Destination » (« Tableau de bord général (tous les projets) », « Tableau de bord de la trésorerie » pour un graphique dont toutes les sources sont la trésorerie ou les budgets, « Tableau de bord de la facturation » pour un graphique de facturation seulement (PRO), ou un projet non archivé, en arborescence), puis « Tableau de bord » parmi ceux, non archivés, de la destination. La trésorerie ou la facturation sans tableau : « Aucun autre tableau de bord de la trésorerie : créez-en un dans l’onglet « Tableau de bord » de la page Trésorerie. » (ou « … de la facturation … page Facturation. »), et « Déplacer » désactivé. Sans tableau à la destination : « Ce projet n’a pas encore de tableau de bord : un tableau « Tableau de bord » sera créé. » (ou « Aucun autre tableau de bord général… »). Rappel : « Le graphique quitte son tableau de bord actuel. Il ne comptera plus que le projet et ses sous-projets. » (ou « Il comptera tous les projets. »). Notification « Graphique déplacé. »

## Exports

| Export             | Contenu                                                                                                                                                                                                                                                                                                                                    | Fichier                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| Tableau en PDF     | Un graphique par page, A4 paysage, couleurs claires ; titre « <portée> — <tableau> », sous-titre « N graphiques · exporté le … »                                                                                                                                                                                                           | `<portée> — <tableau>.pdf`           |
| Graphique en PDF   | Le graphique seul ; sous-titre « <portée> — <tableau> · exporté le … »                                                                                                                                                                                                                                                                     | `<titre>.pdf`                        |
| Graphique en image | PNG avec titre au-dessus et légende en dessous. Réglages : « Thème » (« Clair » / « Foncé »), « Orientation » (« Paysage » / « Portrait », inactive en 1:1), « Format » (16:9, 4:3, 3:2, A4, 1:1), « Taille (grand côté) » (HD 1 280, Full HD 1 920, QHD 2 560, 4K 3 840 px). Taille finale affichée. Réglages retenus dans ce navigateur. | `<portée> — <tableau> — <titre>.png` |
| Données en CSV     | Une ligne par valeur de l’axe, une colonne par série ; ligne « Total » quand une somme a du sens ; format tableur français (points-virgules, virgules décimales, UTF-8 avec BOM), colonnes de pourcentage suffixées « (%) »                                                                                                                | `<portée> — <tableau> — <titre>.csv` |
| Données en PDF     | Même tableau, montants en euros, ratios en %, mis en page par l’API                                                                                                                                                                                                                                                                        | `<titre>.pdf`                        |

Chaque export reprend les données de la période affichée par la carte (voir [Période d’un graphique](#période-dun-graphique)) ; seuls les exports PDF la nomment (dans la description du graphique) : l’image PNG et le CSV ne la nomment pas. Un graphique pas encore affiché ne peut pas être exporté (« « X » n’est pas encore affiché. ») ; un graphique vide non plus (« « X » est vide. »).

## Calculs visibles

- Les tâches comptées suivent les mêmes filtres que les vues de tâches ; une tâche à plusieurs assignés ou catégories compte pour chacun.
- Par sprint : une tâche compte dans chacun de ses sprints où elle correspondait au filtre, avec son statut **à la fin du sprint** pour les sprints terminés (maintenant pour les autres).
- Effort : celui des tâches sans sous-tâches (l’effort d’une parente est celui de ses sous-tâches).
- Burndown : reste à faire à la fin de chaque jour du sprint contre la droite « Idéal » ; les jours futurs sont vides.
- Facturation : documents archivés exclus ; « Paiement » distingue « Payé », « Partiellement payé », « À payer », « En retard », « À rembourser », « Soldé », « Sans objet » (brouillons et devis).
- Trésorerie : les entrées et sorties liées d’une même tranche se compensent (montants seulement) ; une écriture ventilée compte ligne par ligne ; « Solde » donne le solde des comptes à la fin de chaque tranche, « Réel » jusqu’à aujourd’hui puis « Prévu » en pointillés.
- Budgets : ceux de l’onglet « Budgets » (un mouvement compte dans le budget de son ensemble exact de catégories), de tout l’espace ; un mois passé n’a que son réel (comme dans l’onglet), le mois en cours et les suivants leur réel et leur prévu ; une part comptée par un budget va dans le sens de son budget (un remboursement d’un achat diminue les sorties), seul le hors budget prend son propre sens, et « Global » d’un sens = ses budgets + son hors budget. Par budget, chaque budget est nommé par ses catégories, et par son bénéficiaire et son contexte quand des budgets des mêmes catégories en diffèrent (« Courses · Moi », « Courses · Léa ») ; « Hors budget » et « Global » sont toujours des valeurs à part ; « Toute la période » commence au premier budget ou mouvement ; sinon, chaque budget et chaque mouvement compte une fois (« Global » : on voit, par exemple, qu’on a gagné et dépensé plus que prévu). Par « Entrée / sortie », les sorties se lisent en positif comme les entrées ; un budget seul aussi ; ce qui mêle les deux reste net (sorties en négatif). « Écart » = réel + prévu − budget ; « Consommé (%) » = (réel + prévu) / budget.
- Une semaine commence au premier jour de semaine de l’espace.

## Différences PRO / PERSO

Dans un espace PERSO, la source « Facturation » n’est pas proposée dans l’éditeur ni pour les jeux de données (l’espace devenu personnel a perdu ses graphiques de facturation et leurs jeux : voir [Espaces](../cross-cutting/workspaces.md)), ni la destination « Tableau de bord de la facturation » d’un déplacement ; la page Facturation et ses tableaux n’existent pas. Tout le reste est identique.
