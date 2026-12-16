# Code web des alarmes

Référence de chaque fichier de `apps/web/src/features/alarms/` (api, pages, components, hooks, lib) : composants, hooks, fonctions, constantes et types, leur rôle et où ils servent. Fonctionnalités : [Alarmes](../../../features/activities/alarms.md) ; règles : [Règles des alarmes](../../../business-rules/activities/alarms.md).

## api

### `api/index.ts`

Fragments `AlarmFields`, `ReminderFields` (un rappel : `before`, `at`, `days`, `anchor`, `ringtone` ; repris par toutes les requêtes de rappels : tâches, routines, évènements, éphémérides, anniversaires, `ElsewhereNotifier`) et `AlarmRingFields`, requêtes `Alarms`, `AlarmRings`, mutations `CreateAlarm`, `PatchAlarm`, `SplitAlarm`, `DeleteAlarm`, `MarkAlarmFired`, `RingAlarm`, `SnoozeAlarmRing`, `StopAlarmRing` ; notifications push : requête `PushConfig` (`pushPublicKey`, `pushSubscriptions`), mutations `RegisterPushSubscription`, `RemovePushSubscription`, `TestPushSubscription`, clé `pushQueryKey` = `['push-devices']`. Clé de requête interne `alarmsQueryKey` = `['alarms']` ; toutes les mutations des alarmes passent par `useAlarmMutation` (interne, `useInvalidatingMutation` qui l’invalide) ; celles des sonneries sont de simples fonctions (appelées hors de React par `components/ringing.tsx`).

| Export                        | Rôle                                                                            | Utilisé par                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `Alarm` (type)                | Alarme (`AlarmFieldsFragment`)                                                  | tout le dossier, `ElsewhereNotifier` (via le fragment)                           |
| `AlarmInput` (type réexporté) | Entrée GraphQL d’une alarme                                                     | `AlarmForm`                                                                      |
| `useAlarms()`                 | Toutes les alarmes de l’espace, rechargées toutes les 5 minutes (onglet en arrière-plan compris) | `AlarmsPage`, `useRingSources`, `ChronoCard` et `WorkCards` (accueil)            |
| `useTaskAlarmCounts()`        | Nombre d’alarmes **actives** par tâche (`countBy`)                              | `TaskBoard`, `use-task-columns` (tâches)                                         |
| `useAlarmMutations()`         | `create`, `patch` (`{ id, input }` : les champs changés seulement, `patchAlarm` ; l’alarme rendue écrite dans la liste, rien d’autre rechargé), `split` (`{ id, date }` : « Celle-ci et les suivantes », `splitAlarm` ; renvoie l’id de la nouvelle alarme, l’alarme elle-même sur sa première occurrence ; les alarmes rechargées), `undoSplit` (`{ id, splitId, date, recurrence, exceptions }` : l’annulation de la coupe, `undoAlarmSplit` ; les alarmes rechargées), `remove` (id), `markFired` (`{ id, at }`) | `AlarmForm`, `AlarmList`, `AlarmCenter`, `useAlarmOccurrenceMenu` |
| `AlarmRing` (type)            | Une sonnerie gardée par l’API (`AlarmRingFieldsFragment`)          | `components/ringing.tsx`                                                                |
| `fetchAlarmRings()`           | Sonneries de l’utilisateur des 6 dernières heures, arrêtées comprises           | `loadRings`                                                                      |
| `sendAlarmRing(input)`        | Une sonnerie commence (première ou répétition) ; renvoie l’état gardé           | `components/ringing.tsx`                                                                |
| `sendAlarmSnooze(key)`, `sendAlarmStop(key)` | « Répéter dans N min », « Arrêter »                              | `components/ringing.tsx`                                                                |
| `PushConfig`, `PushDevice` (types), `pushQueryKey` | Push de ce serveur (clé publique VAPID, null : désactivé) et appareils de l’utilisateur (`endpoint`, `label`, `createdAt`, `lastSuccessAt`) | `OutsideRings` (compte), `lib/push.ts` |
| `fetchPushConfig()`, `usePushConfig()` | Clé publique et appareils (tous espaces)                                       | `OutsideRings`                                                                   |
| `sendPushSubscription(input)`, `sendPushRemoval(id)` | Abonne un appareil (renvoie son id) ; retire un appareil          | `api/push.ts`                                                                    |
| `usePushMutations()`          | `remove` (id), `test` (id : vrai si le service push l’a acceptée) ; rechargent les appareils | `OutsideRings`                                                     |

### `api/push.ts`

Abonnement de cet appareil aux notifications push, envoyé à l’API (`sendPushSubscription`, `sendPushRemoval`).

| Export | Rôle | Utilisé par |
| --- | --- | --- |
| `subscribeThisDevice(publicKey)`        | Demande l’autorisation, abonne le service worker avec la clé du serveur, donne l’abonnement à l’API ; une erreur dit quoi faire (pas de service worker, autorisation refusée) | `OutsideRings` |
| `unsubscribeThisDevice(devices)`        | Désabonne cet appareil (navigateur et API)                                                                                                 | `OutsideRings`   |

## pages

### `pages/AlarmsPage.tsx`

`AlarmsPage()` : page `/alarms` (route dans `app/router.tsx`, `PAGES.alarms`). `PageHeader` avec « Nouvelle alarme » (une carte de nouvelle alarme en haut de la colonne, état `adding` : ses valeurs `AlarmDefaults`, l’onglet « Alarmes » affiché sur un écran étroit ; désactivé pendant ce temps), l’alarme modifiée dans sa carte (état `editing`), les demandes des autres pages (`useParamsRequest` sur `ALARM_PARAMS` : `?edit=<id>` ouvre l’alarme dans sa carte, cherchée une fois les alarmes chargées et à jour (état `asked`, `onAskedChecked` : absente, « Alarme introuvable. » et rien d’ouvert) ; `?new=1` la carte d’une nouvelle, `&task=<id>` avec sa tâche, une carte déjà ouverte gardée telle quelle ; les paramètres retirés aussitôt avec l’onglet remis sur « Alarmes », internes `REQUEST_PARAMS`, `ALARMS_TAB` ; `?countdown=new` (`COUNTDOWN_PARAMS`) la carte du lancement d’un minuteur en haut de la colonne « Minuteurs » (état `launching`, le temps mort d’un élément lu dans l’état de la navigation, `AlarmPageState` ; une carte déjà ouverte gardée), le paramètre retiré avec l’onglet mis sur « Minuteurs », internes `COUNTDOWN_REQUEST_PARAMS`, `COUNTDOWNS_TAB`), encart d’autorisation des notifications (état `permission` : `Notification.permission`, `Notification.requestPermission()`), puis trois colonnes (`ALARM_COLUMNS` : `alarms`, `countdowns`, `reminders` ; titres et icônes `COLUMN_TITLES`), côte à côte dans une `SubSection` chacune, ou en onglets (`PageTabs`, `usePageTab`, `?tab=`) sous le point de rupture `desktop` (`useIsBelowDesktop`) :

- « Alarmes » (interne `AlarmsColumn`, props `AlarmsColumnProps`) : `ListSkeleton`, `EmptyState` « Aucune alarme. » avec « Nouvelle alarme », sinon `AlarmList` (avec `adding` : la tâche demandée lue dans le contexte, sa tâche, son projet et son libellé ; une tâche inconnue : aucune ; et `editing`) ;
- « Minuteurs » : `CountdownList withSaved={false}` (les minuteurs en cours, « Lancer un minuteur »), puis `SavedCountdownsSettings plain` (les minuteurs enregistrés gérés sur place, voir [minuteurs](countdowns.md)) ;
- « Rappels à venir » : `UpcomingReminderList`.

La page n’a pas de `PageSettings`.

### `pages/AlarmsPage.module.css`

`.root` : toute la largeur de la page ; `.columns` : les trois colonnes côte à côte (grille de trois parts égales, gouttière 16 px, alignées en haut) ; `.tab` : une colonne dans son onglet, 7 colonnes de la grille au plus, centrée, un pas du rythme vertical au-dessus.

## components

### `components/AlarmCenter.tsx`

`AlarmCenter()` : composant sans rendu monté dans `AppLayout` (app) : fait sonner, dans l’espace ouvert, les alarmes et les rappels des évènements, des routines, des tâches, des éphémérides et des anniversaires.

- Données : `useRingSources` (alarmes, chronos en cours, tâches, projets, routines, créneaux, anniversaires, occurrences d’évènements d’hier à J+31 par `useReminderOccurrences`, report `deferRoutine`), `useRoutineMutations().setDone`, `usePersonOpener` (agenda).
- `unlockAudioOnGesture()` au montage ; `useCountdownRinger()` (`features/countdowns`) : les minuteurs de l’utilisateur sonnent à leur fin, quel que soit l’espace.
- Sonnerie : `configureRinging` avec les réglages de l’utilisateur (`useMe().ringSettings`, `readRingSettings`), l’espace ouvert (`useWorkspaces`) et l’ouverture d’une page (`navigate`, ou `switchWorkspace` pour une sonnerie d’un autre espace) ; `loadRings()` au montage puis chaque minute (`RINGS_MS`) : les sonneries gardées par l’API (rechargement, autre onglet, autre appareil) ; `restore` refait les actions d’une sonnerie remontrée de l’espace ouvert depuis sa clé : « Marquer comme faite » (`routineRingOf`, occurrence en cours, son moment, sinon le premier non coché possible dans l’occurrence, `possibleSlots`, `markDoneAction` : `openRoutineTick`), « Ouvrir la fiche » (`birthdayRingOf`) ; `refreshRestoredRings()` une fois les routines et les anniversaires chargés.
- Vérification toutes les `TICK_MS` = 15 s : `ringReminders` (lien « Voir l’agenda »), `ringRoutineReminders` (lien « Voir les routines », « Marquer comme faite » : « Faite le » dans le panneau latéral, `openRoutineTick`, report via `deferRoutine` (`useSlotRules().nextAllowedAt(routineDoable(routine), at)`, `nextAllowedMoment` partagé avec le serveur, heure de Paris)), `ringTaskReminders` (lien vers la tâche, `alarmTarget`), `ringEphemerisReminders` (lien « Voir l’agenda »), `ringBirthdayReminders` (« Ouvrir la fiche » : `usePersonOpener`), puis `dueAlarms` + `ringAlarm` (liens `alarmTarget`, `markFired`).
- Les liens des toasts naviguent avec `useNavigate` (les toasts sont hors du routeur) et portent leur page (`to`, liens communs `calendarRingPage()` et `routinesRingPage()` de `@ordo/shared`), gardée avec la sonnerie. Valeurs les plus récentes lues par une ref `latest`. Paliers des alarmes de chrono : ref `trackingSteps`.
- `usePushListener()` (`hooks/use-push-listener.ts`) : ce que dit le service worker (une sonnerie poussée pendant qu’un onglet est visible, un arrêt ou une répétition depuis une notification, une notification ouverte).

### `components/ring.tsx`

| Export                                                      | Rôle                                                                                                                                         | Utilisé par                                       |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `RingLink` (type, réexporté de `components/ringing.tsx`)           | Lien d’un toast (`NotifyAction` et sa page `to`)                                                                                             | `AlarmCenter`, `ElsewhereNotifier`                |
| `RingWorkspace` (type)                                      | Espace d’un rappel ou d’une alarme quand ce n’est pas celui ouvert : `id`, `label`                                                          | ici, `components/ring-*.tsx`                             |
| `ringAlarm(alarm, key, links, workspace?, dueAt?)`          | Une alarme réservée une fois (`claim`) sonne par `startRinging` (texte `alarmRingText`, `workspaceRingLine` si autre espace)                 | `AlarmCenter`, `ElsewhereNotifier`                |
| `ringPlannedReminders(planned, now, actions, workspace?)` | La seule sonnerie des rappels : des rappels planifiés par les briques partagées (`PlannedRing` : clé, instant, sonnerie, titre, lignes ; `@ordo/shared`, `dates/reminder-rings.ts`, les mêmes que le serveur), chaque rappel dû (`isRingDue` : ≤ 6 h de retard) réservé une fois (`claim` 7 h, clé `ordo.alarm.<clé>`) sonne par `startRinging` (sa sonnerie ou celle des réglages, `workspaceRingLine` si autre espace) ; `actions` donne ses liens. Règle eslint : `startRingtone()`, `playRingtone()` ou `notifyAlarm()` appelés ailleurs renvoient vers elle (exceptions commentées : `startRinging`, `MailWatcher`) ; `occurrenceReminders`, `taskReminders`, `remindersAt`, `remindersBefore` appelés dans le web renvoient vers les briques partagées | `ringReminders`, `ringTaskReminders`, `ringRoutineReminders`, `ring-calendar.tsx` |
| `ringReminders(occurrences, now, links, workspace?)`   | Rappels d’évènements (`eventRings` : « avant » le début, « À HH:MM » et « N jours avant » le premier jour ; depuis la fin : « avant » la fin, le dernier jour ; clé `event:<clé>:before:<minutes>` / `…:at:<HH:MM>` / `…:days:<N>:<HH:MM>`, `…:end:…` depuis la fin ; ligne « ven. 13 nov., 14:05 · lieu » à l’heure de Paris, ou « Journée entière »), sauf occurrences annulées | `AlarmCenter`, `ElsewhereNotifier`                |
| `ringTaskReminders(tasks, now, links, workspace?)` | Rappels « À HH:MM » et « N jours avant » l’échéance des tâches ouvertes non archivées, les jours que leurs « Horaires » permettent (`taskRings`, type `RemindedTask` partagé, clé `task:<id>:<jour>:at:<HH:MM>` / `task:<id>:<échéance>:days:<N>:<HH:MM>`) | `AlarmCenter`, `ElsewhereNotifier` |
| `dueAlarms(alarms, running, projects, now, trackingSteps, markFired)` | Alarmes à sonner maintenant, avec leur clé d’occurrence (`dueAlarmOccurrence`, `alarmRingKey` ; `running` : les chronos en cours, chacun ses paliers `trackingStep`, clé `trackingRingKey` ; `projects` : les projets de l’espace avec leur parent, pour compter les chronos des sous-projets d’une alarme de projet ; « pas de chrono » : aucun ne tourne ; `running` non chargé, `undefined` : ni sonnée ni enregistrée) ; enregistre les occurrences planifiées comme sonnées | `AlarmCenter`, `ElsewhereNotifier`                |

### `components/UpcomingReminderList.tsx`

`UpcomingReminderList()` : colonne « Rappels à venir » : `useUpcomingReminders` ; `ErrorAlert` « Les rappels à venir n’ont pas pu être chargés. » si les occurrences d’évènements, les tâches ou les routines n’ont pas pu l’être ; `ListSkeleton` au chargement ; vide : `EmptyState` « Aucun rappel dans les 30 prochains jours. » ; sinon une `ListCard` par rappel (clé du rappel), cliquable (`openReminderPanel`, nommée « Rappels de « X », sonne … ») : l’icône de son genre (`UpcomingKindIcon`), l’heure de sa sonnerie (`fmt.dateTimeShort`, « Ven. 27 nov., 09:45 »), le titre de son élément, son jour (`upcomingDueText` : « Début » ou « Échéance »).

### `components/UpcomingKindIcon.tsx`

`UpcomingKindIcon({ reminder })` : l’icône d’un rappel à venir, celle de sa sonnerie (`ringIcon` de sa clé : agenda, tâche, routine), nommée « Évènement », « Tâche » ou « Routine » (`UPCOMING_KIND_LABELS`). Utilisé par `UpcomingReminderList`, `ReminderItemPanel`.

### `components/ReminderItemPanel.tsx`

`ReminderItemPanel({ reminder, close })` : contenu du panneau latéral d’un rappel à venir : `SaveStatus`, l’icône, le titre et l’échéance de l’élément, puis ses « Rappels » seulement, par le champ de sa sorte (`TaskRemindersField` avec son ouverture suivie, son « Début » et son échéance suivie ; `RoutineRemindersField` avec `routineHasHoursOf` ; `EventRemindersField` avec sa journée entière ; voir [Composants de saisie](../../components/inputs.md#itemreminderstsx)), lus dans le cache tels qu’ils sont (interne `useCurrentItem` : la tâche, la routine ou l’occurrence actuelle, `useUpcomingSources` ; et s’il manque ; manquant : avertissement `NoticeAlert` « Élément introuvable », champ et « Ouvrir » désactivés (sans lien vers la tâche), rien n’est enregistré depuis l’élément cliqué), enregistrés à chaque changement (les rappels choisis restent affichés jusqu’à ce que le cache change ; un échec remontre ceux enregistrés et le dit dans un toast d’erreur, `onMutationError`) ; « Ouvrir » (`ActionButton` secondaire, dans le pied du panneau toujours visible : `DialogFooter`) ferme d’abord ce panneau, puis ouvre la page de la tâche (`taskPath`, son panneau ouvert), le panneau de la routine sur l’occurrence du rappel (`openRoutineForm`), le panneau de l’occurrence de l’évènement (`useEventForm`, qui demande la portée pour un évènement récurrent). Interne `useItemRemindersSave(reminder)` : tâche `useUpdateTask` (`{ reminders }`), routine `useRoutineMutations().patch` (`{ reminders }`), évènement par `useEventChangeSave` (unique : `{ reminders }` seulement ; d’une série : toute la série, l’occurrence actuelle avec les nouveaux rappels, portée `ALL`, comme le panneau « Toutes les occurrences » ; l’aide du champ suit la journée entière de la série). Utilisé par `openReminderPanel`.

### `components/AlarmForm.tsx`

- `AlarmForm({ context, alarm?, defaults?, onDone })` : formulaire de création (« Créer l’alarme ») ou panneau d’une alarme existante enregistré champ par champ, seuls les champs changés envoyés (`alarmPatch`, `patch`) (`useFieldSave` : libellé, description et minutes en les quittant ; date, heure et répétition par `commit(TIMING)` une fois choisies, un nombre de la répétition en le quittant ; le reste dès qu’il change ; projet et tâche ensemble ; `SaveStatus` en tête ; l’alarme du cache suivie, `useAlarms`) — `useAppForm` + `alarmFormSchema` (interne : `alarmInputSchema` appliqué à l’entrée telle qu’envoyée, `alarmInputOf` : la répétition rendue en son rythme et ses exceptions à part, comme l’API la vérifie) : libellé, type (`SegmentedControl` + aide), minutes de chrono (`optionalNumberProps`) ou, directement dans le formulaire, interne `AlarmTimingFields` (`DateTimeField` « Date et heure » / « À partir du », `RuleRepetition` : la règle, puis la synthèse de ses exceptions ; « Modifier les exceptions » : `openAlarmExceptions` ; date, heure et répétition enregistrées par `commit(TIMING)` une fois choisies, un nombre de la règle en le quittant), `ProjectSelect` / `TaskSelect` (tâches `timeTasks`), description, « Active ». À l’envoi (`alarmInputOf`) : la répétition rendue en son rythme et ses exceptions à part (`alarmRepetitionInput`), `minutes` vidé hors chrono ; création par `formCallbacks` (« Alarme créée. »). Pas de mode copie : « Dupliquer » de `AlarmList` (`duplicateRowsAction`) enregistre la copie (`toAlarmInput` + `copyName`), puis la modifie dans sa carte.
- `AlarmDefaults` (interface) : `label`, `projectId`, `taskId` d’une nouvelle alarme.
- Internes : `TYPES` (libellés des types), `TYPE_HELP` (aides), `AlarmFormValues`, `AlarmFormProps`, `alarmFormValues(alarm)`, `alarmInputOf(values)`, `TIMING`, `ON_BLUR`, `AlarmTimingFields`.
- Utilisé par `AlarmList` seul (dans la carte d’une alarme, et la carte d’une nouvelle) : jamais dans le panneau latéral (garde eslint `no-restricted-syntax` sur `AlarmForm` dans un `open…Panel`).

### `components/AlarmList.tsx`

`AlarmList({ alarms, context, adding?, onAdded?, editing, onEdit, showTarget = true })` : cartes d’alarmes (`ListCard`, estompée inactive ; libellé, badge « Terminée », `describeAlarm`, « Prochaine : … » (alarme active planifiée) : `nextAlarmOccurrence` avec les annulées, barrée et « (annulée) » puis « Puis : … » (`nextRing`), son menu `ActionsMenu` « Actions de l’occurrence du … » (`useAlarmOccurrenceMenu`), lien `alarmTarget` si `showTarget`, note), `StateSwitch` actif/inactif, `InlineActions` « Modifier » (le formulaire `AlarmForm` dans la carte, `EditToggle` « Terminer la modification de « X » »), « Dupliquer » (la copie modifiée dans sa carte), « Supprimer » (`confirmDestructive`) ; `adding` : la carte d’une nouvelle alarme en haut, avec ses valeurs (`AlarmForm` « Créer l’alarme » avec `defaults`, une autre tâche : un nouveau formulaire ; fermée par `onAdded`) ; `editing` / `onEdit` : l’alarme ouverte dans sa carte, tenue par la page. La carte ouverte et la nouvelle défilent jusqu’à l’écran (interne `ShownCard`, `useScrollIntoView`). Utilisé par `AlarmsPage`.

## hooks

### `hooks/use-push-listener.ts`

- `usePushListener()` : écoute le service worker du montage au démontage : `ordo.push.ring` → `ringPushed` (une sonnerie poussée pendant qu’un onglet est visible sonne ici, sans notification), `ordo.push.changed` → `loadRings` (un arrêt ou une répétition depuis une notification), `ordo.push.open` → `openRingTarget` (une notification ouverte ouvre sa page dans son espace) ; rien sans prise en charge du push (`pushSupported`). Utilisé par `AlarmCenter`.
- Internes : `listenToPushes()` (renvoie l’arrêt), `PushMessage`.

### `hooks/use-alarm-page.ts`

- `useAlarmPage()`, `AlarmPage` (type) : `{ edit(id), add(taskId?), launchCountdown(launch?) }` : mène à une carte de la page « Alarmes », le seul endroit où une alarme se modifie et se crée et où un minuteur demandé d’ailleurs se lance (`alarmEditPath`, `newAlarmPath`, `newCountdownPath` ; le temps mort lancé passé par l’état de la navigation, `AlarmPageState` (type)) : depuis une autre page, une entrée d’historique ajoutée ; depuis la page elle-même, la sienne remplacée. Un minuteur lancé depuis un panneau ou une modale (« Temps morts » d’une tâche, son menu « … », l’aperçu d’un évènement) les ferme d’abord (`closeUnlockedPanels`, `closeModals`), une fois ce qu’ils tiennent enregistré (un champ invalide : ils restent ouverts, son erreur dessous, rien n’est lancé) ; un panneau que seul son contenu ferme reste par-dessus. Garde eslint : `navigate(alarmEditPath|newAlarmPath|newCountdownPath(…))` interdit ailleurs. Utilisé par `useAlarmOccurrenceMenu`, `AlarmsCell` (tâches), `ChronoCard` (accueil), `QuickActions` (app), `CountdownList` (`compact`), `DeadTimesField` et `useItemLaunchers` (minuteurs).

### `hooks/use-alarm-occurrence-menu.tsx`

- `useAlarmOccurrenceMenu(onDeleteAll)` : `(alarm, occurrence) => RowMenuEntry[]` : menu d’une occurrence d’une alarme répétée : « Modifier » (`askScope`, « Celle-ci et les suivantes » ni sur la première ni sur la dernière, `followingScopeOffered` : « Cette occurrence » ouvre `openAlarmExceptions` avec un changement de ce jour ajouté, sa carte développée (`opened` ; celui d’une période qui le couvre mis à part d’elle, `dayExceptionOn`, `withException`) ; « Celle-ci et les suivantes » : `split` (toast « « X » s’arrête avant le … : la suite est une nouvelle alarme. » avec « Annuler », `notifyWithUndo` : `undoSplit` avec la répétition et les exceptions que l’alarme avait ; l’alarme elle-même rendue : ni toast ni « Annuler », elle est ouverte), puis la nouvelle alarme ouverte dans sa carte ; « Toutes » : l’alarme ouverte dans sa carte ; ouverte par `useAlarmPage` ; « Modifier » désactivé tant qu’une coupe s’enregistre, `split.isPending`), puis (`occurrenceEntry`) « Annuler » (`withException` `cancelled`, son déplacement gardé) ou « Rétablir » (`withoutException`, ou son déplacement seul gardé), « Supprimer » avec la question commune (`askOccurrenceDeletion`, « Supprimer une occurrence d’alarme ») : « Cette occurrence », « Celle-ci et les suivantes » (`ruleCutBefore` : les occurrences d’avant déplacées à ce jour ou après supprimées avec la suite ; aucune avant : toute l’alarme), « Toutes » (`onDeleteAll`, sa confirmation) ; chaque changement de la règle enregistré (`patch` de sa répétition, `alarmPatch`) avec un toast « Annuler » qui remet la règle d’avant (`undoableRepetitionSave`). Une alarme sans répétition : aucun. Utilisé par `AlarmList`.

### `hooks/use-upcoming-reminders.ts`

- `UpcomingItemReminder` (type) : un rappel à venir de l’espace ouvert (`UpcomingReminder` partagé, sur `EventOccurrence`, `Task`, `Routine`).
- `useUpcomingSources()` : de quoi les rappels à venir se lisent : les occurrences d’évènements d’hier à 30 + 31 jours (`useCalendarEvents`, `reminderDayRange(now, UPCOMING_REMINDER_DAYS + REMINDER_LOOKAHEAD_DAYS)`, la même clé toute la journée), les tâches et les routines de `useRingSources` et son report `deferRoutine`, `now` (chaque minute, `useNow(true, 60_000)`), `isError` (occurrences, tâches ou routines en échec sans données : un rechargement raté garde la liste). Utilisé par `useUpcomingReminders`, `ReminderItemPanel`.
- `useUpcomingReminders()` : `{ reminders, isPending, isError }` : `upcomingReminders` de `@ordo/shared` sur `useUpcomingSources`. Utilisé par `UpcomingReminderList`.

### `hooks/use-ring-sources.ts`

- `useRingSources()` : ce dont `AlarmCenter` fait sonner : `useAlarms`, `useRunningTimers`, `useTasksData`, `useProjectTree`, `useRoutinesData`, `useWorkSchedules`, `useBirthdays`, `useReminderOccurrences` (agenda), `useCountdowns` (minuteurs de l’utilisateur), et `deferRoutine(routine, at)` (premier moment permis par ses créneaux, `useSlotRules().nextAllowedAt`). Utilisé par `AlarmCenter`, `useNextRing`, `useUpcomingReminders`.
- `useNextRing()` : `{ at, now }`, la prochaine sonnerie après maintenant (`nextRingAt` sur `useRingSources`, null : rien de prévu), recalculée chaque minute (`useNow(true, 60_000)`). Utilisé par `AlarmsNavBadge` (barre latérale).

## lib

### `lib/upcoming-reminders.ts`

- `UPCOMING_KIND_LABELS` : « Évènement », « Tâche », « Routine » (nom de l’icône d’un rappel à venir).
- `upcomingDueText(due, kind)` : « Début : ven. 13 nov., 14:05 » pour un évènement (l’heure quand il en a), « Échéance : ven. 13 nov. » pour une tâche ou une routine ; null sans jour.

### `lib/next-ring.ts`

- `RingTimer` (type) : chrono en cours tel que les alarmes de chrono le comptent ; `RingSources` (interface) : ce qui sonne dans l’espace ouvert.
- `ephemerisRule(schedule)` : règle des jours d’une éphéméride (`scheduleRules`). Utilisé par `nextRingAt`, `ringEphemerisReminders`.
- `nextRingAt(sources, now)` : prochaine sonnerie après maintenant, par les mêmes planificateurs que `AlarmCenter` : rappels d’évènements, de tâches, de routines (reportés hors de leurs créneaux), d’éphémérides et d’anniversaires (`eventRings`, `taskRings`, `routineRings`, `ephemerisRings`, `birthdayRings`), alarmes programmées (`nextRings` ; « pas de chrono » écartées pendant qu’un chrono tourne ou tant que les chronos ne sont pas chargés), prochain palier de chaque chrono en cours (non en pause) des alarmes de chrono (`timerCountsForAlarm`, `trackingStep` : quand son temps atteint le multiple suivant), fin des minuteurs en cours de l’utilisateur (`endsAt`) ; null : rien de prévu. Interne : `nextTrackingRing`. Utilisé par `useNextRing`.

### `lib/alarm-input.ts`

- `toAlarmInput(alarm, changes)` : l’entrée d’une alarme telle qu’enregistrée, avec des changements ; une répétition changée (lue avec ses exceptions, `alarmRule`) envoie son rythme et ses exceptions à part (`alarmRepetitionInput`) ; sinon sa règle et ses exceptions telles que rangées. Utilisé par « Dupliquer » de `AlarmList`.
- `alarmPatch(changes, saved)` : le patch d’une alarme depuis les champs de son panneau changés (`AlarmPanelValues`) : ceux-là seuls, sa répétition avec ses exceptions, une description vide devenue aucune ; un autre type prend les champs qu’il demande tels que le formulaire les montre (ses minutes, 50 par défaut ; sa date et son heure, aujourd’hui à 09:00 par défaut). Utilisé par `AlarmForm` et `useAlarmOccurrenceMenu` ; l’interrupteur de `AlarmList` envoie `{ enabled }`.
- `alarmRepetitionInput(rule)` : `{ recurrence, exceptions }` d’une règle lue avec ses exceptions (`ruleApart`) ; aucune règle : `null` et aucune exception. Utilisé par `toAlarmInput` et le formulaire (`alarmInputOf`).

### `lib/alarm-labels.ts`

| Export                                  | Rôle                                                                                                                          | Utilisé par                                     |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `AlarmTiming` (interface)               | Date, heure et répétition                                                                                                     | `AlarmForm`                                     |
| `describeAlarmTiming(timing)`           | « Le 3 nov. 2026 à 09:00 », « Tous les jours à 07:30 » (`describeRecurrence`)                                                 | `describeAlarm`                                 |
| `nextRing(alarm, now)`                  | Prochaine sonnerie (aucune si inactive ou de chrono) via `nextOccurrence`                                                     | `AlarmList`, `nextRings`                        |
| `describeAlarm(alarm)`                  | Programmation lisible, y compris « Toutes les N min de chrono » et « , si aucun chrono ne tourne »                            | `AlarmList`                                     |
| `alarmTaskLabel(task, projectLabel?)`, `alarmTarget(alarm, taskOf, projectOf)` | Réexportés de `@ordo/shared` (`dates/reminder-rings.ts` : aussi les sonneries poussées par le serveur) : « Projet #12 Libellé » ; lien de l’alarme, sa tâche, sinon son projet, ou null | `AlarmList`, `AlarmCenter`, `ElsewhereNotifier` |
| `nextRings(alarms, now)`                | Alarmes qui sonneront encore, avec leur prochaine sonnerie, la plus proche d’abord                                            | `ChronoCard`, `WorkCards` (accueil), `nextRingAt` |


### `lib/push.ts`

Notifications push de cet appareil (Web Push) : ce qui se lit de l’appareil (ce que dit le service worker à l’app ouverte : `usePushListener`). Le service worker de l’app (`public/push-sw.js`, importé par celui généré : `workbox.importScripts` de `vite.config.ts`) montre les sonneries poussées app fermée. L’abonnement de l’appareil et son envoi à l’API : `api/push.ts`.

| Export                                  | Rôle                                                                                                                                       | Utilisé par      |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| `pushSupported()`                       | Ce navigateur reçoit-il des notifications push (service worker, Push API, notifications)                                                  | `OutsideRings`, `api/push.ts` |
| `pushRegistration()`                    | Enregistrement du service worker de l’app, s’il en a un (aucun en développement)                                                          | `api/push.ts`    |
| `currentPushSubscription()`             | Abonnement push de cet appareil, s’il y en a un (aucun service worker en développement)                                                   | `OutsideRings`, `api/push.ts` |
| `deviceLabel(userAgent?)`               | « Chrome · Android » d’après l’agent utilisateur                                                                                           | `api/push.ts`    |
| `vapidKeyBytes(key)`                    | Clé publique du serveur (base64url) en octets, comme la Push API la prend                                                                  | `api/push.ts`    |

Internes : `BROWSERS`, `SYSTEMS`.

### `public/push-sw.js` (hors de `src`)

Script classique importé par le service worker généré (`importScripts`), comme `boot-rescue.js` hors du paquet. `push` : un onglet de l’app visible → pas de notification, l’onglet est prévenu (`ordo.push.ring`) et sonne lui-même ; sinon `showNotification(title, { body, tag: 'ordo.alarm.<clé>', renotify, requireInteraction, vibrate, actions, data: { key, path, workspaceId } })` (un test : `ordo.push.test`, sans boutons). `notificationclick` : « Arrêter » / « Répéter dans N min » appellent l’API (`/api/graphql`, `stopAlarmRing` / `snoozeAlarmRing`, cookie de session, en-tête `x-ordo-version` : la version de la build du service worker, `self.ORDO_VERSION` de `version.js` importé avant ce script ; un service worker d’une ancienne version est refusé comme une page) puis préviennent les onglets (`ordo.push.changed`) ; une réponse refusée (statut non OK ou erreur GraphQL) ouvre l’app sur la page de la sonnerie pour y répondre ; API injoignable : rien (la sonnerie revient à son prochain envoi) ; un clic sur la notification ouvre sa page dans son espace (une fenêtre de l’app : `ordo.push.open` ; sinon une nouvelle fenêtre sur `<page>?ordo-workspace=<id>`, lu par `features/workspaces/lib/switch.ts`).
## `components/`

### `components/ring-calendar.tsx`

Rappels des éphémérides et des anniversaires.

| Export                                                      | Rôle                                                                                                                                         | Utilisé par                         |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `RemindedSchedule` (type : le type partagé et de quoi lire sa règle, `ephemerisRule`), `ringEphemerisReminders(schedules, now, links, workspace?)` | Rappels des éphémérides non archivées (`ephemerisRings` : un créneau n'en sonne aucun ; pour chaque suite de jours d’hier à J+31 depuis son premier horaire ; clé `ephemeris:<id>:<jour>:…` ; toast libellé, jour) | `AlarmCenter`, `ElsewhereNotifier` |
| `RemindedBirthday` (type partagé, réexporté), `ringBirthdayReminders(birthdays, now, links, workspace?)` | Rappels des anniversaires (`birthdayRings` : d’hier à J+31 ; clé `birthday:<contributor\|relation>:<id>:<jour>:…` ; toast `birthdayLabel` (« Anniversaire de Paul — 40 ans »), jour) | `AlarmCenter`, `ElsewhereNotifier` |

### `components/ringing.tsx`

La sonnerie de l’app, une brique pour tout ce qui sonne (rappels et alarmes, espace ouvert et autres) : une sonnerie sonne la durée des réglages (en boucle ou une fois), son toast (`notifyAlarm`) reste avec « Arrêter » et « Répéter dans N min » et les liens, et elle resonne N minutes après la fin de chaque sonnerie tant que les réglages la répètent, jusqu’à « Arrêter ». L’API garde l’état de chaque sonnerie (voir [Règles des alarmes](../../../business-rules/activities/alarms.md#état-dune-sonnerie-alarmring)).

| Export                                     | Rôle                                                                                                                                                              | Utilisé par                                       |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `RingTarget`, `RingLink`, `RingEntry` (types) | Page d’un lien (`path`, `workspaceId`) ; lien d’un toast avec sa page ; ce qui commence à sonner (clé, instant dû, titre, lignes, actions, sonnerie, espace) | `ring.tsx`, `MailWatcher`                         |
| `claim(key, ttlMs = 10 min)`               | Réserve une occurrence pour cet onglet dans `localStorage` (premier arrivé), nettoie les clés `ordo.alarm.*` expirées ; sans stockage : vrai                     | `ring.tsx`, `MailWatcher`, ici (`…:again`)        |
| `systemNotification(title, body, tag)`     | Notification système si autorisée                                                                                                                                 | ici, `MailWatcher`                                |
| `configureRinging({ settings, open, workspaceId, restore? })` | Réglages de l’utilisateur, ouverture d’une page, espace ouvert, actions d’une sonnerie remontrée (`KeptRing` : clé, espace )                                                                                           | `AlarmCenter`                                     |
| `openRingTarget(target)`                   | Ouvre la page d’un lien de sonnerie dans son espace (la façon donnée par `configureRinging`)                                                                     | `useCountdownRinger`                              |
| `startRinging(entry)`                      | Sonne maintenant (sauf déjà en cours ou arrêtée) : sonnerie, notification système, toast, fin et prochaine sonnerie planifiées, `sendAlarmRing` (arrêtée ailleurs : s’arrête) | `ringPlannedReminders`, `ringAlarm`, `useCountdownRinger` |
| `stopRing(key)`, `snoozeRing(key)`         | « Arrêter » (pour de bon) et « Répéter dans N min » (`snoozeMinutes`) : ici, dans les autres onglets (`BroadcastChannel` `ordo.alarm`) et l’API                  | boutons du toast                                  |
| `followRings(rings)`, `loadRings()`        | Suit les sonneries gardées par l’API : une arrêtée s’arrête ici ; une mise en attente ailleurs (silencieuse, prochaine sonnerie plus tard d’au moins 5 s, `SNOOZE_DRIFT_MS`) attend ici aussi ; une inconnue ici s’affiche telle quelle (en train de sonner sans son, en attente, ou silencieuse), avec le lien gardé et ses actions refaites (`restore`) | `followRings` : `loadRings` ; `loadRings` : `AlarmCenter`, `lib/push.ts` |
| `refreshRestoredRings()`                  | Remontre les sonneries remontrées de l’API avec leurs actions refaites (routines et anniversaires chargés) | `AlarmCenter` |
| `ringPushed(key)`                          | Une sonnerie poussée par le serveur pendant que cet onglet est visible (le service worker ne montre alors pas de notification) : `loadRings`, puis elle sonne ici comme les autres (un seul onglet : `claim` `…:again`) | `lib/push.ts`                    |

Exporté aussi : `ringIcon(key)` : l’icône d’une sonnerie selon le genre de sa clé (`RING_ICONS`), celle de son toast ; utilisé aussi par `UpcomingKindIcon`.

Internes : `ActiveRing` (sonnerie montrée : début, prochaine, arrêt du son, minuteries), `RingContext`, `RingMessage`, `RING_ICONS` (icône selon le genre de la clé : évènement, tâche, routine, éphéméride, anniversaire, minuteur `countdown`, sinon alarme), `quiet`, `show` (toast : en train de sonner, couleur d’avertissement ; en attente, « Sonne à nouveau à HH:MM » ; silencieuse ; un lien cliqué garde le toast), `schedule`, `ringNow`, `record`, `ringAgain` (une répétition ne sonne que dans l’onglet qui la réserve, `ordo.alarm.<clé>:again` pour la durée d’une sonnerie ; les autres la montrent), `finish`, `wait`.

### `components/ring-routines.tsx`

`RemindedRoutine` (type minimal, routines d'un autre espace aussi, compatible avec le type partagé) ; `markDoneAction(onClick)` : « Marquer comme faite » d’une sonnerie de routine, à sa sonnerie et remontrée (`AlarmCenter`) ; `ringRoutineReminders(routines, now, links, markDone?, defer?, workspace?)` : rappels des routines non archivées planifiés par `routineRings` (partagé), pour chaque occurrence donnée par l'API (`reminderOccurrences` : en cours non faite, et suivante) : les « avant » pour chaque moment non coché (clé `routine:<id>:<échéance>:<moment>:before:<minutes>` ; depuis la fin : avant la fin du moment, `…:end:before:<minutes>`), les « À HH:MM » une fois, le premier jour (clé `routine:<id>:<échéance>:at:<HH:MM>` ; depuis la fin : le jour de l’échéance, `…:end:at:<HH:MM>`), reportés par `defer` hors des créneaux permis ; sonne par `ringPlannedReminders` (horaires `windowText` et lieu ; « Marquer comme faite », pour l'occurrence en cours et avec `markDone`, + liens). Utilisé par `AlarmCenter`, `ElsewhereNotifier` (sans `markDone` ni `defer`).

### `components/open-alarm-exceptions.tsx`

- `openAlarmExceptions({ rule, start, time, onApply, opened? })` : la modale des exceptions d’une alarme (`openRuleExceptions` : un jour ou une période, supprimée, annulée ou modifiée, avec son motif ; deux sur un même jour refusées ; les modifiées qui ne changent rien retirées) ; une modifiée changée dans sa carte, interne `changeFields` : un jour `DateTimeField` « Date et heure », une période `TimePicker` « Heure » seule ; ouverte depuis une occurrence (`opened`), sa carte développée. Utilisé par `AlarmForm` et `useAlarmOccurrenceMenu`.

### `components/open-reminder-panel.tsx`

`openReminderPanel(reminder)` : ouvre `ReminderItemPanel` (avec sa fermeture) dans le panneau latéral (`openFormPanel`, « Rappels de « X » », un panneau par élément : `panelId` `reminders-<genre>-<id>`, rouvert il se remplace). Utilisé par `UpcomingReminderList`.

