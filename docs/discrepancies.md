# Écarts relevés

Écarts entre le code, l’interface et la documentation, relevés en écrivant la documentation de référence. Les pages de référence décrivent le comportement actuel sans le juger ; cette page liste ce qui semble incohérent, incomplet ou à confirmer. Chaque point renvoie à la page qui décrit le comportement.

## Incohérences entre le web et l’API

- **Page d'une ancienne version dans la bibliothèque de documents :** ses formulaires affichent le refus « Cette page date d’avant une mise à jour : rechargez-la. » sous leurs champs, sans le toast commun ni son bouton « Recharger » (`formFailureMessage` non utilisé : la bibliothèque sera réécrite). Voir [Erreurs](business-rules/cross-cutting/errors.md#page-dune-ancienne-version). _Gardé jusqu’à la réécriture de la bibliothèque._

## Formulaires de données hors de la disposition commune

Règle : tout formulaire de données suit `DetailLayout` (en-tête, contenu principal, côté en groupes titrés), voir [Application web](web/app.md#formulaires-et-modales). Aujourd'hui la suivent tous les formulaires de données de l'application, sauf la bibliothèque ; les formulaires qui n'ont pas à la suivre sont dits dans [Panneaux](web/components/panels.md#detaillayouttsx). Ne la suit pas encore :

- **Bibliothèque de documents** (`features/library`). _Gardé jusqu’à la réécriture de la bibliothèque._

## Comportements à confirmer

- **Liste en brouillon contenue ou utilisée :** une liste en brouillon se met dans une liste active (`addListChild`, `services/shopping/lists.ts`) et compte, dépliée avec elle, partout où celle-ci sert (`partsOf`, `services/shopping/list-parts.ts`) ; utilisée sur le stock (`useList`, `services/shopping/stock.ts`), elle en sort ses produits. Voir [Listes](business-rules/supplies/lists.md#brouillons).
- **Liste d’achats en brouillon : achats proposés à l’écran :** sur la page d’une liste d’achats en brouillon, cocher un élément (acheté, reçu, mis en stock), « Commander » et le paiement (cellule « Paiement » de `ShoppingListsPanel.tsx`, mouvement rattaché par `entryAction` de `ShoppingListActions.tsx`) restent proposés, alors que l’API les refuse (« Liste d’achats en brouillon : rendez-la active pour l’acheter, la commander ou la payer. ») ; seul « Mode collecte » est désactivé (`ShoppingListPage.tsx`). Voir [Brouillons](business-rules/cross-cutting/drafts.md#à-lécran).
- **« Annuler » d’une activation d’une parente et de sa sous-tâche :** une parente et sa sous-tâche, toutes deux brouillons pour elles-mêmes, cochées et rendues actives ensemble : « Annuler » les remet en brouillon d’un seul appel (`draftRowsAction`, `components/actions/draft-entries.tsx`), et la sous-tâche devient brouillon avec sa parente (`topmostIds`), plus pour elle-même : rendre la parente active la rend active avec elle. Voir [Brouillons](business-rules/cross-cutting/drafts.md#cascades-des-tâches-et-des-routines).
- **Liste en brouillon proposée dans les choix :** les choix d’une liste (`ListPicker` : ajout à une liste d’achats, à une liste à cocher, dans une liste ; `ListLinksField` : listes d’une routine, d’un évènement, d’une tâche ; « Listes » de `NewShoppingListForm`) proposent les listes en brouillon, que l’API refuse ensuite (« Liste en brouillon : rendez-la active pour l’ajouter. ») ; une liste archivée, elle, n’y est plus proposée. Voir [Brouillons](business-rules/cross-cutting/drafts.md#à-lécran).
- **Brouillon et pause d’une facture récurrente :** une facture récurrente a déjà un état « en pause » (`RecurringInvoice.active`, n’émet rien) à côté du brouillon (`draft`) ; les deux ne se lisent pas encore l’un avec l’autre (`services/accounting/recurring-invoices.ts`) ; à l’écran, son panneau montre le bouton d’état « Brouillon » / « Active » à côté de l’interrupteur « Active » de la pause (`RecurringForm.tsx`). Voir [Brouillons](business-rules/cross-cutting/drafts.md).
- **Restauration groupée refusée en cours de route :** la restauration groupée des tâches et des routines (`bulkSetTasksArchived`, `bulkSetRoutinesArchived`) restaure les éléments l’un après l’autre, hors d’une transaction : un élément refusé sous un brouillon (`DRAFT_PARENT_MESSAGE`) laisse restaurés ceux d’avant (`services/tasks/tasks.ts`, `services/routines/routines.ts`). Voir [Brouillons](business-rules/cross-cutting/drafts.md#archivage).
- **Annulation sous un brouillon :** une annulation (« undo ») qui remet une tâche ou une routine active sous un parent devenu brouillon entre-temps est acceptée (`restoring` de `assertParent`, `parseRoutine`) : un élément actif sous un brouillon. Voir [Brouillons](business-rules/cross-cutting/drafts.md#cascades-des-tâches-et-des-routines).
- **Synchronisation GitHub sous un brouillon :** une sous-tâche dont le brouillon du tableau GitHub est converti en issue sur GitHub devient active sous sa parente encore en brouillon, et une tâche en brouillon sous une parente archivée devient active sans être archivée (`activateTasksOfIssues`, `services/tasks/tasks.ts`, appelé par `services/github/sync.ts`) : un élément actif sous un brouillon, ou sous un archivé. Voir [GitHub](business-rules/cross-cutting/github.md#brouillons).
- **Annulation d’un transfert et brouillon par cascade :** une sous-tâche en brouillon avec sa parente, devenue brouillon pour elle-même en perdant sa parente laissée dans un autre projet (`moveTaskTrees`), le reste quand « Annuler » du transfert lui rend sa parente (`undoTaskTransfer`, qui ne rend pas `draftByCascade`) : rendre la parente active ne la rend plus active avec elle (`services/tasks/tasks.ts`). Voir [Brouillons](business-rules/cross-cutting/drafts.md#cascades-des-tâches-et-des-routines).
- **Restauration sous un sous-élément archivé pour lui-même :** restaurer une tâche (une routine, un projet) restaure toutes ses descendantes archivées avec cascade, même celles sous une descendante archivée pour elle-même, qui reste archivée : des éléments actifs sous un archivé (`cascadeState`, `services/core/archive.ts`). Les brouillons rendus actifs, eux, s’arrêtent à un brouillon pour lui-même (`draftedAlong`). Voir [Archivage](business-rules/cross-cutting/archiving.md#cascades).

## Écarts relevés par les tests

Chacun est gardé par un test marqué `it.fails` (voir [Tests](README.md#tests)) : corrigé, ce test échoue et se remet en test ordinaire.

Aucun pour l’instant.

## Documentation à mettre à jour ou à compléter

- **Partage multi-utilisateur :** aucun rôle ni permission par espace dans le code actuel ; prévu sur la branche `multi-user-sharing`. Voir [Espaces et accès](business-rules/cross-cutting/workspaces-and-access.md). À limiter alors aux espaces de l'utilisateur connecté : les lectures d'autres espaces par `unscopedPrisma` qui prennent aujourd'hui « tout espace autre que l'espace courant » — `foreignScheduleKinds` et `otherWorkspaceSchedules` (`services/calendar/work-schedules.ts`), `assertConditionSchedules` et `loadSlotsOn` (`services/calendar/slot-conditions.ts`), et `settleScheduleChange` (`services/routines/routines.ts`), qui lit et règle les routines des autres espaces par `runInWorkspace`. De même les contextes du budget partagés entre espaces (`syncKindContexts`, `addSharedContexts`, `assertKindContextsKept` dans `services/treasury/treasury-contexts.ts`, qui prennent « tous les espaces »). Les sonneries hors de l'app (`services/tasks/outside-rings.ts`) sont poussées à tous les utilisateurs pour tous les espaces : à limiter aux espaces de chacun. Les minuteurs (`services/tasks/countdowns.ts`, `startCountdown`) vérifient que l'espace envoyé (`workspaceId`) existe, pas qu'il est un espace de l'utilisateur, et enregistrent le lien (`path`) envoyé sans le vérifier (chemin de l'app). Le « Moi » des conditions des règles d'automatisation des tâches est celui du premier utilisateur (`firstUserContributorId`) : à revoir (l'utilisateur qui agit, ou l'auteur de la règle). _Gardé jusqu’au partage entre utilisateurs._

## Expérience utilisateur

Écarts aux [règles d’expérience utilisateur](ux.md), relevés sans audit complet :

- **Actions qui défilent avec le contenu :** le pied d’un formulaire et la barre d’un tableau restent visibles ([UX](ux.md#toujours-visible-replié-au-besoin)), sauf : « Enregistrer » d’un document de la bibliothèque, au-dessus de ses commentaires, et ses trois ajouts dans l’en-tête de la page au lieu de la barre de son tableau (`features/library/components/LibraryForms.tsx`, `features/library/pages/LibraryPage.tsx` : la bibliothèque est à réécrire). _Gardé jusqu’à la réécriture de la bibliothèque._

## Modèle de données

Écarts aux règles du modèle de données ([Modèle de données](data-model.md#règles-du-modèle)).

### Notion écrite hors des services de son domaine

Chaque entrée nomme la notion, son domaine, puis les fichiers d’un autre domaine (ou hors des services) qui l’écrivent.

- **Pièce jointe** (`services/core/attachments.ts`) : `services/library/library.ts` (à réécrire). _Gardé jusqu’à la réécriture de la bibliothèque._

### Identifiant d’une autre ligne dans du JSON (ou sans clé étrangère)

- **Condition de créneaux :** `Task.slotCondition`, `Routine.slotCondition` et les conditions de `Routine.cases` citent des créneaux et des types par leur identifiant, et des personnes par celui de leur anniversaire (`birthday:relation:<id>`, `birthday:contributor:<id>`), réécrites à la main quand une relation devient membre (`replaceConditionReference`, qui appelle `replaceTaskSlotConditionReference` et `replaceRoutineSlotConditionReference`) (`packages/shared/src/calendar/slot-conditions.ts`, `services/calendar/slot-conditions.ts`, `services/tasks/tasks.ts`, `services/routines/routines.ts`). _Gardé : traité sur la branche des données des routines._
- **Automatisations :** `TaskAutomation.trigger`, `condition` et `actions` gardent les identifiants des valeurs (statut, priorité, personnes…) (`packages/shared/src/tasks/task-automations.ts`). _Gardé : traité sur la branche des données des routines._
- **Créneaux d’une routine, ancienne forme :** `Routine.scheduleIds` et `excludedScheduleIds`, listes d’identifiants sans clé étrangère (`services/routines/routine-occurrences.ts`). _Gardé : traité sur la branche des données des routines._

### Position au lieu d’un identifiant

- **Coche d’un moment de routine :** `RoutineCheck.slot` est le rang du moment dans l’occurrence du jour (les moments de chaque cas dû ce jour-là, à la suite, dans l’ordre des cas) ; ajouter, retirer ou déplacer un moment, réordonner les cas ou changer le nombre de moments d’un cas qui en précède un autre fait changer de moment les coches déjà faites les jours dus par plusieurs cas (seul un déplacement « Toutes » ou « Celle-ci et les suivantes » depuis l’agenda est refusé quand il le ferait, `ticksMeaningChanged` ; un changement des cas dans le formulaire ne l’est pas) : un moment n’a pas d’identifiant stable (`services/routines/routines.ts`, `setRoutineDone` ; `routineCaseMomentsOn`, `packages/shared/src/routines/routines.ts`). _Gardé : traité sur la branche des données des routines._

### Ancienne forme lue au lieu d’une migration

_Les entrées des routines sont gardées : traitées sur la branche des données des routines._

- **Créneaux suivis par une routine :** `Routine.scheduleIds` / `excludedScheduleIds` sont lus comme sa condition de créneaux quand elle n’en a pas (`storedCondition`, `storedRhythm`, `services/routines/routine-occurrences.ts`) ; `scheduleId` / `scheduleAnchor` (créneau suivi) sont aussi l’ancienne forme, gardée et lue (`ROUTINE_ANCHORS`, `packages/shared/src/routines/routines.ts`).
- **Fenêtre d’une routine :** `Routine.fromTime` / `dueTime` sont lus comme son moment unique quand elle n’a pas de moments (`packages/shared/src/routines/routine-inheritance.ts`, `routines.ts`).
- **« Ouverture » d’une routine :** les anciennes valeurs texte `"DD"` et `"MM-DD"` de `opensOn` sont encore lues (`readOpens`, `packages/shared/src/routines/routines.ts`).
- **Cas d’une routine avec leur propre fin :** un cas gardé avec `until` est lu et converti, réécrit seulement au prochain enregistrement (`readRoutineCases`, `packages/shared/src/routines/routines.ts`).
- **Moment d’une routine avec une seule heure :** lu comme 30 minutes depuis elle ou jusqu’à elle (`routineSlotSchema`, `packages/shared/src/routines/routines.ts`).
- **Commentaires sans occurrence :** les commentaires de routines et d’évènements écrits avant les occurrences sont rangés à leur occurrence à la lecture (`placeLegacyComments`, `services/core/comments.ts`, appelé par `services/routines/routines.ts` et `services/calendar/calendar-events.ts`).
- **Cas de la plus ancienne forme (`pattern`) :** encore lus (voir [Dates](business-rules/cross-cutting/dates.md#répétition-par-cas)).

### Contrainte tenue par le service seulement

- **Sous-élément actif sous un brouillon :** une tâche ou une routine active n’est jamais sous un parent en brouillon (`assertParentAllows`, `refuseUnderDraft`, `services/core/drafts.ts` et `services/core/archive.ts`) ; la règle porte sur deux lignes de la même table, qu’une contrainte `CHECK` ne lit pas. Un déclencheur le tiendrait.
- **Règlement d’une prévision :** un règlement n’est que sur un mouvement réel ; tenu par zod (`treasuryEntrySchema`, `packages/shared/src/treasury/treasury.ts`) : le statut est sur une autre table (`TreasuryEntry`), qu’une contrainte `CHECK` de `TreasuryAllocation` ne lit pas. Un déclencheur le tiendrait. _Gardé : un déclencheur ne vaut pas la logique cachée en base._
- **Ligne pointée d’une prévision :** une ligne n’est pointée que dans un mouvement réel ; la base le tient pour le mouvement (`TreasuryEntry_pointed_actual_check`) mais pas pour ses lignes (le statut est sur une autre table) : seul le service le tient, en refusant de pointer une ligne d’une prévision (`setPointed`, `services/treasury/treasury-pointing.ts`) et en dépointant les lignes d’un mouvement passé en prévu (`updateEntry`, `services/treasury/treasury.ts`). Un déclencheur le tiendrait. Règles : [Pointage](business-rules/finances/treasury.md#pointage). _Gardé : un déclencheur ne vaut pas la logique cachée en base._
- **Budget sans catégorie :** un budget a au moins une catégorie (`treasuryBudgetSchema`), ce que la base ne peut pas dire d’une table de liaison (`TreasuryBudgetCategory`) : seul le service le tient, et supprime le budget dont la seule catégorie est supprimée (`deleteCategory`, `services/categories/categories.ts`, qui appelle `deleteBudgetsOnlyIn` de `services/treasury/treasury-settings.ts`). _Gardé : un déclencheur ne vaut pas la logique cachée en base._
- **Un lien par contributeur :** membre, relation ou contact, un seul (`assertNoOtherLink`, `services/people/contributor-links.ts`) ; la base refuse un contact membre (`Contributor_contact_not_member_check`), pas un membre ou un contact lié à une relation (`TreasuryRelation.contributorId`, une autre table) ([Modèle de données](data-model.md)). _Gardé : un déclencheur ne vaut pas la logique cachée en base._
- **Même espace d’une table de liaison :** les tables de liaison implicites de Prisma qui restent (`_TaskLibraryDocuments`… : deux colonnes `A` et `B`, sans `workspaceId`) n’ont pas de clé composée avec l’espace ; seul le service tient que les deux lignes liées soient de l’espace, en les cherchant dans l’espace (client Prisma de l’espace). Une table de liaison explicite avec `workspaceId` (comme `TaskBlock`, les liens des catégories, `TaskCategory`…, des personnes, `TaskAssignee`…, ou ceux de la trésorerie, `TreasuryEntryLink`…) la tiendrait. _Gardé jusqu’à la réécriture de la bibliothèque._

## Mots du domaine

Un même concept nommé de deux façons ([Glossaire](glossary.md)).

- **`schedule` / `slot` dans le code :** un créneau s’appelle `WorkSchedule`, `schedule` ou `slot` selon les fichiers, et `slot` nomme aussi une occurrence d’un créneau et le moment d’une routine (`RoutineCheck.slot`) (`packages/shared/src/calendar/slot-conditions.ts`, `work-schedules.ts`). _Gardé : traité sur la branche des données des routines._
- **Message d’arbre des dossiers de la bibliothèque :** un dossier de la bibliothèque mis sous lui-même ou sous un de ses sous-dossiers a son propre message (« … ni dans l’un de ses sous-dossiers. »), pas `TREE_LOOP_MESSAGE` (`services/library/library.ts`). _Gardé jusqu’à la réécriture de la bibliothèque._

## Sens des dépendances

Écarts au sens des dépendances ([Architecture](architecture.md#sens-des-dépendances)).

Aucun écart relevé.
