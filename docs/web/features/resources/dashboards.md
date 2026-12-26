# Code web des tableaux de bord

Tous les fichiers de `apps/web/src/features/dashboards/` : requêtes GraphQL, page, composants (tableau, carte, éditeur, filtres, exports) et calculs des données des graphiques. Fonctionnalités : [Tableaux de bord](../../../features/resources/dashboards.md) ; règles : [Règles des tableaux de bord](../../../business-rules/resources/dashboards.md) ; schémas partagés : [shared/dashboards](../../../shared/resources/dashboards.md).

## Vue d’ensemble

```text
DashboardsPage / ProjectPage (onglet overview) / TreasuryDashboard / AccountingDashboard
└─ DashboardBoard (onglets, barre d’actions, grille)
   ├─ ChartCard (interne) ── useChartData ── ChartView
   │                          ├─ task-records (taskChartData)
   │                          ├─ finance-records (documentChartData, treasuryChartData)
   │                          ├─ budget-records (budgetChartData)
   │                          └─ datasets (datasetParts, mergeDatasets) ── aggregate
   ├─ ChartEditor ── SourceFilters, CalendarPeriodPicker, DatasetsEditor, ChartView
   ├─ TransferChartForm
   └─ ImageExportForm ── chart-image (chartPng), chart-table, api/exports (downloadChartsPdf, downloadChartTablePdf)
```

## api/

### `api/index.ts`

| Export                                  | Rôle                                                                                                                                                                                                  |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sprintTaskKey(sprintId, taskId)`       | Clé « sprint\|task » (`joinedKey`) de la map de `useSprintTaskStatuses`. Utilisée par `use-chart-data.ts` et `task-records.ts`.                                                                           |
| `type Dashboard`                        | Un tableau de la requête `Dashboards` (`id`, `projectId`, `section`, `archived`, `label`, `position`, `charts`).                                                                                                 |
| `type DashboardChart`                   | Un graphique (`id`, `dashboardId`, `label`, `config` JSON, `wide`, `position`).                                                                                                                       |
| `dashboardsKey`                         | Clé racine `['dashboards']` des requêtes ; invalidée par toutes les mutations et par l’archivage (`useSetArchived('DASHBOARD', [dashboardsKey])`).                                                    |
| `type SprintTaskStatus`                 | Statut d’une tâche à la fin d’un sprint terminé (`sprintId`, `taskId`, `statusId`, `closed`).                                                                                                         |
| `useSprintTaskStatuses(today, enabled)` | Requête `sprintTaskStatuses(today)` sous la clé des tâches (`[...sprintTaskStatusesKey, today]`, rechargée par un changement du statut ou des sprints d’une tâche), renvoie une `Map` par `sprintTaskKey`. Chargée seulement pour les graphiques par sprint. |
| `DashboardsScope`                      | Tableaux d’un endroit : `section` (`DashboardSection`) et `projectId` (section générale seulement, ou null). Portée des graphiques aussi (`useChartData`). |
| `useDashboards(scope)`                  | Requête `dashboards(section, projectId)` avec leurs graphiques ; clé `[...dashboardsKey, section, projectId]`. |
| `useDashboardMutations()`               | Objet de mutations : `create` (libellé, section et projet), `rename`, `remove`, `move` (optimiste), `createChart`, `updateChart` (les champs changés : titre, configuration, largeur ; le graphique rendu écrit dans les tableaux qui le tiennent, rien de rechargé), `duplicateChart`, `transferChart`, `removeChart`, `moveChart` (optimiste).                       |

Internes : documents GraphQL `SprintTaskStatusesDocument`, `DashboardsDocument`, `CreateDashboard`, `RenameDashboard`, `DeleteDashboard`, `MoveDashboard`, `CreateChart`, `UpdateChart`, `DuplicateChart`, `TransferChart`, `DeleteChart`, `MoveChart` ; `useDashboardMutation(fn)` (mutation qui invalide `dashboardsKey`, via `useInvalidatingMutation`) ; `interface ChartValues` (`label`, `config`, `wide`) ; `useMoveDashboard()` et `useMoveChart()` (réordonnent le cache aussitôt avec `moveToIndex`).

### `api/exports.ts`

Téléchargements des graphiques, construits par l’API (le contenu est calculé dans `lib/`) :

- `downloadChartTablePdf(table, title, subtitle)` : PDF du tableau des données (`postTablePdf` de `chartPdfTable`, route `table.pdf`). Utilisé par `DashboardBoard`.
- `downloadChartsPdf(input)` : envoie les images (`chartPng`) à `/api/exports/charts.pdf` (`postExport`) et télécharge le PDF. Utilisé par `DashboardBoard`.

## pages/

### `pages/DashboardsPage.tsx`

| Export             | Rôle                                                                                                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DashboardsPage()` | Page `/dashboards` : `PageHeader` « Tableaux de bord » et `DashboardBoard projectId={null} title="Tous les projets"`. Routée dans `app/router.tsx`. |

## components/

### `components/DashboardBoard.tsx`

| Export                                 | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DashboardBoard({ projectId, title, section?, archived })` | Tableaux d’une portée (`section`, `GENERAL` par défaut ; `projectId` null : sans projet, sinon le projet et ses sous-projets ; `archived` : le projet est archivé, tout est en lecture seule, exports compris seulement : ni création, ni menu d’onglet autre que les déplacements refusés, ni « Nouveau graphique ») : onglets `SortableTabs` (créer, renommer, réordonner, archiver, supprimer), onglet courant dans `?dashboard=` (`useTabParam`), « Afficher les archivés » (`useArchivedToggle`), export PDF du tableau, menu « Nouveau graphique » par source (`offeredSources` : celles de la section, sans « Facturation » en PERSO ; `NEW_CHART_SOURCES` interne : libellé et icône de chaque source), puis les graphiques proposés de la section (`proposedCharts`, sous « Graphiques proposés » : « Budget et réel » dans la trésorerie, l’éditeur ouvert réglé ainsi) ; une seule source sans graphique proposé (facturation) : un simple bouton, grille triable (`SortableGrid` de `components/dnd`, 1 / 2 colonnes, un graphique « Pleine largeur » sur toute la ligne), état vide (son message par section, `EMPTY_MESSAGES` interne), bannière d’archivage. `title` sert aux exports. Utilisé par `DashboardsPage`, `features/projects/pages/ProjectPage.tsx`, `TreasuryDashboard` (section `TREASURY`) et `AccountingDashboard` (section `ACCOUNTING`). |

Internes :

| Nom                                                                                             | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `interface Capture`, `interface CaptureOptions`, `type Captures`                                | Image exportée d’un graphique (titre, description, PNG) ; options (schéma de couleurs, taille de dessin hors écran, taille finale) ; registre `ref` des fonctions de capture par graphique.                                                                                                                                                                                                                                                             |
| `PRINT_SIZE`                                                                                    | Taille de dessin pour l’impression (1120 × 600).                                                                                                                                                                                                                                                                                                                                                                                                        |
| `drawnChart(element)`                                                                           | Attend qu’un SVG Recharts soit dessiné dans l’élément (3 s max, sinon « Le graphique n’a pas pu être préparé pour l’impression. »).                                                                                                                                                                                                                                                                                                                     |
| `ChartCard(props)`                                                                              | Carte d’un graphique : poignée (`useGridHandle`), titre, description (`describeChart`) et compte (`countLabel`), `ActionsMenu` (modifier, renommer via `openLabelForm`, dupliquer (`duplicateRowsAction` : copie enregistrée puis son éditeur ouvert par `onEdit(copie)` sur la copie que l’API rend), largeur, `moveEntries`, « Déplacer vers… », exports image/PDF/CSV/PDF de données, supprimer via `confirmDestructive`) ; enregistre sa fonction de capture dans `captures` (dessin hors écran par portail à la taille demandée). `readOnly` sur un tableau archivé. Période affichée : `ChartPeriodNav` quand `movableChartPeriod` (état local `moved`, remis à zéro pendant le rendu quand la période enregistrée ou `movable` change) ; configuration enregistrée (`parseChartConfig`) et affichée (`{ ...saved, period }`) mémorisées (`useMemo`), pour que `useChartData` ne recalcule pas à chaque rendu ; elle sert au dessin, à la description, aux données et à tous les exports. En-tête : titre et période dans un groupe qui passe à la ligne sur une carte étroite. |
| `moveTab`, `askLabel`, `confirmDelete`, `openEditor`, `exportDashboard` (dans `DashboardBoard`) | Déplacement d’onglet (index parmi tous les tableaux, archivé ou d’un projet archivé refusé avec `notifyError(ARCHIVED_MESSAGE)`), création/renommage, suppression confirmée, ouverture de `ChartEditor` dans `openFormPanel` (taille `lg` ; un graphique, ou la source d’un nouveau, ou un graphique proposé), PDF de tous les graphiques.                                                                                                                                                                                                        |

### `components/ChartEditor.tsx`

| Export                                                                  | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ChartEditor({ dashboardId, chart?, source, proposed?, scope, context, onDone })` | Éditeur dans le panneau latéral (`proposed` : titre et configuration d’un nouveau graphique proposé) : source (`offeredSources` : Facturation masquée en PERSO ; trésorerie et budgets dans une section de la trésorerie ; absente dans une section de la facturation, `scope.section`), type (pas d’anneau pour les budgets), « Regrouper par » (`BUDGET_BUCKETS` dès qu’une source est les budgets), sprint et « Reste à faire » d’un burndown, axe, mesure, « Regrouper par », période quand le graphique la lit (`chartReadsPeriod` : axe de dates, ou trésorerie sur tout axe ; `Select` glissant pour les tâches, `CalendarPeriodPicker` sinon ; « Regrouper par » sur un axe de dates seulement), séries, cumulé, pleine largeur, `SourceFilters` (pour les budgets : leur sens, et un rappel de ce qu’ils comptent), `DatasetsEditor`, erreur de validation, aperçu `ChartView`. Formulaire `useAppForm` sur `chartFormSchema` (titre, configuration, largeur). Nouveau graphique (de la source `source`) : `FormActions` « Ajouter le graphique » (`createChart`, `formCallbacks`), au pied du panneau. Graphique existant : enregistré dès qu’il change (`useFieldSave`, le champ changé seulement par `updateChart`, `SaveStatus` dans l’en-tête) ; `change(changes, typing?)` met la configuration dans le formulaire et l’enregistre aussitôt, ou en quittant le texte en cours de saisie (`typing` ; `change({})` en le quittant) ; une configuration qui ne valide pas n’est pas enregistrée (son erreur en alerte) ; le graphique du cache (`useDashboards(scope)`) suivi ; configuration enregistrée lue par `parseChartConfig` ; tableau archivé : lecture seule. Changer de source repart de `defaultChartConfig` et fait suivre le titre par défaut (`NEW_CHART_LABELS`), enregistrés ensemble. Disposition `DetailLayout` (`stickyMain` : la colonne principale reste en vue sous la ligne du titre pendant que les réglages défilent) : en-tête, le titre du graphique, fixe (renommé depuis son menu), et « Enregistré » ; principal, la source, l’aperçu, ce qui est compté et l’erreur de validation ; côté, les groupes « Graphique » (type, sprint, axe, mesure, « Regrouper par », période, séries, cumulé, pleine largeur), des éléments comptés (titre « Tâches comptées », « Documents comptés », « Mouvements comptés » ou « Budgets comptés », précédé de « Jeu principal — » avec plusieurs jeux ; réductible) et « Jeux de données et comparaisons » (réductible, leur nombre en résumé) ; un groupe réduit dont un champ de la configuration est en erreur (`FILTER_FIELDS`, `DATASET_FIELDS`, chemins des erreurs de `chartConfigSchema`, `hasFieldError`) se développe. |

Internes : `TYPE_LABELS` (libellés des types), `interface ChartEditorProps`. Valeurs du formulaire : `chartValues` (`lib/chart-data.ts`). Période des tâches : `Select` sur `ROLLING_PERIOD_OPTIONS`.

### `components/DatasetsEditor.tsx`

| Export                                        | Rôle                                                                                                                                                                                                                                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DatasetsEditor({ config, change, context, section })` | `change(changes, typing?)` : comme celui de `ChartEditor` (les libellés tapés : `typing`, enregistrés en les quittant). Jeux de données supplémentaires (accordéon : libellé, source (`offeredSources` ; absente dans une section de la facturation), mesure, date, type de dessin, « Empiler sur » (les seules cibles permises par `stackIssue` ; `stackOn` interne : les jeux empilés sur lui passent sur sa nouvelle racine), séries, filtres, retrait : les jeux empilés sur lui ne s’empilent plus) et comparaisons (libellé, ratio/différence, type, A, B) ; boutons « Dupliquer le jeu principal », « Nouveau jeu », « Comparer deux jeux ». Utilisé par `ChartEditor`. |

Internes : `COMPARISON_LABELS`, compteur `datasetCount` et `newId(prefix)` (identifiants `d…` / `c…`), `interface DatasetsEditorProps`, fonctions `setDataset`, `addDataset(source | null)`, `removeDataset`, `addComparison`, `setComparison`.

### `components/CalendarPeriodPicker.tsx`

| Export                                      | Rôle                                                                                                                                                                                                                        |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CalendarPeriodPicker({ value, onChange })` | Période d’un graphique de facturation ou de trésorerie, montrée et gardée telle qu’enregistrée : liste groupée « Calendaire » (courante / précédente / choisie de l’échelle) et « Glissante » (`ROLLING_PERIOD_OPTIONS`, celles des tâches) ; sur une période calendaire, l’échelle (mois, trimestre, année) et, pour une période choisie, `MonthField` ou `YearPickerInput`. Utilisé par `ChartEditor`. |

Internes : `CHOSEN` (noms « Mois choisi »…), `which(scale)` (options de la liste).

### `components/ChartPeriodNav.tsx`

| Export                                       | Rôle                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ChartPeriodNav({ chart, saved, shown, part?, onChange })` | `part` (`periodPartNames(config).of`) : « Revenir à la période enregistrée de la trésorerie » (« … des budgets »), « Période précédente / suivante de la trésorerie ».  Période affichée d’un graphique, dans l’en-tête de sa carte : `PeriodNav` `compact` avec `item={chart}` (« Revenir à la période enregistrée » = `onChange(null)`, inactif quand `shown === saved`), flèches `shiftChartPeriod(shown, ±1)`, `PeriodPicker` `compact` selon `chartPeriodPick` (mois, année, ou dernier jour d’une période glissante, `chartPeriodAt`). Une période qui couvre les jours de la période enregistrée (`sameChartPeriod`) la redonne (`null`). Utilisé par `ChartCard`. |

Interne : `interface ChartPeriodNavProps`.

### `components/ChartView.tsx`

| Export                                                       | Rôle                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ChartView` (`forwardRef`, props `config`, `data`, `height`) | Dessin Mantine Charts (montants en euros, `PERCENT_MEASURES` en % ; piles des graphiques mixtes avec `stackOffset: 'sign'`, les négatifs sous zéro) : `CompositeChart` pour plusieurs jeux (axe de droite en % pour les ratios, piles par jeu), `DonutChart`, `LineChart` (burndown linéaire), `AreaChart` (empilé par séries, sauf par budget), `BarChart` (empilé, valeurs négatives sous zéro). État vide `EmptyState`. Le `ref` contient le SVG lu par les exports. Utilisé par `ChartCard` et `ChartEditor`. |

Interne : `MixedTooltip` (infobulle des graphiques mixtes, chaque série dans son unité), `interface ChartViewProps`.

### `components/TransferChartForm.tsx`

| Export                                                     | Rôle                                                                                                                                                                                                               |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TransferChartForm({ chart, scope, context, onDone })` | Déplacement vers un autre tableau : destination (général, trésorerie ou facturation quand leur section prend toutes les sources du graphique — `sectionChartIssue`, facturation absente en PERSO —, ou projet non archivé, arbre `treeSelectProps` ; `destinationScope` et `SECTION_DESTINATIONS` internes), tableau cible non archivé (ou message de création ; trésorerie et facturation sans tableau : message et « Déplacer » désactivé), mutation `transferChart`. Ouvert depuis `ChartCard`. |

Interne : `GENERAL` (valeur de la destination générale), `interface TransferChartFormProps`.

### `components/ImageExportForm.tsx`

| Export                                  | Rôle                                                                                                                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ImageExportForm({ onExport, onDone })` | Réglages de l’image PNG : thème, orientation, format, taille ; affiche la taille finale ; choix retenus dans `localStorage` (clé `ordo.dashboards.imageExport`). Ouvert depuis `ChartCard`. |

Internes : `interface ImageExportSettings`, `RATIOS` (16:9, 4:3, 3:2, A4, 1:1), `SIZES` (1280, 1920, 2560, 3840).

### `components/SourceFilters.tsx`

| Export                                               | Rôle                                                                                                                                                                                                                      |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SourceFilters({ source, config, detail?, context, change })` | Filtres des éléments comptés selon la source : tâches (recherche, tapée puis enregistrée en la quittant (`change(…, true)`, puis `change({})`), `TaskFilterBuilder`, tâches archivées), facturation (`DocumentFilters`), trésorerie (`TreasuryFilters` ; `detail` : l’axe ou les séries sont `categoryDetail`, la catégorie à détailler est demandée), le sens pour les budgets (`DirectionFilter` interne, « Mouvements » pour la trésorerie, « Budgets » pour les budgets). Utilisé par `ChartEditor` et `DatasetsEditor`. |

Internes : `type SourceFilterFields`, `type SourceFilterChange`, `DocumentFilters` (types, clients avec avatars via `listSelectProps`, statuts de suivi, avoirs en négatif, importés, brouillons), `TreasuryFilters` (comptes, catégories par ids en arbre via `categoryOptions` de la trésorerie, catégorie à détailler, sens, prévisionnel). Les valeurs archivées déjà choisies restent proposées (`unarchived`).

## `hooks/`

### `hooks/use-chart-data.ts`

Données d’un graphique (`scope` : `DashboardsScope`, la portée du tableau).

| Export                                 | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useChartData(config, scope, context)` | Hook central : découpe en jeux (`datasetParts`), charge ce que demandent les sources (colonnes de tâches `useTaskColumns`, statuts de fin de sprint, documents et importés, écritures, projection, comptes et réglages de trésorerie, lignes des budgets des mois de la période `useTreasuryBudgetChart`), filtre les tâches de la portée (`matchTasks`, avec un délai de 250 ms), calcule chaque jeu puis fusionne (`mergeDatasets`). Renvoie `{ data, isPending, error }`. Utilisé par `ChartCard` et `ChartEditor`. |

## lib/

### `lib/aggregate.ts`

| Export                              | Rôle                                                                                                              |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `SERIES_TYPE_LABELS`                | Libellés « Barres », « Courbe », « Aire ».                                                                        |
| `DIMENSION_LABELS`                  | Libellé de chaque axe ou champ.                                                                                   |
| `MEASURE_LABELS`                    | Libellé de chaque mesure.                                                                                         |
| `measureLabel(source, measure)`     | Libellé d’une mesure dans une source (« Solde » pour le solde de trésorerie).                                     |
| `countLabel(config, count)`         | « 3 tâches », « 3 documents », « 3 mouvements », « 3 budgets », « 3 points ».                                     |
| `NEW_CHART_LABELS`                  | Titre d’un nouveau graphique par source.                                                                          |
| `MONEY_MEASURES`                    | Mesures en euros (celles des budgets comprises, sauf « Consommé »).                                               |
| `interface ChartSeries`             | Série : nom, couleur, pointillés, type, axe Y, pile.                                                              |
| `interface ChartData`               | Données dessinées : lignes, séries, parts d’anneau, nombre compté (`taskCount`), `empty`, `mixed`, `percentAxis`. |
| `interface Key`                     | Valeur d’un champ (clé, libellé, ordre, couleur).                                                                 |
| `interface ChartRecord`             | Ce que l’agrégation demande d’un élément : `day`, `keys`, `value`.                                                |
| `none(label)`                       | Valeur « aucune » (grise, triée en dernier).                                                                      |
| `bucketOf(day, bucket, week)`       | Premier jour de la tranche (semaine depuis le premier jour de la semaine de l’espace `week`, reçue de `useChartData` qui la lit par `currentWeek`). |
| `nextBucket(start, bucket)`         | Tranche suivante.                                                                                                 |
| `bucketLabel(start, bucket)`        | « 3 nov. », « sem. 3 nov. », « nov. 2026 », « T4 2026 », « 2026 ».                                                |
| `periodRange(period, today, week)`  | Bornes `[début, fin[` d’une période (calendaire, plage `range:` d’un graphique déplacé via `shownRange`, glissante via `filterPeriod` avec la semaine de l’espace, ou nulles pour « all »). |
| `ROLLING_PERIOD_OPTIONS`            | Périodes glissantes (`CHART_PERIODS`) avec leur nom, pour un choix (`ChartEditor`, `CalendarPeriodPicker`). |
| `periodLabel(period)`               | Nom d’une période (« 12 derniers mois », « Ce mois-ci », « mars 2026 », plage d’un graphique déplacé « Du 11 juin au 9 sept. 2026 » par `periodInWords`…). |
| `aggregate(records, config, today, week)` | Répartit les éléments sur l’axe et les séries, mesure, cumule, complète les tranches vides ; produit `ChartData` (une série ou une part sans couleur prend `paletteColor` de son rang, `lib/chart-colors`). |
| `calendarParts(period)`             | Échelle et ancre d’une période calendaire (année courante pour une période glissante).                            |

Internes : `SERIES_NAMES` (nom de la série unique par mesure), `NONE_ORDER`, `ROLLING_LABELS`, `compareKeys`.

### `lib/chart-data.ts`

| Export                                 | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SOURCE_LABELS`                        | « Tâches », « Facturation », « Trésorerie », « Budgets ».                                                                                                                                                                                                                                                                                                                                                                                                       |
| `offeredSources(section, perso)` | Sources proposées pour un graphique ou un jeu de données : celles de sa section (`SECTION_SOURCES`), sinon toutes (pas « Facturation » en PERSO : `PRO_CHART_SOURCE`). Utilisé par `ChartEditor`, `DatasetsEditor` (contrôle masqué avec une seule source) et `DashboardBoard` (menu « Nouveau graphique »). |
| `proposedCharts(section)` | Graphiques proposés tels quels d’une section (`ChartValues`) : « Budget et réel » (`budgetActualChartConfig`, pleine largeur) dans la trésorerie, aucun ailleurs. Utilisé par `DashboardBoard`. |
| `describeChart(config, context)`       | Description en mots (sous-titre des cartes et des exports) ; nomme la période sur un axe de dates (avec le pas) et, sur un autre axe, quand le graphique la lit (`chartReadsPeriod` : trésorerie), « trésorerie : … » ou « budgets : … » quand seul ce jeu la suit (`periodPartNames`). |
| `periodPartNames(config)` | Noms de la partie d’un graphique qui suit seule sa période (`periodOnlySources`) : `{ name: 'budgets', of: 'des budgets' }`, « trésorerie », ou les deux ; null quand tout le graphique la suit. Utilisé par `describeChart` et `DashboardBoard` (`ChartPeriodNav`). |
| `chartValues(chart, section)`          | Valeurs de l’éditeur d’un graphique : titre, configuration enregistrée telle quelle (`parseChartConfig`, la période que montre la carte, jamais convertie), largeur ; `type ChartValues`. Utilisé par `ChartEditor`.                                                                                                                                                                                                                                                                                                                                                                                        |

Interne : `BUCKET_LABELS`.

### `lib/datasets.ts`

| Export                           | Rôle                                                                                                                                   |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `datasetParts(config)`           | Jeu principal puis jeux supplémentaires, chacun en configuration complète sur l’axe du graphique.                                      |
| `mergeDatasets(results, config)` | Un seul `ChartData` mixte : séries de chaque jeu (noms rendus uniques ; un jeu en pourcentage, `PERCENT_MEASURES`, sur l’axe de droite, vide là où il manque ; un jeu empilé sur un autre, `stack`, dans la pile de sa racine), lignes jointes par axe, comparaisons calculées sur les totaux. |

Internes : `interface DatasetPart`, `compare(kind, a, b)`.

### `lib/task-records.ts`

| Export                                                    | Rôle                                                                                                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `interface SprintView`                                    | Tâches telles qu’à la fin des sprints terminés (correspondances, statuts, tâches en plus).                                            |
| `taskChartData(tasks, config, context, today, week, bySprint?)` | Données d’un graphique de tâches (burndown à part) ; par sprint, une entrée par sprint correspondant avec le statut de fin de sprint. |

Internes : `CATEGORY_LABELS`, `taskDay`, `groupKeys` (valeurs de chaque champ), `valueOf` (1, `leafEffort`, heures suivies), `burndown`.

### `lib/finance-records.ts`

| Export                                                                     | Rôle                                                                                                                                             |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `documentChartData(documents, imported, config, context, projects, today, week)` | Données d’un graphique de facturation.                                                                                                           |
| `treasuryChartData(input)`                                                 | Données d’un graphique de trésorerie (`input.today`, `input.week` : la semaine de l’espace) (mouvements réels et attendus, une prévision en brouillon (`draft`) hors des attendus, ventilation, compensation des liés part par part, `linkedEntryParts` de `@ordo/shared` ; les attendus par contexte, d’après les `parts` de la projection (ceux sur une carte à débit différé à leur date, jamais le prélèvement d’une carte, `CARD_DEBIT`) ; le non réparti sans contexte ; un mouvement entier dans son contexte ; une part dans chacune de ses catégories ; filtre de catégories par ids, sous-catégories comprises ; détail d’une catégorie) ; délègue le solde à `balanceChartData`. |
| `movementDirection(amount)` | Sens d’un mouvement dans les graphiques de trésorerie : « Entrées » à 0 € comme avant (`directionOf` met 0 en sortie). Utilisé par `treasuryChartData`. |
| `directionKeys(direction)`, `personKeys(row, memberById, relationById, missing)`, `contextKeys(contextId, contextById)` | Valeurs des champs « Entrée / sortie » (« Entrées » puis « Sorties »), « Membre ou relation » (relation après les membres, l’utilisateur d’abord ; inconnu : `missing`) et « Contexte » (« Quotidien » d’abord) d’un mouvement ou d’un budget. Utilisés par `treasuryChartData` et `budgetChartData`. |
| `categoryDetailKeys(categoryIds, detailId, paths)`                         | Valeur du champ « Détail d’une catégorie » d’une part qui a la catégorie détaillée : la combinaison de ses autres catégories (chemins triés joints par « + », clé `categorySetKey`), « [catégorie] seul » sans autre. Utilisé par `treasuryChartData`. |

Internes : `TYPE_ORDER`, `TYPE_COLORS`, `PROJECTION_KINDS`, `interface ChartDocument`, `paymentKeys`, `chartDocuments` (filtres et portée), `interface ChartMovement`, `balanceChartData` (solde par tranche, Réel / Prévu).

### `lib/budget-records.ts`

| Export | Rôle |
| --- | --- |
| `OUTSIDE_BUDGET`, `GLOBAL_BUDGET` | « Hors budget », « Global » : valeurs du champ « Budget » de ce qu’aucun budget ne couvre et des totaux. |
| `budgetChartData(input)` | Données d’un graphique des budgets, des lignes de `useTreasuryBudgetChart` (les mois dont le premier jour est dans la période, du sens choisi par `treasury.direction`) : par budget (axe ou séries), chaque budget (chemins de ses catégories, puis son bénéficiaire et son contexte quand des budgets du même ensemble en diffèrent), « Hors budget » et « Global » ; sinon les totaux seuls ; montants positifs par sens et pour un budget seul, nets sinon ; « Consommé » sur les sommes de chaque valeur (deux `aggregate`) ; nombre compté : les budgets de chaque mois. Utilisé par `useChartData`. |

### `lib/chart-table.ts`

| Export                                          | Rôle                                                                                                                                          |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `chartTable(data, config)`                      | Tableau des données (axe, séries ou parts), avec ligne de total quand elle a du sens (pas de cumul, de solde, de burndown ni de pourcentage ; une mesure `PERCENT_MEASURES` en colonnes de pourcentage). |
| `downloadChartCsv(table, title)`                | CSV (via `downloadCsv` de `lib/download`).                                                                                                    |
| `chartPdfTable(table, title, subtitle)`         | Le tableau tel que le PDF le montre (`PdfTable` de `lib/pdf-table`) : montants en euros, ratios en pourcentage, total. Envoyé par `downloadChartTablePdf` (`api/exports.ts`). |
| `ChartTable` (interface)                        | Tableau des données : colonnes, lignes brutes, colonnes en pourcentage, total, montants. |

### `lib/chart-image.ts`

| Export                                         | Rôle                                                                                                                                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type ExportScheme`                            | `current`, `light` ou `dark`.                                                                                                                                                         |
| `chartSizeFor(frame, legendItems)`             | Taille de dessin pour qu’une image remplisse un cadre donné (titre et légende compris).                                                                                               |
| `chartPng(container, title, legend, options?)` | PNG d’un graphique dessiné : copie le SVG avec ses styles calculés (dans le schéma demandé, sans repeindre la page), dessine titre, graphique et légende sur un canvas à l’échelle 2. |

Internes : `STYLES`, `SCALE`, `PAD`, `TITLE_HEIGHT`, `LEGEND_LINE`, `resolveColor`, `loadImage`, `withScheme`.

## Briques partagées utilisées

`SortableTabs`, `SortableGrid`, `useGridHandle`, `DragHandle`, `ActionsMenu`, `moveEntries`, `ActionButton`, `ActionsRow`, `AddItemButton`, `RemoveButton`, `EmptyState`, `ErrorAlert`, `ArchivedNotice`, `ArchivedBadge`, `ShowArchivedSwitch`, `BlockSkeleton`, `confirmDestructive`, `openFormPanel`, `openLabelForm`, `FormActions`, `LabeledField`, `BatchMultiSelect`, `treeSelectProps`/`treeOptions`, `listSelectProps`, `lib/archive`, `components/feedback/notify`, `lib/download`, `api/exports`, `lib/format`, `lib/periods`, `useAsyncAction`. Côté features : `TaskFilterBuilder`, `useTaskContext`, `useTaskColumns`, `matchTasks`, `leafEffort` (tâches), API facturation et trésorerie (`useTreasuryBudgetChart` pour les budgets), `categoryPaths` / `categorySetPaths` (trésorerie), `useActiveWorkspace`.
