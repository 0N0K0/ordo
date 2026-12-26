# Règles métier : espaces (PRO / PERSO) et changement d’espace

Règles des espaces de travail : création, type professionnel ou personnel, semaine, notifications d’un espace fermé, ordre, suppression, et la façon dont chaque requête est rattachée à un espace. Sources : `apps/api/src/services/workspaces/**`, `apps/api/src/workspace-context.ts`, `apps/api/src/db.ts`, `apps/api/src/graphql/modules/workspaces.ts`, `packages/shared/src/core/workspace.ts`, `packages/shared/src/dates/weeks.ts`.

L’authentification, les comptes et le partage entre utilisateurs sont décrits dans [Espaces et accès](workspaces-and-access.md).

## Cloisonnement des données

Sources : `apps/api/src/workspace-context.ts`, `apps/api/src/db.ts`.

- Toutes les données appartiennent à un espace, sauf les modèles partagés `Workspace`, `User`, `Session`, `AuthToken`, `RateLimit`, `AlarmRing`, `Countdown` et `PushSubscription` (`SHARED` dans `db.ts` ; une sonnerie et un minuteur gardent l’espace de leur élément, voir [Espaces et accès](workspaces-and-access.md)).
- Le client Prisma `prisma` est limité à l’espace courant : les lectures, mises à jour et suppressions sont filtrées par `workspaceId`, et les créations (y compris les créations imbriquées des relations) reçoivent l’espace courant ; une ligne créée par une relation dont la clé porte l’espace (les lignes d’un document créées avec lui) reçoit l’espace de la ligne d’où elle est créée, donné par Prisma (`workspaceGiven`, `db.ts`). L’espace d’une ligne ne change jamais.
- L’espace courant est porté par un `AsyncLocalStorage` (`runInWorkspace`, `currentWorkspace`, `currentWorkspaceId` ; `hasWorkspace` dit sans erreur si la requête en a un). Une requête sur des données d’espace hors de tout espace lève une erreur interne (« No workspace… »).
- `unscopedPrisma` sert aux modèles partagés et aux opérations qui traversent les espaces (liste des espaces, suppression…).
- `inTransaction(work, timeout?)` (`db.ts`) : tout ce que `prisma` exécute pendant `work` (dans les services appelés aussi, SQL brut et `$transaction` imbriqués compris) fait partie d’une seule transaction : tout est écrit ou rien (un échec annule tout). Appelée à l’intérieur d’une autre, elle en fait partie. Une requête faite par `unscopedPrisma` pendant `work` s’exécute hors de la transaction (elle ne voit pas ses écritures pas encore validées, et une écriture faite ainsi ne serait pas annulée) : seules des lectures y sont admises (ex. la vérification des créneaux et types d’autres espaces cités par une condition, `assertConditionSchedules`). Sert aux annulations qui enchaînent plusieurs écritures habituelles (annuler un transfert de tâches, `undoTaskTransfer` : aucune écriture par `unscopedPrisma` sur son chemin) ; les règles d’automatisation qu’elles déclenchent s’appliquent après la validation. Délai de 60 s par défaut (`timeout`, en millisecondes : l’import d’un tableau de tâches en ligne de commande donne 10 minutes).
- `afterCommit(job)` (`db.ts`) : lance un appel en tâche de fond à un autre service, qu’un retour en arrière ne pourrait pas défaire (ex. retirer des items GitHub, `forgetGithubItems`), une fois le travail écrit : tout de suite hors de `inTransaction` ; dedans, après sa validation, et jamais si elle échoue.
- Les scripts (seed, ligne de commande) entrent dans un espace avec `enterWorkspace`.

## Choix de l’espace d’une requête

Source : `services/workspaces/workspaces.ts` (`requestedWorkspace` : l'espace demandé, sinon le premier, sinon « Pro » créé pour un utilisateur connecté, ce que son appelant lui dit), `routes/http.ts` (`workspaceMiddleware` : l'en-tête, le cookie et la session de la requête).

1. En-tête `x-ordo-workspace`, sinon cookie `ordo_workspace`.
2. Si l’espace demandé n’existe pas : le premier espace dans l’ordre du sélecteur.
3. S’il n’existe aucun espace : pour un utilisateur connecté, un espace « Pro » de type `PRO` est créé comme tout nouvel espace (`ensureWorkspace` : mise en place et contextes partagés, voir [Création](#création)) ; une requête anonyme n’en crée pas et passe hors de tout espace (elle n’atteint que ce qui ne demande pas de session : connexion, `me`, réinitialisation du mot de passe… ; le reste la refuse, « Connexion requise. » ou 401). Hors de tout espace, l’utilisateur n’a pas de profil « Moi » (`meContributorId` rend `null`).
4. La connexion (`login`) d’une requête partie hors de tout espace crée de même l’espace « Pro » s’il n’y en a toujours aucun, et sa réponse est lue dedans (le profil « Moi » de l’utilisateur, `contributorId`).
5. Une seule création à la fois : les requêtes simultanées du même processus attendent la même création, et le verrou de création (`pg_advisory_xact_lock`), avec une nouvelle lecture du premier espace sous ce verrou, empêche un autre processus d’en créer un second.

La requête `currentWorkspaceId` rend l’espace retenu. Côté web, la fenêtre mémorise son espace et envoie l’en-tête à chaque requête (voir [Espaces, code web](../../web/features/cross-cutting/workspaces.md)).

## Types d’espace

`WORKSPACE_KINDS = ['PRO', 'PERSO']`.

- **PRO** : facturation, clients, société, catalogue.
- **PERSO** : ni facturation, ni clients, ni société. `requirePro(what)` (`services/workspaces/current-workspace.ts`) refuse les actions correspondantes avec « Indisponible dans un espace personnel (<what>). ». Appels actuels : `clients` (création d’un client), `facturation` (documents comptables, documents importés, factures récurrentes, une action de `company.ts`), `société` (`company.ts`), `catalogue` (`catalog.ts`).
- Agenda : seul un espace PRO avertit d’un évènement hors des créneaux de travail ; la condition de créneaux des tâches et routines est la même dans les deux types (sans condition : n’importe quand), voir [Agenda](../activities/calendar.md).

## Création

`createWorkspace({ label, kind })` :

- `label` : requis, coupé, 250 caractères au plus (`workspaceLabelSchema`, `TEXT_MAX`) : « Le libellé est requis. », « 250 caractères maximum. ».
- `kind` : `PRO` ou `PERSO`.
- Le nouvel espace va à la fin du sélecteur.
- La création, sa mise en place et ses contextes partagés forment une seule transaction, sous le verrou de création (`pg_advisory_xact_lock`) : personne ne voit un espace à moitié mis en place, et un échec n’en laisse aucun.
- Mise en place (`setUpWorkspace`), aussi rejouée à chaque changement de type : chaque domaine crée ses valeurs par défaut, par son service :
  - un contributeur « Moi » pour **chaque** utilisateur qui n’en a pas encore (`ensureMeContributor`, `services/people/contributors.ts`) ;
  - un calendrier par défaut (`resolveCalendarId`, `services/calendar/calendars.ts`) ;
  - pour un espace PRO : un statut de suivi pour chaque catégorie de suivi des documents, ceux déjà présents conservés (`ensureDocumentStatuses`, `services/accounting/document-statuses.ts`) ;
  - si l’espace n’a aucune unité d’achat : les unités usuelles (`ensureDefaultShoppingUnits`, `DEFAULT_SHOPPING_UNITS`, `services/shopping/shopping.ts`).
- À la création seulement : les contextes du budget partagés par les autres espaces y deviennent des contextes (`addSharedContexts`, voir [Trésorerie](../finances/treasury.md#contextes-et-leurs-périodes-éphémérides)).

## Modification

`updateWorkspace(id, { label?, kind? })` (`WorkspacePatch`) :

- Les champs changés seulement (libellé ou type), vérifiés comme l’espace entier, avec les mêmes validations qu’à la création ; seuls les champs donnés sont écrits ; espace introuvable : « Espace introuvable. ».
- Un type qui change vraiment refait la mise en place de l’espace (ci-dessus), dans la même transaction que le changement, sous le verrou de création : deux changements de type lancés ensemble ne créent pas deux fois les valeurs par défaut ; un libellé seul, ou le même type, rien d’autre.
- Passer de PRO à PERSO est refusé si l’espace a au moins un client, un document comptable ou un document importé, un article du catalogue (archivé compris) ou une fiche société (nommée, ou avec un logo : la fiche vide créée à sa première lecture ne compte pas). Le message nomme ce qui reste, dans cet ordre : « Cet espace a <…> : il ne peut pas devenir personnel. », avec « des clients », « des documents de facturation » (documents comptables et documents importés), « des articles du catalogue », « une fiche société », séparés par des virgules et « et » avant le dernier (ex. « Cet espace a des clients et une fiche société : il ne peut pas devenir personnel. »).
- Ne sont pas comptés, et restent en passant en personnel : les compteurs de numérotation des documents (`DocumentSequence`, réglage de la facturation, masqué en PERSO, repris s’il redevient PRO) ; les catégories de trésorerie des paiements de factures et des remboursements d’avoirs (portées par la fiche société, réglage masqué en PERSO ; sans document, rien n’y est prévu).
- Passer de PRO à PERSO retire la facturation des tableaux de bord, dans la même transaction (`dropBillingCharts`, `services/dashboards/dashboards.ts`), archivés compris : les tableaux de bord de la page Facturation (section `ACCOUNTING`) sont supprimés avec leurs graphiques ; un graphique dont la source est la facturation (`documents`, `PRO_CHART_SOURCE`) est supprimé ; un graphique d’une autre source perd ses jeux de données de facturation, un jeu empilé sur l’un d’eux s’empile sur lui-même et une comparaison de l’un d’eux est retirée (`chartWithoutSource`, `@ordo/shared`). Compté pour sa confirmation par la requête `personalSwitchLosses(id)` (`{ dashboards, charts, trimmedCharts }` : tableaux supprimés, graphiques supprimés, graphiques qui perdent des jeux ; tout à 0 pour un espace déjà personnel ; refusée comme le passage lui-même, « Cet espace a … : il ne peut pas devenir personnel. » ; « Espace introuvable. ») ; voir [Tableaux de bord](../resources/dashboards.md).
- Passer de PERSO à PRO est toujours possible ; la mise en place crée alors les statuts de suivi.

## Semaine

`setWorkspaceWeek(id, { start, end })` (`weekSpanSchema`) : premier et dernier jour, de 1 (lundi) à 7 (dimanche). Par défaut lundi → dimanche (`DEFAULT_WEEK`).

- Longueur (`weekLength`) : nombre de jours de `start` à `end` inclus ; si `end` = `start`, la semaine fait **8 jours** et les semaines se chevauchent ce jour-là.
- Une valeur illisible en base est lue comme la semaine par défaut (`readWeek`).
- Elle vaut pour tout l’espace. Écran (section « Semaine » des paramètres de l’agenda, des chronos et de l’onglet « Temps » d’un projet) : voir [Paramètres](../../features/cross-cutting/settings.md#agenda---paramètres-de-lagenda-).
- Elle sert à la vue semaine de l’agenda, aux périodes « cette semaine » des filtres, au temps prévu, à l’accueil, aux tableaux de bord et à l’envoi programmé des mails. Les sélecteurs de date ne la suivent pas (voir [Règles d’expérience utilisateur](../../ux.md#dates-lisibles)). Voir [Dates](dates.md).

## Notifications d’un espace fermé

`setWorkspaceNotifications(id, sources)` : choix parmi `NOTIFICATION_SOURCES = ['MAILS']` (nouveaux mails), doublons retirés. Les alarmes et les rappels des tâches, routines et évènements ne sont pas un choix : ils sonnent quel que soit l'espace ouvert. Ces notifications sont données par le navigateur tant qu'un **autre** espace est ouvert (voir [Espaces, fonctionnalités](../../features/cross-cutting/workspaces.md)).

## Ordre

`moveWorkspace(id, index)` : réordonne le sélecteur (« Espace introuvable. » si l’id n’existe pas). La requête `workspaces` les rend par position.

## Suppression

`deleteWorkspace(id)` :

- Toute la suppression forme une seule transaction, sous le verrou de création (`pg_advisory_xact_lock`, la même clé que la création) : le compte des espaces, les suppressions et celle de la ligne de l’espace ; deux suppressions lancées ensemble ne suppriment pas les deux derniers espaces, et un échec ne laisse pas un espace vidé.
- Le dernier espace ne peut pas être supprimé : « Le dernier espace ne peut pas être supprimé. ».
- Dans l’espace, une transaction supprime d’abord ce que d’autres lignes empêchent de supprimer, chaque domaine par son service, dans cet ordre : affectations et mouvements de trésorerie puis cartes à débit différé (`deleteAllTreasuryMoves`, `services/treasury/treasury.ts`), lien source des documents comptables puis documents comptables (`deleteAllAccountingDocuments`, `services/accounting/accounting-documents.ts`), compte d’encaissement des documents importés (`releaseAllCollectionAccounts`, `services/accounting/imported-documents.ts` : un compte sur lequel des documents sont à encaisser ne se supprime pas). Puis la suppression de l’espace emporte tout le reste en cascade, avec les sonneries et les minuteurs de l’utilisateur lancés depuis cet espace (`AlarmRing`, `Countdown` : leur `workspaceId`).
- Les boîtes mail elles-mêmes restent sur leur serveur (seules les données d’Ordo partent).

## Colonnes par défaut des nouvelles vues

Source : `tableColumnDefaults(tableKey)` / `setTableColumnDefaults(tableKey, input | null)` (`services/workspaces/workspaces.ts`), `tableColumnDefaultsSchema`, `readTableColumnDefaults`.

- Par espace et par tableau de données (sa clé `tableKey`, celle de ses vues : minuscules, chiffres et « - », 64 au plus, « Tableau invalide. ») : ordre des colonnes, colonnes masquées, colonnes figées (`pinnedColumns`) et colonne de l’arbre (`treeColumn`, `null` : le libellé ; un tableau en arbre seulement) avec lesquels démarrent les nouvelles vues du tableau (200 colonnes au plus, identifiants de 64 caractères au plus ; 100 colonnes figées au plus, refusées au-delà ; une valeur stockée invalide des colonnes figées ou de la colonne de l’arbre est lue comme aucune). La colonne `label` n’est jamais masquée. Le même réglage vaut pour les vues de la page et celles des projets.
- `null` revient aux colonnes de l’application pour ce tableau (l’écran l’envoie quand rien n’est choisi : ordre et colonnes figées vides, libellé pour l’arbre) ; les autres tableaux gardent les leurs.
- Stocké dans `Workspace.tableColumns`, une valeur par clé de tableau ; 200 tableaux au plus (« Trop de tableaux ont des colonnes par défaut. »).
- Les vues déjà créées gardent leurs colonnes.
- Tests : `apps/api/test-db/table-column-defaults.test.ts`.

Écran (section « Colonnes des nouvelles vues », « Colonnes par défaut » d’une vue, inventaire des tableaux et des paramètres où chacun se règle) : voir [Paramètres](../../features/cross-cutting/settings.md#colonnes-des-nouvelles-vues).

## Tâches de fond par espace

Source : `forEachWorkspace`, `scheduleJob`, `schedulePerWorkspace` (`services/workspaces/jobs.ts`).

- `forEachWorkspace(job)` exécute une tâche dans chaque espace, l’un après l’autre ; une erreur dans un espace est journalisée (« Workspace « X »: ») sans arrêter les autres.
- `schedulePerWorkspace(label, job, { delay, interval })` lance la tâche `delay` ms après le démarrage puis toutes les `interval` ms ; un échec est journalisé (« <label> en échec. ») et le tour suivant a lieu quand même. Liste des tâches : [Tâches de fond](background-jobs.md).

## Contributeur « Moi »

Source : `services/people/contributors.ts`, appelé par la mise en place d’un espace et par la création du compte.

- `meContributorId(userId)` : contributeur lié à l’utilisateur dans l’espace courant.
- `ensureMeContributor(user)` : le crée s’il manque (voir [Projets › Contributeurs](projects.md#contributeurs)).
