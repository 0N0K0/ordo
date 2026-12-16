# Modèle de données

Chaque notion du modèle de données d’Ordo : sa définition, son seul endroit (table de `apps/api/prisma/schema.prisma` et fichier de service qui l’écrit), sa forme (champs clés, JSON et leur forme) et ses invariants (contraintes de la base, règles toujours vraies). Le détail des règles est dans la page de règles métier citée ; cette page ne le recopie pas. Les mots employés sont ceux du [Glossaire](glossary.md) ; où vit chaque sorte de code : [Architecture](architecture.md).

## Règles du modèle

Règles de tout changement du modèle (elles sont aussi dans `CLAUDE.md`) ; un écart du code actuel est relevé dans [Écarts relevés](discrepancies.md#modèle-de-données), jamais corrigé en passant.

- **Une notion, un seul endroit** : une notion vit dans une seule table (ou un seul champ), écrite par les services d’un seul domaine (`services/<domaine>`) ; les autres domaines la lisent ou appellent ces services, sans la recopier ni l’écrire.
- **Pas d’identifiant d’une autre ligne dans du JSON** : un lien vers une autre ligne est une clé étrangère (colonne ou table de liaison), que la base vérifie et nettoie à la suppression ; un JSON ne garde que des valeurs qui n’appartiennent qu’à sa ligne.
- **Un identifiant stable, jamais une position** : une ligne ou un élément est désigné par son identifiant (ou par une valeur qui ne change pas, comme le jour d’une occurrence), jamais par son rang dans une liste, qui change quand on en ajoute, retire ou déplace un.
- **Un changement de format = une migration** : quand la forme d’une donnée change, une migration (`apps/api/prisma/migrations`, à la suite, PostgreSQL 9.6) convertit les lignes existantes ; le code ne lit que la forme en vigueur, jamais l’ancienne « au cas où ».
- **Les contraintes en base** : ce que la base peut garantir (unicité, clé étrangère, non nul, une seule cible parmi plusieurs) est une contrainte de la base, pas seulement une vérification du service.

## Ce qui vaut pour toutes les tables

- **Identifiant** : `id`, texte (`cuid()`), sauf les tables de liaison, dont la clé est la paire (ou le triplet) de leurs colonnes.
- **Espace** : toute ligne appartient à un espace (`workspaceId`, rempli par le client Prisma étendu de `apps/api/src/db.ts`, suppression en cascade avec l’espace), sauf `Workspace`, `User`, `Session`, `AuthToken`, `RateLimit`, `AlarmRing`, `Countdown` et `PushSubscription`, qui sont à l’utilisateur (une sonnerie et un minuteur gardent l’espace de leur élément, clé étrangère facultative : ils partent avec lui). L’espace d’une ligne ne change jamais. Voir [Espaces de travail et accès](business-rules/cross-cutting/workspaces-and-access.md).
- **Clés étrangères** : entre deux tables d’espace, une clé porte l’espace : `(cléId, workspaceId)` → `(id, workspaceId)`, sur un unique `@@unique([id, workspaceId])` de la table désignée (relation Prisma `fields: [cléId, workspaceId], references: [id, workspaceId]`) ; la base refuse une ligne qui désigne une ligne d’un autre espace. Une clé vidée quand la ligne désignée est supprimée (`SetNull`) garde sa clé simple, qui la vide, et reçoit en plus la clé avec l’espace, vérifiée à la fin de la transaction (relation `<champ>InWorkspace`, `onDelete: NoAction`, `DEFERRABLE INITIALLY DEFERRED` dans la migration, que Prisma n’écrit pas) : lue et écrite par la relation simple ; PostgreSQL 9.6 ne sait pas vider une partie seulement d’une clé composée. Restent simples, parce qu’elles désignent exprès une ligne d’un autre espace : l’abonnement à un calendrier (`CalendarSubscription.calendarId`) ou à un type de créneau (`WorkScheduleSubscription.typeId`) d’un autre espace, et le contexte de budget fait d’un type d’éphémérides partagé par un autre espace (`TreasuryContext.scheduleTypeId`). Un minuteur (`Countdown`, à l’utilisateur, espace facultatif) lancé pour un élément a l’espace de cet élément (contrainte `Countdown_item_workspace_check`) : sans espace, sa clé ne vérifierait rien. Les tables de liaison implicites (`_TaskCategories`…) n’ont pas d’espace : le service seul le tient (voir [Écarts relevés](discrepancies.md#modèle-de-données)).
- **Archivage** : `archivedAt` (date, nul : actif) ; `archivedByCascade` sur les éléments archivés avec leur parent. Voir [Archivage](business-rules/cross-cutting/archiving.md).
- **Ordre manuel** : `position` (entier). Voir [Ordre manuel](business-rules/cross-cutting/ordering.md).
- **Libellé, nom, unicité** : `label` pour tout libellé, `name` pour les personnes ; les libellés uniques le sont par une contrainte de la base, `@@unique` ou, pour les lieux de premier niveau, l’index unique partiel `Place_top_label_key` (liste dans [Nommage](business-rules/cross-cutting/naming.md#unicité)) ; le service vérifie d’abord les calendriers et les lieux de premier niveau, pour son message sous le champ.
- **Nombres** : un nombre qui n’est pas entier (prix unitaire, quantité, multiplicateur, taux, remise, budget, seuil de stock, ligne de répartition en pourcentage) est une colonne `@db.Decimal(p, 5)` : 5 décimales (`NUMBER_DECIMALS`). Restent au centime les montants de l’argent qui bouge et les totaux des documents comptables : montant d’un mouvement de trésorerie (`TreasuryEntry.amount`, ce qu’attendait une part réalisée `realizedExpected`), affectation (`TreasuryAllocation.amount`), solde d’ouverture d’un compte, totaux d’un document (`AccountingDocument.total*`, 2 décimales) et d’un document importé (`ImportedDocument.total*`) : saisis à 2 décimales, calculés en centimes. Une ligne de répartition en montant est une part du montant du mouvement : saisie au centime, dans la même colonne que les pourcentages.
- **Jours et heures** : un jour est une colonne `@db.Date` (ou `"YYYY-MM-DD"` dans un JSON), une heure du jour un texte `"HH:MM"` à l’heure de Paris. Voir [Dates](business-rules/cross-cutting/dates.md).
- **Répétition** : un JSON `recurrence` (la règle commune, son rythme seul) et un JSON `exceptions` à côté (`[{ date, to?, kind, … }]` ; pour les évènements, la table `CalendarEventException`), jamais les exceptions dans la règle ; les cas (`cases`) d’un créneau, d’une routine ou des horaires d’une tâche ont la même forme partout. Schémas : `packages/shared/src/dates`. Voir [Dates](business-rules/cross-cutting/dates.md#répétitions).
- **Écriture JSON** : un JSON est validé par son schéma de `@ordo/shared` avant d’être écrit, et écrit par `toJson` (`services/core/json.ts`). Exception : la fusion d’une catégorie remplace son identifiant dans toute valeur JSON de l’espace (`mergeCategories`, `withIdsReplaced`, voir [Catégories](business-rules/cross-cutting/categories.md#fusion)).
- **Filtres enregistrés** : exception à la règle des identifiants dans du JSON, les filtres enregistrés (vues `TaskView.config`, graphiques `DashboardChart.config`, « Ma journée » `UserWorkspaceSettings.myDay`, dossiers de recherche `MailSearch.criteria`) gardent les identifiants des valeurs choisies ; la suppression d’un élément les en retire, dans sa transaction, et une relation transformée en membre y est remplacée par son contributeur (`services/workspaces/saved-filters.ts`, sur `withReferencesRewritten` de `services/core/json.ts`). Voir [Filtres enregistrés](business-rules/cross-cutting/archiving.md#filtres-enregistrés).
- **Listes de réglages** : les listes simples (couleur, image, libellé, ordre) suivent les règles communes de `services/core/settings-lists.ts` (`SETTINGS_LISTS`), `labels.ts` et `trees.ts`, mais leurs lignes sont écrites par le service de leur domaine (`<LISTE>_ROWS`), où restent aussi leurs règles propres.
- **Image** : `Icon` (octets à part, pour que les listes ne les chargent pas), liée par `iconId` (supprimée : `iconId` vidé) ; écrite par `services/core/icons.ts`.
- **Contraintes des migrations seulement** : Prisma n’écrit ni les contraintes `CHECK` ni les index uniques partiels ; ils sont dans les migrations (`apps/api/prisma/migrations`), nommés dans le commentaire du champ de `schema.prisma` et dans les invariants ci-dessous (`TaskView_single_default`, `Checklist_eventId_single_key`, `…_check`). Chaque migration qui en ajoute un donne en tête la requête, en lecture seule, qui compte les lignes qui le violeraient : la migration ne change aucune donnée et échoue tant qu’il en reste. Le service vérifie la même règle avant d’écrire (son message) ; la base est le filet.

## Transversal

### Espace

- **Définition** : espace de travail séparé, professionnel (`PRO`) ou personnel (`PERSO`) ; toutes les données lui appartiennent.
- **Où** : `Workspace` ; `services/workspaces/workspaces.ts` (création, mise en place, suppression), `services/workspaces/current-workspace.ts` (espace de la requête, ses réglages rangés dans ses colonnes : `patchCurrentWorkspaceSetting`, appelé par l’agenda pour le type par défaut des créneaux et l’aspect des anniversaires).
- **Forme** : `label`, `kind` (`PRO` / `PERSO`), `position`, `notifyElsewhere`, `weekStart` / `weekEnd`, réglages des créneaux sans type et des anniversaires ; `tableColumns` JSON `{ [tableKey]: { columnOrder, hiddenColumns } }` (colonnes de départ des nouvelles vues).
- **Invariants** : supprimer un espace supprime tout son contenu (cascade) ; le dernier espace ne se supprime pas ; un espace PERSO n’a ni clients ni facturation.
- **Règles** : [Espaces](business-rules/cross-cutting/workspaces.md), [Espaces de travail et accès](business-rules/cross-cutting/workspaces-and-access.md).

### Utilisateur, session, réglages de l’utilisateur

- **Définition** : compte qui se connecte ; ses sessions, ses jetons envoyés par mail, ses compteurs de tentatives, ses réglages par espace.
- **Où** : `User` (`services/account/account.ts`, créé par `createAccount` ; ses réglages de sonnerie écrits par `setRingSettings`, appelé par `services/tasks/alarm-rings.ts`), `Session` (`services/account/sessions.ts`), `AuthToken` (`services/account/account.ts`), `RateLimit` (`auth/rate-limit.ts` : écrite par la bibliothèque `rate-limiter-flexible` elle-même, `RateLimiterPrisma`, sans `prisma.<modèle>.create…` que la garde `NO_WRITE_OUTSIDE_SERVICES` verrait ; seule exception à l'écriture par les services), `UserWorkspaceSettings` (`services/calendar/my-day-settings.ts`).
- **Forme** : `User` : `username`, `email`, `passwordHash`, `ringSettings` JSON (sonnerie des alarmes). `UserWorkspaceSettings.myDay` JSON `{ tasks, routines, schedules, hiddenCalendarIds, hiddenScheduleIds, filters }` (lu par `readMyDaySettings`).
- **Invariants** : `username` et `email` uniques dans l’application ; `tokenHash` unique ; une ligne de réglages par utilisateur et espace (`@@unique([workspaceId, userId])`) ; tout part avec l’utilisateur (cascade).
- **Règles** : [Espaces de travail et accès](business-rules/cross-cutting/workspaces-and-access.md#compte-et-utilisateurs).

### Personnes : contributeur, relation

- **Définition** : un **contributeur** est une personne de l’équipe (PRO) ou du foyer (PERSO), assignable aux tâches, routines et évènements, l’utilisateur compris (« Moi ») ; une **relation** (« proche » en PERSO) est une personne hors de l’équipe ou du foyer, pour qui sont des lignes, budgets et éléments.
- **Où** : `Contributor` (`services/people/contributors.ts`, y compris le profil « Moi » : `ensureMeContributor`, appelé à la mise en place d’un espace et à la création du compte, l’appartenance à l’équipe ou au foyer écrite pour la trésorerie, `setTeamMember`, qui fait donner au contributeur d’une relation devenue membre les lignes de la relation par le service de chacune (`replaceRelationInEvents`, `replaceRelationInTasks`, `replaceRelationInRoutines`, `replaceRelationInShopping`, sur `replaceLinkedRow` de `services/core/relations.ts`), `updateMemberOwnDetails`, et le login GitHub, `setGithubLogin`) ; `TreasuryRelation` (`services/treasury/treasury-team.ts`, y compris son lien à un contributeur, `linkRelationToContributor` de `services/treasury/relation-links.ts`) ; liens entre eux : `services/people/contributor-links.ts`, membres : `services/people/members.ts`.
- **Forme** : `Contributor` : `name`, `handle` (identifiant de mention), `userId`, `githubLogin`, `teamMember`, `contactId` (contact client lié), `birthDate` (`YYYY-MM-DD` ou `--MM-DD`), JSON `birthdayReminders` `[{ before, at, days }]`, `emails`, `phones`. `TreasuryRelation` : `name`, `contributorId`, mêmes JSON.
- **Invariants** : `handle`, `githubLogin` et `userId` uniques dans l’espace ; un contact client au plus un contributeur (`contactId` unique) ; relation unique par nom et par contributeur dans l’espace ; un contributeur lié à un contact n’est pas membre (ni `teamMember` ni « Moi », contrainte `Contributor_contact_not_member_check`) et n’a aucune coordonnée sur sa ligne (`Contributor_contact_no_details_check`) ; un membre n’est lié à aucune relation (vérifié par le service : deux tables).
- **Coordonnées selon le lien** (date de naissance, rappels d’anniversaire, adresses mail, téléphones ; lues par `contributorDetails`, `services/people/contributor-links.ts`) : un seul enregistrement les tient pour une personne, selon ce à quoi le contributeur est lié.
  - Membre (`teamMember`, ou « Moi » par `userId`) : la ligne `Contributor` elle-même.
  - Relation (la `TreasuryRelation` dont `contributorId` est le sien) : la ligne de la relation ; celles de la ligne `Contributor` ne servent pas.
  - Contact (`contactId`) : le `ClientContact` (son seul `email` et ses `phones`, ni date de naissance ni rappels) ; celles de la ligne `Contributor` ne servent pas.
  - Aucun lien : aucune coordonnée ; celles de la ligne `Contributor` ne servent pas.
  - Un contributeur dont la ligne porte des coordonnées (un membre, ou un contributeur lié à rien qui a gardé les siennes) lié à une relation ou à un contact lui donne ses coordonnées (`linkedPersonDetails`, `services/core/person-details.ts`, écrit par `contributorLink`, et par `saveRelation` quand le lien est choisi depuis la fiche de la relation) : chacune passe à la relation ou au contact qui n’en a pas (la date de naissance quand il n’en a pas ; les rappels, les adresses mail, les téléphones, chaque liste quand la sienne est vide ; un contact sans `email` prend la première adresse, sans son libellé, un `email` de contact n’en ayant pas, par `updateClientContact`) ; les autres sont effacées, une fois confirmé ; sa ligne `Contributor` est vidée dans la même transaction que le lien (`updateContributor`). Un contributeur déjà lié à une relation ou à un contact n’en donne aucune en changeant de lien, et sa ligne, sans coordonnées, est vidée quand il quitte ce lien (lié à un contact, la base refuse toute coordonnée sur sa ligne : `Contributor_contact_no_details_check`) ; retiré de l’équipe ou du foyer sans autre lien, un membre garde les siennes sur sa ligne, inutilisées, qui servent de nouveau s’il redevient membre ou passent à la relation ou au contact auquel il est lié ensuite. La transformation d’un membre en relation et celle d’une relation en membre les font aussi passer d’une ligne à l’autre ([Personnes](business-rules/cross-cutting/people.md#lien-dun-contributeur)).
- **Règles** : [Personnes](business-rules/cross-cutting/people.md).

### Client, service, contact

- **Définition** : client d’un espace PRO (société ou particulier), ses services (départements, agences) et ses contacts.
- **Où** : `Client` (`services/projects/clients.ts`, ses coordonnées de facturation comprises : `updateClientDetails`), `ClientService` et `ClientContact` (`services/accounting/client-parties.ts`). Un client archivé ou restauré archive ou restaure avec lui ses contacts et leurs contributeurs, écrits par leurs services (`contactsArchivedAlongClient`, `contributorsArchivedAlongClient`, la même règle `archivedAlong` de `services/core/archive.ts`).
- **Forme** : `Client.kind` (`COMPANY` / `INDIVIDUAL`), `name` ou `firstName` / `lastName`, identifiants légaux, `address` JSON (adresse postale), `phones` JSON `[{ label, number }]` ; `ClientContact.serviceId`.
- **Invariants** : un service et un contact appartiennent à un client (cascade) ; un contact perd son service quand celui-ci est supprimé ; un client lié à un document comptable ne se supprime pas (`Restrict`).
- **Règles** : [Projets et clients](business-rules/cross-cutting/projects.md).

### Projet

- **Définition** : projet d’un espace, en arbre (sous-projets), éventuellement d’un client ; il porte les tâches, jalons, sprints, ressources, contributeurs.
- **Où** : `Project` (`services/projects/projects.ts`, arbre : `services/projects/project-tree.ts`) ; statuts `ProjectStatus` (liste de réglages, `services/projects/project-statuses.ts`) ; ses catégories sont les [catégories](#catégorie) utilisables pour les projets (`_ProjectCategories`) ; ressources `ProjectResource` (`services/projects/project-resources.ts`).
- **Forme** : `label`, `parentId`, `clientId`, `statusId`, `startDate` / `endDate`, `description` ; `ProjectResource.kind` (`FILE` / `LINK`), `url` ou `attachmentId`.
- **Invariants** : supprimer un projet supprime ses sous-projets et ses dossiers de recherche de mails (cascade), et laisse sans projet ses tâches, routines, évènements, temps, mouvements, listes d’achats et commandes (`SetNull`) ; statut unique par libellé dans l’espace ; libellé unique parmi ses frères, archivés compris : les sous-projets d’une même parente (`Project_workspaceId_parentId_label_key`), les projets racines d’un même client (`Project_client_top_label_key`) ou sans client (`Project_top_label_key`) ; une pièce jointe au plus une ressource.
- **Règles** : [Projets et clients](business-rules/cross-cutting/projects.md).

### Commentaire

- **Définition** : texte markdown écrit sur un élément ; ceux d’une tâche sont synchronisés avec GitHub.
- **Où** : `Comment` (`services/core/comments.ts`, qui écrit aussi ce que la synchronisation GitHub lui donne : `writeSyncedComment`, `addSyncedComment`, `deleteSyncedComment`, `addAppTaskComments`, `forgetGithubComments` ; appelés par `services/github/sync.ts` et `links-admin.ts`).
- **Forme** : `Comment.body` et une cible parmi `taskId`, `routineId`, `eventId`, `scheduleId`, `timeEntryId`, `shoppingListId`, `shoppingProductId`, `shoppingItemId`, `listItemId`, `documentId`, `importedDocumentId`, `catalogItemId`, `treasuryEntryId`, `budgetId`, `relationId`, `libraryDocumentId`, ou un mail par son en-tête Message-ID (`mailHeaderId`) ; `occurrenceDate` pour une occurrence d’une routine ou d’un évènement ; pour une tâche, son lien GitHub `githubCommentId`, `githubBody`, `githubAuthor`.
- **Invariants** : exactement une cible (contrainte `Comment_one_target_check` : `num_nonnulls` des colonnes de cible, `mailHeaderId` compris, égal à 1) ; supprimer la cible supprime ses commentaires (cascade), sauf ceux d’un mail (`mailHeaderId` est un en-tête Message-ID, sans clé étrangère : le mail reste sur son serveur) ; `githubCommentId` unique ; lien GitHub vide sauf sur une tâche (contrainte `Comment_github_task_check`).
- **Règles** : [Commentaires](business-rules/cross-cutting/comments.md).

### Pièce jointe

- **Définition** : fichier joint à un texte markdown, un mail lié, un document comptable, une ressource de projet ou un document de la bibliothèque.
- **Où** : `Attachment` (`services/core/attachments.ts` : `storeAttachment` pour un fichier envoyé, `storeFetchedFile` pour une pièce jointe d’un mail copié dans un projet, `deleteAttachment`).
- **Forme** : `filename`, `mimeType`, `size`, `data` (octets) ; `mailMessageId`, `accountingDocumentId`, `contentId` (image d’un mail).
- **Invariants** : un fichier envoyé : 10 Mo au plus, jamais vide ; une pièce jointe d’un mail copié : gardée entière, telle que le serveur la tient.
- **Règles** : [Fichiers et pièces jointes](business-rules/cross-cutting/files-and-attachments.md).

### Catégorie

- **Définition** : la liste unique « Catégories » de l’espace, en un arbre, partagée par les évènements, les tâches, les routines, les projets, les listes, la trésorerie et les achats ; chaque catégorie dit pour quoi elle est utilisable.
- **Où** : `Category`, écrite par `services/categories` seul (`categories.ts` ; fusion : `merge.ts` ; vérification « utilisable pour » des domaines : `usable.ts`) ; tables de liaison `_CalendarEventCategories`, `_TaskCategories`, `_RoutineCategories`, `_ProjectCategories`, `_ListCategories`, `_TreasuryEntryCategories`, `_TreasuryLineCategories`, `_TreasuryBudgetCategories`, `_InvoiceCategories`, `_CreditNoteCategories` (écrites par le domaine de l’élément, et par `mergeCategories` du côté de la catégorie, qui donne à la gardée les liens de la fusionnée) ; clés étrangères `categoryId` des produits, éléments de listes d’achats, de listes et de listes à cocher (une fusion les passe à la gardée par `replaceCategoryInShopping`, `services/shopping`).
- **Forme** : `label`, `color` (aucune : celle de sa parente), `iconId`, `parentId`, `position`, `archivedAt`, un usage par colonne : `forEvents`, `forTasks`, `forRoutines`, `forProjects`, `forLists`, `forTreasury`, `forShopping`.
- **Invariants** : libellé unique parmi ses sœurs (`@@unique([workspaceId, parentId, label])`) et parmi les catégories du premier niveau (index unique partiel `Category_top_label_key`, vérifié d’abord par le service) ; une sous-catégorie n’est utilisable que pour ce pour quoi sa parente l’est (déclencheur `Category_usages_check`), un usage décoché l’est sur ses sous-catégories (déclencheur `Category_usages_cascade`) ; supprimée, ses sous-catégories remontent d’un niveau (service ; `SetNull` en base), les liens partent (cascade), les produits et éléments restent sans catégorie (`SetNull`).
- **Identifiants gardés** : les catégories d’une tâche s’appellent `categories` dans les valeurs JSON qui les nomment (colonne du tableau des tâches dans les vues, les colonnes par défaut, l’agenda et « Ma journée » ; regroupement des graphiques ; colonne des conditions des règles des tâches) et `CATEGORIES` comme champ de ces règles (déclencheur, actions).
- **Règles** : [Catégories](business-rules/cross-cutting/categories.md).

### Lieu

- **Définition** : lieu enregistré (« Maison », « Bureau »), une adresse et son point, et ses zones.
- **Où** : `Place` (`services/core/geo.ts`).
- **Forme** : `label`, `address`, `lat` / `lon`, `parentId` (zone d’un lieu).
- **Invariants** : libellé unique parmi les zones d’un même lieu (`@@unique([workspaceId, parentId, label])`) ; parmi les lieux de premier niveau aussi, archivés compris (index unique partiel `Place_top_label_key`, vérifié d’abord par le service) ; supprimer un lieu supprime ses zones.
- **Règles** : [Lieux, adresses et trajets](business-rules/cross-cutting/geo.md).

### Liaison GitHub

- **Définition** : accès de l’espace à GitHub, et projet synchronisé avec un tableau GitHub Projects, dans les deux sens.
- **Où** : `GithubConnection`, `GithubProjectLink` (`services/github/links-admin.ts`, ses correspondances `GithubStatusOption`, `GithubPriorityOption`, `GithubTypeOption` par `services/github/link-options.ts`, seul à les écrire ; synchronisation : `services/github/sync.ts`, `iterations.ts`) ; `GithubPendingCommentDeletion`, commentaires GitHub à supprimer, leur commentaire de tâche supprimé dans Ordo (`services/github/comment-deletions.ts`, seul à l’écrire).
- **Forme** : `GithubConnection` : jeton chiffré. `GithubProjectLink` : `projectId`, ses correspondances en lignes (`statusOptions` / `priorityOptions` / `typeOptions`) : `GithubStatusOption` (`linkId`, `statusId`, `optionId`), `GithubPriorityOption` (`linkId`, `priorityId`, `optionId`), `GithubTypeOption` (`linkId`, `typeId`, `optionId` : option du champ ou type d’issue), `iterationIds` (itérations GitHub déjà vues), `iterationWritePending`, `lastSyncSummary` ; les tâches et les sprints gardent leurs identifiants GitHub et un `githubSnapshot` JSON (dernier état reçu), les commentaires de tâches leur `githubCommentId`. `GithubPendingCommentDeletion` : `githubCommentId` (identifiant GitHub du commentaire, sans clé étrangère : la tâche et le commentaire d’Ordo peuvent ne plus exister, GitHub supprime un commentaire par cet identifiant seul), `attempts`, `lastError`, `createdAt`.
- **Invariants** : une connexion par espace ; un projet au plus une liaison ; une correspondance par valeur Ordo et par liaison (clé `linkId` + id Ordo ; plusieurs valeurs peuvent partager une option), supprimée avec sa liaison et avec sa valeur Ordo (clés étrangères en cascade) ; `githubItemId`, `githubIterationId`, `githubCommentId` uniques (celui d’une suppression à faire, unique dans son espace : `workspaceId` + `githubCommentId`) ; `attempts` jamais négatif (`GithubPendingCommentDeletion_attempts_check`) ; une suppression à faire est écrite dans la transaction de la suppression du commentaire.
- **Règles** : [GitHub](business-rules/cross-cutting/github.md).

## Activités

### Tâche

- **Définition** : travail à faire, dans un projet ou non, en arbre (sous-tâches), fermée une fois faite ou annulée.
- **Où** : `Task` (`services/tasks/tasks.ts` ; héritage : `task-inheritance.ts`, horaires : `task-hours.ts`, copie : `task-copy.ts`, import : `task-import.ts`, colonnes GitHub et valeurs tirées de GitHub : `task-github.ts`, appelé par `services/github` ; date du changement des catégories des tâches dont une catégorie est fusionnée, supprimée ou renommée (`categoriesChangedAt`, la seule date des labels pour GitHub en plus de `updatedAt`), `markCategoriesChanged` du même fichier, appelé par `services/categories` ; tâche transformée avec une routine : `converted-tasks.ts`, appelé par `services/routines/conversion.ts` ; une relation devenue membre remplacée par son contributeur parmi les bénéficiaires, `replaceRelationInTasks`, appelé par `services/people/contributors.ts` ; une référence d’une condition de créneaux remplacée, `replaceTaskSlotConditionReference`, appelé par `services/calendar/slot-conditions.ts`) ; liens `TaskBlock` (« bloque ») et `TaskRelation` (« relative à ») dans `tasks.ts` ; historique des statuts `TaskStatusChange` (écrit par un déclencheur de la base).
- **Forme** : `number` (numéro dans le projet), `label`, `description`, `projectId`, `parentId`, `statusId`, `priorityId`, `typeId`, `milestoneId`, `minDate` (« Ouverture »), `deadline` (« Échéance »), `startDate` / `endDate`, `effort`, `duration`, `closedAt` / `closeReason` (`COMPLETED` / `NOT_PLANNED`), `inheritedFields` (champs suivis de la parente) ; JSON `hours` `{ cases, exceptions }` (« Horaires »), `slotCondition` (condition de créneaux, groupes « et » / « ou »), `reminders` `[{ before, at }]`, `deadTimes` `[{ label, minutes, ringtone? }]`, `links` `[{ url, label }]`.
- **Invariants** : numéro unique dans le projet (`@@unique([projectId, number])`, donné par le déclencheur `task_project_number`) ; une sous-tâche perd sa parente supprimée (`SetNull`) ; « bloque » est rangé `(blocker, blocked)`, « relative à » une fois par paire, la plus petite d’abord (`orderedPair` ; contrainte `TaskRelation_ordered_pair_check`, ordre des octets) ; une tâche ne se bloque pas et n’est pas relative à elle-même (contraintes `TaskBlock_not_self_check`, `TaskRelation_not_self_check`) ; un lien part avec l’une de ses tâches (cascade) ; une tâche fermée ne bloque plus. Exception voulue : l’historique des statuts (`TaskStatusChange.statusId`) garde l’identifiant du statut sans clé étrangère, encore là après la suppression du statut : c’est un historique, il dit ce qui a été, même quand ce statut n’existe plus.
- **Règles** : [Tâches](business-rules/activities/tasks.md), [Automatisations des tâches](business-rules/activities/task-automations.md).

### Statut, priorité, type de tâche

- **Définition** : listes de réglages qui qualifient les tâches (priorité et type servent aussi aux routines) ; un statut a une catégorie fixe (`TODO`, `IN_PROGRESS`, `DONE`, `CANCELLED`).
- **Où** : `TaskStatus`, `TaskPriority`, `TaskType` (listes de réglages ; `services/tasks/task-labels.ts`). Les catégories d’une tâche (plusieurs) sont les [catégories](#catégorie) utilisables pour les tâches (`_TaskCategories`).
- **Invariants** : libellé unique dans l’espace ; supprimé, il est retiré des tâches (`SetNull`).
- **Règles** : [Tâches](business-rules/activities/tasks.md).

### Jalon, sprint

- **Définition** : un **jalon** est une étape d’un projet, utilisable par les tâches de son arbre ; un **sprint** une période où sont planifiées des tâches de l’arbre du projet.
- **Où** : `Milestone` (`services/tasks/milestones.ts`), `Sprint` (`services/tasks/sprints.ts` ; les itérations GitHub sont lues et fusionnées par `services/github/iterations.ts`, qui écrit les sprints par `sprints.ts`).
- **Forme** : jalon : `label`, `dueDate` ; sprint : `label`, `goal`, `startDate` / `endDate`.
- **Invariants** : supprimés avec leur projet (cascade) ; un jalon supprimé est retiré de ses tâches.
- **Règles** : [Tâches](business-rules/activities/tasks.md).

### Vue enregistrée

- **Définition** : vue d’un tableau (filtres, tris, colonnes, regroupement) gardée en onglet.
- **Où** : `TaskView` (`services/tasks/task-views.ts`).
- **Forme** : `kind` (`TASKS`, `ROUTINES`, `SHOPPING_LISTS`, `TABLE`), `tableKey` (tableau d’une vue `TABLE`), `projectId`, `isDefault`, `config` JSON (validé par `@ordo/shared`, `tables`).
- **Invariants** : une seule vue par défaut par espace, genre, tableau et projet (index unique partiel `TaskView_single_default`).
- **Règles** : [Paquet partagé : tables](shared/cross-cutting/tables.md).

### Automatisation des tâches

- **Définition** : règle « quand … alors … » appliquée à toutes les tâches de l’espace.
- **Où** : `TaskAutomation` (`services/tasks/task-automations.ts`, exécution : `task-automation-engine.ts`).
- **Forme** : `label`, `enabled` ; JSON `trigger` `{ event, field, change, value }`, `condition` (filtre du tableau des tâches), `actions` `[{ kind, field, value }]`.
- **Invariants** : libellé unique dans l’espace.
- **Règles** : [Automatisations des tâches](business-rules/activities/task-automations.md).

### Routine

- **Définition** : tâche qui se répète selon une règle de calendrier, cochée une fois faite pour chaque occurrence ; en arbre (sous-routines qui héritent de leur parente).
- **Où** : `Routine` (`services/routines/routines.ts` ; occurrences : `routine-occurrences.ts`, héritage : `routine-inheritance.ts`, tâche ↔ routine : `conversion.ts` ; une relation devenue membre remplacée par son contributeur parmi les bénéficiaires, `replaceRelationInRoutines`, appelé par `services/people/contributors.ts` ; une référence des conditions de créneaux, celle de la routine et celles de ses cas, remplacée, `replaceRoutineSlotConditionReference`, appelé par `services/calendar/slot-conditions.ts`) ; `RoutineCheck` (coches), `RoutineDependency` (« dépend de »), `RoutineRelation` (« relative à ») ; ses catégories sont les [catégories](#catégorie) utilisables pour les routines (`_RoutineCategories`).
- **Forme** : `label`, `parentId`, `inheritedFields`, `startDate`, `recurrence` JSON, `cases` JSON (cas de jours et de moments), `exceptions` JSON (ses exceptions dans la forme commune `[{ date, to?, kind, startDate?, times, apart?, merged?, mergedRows?, previous? }]` : occurrences supprimées, annulées, modifiées ou déplacées ; voir [Dates](business-rules/cross-cutting/dates.md#répétitions)), `moments` JSON `[{ fromTime, dueTime, optional }]`, `slotCondition` JSON, `opensOn` JSON (« Ouverture »), `reminders`, `deadTimes`, `links` JSON, `projectId` ; ancienne forme encore gardée et lue : `fromTime` / `dueTime` (fenêtre), `scheduleId` / `scheduleAnchor` (créneau suivi), `scheduleIds` / `excludedScheduleIds` (voir [Écarts relevés](discrepancies.md#ancienne-forme-lue-au-lieu-dune-migration)). `RoutineCheck` : `(routineId, date, slot)`, `doneAt`.
- **Invariants** : une coche par routine, jour et moment ; « dépend de » et « relative à » une fois par paire, jamais vers elle-même (contraintes `RoutineDependency_not_self_check`, `RoutineRelation_not_self_check`) ; « relative à » rangé la plus petite d’abord (`orderedPair` ; contrainte `RoutineRelation_ordered_pair_check`), partis avec l’une des routines ; une sous-routine perd sa parente supprimée (`SetNull`).
- **Règles** : [Routines](business-rules/activities/routines.md), [« Ma journée »](business-rules/activities/my-day.md).

### Évènement, agenda

- **Définition** : un **évènement** est un moment de l’agenda, unique ou répété, dans un **calendrier** de l’espace ; ses occurrences peuvent être changées ou annulées une à une (exceptions) ; il peut porter sur l’occurrence d’une routine.
- **Où** : `CalendarEvent`, `CalendarEventException`, `CalendarEventRoutine` (`services/calendar/calendar-events.ts` ; ceux des occurrences disparues comptés et supprimés par `services/calendar/occurrence-rows.ts` ; une relation devenue membre remplacée par son contributeur parmi les participants et les bénéficiaires, `replaceRelationInEvents`, appelé par `services/people/contributors.ts`) ; `Calendar` et `CalendarSubscription` (`services/calendar/calendars.ts`) ; ses catégories sont les [catégories](#catégorie) utilisables pour les évènements (`_CalendarEventCategories`).
- **Forme** : `label`, `calendarId`, `allDay`, `startDate` / `startTime`, `endDate` / `endTime` (heure de Paris), `recurrence` JSON, `weekdayHours` JSON `[{ weekdays, startTime, endTime }]`, `reminders`, `links`, `busy`, `calledOff`, `postponedFromId` / `postponedFromDate` ; exception : `(eventId, date)`, `to`, champs changés, `cancelled` ; lien de routine : `(eventId, routineId, date)`.
- **Invariants** : une exception par évènement et jour ; un lien de routine par évènement, routine et jour ; un abonnement par espace et calendrier ; supprimer un calendrier supprime ses évènements.
- **Règles** : [Agenda](business-rules/activities/calendar.md).

### Créneau, éphéméride, type, contexte

- **Définition** : un **créneau** est un horaire prévu de l’agenda (travail, garde des enfants…) ; une **éphéméride** un créneau d’une autre nature (vacances, jours fériés) ; un **type** les regroupe (couleur, affichage, indisponible) ; un type « contexte du budget » est un **contexte** de dépense de la trésorerie.
- **Où** : `WorkSchedule` et `WorkScheduleSubscription` (`services/calendar/work-schedules.ts`) ; `ScheduleType` (liste de réglages, `services/calendar/work-schedules.ts`) ; `TreasuryContext` (`services/treasury/treasury-contexts.ts`) ; conditions de créneaux : `services/calendar/slot-conditions.ts`.
- **Forme** : `WorkSchedule` : `label`, `typeId`, `ephemeris`, `unavailable`, `startDate` / `endDate`, JSON `cases` (jours et horaires), `exceptions` `[{ date, to?, kind, label, cases }]`, `reminders`. `ScheduleType` : `ephemeris`, `unavailable`, `budgetContext`, `sharedContext`, affichage. `TreasuryContext` : `scheduleTypeId`.
- **Invariants** : type unique par libellé dans l’espace ; un contexte par espace et type ; un abonnement par espace, espace source et type, et un seul aux créneaux sans type d’un espace source (index unique partiel `WorkScheduleSubscription_without_type_key`).
- **Règles** : [Agenda](business-rules/activities/calendar.md), [Dates](business-rules/cross-cutting/dates.md), [Trésorerie](business-rules/finances/treasury.md).

### Temps passé

- **Définition** : temps mesuré (chrono) ou saisi, sur un projet, des tâches, des routines ou un évènement, partagé à parts égales entre eux.
- **Où** : `TimeEntry`, `TimeEntryEvent` (`services/tasks/time-entries.ts` ; la facture qui le reprend écrite par `setBilledTime`, appelé par la facturation).
- **Forme** : `startedAt`, `endedAt` (nul : chrono en cours), `pausedAt`, `pausedSeconds`, `duration`, `projectId`, `documentId` (facture qui l’a repris) ; tâches et routines en tables de liaison.
- **Invariants** : un projet ou une facture supprimés le laissent sans eux (`SetNull`) ; un temps lié une fois au plus à une occurrence d’un évènement, ou à un évènement unique (contraintes de la base, `TimeEntryEvent`).
- **Règles** : [Temps passé et chrono](business-rules/activities/time.md).

### Alarme, sonnerie, appareil

- **Définition** : une **alarme** sonne à une heure (rappel, ou suivi du temps) tant que l’app est ouverte ; une **sonnerie** (`AlarmRing`) est une sonnerie en cours d’une alarme ou d’un rappel de l’utilisateur ; un **appareil** reçoit les notifications push.
- **Où** : `Alarm` (`services/tasks/alarms.ts`), `AlarmRing` (`services/tasks/alarm-rings.ts`), `PushSubscription` (`services/tasks/push.ts`).
- **Forme** : alarme : `type` (`REMINDER`, `NOT_TRACKING`, `TRACKING_DURATION`), `startDate`, `time`, `recurrence` JSON, `exceptions` JSON, `minutes`, `taskId`, `enabled`, `lastFiredAt`. Sonnerie : `key` (clé de la sonnerie), `lines` JSON. Appareil : `endpoint`.
- **Invariants** : une sonnerie par utilisateur et clé ; une sonnerie part avec son espace (`workspaceId`, clé étrangère, cascade) ; `endpoint` unique ; une alarme part avec sa tâche (cascade).
- **Règles** : [Alarmes](business-rules/activities/alarms.md).

### Minuteur, minuteur enregistré

- **Définition** : un **minuteur** compte à rebours et sonne à sa fin (de l’utilisateur, partagé par ses espaces) ; un **minuteur enregistré** est un minuteur de l’espace prêt à relancer, lié à des tâches, routines, évènements ou listes.
- **Où** : `Countdown` (`services/tasks/countdowns.ts`), `SavedCountdown` (`services/tasks/saved-countdowns.ts`).
- **Forme** : `Countdown` : `durationSeconds`, `endsAt` (en cours) ou `remainingSeconds` (en pause), `rungAt`, l’élément d’où il part (`taskId`, `routineId`, `eventId`, `listId`, `occurrenceDate`), `subject`, `path`. `SavedCountdown` : `label`, durée, sonnerie.
- **Invariants** : minuteur enregistré unique par libellé dans l’espace ; un minuteur part avec l’espace de son élément (`workspaceId`, clé étrangère, cascade) ; son élément est une clé étrangère (`taskId`, `routineId`, `eventId`, `listId`), un au plus (contrainte `Countdown_one_target_check`) ; supprimer l’élément vide le lien (`SetNull`) : le minuteur continue, avec son nom (`subject`) et le lien de sa sonnerie (`path`) ; l’élément est dans l’espace du minuteur (vérifié par le service : une clé étrangère composée viderait aussi `workspaceId`) ; une tâche transformée en routine, ou l’inverse, déplace ses minuteurs vers le nouvel élément (`moveCountdowns`).
- **Règles** : [Alarmes](business-rules/activities/alarms.md), [Temps passé et chrono](business-rules/activities/time.md).

## Économat

### Produit

- **Définition** : un **produit** est ce qu’on achète ; ceux de l’espace sont rangés par l’arbre des catégories des achats. Il est **à renouveler régulièrement** ou **occasionnel** ; il **manque** quand il faut le racheter : marqué à la main (tout produit), ou selon son stock s'il est suivi en stock. Il n'a ni quantité ni date à lui : ce sont celles de ses lots en stock et de ses éléments. Tout ce qui est en stock est un produit. Les produits achetés ensemble se regroupent dans une liste.
- **Où** : `ShoppingProduct` (`services/shopping/shopping.ts` ; réglages de stock : `services/shopping/stock.ts` ; une relation devenue membre remplacée par son contributeur, avec les éléments d’achats et de liste, `replaceRelationInShopping` de `services/shopping/people.ts`, appelé par `services/people/contributors.ts`).
- **Forme** : `label`, `categoryId`, `storeId`, `unitId` (clé étrangère vers `ShoppingUnit`), `unitPrice`, `perishable`, `storageId`, `renewal` (`REGULAR`, `OCCASIONAL`), `missing` (marque à la main ; le manque lu est calculé, `productMissing`), `stockThreshold` (décimal, facultatif), `lastPurchasedAt`, `lastPrice`, suivi du stock (`stockTracked`, `consumable`, `autoStock`, `stockLocationId`).
- **Invariants** : un seuil de stock n’est pas négatif (`ShoppingProduct_stockThreshold_check`) ; supprimé, il laisse les éléments des listes d’achats, des listes et des listes à cocher sans produit (`SetNull`), ses lots et ses mouvements du stock partent avec lui (cascade).
- **Règles** : [Achats](business-rules/supplies/shopping.md#produits).

### Liste d’achats, élément, commande, livraison

- **Définition** : une **liste d’achats** regroupe des **éléments** à acheter (copies de produits, ou éléments propres) ; une **commande** est passée à un magasin, d’éléments d’une liste (une liste en a plusieurs) ou de ses propres éléments (sans liste), payée par un mouvement de trésorerie ; une liste achetée en magasin est payée elle aussi par un mouvement, celui de ses éléments achetés qui ne sont dans aucune commande (un élément compte pour un seul payeur : sa commande, sinon sa liste) ; une **livraison** (colis ou retrait) apporte des éléments de sa commande, son état est lu de sa période et de sa réception, jamais enregistré ; chaque élément est reçu (acheté), « Manquant » ou remplacé par un autre produit, et peut être **renvoyé** (son retour, lié à son remboursement).
- **Où** : `ShoppingList`, `ShoppingItem` (`services/shopping/shopping.ts`, éléments venus des listes : `services/shopping/lists.ts`, achat, réception et retour d'un élément : `services/shopping/purchases.ts`, une relation devenue membre remplacée par son contributeur : `replaceRelationInShopping` de `services/shopping/people.ts`) ; `ShoppingOrder`, `ShoppingDelivery` (`services/shopping/orders.ts`) ; le lien d'une liste d’achats ou d'une commande au mouvement qui la paie (`services/shopping/entry-links.ts`, `attachEntry` ; ses lignes de répartition écrites par la trésorerie, `appendShareLines`) ; un élément acheté sans commande d'une liste d’achats payée n'entre jamais dans une commande (`assertNotPaidWithShoppingList`).
- **Forme** : liste d’achats : `label`, `closedAt`, `entryId` (mouvement de trésorerie qui paie ses éléments achetés sans commande, `SetNull`), `projectId` (son propre projet, `SetNull`) ; ses projets lus, jamais enregistrés : le sien, ceux de ses tâches et ceux des routines de ses occurrences (`shoppingListProjectIds`) ; `ShoppingListRoutine` : les occurrences de routines pour lesquelles elle est faite, `(shoppingListId, routineId, date)` (le jour qui identifie l’occurrence, comme les autres lignes d’une occurrence : elles la suivent quand elle se déplace et partent avec elle, `services/shopping/list-routines.ts`, rangées parmi les lignes des occurrences par `services/calendar/occurrence-rows.ts`) ; `ShoppingListRoutineMerge` `(routineId, date, shoppingListId)` : un lien supprimé en double par la fusion de l’occurrence de ce jour (sa liste en avait déjà un avec l’occurrence où elle va), refait quand la fusion est défaite, supprimé alors ou dès que la routine n’a plus cette fusion (`pruneMergedShoppingLinks`) ; son paiement (« Payée », « Partiellement payée ») lu, jamais enregistré (`shoppingListPayment`). Élément : `shoppingListId` (facultatif), `orderId` (facultatif), `holderId` (son porteur : sa liste d’achats, sinon sa commande), `productId`, champs du produit (`quantity` : ce qui a été acheté, une fois acheté ; avant : lue, jamais enregistrée, `typedQuantity` sinon la quantité calculée), `typedQuantity` (quantité tapée à la main, à la place de la quantité calculée ; aucune : la calculée), `stockTaken` (acheté : ce qu'il a pris du stock à l'achat, ce que demandaient ses listes moins sa quantité calculée ; un achat avec une quantité tapée garde du stock ceci plus ce qu'il a tapé), `purchasedAt`, `optional`, `deliveryId`, `missingFromDelivery` (« Manquant »), `replacementId` (« Remplacé par… », un produit, `SetNull`), son retour : `returnedAt`, `returnedQuantity` (aucune : tout), `refundEntryId` (mouvement de trésorerie du remboursement, `SetNull`) ; ses sources `ShoppingItemSource` (`itemId`, `listId` clé étrangère `SetNull`, `label`, `needed` demandée par la liste avant le stock, `position`). Commande : `shoppingListId` (facultatif), `holderId` (sa liste d’achats, sinon elle-même), `storeId` (`SetNull`), `date` (jour), `number`, `url`, `entryId` (mouvement de trésorerie, `SetNull`), `projectId` (son propre projet, jamais pris de sa liste, `SetNull`), `archivedAt` (sans liste d’achats seulement). Livraison : `orderId`, `label`, `trackingUrl`, `pickup`, `windowFrom` / `windowTo` (instants), `address`, `lat`, `lon`, `receivedAt`, `position`.
- **Invariants** (contraintes de la base) : le porteur d’un élément est requis (`NOT NULL`) et vaut sa liste, sinon sa commande (`ShoppingItem_holder_check`) ; celui d'une commande, sa liste, sinon elle-même (`ShoppingOrder_holder_check`, unique `(id, holderId)`) ; un élément pointe sa commande avec son porteur (`ShoppingItem_orderId_holderId_workspaceId_fkey`, cascade) : un élément d'une liste n'est que dans une commande de sa liste, un élément sans liste que dans sa commande ; un élément n'a de livraison qu'avec une commande (`ShoppingItem_delivery_order_check`) et pointe sa livraison avec sa commande (`ShoppingItem_deliveryId_orderId_fkey`, vérifiée à la fin de la transaction ; unique `(id, orderId)` des livraisons), la clé simple de sa livraison la vidant quand elle est supprimée (`SetNull`) ; seule une commande sans liste est archivée (`ShoppingOrder_archived_without_list_check`) ; une occurrence de routine une fois par liste d’achats (unique `(shoppingListId, routineId, date)`), partie avec sa liste ou sa routine (cascade) ; « Manquant » jamais acheté (`ShoppingItem_missing_check`), lu seulement avec une livraison (effacé par les services quand l'élément la quitte, pas par la base : une cascade qui supprime livraisons et éléments dans n'importe quel ordre ne bute pas dessus) ; un remplacement seulement une fois acheté, jamais par son propre produit (`ShoppingItem_replacement_check`) ; un retour seulement une fois acheté, sa quantité positive, une quantité ou un remboursement seulement avec un retour (`ShoppingItem_return_check`). Pas d'unicité d'un produit par endroit : un produit peut avoir plusieurs éléments dans aucune commande ou dans une même commande (une autre date, après un achat, revenu d'une commande), les ajouts reprenant son élément pas encore acheté. Une commande change de liste (rattachée, déplacée, détachée) avec ses éléments, leur porteur changé ensemble (`setOrderList`). Suppressions : une liste emporte ses éléments et ses commandes ; une commande, ses livraisons et les éléments de son porteur qu'elle a encore (le service détache d'abord ceux de sa liste) ; une livraison laisse ses éléments sans livraison ; un mouvement de trésorerie déplacé dans la répartition d'un autre lui passe ses listes, ses commandes et ses remboursements (`moveEntryLinks`, `services/shopping/entry-moves.ts`) ; un produit supprimé laisse l’élément sans produit.
- **Règles** : [Achats](business-rules/supplies/shopping.md).

### Magasin, conservation, unité d’achats

- **Définition** : listes de réglages des produits et éléments ; leur catégorie est l’une des [catégories](#catégorie) utilisables pour les achats (`categoryId`, `SetNull`).
- **Où** : `ShoppingStore`, `ShoppingStorage`, `ShoppingUnit` (listes de réglages ; unités par défaut posées par `services/workspaces/workspaces.ts`).
- **Invariants** : magasin, conservation et unité uniques par libellé dans l’espace ; les produits, les éléments des listes d’achats, les éléments des listes et des listes à cocher désignent leur unité par une clé étrangère (`unitId`, `SetNull` : la supprimer la leur retire).
- **Règles** : [Achats](business-rules/supplies/shopping.md).

### Stock : emplacement, lot, mouvement

- **Définition** : le stock est celui des **produits** : un **lot** est une quantité d’un produit rangée à un **emplacement** ; la quantité d’un produit à un emplacement est celle de ses lots là ; chaque changement est un **mouvement**.
- **Où** : `StockLocation` (liste de réglages, en arbre), `StockLot`, `StockMovement` (`services/shopping/stock.ts`).
- **Forme** : lot : `productId`, `locationId` (aucun : sans emplacement), `quantity`, `expiresAt` ; mouvement : `productId`, `locationId` (où il a été fait), `kind` (`PURCHASE`, `CONSUMPTION`, `LOSS`, `CORRECTION`, `RETURN` : un élément renvoyé), `quantity` signée, `date`, `lotExpiresAt` (date de son lot à ce moment, gardée quand le lot disparaît), origine, une au plus (`shoppingItemId`, `listId`, `checklistItemId` ; aucune : fait à la main), `manual` (un achat ajouté à la main, gardé quand l’élément est décoché).
- **Invariants** : lots et mouvements partent avec leur produit (cascade) ; un emplacement supprimé les laisse sans emplacement (`SetNull`) ; un mouvement a une origine au plus (contrainte `StockMovement_one_origin_check`).
- **Règles** : [Stock](business-rules/supplies/stock.md).

### Liste, liste à cocher

- **Définition** : une **liste** rassemble des produits, des éléments et d’autres listes utilisés ou achetés ensemble (une recette, une valise, les courses de la semaine) ; ajoutée à une liste d’achats ou faite **liste à cocher** pour une routine, un évènement ou une tâche, dépliée (les listes qu’elle contient comprises).
- **Où** : `List`, `ListItem`, `ListLink`, `Checklist`, `ChecklistItem`, `ShoppingItemSource`, `ChecklistItemSource` (`services/shopping/lists.ts`, listes dépliées et sources : `services/shopping/list-parts.ts`, une relation devenue membre remplacée par son contributeur dans les éléments de liste : `replaceRelationInShopping` de `services/shopping/people.ts`) ; ses catégories sont les [catégories](#catégorie) utilisables pour les listes (`_ListCategories`).
- **Forme** : liste : `label`, `color`, `iconId` (clé étrangère vers `Icon`, `SetNull`), `note`, `portions` (facultatives), `projectId`, catégories. Ligne : un produit ou un libellé propre (`label`), ou une liste contenue (`childListId`, clé étrangère vers `List`, et `multiplier`). Lien : `listId`, `multiplier`, une cible parmi `routineId`, `eventId`, `taskId`. Liste à cocher : une cible, `occurrenceDate` ; élément : `checklistId`, `consumable` (oui par défaut), `checkedAt`, ses sources `ChecklistItemSource` (`itemId`, `listId` clé étrangère `SetNull`, `label`, `quantity`, `position`).
- **Invariants** : une liste à cocher par routine (ou évènement) et occurrence, par évènement unique et par tâche (contraintes de la base, un index partiel pour l’évènement unique) ; supprimer la liste ou la cible supprime ses liens (cascade) ; exactement une cible par lien et par liste à cocher (contraintes `ListLink_one_target_check`, `Checklist_one_target_check`) ; une ligne de liste est un élément à elle (libellé) ou une liste contenue avec son multiplicateur, sans produit, quantité ni unité (`ListItem_one_target_check`), jamais la liste elle-même (`ListItem_not_itself_check`) ; une boucle par d’autres listes est refusée par le service ; supprimer une liste supprime les lignes qui la contiennent (cascade) et laisse les sources des listes d’achats sans liste, avec leur libellé (`SetNull`) ; une source par élément et par liste (unicité `itemId`, `listId`) ; portions de 1 à 999 (`List_portions_check`) ; libellé de liste unique dans l’espace, archivées comprises (`List_workspaceId_label_key`).
- **Règles** : [Listes](business-rules/supplies/lists.md).

## Finances

### Fiche société, numérotation

- **Définition** : l’entreprise de l’utilisateur, imprimée sur les documents comptables, et la suite de numéros par type et année.
- **Où** : `CompanyProfile`, `DocumentSequence` (`services/accounting/company.ts` ; ses catégories de trésorerie des factures et avoirs écrites par `setInvoiceCategorySets`, appelé par la trésorerie, `setInvoiceCategories`).
- **Forme** : identité légale, `address` JSON, `logoId` (fichier du logo, clé étrangère), coordonnées bancaires, conditions de paiement, catégories de trésorerie des factures et avoirs ; séquence `(workspaceId, type, year)` → prochain numéro.
- **Invariants** : une fiche par espace ; une séquence par espace, type et année.
- **Règles** : [Facturation](business-rules/finances/accounting.md).

### Document comptable, ligne

- **Définition** : devis, facture, facture d’acompte ou avoir ; brouillon, définitif ou modèle ; ses lignes.
- **Où** : `AccountingDocument`, `AccountingLine` (`services/accounting/accounting-documents.ts`) ; suivi : `DocumentStatus` (`services/accounting/document-statuses.ts`), `DocumentReminder` (`services/accounting/reminders.ts`, `document-tracking.ts`).
- **Forme** : `type` (`QUOTE`, `INVOICE`, `DEPOSIT_INVOICE`, `CREDIT_NOTE`), `status` (`DRAFT`, `FINAL`, `TEMPLATE`), `number`, `year`, `counter`, `clientId`, `serviceId`, `contactId`, `projectId`, `sourceId` (document d’origine), totaux (`totalNet`, `totalVat`, `totalGross` ; un document définitif garde aussi `itemsNet`, `globalDiscount`, `deductions`, `disbursements` et `vatTotals`, la TVA par taux en JSON `[{ rate, base, vat }]` en centimes, figés à la validation, nuls sinon : contrainte `AccountingDocument_frozen_totals_check`), remise, acompte, `seller` / `buyer` JSON (vendeur et acheteur tels qu’imprimés, figés au passage en définitif, sans id d’une autre ligne), `logoId` (logo imprimé, celui de la société à la validation, clé étrangère), `trackingStatusId`, `collectionAccountId` (compte d’encaissement, clé étrangère vers un compte de trésorerie, `Restrict` ; écrit par la facturation seule, le compte reste à la trésorerie). Ligne : `position`, `kind`, `label`, `quantity`, `unit`, `unitPrice`, `vatRate`, remise, `deductedDocumentId` (acompte déduit), et, sur un document définitif, ses montants figés à la validation `gross`, `discount`, `net` (les trois ou aucun : `AccountingLine_frozen_amounts_check`).
- **Invariants** : numéro unique dans l’espace, jamais celui d’un document importé ; un client ou un document source utilisés ne se suppriment pas (`Restrict`) ; le logo d’un document définitif est gardé quand la société en change ; les lignes partent avec leur document ; statut de suivi unique par portée et libellé.
- **Règles** : [Facturation](business-rules/finances/accounting.md).

### Facture récurrente, catalogue, document importé

- **Définition** : une **facture récurrente** émet, à la main, des factures depuis un modèle selon une répétition ; un **article du catalogue** donne les valeurs par défaut d’une ligne ; un **document importé** est un devis ou une facture émis hors d’Ordo (ses informations et son PDF, pas ses lignes).
- **Où** : `RecurringInvoice` (`services/accounting/recurring-invoices.ts`), `CatalogItem` (`services/accounting/catalog.ts`), `ImportedDocument` (`services/accounting/imported-documents.ts`).
- **Forme** : facture récurrente : `templateId`, `recurrence` JSON, `exceptions` JSON, `startDate`, `nextDate`, `active`. Document importé : `type`, `number`, dates, `clientId` ou `clientName`, totaux, `attachmentId`, `settled`, `collectionAccountId` (compte d’encaissement, comme un document d’Ordo). Le compte d’encaissement d’une facture récurrente est celui de son modèle.
- **Invariants** : un modèle au plus une facture récurrente ; document importé unique par type et numéro dans l’espace.
- **Règles** : [Facturation](business-rules/finances/accounting.md).

### Mouvement, répartition, règlement

- **Définition** : un **mouvement** est de l’argent entré ou sorti d’un compte, réel ou prévu (une prévision peut se répéter) ; sa **répartition** le partage en lignes par bénéficiaire, catégories et contexte ; un **règlement** est la part d’un mouvement réel qui paie une facture ou rembourse un avoir.
- **Où** : `TreasuryEntry`, `TreasuryEntryLine`, `TreasuryAllocation` (`services/treasury/treasury.ts`, le mouvement d’un règlement depuis un document : `createPaymentEntry` de `payment-entries.ts`, appelé par la facturation ; mouvements mis dans une répartition ou groupés : `treasury-moves.ts`, import de relevés : `treasury-import.ts`, prêts : `treasury-loans.ts`).
- **Forme** : mouvement : `accountId`, `status` (`ACTUAL` / `FORECAST`), `date`, `valueDate`, `amount` signé, `categories` (ensemble, table de liaison `_TreasuryEntryCategories`), `contextId` (clé étrangère, `SetNull` ; aucun : « Quotidien »), `methodId`, `clientId` ou `counterpartyId`, `projectId`, `recurrence` / `exceptions` JSON (prévision), `realizedForecastId` / `realizedDate` / `realizedPart` / `realizedLineId` / `realizedExpected` (ce que la ligne réalisée attendait) / `realizedWithRest` (solde aussi le non réparti), `pointed` (pointé sur un relevé). Ligne : `mode` (`AMOUNT` / `PERCENT`), `value`, `memberId` ou `relationId`, `categories` (ensemble, `_TreasuryLineCategories`), `contextId`, `projectId`, `loan`, `counterpartyId` (clé étrangère vers le tiers, `SetNull`), `url`, `realizedForecastId` (clé étrangère vers la prévision, `SetNull`) / `realizedDate`, et comme un mouvement réel `realizedPart` (`WHOLE`, `LINE`, `REST` : la part de l’occurrence réalisée) / `realizedLineId` (clé étrangère vers la ligne de la prévision, `SetNull` : la part reste réalisée) / `realizedExpected`, `pointed` (pointée sur un relevé, à part de son mouvement). Règlement : `amount`, `documentId` ou `importedDocumentId`.
- **Invariants** : un compte utilisé ne se supprime pas (`Restrict`), ni un document réglé ; lignes et règlements partent avec leur mouvement ; un client ou un tiers, pas les deux (`TreasuryEntry_client_or_counterparty_check`) ; une ligne pour un membre ou une relation, pas les deux (`TreasuryEntryLine_member_or_relation_check`) ; un prêt toujours avec une relation (`TreasuryEntryLine_loan_relation_check`) ; un règlement règle exactement un document, d’Ordo ou importé (`TreasuryAllocation_one_document_check`), d’un mouvement réel (vérifié par le service : le statut est sur une autre table) ; un mouvement décomposé n’a ni catégories ni contexte à lui (sur ses lignes) ; seul un mouvement réel est pointé (contrainte `TreasuryEntry_pointed_actual_check` ; les lignes d’une prévision, jamais : vérifié par le service) ; une catégorie supprimée est retirée des ensembles (cascade des tables de liaison).
- **Règles** : [Trésorerie](business-rules/finances/treasury.md), [Facturation](business-rules/finances/accounting.md).

### Compte, moyen de paiement, tiers, budget

- **Définition** : le **compte** (banque, caisse) qui porte les mouvements ; ses catégories sont les [catégories](#catégorie) utilisables pour la trésorerie (un mouvement, une ligne, un budget en ont plusieurs) ; le **moyen de paiement** ; le **tiers** (payeur ou bénéficiaire qui n’est pas un client) ; le **budget** d’un mois pour un bénéficiaire, un contexte et un ensemble de catégories.
- **Où** : `TreasuryAccount` (`services/treasury/treasury.ts`), `TreasuryPaymentMethod`, `TreasuryCounterparty` (`services/treasury/treasury-settings.ts`), `TreasuryBudget` (`services/treasury/treasury-budgets.ts`).
- **Forme** : compte : `csvMapping` JSON (colonnes de ses relevés au dernier import), rôles `navBadge` (compte du badge du menu) et `defaultCollection` (compte d’encaissement par défaut), écrits par `services/treasury/treasury-account-roles.ts` ; budget : `month`, `amount` signé (négatif : sorties permises, positif : entrées attendues), `categories` (ensemble, `_TreasuryBudgetCategories`), `repeatEvery`, `repeatUntil` ; catégories des factures et des avoirs du profil de l’entreprise : `CompanyProfile.invoiceCategories`, `creditNoteCategories` (ensembles, `_InvoiceCategories`, `_CreditNoteCategories`).
- **Invariants** : un rôle de compte (`navBadge`, `defaultCollection`) est tenu par un compte au plus dans l’espace (index uniques partiels `TreasuryAccount_navBadge_key`, `TreasuryAccount_defaultCollection_key`, dans la migration seulement : Prisma ne sait pas les écrire) ; un compte sur lequel des documents sont à encaisser ne se supprime pas (`Restrict`) ; un budget a au moins une catégorie (vérifié par son service : la base ne peut pas le dire d’une table de liaison) ; un budget est pour un membre ou une relation, pas les deux (`TreasuryBudget_member_or_relation_check`) ; un budget part avec son contexte ou sa relation (cascade) ; une catégorie supprimée est retirée de ses budgets, et un budget dont elle était la seule catégorie est supprimé (`deleteBudgetsOnlyIn`, appelé par `deleteCategory` de `services/categories`) ; une catégorie fusionnée dans une autre laisse ses budgets à la gardée (`mergeCategories`).
- **Règles** : [Trésorerie](business-rules/finances/treasury.md).

## Ressources

### Tableau de bord, graphique

- **Définition** : tableau de graphiques, général (sans projet ou d’un arbre de projets), de la trésorerie ou de la facturation ; chaque graphique lit une source de données.
- **Où** : `Dashboard`, `DashboardChart` (`services/dashboards/dashboards.ts`).
- **Forme** : tableau : `label`, `section` (enum `DashboardSection` : `GENERAL` par défaut, `TREASURY`, `ACCOUNTING`), `projectId`, `position` ; graphique : `label`, `wide`, `config` JSON (type, axes, mesure, séries, filtres ; schéma de `@ordo/shared`, `dashboards`).
- **Invariants** : les graphiques partent avec leur tableau, le tableau avec son projet (cascade) ; un tableau de la trésorerie ou de la facturation n’a pas de projet (contrainte `Dashboard_section_project_check`) ; ses graphiques n’ont que la source de sa section (service) ; l’ordre est par section et projet.
- **Règles** : [Tableaux de bord](business-rules/resources/dashboards.md).

### Bibliothèque

- **Définition** : documents de l’espace (Kbis, statuts, attestations…), fichiers ou liens, rangés en dossiers.
- **Où** : `DocumentFolder`, `LibraryDocument` (`services/library/library.ts`).
- **Forme** : dossier : `parentId` ; document : `folderId`, `kind`, `title`, `url` ou `attachmentId`.
- **Invariants** : un dossier supprimé supprime ses sous-dossiers et ses documents (cascade).
- **Règles** : [Bibliothèque](business-rules/resources/library.md).

### Mails

- **Définition** : **boîte mail** lue en IMAP et envoyant en SMTP ; mail **lié** à un projet (copie gardée) ; **dossier de recherche** ; **drapeau** ; **envoi programmé**.
- **Où** : `MailAccount` (`services/mail/accounts.ts`), `MailMessage` et `MailFolderCursor` (`services/mail/linked.ts`), `MailSearch` (`services/mail/searches.ts`), `MailLabel` (liste de réglages, `services/mail/organize.ts`), `MailMark` et ses drapeaux `MailMarkLabel` (`services/mail/organize.ts`), `ScheduledMail` (`services/mail/scheduled.ts`).
- **Forme** : boîte : serveurs, mots de passe chiffrés ; mail lié : `projectId`, `messageId`, `to` / `cc` JSON ; dossier de recherche : `criteria` JSON `{ accountIds, scope, folder, state, labelIds, unread, text, from, to, subject, body, since, until, attachments }` (`mailSearchCriteriaSchema`, sans `projectId`) et `projectId` (clé étrangère, le dossier supprimé avec son projet) ; marque gardée dans Ordo : `(accountId, messageId)`, `done`, ses drapeaux en table de liaison (`MailMarkLabel`, clés étrangères vers la marque et le drapeau) ; envoi programmé : `status` (`PENDING`, `SENDING`, `SENT`, `FAILED`), `sendAt`, `projectId` (clé étrangère, vidée quand le projet est supprimé : l’envoi part sans projet).
- **Invariants** : un mail lié une fois par projet (`@@unique([projectId, messageId])`) ; le projet d’un dossier de recherche est dans l’espace du dossier (vérifié par le service) ; une marque par boîte et message ; un drapeau supprimé est retiré des marques (cascade) ; un curseur par boîte et dossier ; drapeau unique par libellé dans l’espace.
- **Règles** : [Mails](business-rules/resources/mail.md).
