# Code web : routines

Tous les fichiers de `apps/web/src/features/routines/` (api, pages, components, hooks, lib) avec leurs exports et fonctions internes notables. Fonctionnalités : [Routines](../../../features/activities/routines.md) ; règles : [Règles des routines](../../../business-rules/activities/routines.md).

## `api/`

### `api/index.ts`

Requêtes et mutations GraphQL des routines (TanStack Query).

| Export                                   | Rôle                                                                                                                                                                                      |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RoutineCategory`                        | Type d'une catégorie (`RoutinesDataQuery['routineCategories'][number]` : la requête `RoutinesData` lit les catégories partagées en alias, `routineCategories: categories`, et `fetchRoutinesData` les passe par `categoriesShownFor` : celles non utilisables pour les routines lues comme archivées).                                                                                                                  |
| `Routine`                                | Type d'une routine telle que la charge `RoutinesData` (occurrences, moments, coches, état calculés par l'API ; `hasSubRoutines` : elle a des sous-routines non archivées, une parente : jamais cochée ni en retard).                                                                            |
| `routinesKey`                            | Clé de cache `['routines']` ; préfixe aussi des coches et occurrences. Utilisée par `features/time/api` pour rafraîchir.                                                                  |
| `CommentSnapshot`                        | Commentaire supprimé avec une occurrence (texte, dates), rendu par « Annuler » (`removeException`). |
| `RoutineOccurrence`                      | Type d'une occurrence (`routineOccurrences`) ; ouverte plusieurs jours, `days` : ses moments tels que chacun de ses jours de la période les permet (fragment `OccurrenceSlotFields`, ses moments et ceux de ses jours). |
| `useRoutineOccurrenceDays(routineId, { from, to })` | Jours qui identifient les occurrences d’une routine sur une période (requête `routineOccurrenceDays`, environ trois ans au plus), dans l’ordre ; `routineId` `null` : rien chargé. Utilisée par `RoutineOccurrencesField`. |
| `useRoutineOccurrences(range, enabled?)` | Occurrences des routines d'une période (100 jours au plus), chaque moment avec sa coche (`done`, `doneAt`), les annulées comprises (`cancelled`, écartées du formulaire de report) et celles des routines archivées dues avant leur archivage (`archived`) ; avec `range.doneInPeriod`, aussi celles hors de la période dont un moment a été fait pendant la période, et, sur un seul jour, les moments que ce jour permet (`slotsOnDay` : les moments d'un jour ; clé de cache à part) ; `range` `null` : rien chargé. Utilisée par `useMyDay`, `useRoutineDayCount`, le formulaire de report, `CalendarPage`, `EventForm`. |
| `useRoutinesData()`                      | Routines et catégories ; rechargées au retour du focus, au changement de jour à Paris et à la fin de la dernière fenêtre d'une occurrence en cours (`currentLateFrom` : une nuit à 06:00), même sans le focus (`refetchInterval` : interne `untilRoutinesChange`, sur `untilNextParisDay` ; `refetchIntervalInBackground`) : une page restée ouverte la nuit coche l'occurrence du jour ; chaque routine telle que les écrans la lisent (interne `fetchRoutinesData`, `routineRow` : ses champs hérités avec la valeur suivie ; la requête lit `inheritedFields`, `inheritance`, `effective`). Utilisée partout (accueil, agenda, alarmes, temps).                                       |
| `fetchRoutine(queryClient, id)`          | Une routine telle que les routines se lisent maintenant (rechargées, même là où elles ne sont pas chargées) : celle qu'une tâche vient de devenir, pour ouvrir son panneau (`useConvertActivity`). |
| `isDraftRoutine(routine)`                | Vrai pour une routine en cours de création (id `draft-…`, affichée avant d'être enregistrée).                                                                                             |
| `RoutineMove`                            | Variables de `move` : `id`, `beforeId` (routine à précéder dans l'ordre global ; `null` : à la fin), `parentId?` (omis : inchangé), `categoryIds?`.                                       |
| `RoutinePatchValues`                     | Champs d'une édition sur place ou du panneau (`patchRoutine` : description, liens, documents, temps morts compris), `inherit` / `clear` compris (héritage rétabli, vidé exprès) ; affichés tout de suite, un champ donné devenu propre (`ownedFields`, `routineFieldsGiven`), comme dans une modification en masse.                                                                                                                                          |
| `RoutineBulkChanges`                     | Réexport du type partagé des changements en masse.                                                                                                                                        |
| `routineInputOf(routine)`                | Routine en `RoutineInput` complet (annulation, duplication) : tous les champs de l’entrée, liens compris (`linkInputs`), priorité et type, bénéficiaires (contributeurs et relations) et « Ouverture » (`opensOn`) compris, et sa liste de champs hérités (`inheritedFields` : une annulation la rend, une copie sous la même parente la garde), et ses exceptions propres (`exceptions` : une annulation les rend, une copie n’en prend pas). |
| `useRoutineMutations()`                  | Toutes les mutations (voir ci-dessous).                                                                                                                                                   |

Mutations de `useRoutineMutations()` (toutes invalident `routinesKey` en arrière-plan, sauf `patch` ; `bulkUpdate` aussi `tasksQueryKey`, car un changement de projet y rattache les assignés) :

| Clé                                                                    | Mutation                                                    | Mise à jour immédiate du cache                  |
| ---------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------- |
| `create`                                                               | `createRoutine` (`copyOf` pour une copie : l'API laisse de côté ses anciens liens hors de l'arborescence) | ajoute un brouillon (`draftRoutine`)            |
| `copySubRoutines`                                                      | `copySubRoutines`                                           | —                                               |
| `convertTask`, `convertToTask`                                         | `convertTaskToRoutine`, `convertRoutineToTask` (`withLossConfirmation` avec `conversionDialog` ; rendent l'id du nouvel élément ; invalident aussi `tasksQueryKey` et `timeQueryKey`) | —                                               |
| `patch`                                                                | `patchRoutine`, panneau d’une routine compris (renvoie `removedLinks` et la routine avec ses sous-routines telles qu’enregistrées, fragment `RoutineFields`, écrites dans les données des routines par `writeRoutines` ; ne recharge que ce que ses champs touchent, `routineTouchedKeys` ; `restoredExceptions` de la saisie : envoyés à part, déplacements rétablis avec (par leur clé : un jour, ou une période « premier/dernier »), tout ou rien ; `exceptions` : les exceptions de sa liste) | fusionne les champs (`exceptions` : les exceptions de sa liste données, ses autres exceptions gardées, `withOwnListed`) |
| `move`                                                                 | `moveRoutine`, sous `withLossConfirmation` (une nouvelle parente qui fait perdre des occurrences commentées est confirmée ; refusé, le cache revient) | `moveInCache`                                   |
| `setDone`                                                              | `setRoutineDone`                                            | `withSlotsDone` (occurrence en cours seulement) |
| `moveOccurrence`, `changeOccurrence`, `deleteOccurrence`, `removeException` | exceptions ; `deleteOccurrence` renvoie `{ archived, comments }`, `removeException` rend ces `comments` (`to` : une période retirée entière ; avec `undo`, « Annuler » d'une annulation ou d'une fusion, « Rétablir » d'une occurrence annulée : l'occurrence revient avec son exception d'avant) ; `patch`, `bulkUpdate`, `moveOccurrence`, `changeOccurrence` passent par `withLossConfirmation` (sauf `moveOccurrence`) ; `moveOccurrence` et `changeOccurrence` par `withSameDayChoice` (sur un jour qui a son occurrence : « Garder les deux » ou « Fusionner », `sameDay`), `changeOccurrence` d'abord par `withMovedRuleChoice` (une règle ou un cas le dernier jour du mois déplacé : sa nouvelle règle demandée, `movedRule`), et renvoient le jour qui identifie l'occurrence ensuite ; `moveOccurrence` prend aussi `sameDay` donné (l'annulation d'un déplacement) | —                                               |
| `bulkUpdate`                                                           | `bulkUpdateRoutines` (renvoie `removedLinks`)               | `withBulkChanges`                               |
| `bulkArchive`                                                          | `bulkSetRoutinesArchived`                                   | `archiveInCache` (sous-routines, parentes)      |
| `bulkDone`                                                             | `bulkSetRoutinesDone`                                       | tous les moments (cache : sans les moments possibles aucun jour de l'occurrence en cochant, comme l'API, `possibleSlots` ; ceux déjà cochés gardent leur heure, `routineBulkDoneAt` pour les autres) ; `doneOn` : le jour où ils ont été faits (chacun à son heure prévue, maintenant sans) ; `dates` : l'occurrence de chacune ; `ticks` : seulement ces moments, chacun à son heure (`doneAt`), l'« Annuler » d'un décocher |
| `bulkRemove`                                                           | `bulkDeleteRoutines` (`ids`, `deleteSubRoutines`)           | —                                               |
| `restore`                                                              | `updateRoutine` avec `restoring: true`, routine par routine | —                                               |

Fonctions internes : `useRoutineMutation` (mutation invalidante avec cache optimiste, et d'autres requêtes `also` ; relue en arrière-plan, sauf `background` faux : `changeOccurrence`, dont le succès vient une fois les routines relues, `{ date, slot }`, que le panneau de l'agenda suit), `draftRoutine` (brouillon dernier de l'ordre global), `withSlotsDone` (moments avec leur `doneAt` — l'heure donnée, maintenant sans elle —, `done`, `doneDates` recalculés), `patchRoutine` (cache), `moveInCache` (ordre global, comme `useMoveTask`), `archiveInCache` (archiver prend les sous-routines, restaurer les parentes), `withBulkChanges`.

## `pages/`

### `pages/RoutinesPage.tsx`

| Export                                       | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RoutinesPage()`                             | Page `/routines` : en-tête, `PageSettings` « Paramètres des routines » (`RoutineSettings`), puis `RoutinesPanel` (`components/RoutinesPanel.tsx`), sans onglets (un ancien `?tab=` est sans effet). Route dans `app/router.tsx`.                                                                                                                                                                                                                                                                                                              |

## `components/`

### `components/RoutinesPanel.tsx`

| Export | Rôle |
| ------ | ---- |
| `RoutinesPanel({ projectId?, projectIds? })` | Tableau des routines (`DataTable`, vue `routines`) : vues « À faire » et « Toutes » (`ROUTINE_VIEWS`), groupes par catégories, sous-routines sous leur parente, cellules éditables, glisser-déposer (`handleMove` : avant la routine qui suit dans l'ordre global, sous le nouveau parent), menu par ligne (`useRoutineOccurrenceMenu`, sur l’occurrence en cours), ligne d'ajout, barre de sélection. Une routine qui a des sous-routines (`hasSubRoutines`) : pas de bouton « Faite », dans la cellule « Échéance » son avancement d'aujourd'hui (`RoutineGroupProgress` sur `groupStates` de `useRoutineColumns`, rien quand aucune sous-routine ne compte aujourd'hui), et les champs de son « quand » qu'une sous-routine hérite marqués (`inheritedCells` avec `heirs` : `routineHeirsFields`, `ROUTINE_HEIRS_MENTION`). Sur un projet, filtre les routines de `projectIds` et passe `projectId` aux créations. Utilisé par `RoutinesPage` et `features/projects/pages/ProjectPage.tsx`. |

Internes : `ROUTINE_VIEWS`, `movedCategories(categoryIds, from, to)` (catégories après un dépôt dans un autre groupe), `cells(routine)` (par `inheritedCells` : champs hérités grisés ; interne `routineCells`), `actions(routine)` (« Héritage… » d’une sous-routine compris) (menu d'une ligne, « Transformer en tâche » compris : `useConvertActivity` ; puis les temps morts et les minuteurs enregistrés pour l’occurrence en cours : `useCountdownMenuEntries`).

### `components/RoutineGroupProgress.tsx`

`RoutineGroupProgress({ state, when })` : avancement d’une routine parente un jour, « 2/3 » (ses sous-routines faites sur celles qui comptent ce jour-là, `RoutineGroupState` de `routineGroupStatesOn`, règles : [Routine parente](../../../business-rules/activities/routines.md#routine-parente)), par `ProgressBadge` : vert quand toutes le sont ; infobulle « 2 sous-routines faites sur 3 ouvertes aujourd’hui » (`when` : « aujourd’hui », « ce jour-là »), et avec plusieurs moments l’état de chacun (« 08:00–09:00 : fait », « fois 2 : à faire ») ; rien quand aucune sous-routine ne compte ce jour-là (parente présente par des moments facultatifs seulement). Utilisé par `RoutinesPanel` (cellule « Échéance ») et les lignes de « Ma journée » (`MyDayRowView`).

### `components/RoutineOccurrencesField.tsx`

| Export | Rôle |
| ------ | ---- |
| `RoutineOccurrencesField({ label, description?, value, onChange, error?, readOnly? })` | Champ des occurrences de routines d’un élément (`RoutineOccurrenceValue` : `{ routineId, date }`) : chacune « Routine · date » avec sa croix (`RemoveButton` `field`), puis le choix d’une routine non archivée et de l’une de ses occurrences (`useRoutineOccurrenceDays`, d’un an avant aujourd’hui à deux ans après, la prochaine d’abord, celles déjà prises écartées), ajoutée dès qu’elle est choisie ; « Aucune » sans occurrence (`LabeledField`). Utilisé par `ShoppingListForm` (`features/shopping/components/ShoppingListActions.tsx`). |

### `components/RoutineForm.tsx`

| Export               | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RoutineFormProps`   | `routine?`, `parent?`, `categoryId?`, `projectId?`, `startDate?` (« Première fois » d’une nouvelle routine, le jour où on l’ajoute : « Ma journée » ; sinon aujourd’hui, ou la première fois de sa parente si elle est plus tard), `occurrenceDate?`, `onDone`.                                                                                                                                                                                                                                                                                                                                                                      |
| `RoutineForm(props)` | Formulaire de création (bouton « Créer », en bas) ou panneau d’une routine existante, enregistré champ par champ (`useFieldSave` : libellé, description, temps, liens, lieu et trajets en les quittant, la répétition (`ROUTINE_REPETITION_KEYS`) au `onCommit` de `RoutineRepetition`, le reste dès qu’il change ; seuls les champs changés envoyés, par `patch` (`routinePatch`), jamais la routine entière (garde eslint du `save` de `useFieldSave`) ; la création par `create` avec toute la routine, `formInput`), disposé par `DetailLayout` ([Panneaux](../../components/panels.md#detaillayouttsx)). En-tête : coche faite / à faire de l’occurrence en cours (`RoutineDoneToggles`), « Libellé », menu « … », projet (`ProjectSelect`), badge « Annulée » de l’occurrence ouverte quand elle est annulée, avec son motif (`CancelledBadge`, `cancelledOn`), badge « Archivée », `SaveStatus`. Colonne principale : description (`FormDescription` : l’éditeur directement quand elle est vide), « Relations » (réductible, réduit à l’ouverture, `PanelGroup collapsible`, résumé : le nombre de liens ; parente, « Sous-routines » d’une routine existante : `BatchMultiSelect` comme « Bloque », options internes `subRoutineOptions` (ni elle ni ses parentes ; ses sous-routines restent, archivées comprises), écrit dans la parente des autres routines par `useSetSubRoutines`, aussitôt ; `onPillClick` : chaque pastille ouvre le panneau de sa sous-routine ; « Dépend de » et « Relative à » : `linkableRoutine`, même arborescence de projets ; « Bloque » d’une routine existante : `blockedRoutineIds`, écrit dans le « Dépend de » des autres routines par `useSetBlockedRoutines`, aussitôt), « Répétition et moments » (`RoutineRepetition`), « Commentaires du … » de l’occurrence (prop `occurrenceDate` donnée par l’agenda, sinon `panelOccurrence` ; `Comments` sans titre propre). Colonne de droite (`PanelGroup`, `PANEL_GROUPS`, tous `collapsible`, réduits sauf « Classement », résumés internes `summaries` (« Ressources » : liens, documents et listes, `useListLinks`, la requête de `ListsSection`, chargée une fois), `invalid` interne : un groupe dont un champ est en erreur reste développé) : « Classement » (catégories, création en ligne ; « Priorité » héritable et « Type » par `LabelSelect` sur `context.priorities` / `context.types`, création en ligne), « Parties prenantes » (assignés, bénéficiaires), « Planification » (« Première fois » : `DateField` hors de la fenêtre de répétition, temps morts `DeadTimesField` / `routineCountdownItem` sur l’occurrence ouverte, `TrackedTime` d’une routine existante), « Lieu » (`RoutinePlace`), « Alarmes » (`RoutineReminders`, `SavedCountdownsField` `ROUTINE`), « Ressources » (`LinksField` ; `DocumentsField` de [Code web : documents liés](../cross-cutting/documents.md) sur `inProjectTree` du projet du formulaire, `form.setValues` ; ni lien ni document pour une nouvelle sous-routine ; `ListsSection` ; `OccurrenceShopping` : les listes d’achats de l’occurrence ouverte). Une sous-routine hérite : nouvelle, les valeurs de la parente (première fois comprise) montrées grisées et toutes héritées, exceptions comprises (`NEW_SUB_ROUTINE_FIELDS`) ; existante, chaque champ hérité grisé « Hérité de … » avec « Vider » / « Rétablir l’héritage » (`InheritedField`, `formInheritance` sur `FORM_COLUMNS`, `inheritedFields` dans les valeurs du formulaire ; « Vider » / « Rétablir » enregistrés aussitôt, lieu compris, en un seul enregistrement : valeurs et liste mises ensemble dans le formulaire (`base.setValues`), puis `commit` de toutes leurs clés, envoyées comme `clear` / `inherit` du champ seul (`routinePatch`) ; valeurs vides internes `EMPTIED`) ; la première fois à part, le reste de la répétition en bloc (`ROUTINE_REPETITION_FIELDS`). Nouvelle parente choisie : une nouvelle routine hérite de tout, une existante garde ce qu’elle héritait (de la nouvelle). Menu « … » d’une routine existante, hors de la partie en lecture seule (`ActionsMenu`, interne `menu(item)`, comme celui d’une tâche : « Ajouter une sous-routine » (`addSubRoutineEntry`), « Dupliquer », « Archiver » / « Restaurer », « Supprimer » de `useRoutineRowsActions`, `rowMenuEntry`, et « Transformer en tâche » de `useConvertActivity`, puis les temps morts et les minuteurs enregistrés (`useCountdownMenuEntries`) ; archivée : « Restaurer », « Supprimer » ; supprimée ou transformée, son panneau se ferme, `closeRoutinePanels`) ; pas de mode copie. Passée dans une autre arborescence : toast « Routine déplacée. » suivi de `removedLinksNote`. Validé par `routineSchema` ; la routine du cache est suivie (`saved`) ; archivée, aussi ailleurs pendant que le panneau est ouvert, elle est en lecture seule (`readOnly` de `DetailLayout`, plus de `SaveStatus`). |

Internes : `RoutineFormValues`, `EMPTIED` (valeurs vides des clés sans texte pour « Vider » : projet, priorité, heures, point, « Ouverture », condition), `routineFormValues(routine)` (valeurs d’une routine existante, sa liste de champs hérités comprise), `formInput(values, inheritedFields)` (entrée de l’API, « Ouverture » retirée si elle ne va plus avec la répétition), `ON_BLUR`, `FORM_COLUMNS`, `FORM_FIELDS`, `pickParent(values)`.

### `components/RoutineSchedule.tsx`

| Export                                                                   | Rôle                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RoutineRepetitionModal({ routine, opened, onClose, onApply, header? })` | Fenêtre « Répétition et moments de « … » » hors formulaire (cellule « Échéance »), exceptions comprises sur une seule routine (ses déplacements rétablis le sont à « Appliquer », avec la répétition ; ses occurrences supprimées, `exceptions`, données seulement quand elles ont changé) ; sur une sélection, sans la liste des exceptions (chaque routine garde les siennes) ; `onApply` reçoit la répétition entière (`appliedRepetition`), avec `restoredExceptions` (enregistrés par `patch` dans la même mutation, tout ou rien). Utilisée par `RepetitionCell`.                                                                                   |
| `RoutineRepetition({ values, errors, onChange, onCommit?, inherited?, routine?, onRestoreExceptions? })` | « Répétition et moments » du panneau (`inherited` : sous-routine, dans `InheritedField`, « Modifier » caché en lecture seule) : `RepetitionField` (sans la première fois, montrée à part dans « Planification ») : résumé `routineRepetitionLines` (règle avec ses moments et sa condition, ou un cas par ligne), synthèse des exceptions (`routineExceptionLines` : celles de `routine` écrites par les actions sur ses occurrences, et celles de sa liste, `values.exceptions`) ; « Modifier » ouvre tous les réglages dans la modale commune, « Modifier les exceptions » la même, défilée jusqu’aux exceptions ; appliqués par « Appliquer » : les déplacements rétablis donnés à `onRestoreExceptions`, avec ceux de la liste retirés ou changés de jours (`restoredListed`) (le panneau les envoie avec cet enregistrement, `restoredExceptions` de `update` : tout ou rien), puis `onChange` (les exceptions de sa liste comprises, `exceptions`) et `onCommit(ROUTINE_REPETITION_KEYS, { always })` (enregistré même sans autre changement quand des déplacements sont rétablis) ; « Annuler » les garde. |
| `RoutinePlace({ values, errors, onChange, onCommit?, inherited? })`                  | Groupe « Lieu » : lieu (`EventLocation` par `useFormLocation`, hérité dans `InheritedField`), trajets (`TravelTimes`, « Pour y aller » / « Pour en revenir ») et la ligne départ / retour (`routineSchedule`, un seul moment), montrée seulement avec un trajet aller ; `onCommit` enregistre tout de suite le lieu (choisi, vidé ou quitté) et les trajets (quittés ou calculés). |
| `RoutineReminders({ values, errors, onChange })`                                     | « Rappels » : `RoutineRemindersField` ([Composants de saisie](../../components/inputs.md#itemreminderstsx)) avec `routineHasHours` des valeurs du formulaire (sans aucune heure, seulement à une heure du jour). |

Internes : `RoutineScheduleValues`, `RoutineFieldsProps`, `inheritedProps`, `RoutineRepetitionValue`, `RoutineTimes`, `ANY_TIME`, `MomentsEditor` (moments avec « Facultatif » ; quand les occurrences peuvent tomber sur plusieurs jours de la semaine (`days` : `momentWeekdaysOffered`), les jours de chacun en `DayChips` sous lui ; `onCommit` après un choix, un jour, une heure quittée), `RoutineRepetitionEditor` passe à `RepetitionEditor` `overlap` : « un jour pris par plusieurs cas a les moments de chacun, dans leur ordre » ; `routineTimes(names)` (« Ouverture », moments et condition, dans cet ordre, pour l'éditeur commun, qui leur passe son `onCommit` ; `limits` : celles de l'ouverture, `opensLimits` ; `settled` : les jours des moments gardés à ceux où tombent les occurrences, `momentsInOpening`, en quittant un champ), `editedCases` (cas de l'éditeur commun : `from` en « Début », un ancien dernier jour `until` passé dans la fin de la règle, `caseUntil`), `fittingOpens`, `withEditedCases` (enregistre `until` à `null` ; les moments tels quels : leurs jours sont réduits à ceux où les occurrences peuvent tomber, `momentsInOpening`, en quittant un champ, `settled`, et à l'application, `appliedRepetition`), `RoutineRepetitionEditor` (première fois, sauf `withStart={false}` depuis le panneau, `RepetitionEditor` en mode règle ou cas, `endFirst` (Début + Fin ; Durée ; Ouverture ; moments ; créneaux ; répétition), `onCommit` transmis, puis « Exceptions » : `PeriodExceptions` des exceptions de sa liste (`exceptions` du brouillon : supprimées, annulées ou à d’autres horaires, un jour ou une période, avec leur motif ; sortes internes `ROUTINE_LIST_KINDS`, changées par `changedRoutineException`, les horaires d’une modifiée par interne `RoutineChangedTimes`, un champ par moment de la règle ou, avec des cas, de chaque cas dû le jour de l’exception (son premier jour pour une période), dans l’ordre des cas (`routineCaseMomentsOn`, `momentsOf`), depuis `exceptionMomentTimes`), avec parmi elles celles écrites par les actions sur ses occurrences (`useRoutineMoveEntries`, rétablies dans le brouillon) et celles de sa parente, en lecture seule, leurs jours pris (celles de sa parente qui la lient seulement, `bindsHeirs`) ; « Supprimer une occurrence » un jour de la règle ou d’un des cas, lus avec ses exceptions) `appliedRepetition` (la répétition enregistrée depuis celle modifiée), `routineRepetitionValue`, `validRepetition` (« Appliquer » refusé hors des limites de la durée et de l'ouverture, `routineRuleLimitError`, ou tant que deux exceptions de sa liste partagent un jour, `exceptionOverlapError`).

### `components/OpensOnInput.tsx`

| Export                                                 | Rôle                                                                                                                                                           |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OpensOnInput({ frequency, value, onChange, onCommit?, error? })` | Champ « Ouverture » : modes selon la fréquence, jour (`MonthDayField` : numéro, ou la case « Le dernier jour du mois précédent » en mensuel, « Le dernier jour du mois » en annuel, `lastLabel`), position, jour de semaine, mois, semaine, « Avant l’échéance » (nombre et unité : jours, semaines, mois) ; `onCommit` après un choix, un nombre une fois quitté. Utilisé par la répétition des routines (`RoutineSchedule.tsx`) et `OpensOnCell`. |

Internes : `NONE`, `modeOptions(frequency)`, `firstValue(mode, frequency)`.

### `components/SlotTimesFields.tsx`

| Export                                       | Rôle                                                                                                                                                     |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SlotTimesFields({ value, onChange, name, onBlur?, sameDay? })` | Un moment : sa plage, `TimeSlotFields` sans durée (`withDuration` faux : début, fin et son jour ; lue par `momentSpan`, écrite avec `minutes`, la longueur de la plage), la case « N’importe quand » (aucune plage ; décochée : 09:00 pendant 30 min), et sa « Durée » (`DurationInput`, le temps qu'il faut pour la faire, champ `duration`), indépendante : changer la fin garde la durée, changer la durée ne change pas la fin ; son erreur (`routineSlotSchema` : « Au moins 1 minute. », « 24 heures maximum. », « La durée dépasse la plage. ») s'affiche dessous une fois un champ quitté. `sameDay` : les heures d'un jour (une occurrence déplacée ou changée seule, sans longueur enregistrée), sans « Durée » ; `onBlur` en quittant un champ. Utilisé par `MomentsEditor` et `RoutineMoveForm`. |

### `components/RoutineMoveForm.tsx`

| Export                                   | Rôle                                                                                                                                                                                           |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RoutineMoveForm({ routineId, date?, onDone })` | Panneau « Reporter ou annuler » : occurrence (30 jours avant à 68 après aujourd’hui, ou autour de `date` quand elle est plus loin, pour lire ses horaires ; d’abord `date`, sinon l’occurrence en cours, `movableOccurrence` ; à son échéance, avec les horaires de ses moments montrés (`routineMomentShown`), « déplacée du … » pour une occurrence gardée à part ; avec dessous quand elle ouvre : `OccurrenceOpening`), nouvelle date (par défaut le lendemain de son échéance), horaires (de ses moments montrés, `routineMomentShown` ; un moment possible aucun jour de l’occurrence et non fait n’a pas de ligne, garde son rang et est envoyé tel quel), liste des exceptions (`ExceptionsList`, `useRoutineMoveEntries` : « 13 novembre 2026 : reportée au ven. 15 nov., autres horaires, à part de celle du jour »…) avec « Rétablir » ; au pied (`FormActions`, toujours visible) « Annuler l'occurrence » (confirmation, à gauche, `danger`), « Fermer » et « Changer l’horaire » / « Avancer » / « Reporter ». |

Internes : `PAST_DAYS`, `NEXT_DAYS`, `Times`, `timesOf(occurrence)`.

### `components/OccurrenceOpening.tsx`

| Export                                             | Rôle |
| -------------------------------------------------- | ---- |
| `OccurrenceOpening({ routine, occurrence, children })` | L’échéance d’une occurrence (`children` : le champ ou la ligne qui la montre) avec dessous, en petit et atténué, quand elle ouvre (`occurrenceOpensWords`) ; sans « Ouverture » (ou sans routine ni occurrence), l’échéance seule. Utilisé par `RoutineMoveForm` et `RoutineOccurrenceForm` (agenda). |

### `components/DoneToggle.tsx`

| Export                                                   | Rôle                                                                                                                                                                                |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RoutineDoneToggles({ routine, dateLabel?, disabled? })` | Bouton(s) d'état « Faite » / « À faire » de l'occurrence en cours : les boutons choisis par `routineTickButtons` : un `RoutineTickButton` seul, ou un par moment possible dans l'occurrence (un moment d'autres jours de la semaine n'en a pas ; chacun à son rang et avec son propre état, un seul restant coche le sien ; facultatif en pointillés), aucun quand aucun moment n'est possible dans l'occurrence, sur l'occurrence affichée (`date` : `currentDate`, le jour qui l'identifie : de deux dues le même jour, celle montrée est cochée, décochée et rétablie par « Annuler »), proposé à l'heure prévue de son échéance (`currentDueDate`) une fois passée ; rien pour une routine qui a des sous-routines (`hasSubRoutines`). Utilisé par `RoutinesPanel` (cellule « Libellé »), `RoutineForm` (en-tête) et `features/home/components/LifeCards.tsx`. |

### `components/RoutineTick.tsx`

| Export | Rôle |
| ------ | ---- |
| `DoneAtForm({ initial, submitLabel, change?, description?, loading?, disabled?, inPopover?, onCancel, onSubmit })` | Formulaire « Faite le » d'un moment, le même partout : jour (pas après aujourd'hui) et heure dans un seul `DateTimeField`, une heure à venir refusée (« Cette heure n’est pas encore passée. »), Entrée valide (dans le champ aussi), « Annuler » (`onCancel`) et son bouton (`submitLabel`, coche ou horloge avec `change`) focalisé d'abord (`FormActions` : au pied du panneau, toujours visible ; dans le popover, `inPopover`, à côté du champ, hors de tout pied de panneau : `InDialogContext` à faux, et le sélecteur s'ouvre dans le popover). Envoie l'instant (ISO). Utilisé par `RoutineTickButton` et `RoutineTickPanel`. |
| `RoutineTickButton({ tick, label, hint?, done, doneAt, target, day?, optional?, disabled?, size? })` | Bouton d'état d'un moment d'une occurrence (`StateButton` avec `ROUTINE_DONE_STATES` : rond gris vide, rond vert coché) : à faire, un clic ouvre `DoneAtForm` dans un popover (« Cocher comme faite », « Annuler » ; aide « L’heure prévue si elle est passée, sinon maintenant. », `routineTickPrefill` de `target`, sur `day` quand il est donné : le jour passé de « Ma journée » d'où il est coché), Échap le ferme sans cocher (`closeOnEscape` coupé, interne `escapeOwn` : pas quand Échap ferme le calendrier du sélecteur ouvert dedans) ; fait, un clic le décoche aussitôt, et une horloge à côté (« Changer l’heure de réalisation », infobulle « … (faite le 5 nov. à 08:12) », sa place gardée, invisible, tant qu'il est à faire) ouvre le même formulaire à l'heure où il a été fait (« Changer l’heure »). Écritures par `useRoutineTick`. Utilisé par `RoutineDoneToggles`, `RoutineOccurrenceTick` (agenda : panneau et aperçu d’une occurrence) et les lignes de « Ma journée » (`MyDayRowView`, avec `day` un jour passé). Garde-fou eslint : pas d'autre `StateButton` avec `ROUTINE_DONE_STATES`. |
| `RoutineTickPanel({ tick, target, doneAt, onDone })` | « Faite le » dans le panneau latéral, là où aucun bouton d'état ne le montre : `DoneAtForm` proposé comme sur le bouton, « Annuler » et « Cocher comme faite » (« Changer l’heure » s'il est déjà fait), par `useRoutineTick`. Ouvert par `openRoutineTick`. |
| `BulkTickForm({ onSubmit, onCancel })` | « Faites le » des routines cochées ensemble : un jour seulement (`DateField`, aujourd'hui par défaut, pas après), aide sur l'heure donnée à chaque moment, « Annuler » et « Cocher » (`FormActions`, au pied du panneau), Entrée valide. Utilisé par `useRoutineRowsActions().done`. |

Internes : `escapeOwn`, `keepEscape` (Échap dans le popover le ferme sans fermer aussi le panneau latéral dessous : `data-mantine-stop-propagation` sur ce qui y prend le focus).

### `components/RoutineBulkBar.tsx`

| Export                         | Rôle                                                                                                                                                                                                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `useRoutineRowsActions()`      | Actions d'une ou plusieurs routines : `done` (sans les routines qui ont des sous-routines, `hasSubRoutines` : jamais cochées ; cocher : `BulkTickForm` dans le panneau latéral, puis `bulkDone` avec `doneOn` ; décocher en un clic ; sur les occurrences montrées, `dates` : `currentDate` des routines commencées, encore à faire pour cocher, faites pour décocher ; interne `doneSwitch(doneOn)` sur `switchRowsAction`, toast « N routines cochées. » avec « Annuler » sur les mêmes ; décochées, « Annuler » recoche chaque moment à son heure d'avant, `ticks` ; le panneau de « Cocher » a `closeOnChange` : il se ferme quand la sélection change), `postpone`, `inheritance` (« Héritage… » des sous-routines, `inheritanceRowsAction` sur `ROUTINE_INHERITANCE_OPTIONS`, `bulkUpdate` avec `inheritFields` / `clearFields`, « Annuler » par `restore`), `duplicate` (`duplicateRowsAction` : enregistrée tout de suite, au même libellé, avec sous-routines, `outermost` ; liens hors de l'arborescence laissés de côté par l'API, `copyOf` ; la copie d'une seule routine s'ouvre, `cachedItem`), `archive`, `remove` (ouvre `DeleteRoutinesDialog` dans une fenêtre ; une fois supprimées, les panneaux ouverts sur elles se ferment, `closeRoutinePanels`). Les archivées sont exclues sauf pour archiver / supprimer. |
| `useRoutineSelectionActions()` | Liste de ces actions pour la barre de sélection.                                                                                                                                                                                                             |

Interne : `RoutineRowsActions`.

### `components/DeleteRoutinesDialog.tsx`

| Export                                            | Rôle                                                                                                                                                                                                                           |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DeleteRoutinesDialog({ routines, all, onDone })` | Confirmation de la suppression de routines, comme celle des tâches (`DestructiveRisks`, `CascadeChoice`, `DestructiveActions`) : avec des sous-routines non supprimées avec elles, les conserver (remontées) ou les supprimer ; les temps sans projet supprimés avec elles (`LostOnDeleteRisk`, selon le choix). |

### `components/routine-cells.tsx`

Cellules éditables du tableau (toutes passent par `useRoutineCellEdit`, donc par la sélection).

| Export                     | Rôle                                                                                                                                         |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `RoutineLabelCell`         | Libellé : clic ouvre le formulaire, double-clic renomme.                                                                                     |
| `CategoriesCell`           | Catégories (chemins, avatars), ajouts / retraits en masse.                                                                                   |
| `RoutineLabelChipCell`     | `column` `priority` ou `type` : pastille choisie sur place (`ChipChoiceCell`) parmi les listes des tâches (`items`) ; re-choisir la valeur la vide ; sur une sélection, `priorityId` / `typeId` donnés à toutes. |
| `AssigneesCell`            | Assignés (contributeurs du ou des projets).                                                                                                  |
| `RoutineLinksCell`         | `kind` `requires` (« Dépend de », icône faite / non faite) ou `related` (« Relative à ») : routines de son arborescence (`linkableRoutine`). Sur une sélection, les deux passent par une modification en masse (`addRequiredIds` / `removeRequiredIds`, `addRelatedIds` / `removeRelatedIds`) avec « Annuler ». |
| `ProjectCell`              | Projet.                                                                                                                                      |
| `RepetitionText`           | Répétition en clair (`routineRepetitionWords` : un cas par ligne, `StackedLines` ; ou règle et condition), sous le libellé et dans la colonne « Répétition ».                                         |
| `RepetitionCell`           | Bouton ouvrant `RoutineRepetitionModal` (contenu : `StateCell`, ou l'avancement d'une routine parente).                                                                             |
| `RoutineBeneficiariesCell` | Bénéficiaires (`beneficiariesDiff`).                                                                                                         |

Internes : `CellProps`, `LABEL_FIELDS`.

### `components/extra-cells.tsx`

| Export              | Rôle                                                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `ParentRoutineCell` | Parente choisie sur place.                                                                                            |
| `SubRoutinesCell`   | Sous-routines actives et « Ajouter une sous-routine ».                                                                |
| `TimeOfDayCell`     | « À partir de » / « Avant », seulement pour une routine à un seul moment propre ; sinon `timeOfDayText`.                                      |
| `RoutineLocationCell` | Lieu : `LocationCell` (features/geo) sur la sélection du tableau (`useRoutineCellEdit`).                           |
| `TravelCell`        | Trajet aller / retour.                                                                                                |
| `RemindersCell`     | Rappels (badge cloche, `RemindersSelect` aux quatre repères `ROUTINE_REMINDER_ANCHORS`, une ligne par rappel, bulle de 480 px ; types selon `routineHasHoursOf` de `lib/routine-hours.ts`), différence appliquée à chaque routine sélectionnée. |
| `OpensOnCell`       | « Ouverture » (pas pour une routine à cas) ; en masse, seulement aux routines dont la fréquence convient.           |
| `BlocksCell`        | Routines qui attendent celle-ci (`blockedRoutineIds`, de son arborescence, `linkableRoutine`) ; dépendances des autres routines écrites par `useSetBlockedRoutines` (chaque routine de la sélection). |

`hasOwnTimes`, `timeOfDayText`, `momentRow` et `momentsWithoutHours` viennent de `lib/routine-format.ts`.

### `components/routine-table-cells.tsx`

| Export                                                | Rôle                                                                                      |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `StateCell({ routine, doable })`               | Badge d'état (« Fait », « Depuis … », date à venir, ou `DueBadge` : la prochaine chose à faire, « Jusqu’à 06:00 » pendant la fin d'une nuit, `runningUntil`) et flèche d'exception ; due quand ses créneaux ou ses assignés ne le permettent pas maintenant (`doable` faux), `DueBadge` en gris, jamais la date de la prochaine occurrence. |
| `ChronoCell({ routine, running })`                    | `RoutineTimerToggle` et temps passé (ou le chrono en cours qui porte sur la routine, `routineTimer` ; `running` : les chronos en cours). |
| `RoutineTimerToggle({ routine, mine })`               | « Démarrer le chrono » d’une routine (`TimerToggle` sur `routineIds: [id]`), ou l’arrêt de celui qui tourne dessus (`mine`) ; archivée, aucun départ. Utilisé par `ChronoCell` et les lignes de « Ma journée ». |
| `AddRoutineRow({ categoryId, projectId, groupName })` | Ligne d'ajout : routine quotidienne dès aujourd'hui.                                      |

Interne : `DueBadge({ routine, busy? })` (« D'ici … » pendant l'« Ouverture », « Jusqu’à … » (`runningUntil`), « Après 14:00 » pour un moment du jour manqué d'une occurrence qui finit le jour de son échéance (`momentsAtHour`), devant le badge du moment suivant, « Partir maintenant », « Aujourd'hui 19:00–21:00 » (fenêtre du prochain moment, `windowOf`) ; `busy` (ses créneaux ou ses assignés ne le permettent pas maintenant) : gris, sans « Partir maintenant » ; à l'heure de Paris par `parisParts`, rafraîchi chaque minute).

### `components/RoutineSettings.tsx`

| Export              | Rôle                                                                                                                       |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `RoutineSettings()` | Paramètres des routines : `CategoriesSettings` des catégories utilisables pour les routines (`usage` `ROUTINES`, nombre de routines de chacune), puis `PriorityTypeSettings` (priorités et types, communs avec les tâches), puis en dernier `ColumnDefaults` du tableau `routines` (colonnes `useRoutineColumns`). Utilisé par `RoutinesPage` (dans `PageSettings` « Paramètres des routines ») et l’onglet « Routines » des paramètres d’un projet. |

### `components/Routines.module.css`

Classes `table` (taille de police), `row` (survol, lignes `data-done` / `data-archived` estompées, libellé barré si fait), `nowrap`.

### `components/same-day.tsx`

- `askSameDay(day)` : question « Deux occurrences le même jour » (`askChoice`) : « Garder les deux » (`KEEP_BOTH`), « Fusionner » (`MERGE`), « Annuler » (`null`).
- `withSameDayChoice(run)` : lance un déplacement d'occurrence sans réponse (`run()`) ; si l'API répond `CONFIRMATION_REQUIRED` avec `lost.merge` (le jour), pose `askSameDay` puis relance avec la réponse (`run(choice)`) ; « Annuler » : `ActionDeclined` ; les autres refus passent. Utilisé par `moveOccurrence` et `changeOccurrence`.

### `components/open-routine-form.tsx`

| Export                    | Rôle                                                                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `routinePatch(changes, saved)` (`lib/routine-patch.ts`) | Patch d’une routine depuis les champs de son panneau changés : ceux-là seuls ; sa liste héritée changée par « Rétablir l’héritage » devient `inherit` (les valeurs de la parente données avec, laissées à l’API), par « Vider » `clear` (ses valeurs vides laissées à l’API) ; un champ retiré de la liste sans ses valeurs (sortie de toute parente) laissé à l’API ; une description vide devient aucune ; une répétition changée retire son « Ouverture » quand elle ne lui va plus ; des moments donnés sans leurs premières heures. Types `RoutinePanelChanges`, `PatchedRoutine`. Même fichier : `routineTouchedKeys(input)` (requêtes qu’un patch recharge en plus des routines écrites depuis sa réponse : aucune pour ses propres champs, rendus hérités ou vidés compris — libellé, description, liens, lieu, catégories, priorité, type, assignés, bénéficiaires, rappels, temps morts, documents, « Dépend de » ; ses autres champs, son « quand » et ses exceptions, les routines (leurs occurrences) ; son projet ou sa parente, les tâches aussi). Utilisés par `RoutineForm` et `patch`. |
| `writeRoutines(queryClient, saved)` | Écrit des routines enregistrées dans les données des routines (`routineRow` : leurs champs hérités avec les valeurs qu’elles suivent). Réponse de `patch`. |
| `openRoutineForm(props?)` | Ouvre `RoutineForm` dans le panneau latéral (`lg` ; une routine existante : un panneau par routine, d’identifiant `routine-<id>` interne `routinePanelId`, rouvert il se remplace) avec le titre adapté (« Routine » pour une routine existante, « Nouvelle routine », « Nouvelle sous-routine de « … » »). Utilisé aussi par `features/calendar/components/CalendarEditForms.tsx`. |
| `openRoutineTick(routine, slot)` (`components/open-routine-tick.tsx`) | Ouvre `RoutineTickPanel` dans le panneau latéral pour un moment de l'occurrence en cours (`currentDate`, proposé sur `currentDueDate` et les heures du moment ; titre : la routine, « , 7:00–9:00 » avec plusieurs moments possibles dans l'occurrence, `possibleSlots`). Utilisé par `AlarmCenter` (« Marquer comme faite » d'un rappel qui sonne, et remontré : interne `tickLatest`, la routine relue au clic). |
| `closeRoutinePanels(ids)` | Ferme les panneaux ouverts sur des routines qui n’existent plus (supprimées, transformées en tâche), d’où que vienne l’action (ligne, panneau, sélection). Utilisé par `useRoutineRowsActions().remove` et `useConvertActivity().toTask`. |
| `addSubRoutineEntry(routine)` | Entrée « Ajouter une sous-routine » des menus d’une routine (`useRoutineOccurrenceMenu` : sa ligne, une liste d’un jour ; son panneau) : le formulaire d’une nouvelle sous-routine d’elle (`openRoutineForm`). |

### `components/confirm-cancel.tsx`

`confirmCancelOccurrence(due, run, done?)` : confirmation de « Annuler » sur une occurrence, la même partout (« Reporter ou annuler », agenda) : « Annuler cette occurrence ? », « L’occurrence du … n’aura pas lieu : elle reste affichée, barrée, avec ses commentaires ; c’est une exception, les autres occurrences ne changent pas. Elle se rétablit depuis la liste des exceptions ou l’agenda. », « Annuler l’occurrence » puis « Annuler » (réversible : sans « Cette action est irréversible. »).

### `components/conversion-loss.tsx`

| Export                              | Rôle                                                                                                                                                                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ConversionDirection`               | `'TASK_TO_ROUTINE' \| 'ROUTINE_TO_TASK'`.                                                                                                                                                                                  |
| `conversionDialog(direction, lost)` | Confirmation destructive d'une transformation (`LossDialog` de `withLossConfirmation`) : ce qui se passe, puis « Elle perd : » et la liste (`RiskList`) de l'extension `lost` (`ConversionLoss`) dans l'ordre de `CONVERSION_LOSSES`, avec les nombres (`countWith`). Internes : `LOSS_TEXT`, `DIRECTIONS`. |

### `components/open-routine-move.tsx`

| Export                     | Rôle                                                     |
| -------------------------- | -------------------------------------------------------- |
| `openRoutineMove(routine, date?)` | Ouvre `RoutineMoveForm` (« Reporter ou annuler « … » »), sur l’occurrence `date` (le jour qui l’identifie), sinon l’occurrence en cours. |

## `hooks/`

### `hooks/use-routine-day-count.ts`

- `RoutineDayCount` (interface) : moments affichés ce jour-là (`shown`), faits ce jour-là (`done`), chargement.
- `useRoutineDayCount(day)` : les moments des routines d'un jour (`useRoutineOccurrences` du jour avec `doneInPeriod`), ceux que « Ma journée » liste (`routineDayEntries` partagé : un moment fait le jour où il a été coché, à l'heure de Paris ; un moment pas encore fait chaque jour de son ouverture jusqu'à son échéance ; aujourd'hui ceux des routines en retard dans les heures que `itemWindowsOn` permet, `useSlotRules().slotsOn` ; ni routines archivées ni parentes), sans ses filtres, ceux des occurrences annulées écartés, et combien sont faits. Utilisé par `RoutinesNavBadge` (barre latérale, aujourd’hui).

### `hooks/use-routine-group-states.ts`

- `useRoutineGroupStates(day)` : état d'un jour de chaque routine parente présente ce jour-là (`routineGroupStatesOn` partagé, sur `useRoutinesData` et `useRoutineOccurrences` du jour avec `doneInPeriod`). Utilisé par `useRoutineColumns` (aujourd'hui).

### `hooks/use-routine-tick.ts`

- `RoutineTickRef` (interface) : routine (`id`), jour qui identifie l'occurrence (`date`, `null` : l'occurrence en cours telle que l'API la lit), moment (`slot`).
- `useRoutineTick()` : `tick(ref, doneAt, previous, onDone?)` coche à une heure, ou change l'heure d'un moment déjà fait (`previous`) ; `untick(ref, previous, onDone?)` décoche ; `pending`. Chacun par `setRoutineDone` (`setDone`), avec un toast « Routine cochée. », « Heure de réalisation changée. » ou « Routine décochée. » et son « Annuler » (remis comme avant : décoché, ou coché à son heure d'avant ; sur le jour rendu par l'API quand `date` est `null`). Suivi par la promesse de la mutation (`mutateAsync`), pas par des callbacks de l'appel : le toast et son « Annuler », ou l'erreur, viennent même quand le bouton a disparu (une ligne que la coche sort d'une vue, un popover ou un panneau fermé). Interne : `write`. Utilisé par `RoutineTickButton` et `RoutineTickPanel`. Garde-fou eslint : pas d'appel à `setDone.mutate` / `mutateAsync` ailleurs, sans exception (« Marquer comme faite » d'un rappel passe par `openRoutineTick`).

### `hooks/use-routine-columns.ts`

| Export | Rôle |
| ------ | ---- |
| `RoutineColumns` (interface) | `columns`, `byId`, `doable(routine)`. |
| `useRoutineColumns(routines, categories, today)` | Colonnes du tableau des routines (`routineColumns`) avec ce qui leur manque : règles des créneaux (`useSlotRules`, `routineDoable`), créneaux et types (`useSlotChoices`), commentaires (`useCommentCounts`, sans les routines en création), bénéficiaires, état d’aujourd’hui des routines parentes (`useRoutineGroupStates`, rendu en `groupStates` ; la colonne d’état lit une parente « fait » quand toutes ses sous-routines qui comptent aujourd’hui le sont, « à faire » sinon, « à venir » sans sous-routine qui compte : jamais en retard) ; aucune colonne sans contexte des tâches. Utilisé par `RoutinesPanel`, `RoutineSettings` (colonnes des nouvelles vues) et la carte « Routines » de l’accueil. |

### `hooks/use-routine-exceptions.ts`

| Export | Rôle |
| ------ | ---- |
| `useParentRoutineLink(routine)` | Lien d’une sous-routine vers sa parente chargée : « Modifier dans la routine parente » (`parentExceptionAction`), son libellé, l’ouverture de son panneau (`openRoutineForm`) ; sur les exceptions de la parente qui la lient. |
| `useRoutineMoveEntries(routine, draft?)` | Exceptions d’une routine qui sont des déplacements (`occurrenceChangesOf` : un jour ou une période), pour `ExceptionsList` : celles de sa parente (elle en hérite) en lecture seule, « (exception héritée) » (`inheritedExceptionLine`) ; chacune des siennes rétablie par « Rétablir » (`removeException` : l’occurrence revient à son jour et ses horaires ; une période entière, `to`), aussitôt (`RoutineMoveForm`), ou dans le brouillon de la modale (`draft` : `DraftRestoredExceptions`, `restored` et `onRestore` par leur clé, `exceptionKey` ; cachée dans la modale, retirée avec l’enregistrement de la répétition, gardée à « Annuler » ; `RoutineRepetitionEditor`, où celles de sa liste, `writtenFromList`, sont changées dans la liste elle-même et ne sont pas données ici). |
| `DraftRestoredExceptions` (interface) | `restored` (jours de la règle des déplacements rétablis), `onRestore(from)`. |

### `hooks/use-routine-move.ts`

| Export                 | Rôle                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `useRoutineMove()`     | `(routine, to, date?, onDone?, times?, dueDate?, ruleDueDate?)` (l’« Annuler » du toast revient au jour d’échéance de la règle, `ruleDueDate` ou `ruleDueDayOf`, jamais à l’échéance réelle) : déplace une occurrence (par défaut `movableOccurrence` ; `date` : le jour qui l’identifie ; `dueDate` : son échéance quand elle est connue, une occurrence lue de l’API, sinon `dueDayOf`, qui ne la sait que pour l’occurrence en cours ou suivante) avec toast et « Annuler » (mouvement inverse, depuis le jour qui l’identifie ensuite, rendu par l’API ; à part de nouveau si elle l’était ; fusionnée : `removeException` avec `undo`, elle revient avec son exception d’avant la fusion). |
| `usePostponeRoutine()` | `(routine, occurrence?)` : reporte au lendemain de son échéance réelle l’occurrence donnée (`date`, `dueDate`, aussi donnée au toast et à « Annuler »), sinon l’occurrence en cours. Utilisé par le menu (`useRoutineOccurrenceMenu`), la barre de sélection et `LifeCards` (seulement s’il y a une occurrence à reporter, `movableOccurrence`).                                                   |

Interne : `MovedTimes`.

### `hooks/use-cancel-occurrence.ts`

| Export | Rôle |
| ------ | ---- |
| `CancelledOccurrence` (interface) | `routineId`, `date` (le jour qui l’identifie), `dueDate`, `movedFrom`. |
| `useCancelOccurrence()` | `{ cancel, restore }` : « Annuler » une occurrence, confirmé (`confirmCancelOccurrence` ; `cancel(occurrence, onConfirmed?)` : `onConfirmed` appelé une fois confirmé, ferme le panneau d’où il est demandé), `deleteOccurrence` `THIS`, toast « Occurrence du … annulée. » avec « Annuler » (`removeException` avec ses commentaires et `undo`) ; « Rétablir » une annulée telle qu’elle était avant (`removeException` avec `undo`, toast « Occurrence du … rétablie. »). Utilisé par l’agenda (`useCalendarEdits`) et `useRoutineOccurrenceMenu`. |

### `hooks/use-routine-occurrence-menu.tsx`

| Export | Rôle |
| ------ | ---- |
| `useRoutineOccurrenceMenu()` | `(routine, occurrence?) => { primary, items }` (`occurrence` `null` : aucune ce jour-là, pas de report ; une occurrence liée par une exception de la parente, `occurrenceBoundByParent` : « Modifier dans la routine parente » à la place de ses changements) : actions d’une routine pour une de ses occurrences, les mêmes dans sa ligne du tableau et dans une liste d’un jour (pour `RowActions`) : « Modifier » (`openRoutineForm`, sur l’occurrence donnée : `occurrenceDate`), puis dans le menu « Ajouter une sous-routine » (`addSubRoutineEntry`), « Reporter au lendemain » (`usePostponeRoutine`) « Reporter, changer l’horaire ou annuler… » (`openRoutineMove` sur cette occurrence) et « Annuler » (`occurrenceEntry`, `useCancelOccurrence`) tant qu’elle peut bouger (ni annulée, ni archivée, aucun moment fait ; sans occurrence : `movableOccurrence`), « Dupliquer », « Héritage… » (une sous-routine), « Transformer en tâche » (`useConvertActivity`), une occurrence donnée annulée : « Rétablir » ; « Archiver » / « Restaurer », « Supprimer la routine » (`useRoutineRowsActions`), puis « Lancer » ses temps morts (`useCountdownMenuEntries`, `routineCountdownItem` de cette occurrence). Archivée : « Restaurer », « Supprimer la routine ». Sans occurrence : l’occurrence en cours (la suivante une fois cochée). Utilisé par `RoutinesPanel` et les lignes de « Ma journée » (`MyDayRowView`, avec `RowActions`). |
| `RoutineMenuOccurrence` (type) | Ce que le menu lit d’une occurrence : `date`, `dueDate`, `cancelled`, `archived`, `slots`. |
| `RoutineRowMenu` (interface) | `{ primary, items }` : action principale et entrées du menu. |

Interne : `movable(occurrence)`.

### `hooks/use-routine-blocks.ts`

| Export                            | Rôle                                                                                                                                                                                                                                       |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `useSetBlockedRoutines(routines)` | `(blocked, next, blockers)` : change le « Bloque » de routines : les routines ajoutées dépendent ensuite de chaque routine de `blockers`, les retirées plus ; `patch` de leur `requiredIds` (contrôles de l’API, erreur en toast). Utilisé par `RoutineForm` et `BlocksCell`. |
| `useSetSubRoutines()` | `(parentId, children, next)` : change les « Sous-routines » d’une routine, comme « Bloque » : les routines ajoutées passent sous elle, celles retirées sortent de toute parente ; écrit dans la parente de ces routines par `bulkUpdate` (`parentId`), une requête pour celles ajoutées puis une pour celles retirées : une confirmation des pertes pour chaque ensemble. Utilisé par `RoutineForm`. |

### `hooks/use-convert-activity.tsx`

| Export                 | Rôle                                                                                                                                                                                                                                                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useConvertActivity()` | Entrées « Transformer en routine » (`toRoutine(task, hasChildren)`) et « Transformer en tâche » (`toTask(routine, hasChildren)`) des menus « … » : désactivées avec sous-éléments (infobulle) ; confirmation par la mutation (`convertTask` / `convertToTask`) ; ensuite toast, panneau encore ouvert sur l'ancien élément fermé, qu'il vienne de sa ligne ou de son panneau (`?task=` retiré, ou `closeRoutinePanels`), panneau du nouveau ouvert (`fetchRoutine` puis `openRoutineForm` ; tâches rechargées puis `useTaskLink().open`). Utilisé par `useTaskActions().menu`, `useRoutineOccurrenceMenu` et `RoutineForm`. |

### `hooks/use-routine-cell-edit.ts`

| Export                                    | Rôle                                                                                                                                                                                                                         |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useRoutineCellEdit(routine, column)`     | `{ apply, count, targets }` : applique une édition à la routine ou à la sélection (une requête en masse avec annulation). Les colonnes « Échéance » et « Répétition » partagent la sélection, de même que les deux horaires. |

Internes : `TABLE_COLUMNS`, `useBulkRoutineChanges` (instantané avant, toast « Annuler » via `restore`, suivi de `removedLinksNote`). Une édition sur place qui retire des liens (changement d'arborescence) le dit : « Routine déplacée. 2 liens retirés. ».

## `lib/`

### `lib/routine-tick-buttons.ts`

| Export | Rôle |
| ------ | ---- |
| `routineTickButtons(routine)`, `RoutineTickButtonChoice` | Boutons d'état de l'occurrence en cours : un par moment possible dans l'occurrence (`possibleSlots`), chacun avec son rang (`index`, le numéro de sa coche), son propre état (`done`, `doneAt`), `optional` et son moment (`slot`) ; aucun quand l'occurrence a des moments mais qu'aucun n'y est possible ; pas encore commencée ou sans moments : un seul, au rang 0, avec l'état de la routine. Utilisé par `RoutineDoneToggles`. |

### `lib/routine-hours.ts`

`RoutineHoursFields` (type) et `routineHasHoursOf(routine)` : `routineHasHours` sur les champs d’une routine tels que GraphQL les donne (heures, moments, condition, cas) ; sans heure, ses rappels ne sont qu’à une heure du jour. Utilisé par `RemindersCell` (routines) et `ReminderItemPanel` (alarmes).

### `lib/skipped-repetition.ts`

`routineFollowingOffered(routine, day)` : « Celle-ci et les suivantes » proposé pour une occurrence d’une routine (sa règle effective, ou l’un de ses cas, lus avec ses exceptions, en a une avant, depuis la première fois, et une après : `anyOccurrenceBefore`, `anyOccurrenceAfter` ; jamais sur la première ni la dernière).

`skippedRepetition(routine, day)` : exceptions d’une routine avec une occurrence supprimée de plus le jour de sa règle (« Supprimer » « Cette occurrence » dans l’agenda ; pour sa règle, ou pour chaque cas qui tombe ce jour-là), à la place de ce que ce jour avait (un jour d’une période mis à part d’elle, `withDayApart`) : les exceptions de sa liste (`listedOf`) dans `exceptions`, à envoyer par `patch` (héritant des exceptions de sa parente, elles s’y ajoutent ; l’API retire ce que ce jour avait d’autre).

### `lib/routine-inheritance.ts`

Héritage des sous-routines à l’écran (règles : [Héritage](../../../business-rules/activities/routines.md#héritage)).

| Export | Rôle |
| --- | --- |
| `routineRow(routine)` | Routine telle que les écrans la lisent : chaque champ hérité avec la valeur suivie (`inheritedRow` sur `ROUTINE_INHERITED_COLUMNS`), sauf ses exceptions : `exceptions` garde les siennes (elles s’ajoutent à celles qu’elle hérite ; celles qu’elle suit : `routineExceptionsOf`) ; ses horaires ceux de son premier moment. Ses occurrences sont celles que l’API calcule, sur le même « quand » suivi. |
| `ROUTINE_FIELD_LABELS` | Nom de chaque champ hérité. |
| `ROUTINE_INHERITANCE_OPTIONS` | Champs de « Héritage… » : tous les champs hérités (projet, catégories, priorité, assignés, bénéficiaires, lieu, créneaux, « Ouverture », première fois, répétition, cas, moments, exceptions) ; « Vider » sauf pour la première fois et la répétition. |
| `ROUTINE_REPETITION_KEYS` | Clés du formulaire que « Répétition et moments » change dans le panneau (`recurrence`, `cases`, `slotCondition`, `moments`, `opensOn`), enregistrées ensemble à son `onCommit`. |
| `ROUTINE_CELL_FIELDS` | Champ hérité de chaque colonne du tableau. |
| `ROUTINE_HEIRS_MENTION`, `routineHeirsFields(routine, routines)` | « Hérité par ses sous-routines » ; les champs du « quand » (`ROUTINE_WHEN_FIELDS` et la condition) qu'au moins une sous-routine non archivée hérite, marqués dans les cellules d'une parente (`HeirsMark`) ; un champ qu'aucune n'hérite ne l'est pas. Interne : `HEIRS_FIELDS`. |
| `routineParentName(routine, byId)` | « « Libellé » », nom de la parente dans les mentions. |

### `lib/routine-format.ts`

| Export                                                 | Rôle                                                                                                                                                                                      |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `routineColor(routine, categoryById, projectById)` | Couleur d’une routine (elle n’en a pas de propre), la même dans l’agenda et « Ma journée » : sa première catégorie qui a une couleur, sinon son projet ; `null` sans (l’appelant prend un gris neutre). Utilisé par `CalendarPage`, `useMyDay`. Testé par `apps/web/test/routine-color.test.ts`. |
| `DAILY`                                                | Règle « tous les jours » d'une nouvelle routine (`DAILY_RECURRENCE` partagée).                                                                                                            |
| `ruleOf(routine)`                                      | Règle enregistrée, `null` si invalide.                                                                                                                                                    |
| `hasOwnTimes(routine)` | Heures propres à montrer et changer (« À partir de », « Avant ») : une seule règle d'au plus un moment, ni cas ni condition de créneaux. Utilisé par `TimeOfDayCell`, les modifications en masse des heures et de l'« Ouverture ». |
| `momentRow(routine, moment)` | La routine telle qu'un de ses moments la montre (son encart dans l'agenda) : ses heures sont celles du moment. Utilisé par `CalendarPage`. |
| `momentsWithoutHours(routine)` | Aucun moment de la routine n’a d’heures propres (« N’importe quand » : ceux de sa règle et de ses cas, tels qu’elle les suit, `routineRow`, `momentSpan` nul) : ses heures d’un jour ne viennent que de sa condition de créneaux. Testé (`apps/web/test/routine-times.test.ts`). Utilisé par `useMyDay` (ses moments placés dans les zones libres), `dayBlockRoutines` (de même dans l’agenda). |
| `timeOfDayText(routine, field)` | « À partir de » / « Avant » en mots : son heure ; sans heures propres, pourquoi (« Selon les créneaux », « Selon les cas », « Plusieurs moments ») ; la ligne d'un moment (`momentRow`), celle du moment. Utilisé par `TimeOfDayCell` et les colonnes (export, encarts). |
| `isDone(routine)`                                      | Occurrence en cours faite ; jamais pour une routine qui a des sous-routines (ses coches d'avant ne sont pas lues).                                                                                                                                                                |
| `currentRoutineState(routine, now?)`                  | État maintenant (`routineStateAt` sur `currentLateFrom` : en retard à l'heure) ; due, `due` même quand ses créneaux ou ses assignés ne le permettent pas à cet instant (la colonne « Faisable maintenant » le dit) ; toujours `upcoming` pour une routine qui a des sous-routines (jamais à faire ni en retard). Utilisé aussi par `LifeCards` (dont son badge « En retard »). Garde eslint : `currentDueDate` comparé à `today` refusé. |
| `runningUntil(routine, today, now?)` | Jusqu'à quand l'occurrence en cours court encore une fois son échéance passée : « 06:00 » (la fin d'une nuit, aujourd'hui), « sam. 30 nov. 12:00 » (un autre jour) ; null le jour de son échéance, avant, ou en retard. Utilisé par `DueBadge`, après « D’ici … ». |
| `routineTreeOptions(routines, offered?, label?)`       | Options d'un select en arbre (non proposées grisées). Utilisé aussi par `features/time`.                                                                                                  |
| `routinePath(routine, byId)`                           | « Linge › Étendre ».                                                                                                                                                                      |
| `waitingFor(routine, byId)`                            | Routines requises encore à faire (pas une routine qui a des sous-routines, jamais cochée).                                                                                                                                                         |
| `blockedRoutineIds(routines, id)`                      | « Bloque » d'une routine : les routines qui dépendent d'elle. Utilisé par `RoutineForm`, `BlocksCell` et les colonnes (`routine-columns`).                                                |
| `linkableRoutine(context, projectId, selfId, linked?)` | Routines proposées pour un lien (« Dépend de », « Bloque », « Relative à ») : pas elle-même, non archivées, de son arborescence de projets (`inProjectTree`) ; celles déjà liées restent. |
| `routineCellState(routine, doable, now?)` | Ce que montre la cellule « Échéance » : l'état (`currentRoutineState`) et, due, `busy` quand ses créneaux ou ses assignés ne la permettent pas à cet instant (grisée, la prochaine chose à faire quand même). Utilisé par `StateCell`. |
| `exceptionMomentTimes(times, moments)` | Horaires qu'une exception « modifiée » montre, un par moment de son jour : ceux qu'elle change, les autres les leurs (une exception n'enregistre rien après le dernier changé) ; sans moment, un, n'importe quand. Utilisé par `RoutineSchedule` (`changedRoutineException`, `RoutineChangedTimes`). |
| `momentsAtHour(routine, now?)` | Moments de l'occurrence en cours à un instant (maintenant par défaut, heure de Paris), lus seulement pour une occurrence due ce jour-là (aucun sinon : due plus tard, en retard depuis un jour d'avant, aucune en cours, ses `slots` étant alors ceux d'un autre jour) : parmi les moments obligatoires non cochés, possibles (`possibleSlots`), avec des fenêtres ce jour-là, `missedAfter` (fin du premier dont toutes les fenêtres sont finies : « Après 14:00 ») et `next` (fenêtre du prochain à faire : celui qui court, sinon le premier à s'ouvrir). Une fenêtre sans fin (minuit) n'est jamais finie ce jour-là. Utilisé par `DueBadge` et `windowOf`. |
| `windowOf(routine, now?)`                              | Fenêtre du prochain moment à faire à cet instant (maintenant par défaut, `momentsAtHour`), sinon `{ fromTime: windowFrom, dueTime: windowTo }`. Utilisé par `DueBadge` et `LifeCards` (tri, ligne). |
| `scheduleOf(routine, now?)`                            | Départ / retour (`routineSchedule`) depuis `windowOf`.                                                                                                                                    |
| `windowText(window)`                                   | Réexporté de `@ordo/shared` (aussi les sonneries poussées) : « 8:20–8:30 », « avant 8:30 », « dès 16:30 », fenêtres jointes par « ou ». Utilisé aussi par l'accueil.                                                                    |
| `doneAtText(doneAt)`                                   | « faite le 5 nov. à 08:12 » : quand un moment a été fait. Utilisé par `RoutineTickButton` et `RoutineOccurrenceTick` (agenda). |
| `doneAtParts(doneAt)`                                  | Jour et heure de Paris où un moment a été fait (`RoutineDoneAt`), ce que « Faite le » montre pour en changer l'heure. Utilisé par `RoutineTickButton` et `RoutineTickPanel`. |
| `describeRoutineCase(item, start)`                     | Cas en clair.                                                                                                                                                                             |
| `routineExceptionsOf(routine)` | Exceptions qu'elle suit, de toute sorte, à la forme commune (`effective.exceptions` : celles de sa parente plus les siennes quand elle en hérite, aucune vidées exprès), comme ses occurrences. |
| `ownRoutineExceptionsOf(routine)` | Ses exceptions propres (`exceptions`) : celles qu’elle écrit ; héritant de celles de sa parente, celles qu’elle y ajoute. |
| `inheritedRoutineExceptionsOf(routine)`, `inheritedDeletedOf(routine)` | Exceptions qu’elle prend de sa parente (elle en hérite, `EXCEPTIONS`) : celles qu’elle suit qui ne sont pas les siennes (`isOwnException`) ; ses occurrences supprimées parmi elles. Montrées en lecture seule. |
| `occurrenceBoundByParent(routine, day)` | L’occurrence d’un jour de sa règle suit une exception de sa parente qui la lie (`boundByParent`) : ses actions de changement remplacées par l’ouverture de la parente. |
| `isInheritedException(inherited, exception)` | Une exception est l’une de celles qu’elle hérite (même jour, ou même période). |
| `withOwnListed(routine, listed)` | Les exceptions propres de sa liste remplacées (`listedOf` ; celles écrites par les actions sur ses occurrences gardées), et celles qu’elle suit avec (`withOwnExceptions` quand elle hérite) : mise à jour du cache de `patch`. |
| `cancelledOn(routine, date)` | L’exception qui annule une occurrence (celle du jour, ou d’une période qui le couvre, `changesByDay`), parmi celles qu’elle suit : son motif montré sur l’occurrence (`CancelledBadge` du panneau). |
| `restoredListed(before, listed)` | Clés des exceptions annulées ou modifiées de sa liste retirées ou changées de jours pendant la modification, parmi celles dont elle est partie (`before` : les valeurs du formulaire, ou celles à l’ouverture de la fenêtre de la cellule) : rétablies avec l’enregistrement (`restoredExceptions`), celles données remplaçant les autres ; une écrite entre-temps ailleurs (l’agenda) reste. |
| `occurrenceChangesOf(routine)`                                     | Ses occurrences annulées et modifiées (`routineExceptionsOf`, `occurrenceChanges` : une période entière) ; lues par la liste « Exceptions », `moveTo` et « Annuler » d'un déplacement ou d'une fusion. |
| `listedOf(routine)` | Ses exceptions propres que sa liste change (`ownRoutineExceptionsOf`) : ses occurrences supprimées, et celles annulées ou à d’autres horaires écrites par la liste (`writtenFromList`) : la valeur `exceptions` du formulaire et de la répétition (celles qu’elle hérite à part, `inheritedDeletedOf`). |
| `deletedLines(deleted)` | Occurrences supprimées en lignes d’exceptions (`skippedLines` : un jour, ou une période). |
| `routineMoveDetails(move)`                               | Ce que change une exception modifiée : « autres horaires », « bloc à 10:00 » (un bloc placé à la main dans sa plage dans l’agenda, `at` ; interne `timesDetails`), « fusionnée avec celle du … », « reportée au … » / « avancée au … » (« autres horaires », « bloc à … », « à part de celle du jour ») ; rien pour une annulée. |
| `routineMoveLine(move)`                               | Exception annulée ou modifiée en ligne (`ExceptionLine`, `exceptionInWords` : « Le 13 nov. 2026 : annulée », « Sortie du 3 au 5 août 2026 : modifiées (autres horaires) »), clé par `exceptionKey`. |
| `routineExceptionLines(routine, listed)`               | Exceptions d’une routine en mots : celles écrites par les actions sur ses occurrences (`occurrenceChangesOf`), celles de sa liste telles que modifiées (`deletedLines`, `routineMoveLine`) et celles qu’elle hérite ; celles de sa parente suivies de « (exception héritée) ». Utilisé par `RoutineRepetition`. |
| `momentText(moment)`                                  | Un moment en clair depuis `momentSpan` : « 07:30–08:00 », « 22:00–06:00 le lendemain », « dans la journée » sans heure. |
| `describeMoments(moments, offered?)`                  | Moments en clair : « 07:30–08:00, 12:00–14:00 (facultatif) » ; avec les jours où les occurrences peuvent tomber (`momentWeekdaysOffered`), ceux de chaque moment devant lui, comme les horaires d'un créneau : « mer. : 09:00–12:00 ; sam., dim. : 14:00–17:00 ». |
| `routineRepetitionLines(value, names)`                | Répétition en lignes : un cas par ligne (`describeRoutineCase`), ou la règle, ses moments (donnés) et sa condition ; rien sans règle. Utilisé par `routineRepetitionWords` et `RoutineRepetition`. |
| `routineRepetitionWords(routine, names)` | La répétition d’une routine en lignes (`routineRepetitionLines` sur ses cas, sa règle `ruleOf` et sa condition de créneaux), la même sous son titre dans le tableau et dans son aperçu dans l’agenda. Utilisé par `RepetitionText` et `CalendarItemPreview`. |
| `movableOccurrence(routine)`                           | Occurrence déplaçable : en cours si rien n'est coché, sinon la suivante.                                                                                                                  |
| `panelOccurrence(routine)`                             | Occurrence ouverte par le panneau sans occurrence choisie (ses commentaires) : en cours, sinon la suivante, sinon la première ; `null` sans aucune. Utilisée par `RoutineForm` et la colonne « Commentaires » (`routine-columns.ts`, `RoutinesPage`). |
| `moveTo(routine, date)`                                | Exception qui a amené une occurrence à son jour (`date` : le jour qui l'identifie, `moveKey`).                                                                                            |
| `dueDayOf(routine, date)`                              | Échéance de l'occurrence en cours ou suivante d'après le jour qui l'identifie (`currentDueDate`, `nextDueDate` : une autre seulement pour une occurrence gardée à part sur le jour d'une autre) ; un autre jour est rendu tel quel. Utilisé par `useRoutineMove`, `usePostponeRoutine`, `RoutineMoveForm`. |
| `ruleDueDayOf(routine, date)` | Échéance de règle de l'occurrence en cours ou suivante (`currentRuleDueDate`, `nextRuleDueDate`), sinon le jour : où revient l'« Annuler » d'un report. `ROUTINE_DUE_SHIFT_REASON` (« hors créneaux »), `NO_ROUTINE_DUE_DAY` : textes de `RealDueDate` pour les routines. |
| `manualOrder(routines)`                                | Rang de chaque routine dans l'ordre manuel (parent puis enfants, chacun par sa position globale). Utilisé par `features/calendar/pages/CalendarPage.tsx`.                                 |

### `lib/routine-view.ts`

| Export                      | Rôle                                                                                                                               |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `opensWords(routine)`       | « Ouverture » de la règle en clair, capitalisé.                                                                                  |
| `occurrenceOpensWords(routine, occurrence)` | Quand une occurrence ouvre (`occurrenceOpensText`) : l’« Ouverture » qu’elle suit (celle de la règle ; avec des cas, parmi ceux dus son jour dans la règle (`routineCasesOn`), celui qui s’ouvre le premier, comme l’API (`routineOpeningDay`), aucune phrase quand ce cas n’a pas d’« Ouverture » ; la routine lue comme les écrans la lisent, héritage compris) et son premier jour donné par l’API (`startDate` de `routineOccurrences`, jamais recalculé) ; `null` sans « Ouverture ». |
| `ROUTINE_STATE_BADGES`      | États du jour d’une routine dans leur ordre, avec leur pastille (`ColumnState`) : « En retard » (`LATE_COLOR`), « À faire » (bleu, comme le badge d’une routine due aujourd’hui), « À venir » (gris), « Faite » (vert). Colonne « État » (`stateColumn`). Interne : `ROUTINE_STATE_LOOKS`. |
| `REPETITION_LABELS`         | « Chaque jour » … « Selon un planning ».                                                                                           |
| `routineFrequency(routine)` | Fréquence (quotidienne par défaut).                                                                                                |
| `RoutineEnv`                | Ce dont les colonnes ont besoin : `today`, `byId`, `categories`, `context`, `doable`, `comments?`, `slotKinds?`, `beneficiaries?`. |

### `lib/routine-columns.ts`

| Export                | Rôle                                                                                                                              |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `routineColumns(env)` | Définitions des colonnes du tableau (libellés, tri, texte, filtres, valeurs l’une sous l’autre des colonnes à plusieurs valeurs par `multiValues` : « Assignés », « Bénéficiaires », « Catégories », « Dépend de », « Relative à », « Bloque », « Sous-routines », « Créneaux », totaux, `groupTree` des catégories (`categoryGroups`), « Priorité » et « Type » des listes des tâches (`context.priorities` / `context.types` : tri dans l’ordre de la liste, filtre `choice`, groupes), « État » par `stateColumn` (`ROUTINE_STATE_BADGES`) ; colonne de commentaires ; « Faite », « En attente », « Faisable maintenant » par `booleanColumn`, nommées « Faites » / « À faire », « En attente » / « Libre » et `DOABLE_GROUP_LABELS` ; « Documents » par `documentsColumn`, [Code web : documents liés](../cross-cutting/documents.md)). |
| `ROUTINE_DONE_STATES` | États du bouton d'état « Faite » d'une routine ou d'un moment : ceux de toute activité (`DONE_STATES`, [tableaux](../../components/data-table.md)), « Faite » / « À faire », « Marquer comme faite » / « Marquer comme à faire ». Utilisé par `RoutineTickButton` et la colonne « Faite ». |

Internes : `dayText(date)`, `labelColumn` (colonne « Priorité » ou « Type »).

### `lib/routine-cell-edit.ts`

| Export                                    | Rôle                                                                                                                                                                                                                         |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `routinesLabel(count)`                    | « 3 routines ».                                                                                                                                                                                                              |
| `routineCellLabel(field, routine, count)` | Libellé accessible d'une cellule, mentionnant la sélection.                                                                                                                                                                  |

`RoutineColumn` (type) : colonnes du tableau des routines modifiées ensemble sur une sélection de cellules (lu par `useRoutineCellEdit`).

### `lib/opens-format.ts`

| Export                        | Rôle                                                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `opensText(opens, frequency, { ofDue })` | « le 15 du mois », « le dernier jour du mois précédent » (mensuel), « le dernier jour de février », « le 2e mardi de mars », « 3 jours avant l'échéance », « 2 semaines avant l’échéance », « 1 mois avant l’échéance », « la veille de l'échéance » ; `ofDue: false` : « 3 jours avant », « la veille » (sous l’échéance) ; vide si incompatible. |
| `occurrenceOpensText(opens, frequency, open, due)` | Ligne d’aide sous l’échéance d’une occurrence : « Ouverte 3 jours avant (le 5 nov.) », « Ouverte dès la veille (le 4 nov.) », « Ouverte dès le 15 du mois (le 15 oct.) », « Ouverte le jour même » (premier jour = échéance) ; vide si incompatible. |

## Utilisations hors du dossier

- `features/home/components/LifeCards.tsx` : `useRoutinesData`, `RoutineDoneToggles`, `usePostponeRoutine`, fonctions de `routine-format`.
- `features/calendar/` : `useRoutineOccurrences`, `useRoutinesData`, `useRoutineMutations`, `manualOrder`, `openRoutineForm`, `RoutineTickButton`, `doneAtText`, `ROUTINE_DONE_STATES`.
- `features/alarms/` : `useRoutinesData`, `openRoutineTick`, `isDone`, `windowText`, `routineHasHoursOf`.
- `features/time/` : `useRoutinesData`, `routineTreeOptions`, `routinesKey`.
- `features/projects/pages/ProjectPage.tsx` : `RoutinesPanel`.
- `features/projects/components/NavBadges.tsx` : `useRoutineDayCount`.
- `features/my-day/` : `useRoutinesData`, `useRoutineOccurrences`, `RoutineTickButton`, `RoutineTimerToggle`, `useRoutineOccurrenceMenu`, `openRoutineForm`, `ROUTINE_DONE_STATES`, `RoutineGroupProgress`.
- `app/router.tsx` : `RoutinesPage`.
