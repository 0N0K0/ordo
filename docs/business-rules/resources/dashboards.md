# Règles des tableaux de bord

Règles appliquées aux tableaux de bord et à leurs graphiques : validation de la configuration, portée, ordre, archivage, suppression, déplacement, export PDF, et règles de calcul des données (faites côté web). Sources : `apps/api/src/services/dashboards/dashboards.ts`, `apps/api/src/services/dashboards/charts-pdf.ts`, `apps/api/src/graphql/modules/dashboards.ts`, `packages/shared/src/dashboards/**`, calculs dans `apps/web/src/features/dashboards/lib/**`. Fonctionnalités : [Tableaux de bord](../../features/resources/dashboards.md).

## Modèle

- `Dashboard` : `label`, `section` (`GENERAL` par défaut, `TREASURY`, `ACCOUNTING` : voir [Sections](#sections)), `projectId` (null : tableau sans projet), `position`, `archivedAt`, `workspaceId`. Un tableau de la trésorerie ou de la facturation n’a pas de projet (contrainte de la base `Dashboard_section_project_check`). Supprimé en cascade avec son projet ou son espace.
- `DashboardChart` : `dashboardId`, `label`, `config` (JSON validé par `chartConfigSchema`), `wide` (demi ou pleine largeur, faux par défaut), `position`. Supprimé en cascade avec son tableau.
- Chaque ligne appartient à l’espace actif ([Espaces et accès](../cross-cutting/workspaces-and-access.md)).

## Libellés

Source : `packages/shared/src/dashboards/dashboards.ts`, `packages/shared/src/core/rules.ts`.

| Élément                                   | Règle                                                       | Messages                                                |
| ----------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------- |
| Tableau (`dashboardLabelSchema`)          | Requis, rogné, 250 caractères max (`TEXT_MAX`) | « Le libellé est requis. », « 250 caractères maximum. » |
| Graphique (`chartLabelSchema`)            | Requis, rogné, 250 caractères max                           | « Le libellé est requis. », « 250 caractères maximum. » |
| Libellé du jeu principal (`config.label`) | Facultatif, 250 max                                         | « 250 caractères maximum. »                             |
| Jeu de données                            | Requis, 250 max                                             | « Nommez le jeu de données. »                           |
| Comparaison                               | Requis, 250 max                                             | « Nommez la comparaison. »                              |

Les libellés de tableaux ne sont pas uniques : deux tableaux peuvent porter le même nom (voir [Nommage](../cross-cutting/naming.md)).

## Sections

Source : `packages/shared/src/dashboards/dashboards.ts` (`DASHBOARD_SECTIONS`, `SECTION_SOURCES`, `sectionChartIssue`), `apps/api/src/services/dashboards/dashboards.ts`.

| Section      | Où                                                                 | Sources des graphiques (jeux de données compris) | Projet           |
| ------------ | ------------------------------------------------------------------ | ------------------------------------------------ | ---------------- |
| `GENERAL`    | Page « Tableaux de bord » et onglet « Vue d’ensemble » des projets | toutes                                           | aucun ou un seul |
| `TREASURY`   | Onglet « Tableau de bord » de la page Trésorerie                   | `treasury` et `budgets` (`treasury` par défaut)  | jamais           |
| `ACCOUNTING` | Onglet « Tableau de bord » de la page Facturation                  | `documents` seulement                            | jamais           |

- Un graphique dont la source, ou celle d’un de ses jeux de données, n’est pas celle de la section est refusé (sous le champ `config`) à la création, à la modification de sa configuration, à la duplication et au transfert : « Un tableau de bord de la trésorerie ne montre que des graphiques de trésorerie ou de budgets. », « Un tableau de bord de la facturation ne montre que des graphiques de facturation. »
- La section `ACCOUNTING` n’existe pas dans un espace PERSO : la création d’un tableau de cette section, et tout changement d’un tableau ou d’un graphique de cette section (création, modification, duplication, déplacement, suppression d’un graphique, transfert vers elle), sont refusés (`requirePro`, « Indisponible dans un espace personnel (facturation). »). La source `documents` (`PRO_CHART_SOURCE`) nouvellement donnée à un graphique ou à un de ses jeux de données est refusée de même dans un espace PERSO (`assertChartRefs`), et n’y est pas proposée. Un espace PERSO n’a ni tableau de la facturation, ni graphique ou jeu de données de facturation : un espace qui devient personnel les perd (voir [Espaces](../cross-cutting/workspaces.md#modification)).
- La source `budgets` est permise dans un espace PERSO (la trésorerie y existe), comme `treasury`.
- Un tableau de la trésorerie ou de la facturation avec un projet est refusé : « Un tableau de bord de la trésorerie ou de la facturation n’a pas de projet. »

## Tableaux

Source : `apps/api/src/services/dashboards/dashboards.ts`.

- **Portée** : la requête `dashboards(section, projectId)` renvoie les tableaux d’une section (`GENERAL` par défaut) : ceux d’un projet, ou ceux sans projet quand `projectId` est absent, triés par position. La page « Tableaux de bord » et les projets ne montrent donc jamais les tableaux de la trésorerie ni de la facturation.
- **Création** (`createDashboard`, section `GENERAL` par défaut) : le projet, s’il est donné, doit exister (« Projet introuvable. ») et ne pas être archivé (« Élément archivé : restaurez-le pour le modifier. »). Le tableau va à la fin de la liste de sa section et de son projet (`nextPositionIn('dashboard', { section, projectId })`).
- **Renommer / déplacer** (`renameDashboard`, `moveDashboard`) : tableau existant (« Tableau de bord introuvable. »), non archivé, et son projet non archivé (« Élément archivé : restaurez-le pour le modifier. » : les tableaux d’un projet archivé sont en lecture seule avec lui, comme ses ressources). Le déplacement réordonne parmi les tableaux de la même section et du même projet ([Ordre](../cross-cutting/ordering.md)).
- **Archivage** : par la mutation générique `setArchived` (kind `DASHBOARD`), refusé pour un tableau d’un projet archivé (archivage comme restauration). Un tableau archivé est en lecture seule, ses graphiques avec lui ([Archivage](../cross-cutting/archiving.md)).
- **Suppression** (`deleteDashboard`) : définitive, avec ses graphiques (cascade). Elle reste permise pour un tableau archivé (règle commune, voir [Archivage](../cross-cutting/archiving.md#archiver-ou-supprimer)), pas pour un tableau d’un projet archivé (un sous-élément d’un élément archivé ne se supprime pas). Erreur « Tableau de bord introuvable. » s’il n’existe pas.

## Graphiques

- **Création, modification, duplication, suppression, déplacement** : le graphique doit exister (« Graphique introuvable. ») et ni son tableau ni le projet de son tableau ne pas être archivés (« Élément archivé… »). La création exige un tableau non archivé, d’un projet non archivé.
- Le libellé et la configuration sont validés à chaque création et modification (`chartData` : `chartLabelSchema` + `chartConfigSchema`) ; la configuration est enregistrée **après** application des valeurs par défaut du schéma. Ce qu’elle désigne nouvellement est vérifié par le service (`assertChartRefs`, sous le champ `config`), dans le jeu principal comme dans les autres : le sprint du burndown (« Sprint introuvable. »), les clients (« Client introuvable. ») et les statuts de suivi (« Statut introuvable. ») des filtres de facturation, les comptes (« Compte introuvable. ») et les catégories (filtre et catégorie détaillée, « Catégorie introuvable. ») des filtres de trésorerie doivent exister et ne pas être archivés ; ceux que la configuration avait déjà restent valables, même archivés (une copie garde ceux de l’original) ; un élément supprimé en est retiré à sa suppression ([Filtres enregistrés](../cross-cutting/archiving.md#filtres-enregistrés)). La source « Facturation » nouvellement choisie (jeu principal ou autre) est refusée dans un espace personnel (`requirePro` : « Indisponible dans un espace personnel (facturation). ») ; un graphique qui l’avait déjà la garde. Les filtres de tâches (mêmes filtres que les vues des tâches) ne sont pas vérifiés. Une modification (`updateDashboardChart`, `DashboardChartPatch`) ne donne que les champs changés : chacun est vérifié seul (aucune règle ne lie le titre, la configuration et la largeur) et seuls ceux donnés sont écrits ; elle rend le graphique. Renommer un graphique ou changer sa largeur ne réécrit pas sa configuration.
- **Position** : un nouveau graphique va à la fin du tableau. Le déplacement réordonne dans le tableau.
- **Duplication** (`duplicateChart`) : même libellé, même configuration et même largeur, placée juste après l’original.
- **Transfert** (`transferChart`) vers un autre tableau :
  - un tableau donné (non archivé, d’un projet non archivé), dont la section prend toutes les sources du graphique (voir [Sections](#sections)) ; ou bien le premier tableau général non archivé d’un projet (ou des tableaux généraux sans projet), **créé sous le nom « Tableau de bord »** (section `GENERAL`) s’il n’y en a pas ; le projet cible doit exister et ne pas être archivé ;
  - si la cible est le tableau actuel, rien ne change ;
  - le graphique va à la fin du tableau cible ; ses données suivent ensuite la portée du nouveau tableau.
- Une configuration enregistrée qui ne valide plus (après une évolution du schéma) est lue avec la configuration par défaut de la première source de sa section : tâches pour un tableau général, trésorerie ou facturation pour ceux de ces sections (`parseChartConfig`, côté web et pour le contrôle de section d’un transfert).

Une tâche en brouillon n’entre dans aucun graphique (source « Tâches »). Voir [Brouillons](../cross-cutting/drafts.md#où-une-tâche-ou-une-routine-en-brouillon-ne-compte-pas).

## Configuration d’un graphique (`chartConfigSchema`)

Source : `packages/shared/src/dashboards/dashboards.ts`.

### Champs et valeurs par défaut

| Champ             | Valeurs                                                                                                                             | Défaut      |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `source`          | `tasks`, `documents`, `treasury`, `budgets`                                                                                         | `tasks`     |
| `type`            | `bar`, `stackedBar`, `line`, `area`, `donut`, `burndown`                                                                            | requis      |
| `dimension` (axe) | une date ou un champ de la source                                                                                                   | requis      |
| `bucket`          | `day`, `week`, `month`, `quarter`, `year`                                                                                           | `week`      |
| `period`          | glissante (`past:28`, `past:91`, `past:182`, `past:365`, `past:730`, `next:91`, `next:182`, `next:365`, `all`) ou calendaire `month | quarter     | year:0                                 | -1  | AAAA-MM-JJ` | `past:91` |
| `measure`         | `count`, `effort`, `trackedTime`, `totalNet`, `totalGross`, `paid`, `balance`, `amount`, `income`, `expense`, `budget`, `actual`, `forecast`, `gap`, `used` | `count`     |
| `series`          | un champ de la source, ou null                                                                                                      | null        |
| `cumulative`      | booléen                                                                                                                             | faux        |
| `sprintId`        | sprint du burndown                                                                                                                  | null        |
| `filter`          | filtre de tâches dans les termes de la table des tâches                                                                             | filtre vide |
| `search`          | texte, 250 max (`searchTextSchema`)                                                                                                 | vide        |
| `includeArchived` | tâches archivées incluses                                                                                                           | faux        |
| `documents`       | `types` (vide : tous), `clientIds`, `statusIds`, `includeDrafts` (faux), `includeImported` (vrai), `creditNotesNegative` (vrai)     |             |
| `treasury`        | `accountIds`, `categories` (ids de catégories), `detailCategoryId` (catégorie détaillée, null), `direction` (`all`, `in`, `out` ; `all`), `includeForecast` (faux) |             |
| `label`           | libellé du jeu principal                                                                                                            | vide        |
| `datasets`        | jeux supplémentaires, 8 max (« 8 jeux de données supplémentaires maximum. »)                                                        | []          |
| `comparisons`     | comparaisons, 8 max (« 8 comparaisons maximum. »)                                                                                   | []          |

### Ce que chaque source autorise

| Source      | Dates                                           | Champs                                                                                                         | Mesures                                              |
| ----------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `tasks`     | `createdAt`, `closedAt`, `startDate`, `endDate` | `sprint`, `milestone`, `project`, `status`, `statusCategory`, `priority`, `type`, `assignees`, `categories`, `state` | `count`, `effort`, `trackedTime`                     |
| `documents` | `issueDate`, `dueDate`, `sentAt`, `acceptedAt`  | `documentType`, `trackingStatus`, `client`, `project`, `payment`, `documentState`, `origin`                    | `totalNet`, `totalGross`, `paid`, `balance`, `count` |
| `treasury`  | `date`                                          | `category`, `categoryDetail`, `member`, `context`, `account`, `direction`, `project`, `entryStatus`            | `amount`, `income`, `expense`, `balance`, `count`    |
| `budgets`   | `date` (le mois d’un budget)                    | `budget`, `member`, `context`, `direction`                                                                     | `budget`, `actual`, `forecast`, `gap`, `used`        |

### Contrôles croisés (messages)

- Axe hors de la source : « Axe indisponible pour cette source. »
- Mesure hors de la source : « Mesure indisponible pour cette source. »
- Séries hors de la source : « Séries indisponibles pour cette source. » ; séries égales à l’axe : « Choisissez un autre champ que l’axe. »
- Burndown hors tâches : « Le burndown suit un sprint de tâches. » ; burndown sans sprint : « Choisissez le sprint. »
- Solde de trésorerie sur un axe qui n’est pas une date : « Le solde se suit dans le temps : choisissez la date comme axe. »
- Budgets sur un axe de dates par jour ou par semaine : « Les budgets se regroupent par mois, trimestre ou année. » (`BUDGET_BUCKETS`) ; budgets en anneau : « Les budgets se comparent en barres, courbes ou aires. » ; barres empilées avec des séries `budget` (jeu principal ou autre) : « Les séries par budget ne s’empilent pas : « Global » compte déjà tous les budgets. » (des aires par budget sont dessinées sans empilement).
- Axe ou séries « Détail d’une catégorie » (`categoryDetail`) sans catégorie détaillée : « Choisissez la catégorie à détailler. » (sous `treasury`).
- Jeux ou comparaisons avec un anneau ou un burndown : « Plusieurs jeux de données se comparent en barres, courbes ou aires. »
- Pour chaque jeu supplémentaire :
  - identifiant en double (ou égal à `main`) : « Jeu de données en double. » ;
  - mesure hors de sa source : « « X » : mesure indisponible pour sa source. » ;
  - solde de trésorerie : « « X » : le solde ne se compare pas. » ;
  - jeu de trésorerie dont l’axe ou les séries détaillent une catégorie sans la dire : « « X » : choisissez la catégorie à détailler. » ;
  - séries hors de sa source ou égales à l’axe : « « X » : séries indisponibles. » ;
  - empilement (`stack`, `stackIssue`) : sur un jeu inconnu ou lui-même, « « X » : jeu à empiler introuvable. » ; sur un jeu déjà empilé (une pile a une seule racine : ni chaîne ni boucle), « « X » : empilez sur un jeu qui n’est pas lui-même empilé. » ; l’un des deux en séries `budget`, « « X » : les séries par budget ne s’empilent pas : « Global » compte déjà tous les budgets. » ; l’un des deux en courbe, « « X » : seules des barres ou des aires s’empilent. » ; une mesure en pourcentage et l’autre non, « « X » : empilez sur un jeu du même axe (montants ou pourcentages). » ;
  - jeu de budgets sur un axe de dates par jour ou par semaine : « « X » : les budgets se regroupent par mois, trimestre ou année. » ;
  - axe de dates : sa date (`dateField`, ou l’axe) doit exister dans sa source : « « X » : choisissez sa date. » ;
  - axe de champ : l’axe doit exister dans sa source : « « X » : l’axe n’existe pas pour sa source. »
- Pour chaque comparaison : A et B doivent être `main` ou un jeu existant (« « X » : jeu de données introuvable. ») et différents (« « X » : comparez deux jeux différents. »). Type de dessin par défaut : `line`.

### Configurations par défaut (`defaultChartConfig`)

- `tasks` : barres, `createdAt`, par semaine, `past:91`, `count`.
- `documents` : barres, `issueDate`, par mois, `year:0`, `totalNet`, types `INVOICE`, `DEPOSIT_INVOICE`, `CREDIT_NOTE`.
- `treasury` : barres, `date`, par mois, `year:0`, `amount`, séries `direction`.
- `budgets` : barres, `date`, par mois, `year:0`, `gap`.
- Graphique proposé « Budget et réel » (`budgetActualChartConfig`, tableaux de la trésorerie) : la configuration `budgets` avec la mesure `budget` et les séries `direction` (jeu principal « Budget »), les jeux « Réel · Entrées » et « Réel · Sorties » (`actual`, sens `in` / `out`), « Prévu · Entrées » et « Prévu · Sorties » (`forecast`, empilés sur le réel de leur sens), « Écart » (`gap`, séries `direction`, en courbe) : l’écart de chaque sens est celui que montrent ses barres.

### Filtre de tâches (`filter`)

Le filtre de tâches d’un graphique (jeu principal et autres jeux) est celui des vues du tableau des tâches (`tableFilterSchema`), lu tel qu’il est enregistré. Les filtres enregistrés avant que les graphiques filtrent les tâches avec les colonnes du tableau des tâches ont été réécrits par la migration `20261208160000_chart_task_filters_table_words` : champs renommés (`dependsOn` → `blockedBy`, `blocks` → `blocking`, `relatedTo` → `related`, `trackedHours` → `trackedTime`) ; pour `project`, `parent`, `sprint`, les opérateurs `in` / `inTree` devenus `anyOf` et `notIn` devenu `noneOf` ; un sprint relatif (`current`, `previous`, `next`, `past`, `future`) devenu `anyOf` de cette valeur.

### Périodes calendaires (`calendarRange`)

`month:0` = mois courant, `month:-1` = mois précédent, `month:AAAA-MM-JJ` = le mois de ce jour (idem trimestre, année). Le résultat est `[premier jour, lendemain du dernier jour]`. Écran : voir [Éditeur de graphique](../../features/resources/dashboards.md#champs).

### Période affichée (déplacée depuis la carte)

Source : `packages/shared/src/dashboards/dashboards.ts` (`movableChartPeriod`, `shiftChartPeriod`, `chartPeriodAt`, `chartPeriodPick`, `sameChartPeriod`, `shownRange`). Écran : voir [Période d’un graphique](../../features/resources/dashboards.md#période-dun-graphique).

- Se déplacent les graphiques qui lisent une période (`chartReadsPeriod`) : sur un axe de dates, ou de trésorerie ou de budgets sur tout axe (sa source ou celle d’un jeu de données : ses mouvements et ses budgets sont lus sur la période) ; pas le burndown (il suit son sprint) ni « Toute la période » (`all`) (`movableChartPeriod`).
- Période calendaire : elle avance ou recule d’un mois, d’un trimestre ou d’une année (`month:0` reculé d’un cran = `month:` premier jour du mois précédent). Période glissante (`past:N`, `next:N`) : elle se déplace de sa propre longueur (« 3 derniers mois », 91 jours, reculé d’un cran = les 91 jours d’avant) et devient une plage de jours `range:AAAA-MM-JJ:AAAA-MM-JJ` (`[premier jour, lendemain du dernier jour[`) ; une plage se déplace de sa longueur aussi.
- Choisie : une période calendaire par l’un de ses jours (son mois, son trimestre ou son année) ; une période glissante par son dernier jour, sa longueur gardée.
- Affichage seulement : la configuration enregistrée ne change pas (`chartConfigSchema` refuse une plage `range:`) ; la période déplacée est oubliée au rechargement de la page, quand la période enregistrée change dans l’éditeur et quand le graphique ne se déplace plus (axe ou type changé). Revenue sur les mêmes jours que la période enregistrée (`sameChartPeriod`), c’est de nouveau la période enregistrée.
- Les autres jeux de données et les comparaisons d’un graphique suivent la période affichée : ils n’ont pas de période propre.

## Règles de calcul (web)

Source : `apps/web/src/features/dashboards/lib/**`.

### Communes (`aggregate`)

- Période (`chartReadsPeriod`) : sur un axe de dates, quelle que soit la source ; sur un autre axe, seules la trésorerie et les budgets comptent leur période (lue par `useChartData`), les tâches et la facturation comptent tout ; dans un graphique d’une autre source avec un jeu de trésorerie ou de budgets, seul ce jeu suit la période (`treasuryOnlyPeriod`), et la description et la navigation le nomment (`periodOnlySources` : « trésorerie », « budgets »). La description du graphique nomme la période dès qu’il la lit, pour la trésorerie seule dans ce cas (« Tâches · Nombre · par statut · trésorerie : 3 derniers mois ») ; sa navigation le dit aussi (« Période précédente de la trésorerie », « Revenir à la période enregistrée de la trésorerie »).
- Axe de dates : seuls les éléments dont la date tombe dans la période (`[début, fin[`) comptent ; regroupés par jour, semaine (7 jours depuis le premier jour de semaine de l’espace), mois, trimestre ou année. Toutes les tranches de la période apparaissent, même vides.
- Un élément qui a plusieurs valeurs d’un champ (assignés, catégories, sprints) compte pour chacune.
- Valeur absente : une valeur « Sans … » (« Sans sprint », « Non assignées », « Sans catégorie »…) placée en dernier.
- Cumulé : total courant par série le long d’un axe de dates.
- Valeurs arrondies à 2 décimales ; les parts nulles d’un anneau sont retirées.

### Tâches (`task-records.ts`, `hooks/use-chart-data.ts`)

- Portée : toutes les tâches, ou celles du projet du tableau et de ses sous-projets (tâches sans projet exclues d’un tableau de projet), puis le filtre et la recherche du graphique, comme dans les vues de tâches.
- `effort` : effort des feuilles (`leafEffort`) ; `trackedTime` : secondes suivies / 3600.
- Par sprint (axe ou séries `sprint`, hors burndown) : pour chaque sprint terminé (fin avant aujourd’hui), les tâches sont prises **avec le statut qu’elles avaient à la fin du sprint** (`sprintTaskStatuses`, côté API `apps/api/src/services/tasks/sprints.ts` : dernier changement de statut enregistré jusqu’au dernier jour du sprint, ou le premier si la tâche a été créée après ; tâches sans historique : statut actuel), puis filtrées ; une tâche compte dans chaque sprint où elle correspondait.
- Burndown : tâches du sprint correspondant au filtre ; pour chaque jour du sprint, reste = tâches (ou effort) non fermées à la fin de ce jour ; jours futurs vides ; « Idéal » : droite du total à zéro.

### Facturation (`finance-records.ts`)

- Documents d’Ordo et, si demandé, importés ; archivés exclus ; brouillons exclus sauf option ; filtres types, clients, statuts de suivi ; dans un tableau de projet, seuls les documents rattachés au projet ou à ses sous-projets.
- Avoirs : montants négatifs quand `creditNotesNegative` (le nombre reste positif).
- Paiement : brouillon ou devis « Sans objet » ; avoir avec reste « À rembourser », sinon « Soldé » ; facture sans reste « Payé », en retard « En retard » (d’Ordo ou importée, son champ `overdue` : voir [Retard](../finances/accounting.md#retard)), partiellement payée « Partiellement payé », sinon « À payer ».

### Trésorerie (`finance-records.ts`)

- Mouvements réels de la période, sur tout axe (un anneau par catégorie aussi) ; avec `includeForecast`, les mouvements attendus de la projection (prévisions, sauf celles en brouillon, factures à encaisser, avoirs à rembourser, documents importés à régler, factures récurrentes à venir), une part par contexte comme les compte le rapport des budgets (`parts` de la projection : une prévision non décomposée dans son contexte, une décomposée ligne par ligne et le reste sans contexte ; un document sans contexte, « Quotidien »).
- Sens d’un mouvement (`movementDirection`) : « Entrées » à partir de 0 € (un mouvement de 0 € reste en « Entrées »), « Sorties » en dessous.
- Écriture ventilée : une part par ligne (sa date propre si elle en a une, ses catégories, son projet, son membre ou sa relation, son contexte) et une part pour le reste non ventilé (sans catégorie, sans contexte : « Quotidien ») ; un mouvement non ventilé, une part avec ses catégories et son contexte (aucun : « Quotidien »).
- Par catégorie (`category`) : une part compte, en entier et signée, dans **chacune** de ses catégories (par chemin complet ; deux sous-catégories de même nom restent à part) : le total d’une catégorie est la somme signée de tout ce qui l’a, et les parts d’un anneau par catégorie peuvent donc dépasser le total des mouvements. Une part sans catégorie va dans « Sans catégorie » ; un mouvement attendu, dans le groupe de son origine (« Prévision », « Factures à encaisser »…).
- Détail d’une catégorie (`categoryDetail`, la catégorie dans `treasury.detailCategoryId`) : seules les parts qui ont cette catégorie comptent (les mouvements attendus, sans catégorie, n’y sont pas) ; une valeur par **combinaison de leurs autres catégories** (chemins triés, joints par « + » : « Informatique + Maison »), « [catégorie] seul » pour celles qui n’en ont pas d’autre (`categoryDetailKeys`) ; les valeurs s’additionnent au total de la catégorie. Une sous-catégorie ne vaut pas sa parente.
- Mouvements liés : entrées et sorties liées d’une même tranche (toute la période pour un anneau) se compensent, part par part (`linkedEntryParts`, comme les totaux de la page Mouvements et du relevé PDF : [Liens entre mouvements](../finances/treasury.md#liens-entre-mouvements)) ; un mouvement entièrement compensé disparaît. Pas de compensation pour la mesure « Nombre » ; une part nulle (ligne de 0 €) n’est jamais comptée.
- Filtre de catégories (ids) : une part est gardée quand l’une de ses catégories, ou l’une de leurs parentes, est choisie (une catégorie inclut ses sous-catégories) ; un mouvement attendu, sans catégorie, n’est gardé que sans filtre. Les filtres enregistrés en chemins de libellés ont été convertis en ids par la migration `20261207190000_treasury_chart_category_ids` (un chemin, ou un libellé seul, donne les catégories de l’espace qui l’ont ; une valeur inconnue est retirée).
- `income` = part positive, `expense` = part négative en positif, `amount` = montant signé.
- Solde : solde des comptes (projection) à la fin de chaque tranche, « Réel » jusqu’à aujourd’hui, « Prévu » ensuite ; il reste celui de **tous les comptes** même dans un tableau de projet.

### Budgets (`budget-records.ts`)

- Lignes de l’API `treasuryBudgetChart` (voir [Graphiques des budgets](../finances/treasury.md#graphiques-des-budgets-budgetchartfrom-to-requête-treasurybudgetchart)) : le web ne refait aucune règle des budgets. Les budgets sont ceux de tout l’espace, même dans un tableau de projet (ils n’ont pas de projet). Seul filtre : le sens (voir plus bas).
- Période : un mois compte quand son premier jour est dans la période, sur tout axe (une période glissante commencée en cours de mois laisse ce mois de côté) ; « Toute la période » (`all`) commence au premier mois d’un budget ou d’un mouvement (`budgetChart` sans premier mois).
- Par budget (axe ou séries `budget`) : chaque budget (clé : ensemble de catégories, bénéficiaire et contexte ; nom : le chemin de ses catégories, joint par « + », suivi de son bénéficiaire puis de son contexte quand des budgets du même ensemble en diffèrent : « Courses · Léa »), « Hors budget » (ce qu’aucun budget ne couvre, toujours une valeur à part) puis « Global » (tous les budgets et tous les mouvements, chacun une fois). Sinon, seuls les totaux comptent : sur l’axe des mois, par bénéficiaire, contexte ou sens, chaque budget et chaque part de mouvement une fois.
- Sens (`direction`) : un budget et les parts qu’il compte, le sens du budget (un remboursement d’un achat diminue les sorties) ; une part hors budget, son signe ; un total, ses budgets et son hors budget de ce sens.
- Filtre : le sens des filtres de trésorerie (`treasury.direction` : `all`, `in`, `out`) choisit les budgets d’un sens ; un seul sens se lit en positif.
- Montants lisibles : séparés par sens (axe ou séries `direction`), une sortie est positive comme une entrée ; un budget seul (par budget) aussi, il n’a qu’un sens ; ce qui mêle les deux (« Hors budget », « Global », les totaux sans le sens) reste net, une sortie en négatif.
- Mesures : `budget` (Budget), `actual` (Réel), `forecast` (Prévu : rien pour un mois passé, comme dans le rapport), `gap` (Écart = réel + prévu − budget : positif, une dépense au-delà du budget ou une entrée au-delà de l’attendu ; net, plus d’argent que prévu), `used` (Consommé (%) = (réel + prévu) / budget × 100, calculé sur les sommes de chaque valeur de l’axe et des séries, cumulées s’il le faut, vide sans budget ; sans total, sur l’axe de droite dans un graphique à plusieurs jeux).
- Nombre compté : les budgets de chaque mois de la période (« 12 budgets »).

### Plusieurs jeux (`datasets.ts`)

- Chaque jeu est une configuration complète sur l’axe du graphique ; les lignes sont jointes par valeur d’axe, un manque vaut 0.
- Comparaisons calculées sur les totaux de chaque jeu par valeur d’axe : ratio = A / B × 100 (vide si B = 0), différence = A − B.
- Un jeu en pourcentage (`PERCENT_MEASURES` : « Consommé ») va sur l’axe de droite ; une valeur d’axe qui lui manque est vide, pas 0.
- Un jeu peut s’empiler sur un autre (`stack` : `main` ou l’id d’un jeu ; barres ou aires, même axe, voir les contrôles plus haut) : ses barres ou aires vont sur la pile de ce jeu, toujours sa racine (une chaîne enregistrée avant ces contrôles se dessine sur sa racine) ; les valeurs négatives s’empilent sous zéro ; retirer un jeu défait les empilements sur lui.

## Export PDF des graphiques

Source : `apps/api/src/services/dashboards/charts-pdf.ts`, route `POST /api/exports/charts.pdf` (`apps/api/src/routes/exports.ts`, erreur « Export PDF impossible. »).

- Entrée : `title` (requis, 1 à 500), `subtitle` (500 max), `charts` de 1 à 40, chacun avec `title` (500 max), `description` (500 max) — 500 = `PRINTED_LABEL_MAX` (2 × `TEXT_MAX`) — et `image` PNG en data URL (12 Mo max, sinon « Image PNG attendue. »).
- Un graphique déplacé depuis sa carte s’exporte (image, PDF, données en CSV ou PDF) avec les données de la période affichée ; seuls les exports PDF la nomment (description du graphique) : l’image PNG et le CSV ne la nomment pas.
- PDF A4 paysage dans le gabarit commun des exports (logo, date, numéros de page) : un graphique par page, la première page portant aussi le titre de l’export (16 pt gras, sous-titre 10 pt gris, `writeHeading`) ; la description en petit sous l’en-tête ; l’image ajustée à la place restante.
- Le tableau de données en PDF passe par la route commune `table.pdf` ([Erreurs](../cross-cutting/errors.md) pour le format des messages).
