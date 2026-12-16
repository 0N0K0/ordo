# Code web : espaces

Tous les fichiers de `apps/web/src/features/workspaces/` : requête des espaces, espace actif, changement d’espace par fenêtre, sélecteur, gestion, notifications des autres espaces et garde des pages PRO. Fonctionnalités : [Espaces](../../../features/cross-cutting/workspaces.md) ; règles : [Règles des espaces](../../../business-rules/cross-cutting/workspaces.md).

## `api/`

### `api/index.ts`

| Export                                | Rôle                                                                                                                                                                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Workspace`                           | Type d’un espace de la requête `Workspaces` (`id`, `label`, `kind`, `position`, `notifyElsewhere`, `weekStart`, `weekEnd`).                                                                                                                |
| `NotificationSource`, `WorkspaceKind` | Types GraphQL réexportés (`MAILS`, `PRO` / `PERSO`).                                                                                                                                                               |
| `workspacesQueryKey`                  | Clé `['workspaces']`, réexportée de `api/query-keys` ; lue aussi par `api/current-week.ts` (semaine de l’espace actif).                                                                                                                                                            |
| `useWorkspaces()`                     | Requête `Workspaces` + `currentWorkspaceId`, `staleTime: Infinity` ; à la réception, appelle `rememberWorkspace(currentWorkspaceId)` pour épingler les requêtes de l’onglet.                                                               |
| `useActiveWorkspace()`                | `{ workspace, perso }` : l’espace affiché et s’il est personnel. Utilisé par toutes les vues qui diffèrent en PERSO (barre latérale, formulaires de projet, accueil, agenda, trésorerie, achats, tableaux de bord, bénéficiaires…).        |
| `PersonalSwitchLosses`, `fetchPersonalSwitchLosses(id)` | Ce qu’un espace perd en devenant personnel (requête `PersonalSwitchLosses` : `dashboards`, `charts`, `trimmedCharts`), lu juste avant la confirmation. Utilisé par `WorkspacesManager`. |
| `useWorkspaceMutations()`             | `{ create, update, setNotifications, setWeek, move, remove }` (`useInvalidatingMutation`) ; `update` invalide aussi `dashboardsKey` (un espace devenu personnel perd la facturation de ses tableaux de bord) ; toutes invalident `workspacesQueryKey`, sauf `setWeek` qui invalide tout le cache (« cette semaine » change partout). `create` rend l’id créé. |

### `api/switch.ts`

Mémoire de l’espace de la fenêtre. Effets de bord au chargement du module : épingle les requêtes sur l’espace de la fenêtre (`sessionStorage`) dès la première requête, et remet le cookie sur cet espace quand la fenêtre reprend le focus ou redevient visible (`reclaimCookie`).

| Export                       | Rôle                                                                                                                                                                                                                                                                       |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rememberWorkspace(id)`      | Mémorise l’espace de la fenêtre (`sessionStorage` `ordo.workspace`), pose le cookie `ordo_workspace` (un an, `samesite=lax`, lu par l’API pour les liens et téléchargements) et épingle les requêtes (`pinWorkspace` de `api/graphql-client`). Appelé par `useWorkspaces`. |
| Ouverture dans un espace (interne `askedWorkspace`, `WORKSPACE_PARAM` = `ordo-workspace`) | Une adresse `?ordo-workspace=<id>` (notification poussée ouverte app fermée, `public/push-sw.js`) : l’espace est mémorisé (`rememberWorkspace`) avant la première requête et le paramètre retiré de l’adresse. |
| `switchWorkspace(id, path?)` | Ouvre un autre espace dans cette fenêtre seulement : mémorise puis recharge sur `path`, par défaut la même page vue depuis l’autre espace (`samePageElsewhere`). Utilisé par le sélecteur, la gestion, `ElsewhereNotifier`, `MailWatcher`, `CalendarItemPreview` (agenda, aperçu d’un évènement d’un autre espace).     |

Internes : `COOKIE`, `WINDOW_KEY`, `windowWorkspace`, `setCookie`, `ITEM_PAGES` (pages d’un élément → page de leur liste : projet et client → accueil, document comptable → `/accounting`, liste d’achats → `/shopping`), `KEPT_PARAMS` (`tab` seulement), `samePageElsewhere`, `reclaimCookie`.

## `components/`

### `components/ElsewhereNotifier.tsx`

- `ElsewhereNotifier()` : ne rend rien de visible ; monte un `ElsewhereWorkspace` (interne) par autre espace (tous : alarmes et rappels sonnent quel que soit l'espace ouvert). Monté dans `app/layout/AppLayout.tsx`.
- `ElsewhereWorkspace({ workspace })` (interne) : pour un espace fermé, via `executeIn(id, …)` (requêtes dans un autre espace) :
  - toujours, requête `ElsewhereAlarms` (alarmes avec tâche et projet, projets avec leur parent, chronos en cours avec leur projet et leurs tâches, pour les alarmes de durée) toutes les 60 s (`ALARMS_MS`) ; `dueAlarms` / `ringAlarm` (de `features/alarms/components/ring`) toutes les 15 s (`TICK_MS`) ; `ElsewhereMarkAlarmFired` marque l'occurrence sonnée ; liens via `alarmTarget` ;
  - toujours, `fetchCalendarEvents` de J-1 à J+31 (`reminderDayRange`) et requête `ElsewhereReminders` (tâches et routines avec leurs rappels, `reminderOccurrences`, moments ; éphémérides `workSchedules` et `birthdays`) toutes les 5 min (`CALENDAR_MS`) ; `ringReminders`, `ringTaskReminders` (liens `alarmTarget`), `ringRoutineReminders` (sans report ni « Marquer comme faite »), `ringEphemerisReminders` et `ringBirthdayReminders` (lien vers l’agenda de cet espace) ;
  - `MAILS` choisi : rend `MailWatcher` (de `features/mail`) pour cet espace.
  - Chaque lien de notification appelle `switchWorkspace(id, path)` ; leurs libellés viennent de `calendarRingPage(label)`, `routinesRingPage(label)`, `workspaceRingPage(label)` (`@ordo/shared`, les mêmes que les sonneries poussées par le serveur).

### `components/WorkspaceGate.tsx`

`WorkspaceGate({ children })` : n’affiche les pages qu’une fois `useWorkspaces` chargé (pages différentes en PERSO, requêtes épinglées d’abord) ; sinon `FullPageLoader` « Chargement de l’espace » ou `ErrorAlert`. Utilisé par `AppLayout`.

### `components/WorkspaceKindIcon.tsx`

`WorkspaceKindIcon({ kind })` : mallette (`BriefcaseIcon`, « Professionnel ») ou maison (`HouseLineIcon`, « Personnel »). Utilisé par le sélecteur et la gestion.

### `components/WorkspacesManager.tsx`

- `WorkspacesManager()` : `SettingsGrid` avec la section « Espaces » (une ligne par espace) et « Nouvel espace » (libellé limité à `TEXT_MAX`, type par défaut `PERSO`, toast « Espace créé. »). Utilisé par `SettingsPage` (onglet `workspaces`) et le panneau ouvert depuis le sélecteur.
- `WorkspaceRow({ workspace, index, count, current, fallbackId })` (interne) : type (`SegmentedControl`, désactivé pendant le compte ; passer en personnel compte d’abord ce qui part, `fetchPersonalSwitchLosses`, son refus ou son échec en toast d’erreur, et le fait confirmer par `confirmDestructive` avec `personalSwitchRisks` quand quelque chose part), menu `InlineActions` (« Renommer » via `openLabelForm` + `workspaceLabelSchema`, `moveEntries`, « Ouvrir »), `RemoveButton` + `confirmDestructive` (bascule sur `fallbackId` si l’espace ouvert est supprimé), puces des notifications (`Chip.Group`). La semaine de l’espace se règle dans les paramètres de l’agenda (`WeekSettings`, voir [Agenda](../activities/calendar.md)).
- Constantes internes : `KINDS`, `SOURCES`, `WEEKDAYS`.

### `components/WorkspaceSwitcher.tsx` (+ `WorkspaceSwitcher.module.css`)

`WorkspaceSwitcher({ variant = 'button' | 'text' })` : menu `ActionsMenu` (au survol) des espaces, l’actuel coché, et « Gérer les espaces… » ; cible bouton (`AppLayout`, téléphone) ou texte (`app/layout/HeaderTitle.tsx`). Interne : `openWorkspacesManager()` (`openFormPanel('Espaces', …, 'lg')`).

### `components/ProOnly.tsx`

`ProOnly({ children })` : garde de route ; en PERSO, `PageMessage` « Indisponible dans un espace personnel ». Utilisé par `app/router.tsx` pour `/accounting`, `/accounting/imported/:id`, `/accounting/:id` et `/clients/:id`.

## `lib/`

### `lib/personal-losses.ts`

- `personalSwitchRisks(label, losses)` : risques de la confirmation d’un espace qui devient personnel : tableaux de bord de la facturation et graphiques de facturation supprimés, autres graphiques qui perdent leurs jeux de données de facturation, comptés (`countWith`, `countOf` ; « autres » seulement à côté de graphiques supprimés).
- `losesSomething(losses)` : quelque chose part (la confirmation est demandée alors).

Utilisés par `WorkspacesManager`.

## `pages/`

