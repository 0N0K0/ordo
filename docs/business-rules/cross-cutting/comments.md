# Règles métier — Commentaires

Règles des commentaires markdown, ceux des tâches (synchronisables avec GitHub) comme ceux de tous les autres éléments : une seule table `Comment`, une cible par commentaire. Sources : `apps/api/src/services/core/comments.ts`, `apps/api/src/services/core/occurrence-rows.ts` (le moteur du déplacement des lignes par occurrence, `remapRows` : ordre, collisions, et la confirmation des pertes), `apps/api/src/services/calendar/occurrence-rows.ts` (les lignes d’un évènement ou d’une routine, chaque sorte lue, déplacée et supprimée par son domaine, `OccurrenceRowStore` : commentaires dans `core/comments.ts`, liens des temps dans `tasks/time-entries.ts`, listes à cocher dans `shopping/lists.ts`, liens avec des évènements dans ce fichier), `apps/api/src/graphql/modules/comments.ts`, `apps/api/src/graphql/modules/github.ts` (`Comment.githubAuthor`), `apps/api/src/services/routines/conversion.ts` (transformation tâche ↔ routine), `packages/shared/src/tasks/tasks.ts` (`commentBodySchema`), `apps/api/src/services/github/sync.ts` et `links.ts`.

Voir aussi : [Tâches](../activities/tasks.md), [Archivage](archiving.md), [GitHub](github.md), [Mails](../resources/mail.md), [Erreurs](errors.md).

## Un commentaire

- Modèle `Comment` : `body`, `createdAt`, `updatedAt`, une colonne de cible, `occurrenceDate` (routines et évènements) et, pour une tâche seulement, son lien GitHub `githubCommentId`, `githubBody`, `githubAuthor` (contrainte de la base `Comment_github_task_check` : vides sur toute autre cible).
- API : `comments`, `commentCounts`, `addComment`, `updateComment`, `deleteComment`, le champ `Comment.githubAuthor`, et `Task.commentCount`.
- Seuls les commentaires d’une tâche sont synchronisés avec GitHub (avec les commentaires de son issue).

## Corps d’un commentaire

Source : `commentBody` (`services/core/comments.ts`), `commentBodySchema`.

- Markdown, 65 536 caractères au plus : « Texte trop long. ».
- Non vide (après `trim`) : « Le commentaire est vide. ».
- Erreur rendue sous le champ `body`.
- Mentions `@identifiant` et références `#12` : voir le composant markdown ([Markdown](../../web/components/markdown.md)).

## Cibles des commentaires

Source : `COMMENT_TARGETS`, `TARGET_MODELS`.

Chaque `Comment` a exactement une cible (contrainte de la base `Comment_one_target_check`). Types de cible (enum GraphQL `CommentTarget`) et élément qui verrouille le commentaire quand il est archivé :

| Cible               | Colonne              | Verrou d’archivage                    |
| ------------------- | -------------------- | ------------------------------------- |
| `TASK`              | `taskId`             | la tâche                              |
| `ROUTINE`           | `routineId`          | la routine                            |
| `EVENT`             | `eventId`            | l’évènement                           |
| `SCHEDULE`          | `scheduleId`         | l’horaire (créneaux de travail)         |
| `TIME_ENTRY`        | `timeEntryId`        | aucun                                 |
| `SHOPPING_LIST`     | `shoppingListId`     | la liste                              |
| `SHOPPING_PRODUCT`  | `shoppingProductId`  | le produit                            |
| `SHOPPING_ITEM`     | `shoppingItemId`     | la liste d’achats de l’élément (`shoppingListId`), sinon sa commande (`orderId`, une commande sans liste) |
| `LIST_ITEM`        | `listItemId`        | la liste de l’élément (`listId`)     |
| `DOCUMENT`          | `documentId`         | le document de facturation            |
| `IMPORTED_DOCUMENT` | `importedDocumentId` | le document importé                   |
| `CATALOG_ITEM`      | `catalogItemId`      | l’article du catalogue                |
| `TREASURY_ENTRY`    | `treasuryEntryId`    | l’écriture                            |
| `BUDGET`            | `budgetId`           | le budget                             |
| `RELATION`          | `relationId`         | la relation                           |
| `LIBRARY_DOCUMENT`  | `libraryDocumentId`  | aucun                                 |
| `MAIL`              | `mailHeaderId`       | aucun (le mail reste sur son serveur) |

- Un mail est désigné par son en-tête `Message-ID` (sans chevrons) ; l’ajout donne aussi l’emplacement du mail sur son serveur, où il est lu et vérifié (« Élément introuvable. » s’il n’y est pas, ou n’a pas ce Message-ID), ou, pour un mail lu depuis sa copie gardée dans un projet, cette copie (« Élément introuvable. » si elle n’est pas celle de ce Message-ID). Voir [Mails](../resources/mail.md#commentaires-sur-un-mail).
- Pour les autres cibles, l’élément doit exister (« Élément introuvable. »).
- Supprimer l’élément supprime ses commentaires (`onDelete: Cascade`). Un mail n’est pas en base : ses commentaires sont supprimés quand il est supprimé pour de bon, sauf si une copie liée à un projet le garde (`forgetMailComments`).

## Commentaires d’une occurrence (routines et évènements)

Source : `TARGET_MODELS` (`occurrences`), `onOccurrences`, `commentsWhere`, `remapOccurrenceRows`.

- Un commentaire d’une routine ou d’un évènement récurrent porte sur **une occurrence**, pas sur toute la série : `occurrenceDate`, le jour de l’occurrence (pour une routine, le jour de ses coches, `RoutineCheck.date` ; pour un évènement, la date d’occurrence, comme `TimeEntryEvent.occurrenceDate`).
- Un évènement unique n’a qu’une occurrence : ses commentaires ont `occurrenceDate` vide.
- `addComment` : l’occurrence est requise pour une routine et un évènement récurrent (« Occurrence manquante. ») ; refusée pour un évènement unique et les autres éléments (« Cet élément n’a pas d’occurrences. ») ; date invalide sous `occurrenceDate` (« Date invalide. »). L’API ne vérifie pas que la date est bien une occurrence de la règle.
- Modifier ou supprimer un commentaire ne change pas son occurrence.
- Les commentaires suivent leur occurrence quand elle change :
  - évènement : série coupée (« celle-ci et les suivantes ») : ceux des occurrences à partir de la coupure passent au nouvel évènement, décalés d’autant de jours que l’occurrence ; série déplacée (« toute la série ») : décalés d’autant de jours ; évènement unique devenu récurrent : sa première occurrence affichée ; série devenue unique : ceux de la première occurrence deviennent ceux de l’évènement unique (les autres restent à leur date) ;
  - routine : une occurrence déplacée (exception, ou changée depuis l’agenda) emmène ses commentaires à son nouveau jour, et les ramène quand l’exception est retirée ; les autres occurrences gardent les leurs.
- Les temps d’un évènement (`TimeEntryEvent`) suivent leur occurrence de la même façon (même brique, `remapOccurrenceRows`) ; un temps n’est lié qu’une fois à une occurrence (contrainte de la base) : son lien déplacé vers une occurrence où il est déjà est supprimé (`dropClash`), le même lien deux fois.
- Une occurrence **supprimée** (évènement : « cette occurrence », « celle-ci et les suivantes » ; routine : « Supprimer celle-ci et les suivantes ») supprime ses commentaires, sa liste à cocher et, pour une routine, ses liens avec des évènements (`deleteGoneOccurrenceRows` ; ceux d’un évènement : `goneRoutineLinks`) ; tout l’évènement ou toute la routine : en cascade. La confirmation en donne le nombre (`lostOnDelete`, `commentsLostOnDelete`, avec les temps, les listes à cocher commencées et les liens).
- Une occurrence **reportée** emmène ses commentaires (et ses temps) vers l’évènement de report.
- « Annuler » après la suppression d’une occurrence de routine (`THIS`) rend ses commentaires (`deleteGoneComments` renvoie ceux supprimés, `restoreComments` les recrée sur l’occurrence, texte vérifié, dates d’origine). Une occurrence d’évènement supprimée n’a pas d’« Annuler ».
- Une règle changée qui fait disparaître des occurrences (sans les décaler) supprime leurs commentaires (avec leurs listes à cocher et, pour une routine, leurs liens avec des évènements ; les liens de routines d'une occurrence d'évènement perdue partent de même), après confirmation (`lostOccurrences`, `confirmLostOccurrences` de `services/calendar/occurrence-rows.ts`, `assertLossConfirmed` de `services/core/occurrence-rows.ts`, erreur `CONFIRMATION_REQUIRED` tant que `confirmLoss` n’est pas vrai), une fois l’élément enregistré (dans sa transaction pour un évènement) : un enregistrement refusé ne perd rien. De même pour un changement de créneaux, de types ou de personnes qui fait disparaître des occurrences de routines (`settleScheduleChange`) : ses commentaires, listes à cocher et liens avec des évènements partent une fois le changement enregistré.
- Une occurrence déplacée (une exception, une série décalée ou coupée) emmène ses commentaires, sa liste à cocher et, pour une routine, ses liens avec des évènements (`remapOccurrenceRows`). Une occurrence de routine fusionnée avec celle du jour où elle va note les lignes qu'elle y apporte (`occurrenceRowIds`) : défaire la fusion les remet à son jour (`putOccurrenceRows`, sur `remapOccurrenceRows` : une liste à cocher ou un lien que ce jour a déjà reste où il est), celles de l'autre restent. « Celle-ci et les suivantes » d'une routine garde les commentaires des occurrences qui restent après la coupure (`except` de `GoneCommentOccurrences`). Voir [Agenda](../activities/calendar.md) et [Routines](../activities/routines.md).

### Commentaires écrits avant les occurrences

Source : `placeLegacyComments` (`services/core/comments.ts`), `placeLegacyRoutineComments` (`services/routines/routines.ts`), `placeLegacyEventComments` et `firstShownOccurrence` (`services/calendar/calendar-events.ts`).

- Les commentaires existants n’ont pas d’occurrence (`occurrenceDate` vide) : la migration `20261120120000_comment_occurrences` n’ajoute que la colonne.
- L’API les place la première fois qu’ils sont lus (`comments`, `commentCounts`, `lostOnDelete`), ou avant un changement des occurrences (déplacement, coupure, report, suppression), avec les règles d’occurrences de l’application, puis les enregistre :
  - routine : l’occurrence en cours le jour où le commentaire a été écrit (`createdAt`, heure de Paris), calculée comme `currentDate` (règle, cas, créneaux, exceptions, « Ouverture ») ; aucune en cours ce jour-là : la suivante ; aucune non plus (écrit après la fin de sa répétition) : la dernière (`lastOccurrenceBefore`, cherchée sur dix ans en arrière) ; sinon la première ; sinon le premier jour de la routine. Une routine archivée est calculée comme si elle ne l’était pas ;
  - évènement récurrent : la première occurrence affichée de la série (occurrences supprimées et occurrences annulées sautées ; cherchée sur dix ans ; aucune : laissés sans date).
- Un commentaire sans date d’un évènement **unique** est le sien (sa seule occurrence) : il n’est jamais déplacé. Sur un évènement récurrent, un commentaire sans date ne peut être qu’ancien : un évènement unique devenu récurrent passe aussitôt les siens à sa première occurrence affichée. Aucun marqueur n’est donc nécessaire.

## Archivage : lecture seule

- Un élément archivé est en lecture seule, ses commentaires aussi : ajouter, modifier ou supprimer un commentaire d’un élément archivé (ou d’un article d’une liste d’achats ou liste archivée) est refusé : « Élément archivé : restaurez-le pour le modifier. ».
- Même règle pour les tâches : pas de commentaire ajouté, modifié ou supprimé sur une tâche archivée (« Élément introuvable. » si la tâche n’existe pas, « Commentaire introuvable. » si le commentaire n’existe pas).
- La synchronisation GitHub n’y est pas soumise : les commentaires d’une tâche archivée liée à une issue restent synchronisés (ceux ajoutés, modifiés ou supprimés sur GitHub le sont dans Ordo), et une tâche dont l’item quitte le tableau reçoit le commentaire « Retirée du tableau GitHub le JJ/MM/AAAA : tâche archivée. » (voir [GitHub](github.md#étapes)).

## Lecture et comptage

- `comments(target, id, occurrenceDate?)` : les commentaires de l’élément, du plus ancien au plus récent ; pour une routine ou un évènement, ceux de l’occurrence donnée (aucune : ceux d’un évènement unique).
- `commentCounts(target, ids)` : nombre de commentaires par élément demandé (0 compris), sans doublon ; pour `ROUTINE` et `EVENT`, les `ids` sont des clés d’occurrence (`occurrenceKey` : « id|AAAA-MM-JJ », l’identifiant seul pour un évènement unique).
- `Task.commentCount` : nombre de commentaires de la tâche (lu avec les tâches ; un commentaire ajouté, modifié ou supprimé recharge aussi les tâches).
- Les compteurs de l’API ne comptent **pas** la description. Écran (colonne « Commentaires », où une description remplie compte pour un) : voir [Commentaires](../../features/cross-cutting/comments.md#colonne--commentaires-).

## Commentaires de tâche et GitHub

Source : `services/github/sync.ts` (`syncComments`, qui écrit par `writeSyncedComment`, `addSyncedComment` et `deleteSyncedComment` de `services/core/comments.ts`), `deleteCommentWithGithub` (`services/github/comment-deletions.ts`, appelé par la mutation `deleteComment` : `deleteComment` de `services/core/comments.ts` et la suppression GitHub à faire, dans une transaction).

- Pour une tâche liée à une issue GitHub, les commentaires sont synchronisés dans les deux sens : un nouveau commentaire de chaque côté est copié de l’autre ; un commentaire modifié est fusionné à trois voies contre son dernier corps synchronisé (`githubBody`), la modification la plus récente gagnant un conflit ; un commentaire supprimé d’un côté est supprimé de l’autre.
- `githubAuthor` : auteur sur GitHub, enregistré pour tout commentaire synchronisé, le compte connecté compris (un commentaire publié depuis Ordo : le compte qui l’a publié) ; l’API ne le rend que quand ce n’est pas le compte connecté (ou le dernier connu, jeton oublié) (ses propres commentaires et ceux écrits dans Ordo n’affichent pas d’auteur). Voir [GitHub](github.md#commentaires-issues).
- Supprimer un commentaire de tâche synchronisé supprime aussi le commentaire de l’issue : sa suppression sur GitHub est inscrite avec la suppression dans Ordo, tentée en arrière-plan, puis de nouveau à chaque synchronisation jusqu’à ce que GitHub l’ait supprimé ; entre-temps, le commentaire resté sur l’issue ne revient jamais dans Ordo. Voir [GitHub](github.md#commentaires-issues).
- Détails dans [GitHub](github.md).

## Duplication et suppression de tâche

- Dupliquer une tâche ne copie pas ses commentaires.
- Supprimer une tâche supprime ses commentaires.
- Transformer une tâche en routine déplace ses commentaires sur la routine, à sa première occurrence (identifiant, texte et date d’écriture gardés ; la date de dernière modification devient celle de la transformation ; lien GitHub perdu) ; transformer une routine en tâche déplace sur la tâche ceux de son occurrence en cours (sinon la suivante, sinon la première), les autres sont supprimés avec la routine (comptés dans la confirmation). Source : `moveComments` (`services/core/comments.ts`). Voir [Tâches](../activities/tasks.md#transformer-en-routine) et [Routines](../activities/routines.md#transformer-en-tâche).
