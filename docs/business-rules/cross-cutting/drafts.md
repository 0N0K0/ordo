# Brouillons

Règles communes de l’état « Brouillon » : ce qui peut être un brouillon, la mutation commune, les cascades des tâches et des routines, et le lien avec l’archivage. Sources : `apps/api/src/services/core/drafts.ts`, `apps/api/src/services/core/draft-rules.ts`, `apps/api/src/services/workspaces/drafts.ts`, `apps/api/src/graphql/modules/drafts.ts`, `apps/api/src/services/core/archive.ts` (`cascadeState`, `archiveTree`, `refuseArchivedTreeItem`).

Voir aussi : [Archivage](archiving.md), [Erreurs](errors.md).

## Principe

- Un brouillon est un élément préparé qui ne compte encore nulle part. Il porte `draft` (vrai) ; un élément actif, `draft` faux. Toutes les lignes d’avant les brouillons sont actives.
- Peuvent être des brouillons : les tâches, les routines, les prévisions de trésorerie (pas les mouvements réels), les budgets de trésorerie, les factures récurrentes, les listes d’achats et les listes. Champ GraphQL `draft` sur `Task`, `Routine`, `TreasuryEntry`, `TreasuryBudget`, `RecurringInvoice`, `ShoppingList`, `List`.
- Un brouillon est vérifié comme un élément actif à chaque enregistrement (champs obligatoires compris).
- Un brouillon passe à l’état actif, et inversement, seulement par la mutation commune `setDraft`, jamais par un champ d’un formulaire d’enregistrement. À la création, l’argument `draft` des mutations de création des sept types crée l’élément en brouillon (`createTask`, `createRoutine`, `createTreasuryEntry`, `createTreasuryBudget`, `createRecurringInvoice`, `createShoppingList`, `createList` ; omis : actif).
- La base tient ce qu’est un brouillon : jamais archivé (`<Table>_draft_not_archived_check` sur les sept tables) ; sur un mouvement de trésorerie, une prévision seulement (`TreasuryEntry_draft_forecast_check`) ; sur une tâche ou une routine, un brouillon par cascade est un brouillon (`Task_draft_by_cascade_check`, `Routine_draft_by_cascade_check`).
- Lire sans les brouillons : la condition commune `NOT_DRAFT` (`{ draft: false }`, `services/core/draft-rules.ts`, réexportée par `services/core/drafts.ts`), mise dans le `where` d’une lecture ou sous une relation (`{ routine: NOT_DRAFT }`). Une garde eslint refuse un `draft: false` écrit à la main dans l’API.

## Mutation commune `setDraft`

`setDraft(kind, ids, draft)` met en brouillon ou rend actifs plusieurs éléments d’un même type en une fois, et les rend tels qu’enregistrés (`[DraftItem!]!`, union des sept types), dans l’ordre donné.

- Types (`DRAFTABLE`, enum `DraftableKind`) : `TASK`, `ROUTINE`, `TREASURY_ENTRY`, `TREASURY_BUDGET`, `RECURRING_INVOICE`, `SHOPPING_LIST`, `LIST`.
- Tous les ids doivent exister (« Élément introuvable. ») ; un id répété compte une fois ; un élément déjà dans l’état demandé ne change pas. Tout ou rien : un refus sur l’un des éléments laisse les autres comme ils étaient (une transaction).
- Un élément archivé est en lecture seule : « Élément archivé : restaurez-le pour le modifier. » (`ARCHIVED_MESSAGE`), de même qu’un brouillon en lecture seule par un parent archivé (voir [Archivage](#archivage)).
- Un mouvement réel ne devient pas un brouillon : « Seule une prévision peut être un brouillon. » (`FORECAST_DRAFT_MESSAGE`, `assertEntriesDraftable`) ; refusé aussi à la création d’un mouvement réel en brouillon et au passage d’une prévision en brouillon à l’état réel (`updateTreasuryEntry`, erreur sous « Statut »).
- Une tâche d’un arbre de projets lié à un tableau GitHub n’est jamais un brouillon : « Tâche d’un projet lié à GitHub : elle ne peut pas être un brouillon. » (`GITHUB_DRAFT_MESSAGE`, `services/github/links.ts`) : le tableau reflète toutes les tâches de son arbre. Refusés : la mettre en brouillon, elle ou l’une de ses sous-tâches (`refuseGithubDrafts`), la créer en brouillon, transformer une routine en brouillon en tâche d’un tel arbre, y transférer une tâche en brouillon (`bulkTransferTasks`), y déplacer un projet qui a des tâches en brouillon (`refuseDraftsMovedUnderGithub`), lier à un tableau un arbre qui en a (`saveGithubLink`, `refuseDraftTasksIn`). La synchronisation n’est pas changée.
- Qui écrit : le moteur (`draftElements`, `services/core/drafts.ts`) lit les éléments et décide lesquels changent ; chaque domaine écrit ses lignes (`<DOMAINE>_DRAFT_WRITES` : une `DraftWrite` par type, `prisma.<modèle>.updateMany(draftedRows(ids, draft))`, ou les `CascadeRows` des tâches et des routines, `TASK_CASCADE_ROWS`, `ROUTINE_CASCADE_ROWS`) et vérifie les siens (`DraftChecks`). `setDraft` (`services/workspaces/drafts.ts`) les assemble (`DRAFT_WRITES`, un type manquant est une erreur de typage).

## Cascades des tâches et des routines

Même mécanique que l’archivage (`cascadeState`, que `cascadeArchive` partage ; `draftTree`), avec l’indicateur `draftByCascade` :

- Mettre en brouillon une tâche (une routine) met en brouillon ses sous-tâches (sous-routines) actives (`draftByCascade` vrai) ; les archivées restent archivées.
- La rendre active rend actives celles mises en brouillon avec elle, pas celles en brouillon pour elles-mêmes, ni ce qui est en brouillon avec ces dernières (`draftedAlong`).
- Sous un parent en brouillon, une sous-tâche ou une sous-routine n’est pas rendue active seule, ni créée active, ni déplacée active sous lui (modification ou déplacement), ni restaurée : « Le parent est un brouillon : rendez-le actif d’abord. » (`DRAFT_PARENT_MESSAGE`, `assertParentAllows`, `refuseUnderDraft`). Un brouillon va sous tout parent. L’annulation (« undo ») et la synchronisation GitHub ne sont pas soumises à ce refus.
- Une tâche ou une routine en brouillon par cascade déplacée hors de son parent en brouillon (au premier niveau, ou sous un parent actif) devient brouillon pour elle-même (`draftsOffTheirParent`).
- Une sélection : mise en brouillon, un élément sous un autre de la sélection suit celui-ci (`topmostIds`) ; rendue active, chaque élément de la sélection l’est, du haut vers le bas (un brouillon pour lui-même sous un autre de la sélection aussi).
- Une copie d’une tâche en brouillon est un brouillon (avec ses sous-tâches copiées, `duplicateTask`) ; une routine copiée est dans l’état que demande sa création (argument `draft` de `createRoutine`), ses sous-routines copiées sont des brouillons quand leur source l’est pour elle-même, ou quand la routine sous laquelle elles sont copiées en est un (`copySubRoutines`).
- Une tâche transformée en routine, ou l’inverse, garde son état : un brouillon donne un brouillon (pour lui-même : il n’a pas de parent).

## Archivage

- Un brouillon n’est pas archivé : « Brouillon : rendez-le actif pour l’archiver. » (`DRAFT_ARCHIVED_MESSAGE`), par `setArchived` (`refuseDraftsArchived`) comme par l’archivage d’une tâche ou d’une routine (`archiveTree`) ; dans un archivage groupé (`bulkSetTasksArchived`, `bulkSetRoutinesArchived`), un brouillon de la sélection refuse le tout avant tout changement.
- Un élément archivé, en lecture seule, ne passe pas en brouillon.
- Archiver un parent (une tâche, une routine) laisse ses brouillons hors de l’archivage : ils restent des brouillons non archivés, en lecture seule par leur parent archivé comme tout sous-élément (« Élément archivé : restaurez-le pour le modifier. », `refuseArchivedTreeItem`, appelé par `findActive` : modification, déplacement, coche d’une routine, changement d’une occurrence), et de nouveau modifiables une fois le parent restauré.
- Archiver un projet n’archive pas ses tâches : ses tâches en brouillon restent comme elles sont.

## Ce qui reste à faire

L’exclusion des brouillons des lectures (agenda, « Ma journée », rappels, prévisionnel, comptes, automatisations…), l’écran et la synchronisation GitHub : voir [Fonctionnalités prévues](../../planned-features.md#brouillons).
