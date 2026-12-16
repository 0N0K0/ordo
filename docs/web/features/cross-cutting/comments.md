# Code web — Commentaires

Tous les fichiers de `apps/web/src/features/comments/` : requêtes et mutations des commentaires, ceux des tâches compris (`api`), le composant `Comments` posé sur chaque élément, le compteur et la colonne « Commentaires » des tableaux. Le fil lui-même (`CommentThread`, `threadActions`) est une brique partagée : voir [Composants — Commentaires](../../components/comments.md).

Fonctionnalités : [Commentaires](../../../features/cross-cutting/comments.md). Règles : [Règles métier — Commentaires](../../../business-rules/cross-cutting/comments.md).

## api/

### `api/index.ts`

Documents GraphQL : `Comments`, `CommentCounts`, `AddComment`, `UpdateComment`, `DeleteComment`. Clé de cache : `['comments']` (`commentsKey`, exportée : la trésorerie la recharge quand les commentaires de mouvements mis dans une répartition passent au mouvement qui les prend).

| Nom                                        | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CommentTarget` (type)                     | Ré-export de l’enum GraphQL des cibles (`TASK`, `ROUTINE`, `EVENT`, `TIME_ENTRY`, `MAIL`…).                                                                                                                                                                                                                                                                                                                                          |
| `useComments(target, id, occurrenceDate?)` | Commentaires d’un élément (`id`, `body`, `createdAt`, `githubAuthor` : l’auteur sur GitHub d’un commentaire de tâche), du plus ancien au plus récent ; d’une occurrence pour une routine ou un évènement récurrent ; rien chargé si `id` est `null`.                                                                                                                                                                                                                                                      |
| `useCommentCounts(target, ids)`            | `Map` id → nombre de commentaires (description non comptée) ; pour `ROUTINE` et `EVENT`, ids = clés d’occurrence (`occurrenceKey`, `EventOccurrence.key`) ; ids dédoublonnés et triés ; garde les anciennes valeurs pendant le rechargement ; la même `Map` tant que les comptes ne changent pas (dépendance stable des tableaux). Utilisé par `TaskBoard` (évènements), `TimeLog` et les tableaux d’autres fonctionnalités. |
| `useCommentMutations(target)`              | `{ add({ target, id, body, occurrenceDate? }), update({ id, body }), remove(id) }` des commentaires des éléments d’une sorte ; invalident toutes les requêtes `['comments']` (fils et comptes) et celles des éléments qui portent leur nombre de commentaires (interne `COUNTED_ON_ITEMS` : `TASK` → `['tasks']` et `RELATION` → `treasurySettingsKey`, pour `commentCount` des tâches et des relations de trésorerie).                                                                                                                                                                                                                                                                        |

## components/

### `components/Comments.tsx`

- `Comments({ target, id, occurrenceDate?, mail?, mailCopyId?, projectId?, title?, readOnly? })` : fil de commentaires d’un élément (d’une occurrence pour une routine ou un évènement récurrent : `occurrenceDate` ; d’un mail : `mail`, son emplacement, ou `mailCopyId`, sa copie gardée dans un projet (mail lu depuis elle), vérifiés par l’API à l’ajout ; aucun fil sous un brouillon), sous un titre (« Commentaires » par défaut ; `title={null}` : sans titre). `projectId` : « #12 » désigne la tâche 12 de ce projet ; suggestions `#`/`@` et cibles de références tirées de `useTaskContext` (valeurs vides `NO_SUGGESTIONS`/`NO_TARGETS` pendant le chargement). `readOnly` sur un élément archivé. Utilisé par les tâches (`TaskPanel`), les routines (`RoutineForm`), l’agenda (`EventForm`, `WorkSchedulesManager`, `CalendarItemPreview`), le temps (`TimeEntryForm`), les achats (`ShoppingForm`, `ShoppingListPage`), les listes (`ListPage`), la facturation (`DocumentEditor`, `ImportedDocumentPage`, `CatalogPanel`), la trésorerie (`EntryForm`, `BudgetsPanel`, `LoansPanel`), la bibliothèque (`LibraryForms`), les mails (`MailReader`).

### `components/CommentCount.tsx`

- `CommentCount({ count })` : nombre de commentaires d’une ligne avec l’icône de bulle ; rien à 0. Utilisé par `commentColumn` et `TaskBoard`.

### `components/comment-column.tsx`

- `commentTotal(count, description?)` : nombre de commentaires d’un élément, sa description remplie comptant pour un. Utilisé par les tâches (colonnes, tri, export, filtre « A des commentaires »).
- `commentColumn(counts, idOf, descriptionOf?)` : colonne `DataColumn` « Commentaires » (`id: 'comments'`, numérique, masquée par défaut, triable, filtrable comme un nombre, cellule `CommentCount`). Seule façon de construire cette colonne (règle eslint). Utilisée par `TimeLog`, les routines (`routine-columns.ts`), la trésorerie (`EntriesPanel`, `BudgetsPanel`), la facturation (`CatalogPanel`, `DocumentsTable`), l’agenda (`WorkSchedulesManager`), le stock (`StockTable`), les listes (`ListPage`), les achats (`ShoppingPage`, `ShoppingProducts`, `ShoppingListPage`), la bibliothèque (`LibraryPage`).
