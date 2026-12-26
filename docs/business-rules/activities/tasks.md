# Règles métier — Tâches

Règles appliquées par l’API aux tâches et à ce qui les organise : statuts, priorités, types et catégories, sous-tâches, jalons, sprints, blocages et relations, effort, dates et retard, vues enregistrées. Sources : `apps/api/src/services/tasks/**` (`tasks.ts`, `task-hours.ts`, `task-labels.ts`, `milestones.ts`, `sprints.ts`, `task-views.ts`, `task-import.ts`, `task-github.ts`), `apps/api/src/graphql/modules/tasks.ts`, `packages/shared/src/tasks/**`, `apps/api/prisma/schema.prisma` et les migrations (déclencheurs).

Voir aussi : [Automatisations des tâches](task-automations.md), [Temps passé](time.md), [Commentaires](../cross-cutting/comments.md), [Archivage](../cross-cutting/archiving.md), [Personnes](../cross-cutting/people.md), [Dates](../cross-cutting/dates.md), [Ordre manuel](../cross-cutting/ordering.md), [Libellés et limites](../cross-cutting/naming.md), [Erreurs](../cross-cutting/errors.md), [GitHub](../cross-cutting/github.md).

## Modèle d’une tâche

| Champ                                      | Règle                                                                                                                                                                                              |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `label`                                    | Requis, texte nettoyé (`trim`), 250 caractères au plus (`TEXT_MAX`, `taskLabelSchema`). Message : « Le libellé est requis. », « 250 caractères maximum. ». Pas unique : deux tâches peuvent porter le même libellé.                            |
| `number`                                   | Numéro lisible `#12`, **par projet**, donné par la base (voir [Numérotation](#numérotation)). Aucun sans projet. Les liens utilisent toujours l’`id`.                                              |
| `description`                              | Markdown, 65 536 caractères au plus (« Texte trop long. ») ; un texte vide ou blanc est enregistré `null` (`markdownSchema`).                                                                      |
| `projectId`                                | Facultatif : une tâche peut n’appartenir à aucun projet (pas de numéro, ni jalon, ni sprint, ni item GitHub). Le projet ne change pas par `updateTask` mais par transfert (`bulkTransferTasks`).   |
| `statusId`, `priorityId`, `typeId`         | Une valeur des listes de paramètres, facultative. Supprimer la valeur la retire des tâches (`onDelete: SetNull`) ; priorités et types sont aussi ceux des routines. |
| `categoryIds`                              | Plusieurs catégories ([Catégories](../cross-cutting/categories.md)). |
| `assigneeIds`                              | Contributeurs assignés (voir [Assignés](#assignés-et-bénéficiaires)).                                                                                                                              |
| `beneficiaryIds`, `beneficiaryRelationIds` | « Bénéficiaires » : contributeurs et relations pour qui est la tâche.                                                                                                                              |
| `effort`                                   | Nombre ≥ 0 et ≤ 1 000 000, ou vide (`effortSchema`), enregistré arrondi à 5 décimales (`roundNumber` : à la création, à la modification, en masse, par une automatisation, tiré de GitHub). Messages : « Nombre attendu. », « L’effort ne peut pas être négatif. », « Valeur trop grande. ». Pas d’unité imposée. |
| `duration`                                 | « Durée » : le temps qu’il faut pour faire la tâche, en minutes (`taskDurationSchema`, sur `durationMinutesSchema`) : de 1 minute à 24 heures, ou vide (`null`, par défaut). Messages : « Au moins 1 minute. », « 24 heures maximum. ». Mêmes bornes et même champ (`DurationInput`) que la « Durée » d’un moment de routine. L’agenda (semaine, jour) en fait un seul bloc de cette durée, le premier jour de sa période (de son « Ouverture » à son échéance), à partir d’aujourd’hui (aujourd’hui, à partir de maintenant), qui a le temps, enchaîné avec les autres ; aucun jour jusqu’à son échéance : triangle orange « Planning à réorganiser pour pouvoir réaliser la tâche dans le temps imparti », et le bloc posé quand même le jour de son échéance (aujourd’hui en retard), en dépassement, compté dans le temps occupé de ce jour (voir [Agenda › Jour d’une tâche](../../features/activities/calendar.md#ce-que-lagenda-affiche)). L’« Ouverture » n’est ni une plage ni une durée. |
| `startDate`, `endDate`                     | « Début », « Fin » : jours (YYYY-MM-DD) où la tâche a été réellement commencée et finie ; un « Début » à venir est le jour où l’on a choisi de la faire (avant lui, elle n’est ni à faire ni faisable, voir [Ma journée](my-day.md#tâches-du-jour)) ; la fin ne précède pas le début.                                                                                                                                               |
| `minDate`                                  | « Ouverture » : la tâche n’est pas à faire avant. Sans elle, celle de son parent, sinon celle de son jalon, de son projet ou de son premier sprint (voir [Dates suivies](#dates-suivies)).            |
| `deadline`                                 | « Échéance » : au-delà, une tâche ouverte est en retard. Sans elle, celle de son parent, sinon celle de son jalon ou de son premier sprint.                                                         |
| `slotCondition`                            | Condition de créneaux, la même que celle des routines : groupes ET / OU sur des créneaux nommés, des types de créneaux (de cet espace ou d’un autre espace de l’utilisateur), éphémérides et types d’éphémérides compris, et le temps libre (qui ignore les éphémérides) ; `null` = n’importe quand. Validée par `slotConditionSchema` (voir [Agenda](calendar.md)). |
| `hours`                                    | « Horaires » : `{ cases, exceptions }`, les jours et heures où la tâche est faisable, des cas de la forme de ceux d’un créneau, et leurs occurrences supprimées à côté d’eux, à la forme des exceptions d’un créneau (voir [Horaires](#horaires)) ; aucun cas = n’importe quand (par défaut). |
| `location`, `locationLat`, `locationLon`   | Lieu, le champ des évènements et des routines : texte libre facultatif, 250 caractères au plus (`optionalText`, vide → `null`), et son point quand il est choisi sur la carte ou dans une recherche (voir [Lieux](../cross-cutting/geo.md#durées-saisies-sur-un-élément)). Ni trajet, ni heure de départ ou de retour : une tâche n’a pas d’heures. Un point va avec un lieu, ses deux coordonnées ou aucune (`storedLocation`). |
| `links`                                    | Liens, ceux des évènements : 20 au plus (« 20 liens maximum. »), adresse http ou https (« Lien invalide (http ou https). »), libellé facultatif de 250 caractères (`itemLinksSchema`). Aucun par défaut. |
| `libraryDocumentIds`, `projectResourceIds` | Documents : de la bibliothèque, et de projets de l’arborescence de son projet (aucun sans projet), 50 au plus de chaque sorte ; non hérités. Voir [Documents liés](../cross-cutting/files-and-attachments.md#documents-liés-aux-tâches-routines-et-évènements). |
| `reminders`                                | Rappels : seulement à une heure (heure de Paris ; « Une tâche n’a que des rappels à une heure précise. ») : « À HH:MM » (`{ at }`) et « N jours avant, à HH:MM » (`{ at, days }`, 1 à 30 jours), 10 au plus (« 10 rappels maximum. », « Heure attendue (HH:MM). », `taskRemindersSchema`), dédoublonnés et triés (`normalizedReminders`) ; « À HH:MM » sonnés chaque jour où elle est à faire, de son premier jour à faire (`taskOpensOn` : son ouverture suivie, voir [Dates suivies](#dates-suivies), ou son « Début » : débutée, ou à venir après l’ouverture ; rien avant un « Début » à venir) à l’échéance, le jour de l’échéance seulement sans ouverture ni début ; « N jours avant » une fois, N jours avant l’échéance ; jamais sans échéance, sans limite de 24 heures. Aucun par défaut. Voir [Alarmes](alarms.md#rappels-des-tâches-routines-et-évènements). |
| `deadTimes`                                | Temps morts : `[{ label, minutes, ringtone? }]`, 20 au plus ; « Lancer » l’un d’eux lance un minuteur rattaché à la tâche ; ce n’est pas du temps passé. Aucun par défaut. Voir [Alarmes](alarms.md#temps-morts). |
| `savedCountdownIds` (relation `savedCountdowns`) | Minuteurs enregistrés de l’espace qu’elle lance (20 au plus), changés par `setSavedCountdownLinks` (pas par `updateTask`) ; « Lancer » l’un d’eux démarre un minuteur rattaché à la tâche. Aucun par défaut. Voir [Alarmes](alarms.md#minuteurs-enregistrés). |
| `parentId`                                 | Tâche parente (sous-tâches).                                                                                                                                                                       |
| `inheritedFields`                          | Champs que la sous-tâche prend de son parent, en direct (voir [Héritage](#héritage)) ; vide pour une tâche du premier niveau.                                                          |
| `milestoneId`                              | Un jalon.                                                                                                                                                                                          |
| `sprintIds`                                | Plusieurs sprints (une tâche peut s’étaler sur plusieurs).                                                                                                                                         |
| `position`                                 | Ordre manuel global (voir [Ordre manuel](#ordre-manuel-et-déplacement)).                                                                                                                           |
| `closedAt`, `closeReason`                  | Tâche fermée, et comment : « Terminée » (`COMPLETED`) ou « Annulée » (`NOT_PLANNED`) ; `closeReason` vide tant qu’elle est ouverte (voir [Fermer, annuler et rouvrir](#fermer-annuler-et-rouvrir)). Indépendants du statut. |
| `archivedAt`, `archivedByCascade`          | Archivage, avec la trace d’un archivage en cascade.                                                                                                                                                |
| `importRef`                                | « ID d'import » : l'ID de sa ligne dans le dernier tableau importé dans son projet, écrit par l'import seul (voir [Import](#import-dun-tableau-de-tâches)) ; unique dans le projet, aucun sans projet ; effacé quand la tâche change de projet. Lisible par GraphQL, jamais envoyé par un formulaire. |
| `github*`                                  | Synchronisation avec un item de tableau GitHub (voir [GitHub](../cross-cutting/github.md)).                                                                                                        |

Champs calculés exposés par GraphQL (`apps/api/src/graphql/modules/tasks.ts`) :

- `closed` : `closedAt !== null`.
- `cancelled` : fermée comme annulée (`closeReason` `NOT_PLANNED`) ; elle s’affiche barrée.
- `effectiveMinDate`, `effectiveDeadline` : « Ouverture » et « Échéance » que la tâche suit ; `dueDay` : son échéance réelle (voir [Dates et retard](#dates-et-retard)) ; `minDateSource`, `deadlineSource` : d’où elles viennent quand ce ne sont pas les siennes (`PARENT`, `MILESTONE`, `PROJECT`, `SPRINT`), voir [Dates suivies](#dates-suivies).
- `inheritedFields`, `effective` (valeurs suivies : projet, priorité, jalon, assignés, bénéficiaires, condition, horaires, lieu, dates) et `inheritance` (état et source de chaque champ hérité), voir [Héritage](#héritage).
- `githubLinked` : la tâche a un `githubItemId`.
- `githubState` : état GitHub dans une arborescence liée (`SYNCED`, `NOT_SENT`, `REMOVED` ; null hors d’une arborescence liée) ; `githubSendable` : « Envoyer sur GitHub » est proposé (voir [GitHub](../cross-cutting/github.md#envoyer-sur-github)).
- `blockingIds` (tâches qu’elle bloque), `blockedByIds` (tâches qui la bloquent), `relatedIds` (relations dans les deux sens).
- `commentCount` : nombre de commentaires de la tâche (ses commentaires : `comments(target: TASK, id)` de [Commentaires](../cross-cutting/comments.md)).
- `trackedSeconds` : temps passé, en secondes (voir [Temps passé d’une tâche](time.md#temps-passé-dune-tâche-dune-routine-dun-évènement)).
- `slotCondition` lue par `readSlotCondition` (une valeur illisible devient `null`) ; un groupe vide est enregistré comme `null`.
- Créneaux, types et anniversaires de la condition (anniversaire d’une personne ou tous) : existants (« Créneau », « Type de créneau », « Espace », « Contributeur », « Relation » introuvable) ; un créneau, un type ou une personne archivé n’est pas accepté, sauf s’il est déjà dans la condition de la tâche (`assertConditionSchedules`, voir [Agenda](calendar.md#condition-de-créneaux-des-tâches-et-routines)) ; gardé, il ne donne aucun moment : la tâche n’est pas faisable par lui.
- Un type sans aucun créneau ne permet aucun moment : une tâche limitée à ce type (« sur l’un des types ») n’est jamais faisable tant qu’aucun créneau de ce type n’existe (comportement voulu).

## Création

Source : `createTask` (`services/tasks/tasks.ts`).

- Libellé vide refusé sous le champ : « Le libellé est requis. ».
- Le projet, s’il est donné, doit exister et ne pas être archivé (« Projet introuvable. » / « Élément archivé : restaurez-le pour le modifier. » sous `projectId`).
- Statut, priorité, type, catégories et assignés doivent exister (« Statut introuvable. », « Priorité introuvable. », « Type introuvable. », « Catégorie introuvable. », « Assigné introuvable. »). Les bénéficiaires sont vérifiés par `assertBeneficiaries` (voir [Personnes](../cross-cutting/people.md)).
- Aucune valeur archivée ne peut être donnée à une nouvelle tâche (statut, priorité, type, jalon, sprints, assignés, bénéficiaires contributeurs et relations, catégories) : erreur « Élément archivé : restaurez-le pour le modifier. » sous le champ concerné ; une catégorie non utilisable pour les tâches non plus : « Cette catégorie n’est pas utilisable pour les tâches. » sous `categoryIds` (celles que la tâche a restent).
- Parent, jalon et sprints sont vérifiés comme décrit plus bas (même arborescence de projets).
- Assignés : seuls les contributeurs du projet (voir plus bas).
- La tâche est placée **à la fin** de l’ordre manuel (`nextPositionIn('task')`).
- Aucun statut n’est imposé par l’API ; l’interface propose le premier statut « À faire » non archivé (voir [Fonctionnalités](../../features/activities/tasks.md)).

## Modification

Source : `updateTask`.

- Une tâche archivée n’est pas modifiable (« Élément archivé : restaurez-le pour le modifier. ») : la restaurer d’abord.
- Champ omis = inchangé, `null` = vidé.
- Un lieu donné remplace aussi son point (`null` : aucun) ; `hours: null` (ou des horaires sans cas) retire les horaires ; `links: null` retire tous les liens ; `reminders: null` retire tous les rappels ; `deadTimes: null` retire tous les temps morts.
- Les valeurs archivées que la tâche a **déjà** restent valides ; seules les valeurs archivées **nouvellement** données sont refusées.
- La période de dates reste valide en tenant compte des dates actuelles (`assertDateRange`) : « La fin doit suivre le début. » sous `endDate`.
- L’« Échéance » ne précède pas l’« Ouverture » : « La fin doit suivre le début. » sous `deadline`, refusé par le formulaire (`taskFormSchema`) et par l’API (`assertDateRange` sur les valeurs propres, voir [Dates et retard](#dates-et-retard)).

## Numérotation

Source : migrations `20261107200000_task_numbers_per_project` et `20261114120000_tasks_without_project` (déclencheur `task_project_number`).

- Chaque projet et sous-projet a ses propres numéros 1, 2, 3… (`@@unique([projectId, number])`).
- Le numéro est donné **par la base**, à la création et à chaque changement de projet : le plus grand numéro du projet + 1, sous un verrou par projet (`pg_advisory_xact_lock`).
- Sans projet : pas de numéro (`number = null`). Rattachée ensuite à un projet, la tâche prend le numéro suivant de ce projet.
- Un transfert donne donc un nouveau numéro, son annulation aussi (la tâche ne reprend pas son ancien numéro) ; les « #12 » écrits dans les textes sont des liens par `id` (migration de renumérotation), ils suivent la tâche.

## Statuts, priorités, types

Source : `services/tasks/task-labels.ts` (via `createLabelService`, `services/core/labels.ts`), `packages/shared/src/tasks/task-columns.ts`.

- Chaque liste est une liste de paramètres : libellé requis (250 caractères au plus, `labelTextSchema`), couleur `#rrggbb` requise (« Couleur invalide (format #rrggbb). »), position manuelle, image facultative.
- Libellé unique dans sa liste ; conflit (`CONFLICT`) :
  - « Un statut porte déjà ce libellé. »
  - « Une priorité porte déjà ce libellé. »
  - « Un type porte déjà ce libellé. »
- Priorités et types sont communs aux tâches et aux routines ([Routines](routines.md#validation-routineschema-parseroutine)) : leurs usages comptent les deux. Les automatisations ne portent que sur les tâches.
- Création à la fin de la liste. Modification refusée si l’élément est archivé. Suppression : les tâches qui l’utilisent le perdent (statut, priorité, type remis à vide), et les routines leur priorité ou leur type.
- Archivage par la mutation générique (`setArchived`, voir [Archivage](../cross-cutting/archiving.md)) : une valeur archivée reste sur les tâches qui l’ont mais n’est plus proposée ni acceptée pour d’autres.

## Catégories

Les catégories des tâches (plusieurs par tâche) sont les [catégories](../cross-cutting/categories.md) utilisables pour les tâches (`forTasks`), en arbre, partagées avec les autres fonctionnalités ; synchronisées avec les labels GitHub ([GitHub](../cross-cutting/github.md)). Créée depuis les réglages des tâches, une catégorie demande une couleur et est utilisable pour les tâches. Supprimée, les tâches la perdent (par les règles des tâches).

### Catégories de statut

Un statut a une catégorie fixe (`TASK_STATUS_CATEGORIES`), `TODO` par défaut à la création :

| Catégorie     | Libellé (statut) | Libellé (tâches) | Classement |
| ------------- | ---------------- | ---------------- | ---------- |
| `TODO`        | « À faire »      | « À faire »      | ouvert |
| `IN_PROGRESS` | « En cours »     | « En cours »     | ouvert |
| `DONE`        | « Terminé »      | « Terminée »     | fermé  |
| `CANCELLED`   | « Annulé »       | « Annulée »      | fermé  |

- La catégorie donne le sens du statut quel que soit son libellé (filtres, tâches « en cours » de l’accueil, filtre « Catégorie de statut ») : c’est un **classement**. Aucune catégorie ne ferme ni ne rouvre une tâche, « Annulé » comprise ; changer la catégorie d’un statut ne change pas ses tâches.
- **C’est l’état ouvert / fermé (`closedAt`) qui dit si une tâche est faite**, et `closeReason` comment elle l’a été. Le lien entre le statut « Annulé » et une tâche annulée passe par des [règles d’automatisation](task-automations.md#règles-du-statut--annulé-) de l’espace, modifiables.

## Fermer, annuler et rouvrir

Source : `setTasksClosed`.

- Au moins une tâche (« Aucune tâche sélectionnée. »), toutes existantes, aucune archivée (sauf pour une règle de leur archivage, voir [Automatisations](task-automations.md#actions), et pour « Annuler » d’une règle, `restoring`).
- Une tâche se ferme de deux façons : **« Terminée »** (« Fermer », `closeReason` `COMPLETED`, par défaut) ou **« Annulée »** (« Annuler », `NOT_PLANNED`, comme une issue GitHub fermée « not planned »). Fermer pose `closedAt` à maintenant ; une tâche déjà fermée **garde sa date de fermeture** et prend la nouvelle façon (une tâche terminée annulée ensuite). Rouvrir vide `closedAt` et `closeReason`, quelle que soit la façon.
- Fermer, annuler ou rouvrir ne change pas le statut (les règles de l’espace peuvent le faire).
- Une tâche fermée, terminée ou annulée, ne bloque plus les tâches qu’elle bloque, n’est jamais en retard et compte comme faite (avancement des jalons, sprints, sous-tâches).
- Écran (tâche terminée ou annulée atténuée, annulée barrée, icône d’état) : voir [Tâches › États particuliers](../../features/activities/tasks.md#états-particuliers).

## Historique des statuts

Source : migration `20261107120000_workspaces` (fonction de déclencheur), modèle `TaskStatusChange`, `sprintTaskStatuses` (`services/tasks/sprints.ts`).

- Un déclencheur de base enregistre une ligne `TaskStatusChange` (statut, fermée ou non, moment) à la création d’une tâche et à chaque changement de statut ou d’état ouvert / fermé ; au premier changement d’une tâche sans historique, son état initial est d’abord enregistré à sa date de création.
- Le statut enregistré reste même si le statut est supprimé ensuite.
- Sert à connaître le statut d’une tâche à la fin d’un sprint passé (voir [Sprints](#sprints)).

## Sous-tâches

Source : `assertParent`, `moveTask`, `setTaskArchived`, `bulkDeleteTasks`.

- Le parent doit exister (« Tâche parente introuvable. ») et ne pas être archivé.
- Le parent appartient à la **même arborescence de projets** (même projet racine) : « La tâche parente doit appartenir au même projet ou à l’un de ses sous-projets. ». Une tâche sans projet n’a qu’un parent sans projet : « La tâche parente doit aussi être sans projet. ». Une sous-tâche peut donc être dans un autre projet de la même arborescence.
- Pas de boucle : « Un élément ne peut pas être rangé sous lui-même ni sous l’un de ses sous-éléments. ».
- Supprimer un parent : `onDelete: SetNull` côté base, mais l’API choisit (voir [Suppression](#suppression)).

## Ordre manuel et déplacement

Source : `moveTask`, `moveBefore` (`services/core/ordering.ts`, partagé avec les routines).

- Un seul ordre manuel global pour toutes les tâches (`position`) ; placer « avant telle tâche » fonctionne aussi dans une vue filtrée.
- `beforeId` : la tâche à précéder ; `null` : à la fin. Tâche voisine inconnue : « Tâche introuvable. ».
- `parentId` donné : change aussi de parent (vérifié comme ci-dessus) ; `null` : tâche de premier niveau ; omis : parent inchangé.
- Une tâche archivée ne se déplace pas.
- Seules les lignes dont la position change sont écrites.
- La mutation rend la tâche telle qu’enregistrée, sous son nouveau parent.

## Blocages et relations

Source : `addTaskBlock`, `removeTaskBlock`, `addTaskRelation`, `removeTaskRelation`, `assertSameTree`.

- Lien « bloque » (`TaskBlock`, orienté : `blockerId` bloque `blockedId`) et lien « relative à » (`TaskRelation`, symétrique, stocké une seule fois avec `taskAId < taskBId`).
- Les deux tâches : différentes (« Une tâche ne peut pas être liée à elle-même. » ; la base le refuse aussi, contraintes `TaskBlock_not_self_check` et `TaskRelation_not_self_check`), existantes, non archivées, de la même arborescence de projets (ou toutes deux sans projet) : « Les deux tâches doivent appartenir au même projet ou à ses sous-projets (ou être toutes deux sans projet). ».
- Pas de blocage circulaire (chemin de blocages entre les deux, dans l’autre sens) : « Ce lien créerait une boucle. ».
- Ajouter un lien existant ne fait rien (`upsert`). Retirer un lien est refusé si l’une des tâches est archivée.
- La synchronisation GitHub ajoute et retire les liens d’une tâche archivée comme ceux des autres (`restoring`), pour qu’ils soient les mêmes que ceux de l’issue (voir [GitHub](../cross-cutting/github.md#étapes)).
- Une tâche **bloquée** (calcul de l’interface, `isBlocked`) est une tâche ouverte qui dépend d’au moins une tâche ouverte et non archivée.

## Jalons

Source : `services/tasks/milestones.ts`, `assertMilestone`.

- Un jalon appartient à un projet (actif à la création : « Projet introuvable. » / archivé refusé).
- Libellé requis, 250 caractères au plus (`milestoneLabelSchema`) ; description markdown facultative ; échéance (`dueDate`) facultative.
- Créé à la fin de la liste du projet ; réordonné par `moveMilestone` (index dans son projet).
- Modifier ou déplacer est refusé si le jalon ou son projet est archivé.
- Une tâche ne prend qu’un jalon de **son arborescence de projets** : « Le jalon doit appartenir au projet de la tâche ou à son arborescence. ». Sans projet : « Une tâche sans projet n’a pas de jalon. ».
- Supprimer un jalon (même archivé) : ses tâches le perdent simplement (aucune n’est supprimée) ; refusé si son projet est archivé (« Élément archivé : restaurez-le pour le modifier. »).
- La requête `milestones` les renvoie par échéance (sans échéance en dernier), puis position.
- Archivage par la mutation générique (`MILESTONE`), refusé (archivage comme restauration) pour un jalon d’un projet archivé.

## Sprints

Source : `services/tasks/sprints.ts`, `assertSprints`, `sprintSchema` (`packages/shared/src/tasks/tasks.ts`).

- Un sprint appartient à un projet actif ; libellé requis (250 caractères au plus, `sprintLabelSchema`), début et fin requis (« La date de début est requise. », « La date de fin est requise. »), la fin ne précède pas le début (« La fin doit suivre le début. »), objectif markdown facultatif.
- Modification refusée si le sprint ou son projet est archivé. `updateSprint` prend les champs changés seulement (`SprintPatch`), vérifiés comme le sprint entier (sa période comprise, `checkedPatch`), et rend le sprint enregistré.
- Une tâche ne prend que des sprints de son arborescence : « Les sprints doivent appartenir au projet de la tâche ou à son arborescence. » ; sans projet : « Une tâche sans projet n’est dans aucun sprint. ». Sprint inconnu : « Sprint introuvable. ».
- Supprimer un sprint (même archivé) : ses tâches le quittent simplement ; refusé si son projet est archivé (« Élément archivé… »). Dans un projet lié à un tableau GitHub, son itération reste sur le tableau ; ses items perdent seulement cette valeur.
- La requête `sprints` les renvoie par date de début puis date de création.
- Un sprint peut refléter une itération d’un tableau GitHub (`githubIterationId`, instantané `githubSnapshot`) : libellé, début et fin passent dans les deux sens à chaque synchronisation, archivé ou non ; un sprint qui chevauche un autre sprint de l’arborescence n’est pas envoyé (voir [GitHub](../cross-cutting/github.md#étapes)).
- Archivage par la mutation générique (`SPRINT`), refusé (archivage comme restauration) pour un sprint d’un projet archivé.

### Statut des tâches en fin de sprint

`sprintTaskStatuses(today)` : pour chaque sprint terminé avant `today`, et chaque tâche qu’il contient, le dernier statut enregistré jusqu’à la fin de son dernier jour (le premier enregistré si la tâche a été créée après). Les tâches sans historique sont omises (leur statut actuel vaut). Utilisé par les tableaux de bord (voir [Tableaux de bord](../resources/dashboards.md)).

## Assignés et bénéficiaires

Source : `assertProjectContributors` (`services/people/contributors.ts`), `assertBeneficiaries` (`services/core/beneficiaries.ts`).

- Pour une tâche d’un projet, seuls peuvent être **ajoutés** comme assignés : l’utilisateur de l’app (« Moi », contributeur lié à un utilisateur) et les contributeurs rattachés au projet ou à l’un de ses projets parents. Sinon : « Seuls les contributeurs du projet peuvent être choisis. » sous `assigneeIds`.
- Les assignés déjà présents restent valides même s’ils ne sont plus rattachés.
- Une tâche sans projet accepte tous les contributeurs.
- Un contributeur archivé n’est pas accepté comme nouvel assigné.
- Bénéficiaires : n’importe quel contributeur ou relation (règle détaillée dans [Personnes](../cross-cutting/people.md)).

## Héritage

Source : `effectiveTask` (`packages/shared/src/tasks/task-inheritance.ts`, sur `resolveInheritance` de `core/inheritance.ts`), `services/tasks/task-inheritance.ts`, colonne `Task.inheritedFields`. Les routines suivent la même règle ([Routines](routines.md#héritage)).

- **Champs hérités** d’une sous-tâche : projet (`PROJECT`), assignés (`ASSIGNEES`), bénéficiaires, contributeurs et relations ensemble (`BENEFICIARIES`), condition de créneaux (`SLOT_CONDITION`), horaires (`HOURS`), « Ouverture » (`MIN_DATE`), « Échéance » (`DEADLINE`), lieu avec son point (`LOCATION`), priorité (`PRIORITY`), jalon (`MILESTONE`). Le reste (statut, type, catégories, sprints, effort, « Durée », rappels…) n’est jamais hérité.
- **Trois états par champ** : hérité (la valeur suivie est celle du parent, en direct, en remontant la chaîne des parents ; une boucle s’arrête au dernier élément vu) ; valeur propre ; vidé exprès (« aucun », même si le parent en a un ; une date vidée exprès se comporte comme celle d’une tâche du premier niveau : sans celle du parent, avec le repli jalon / projet / sprint, voir [Dates suivies](#dates-suivies)). Un champ est hérité quand il est dans `inheritedFields` ; sinon c’est la valeur de la tâche (vide : vidé exprès).
- **Seule une sous-tâche hérite** : une tâche du premier niveau n’a que ses valeurs (vide = vide) ; sa liste est toujours vide.
- **Vivant** : changer le parent, ou une valeur du parent, change aussitôt ce que suit l’enfant ; rien n’est recopié, sauf le projet (ci-dessous). Ranger la tâche sous un autre parent ne demande rien : elle suit le nouveau.
- **Valeur égale à celle du parent = héritée** : une sous-tâche dont la valeur propre d’un champ est celle qu’elle hériterait (comparée telle qu’affichée : les listes sans leur ordre, vide égal à vide) hérite de ce champ, à son enregistrement comme à celui de son parent (pour ses sous-tâches directes) : création (import compris), modification, modification en masse, rangée sous un parent, « Vider » un champ que le parent n’a pas, copie (« Dupliquer », chaque copie et ses sous-tâches copiées), valeurs reçues de GitHub (voir [GitHub](../cross-cutting/github.md#correspondances-et-cas-particuliers)) ; pas pendant une annulation, qui remet les valeurs telles qu’elles étaient (`inheritEqualTaskValues`, `fieldsEqualToInherited`). Une tâche transformée en routine (et l’inverse) n’a ni parent ni sous-élément : la règle n’a rien à y faire, ses valeurs suivies deviennent les siennes. Ses dates sont comparées à celle qu’elle suivrait en héritant (son parent, sinon son jalon, son projet ou son premier sprint). Seule sa liste des champs hérités change ; rien de nouveau à l’écran, le champ passe à « Hérité de « … » ». Ses « Horaires » se comparent jour par jour (`settledOwnExceptions`) : hérités, une exception propre identique à celle du parent le même jour est retirée si l’affichage reste le même ; propres, les mêmes cas et les mêmes exceptions que le parent les rendent hérités, sans exceptions propres. Les données d’avant cette règle ne sont pas converties.
- **Placée sous un parent après coup** (une tâche du premier niveau rangée sous une autre : panneau, cellule « Tâche parente », glisser dans l’arbre) : ses champs **vides** héritent aussitôt, comme à la création ; ses valeurs propres restent (`adoptedTaskFields` sur `emptyTaskFields`, dans `updateTask` et `moveTask`). Une tâche qui change de parent garde sa liste : ses champs hérités suivent le nouveau, un champ vidé exprès reste vidé.
- **Projet** : hérité, il est aussi recopié dans `projectId` (numéros, jalons, sprints, GitHub, temps en dépendent). La règle de l’arborescence le garde dans celle du parent ; une sous-tâche héritant son projet, rangée sous un parent d’un autre projet de l’arborescence, part dans ce projet avec ses sous-tâches (comme un transfert) ; transférée seule dans un autre projet de l’arborescence, son projet devient le sien. Le projet ne se vide pas (« Le projet d’une sous-tâche ne se vide pas : elle reste dans l’arborescence de projets de sa tâche parente. » sous `clear`).
- **Perdre son parent** (mise au premier niveau, parent hors de l’arborescence après un transfert, parent supprimé, parent retiré par GitHub) : chaque champ hérité devient propre, avec la valeur qu’elle suivait ; rien ne change à l’écran (`freezeTaskInheritance`, `frozenTaskWrites`, sur `frozenTask`, que la simulation d'un import suit aussi). Une date qui venait du jalon, du projet ou du sprint n’est pas recopiée : elle en vient toujours. Un changement refusé (une vérification qui échoue, une tâche voisine introuvable au déplacement) ne fige rien : la tâche hérite comme avant (le déplacement fige dans sa transaction, la modification remet la liste des champs hérités si elle échoue, `undoOnFailure` de `services/core/undo.ts`).
- **Écritures** :
  - `createTask` : `inheritedFields` donne les champs hérités ; omis, sous un parent, la tâche hérite de tout champ que l’entrée ne donne pas (les valeurs données pour un champ hérité ne sont pas prises ; le projet est celui du parent).
  - `updateTask` : `inherit` (champs hérités à nouveau, « Rétablir l’héritage ») et `clear` (champs vidés exprès, « Vider ») ; un champ auquel une valeur est donnée (`null` compris) devient propre ; la liste des champs hérités n’est réécrite que quand elle change, et un enregistrement qui peut la changer (un champ héritable donné, `inherit`, `clear`, un autre parent) passe après les autres écritures de l’espace et relit la tâche à son tour, même sans aucune règle d’automatisation active ; de même `bulkUpdateTasks` : deux enregistrements de champs différents en même temps (la priorité puis le jalon choisis très vite) ne s’effacent pas. L’annulation d’un transfert (`undoTaskTransfer`) prend son tour avant d’ouvrir sa transaction : les enregistrements qu’elle fait dedans (`updateTask`, `bulkUpdateTasks`) n’attendent alors aucun tour, et un enregistrement à son tour n’attend jamais une tâche qu’elle tient.
  - `bulkUpdateTasks` : `inheritFields`, `clearFields`, même règle ; des assignés ajoutés ou retirés à des assignés hérités partent de ceux que la tâche suit, qui deviennent propres.
  - GitHub reçoit les valeurs suivies (priorité, jalon, assignés, héritées comprises) ; l’échéance seulement si elle a été saisie sur une tâche (la sienne, ou celle d’un parent dont elle hérite, en remontant la chaîne), jamais celle d’un jalon, d’un projet ou d’un sprint, même par un parent ; une valeur reçue de GitHub devient propre, héritée si elle est égale à celle du parent (ci-dessus) et que GitHub reçoit la même valeur ; une sous-tâche détachée de son parent par GitHub perd son parent (ci-dessus), une tâche placée sous un parent par GitHub hérite de ses champs vides (voir [GitHub](../cross-cutting/github.md#correspondances-et-cas-particuliers)).
- **Annuler** une modification en masse d’un champ qui était hérité ou vidé le remet hérité ou vidé. Annuler « Héritage… » redonne à chaque champ son état d’avant, valeurs propres archivées depuis comprises (`updateTask` avec `restoring`), et un projet propre redevient propre avant d’être rendu par un transfert (ses sous-tâches qui étaient dans un autre projet que leur parent retournent dans le leur, niveau par niveau).
- Écran (valeur suivie grisée, « Vider », « Rétablir l’héritage », « Héritage… », nouvelle sous-tâche) : voir [Tâches › Champs hérités](../../features/activities/tasks.md#champs-hérités).
- **Validation** sur les valeurs suivies : arborescence de projets du parent, jalon et sprints de l’arborescence du projet suivi, assignés propres parmi les contributeurs du projet suivi.
- **Lu partout où le champ compte** : « faisable maintenant » (ouverture, condition, horaires, assignés), avertissement d’un chrono hors des moments prévus (condition, horaires, assignés), rappels et notifications hors de l’app (dates), liens avec un évènement (assignés en commun), transformation en routine, dates suivies. La copie (« Dupliquer ») garde la liste : la copie hérite comme sa source, et de plus de chaque valeur égale à celle de son parent (ci-dessus).

## Effort

- Valeur libre ≥ 0 (voir le tableau du modèle).
- Dans les sommes (sprints, tableaux de bord), seul l’effort des tâches **sans sous-tâches** compte : l’effort d’un parent est celui de ses sous-tâches (`leafEffort`, web). L’API ne calcule pas de somme.

## Dates et retard

- Début / fin : créneau valide (« La fin doit suivre le début. »).
- « Ouverture » / « Échéance » : l’« Échéance » ne précède pas l’« Ouverture » (« La fin doit suivre le début. », sous `deadline`), dans le formulaire (`taskFormSchema`) comme dans l’API (création, modification, modification en masse). L’API compare les valeurs propres de la tâche une fois changées (celles envoyées, sinon celles qu’elle a) : une date héritée ou vidée exprès n’est pas comparée, ni une date suivie venue du jalon, du projet ou du sprint (voir [Dates suivies](#dates-suivies)).
- **Échéance réelle** (`taskDueDay`, `packages/shared/src/tasks/task-hours.ts` ; champ GraphQL `dueDay`, `EffectiveTask.dueDay`) : l’« Échéance » suivie, ramenée au dernier jour que les « Horaires » suivis permettent, ce jour compris, leurs occurrences supprimées comprises (due un dimanche, faisable du lundi au vendredi : due le vendredi ; ce vendredi supprimé : le jeudi) ; sans horaires, l’« Échéance » suivie ; aucun jour permis dans l’année d’avant : **aucune** échéance réelle (l’« Échéance » n’est pas reprise). Une sous-tâche qui hérite de l’« Échéance » sans les horaires applique ses propres horaires à l’« Échéance » enregistrée de sa parente. L’« Échéance » enregistrée ne change jamais : héritage, contrôle de l’ordre des dates, GitHub, transformation en routine et écriture des automatisations la gardent ; l’échéance réelle sert au retard, à « Ma journée », à l’agenda, à l’accueil, aux rappels et aux « Rappels à venir », aux tris, filtres et groupes de la colonne « Échéance », et aux conditions des automatisations. Écrans : la cellule « Échéance » (tableau) et le champ du panneau montrent seulement l’échéance réelle (« ven. 27 nov. », infobulle « Échéance du dim. 29 nov., hors horaires » quand elle diffère ; sans échéance réelle, un triangle orange « Aucun jour possible selon ses horaires » : `RealDueDate`), et s’ouvrent sur la date enregistrée pour la modifier ; sans échéance réelle, « Rappels » est désactivé : « Aucun jour possible selon ses horaires : rien ne sonnera. » ; colonne cachée « Échéance réelle » (export : les deux colonnes) ; dans le panneau, sous « Ouverture et échéance », « L’échéance réelle est le … : le … est hors de ses horaires. », ou « Aucun jour possible selon ses horaires. », et « L’échéance réelle (…) tombe avant l’ouverture. » quand c’est le cas (rien n’est déplacé). Les sélecteurs de l’« Échéance » grisent les jours que les horaires excluent, toujours choisissables.
- **En retard** (`isTaskOverdue`, `packages/shared/src/tasks/task-day.ts`) : échéance réelle (`dueDay`, voir ci-dessus et [Dates suivies](#dates-suivies)) passée (strictement avant aujourd’hui) et tâche non fermée. La même règle partout (tableau, panneau, accueil, agenda, [« Ma journée »](my-day.md) où le retard ne compte qu’aujourd’hui).

### Dates suivies

Source : `effectiveTask` (`packages/shared/src/tasks/task-inheritance.ts`), lu par l’API sur `loadTaskInheritance` (`services/tasks/task-inheritance.ts`), champs GraphQL `effectiveMinDate`, `effectiveDeadline`, `dueDay` (échéance réelle), `minDateSource`, `deadlineSource`.

- Chaque date est prise à part, dans cet ordre : la sienne ; puis, si elle l’hérite, celle que suit son parent (qui peut elle-même venir du parent, du jalon, du projet ou du sprint du parent) ; puis son jalon, son projet ou son sprint.
- **Ouverture** sans valeur propre ni héritée, la première qui existe : l’échéance du jalon qui précède le sien (même projet que son jalon, non archivé, d’échéance strictement avant la sienne, le plus proche), l’ouverture (début) de son projet, le premier jour de son premier sprint.
- **Échéance** sans valeur propre ni héritée : celle de son jalon, sinon le dernier jour de son premier sprint.
- Le premier sprint : celui qui commence le premier (puis qui finit le premier). Jalon et projet : ceux que la tâche suit (hérités compris).
- Vidée exprès, la date ne prend pas celle du parent, mais garde le repli jalon / projet / sprint, comme une tâche du premier niveau.
- La valeur suivie n’est pas enregistrée : elle est calculée à chaque lecture et suit donc le parent, le jalon, le projet et les sprints quand ils changent.
- Elle compte partout où compte la date : retard, « faisable maintenant » (pas avant l’ouverture, ni avant un « Début » à venir après elle), rappels (« À HH:MM », du premier jour à faire, `taskOpensOn`, à l’échéance ; « N jours avant » l’échéance), notifications hors de l’app, tri et filtres des colonnes « Ouverture » et « Échéance », export, accueil, agenda, transformation en routine. Elle s’affiche « 12 nov. 2026 (parent) », « (jalon) », « (projet) » ou « (sprint) » à la place du champ vide (`inheritedDateHint`, web).
- Les champs `minDate` / `deadline` restent ceux de la tâche (modification, copie) ; GitHub reçoit l’« Échéance » suivie seulement quand elle a été saisie sur une tâche, la sienne ou celle d’un parent dont elle hérite (pas celle d’un jalon, d’un projet ou d’un sprint, même par un parent).
- Un jalon est « en retard » quand son échéance est passée et qu’il reste des tâches non fermées ; un sprint quand sa fin est passée avec des tâches non fermées (calculs web, voir [Fonctionnalités](../../features/activities/tasks.md)).

## Horaires

Source : `taskHoursSchema`, `hoursCaseNeedsStart`, `readTaskHours`, `storedTaskHours`, `hoursAllowDay` (`packages/shared/src/tasks/task-hours.ts`), `services/tasks/task-hours.ts` (API), colonne `Task.hours` (`{ cases, exceptions }`).

- Une tâche n’a pas d’heures, mais ses « Horaires » limitent **quand** elle est faisable (un cabinet médical joignable du lundi au vendredi, 9:00–12:00 et 14:00–17:00) : des cas de jours (chaque semaine certains jours, chaque jour, tous les n jours, un jour du mois…) et d’heures (tranches ou « Journée entière »), saisis comme les horaires d’un créneau, avec le même éditeur. Aucun : n’importe quand. La modale suit celle d'un créneau : mêmes champs dans le même ordre, mêmes horaires (début, durée, fin ; chacun sur les jours qu'il choisit, voir [Plages par jours](../cross-cutting/dates.md#plages-par-jours)), mêmes règles permises par la durée (voir [Répétition par cas](../cross-cutting/dates.md#répétition-par-cas)).
- Validation, la même que les cas d’un créneau (`scheduleCasesSchema`) : 20 cas au plus (« 20 cas au plus. »), 12 tranches au plus par cas (« 12 tranches au plus. »), des tranches ou « Journée entière » (« Ajoutez des horaires, ou « Journée entière ». »), une fin strictement après le début (« La fin doit suivre le début. »), sans chevauchement (« Des horaires se chevauchent. »), au moins un jour pour un cas « chaque semaine » (« Choisissez au moins un jour. »).
- Un cas dont le rythme compte depuis un jour (tous les n jours / semaines / mois / ans avec n > 1, toutes les x semaines paires ou impaires avec x > 1, ou un nombre d’occurrences : `ruleCountsFromDay`) demande son début (une tâche n’a pas de premier jour d’où compter) : champ « Début » obligatoire, rempli par l’utilisateur, jamais mis à sa place ; vide : « Choisissez son début : le rythme compte depuis ce jour. » sous le champ, « Appliquer » désactivé, et l’API refuse (même schéma). Un cas sans rythme de ce genre (chaque semaine, chaque jour…) n’en a pas besoin (son début reste facultatif en mode « Plusieurs cas »).
- Avec une condition de créneaux aussi, la tâche n’est faisable que quand **les deux** le permettent (`conditionAllowsAt`, voir [Agenda](calendar.md#condition-de-créneaux-des-tâches-et-routines)).
- Comptés partout où « faisable » compte, par le même calcul dans l’API et l’app : « faisable maintenant » (filtre, colonne, carte de l’accueil) et l’avertissement d’un chrono lancé hors des moments prévus (« hors de ses horaires » ; pendant un créneau indisponible : « Pendant « Sommeil » (indisponible). »). Les rappels d’une tâche suivent ses dates et ses horaires : ses « À HH:MM » ne sonnent que les jours de son ouverture que ses horaires permettent (pas un samedi pour une tâche faisable du lundi au vendredi), ses « N jours avant » comptent depuis son échéance réelle (voir [Dates et retard](#dates-et-retard)) et ne sonnent jamais un jour exclu (ramenés au dernier jour permis) ; sa condition de créneaux n’y change rien (voir [Alarmes](alarms.md#rappels-des-tâches-routines-et-évènements)).
- **Exceptions** : rangées à côté des cas, dans `Task.hours.exceptions`, jamais dans leurs règles (une règle ne garde que son rythme), à la forme des exceptions d’un créneau (`scheduleExceptionsSchema`, voir [Agenda](calendar.md#validation-workscheduleschema) et [Dates](../cross-cutting/dates.md#répétitions)) : un jour, ou une période (`to`), avec un motif facultatif. Seulement des occurrences supprimées : ce jour-là (ou ces jours-là), aucun horaire, pour **tous** les cas, et la fin d’horaires commencés la veille (22:00–02:00) non plus ; une occurrence modifiée est refusée (« Les horaires d’une tâche n’ont que des occurrences supprimées. » : ils ne sont ni dans l’agenda ni déplaçables). Une seule exception par jour : une deuxième sur un de ses jours est refusée (« Le 5 août 2026 a déjà une exception : changez-la ou choisissez d’autres jours. ») ; 5000 au plus. Leur motif (`reason`) s’appelait `label` avant la migration `20261201120000_exception_reasons_and_event_periods`. « N fois » ne compte que les occurrences qui ont lieu (une occurrence supprimée n’en prend aucune place : « tous les lundis, 3 fois » depuis le 2, le 9 supprimé : les 2, 16 et 23). Le même lecteur (`readScheduleExceptions`, dans `readTaskHours`), le même écrivain (`withScheduleDay`) et le même élagage (`prunedScheduleExceptions`, dans `storedTaskHours`) que les créneaux : à l’enregistrement, un jour supprimé sans motif qui n’a plus d’horaire sans lui est retiré, les périodes et jours avec motif restent ; sans cas, aucune exception n’est gardée.
- Une règle de cas envoyée avec des exceptions dedans, ou des horaires envoyés en liste de cas (une page ouverte avant la mise à jour), sont refusés : « Cette page date d’avant une mise à jour : rechargez-la pour enregistrer la répétition. » (`assertHoursApart`, `assertRhythmsOnly` ; écriture : `taskHoursData`, `services/tasks/task-hours.ts`).
- Rien dans l’agenda : les horaires d’une tâche ne sont ni des créneaux, ni du temps planifié.
- Héritée par une sous-tâche comme la condition de créneaux, ses exceptions avec (voir [Héritage](#héritage)) : une sous-tâche qui hérite des horaires de sa parente a leurs cas, et les occurrences supprimées de sa parente **plus les siennes** ; une sous-tâche n'existe pas sans sa parente : elle ne change jamais les occurrences supprimées de sa parente, qui gagnent le même jour (une période propre est coupée autour d'elles ; une exception propre posée avant que la parente en ait une ce jour-là n'est plus lue ; `withOwnExceptions`, champ combiné `TASK_COMBINED_FIELDS` de `resolveInheritance`), lues partout où elle les lit (faisable, fenêtres de « Ma journée », rappels, échéance réelle) ; ses exceptions propres restent dans son `hours` (`{ cases: [], exceptions }` tant qu'elle hérite : `taskHoursData`, sans élagage) ; une exception propre nouvelle sur un jour qu'une exception de la parente couvre est refusée : « Cette occurrence suit une exception de la tâche parente « … » : changez-la depuis la tâche parente. » (`assertHoursNotBoundByParent`). Dans le panneau comme dans la cellule « Horaires » (une tâche ou une sélection : un seul chemin, `taskHoursChange`), la modale des horaires d'une sous-tâche qui en hérite montre les exceptions de sa parente en lecture seule, suivies de « (exception héritée) », avec « Modifier dans la tâche parente » (qui ouvre la parente), et les siennes, modifiables ; appliquée sans changer les cas, elle enregistre ses exceptions propres seules et garde l'héritage (`hours` et `inherit: ['HOURS']`) ; les cas changés, les horaires deviennent propres, exceptions suivies comprises (dans une sélection, chaque tâche selon ses propres cas). Perdre sa parente fige les exceptions suivies (celles de la parente plus les siennes) ; seule une tâche parente transmet des horaires (un jalon, un projet ou un sprint n’en a pas) ; copiés par la duplication ; perdus en devenant une routine (voir [Transformer en routine](#transformer-en-routine)) ; pas envoyés à GitHub.

## Tâches faisables maintenant

Source : requête `doableTasks` (à l’heure de Paris) (`taskDoability`, `services/tasks/task-doability.ts`) : chaque tâche ouverte avec, quand elle n’est pas faisable, la raison (`TaskWaitReason`, `TASK_WAIT_REASONS`).

Tâches ouvertes de l’espace dont le premier jour à faire (`isTaskOpenOn`, `taskOpensOn` : débutée, leur « Début », même avant leur « Ouverture » ; sinon le plus tard de leur « Ouverture » suivie, `effectiveTask`, et d’un « Début » à venir, voir [Dates suivies](#dates-suivies)) n’est pas après aujourd’hui à Paris (avant lui, la tâche n’est pas à faire : « Acheter le sapin », ouverte le 23, avec un « Début » le 28, n’est faisable que le 28), dont la condition de créneaux et les horaires (les siens ou hérités ; aucun : n’importe quand, dans les deux types d’espace) autorisent tous deux le moment présent à l’heure de Paris, que ne tient aucun créneau « Indisponible » de l’espace (voir [Agenda](calendar.md#créneaux-indisponibles) : rien n’est faisable pendant, condition ou non), et dont aucun évènement n’occupe les assignés (les siens ou hérités ; aucun : « Moi »), sauf un évènement lié à la tâche. Détail dans [Agenda](calendar.md).

Une tâche ouverte qui n’est pas faisable a une raison, la première qui échoue dans cet ordre, tirée du même calcul : « pas encore à faire » (`NOT_OPEN`, premier jour à faire après aujourd’hui : « Ouverture », ou « Début » à venir après elle), « hors de ses horaires » (`OUTSIDE_HOURS`), « hors de ses créneaux » (`OUTSIDE_SLOTS`, la condition de créneaux), « indisponible » (`UNAVAILABLE`, un créneau « Indisponible » de l’espace tient le moment), « assigné occupé » (`ASSIGNEE_BUSY`, un évènement occupe un assigné). Les horaires sont testés avant la condition, la condition avant les créneaux indisponibles (`conditionBlockAt`). Libellés : `TASK_WAIT_REASON_LABELS`.

Une tâche fermée n’est ni faisable maintenant ni plus tard ; une tâche en brouillon n’est pas dans la requête (jamais faisable maintenant), mais bloque toujours ses dépendants. Les autres tâches se groupent en « Maintenant » (faisables) puis « Plus tard ». Écran : voir [Tâches › Filtres](../../features/activities/tasks.md#filtres).

## Pas de récurrence

Une tâche ne se répète pas : ce qui revient est une [routine](routines.md). Une tâche n’a ni répétition, ni série, ni date d’occurrence, et l’agenda ne crée aucune tâche. Une tâche se transforme en routine à la main : voir [Transformer en routine](#transformer-en-routine).

## Import d'un tableau de tâches

Source : `checkTaskImport`, `importTasks` (`services/tasks/task-import.ts`), `readTaskImport` (`packages/shared/src/tasks/task-import.ts`) ; GraphQL : `taskImportCheck` (simulation) et `importTasks` (mutation), qui reçoivent le texte du fichier CSV et les choix des lignes, et rendent le rapport (`TaskImportCheck` de `@ordo/shared`, en JSON) ; en ligne de commande : `apps/api/src/cli/import-tasks.ts`, dans un projet sans tâche ; dans le web : « Importer un CSV » de l’onglet « Tâches » d’un projet (`TaskImport`, voir [Tâches](../../features/activities/tasks.md#importer-un-tableau-de-tâches)).

Un import **ajoute et modifie** les tâches d'un projet, il n'en supprime jamais (ni tâche, ni lien). Un projet lié à un tableau GitHub (lui ou un ancêtre) accepte l'import : ses écritures passent par les services habituels, et la [synchronisation](../cross-cutting/github.md#périmètre) les suit.

### ID d'import

Chaque tâche importée garde l'ID de sa ligne (colonne `ID`) : son « ID d'import » (`importRef`). Il est écrit par l'import seul (tâche créée ou tâche trouvée pour la ligne), unique dans le projet (contrainte `@@unique([projectId, importRef])`), aucun pour une tâche sans projet (contrainte `Task_importRef_project_check`), effacé quand la tâche change de projet quelle qu'en soit la raison (transfert, déplacement sous une parente d'un autre projet, projet supprimé : déclencheur `task_import_ref_cleared`). Une copie ne le reprend pas.

### Correspondance des lignes

Chaque ligne va à une tâche du projet (archivées comprises) ou à une nouvelle tâche :

1. la tâche du projet dont l'ID d'import est l'ID de la ligne (`IMPORT_REF`) ; elle ne se choisit pas autrement ;
2. sinon, le choix fait à la main pour la ligne : une tâche du projet (`CHOSEN`) ou une nouvelle tâche (`NEW`) ;
3. sinon, sous la ligne d'une nouvelle tâche (créée par l'import, à la main ou d'office) : une nouvelle tâche (`NEW`), aucune tâche du projet n'étant sous elle ;
4. sinon, la seule tâche du projet de même libellé (`nameKey`) et de même parente (la tâche de la ligne parente, ou une tâche du projet nommée par son ID d'import ; aucune pour une ligne du premier niveau), sans ID d'import et non choisie pour une autre ligne (`LABEL`) ;
5. sinon (aucune, plusieurs, une parente encore à choisir, ou une même tâche trouvée pour plusieurs lignes) : **à choisir** (`TO_CHOOSE`), avec les tâches candidates (même libellé et même parente ; même libellé seul quand la parente est à choisir).

Un choix est refusé, ligne par ligne : ligne absente du tableau (« Choix d’une ligne absente du tableau. ») ; ligne choisie deux fois (« Ligne choisie deux fois. ») ; ligne dont une tâche a l'ID (« La ligne va à la tâche #3 « Socle », qui a cet ID d’import : elle ne se choisit pas. ») ; tâche hors du projet (« La tâche choisie n’est pas une tâche du projet. ») ; tâche qui a un autre ID d'import (« La tâche #3 « Socle » a déjà l’ID d’import « 1.001 ». ») ; tâche choisie pour deux lignes (« La tâche #3 « Socle » est déjà choisie pour la ligne 4. »). L'import est refusé tant qu'une ligne reste à choisir (« Ligne à choisir : une tâche du projet ou « Nouvelle tâche ». », dit une fois les autres refus levés).

### Le tableau gagne

- Sur une tâche trouvée, chaque colonne du tableau remplace la valeur d'Ordo : libellé, description, effort, priorité, jalon, catégorie (la seule de la colonne : les autres catégories de la tâche sont retirées), parente. **Une cellule vide vide le champ** ; `Parente` vide remet la tâche au premier niveau ; une autre parente la déplace sous elle (`updateTask`). Les champs absents du tableau (statut, type, sprints, assignés, dates…) ne changent pas, ni l'ordre manuel ; une tâche du premier niveau placée sous une parente suit la règle de tout déplacement : ses champs vides hors du tableau (assignés, « Ouverture », « Échéance », lieu…) héritent de sa parente (voir [Héritage](#héritage)).
- Une sous-tâche hérite de la priorité et du jalon de sa parente quand ce sont ceux de la ligne parente (même nom ; pour une parente hors du tableau, ceux qu'elle suit), propres sinon (une valeur vide alors que la parente en a une : vidée exprès, aussi pour une tâche du premier niveau placée sous une parente). Voir [Héritage](#héritage).
- **Brouillons** (voir [Brouillons](#brouillons)) : une tâche trouvée garde son état (brouillon ou active) ; une nouvelle tâche sous un brouillon (une tâche du projet, ou une nouvelle tâche elle-même créée brouillon) est créée brouillon, comme une sous-tâche créée à la main sous lui ; une tâche active du projet que le tableau place sous un brouillon est refusée, ligne par ligne, comme tout déplacement (« Parente « 1 » : Le parent est un brouillon : rendez-le actif d’abord. »).
- Liens `Dépend de` et `Relative à` : **seulement ajoutés** ; ceux déjà là restent, même absents du tableau.
- Les ID cités (`Parente`, liens, références dans les descriptions) se trouvent parmi les lignes du tableau ou les ID d'import des tâches du projet ; sinon refus, ligne par ligne.
- Une tâche trouvée du premier niveau que le tableau place sous une parente hérite d'elle ses champs vides hors du tableau (assignés, bénéficiaires, créneaux, horaires, « Ouverture », « Échéance », lieu), comme tout déplacement : la simulation les montre dans ses changements, marqués hérités (`inherited`), avec la valeur suivie une fois tout le tableau écrit (`importedInheritance` : les lignes dans l'ordre, avec leurs parentes, déplacements, priorités et jalons ; une parente dont le tableau change le jalon donne les dates du nouveau, une parente nouvelle ou elle-même placée par le tableau transmet ce qu'elle prend au-dessus d'elle ; « avant » : vide, ou pour « Ouverture » et « Échéance » la date que la tâche montre déjà, de son jalon, sprint ou projet, une même date n'étant pas montrée ; personnes par leurs noms, jours en AAAA-MM-JJ, « Celle de la tâche parente » pour des créneaux, « Celles de la tâche parente » pour des horaires) ; un champ que la parente n'a pas non plus n'est pas montré.
- La simulation rend, pour chaque ligne, sa correspondance (tâche trouvée, ou candidates), et le détail avant / après des champs qui changent (`changes` : valeurs suivies, libellés ; la description avec ses références, celle d'une nouvelle tâche ou d'une tâche à choisir laissée en ID et toujours comptée comme un changement) ; et le résumé : tâches créées, modifiées, inchangées, liens « bloque » et « relative à » ajoutés. Un champ seulement hérité à nouveau (ou rendu propre) sans changer de valeur est écrit sans être montré.

### Format et correspondances des colonnes

- **Format** : CSV séparé par `;`, UTF-8 (marque BOM acceptée ; un fichier d'un autre encodage, qui contient alors des caractères de remplacement U+FFFD, est refusé : « Fichier non UTF-8 : enregistrez-le en « CSV UTF-8 ». »), cellules entre guillemets pouvant contenir des retours à la ligne et des `;`. Colonnes trouvées par leur en-tête, fixes : `ID` (ex. `1.001`, `1.001.2`), `Parente` (ID de la tâche parente, vide sinon), `Phase`, `Domaine`, `Tâche`, `Priorité`, `Points`, `Dépend de` et `Relative à` (IDs séparés par des virgules), `Description` (markdown). Les autres colonnes (type de ligne, durées, `Bloque`, l'inverse de `Dépend de`) ne sont pas lues ; une colonne lue absente : « Colonne « Dépend de » absente. ».
- **Correspondances** : `Tâche` → libellé ; `Description` → description ; `Parente` → tâche parente ; `Points` → effort (« 0,5 » accepté) ; `Priorité` → priorité de l'espace de même nom (`nameKey`), créée à la fin de la liste si aucune ne le porte (couleur `DEFAULT_LABEL_COLOR`) ; `Phase` → jalon de même nom du projet de destination seul (ni de ses sous-projets ni de ses ancêtres), créé sinon ; `Domaine` → catégorie de même nom utilisable pour les tâches, sinon celle de même nom du premier niveau rendue utilisable pour elles, créée sinon (`categoryForLabel`) ; les nouvelles tâches sont créées dans l'ordre des lignes, chacune à la fin de l'ordre manuel. `Dépend de` → lien « bloque » (la dépendance bloque la tâche) ; `Relative à` → lien « relative à », une seule fois par paire. Les durées ne sont pas importées.
- **Références** : une fois les tâches écrites, chaque ID du tableau ou ID d'import du projet écrit dans une description, quelle que soit sa forme, est remplacé par la référence de sa tâche, « `[#9](?task=<id>)` », affichée « #9 » et liée par l'id comme celles de l'éditeur (`taskReferenceLink`). Un ID n'est remplacé que seul : ni après une lettre, un chiffre, « _ », « . » ou l'un de `/ # [ ? & =` (« #1.002 », « v/1.002 »), ni avant une lettre, un chiffre, « _ », ou « , » ou « . » suivis d'un chiffre (« 1.001,5 ») ; les IDs les plus longs d'abord (« 1.001.2 » avant « 1.001 »). Les blocs de code (entre « ``` » ou « ~~~ »), le code en ligne, les liens et images markdown (leur texte compris) et les adresses (« https://… », « www.… », « <…> ») restent tels quels. Un nombre qui n'est pas un ID reste tel quel.

### Refus et garde

- **Refus, avant toute écriture** (« ligne N, ID : message », la ligne étant celle du tableur, en-têtes en ligne 1, lignes vides comptées) : libellé vide ou trop long, description trop longue (références comprises), effort invalide (« Points : Nombre attendu. »…), priorité, phase ou domaine de plus de 250 caractères, ID manquant ou déjà donné, parente, dépendance ou tâche liée absente du tableau et des ID d'import du projet (« Dépend de : « 1.009 » absente du tableau. »), parente placée après sa sous-tâche, tâche liée à elle-même, dépendance qui créerait un blocage circulaire, avec les liens déjà là compris (« Dépend de : « 1.005 » : Ce lien créerait une boucle. »), parente qui rangerait une tâche sous elle-même (« Parente « 2 » : Un élément ne peut pas être rangé sous lui-même ni sous l’un de ses sous-éléments. ») ; priorité, catégorie ou jalon dont la seule valeur de ce nom est archivée (« Priorité « Haute » : Élément archivé : restaurez-le pour le modifier. ») ; les refus des choix (ci-dessus).
- **Tâches archivées** : une ligne peut aller à une tâche archivée (elle garde alors l'ID d'import de la ligne) ; elle est refusée si elle écrirait l'un de ses champs, même sans en changer la valeur affichée (« Tâche #3 « Socle » : Élément archivé : restaurez-le pour le modifier. »), lui ajouterait un lien (« Dépend de : « 2 » : tâche « Socle » : Élément archivé… ») ou lui donnerait une sous-tâche (« Parente « 2 » : Élément archivé… »).
- **Ordre des écritures** : les lignes sont écrites dans l'ordre du tableau ; les boucles de parentes sont contrôlées sur l'état final : un déplacement qui ne ferait une boucle qu'en cours de route (une parente hors du tableau sous une ligne plus loin) est refusé à l'écriture par `updateTask`, et annule tout.
- **Tout ou rien** : l'import entier est une seule transaction (`inTransaction`, jusqu'à 10 minutes ; au-delà : « L’import a pris trop de temps : rien n’a été importé. ») ; chaque écriture passe par les services habituels (`taskPriorities.create`, `categoryForLabel`, `createMilestone`, `createTask`, `updateTask`, `addTaskBlock`, `addTaskRelation`), avec toutes leurs vérifications ; un refus de l'un d'eux annule tout. Les règles d'automatisation de l'espace s'appliquent une fois, après l'import (`automated`) ; le rapport les donne (`automations`).

### En ligne de commande

```bash
npm run tasks:import -- <fichier.csv> <espace> <projet>           # simulation : rien n'est écrit
npm run tasks:import -- <fichier.csv> <espace> <projet> --apply   # import
```

- **Projet sans tâche seulement** (archivées comprises : « Le projet contient déjà 2 tâches (archivées comprises) : l’import ne se fait que dans un projet sans tâche. ») ; chaque ligne y est une nouvelle tâche, qui garde son ID d'import (option `emptyProject` du service).
- **Arguments** : le fichier (chemin relatif lu depuis le dossier où npm est lancé), l'espace et le projet de destination, chacun par son identifiant ou son libellé (même nom, `nameKey`) ; un libellé porté par plusieurs : « Projet « X » : plusieurs portent ce libellé, donnez son identifiant (…). » ; aucun : « Projet « X » introuvable. ». Le projet doit exister et ne pas être archivé.
- **Sur le serveur** : procédure dans [Déploiement](../../deployment.md#28-importer-un-tableau-de-tâches) (copie du fichier, sauvegarde avant import en production, simulation, import, nettoyage).
- **Quand la lancer** : quand personne ne travaille dans l'espace (ni l'app ouverte, ni une synchronisation en cours) : les règles d'automatisation et l'ordre manuel ne sont protégés des écritures simultanées qu'à l'intérieur d'un même processus, et l'import peut durer jusqu'à 10 minutes.
- **Simulation par défaut** : le rapport donne le nombre de tâches (du premier niveau, sous-tâches, sous-tâches avec une priorité ou un jalon autres que ceux de leur parente), les jalons, catégories et priorités (ceux « à créer » marqués), les liens « bloque » et « relative à », les IDs remplacés dans les descriptions, et chaque refus. `--apply` fait la même vérification puis écrit : « Import écrit dans le projet « X ». », avec les règles d'automatisation de l'espace appliquées après lui (libellé, changements, nombre de tâches, ou la raison d'un échec) ; refusé : « Import refusé : rien n’est écrit (projet « X »). ». La commande sort en erreur (code 1) s'il y a un refus.

## Archivage

Source : `setTaskArchived`, `bulkSetTasksArchived`, `archiveTree` et `cascadeArchive` (`services/core/archive.ts`), `topmostIds` (`services/core/trees.ts`).

- Archiver une tâche archive aussi ses sous-tâches actives (marquées `archivedByCascade`).
- Restaurer une tâche restaure les sous-tâches archivées avec elle, et ses ancêtres archivés (seuls : leurs autres sous-tâches archivées avec eux restent archivées, pour leur propre compte).
- Une tâche archivée est en lecture seule : ni modification, ni déplacement, ni lien, ni commentaire, ni fermeture, ni transfert. Liée à un item GitHub, elle reste synchronisée : ce que GitHub change y est écrit (voir [GitHub](../cross-cutting/github.md#étapes)).
- Liée à un item GitHub, une tâche archivée ou restaurée archive ou sort de l’archive son item du tableau, et inversement (avec les cascades habituelles).
- Une tâche dont l’item GitHub quitte le tableau est archivée par la synchronisation, avec ses sous-tâches actives, et reçoit un commentaire qui le dit.
- En masse, seules les tâches du haut de la sélection sont traitées (une sous-tâche sélectionnée suit son ancêtre sélectionné).
- La requête `tasks` renvoie toutes les tâches, archivées comprises.

## Suppression

Source : `bulkDeleteTasks`, `deleteTreeItems` (`services/core/trees.ts`, partagé avec les routines).

- Suppression définitive, avec les commentaires de la tâche (`onDelete: Cascade`).
- Les sous-tâches sont, au choix (`deleteSubtasks`) : supprimées avec elle (tout le sous-arbre), ou remontées d’un niveau sous le parent de la tâche supprimée.
- En masse : les sous-tâches sélectionnées remontées par la suppression de leur parent sont supprimées aussi ; les sous-tâches non sélectionnées d’une tâche supprimée vont sous son plus proche ancêtre gardé (au premier niveau sans aucun). L’arbre est lu une fois pour toute la sélection, et les sous-arbres choisis sont supprimés ensemble.
- Une seule transaction : tout est supprimé, ou rien ; au-delà de 60 s rien n’est supprimé : « La suppression a pris trop de temps : rien n’a été supprimé. Réessayez avec moins de tâches. » (voir [Erreurs](../cross-cutting/errors.md#utilitaires)). Les items GitHub liés sont retirés du tableau GitHub une fois la suppression enregistrée (en tâche de fond, sans bloquer ; jamais si elle échoue) : un brouillon est supprimé, une issue fermée comme « non prévue » (comme la tâche si elle est fermée, laissée telle quelle si elle l’est déjà ; voir [GitHub](../cross-cutting/github.md#suppressions-côté-ordo)). La confirmation le dit.
- Les temps passés restent (le lien entre le temps et la tâche disparaît), sauf ceux sans projet qui ne portent plus sur rien : ils sont supprimés avec elle, et la confirmation en donne le nombre ; un temps facturé est toujours gardé ; voir [Temps passé](time.md#suppression-de-ce-sur-quoi-porte-le-temps).

## Transfert vers un autre projet

Source : `bulkTransferTasks`, `moveTaskTrees` (interne, partagé avec la suppression d'un projet).

- Pas de tâche archivée (refusé avant tout déplacement en masse) ; projet cible actif ou `null` (hors de tout projet).
- La tâche part **avec toutes ses sous-tâches** ; elles prennent les numéros suivants du projet cible (base de données) ou perdent leur numéro.
- Si le projet cible est dans une autre arborescence, sont retirés :
  - les blocages et relations avec les tâches restées dans l’ancienne arborescence ;
  - la tâche parente si elle reste dehors ;
  - le jalon et les sprints d’une autre arborescence ;
  - les documents de projet d’une autre arborescence (ceux de la bibliothèque restent).
- Hors de son tableau GitHub (hors de tout projet, ou vers une arborescence liée à un autre tableau ou à aucun) : les items GitHub sont retirés du tableau (le lien passe par le projet) ; la tâche garde son issue (ou son brouillon) pour y revenir. Dans la même arborescence, les items restent. Revenue dans l’arborescence d’un tableau, la synchronisation suivante remet la même issue au tableau, ou recrée son brouillon (voir [GitHub](../cross-cutting/github.md#suppressions-côté-ordo)).
- Les assignés suivent : ils sont rattachés au projet cible (`attachAssignees`).
- Une tâche qui change de projet perd son [ID d'import](#id-dimport) (la base l'efface).
- Une tâche transférée dont le parent reste (même arborescence) n’est plus dans le projet de son parent : son projet devient propre ; « Annuler » le rend hérité à nouveau.
- Le résultat compte les liens retirés (`removedLinks`), documents de projet compris, et les décrit (`lost` : `TaskLinksLost` de `@ordo/shared`). En masse, seules les tâches du haut de la sélection sont transférées, toutes ensemble : les liens entre tâches transférées restent.
- **Annuler un transfert** (toast « Annuler » du transfert, et d’une règle d’automatisation qui a changé le projet ; `undoTaskTransfer(moves, links)`, en **une seule transaction** : tout ce qui suit est remis ou rien, jamais à moitié ; une transaction qui dépasse son délai de 60 s ne change rien : « L’annulation a pris trop de temps : rien n’a été changé. Réessayez avec moins de tâches. », voir [Erreurs](../cross-cutting/errors.md#utilitaires)) : les tâches reviennent dans leur projet avec leurs sous-tâches (comme tout changement de projet, elles y prennent les numéros suivants, pas ceux d’avant le transfert ; voir [Numérotation](#numérotation)), puis les sous-tâches qui étaient dans un autre projet que leur parent retournent dans le leur, niveau par niveau (le transfert les donne dans `lost.projects` ; celles déjà dans le bon projet restent ; tâches, sous-tâches et projets archivés depuis acceptés ; une sous-tâche dont le projet a été supprimé depuis reste avec son parent, dont elle hérite à nouveau le projet, sans le jalon, les sprints et les documents de ce projet (supprimés avec lui), et l’annulation continue ; le projet d’un groupe de tâches supprimé depuis : « Projet introuvable. », rien n’est remis), puis ce que le transfert a retiré est remis (par les écritures habituelles et leurs vérifications ; valeurs et tâches archivées acceptées, comme toute annulation : parent, blocage ou relation avec une tâche archivée compris) : la tâche parente (avec les champs qu’elle en héritait, hérités à nouveau ; ceux qu’elle avait vidés restent vides), le projet hérité à nouveau (`lost.inheritedProjects`), les blocages et relations, les jalons (un jalon hérité redevient hérité : la tâche suit celui de son parent, pas une valeur propre), sprints et documents de projet des tâches et de leurs sous-tâches. Les tâches venues de plusieurs projets reviennent groupe après groupe : un groupe remis avant les autres perd un moment ses blocages, relations et parent avec eux ; une fois toutes remises, ceux qui joignent deux tâches de la même arborescence leur sont rendus (ceux entre deux arborescences différentes restent retirés). Les tâches supprimées depuis sont passées. Comme toute annulation, elle peut déclencher les règles d’automatisation. Les items GitHub retirés par le transfert reviennent à la synchronisation suivante du tableau où les tâches sont remises, archivées comprises, quelle que soit leur date de création : la même issue est remise au tableau et liée, un brouillon (supprimé avec son item) est recréé ; ses commentaires gardent leur lien. Un transfert, ou une annulation, qui fait quitter leur tableau à des tâches (hors de tout projet, ou vers une autre arborescence) retire leurs items GitHub une fois écrit (l’annulation : une fois sa transaction validée), jamais s’il échoue (`afterCommit`).

## Projet supprimé

Source : `releaseProjectTasks` (par `releaseProjects`), appelé par `deleteProject` et `deleteClient(deleteProjects: true)`.

- Les tâches d'un projet supprimé (et de ses sous-projets) **ne sont pas supprimées** : elles sortent du projet comme lors d'un transfert hors de tout projet (`moveTaskTrees`), archivées comprises. Elles perdent leur numéro, leur jalon, leurs sprints et leur lien GitHub (items retirés du tableau) ; leurs blocages et relations avec les tâches restées dans un projet sont retirés, ainsi que leur parent s'il reste dans un projet.
- Seules les tâches des projets supprimés sortent (pas leurs sous-tâches, contrairement à un transfert) : une sous-tâche rangée dans un projet de la même arborescence qui n'est pas supprimé y reste, avec son numéro, son jalon et ses sprints ; elle perd seulement son parent, sorti de tout projet (une tâche d'un projet n'a qu'un parent de la même arborescence).
- En base, `Task.projectId` est `onDelete: SetNull` (filet : le numéro est alors vidé par le déclencheur).
- Ses alarmes restent, sans projet, avec leur tâche (`Alarm.projectId` en `onDelete: SetNull`) ; ses temps restent, sans projet (`releaseProjectTime`, `TimeEntry.projectId` en `onDelete: SetNull`), avec leurs tâches, leurs routines et leurs évènements.
- Ce qui reste supprimé avec le projet : ses temps passés sans tâche, ni routine, ni évènement (un temps a au moins un rattachement), sauf les temps facturés, gardés même sans rien de rattaché ; ses jalons et sprints.

## Duplication

Source : `duplicateTask` (« Dupliquer » : la copie est enregistrée tout de suite ; ses valeurs : `copiedTaskValues`, `services/tasks/task-copy.ts`).

- Copie tous les champs (libellé, description, projet, statut, priorité, type, effort, « Durée », dates, « Ouverture » / « Échéance », rappels, temps morts, condition de créneaux, horaires, lieu et son point, liens, parent, jalon, sprints), les assignés, bénéficiaires, catégories, minuteurs enregistrés, documents (ceux de projet de sa propre arborescence) et les liens de blocage et de relation de sa propre arborescence de projets (un ancien lien hors d’elle, gardé tant que la tâche ne change pas d’arborescence, n’est pas copié). **Pas** les commentaires, ni l’état fermé, ni le lien GitHub.
- La copie est ouverte ; une copie dont le statut est « Annulé » est fermée comme annulée par la [règle de l’espace](task-automations.md#règles-du-statut--annulé-), comme toute tâche créée avec ce statut.
- La copie garde le libellé de l’original ; elle est placée sous le même parent, à la fin de l’ordre manuel ; elle reçoit un nouveau numéro (base).
- Avec `includeSubtasks`, le sous-arbre est copié niveau par niveau sous la copie (les sous-tâches copiées gardent leur libellé, assignés, bénéficiaires, catégories et sprints, pas leurs liens de blocage ou de relation). Les sous-tâches archivées ne sont pas copiées, ni les leurs.
- Chaque copie hérite de ce que sa source hérite (du même parent, ou de la copie de son parent) ; une fois tout copié, une valeur propre égale à celle de son parent est héritée (`inheritEqualTaskValues`, voir [Héritage](#héritage)).
- La copie ne reprend pas l’[ID d'import](#id-dimport) de l’original.
- Une tâche archivée n’est pas copiée (« Élément archivé : restaurez-le pour le modifier. »). Écran : voir [Tâches › Fermer, dupliquer, transférer, archiver, supprimer](../../features/activities/tasks.md#fermer-dupliquer-transférer-archiver-supprimer).

## Transformer en routine

Source : `convertTaskToRoutine(id, confirm)` (`services/routines/conversion.ts`, mutation GraphQL du même nom ; la tâche est supprimée par `deleteTaskMadeRoutine` de `services/tasks/converted-tasks.ts`, ses alarmes détachées par `releaseTaskAlarms`, ses temps donnés à la routine par `giveSubjectTime` de `services/tasks/time-entries.ts`, ses listes déplacées par `moveConvertedLists` de `services/shopping/lists.ts`, ses évènements uniques liés par `linkEventsOnTheirDay` de `services/calendar/occurrence-rows.ts`). Le sens inverse est dans [Routines](routines.md#transformer-en-tâche).

- Refusée pour une tâche archivée (« Élément archivé : restaurez-le pour le modifier. ») et pour une tâche qui a des sous-tâches, archivées comprises : « Une tâche qui a des sous-tâches ne devient pas une routine : déplacez ou supprimez d’abord ses sous-tâches. ».
- Sans `confirm`, rien ne change : `CONFIRMATION_REQUIRED` (« Transformer la tâche en routine lui fait perdre ce qu’une routine n’a pas : confirmez pour continuer. »), extension `lost` : ce qui est perdu, par sorte (`ConversionLoss`, `packages/shared/src/routines/conversion.ts`), toujours demandé, même vide.
- Une seule transaction (`inTransaction`, 60 s au plus : plus longue, tout est annulé) : une nouvelle routine est créée (à la fin de l’ordre manuel), la tâche supprimée ; l’identifiant n’est pas gardé.
- Gardés : libellé, description, projet, priorité, type, assignés, bénéficiaires (contributeurs et relations), liens, documents (bibliothèque et projet), lieu et son point, condition de créneaux, « Durée » (celle de l’unique moment de la routine, n’importe quand : `momentsOfTaskDuration` ; sans durée, aucun moment), temps morts, minuteurs enregistrés, minuteurs en cours (rattachés à la routine et à sa première occurrence, leur sonnerie menant aux routines), rappels « À HH:MM » (comptés ensuite depuis l’« Ouverture » de l’occurrence) et « N jours avant » (toujours depuis l’« Échéance », repère `end`). Les valeurs déjà sur la tâche restent, même archivées ou plus rattachées au projet (comme une valeur déjà en place).
- Valeurs : celles que la tâche suit : un champ hérité de son parent est gardé avec la valeur héritée, la routine n’ayant pas de parent.
- Dates : l’« Échéance » suivie (voir [Dates suivies](#dates-suivies)) devient la première fois de la routine (sans échéance : l’« Ouverture » suivie, sinon aujourd’hui, heure de Paris) ; une « Ouverture » avant l’échéance devient l’« Ouverture » de la routine, « N jours avant » (366 au plus). La routine se répète chaque jour (`DAILY_RECURRENCE`), ou, ouverte N jours avant, tous les N + 1 jours pour que la suivante s'ouvre après l'échéance (ouverte 3 jours avant : « tous les 4 jours, ouverte 3 jours avant »), sans moment ; la répétition se choisit ensuite dans son panneau.
- Repris par la routine : ses temps passés (le temps porte sur la routine au lieu de la tâche), ses listes (`ListLink`), sa liste à cocher et ses commentaires, placés sur la première occurrence programmée (la condition de créneaux peut la décaler ; les commentaires sont déplacés : identifiant, date d’écriture et texte gardés, leur lien GitHub non) ; un évènement non répété lié à la tâche est lié à la routine le jour du début de l’évènement.
- Tâche fermée (`closedAt`, annulée comprise) : la première occurrence est cochée, chacun de ses moments (`RoutineCheck`, fait à la date de fermeture), pour qu’elle ne soit pas en retard. Une première occurrence à venir n’est pas cochée (une occurrence à venir ne se coche pas) ; une tâche ouverte ne coche rien.
- Perdus (comptés dans `lost`) : numéro (`number`), statut, catégories non utilisables pour les routines (perte comptée `categories` ; celles utilisables pour les routines restent, même archivées : `usableAmong`), jalon, sprints, item GitHub (retiré du tableau GitHub, en tâche de fond, comme à la suppression, une fois la transformation enregistrée : jamais si elle échoue ; une issue reste dans son dépôt, avec ses commentaires, fermée comme à la suppression ; compté `github` pour une issue, `githubDraft` pour un brouillon ; voir [GitHub](../cross-cutting/github.md#suppressions-côté-ordo)), effort, dates de début et de fin, liens « bloque » et « relative à » (`taskLinks`), listes d’achats liées, lien de ses alarmes (gardées, sans tâche : `alarms`), liens avec des évènements répétés (`events`), ses horaires (`hours` : une routine n’en a pas, ses moments et sa condition de créneaux disent quand elle se fait ; aucune correspondance sûre), une autre liste à cocher que la première (`checklists`, comptée si elle est commencée : au moins un élément coché ; les autres partent sans être comptées), la tâche parente (`parent` : la routine est au premier niveau). Son historique de statuts part avec elle. Les liens « #12 » ou `?task=` écrits vers elle dans les textes ne mènent plus nulle part, comme après une suppression.

## Modification en masse

Source : `bulkUpdateTasks`.

- Champs : statut, priorité, type, jalon, effort, dates (début, fin, « Ouverture », « Échéance »), ajout / retrait d’assignés, de catégories (`addCategoryIds`, `removeCategoryIds`), de sprints. Omis = inchangé, `null` = vidé.
- Au moins une tâche, toutes existantes, aucune archivée (sauf annulation).
- Valeurs archivées : refusées si nouvelles ; celles que l’une des tâches a déjà restent valides pour toutes.
- Pour chaque tâche : assignés ajoutés parmi les contributeurs de son projet, jalon et sprints de son arborescence, créneau de dates valide.
- `restoring: true` (annulation d’une action) : accepte les valeurs archivées redonnées et les tâches archivées depuis ; seules ces vérifications sont sautées.

## Automatisations

Des règles « quand … alors … » de l’espace changent les tâches toutes seules après chaque écriture (création, modification, en masse, déplacement, transfert, fermeture comme terminée ou annulée, réouverture, archivage, copie, suppression, conversion avec une routine, GitHub, « Annuler », chrono démarré, jalons et sprints changés, archivés ou supprimés, projets changés, déplacés ou supprimés, client supprimé avec ses projets, contributeur supprimé, valeur d’une liste de réglages supprimée) : voir [Automatisations des tâches](task-automations.md).

## Vues enregistrées

Source : `services/tasks/task-views.ts`, `tableViewConfigSchema` (voir [Tableaux](../../shared/cross-cutting/tables.md)).

- Une vue appartient à une portée : `projectId` (onglet d’un projet, ou `null` pour la page), `kind` et `tableKey`. Seules les vues de type `TABLE` se créent et se modifient : « Ce type de vue n’existe plus : les vues sont celles des tableaux. ». Les vues des autres types (tâches, routines, listes d’achats) sont conservées telles quelles.
- Libellé requis, 250 caractères au plus (`viewLabelSchema`) ; `tableKey` : minuscules, chiffres et « - », 64 au plus (« Tableau invalide. »).
- La configuration (filtres, tris, groupes, colonnes, options) est validée et complétée par les valeurs par défaut ; celle des vues de l’agenda (`tableKey` `calendar`) par `calendarViewConfigSchema` (affichage, éléments montrés, filtres par sorte), voir [Agenda](../../features/activities/calendar.md#vues-de-lagenda).
- Le projet doit être actif.
- La première vue d’une portée devient sa vue par défaut ; supprimer la vue par défaut donne ce rôle à la première vue restante.
- Dupliquer place la copie juste après l’originale. Réordonner par index dans la portée.
- La requête `taskViews` lit par défaut le type `TASKS` ; le web utilise des vues `TABLE` avec `tableKey: 'tasks'`.

### Colonnes des nouvelles vues

Réglage de l’espace pour le tableau `tasks`, comme pour tout tableau de données : voir [Espaces](../cross-cutting/workspaces.md#colonnes-par-défaut-des-nouvelles-vues).

- Sans réglage : les colonnes de l’app (colonnes masquées par défaut : `hours`, `location`, `blocking`, `related`, `milestone`, `createdAt`, `updatedAt`).

## Contributeurs

Les contributeurs (`Contributor`) sont gérés dans le module tâches mais leurs règles sont dans [Personnes](../cross-cutting/people.md) : nom requis (250 caractères), identifiant de mention (`handleSchema` : 2 à 39 caractères, minuscules, chiffres, `-` et `_`, ni au début ni à la fin pour `-` et `_`), rattachement aux projets (hérité par les sous-projets), « Moi » rattaché à tous les projets.

## Pièces jointes

`uploadAttachment` (déclaré dans le module tâches) stocke un fichier de 10 Mo au plus, à lier depuis un texte markdown : voir [Fichiers et pièces jointes](../cross-cutting/files-and-attachments.md).

## Espace PRO / PERSO

Les règles sont les mêmes dans les deux types d’espace, condition de créneaux comprise (sans condition : n’importe quand ; voir [Agenda](calendar.md)). Toutes les données sont limitées à l’espace courant (`workspaceId`).

## Brouillons

Une tâche peut être un brouillon (`draft` ; créée en brouillon : `createTask(input, draft)`, puis `setDraft(TASK, …)`) : ses sous-tâches actives le deviennent avec elle (`draftByCascade`), rendues actives avec elle ; une sous-tâche active n’est ni créée, ni déplacée, ni rendue active sous un brouillon, ni remise sous lui par une annulation (« Le parent est un brouillon : rendez-le actif d’abord. », `assertParent`) ; restaurée sous un brouillon, elle y est restaurée en brouillon avec lui (refusé pour une issue GitHub ou une tâche avec du temps passé ; la restauration groupée se fait en une transaction) ; une tâche qui a du temps passé, ou dont une sous-tâche en a, ne passe pas en brouillon, et aucun temps ne s’enregistre sur un brouillon (voir [Temps passé](time.md#brouillons)) ; un brouillon n’est pas archivé, et archiver sa parente le laisse hors de l’archivage, en lecture seule par elle ; une copie d’un brouillon en est un, une tâche en brouillon transformée en routine donne une routine en brouillon ; une tâche déjà issue GitHub ne repasse pas en brouillon, ni elle, ni par sa parente (« Une tâche déjà issue GitHub ne repasse pas en brouillon. »). Sur GitHub, un brouillon est un brouillon du tableau (liaison avec dépôt), ou n’est pas sur le tableau (sans dépôt) : voir [GitHub](../cross-cutting/github.md#brouillons). Une tâche en brouillon sous une parente archivée est en lecture seule sur tous les chemins (modification, fermeture, modifications en masse, transfert, liens, copie, choix comme parente). Une sous-tâche en brouillon avec sa parente qui la perd (parente supprimée, sous-tâches remontées ; parente laissée dans un autre projet par un transfert) devient brouillon pour elle-même sous une parente active ou au premier niveau ; « Annuler » du transfert lui rend son brouillon avec sa parente quand toutes deux le sont encore. Une tâche en brouillon ne compte nulle part : ni agenda, ni « Ma journée », ni « Faisable maintenant », ni rappels, ni automatisations, ni avancement (de sa parente, d’un jalon, d’un sprint), ni tableaux de bord, ni totaux du tableau ; elle bloque toujours les tâches qu’elle bloque. Remise sous sa parente par « Annuler » d’un déplacement (`updateTask` avec `restoring` et `draftByCascade`), elle redevient brouillon avec elle quand elle l’était et que toutes deux le sont encore (voir [Cascades](../cross-cutting/drafts.md#cascades-des-tâches-et-des-routines)). Voir [Brouillons](../cross-cutting/drafts.md#où-une-tâche-ou-une-routine-en-brouillon-ne-compte-pas).
