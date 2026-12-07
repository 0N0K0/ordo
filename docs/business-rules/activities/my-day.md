# Règles de « Ma journée »

Règles de la page « Ma journée » (menu Activités) : quelles tâches y sont un jour, où chaque élément du jour se range, et ses réglages. « Ma journée » est une liste du jour, pas une vue d’agenda : les routines, tâches et évènements du jour de l’espace courant, avec leurs horaires. Sources : `packages/shared/src/tasks/task-day.ts` (`taskDayReasons`, `isTaskOverdue`, `taskPlacement`), `packages/shared/src/calendar/my-day.ts` (`myDayRows`), `packages/shared/src/calendar/slot-conditions.ts` (`itemWindowsOn`), `packages/shared/src/calendar/my-day-settings.ts` (`readMyDaySettings`, `myDaySettingsSchema`), `apps/api/src/services/calendar/my-day-settings.ts`, `apps/api/src/graphql/modules/my-day.ts`. Tout est lu en jours et heures de Paris. Écran : voir [Ma journée](../../features/activities/my-day.md).

Voir aussi : [Tâches](tasks.md), [Routines](routines.md), [Agenda](calendar.md), [Dates](../cross-cutting/dates.md), [Espaces et accès](../cross-cutting/workspaces-and-access.md).

## Tâches du jour

Une tâche est dans « Ma journée » d’un jour pour au moins une de ces raisons (`taskDayReasons`, dans l’ordre de `TASK_DAY_REASONS`) ; sans aucune, elle n’y est pas.

| Raison | Règle |
| ------ | ----- |
| En retard (`late`) | Le jour affiché est aujourd’hui et la tâche est en retard (`isTaskOverdue` : échéance réelle passée, tâche ouverte ; voir [Dates et retard](tasks.md#dates-et-retard)). Un autre jour, une tâche en retard n’y est pas par son retard. |
| Échéance (`due`) | Son échéance réelle (`dueDay` : son « Échéance » suivie, la sienne, sinon celle de son parent, de son jalon ou de son premier sprint, ramenée au dernier jour que ses horaires permettent ; voir [Dates et retard](tasks.md#dates-et-retard)) est ce jour. Pas avant un « Début » à venir : une échéance avant lui ne la montre pas (la tâche est en retard aujourd’hui une fois l’échéance passée, à faire le jour de son « Début »). |
| En cours (`inProgress`) | Son statut est de la catégorie « En cours » (`IN_PROGRESS`, voir [Catégories de statut](tasks.md#catégories-de-statut)) : aujourd’hui ; un jour passé, seulement si l’un de ses temps (chrono ou temps saisi, voir [Temps passé](time.md)) a tourné pendant ce jour de Paris (`entryMeets`, un chrono en cours jusqu’à maintenant) ; jamais un jour à venir ; pas aujourd’hui avant un « Début » à venir (elle n’est pas faisable maintenant, comme dans « Faisable maintenant » et son bloc). Ou elle est débutée et pas finie (un « Début » sans « Fin », voir [Dates et retard](tasks.md#dates-et-retard)) : chaque jour de son premier jour à faire (`taskOpensOn` : débutée, son « Début », même avant son « Ouverture » ; sinon le plus tard de son « Ouverture » suivie et d’un « Début » à venir) à son échéance réelle, ou jusqu’à aujourd’hui quand elle est plus tard (sans échéance : jusqu’à aujourd’hui), sauf ce premier jour quand il est à venir (elle y est à faire) ; jamais avant lui. |
| À faire (`todo`) | Pas finie (sans « Fin »). Avec un « Début » : son premier jour à faire (`taskOpensOn`) quand il est à venir, ce jour-là seulement (le jour où l’on a choisi de la faire), puis elle est en cours jusqu’à son échéance ; jamais entre son « Ouverture » et son « Début ». Sans « Début » : elle a une « Ouverture » suivie et une échéance réelle, et le jour est de l’une à l’autre (bornes comprises). Une « Ouverture » seule, ou une « Échéance » seule, n’ouvre pas de période ; une « Ouverture » suivie après l’« Échéance » suivie (dates héritées, non comparées) ne couvre que le jour de l’échéance. Débutée (un « Début » passé ou aujourd’hui), elle n’est plus à faire mais en cours. |
| Faite (`done`) | Fermée comme terminée, le jour de Paris de sa fermeture (`closedAt`). |
| Annulée (`cancelled`) | Fermée comme annulée, le jour de Paris de sa fermeture (une tâche terminée puis annulée garde sa date de fermeture). |

- Les raisons d’une tâche ouverte (retard, échéance, en cours, à faire) ne comptent que pour une tâche ouverte ; une tâche fermée n’est que le jour de sa fermeture, faite ou annulée, quelles que soient ses dates.
- Exemple : « Acheter le sapin », ouverte du 23 novembre à Noël, avec un « Début » le 28 (un créneau libre ce jour-là) : vu avant le 28 : rien du 23 au 27, à faire le 28, puis en cours ; le 28 même, son « Début » est aujourd’hui : elle est débutée, en cours jusqu’à son échéance tant qu’elle n’a pas de « Fin » ; après son échéance, en retard (aujourd’hui). Avec une « Fin », elle n’est plus ni à faire ni en cours par ses dates.
- Toutes les tâches de l’espace sont regardées ; le filtre de la page (voir [Réglages](#réglages)) n’est pas une règle.

## Fenêtres où un élément peut se faire

Les fenêtres d’un jour où une tâche ou une routine peut se faire (`itemWindowsOn`) : dans ses horaires propres s’il en a (les « Horaires » d’une tâche, leurs occurrences supprimées comprises, voir [Horaires](tasks.md#horaires)), permises par sa condition de créneaux, hors des créneaux « Indisponible » de l’espace (voir [Condition de créneaux](calendar.md#condition-de-créneaux-des-tâches-et-routines)). C’est exactement ce que permet le test « faisable » (`conditionAllowsAt`), minute par minute :

- rien ne la limite (ni horaires, ni condition, ou un groupe vide, ni créneau indisponible ce jour) : aucune fenêtre, n’importe quand ;
- aucune fenêtre ce jour (horaires d’autres jours, type sans créneau, créneau indisponible toute la journée) : elle ne peut pas se faire ce jour, et n’est pas dans « Ma journée » ce jour-là (voir [Placement](#placement)) ;
- les fenêtres se suivent dans l’ordre, sans se toucher ; un créneau jusqu’à 23:59 va jusqu’à la fin du jour, la fin d’une fenêtre est exclue.

## Éléments de la page

Les éléments d’un jour de « Ma journée » (espace courant) :

- **Tâches** : toutes les tâches non archivées de l'espace qui ont une raison ce jour (voir [Tâches du jour](#tâches-du-jour)) ; un jour passé, leurs temps de ce jour sont chargés (requête `timeEntries` sur le jour), pour « En cours ». Elles se rangent par leurs fenêtres (`itemWindowsOn` : leurs « Horaires », leur condition de créneaux, les créneaux « Indisponible »).
- **Routines** : chaque moment d'une occurrence ouverte ce jour (de son premier jour à son échéance réelle, voir [Échéance réelle](routines.md#échéance-réelle), et jusqu'à son dernier jour quand une fenêtre passe minuit : mardi, la fin de la nuit de lundi « 22:00–06:00 », à côté de l'occurrence de mardi, jusqu'à 06:00 (ensuite elle disparaît, ou, encore en cours, est « en retard ») ; voir [Dernier jour](routines.md#départ-retour-rappels-routineschedule-routineslotspan-reminderoccurrences)), réduit aux heures que sa condition de créneaux et les créneaux « Indisponible » permettent ce jour-là (aucune : ce moment n'est pas dans la page ce jour-là ; voir [Moments d'une occurrence](routines.md#moments-dune-occurrence-slotsof)) ; fait, le jour où il a été fait seulement ; une occurrence annulée, le jour de son échéance ; aujourd'hui, en plus, les moments non faits et non facultatifs de l'occurrence en cours d'une routine en retard maintenant (`routineLateAt` : la fin de sa dernière fenêtre passée, « Depuis … »), réduits aux heures que sa condition de créneaux et les créneaux « Indisponible » permettent aujourd'hui (aucune : pas dans la page). Un jour passé, un moment non fait d'une occurrence en retard (`lateFrom` de l'occurrence passé : la fin de sa dernière fenêtre, une nuit le lendemain matin) est « Non faite » (un moment facultatif non). Un moment coché depuis un jour passé est proposé ce jour-là, à son heure prévue, sinon à l'heure de maintenant (`routineTickPrefill` avec ce jour ; aujourd'hui, comme partout : le jour de son échéance). La liste des moments d'un jour est `routineDayEntries` (la même pour la pastille du menu). Une routine parente (qui a des sous-routines non archivées) n'est jamais une ligne à cocher : elle est la tête de ses sous-routines du jour, présente seulement un jour où au moins une sous-routine compte ou a un moment facultatif ce jour-là (pas encore faite, une occurrence ouverte ce jour-là, de son « Ouverture » à son échéance, avec un moment obligatoire que sa condition permet ce jour-là ; faite, le jour où elle l'a été seulement), avec son avancement (sous-routines faites sur celles qui comptent) ; ses sous-routines du jour sont rangées sous elle (une sous-routine liée à un évènement affiché reste sous l'évènement), et elle se place où est la première encore à faire, en bas une fois toutes faites (`routineGroupStatesOn`, voir [Routine parente](routines.md#routine-parente)) ; une sous-routine qui ne compte pas ce jour-là pour sa parente (en retard, annulée) est seule ; ses moments facultatifs vont toujours sous sa parente (`routineSlotInGroupOn`), présente même sans autre sous-routine qui compte, alors sans avancement ; une sous-routine faite un jour de son ouverture n'est sous sa parente que ce jour-là ; ses moments facultatifs non cochés sont toujours sous sa parente, chaque jour de son ouverture que leur condition permet (aussi les jours après celui où elle est faite) ; un moment coché un jour d'avant celui où elle est faite (faite en plusieurs jours) est ce jour-là seul, hors du groupe. La tête agit sur l'occurrence de la parente ouverte ce jour-là (la déplacer déplace celles des sous-routines qui suivent ses exceptions) ; sans occurrence ce jour-là, elle n'a pas de report. Une routine archivée n'y est pas. Un moment coupé par des créneaux (plusieurs fenêtres) se range à l'une d'elles ; sinon à son heure « dès », sinon « jusqu'à ».
- **Évènements** : les occurrences des calendriers de l'espace ce jour (pas celles des calendriers abonnés, ni les archivées), annulées comprises, celles sur plusieurs jours chacun de leurs jours.
- **Éphémérides** de l'espace et des types abonnés d'un autre espace ce jour (ni archivées, ni d'un type archivé, dans leur espace), et **anniversaires** des personnes de l'espace (archivées exclues), en tête.
- **Créneaux des heures** : ceux de l'espace et des types abonnés d'un autre espace (ni archivés, ni d'un type archivé, dans leur espace : un créneau d'un autre espace archivé là-bas, ou d'un type archivé là-bas, n'y est pas), « Indisponible » tel que l'espace le règle.

Rien d'archivé n'est dans la page : ni tâche archivée, ni routine archivée ou occurrence archivée, ni évènement archivé ou d'un calendrier archivé, ni créneau ou éphéméride archivé ou d'un type archivé, ni anniversaire d'une personne archivée ; les calendriers proposés dans les réglages sont ceux non archivés de l'espace, et les créneaux et éphémérides proposés ceux de l'espace et des types abonnés ni archivés ni d'un type archivé, dans leur espace. C'est une liste rangée par heure, pas une grille. Les réglages ci-dessous filtrent ces éléments avant le placement. Écran (lignes, boutons d’état, chronos, menus) : voir [Ma journée](../../features/activities/my-day.md#page--ma-journée--my-day).

## Surcharge du jour

Le temps occupé du jour affiché et sa surcharge sont ceux de l’agenda (voir [Temps occupé et surcharge d’un jour](calendar.md#temps-occupé-et-surcharge-dun-jour-dayload)), quels que soient les réglages et les filtres de la page : une tâche compte le jour de son bloc seulement (son jour, voir [Agenda › Jour d’une tâche](../../features/activities/calendar.md#ce-que-lagenda-affiche)), pas selon les raisons qui la mettent dans la page. Une tâche sans aucun jour qui ait assez de temps jusqu’à son échéance est « à réorganiser » et compte le jour de son échéance (aujourd’hui en retard), où elle est posée en dépassement (écran : voir [Ma journée](../../features/activities/my-day.md#page--ma-journée--my-day)).

## Ajouter un élément du jour

Un élément ajouté depuis « Ma journée » est créé par les mutations de création habituelles, avec leurs règles ; seul l’écran le préremplit avec le jour affiché, quel qu’il soit (passé compris). Écran : voir [Ma journée](../../features/activities/my-day.md#page--ma-journée--my-day).

## Placement

Les éléments du jour se rangent en quatre blocs (`myDayRows`), dans cet ordre :

1. **En tête** : éphémérides, évènements de toute la journée, jours du milieu d’un évènement sur plusieurs jours, anniversaires, puis routines en retard (« Depuis … »), puis tâches en retard, aujourd’hui seulement (un autre jour, une routine se range à son heure, une tâche à sa place).
2. **Sans horaire** : les éléments sans heure et sans limite (une tâche, ou une routine sans horaire, que rien ne limite ce jour, une seule fenêtre de toute la journée comprise).
3. **Par heure** :
   - un évènement à son heure de début ; sur plusieurs jours, son premier jour à son heure de début, son dernier jour à son heure de fin (un évènement qui finit à minuit a fini la veille : il n’est pas le jour de sa fin) ;
   - un moment de routine à son heure « dès », sinon à son heure « jusqu’à » ;
   - une tâche, ou une routine sans horaire, limitée par des fenêtres : à une seule de ses fenêtres, la prochaine encore à venir aujourd’hui (une fenêtre commencée est encore à venir et se range à l’heure de maintenant ; toutes passées : la dernière, à son début), la première un autre jour, à son début ; ses autres fenêtres sont écrites dans sa ligne ;
   - à heure égale : évènements, puis routines, puis tâches, puis l’ordre donné ;
   - seules les heures qui ont un élément ou un créneau sont dans la liste, et l’heure de maintenant aujourd’hui ; chaque heure porte les créneaux rencontrés pendant elle et dit si l’un est « Indisponible » ; un créneau de toute la journée est porté par les heures de la liste sans les y mettre toutes.
4. **En bas** : les faits, dans l’ordre où ils l’ont été (routines « faite à HH:MM »), puis les tâches et routines annulées, même en retard. Un évènement annulé reste à sa place.

Une tâche ou une routine qui ne peut pas se faire ce jour (aucune fenêtre) n’est pas dans « Ma journée » ce jour-là, même en retard, à son échéance ou liée à un évènement ; faite ou annulée ce jour, elle reste en bas. Ses horaires et sa condition de créneaux disent quand elle se fait : une tâche des heures de travail n’apparaît pas un jour sans travail, une tâche de la maison ne se range jamais pendant les heures de travail (et pas du tout un jour où elle n’a aucune fenêtre), qu’elle soit en retard ou non.

Une tâche ou une routine liée à un évènement affiché ce jour se range sous cet évènement (de ses évènements liés affichés ce jour, le premier dans l’ordre où ils lui sont liés), et nulle part ailleurs, même en retard ou faite : sous l’évènement, les éléments liés suivent l’ordre des heures, faits et annulés en dernier. Liée à un évènement qui n’est pas affiché ce jour, elle se range seule.

## Réglages

Les filtres et choix d'affichage de « Ma journée » sont ceux de l'agenda, repris tels quels (mêmes champs, mêmes règles qu'une vue de l'agenda, voir [Agenda › Filtres](../../features/activities/calendar.md#filtres)) : un filtre par sorte d'éléments affichée, pas un filtre commun, pour ne rien approcher. Ils sont enregistrés sur le serveur, **par utilisateur et par espace** : un seul jeu de réglages (pas de vues multiples, pas de copie de travail), le même dans tous les onglets et appareils de l'utilisateur, différent d'un espace à l'autre (`UserWorkspaceSettings.myDay`, champ JSON, une ligne par utilisateur et par espace). Ce sont des filtres de la page : ils ne changent ni les tâches du jour ni le placement ci-dessus.

| Réglage | Champ | Par défaut |
| ------- | ----- | ---------- |
| Tâches affichées | `tasks` | oui |
| Routines affichées | `routines` | oui |
| Créneaux et éphémérides affichés, avec les anniversaires | `schedules` | oui |
| Calendriers masqués (ceux de l'espace) | `hiddenCalendarIds` | aucun : tous affichés |
| Créneaux et éphémérides masqués, un par un : de l'espace, ou des types abonnés d'un autre espace (ni archivés, ni d'un type archivé, dans leur espace : les autres ne sont pas proposés) | `hiddenScheduleIds` | aucun : tous affichés |
| Filtre de chaque sorte d'éléments : `events`, `tasks`, `routines`, `slots`, `ephemerides` (et `timers`, gardé vide : la page n'a pas de chronos) | `filters` | aucun filtre |

- Ce que la page masque par ces réglages : voir [Ma journée](../../features/activities/my-day.md#page--ma-journée--my-day).
- Un créneau masqué ou écarté par le filtre compte toujours pour les fenêtres (le placement ne change pas).
- Les créneaux et les calendriers sont enregistrés par ceux qui sont **masqués** : un créneau ou un calendrier créé ensuite est affiché.
- Jamais choisis : les valeurs par défaut. Lecture (`readMyDaySettings`, le schéma d'une vue de l'agenda réduit à ces champs) : un champ absent ou invalide prend sa valeur par défaut (une liste d'ids qui n'en est pas une, ou de plus de 500 ids : aucun masqué ; un filtre invalide : aucun filtre), une clé inconnue est ignorée, quelle qu'elle soit.
- Un calendrier ou un créneau supprimé depuis n'est pas une erreur : son id reste enregistré, sans effet.
- Enregistrement : tout le jeu à la fois (`updateMyDaySettings`), lu par `myDaySettingsSchema` comme une vue de l'agenda (un champ invalide prend sa valeur par défaut) ; les ids ne sont pas comparés aux calendriers et créneaux de l'espace. Envoi par l’écran (enregistrements coup sur coup, valeur tapée enregistrée en quittant son champ) : voir [Code web de « Ma journée »](../../web/features/activities/my-day.md).
- Accès : un utilisateur ne lit et n'écrit que **ses** réglages (l'utilisateur de la session, jamais un id envoyé), et seulement dans l'espace de la requête dont il est membre (il y a son profil « Moi », voir [Personnes](../cross-cutting/people.md#-moi-)) ; sinon « Espace introuvable. » (`NOT_FOUND`). Supprimer l'espace ou l'utilisateur supprime ses réglages.
