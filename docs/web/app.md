# Application web : démarrage, routes, mise en page

Squelette de l'application web : point d'entrée et fournisseurs, routeur, registre des pages et de leurs adresses, thème, mise en page de la zone connectée (en-tête, barre latérale, actions rapides, réglages de page, panneaux), invite de mise à jour, styles globaux ; puis les conventions de code du web. Sources : `apps/web/src/main.tsx`, `apps/web/src/app/**`, `apps/web/src/styles/**`, `apps/web/eslint.config.js`.

## Point d'entrée (`main.tsx`)

Charge les styles Mantine (en couches : core, notifications, dates, tiptap, charts), la langue `fr` de dayjs, puis les styles globaux (`styles/*.css`). Monte, dans cet ordre :

1. `MantineProvider` (thème `theme`, `defaultColorScheme="auto"` : suit `prefers-color-scheme`) ;
2. `QueryClientProvider` (`queryClient` de `api/query-client`) ;
3. `WeekDatesProvider` (sélecteurs de dates en français, semaines du lundi au dimanche) ;
4. `IconContext.Provider` (`iconDefaults` des icônes Phosphor) ;
5. `Notifications` en haut à droite (toasts, voir [components/feedback/notify](components/feedback.md#toasts-notifytsx)), `UpdatePrompt`, puis `RouterProvider` (`router`).

Si le code d'une page n'existe plus sur le serveur (nouvelle version déployée depuis le chargement), l'évènement `vite:preloadError` recharge l'application, une seule fois par onglet (`sessionStorage`, clé `ordo-reloaded`).

Juste avant de monter l'application, `main.tsx` pose l'attribut `data-app-started` sur `<html>` : l'application a démarré, son toast de mise à jour (`UpdatePrompt`) prend le relais.

**Version cassée au chargement (`public/boot-rescue.js`).** Script classique, hors du bundle, chargé par `index.html` avant l'application (fichier séparé : la politique de sécurité refuse les scripts écrits dans la page). Une erreur avant le démarrage (évènement `error` ou `unhandledrejection` sans `data-app-started`, par exemple une erreur à l'évaluation d'un module) empêcherait le toast de jamais s'afficher, et le service worker continuerait de servir cette version. Le script passe alors à la nouvelle version : celle qui attend dans le service worker, ou celle qu'il cherche aussitôt (`registration.update()`), par le message `SKIP_WAITING` qu'écoute le service worker généré, puis recharge la page quand elle prend la main. Une seule fois par onglet (`sessionStorage`, clé `ordo-boot-rescued`) : une version encore cassée ne boucle pas.

## Routes (`router.tsx`)

`router` : routeur `createBrowserRouter` de `react-router`. Les chemins viennent de `PAGES` et `AUTH_PATHS` (`routeOf`).

Les pages sont chargées à la demande (`lazyNamed`, voir [lib/lazy](lib.md#lazyts)) : l'application démarre avec les mises en page, la garde, `LoginPage` et `NotFoundPage` seulement ; chaque page arrive avec son code à sa première ouverture, sous le `Suspense` de sa mise en page (`DetailSkeleton` dans `AppLayout`, `FormSkeleton` dans `AuthLayout`). Le build sépare aussi `react` et `mantine` dans leurs propres fichiers (`vite.config.ts`, `codeSplitting`), pour qu'un déploiement qui ne change que l'application les laisse en cache.

Zone connectée : garde `RequireAuth` (`features/auth/components/AuthGuards`), puis `AppLayout`.

| Route                      | Page                   | Remarque                               |
| -------------------------- | ---------------------- | -------------------------------------- |
| `/`                        | `HomePage`             | Accueil                                |
| `/my-day`                  | `MyDayPage`            | Ma journée                             |
| `/tasks`                   | `TasksPage`            |                                        |
| `/tasks/automations`       | `TaskAutomationsPage`  | Automatisations des tâches             |
| `/time`                    | `TimePage`             | Chronos                                |
| `/account`                 | `AccountPage`          | Mon compte                             |
| `/alarms`                  | `AlarmsPage`           |                                        |
| `/shopping`                | `ShoppingPage`         | Achats                                 |
| `/shopping/:id`            | `ShoppingListPage`     | Liste d'achats                        |
| `/shopping/orders/:id`     | `ShoppingOrderPage`    | Commande                              |
| `/lists`                  | `ListsPage`           | Listes                                 |
| `/lists/:id`              | `ListPage`            | Liste                                  |
| `/sheets/*`               | `MovedPage`           | Ancienne adresse des listes : renvoie à `/lists/…` (même suite, même requête) |
| `/stock`                   | `StockPage`            | Inventaire                             |
| `/routines`                | `RoutinesPage`         |                                        |
| `/mail`                    | `MailPage`             | Mails                                  |
| `/calendar`                | `CalendarPage`         | Agenda                                 |
| `/accounting`              | `AccountingPage`       | Facturation, `ProOnly`                 |
| `/accounting/imported/:id` | `ImportedDocumentPage` | Document importé, `ProOnly`            |
| `/accounting/:id`          | `DocumentPage`         | Document de facturation, `ProOnly`     |
| `/treasury`                | `TreasuryPage`         | Trésorerie                             |
| `/dashboards`              | `DashboardsPage`       | Tableaux de bord                       |
| `/documents`               | `LibraryPage`          | Documents (bibliothèque, à réécrire)   |
| `/settings`                | `SettingsPage`         | Paramètres (`features/projects/pages`) |
| `/clients/:id`             | `ClientPage`           | Client, `ProOnly`                      |
| `/projects/:id`            | `ProjectPage`          | Projet                                 |

`ProOnly` (`features/workspaces/components`) réserve la page aux espaces professionnels (voir [Espaces et accès](../business-rules/cross-cutting/workspaces-and-access.md)).

Hors zone connectée, dans `AuthLayout` :

- avec la garde `RequireGuest` (déconnecté seulement) : `/login` (`LoginPage`), `/forgot-password` (`ForgotPasswordPage`) ;
- accessibles connecté ou non (liens reçus par mail) : `/reset-password` (`ResetPasswordPage`), `/confirm-email` (`ConfirmEmailPage`).

Toute autre adresse : `NotFoundPage`. Voir [Fonctionnalités : authentification](../features/cross-cutting/auth.md).

## Registre des pages et adresses (`pages.ts`)

- `PAGES` : pages de l'application, un seul endroit pour leur adresse, leur nom (menu, en-tête, titre) et leur icône (menu) : `home` « Accueil » `/`, `myDay` « Ma journée » `/my-day` (icône soleil), `tasks` « Tâches », `routines` « Routines », `calendar` « Agenda », `time` « Chronos », `alarms` « Alarmes », `shopping` « Achats », `lists` « Listes », `stock` « Inventaire », `accounting` « Facturation », `treasury` « Trésorerie », `mail` « Mails », `documents` « Documents », `dashboards` « Tableaux de bord », `settings` « Paramètres », `account` « Mon compte ». Clients et projets affichent leur propre nom. Les adresses de l’accueil, des tâches, des routines, de l’agenda, des alarmes et du compte viennent de `APP_PATHS` (`@ordo/shared` : ce sont aussi les liens des sonneries poussées par le serveur).
- `PageKey` (type) : clé d'une page.
- `AUTH_PATHS` : `login`, `forgotPassword`, `resetPassword`, `confirmEmail`.
- `OVERDUE_INVOICES_PATH` (`/accounting?tab=overdue`), `documentsTabPath(type = 'QUOTE')` (`/accounting?tab=<type>` : retour d’un document, d’Ordo ou importé, vers l’onglet de son type), `PENDING_QUOTES_PATH` (`/accounting?tab=QUOTE`, « Devis en attente » de l’accueil), `TASK_AUTOMATIONS_PATH` (`/tasks/automations`), `GITHUB_SETTINGS_PATH` (`/settings?tab=github`), `SHOPPING_LISTS_PATH` (`/shopping`, l’onglet « Listes d’achats » étant le premier), `STOCK_PRODUCTS_PATH` (`/stock?tab=products`, l’onglet « Produits » de l’inventaire : le chiffre « Produits manquants » de l’accueil), `STOCK_LOTS_PATH` (`/stock?tab=stock`, l’onglet « Stock » : la carte « Bientôt périmés »), `SAVED_COUNTDOWNS_PATH` (`/alarms?tab=countdowns`, la colonne « Minuteurs »).
- `routeOf(path, sub?)` : route du routeur (adresse sans barre initiale, plus un sous-chemin : `accounting/:id`).
- `pageOfPath(pathname)` : page d'un chemin par son premier segment (une sous-page appartient à sa page) ; `null` pour un client, un projet ou une page inconnue.
- `PROJECT_ROUTE` (`/projects/:id`), `CLIENT_ROUTE` (`/clients/:id`) : routes, aussi pour `useMatch`.
- Aides d'adresse : `projectPath(id, tab?)`, `calendarPath(date)`, `clientPath(id)`, `taskPath(task)` (onglet tâches du projet avec la tâche ouverte, ou « Tâches » pour une tâche sans projet ; `projectPath` et `taskPath` réexportés de `@ordo/shared`), `mailPath(account, folder, uid?)`, `documentPath(id, imported?)`, `listPath(id)`, `shoppingListPath(id)`, `timePath(taskId)`.
- `OLD_LISTS_ROUTE` (`/sheets/*`) : ancienne adresse des listes et de chacune, renvoyée à la nouvelle par `MovedPage` (les liens enregistrés avant restent bons) ; `movedPath(to, { rest, search, hash })` : la nouvelle adresse d'une page déplacée, suivie du reste de l'ancien chemin, de la requête et de l'ancre (testé par `apps/web/test/moved-path.test.ts`).
- `ALARM_PARAMS` (`edit`, `new`, `task`), `alarmEditPath(id)` (`/alarms?edit=<id>` : l'alarme ouverte dans sa carte, à modifier sur place), `newAlarmPath(taskId?)` (`/alarms?new=1`, `&task=<id>` : la carte d'une nouvelle alarme en haut, sa tâche, son projet et son libellé préremplis) : une alarme se modifie et se crée sur la page « Alarmes » seulement (garde eslint sur `AlarmForm` dans un panneau). Lus par `AlarmsPage` (`useParamsRequest`) ; on y mène par `useAlarmPage` seulement (garde eslint sur `navigate(alarmEditPath|newAlarmPath(…))`).
- `settingsPath(path, section?)` : adresse d'une page avec ses réglages ouverts, sur un onglet (`/mail?settings=1`, `/accounting?settings=1&section=company` ; noms des paramètres : `SETTINGS_PARAM` de `components/page/page-settings`, `SETTINGS_TAB_PARAM` de `components/tabs`).

eslint interdit d'écrire ces adresses à la main (voir [Conventions](#conventions)).

## Thème et fournisseurs

- `theme.ts` : `theme` (Mantine `createTheme`) : icône de visibilité des mots de passe (`VisibilityToggleIcon`) ; formats lisibles des sélecteurs de dates (`PICKER_FORMATS` de `lib/format` au lieu de « October 20, 2026 ») pour `DatePickerInput`, `DateTimePicker`, `MonthPickerInput`, `YearPickerInput` ; `TimePicker` toujours en 24 h, libellés « Heures » / « Minutes ». `Combobox` (sous chaque `Select`, `MultiSelect`, `Autocomplete`…) : ses options ne sont dessinées que lorsque sa liste est ouverte (`keepMounted: false` ; Mantine les garde montées, cachées, par défaut : chaque sélecteur d’un formulaire redessinait toutes ses options à chaque touche tapée). `iconDefaults` : props par défaut des icônes Phosphor (`size: '1.25em'`, `weight: 'regular'`).
- `VisibilityToggleIcon.tsx` : `VisibilityToggleIcon`, œil / œil barré du champ mot de passe, à la taille `--psi-icon-size`.
- `WeekDatesProvider.tsx` : `WeekDatesProvider`, `DatesProvider` en français dont les semaines commencent toujours le lundi (`firstDayOfWeek: 1`), quelle que soit la semaine de l'espace.
- `MovedPage.tsx` : `MovedPage({ to })`, ancienne adresse d'une page déplacée : `Navigate` (remplace l'entrée de l'historique) vers `movedPath` : `to`, la suite du chemin, la requête et l'ancre gardées.
- `NotFoundPage.tsx` : `NotFoundPage`, page 404 : `PageMessage` code « 404 », « Page introuvable », « L'adresse demandée n'existe pas ou a été déplacée. », retour à l'accueil.
- `UpdatePrompt.tsx` : `UpdatePrompt`, enregistre le service worker (PWA, `virtual:pwa-register/react`), cherche une nouvelle version toutes les heures et, une fois téléchargée, affiche un toast d'information « Nouvelle version d'Ordo » / « Rechargez pour l'utiliser. » avec le bouton « Recharger » (`RELOAD_ACTION`, voir [toasts](components/feedback.md#toasts-notifytsx)). Ne rend rien.

## Mise en page de la zone connectée (`layout/`)

### `AppLayout`

Mise en page de la zone connectée (`AppShell` Mantine), une fois l'espace connu (`WorkspaceGate` de `features/workspaces`). Enveloppée dans `ModalsProvider` (modales centrées, bouton « Fermer ») et `PageSettingsContext`.

- En-tête de 56 px, grille à trois colonnes (côtés égaux, milieu centré tant qu'il tient) :
  - à gauche : `Burger` (« Masquer / Afficher la barre latérale »), `HeaderClock`, et sur téléphone seulement le `WorkspaceSwitcher` ;
  - au milieu (à partir de la tablette) : `HeaderTitle` ;
  - à droite : `CountdownWidget` (minuteurs en cours) et `TimerWidget` (chronos en cours), pas sur téléphone, `SettingsButton`, `QuickActions`, puis le menu du compte (bouton tertiaire au nom d'utilisateur, ouvert au survol : « Mon compte », séparateur, « Me déconnecter »).
- Barre latérale de navigation (`AppShell.Navbar` « Clients et projets ») : `Sidebar` de `features/projects` ; redimensionnable (`useResizablePanel` + `SIDEBAR_PANEL`, poignée `ResizeHandle` à droite, pas sur téléphone) ; état ouvert gardé dans `localStorage` (`ordo.sidebar.opened`, propre à chaque fenêtre) ; sur téléphone, tiroir fermé après chaque navigation. Un seul état ouvert pour les règles mobile et bureau (au point de rupture exact, Mantine applique les deux).
- Réglages de page à droite (`AppShell.Aside`) : `SettingsAside` + `SettingsOverlay`, ouverts si le paramètre d'URL `settings=1` est présent et que la page a des réglages ; redimensionnables (`SETTINGS_PANEL`).
- Services globaux montés dans la mise en page (ne rendent rien de visible hors toasts) : `AlarmCenter` (fait sonner les alarmes et les rappels des évènements, routines et tâches de l'espace ouvert), `ElsewhereNotifier` (notifications des autres espaces : alarmes, rappels, nouveaux mails, selon leurs réglages), `MailWatcher` (nouveaux mails de l'espace ouvert), `TaskAutomationToasts` (les automatisations des tâches appliquées par un changement, avec « Annuler »). `WorkspaceGate` n'affiche la zone qu'une fois l'espace connu et les requêtes de l'onglet épinglées à lui (`pinWorkspace`).
- Jours à venir placés une seule fois pour tous les écrans qui les lisent (`DayBlocksProvider` de `features/calendar`, autour de l'`AppShell` : l'agenda, « Ma journée », le tableau et le panneau des tâches).
- Contenu (`AppShell.Main`) : la page (`Outlet`, pleine largeur), puis `TaskPanel` (la tâche de `?task=…`, par-dessus toute page) et `SidePanelHost` (formulaires du panneau latéral).
- Pendant un redimensionnement : `data-resizing` (curseur `col-resize`, pas de sélection ni d'animation).

Styles (`AppLayout.module.css`) : marges horizontales de page `--page-gutter` 16 px (téléphone), 32 px (tablette, 48em), 48 px (bureau, 70em) ; `--onoko-sticky-top` sur le contenu : où colle en haut de la page ce qui y reste pendant qu'elle défile (la barre d'un tableau), sous l'en-tête de l'app (sous les onglets de la page quand ils collent, `PageTabs`) ; l'aside des réglages se pose par-dessus la page (ombre `xl`) sans la rétrécir ; classes `phoneOnly` et `fromTablet`.

### En-tête

- `HeaderClock` : date et heure à gauche, au-dessus de la barre latérale : « Mer. 11 nov. 07:52 » (`fmt.weekday` capitalisé, `fmt.time`), rafraîchies à la minute (`useNow`) ; masquées sur téléphone.
- `HeaderTitle` : milieu de l'en-tête à partir de la tablette (`nav` « Emplacement ») : l'espace (`WorkspaceSwitcher variant="text"`, menu au survol pour changer d'espace ou les gérer), puis, chacun après « | », le nom de la page (`pageOfPath`), ou pour un projet son client et ses projets parents en liens puis son nom, ou pour un client son nom. Hook interne `useCrumbs` (arbre `useProjectTree`, parents par `ancestorsOf`, arrêt sur un cycle). Miettes longues coupées par « … ».
- `QuickActions` : menu de création de l'en-tête « Ajouter » (bouton `secondary` `xs`, « + » seul sous 29em), ouvert au survol, sur toutes les pages : « Tâche », « Évènement », « Routine », « Chrono » (les chronos en cours continuent : plusieurs tournent à la fois), « Minuteur » (`openCountdownForm`), « Alarme » (la page « Alarmes », la carte d’une nouvelle alarme ouverte : `useAlarmPage`), « Mail », « Devis » (pas en espace personnel). Sur une page projet, le projet (et son client pour un devis) est présélectionné ; sur « Ma journée », « Tâche » (« Ouverture » et « Échéance ») et « Évènement » (toute la journée, dans le premier calendrier affiché) et « Routine » (« Première fois ») sont préremplis avec le jour affiché, comme « Ajouter » de la page (`usePageAddDay`, `useDayAdd`, voir [Règles de « Ma journée »](../business-rules/activities/my-day.md#ajouter-un-élément-du-jour)). Désactivé tant que le contexte des tâches n'est pas chargé. Utilise `useDayAdd` (tâche, évènement, routine), `openTimerForm`, `openCountdownForm`, `useAlarmPage`, `useMailComposer`, `openNewDocument`. Voir [Accueil et navigation](../features/cross-cutting/home.md).
- `SettingsButton` : bouton ⚙ (`IconAction` `light`, `aria-expanded`) qui ouvre ou ferme les réglages de la page, toujours au même endroit (avant « Ajouter ») ; absent sur une page sans réglages. Infobulle : le titre des réglages, ou « Fermer ».

### Réglages de page

Les réglages et le jour d’une page (`PageSettingsContext`, `useSettingsOpened`, `PageSettings`, `PageAddContext`, `usePageAddDay`, `useProvideAddDay`) sont des briques communes, dans `components/page/` ([Structure des pages](components/page.md#réglages-et-jour-dune-page)) : `AppLayout` pose leurs contextes, `SettingsButton`, `SettingsAside` et `QuickActions` les lisent.

- `SettingsAside` : aside de droite : poignée de redimensionnement à gauche (pas sur téléphone, où il prend toute la largeur), en-tête `PanelTitle` (titre, ou « Paramètres ») + bouton « Fermer les paramètres », corps défilant où la page dessine ses réglages.
- `SettingsOverlay` : voile sur le contenu pendant que les réglages sont ouverts (l'en-tête et la navigation restent utilisables) ; un clic dessus ou Échap ferme les réglages (Échap ignoré si un dialogue, une liste ou un menu est ouvert par-dessus). Couleur `--onoko-overlay-color` (tirée des tokens de couleur), fondu de 150 ms.

### Panneaux redimensionnables

`useResizablePanel`, `ResizeHandle` et `panel-widths.ts` (`SIDEBAR_PANEL`, `SETTINGS_PANEL`) sont dans `components/panels/` (la barre de navigation, les réglages de page et le panneau latéral les utilisent) : voir [Panneau latéral et modales](components/panels.md#panneaux-redimensionnables).

## Styles globaux (`styles/`)

- `layers.css` : ordre des couches CSS : `mantine`, puis `app` (styles de l'application), puis `states` (états communs).
- `tokens.css` : variables du système de design (couche `app`) :
  - `--onoko-vertical-step` : 24 px, rythme vertical ;
  - `--onoko-dragging-opacity` : 0,5 (élément glissé) ;
  - `--onoko-muted-opacity` : 0,5 (atténué : archivé, fait, fermé ou laissé de côté ; les tâches fermées sont atténuées) ;
  - `--onoko-disabled-opacity` : 0,4 ;
  - `--onoko-planned-opacity` : 0,6 et `--onoko-planned-typed-opacity` : 0,25 (créneaux planifiés de l'agenda) ;
  - `--onoko-pulse-opacity` : 0,35 (chrono en cours) ;
  - `--onoko-stale-opacity` : 0,6 (liste en cours de rafraîchissement) ;
  - `--onoko-overlay-color` : voile sous un panneau (le neutre le plus sombre de la palette à 35 %, pas de noir pur) ;
  - `--onoko-transition` : 150 ms `ease`, les petites transitions (survol, révélation, pliage).
- `breakpoints.json` : `tablet` 48em, `desktop` 70em, `gridSm` 29em, `heightMd` 67.5em ; lu par `postcss.config.cjs` (variables `$tablet-breakpoint`, `$desktop-breakpoint`, `$grid-sm-max`) et par `useIsPhone`, `useIsBelowDesktop`.
- `reveal.css` : un élément `[data-reveal]` (actions de ligne, poignée, case) reste caché jusqu'au survol, au focus ou au menu ouvert de son hôte `[data-reveal-host]` ; toujours visible sur écran tactile.
- `drop.css` (couche `states`) : futur parent d'un élément glissé (`[data-drop-target]` dans un tableau, `[data-drop='INSIDE']` dans un arbre) teinté et encadré de la couleur primaire.
- `tabs.css` : les onglets horizontaux restent sur une ligne et défilent de côté quand la place manque (sauf les onglets de page `PageTabs`) ; la ligne sous les onglets est dessinée par la liste.
- `dialogs.css` : `overflow-y: auto !important` sur le contenu des modales et le corps du panneau latéral, la partie qui y défile (les gestionnaires de mots de passe mettent `overflow: visible` en style en ligne). ; `scroll-padding-block-end: var(--onoko-dialog-footer-room, 0px)` sur les mêmes (la hauteur réelle du pied, publiée par `DialogFooter` sur ce qui défile au-dessus de lui) : un champ atteint au clavier défile au-dessus du pied, pas dessous (la barre des paramètres fait de même sur sa zone qui défile, `SettingsAside.module.css`).
- `scroll.css` : `scroll-padding-block-start` de la page (`html`) : l’en-tête de l’app, et en densité large les onglets de la page (`--onoko-page-tabs-height`) et la barre d’un tableau de la page (`--onoko-table-bar-height`, sa hauteur réelle) : un champ ou une cellule atteint au clavier défile sous ce qui colle en haut, pas dessous.

## Conventions

Règles de tout changement du web, en plus de `CLAUDE.md` ; les briques communes et leur rôle sont dans `docs/web/` et `docs/shared/`, les redondances qui restent dans `docs/code-redundancies.md`.

### Dossiers

- `src/app/` : démarrage, routes, registre des pages, thème, mise en page (ce document).
- `src/features/<feature>/` : code d'une fonctionnalité, en `api/` (requêtes et mutations), `pages/`, `components/`, `hooks/`, `lib/` (fonctions pures). Features : `account`, `accounting`, `alarms`, `auth`, `beneficiaries`, `calendar`, `comments`, `dashboards`, `documents`, `geo`, `github`, `home`, `library`, `mail`, `projects`, `routines`, `lists`, `shopping`, `stock`, `tasks`, `time`, `treasury`, `workspaces`. Voir `docs/web/features/`.
- `src/components/<groupe>/` : briques communes rangées par rôle, jamais par domaine (les briques génériques nommées d’après ce qu’elles manipulent, `address`, `comments`, `files`, `markdown`, `people`, `recurrence`, `inheritance`, `money`, `tree`, restent ainsi) : `actions`, `address` (vide), `comments`, `data-table` (en sous-dossiers `cells`, `selection`, `table`, `toolbar`, `views`), `dialogs`, `dnd`, `feedback`, `files`, `filters`, `inheritance`, `inputs`, `items`, `markdown`, `money`, `page`, `panels`, `people`, `recurrence`, `settings`, `tabs`, `tree`. Voir `docs/web/components/`.
- `src/lib/` : fonctions et hooks transverses (voir [lib](lib.md)).
- `src/styles/` : styles globaux ; `src/graphql/` : code généré (codegen), ignoré par eslint.
- Une brique commune (`components/`, `api/`, `hooks/`, `lib/`) ne dépend ni d'une feature ni de `app/` (règles eslint `NO_FEATURES`, `NO_APP`, sans exception). Le sens des dépendances entre les dossiers est dans [Architecture](../architecture.md).
- La bibliothèque de documents (`features/library`) sera réécrite : ne pas y toucher (règles `no-restricted-syntax` désactivées pour elle).

### Une brique par rôle

- Chercher ce qui existe avant d'écrire (`components/**`, `api/**`, `hooks/**`, `lib/**`, `@ordo/shared`) ; à la deuxième copie, extraire une brique commune dans le dossier de son domaine, dans le même changement ; étendre une brique plutôt que d'en écrire une variante.
- Chaque nouvelle brique qui remplace un motif écrit à la main reçoit la règle eslint qui interdit l'ancien motif.
- Doublons : `npm run dup` (jscpd) ne doit pas signaler plus de copies qu'avant.
- Tous les tableaux de données sont un seul `DataTable` (voir [Tableaux de données](components/data-table.md)).

### Formulaires et modales

- Tout formulaire s'ouvre dans le panneau latéral de droite : `openFormPanel(title, render)` (voir [Panneaux](components/panels.md)) ; renommer passe par `openLabelForm`.
- Le panneau de détail d'un élément existant s'enregistre champ par champ : `useFieldSave` ([Hooks](hooks.md#use-field-savets)) et `SaveStatus`, sans bouton « Enregistrer » ; la création garde son formulaire et son bouton. Pour un élément récurrent, la portée est choisie une fois, à l'ouverture du panneau (`askScope`). Ainsi : tâches, routines, évènements, occurrences de routine de l'agenda, temps, alarmes ; dans l'économat, produits et éléments des achats, liste d’achats (« Modifier la liste d’achats »), livraisons, champs d'une liste ; la facturation et la trésorerie ; projets, clients, jalons, sprints, contributeurs, graphiques, boîtes mail, signatures, dossiers de recherche, éléments des listes de réglages, créneaux (et un créneau dans l'agenda), liaison GitHub. Restent des formulaires les actions faites une fois (utiliser une liste, enregistrer un inventaire, un paiement, une relance, réaliser une prévision, changer d'identifiant ou de mot de passe…). « Enregistrer » voulus dans un panneau de détail : celui de la numérotation des documents (changer un compteur demande une validation délibérée) et celui des champs qui ne valent qu’ensemble (`GroupSaveButton` : la connexion d’une boîte mail, les totaux d’un document importé, les documents réglés par un mouvement, les conditions de règlement avec l’échéance d’un devis ou d’une facture). Une question de portée fermée sans choix ouvre le panneau en lecture seule.
- **Tout formulaire de données** (création et détail d'un élément) suit la disposition commune `DetailLayout` : les tâches, routines et évènements (décrits ci-dessous), les produits et éléments des achats, les commandes et les livraisons, les boîtes mail, les dossiers de recherche et les graphiques des tableaux de bord, et dans les finances les documents importés, les factures récurrentes, les articles du catalogue, les coordonnées, services et contacts d'un client, les mouvements, les budgets et les relations, et dans les activités les temps passés, les créneaux et éphémérides, les jours d'un créneau et les occurrences de routine de l'agenda, les contributeurs, les membres, les projets, la création d’une tâche, les jalons et les sprints. Un en-tête (état, titre modifiable ou, sans libellé, le nom lu de ses champs, rattachement, mentions, « Enregistré », menu de toutes les actions), un contenu principal (description, relations, commentaires) et un côté fait de groupes titrés (`PanelGroup`). Exceptions : les formulaires courts d'un réglage (`SettingsItemForm` : libellé, couleur, image) ou de quelques champs d'en-tête, la création rapide d'une ligne de tableau, les pages d'un élément (`DetailHeader`), les panneaux d'action et les fenêtres de confirmation (voir [Panneaux](components/panels.md#detaillayouttsx)). Les formulaires qui ne la suivent pas encore sont listés dans [Écarts relevés](../discrepancies.md#formulaires-de-données-hors-de-la-disposition-commune).
- Panneaux d'une tâche, d'une routine et d'un évènement : une seule disposition, `DetailLayout` ([Panneaux](components/panels.md#detaillayouttsx)). En-tête : état (tâche ouverte / fermée et son numéro ; routine faite / à faire), titre modifiable comme dans tout formulaire (pas de bouton « Renommer »), menu « … » (toutes les actions de l'élément, dont « Dupliquer », « Archiver », « Supprimer » : pas de boutons en bas du panneau), projet, mentions (« Archivée », « Annulé », « Reporté ») et « Enregistré ». À gauche : description (son éditeur directement quand elle est vide), « Relations », répétition, « Commentaires ». À droite : des groupes titrés (`PanelGroup`, titres de `PANEL_GROUPS`) : « Classement » (statut, priorité, type ; catégories ; calendrier), « Parties prenantes » (assignés, bénéficiaires), « Charge » (tâche : effort, temps passé), « Planification » (routine : première fois, temps morts, temps passé), « Périodes » (tâche), « Dates et heures » (évènement, dans le panneau et non dans une fenêtre), « Lieu » (trajets, « Partir à … » seulement avec un trajet aller), « Alarmes » (rappels, minuteurs), « Ressources » (liens, achats, listes). Panneau étroit ou téléphone : la colonne de droite passe sous la gauche. La création garde la même disposition, avec ses boutons en bas.
- Une modale ne sert qu'aux confirmations et questions, aux sous-formulaires d'un champ ouverts depuis le panneau (répétition, exceptions, horaires) et à l'aperçu en lecture d'un élément de l'agenda (`ItemPreview`, « Modifier » ferme la modale et ouvre le panneau) : `openModal` (ou la modale de répétition), boutons toujours visibles dans son pied (`DialogFooter`), et pour toute action destructive `confirmDestructive` (risques, « Cette action est irréversible. », bouton de confirmation rouge à gauche puis « Annuler » à droite, en bas à droite).
- Boutons de bas de formulaire : `FormActions` (« Annuler » puis l'action, « Supprimer » à gauche dans `danger`).
- Dates : un seul champ par rôle, de `components/inputs` ([Champs de saisie](components/inputs.md#dates-et-périodes)) : un jour `DateField`, un jour et son heure `DateTimeField` (la journée entière : `DateField`), un mois `MonthField`, une période (un début et une fin ensemble) `PeriodField`, un seul champ « du … au … » dont chaque bout est facultatif quand il l'est ; chaque sélecteur met en avant le jour du jour et offre « Aujourd’hui » (« Ce mois-ci » pour un mois), les semaines commencent le lundi (`WeekDatesProvider`). Dans un tableau, une cellule par bout (`dateRangeProps`).
- Validation : `useAppForm` (au blur, puis à chaque changement après une première erreur ; tout le formulaire à l'envoi) ; erreurs de l'API sous les champs (`formCallbacks`, `showFormError`).
- Résultat des actions en toast (`components/feedback/notify`) : erreurs persistantes, autres fermées seules ; archiver et restaurer avec « Annuler ».

### Paramètres

- Un paramètre commun à plusieurs endroits apparaît **à chaque endroit pertinent** : le même composant, enregistré de la même façon (jamais une copie). Ainsi les priorités et les types (communs aux tâches et aux routines) sont dans les paramètres des deux pages (`PriorityTypeSettings`), la semaine de l’espace dans ceux de l’agenda et des chronos (`WeekSettings`), les catégories des articles et les unités dans ceux des achats, des listes et de l’inventaire (`ShoppingCategories`, `ShoppingUnits`).
- Pertinent, pas partout : un paramètre se montre là où il change ce qu’on voit ou fait, pas sur chaque page qui en dépend de loin.
- Dans la page d’un projet, les paramètres propres à un onglet sont dans les paramètres du projet **quand cet onglet est affiché**, et seulement alors : « Tâches » → paramètres des tâches, « Routines » → des routines, « Achats », « Listes », « Temps » (la semaine), « Facturation » (suivi et société), « Mails ». De même, les paramètres du projet qui ne servent qu’à un onglet n’apparaissent que depuis lui : « Jalons » et « Sprints » depuis l’onglet « Tâches ».
- Un paramètre de l’espace montré dans un projet reste celui de l’espace et le dit en une ligne, la même partout (`SettingsScopeNote` : « Ces paramètres valent pour tout l’espace, pas seulement pour ce projet. ») ; un paramètre propre au projet (jalons, sprints, contributeurs, GitHub) n’en a pas besoin.
- Où se trouve chaque section : [Paramètres](../features/cross-cutting/settings.md).

### Boutons

| Priorité    | Aspect                                  | Usage                                                                                                                           |
| ----------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `primary`   | Plein                                   | Ajouter un élément, valider une action, soumettre un formulaire                                                                 |
| `secondary` | Clair (`light`)                         | Toute autre action : « Annuler », « Exporter », « Filtrer », un menu, une page                                                  |
| `tertiary`  | Discret (`subtle`), taille `xs`         | Petites actions d'une section ou d'un formulaire : « Ajouter une ligne » (`AddItemButton`), « Valeurs par défaut », « Retirer » |
| `danger`    | Rouge plein (texte rouge en `tertiary`) | Action destructive (« Supprimer », « Délier »), jamais clair ni contour                                                         |

Et aussi :

- tout bouton d'action a une icône et un libellé (`ActionButton`) ; un bouton icône seul garde son infobulle (`IconAction`, libellé caché « Action « Élément » ») ;
- un bouton qui ouvre un menu ou un panneau porte une flèche (`MenuCaret`, ajoutée seule par `ActionButton`) ;
- un oui / non modifiable (un état du travail ou des données : fait, payé, acheté, manque, facultatif, traité, favori…), dans une cellule de tableau, une ligne de liste, un en-tête de page ou une barre d'outils d'un élément, est un bouton d'état (`StateButton`), jamais un interrupteur ni une case à cocher ; un favori est toujours une étoile (vide, jaune pleine quand c'est un favori : `FAVORITE_STATES`), dans l'en-tête comme dans l'icône d'une entrée de menu ; un réglage, l'activation d'un élément (alarme active, abonnement à un calendrier), un formulaire ou une option d'affichage d'une barre d'outils gardent l'interrupteur `StateSwitch` / `Switch` ; un choix de mode est un `SegmentedControl` (`aria-pressed` interdit hors de `StateButton`) ;
- « Archiver » / « Restaurer » n'est jamais un bouton : toujours dans le menu « … » (`archiveEntry`) ;
- menus : `ActionsMenu`, trois points verticaux, `light` à côté de boutons ; « Actions de « X » ».

### Colonnes oui / non

- Toute colonne oui / non d’un tableau montre une icône, jamais les mots « Oui » / « Non » : par défaut un petit carré plein, vert avec une coche pour oui, rouge avec une croix pour non (`YesNoIcon`, couleurs de `FEEDBACK_COLORS`).
- Forme : carré pour une donnée affichée (cellule en lecture seule, filtre, marque d’une ligne), rond pour une chose à cocher (bouton d’état) ; mêmes couleurs et mêmes sens par colonne, seule la forme change ; le triangle d’avertissement reste un triangle dans les deux.
- Variantes d’icônes : une valeur qui est un avertissement (en retard, bloquée, avancé, périssable, obligatoire) montre un triangle orange avec un point d’exclamation (couleur d’avertissement) ; un oui neutre (ni bien ni mal : facultatif, durable) montre une coche bleue (couleur d’information) au lieu de verte ; « Manque » montre un chariot blanc sur fond bleu (couleur d’information : à acheter). Une colonne dont la valeur se change par un bouton d’état montre les icônes et les noms de ce bouton : son non est le carré gris vide (un état à atteindre : « À faire », « À acheter »), la croix rouge étant gardée pour un non qui est une mauvaise nouvelle.
- Chaque colonne nomme ses deux valeurs (oui d’abord) : ces noms sont ceux de ses groupes, le nom de ses icônes (lecteurs d’écran, infobulle) et les choix de son filtre, chacun précédé de son icône.
- Une valeur vide (ni oui ni non) laisse la cellule vide.
- L’export de données (CSV…) et la recherche gardent les mots « Oui » / « Non » (l’export est une donnée). Un document imprimé (PDF) peut ne montrer que le oui, le non laissé vide (plus lisible sur papier : « Acheté » de l’export PDF d’une liste d’achats).
- Groupés par une telle colonne : le groupe du oui, puis celui du non, puis « Sans valeur ».

| Page                             | Colonne                 | Oui                                  | Non                                       | Icônes                         |
| -------------------------------- | ----------------------- | ------------------------------------ | ----------------------------------------- | ------------------------------ |
| Tâches                           | « Fermée »              | « Fermée »                           | « Ouverte »                               | par défaut                     |
| Tâches                           | « Archivée »            | « Archivée »                         | « Active »                                | par défaut                     |
| Tâches                           | « En retard »           | « En retard »                        | « Dans le délai »                         | triangle orange / coche verte  |
| Tâches                           | « Bloquée »             | « Bloquée »                          | « Libre »                                 | triangle orange / coche verte  |
| Tâches                           | « A des sous-tâches »   | « Avec sous-tâche(s) »               | « Sans sous-tâche »                       | par défaut                     |
| Tâches                           | « A des commentaires »  | « Commentée »                        | « Non commentée »                         | par défaut                     |
| Tâches                           | « A des alarmes »       | « Avec alarme(s) »                   | « Sans alarme »                           | par défaut                     |
| Tâches                           | « A des achats »        | « Avec liste d’achats »              | « Sans liste d’achats »                   | par défaut                     |
| Tâches, routines                 | « Faisable maintenant » | « Maintenant »                       | « Plus tard »                             | par défaut                     |
| Routines                         | « Faite »               | « Faites »                           | « À faire »                               | coche verte / carré gris vide  |
| Routines                         | « En attente »          | « En attente »                       | « Libre »                                 | triangle orange / coche verte  |
| Une liste d’achats               | « Acheté »              | « Acheté »                           | « À acheter »                             | coche verte / carré gris vide  |
| Une liste d’achats, listes       | « Facultatif »          | « Facultatif »                       | « Obligatoire »                           | coche bleue / triangle orange  |
| Produits de base                 | « Manque »              | « Manquants »                        | « Pourvus »                               | chariot bleu / carré gris vide |
| Produits de base                 | « Suivi en stock »      | « Suivis en stock »                  | « Non suivis en stock »                   | coche verte / carré gris vide  |
| Produits de base                 | « Ajout auto au stock » | « Ajoutés automatiquement au stock » | « Non ajoutés automatiquement au stock »  | coche verte / carré gris vide  |
| Produits, stock, listes          | « Consommable »         | « Consommable »                      | « Permanent »                             | coche verte / carré gris vide  |
| Stock                            | « Périssable »          | « Périssable »                       | « Durable »                               | triangle orange / coche bleue  |
| Liste à cocher (listes)          | « Fait »                | « Faits »                            | « À faire »                               | coche verte / carré gris vide  |
| Lignes d’un mouvement            | « Prêt »                | « Avancé »                           | « Définitif »                             | triangle orange / coche verte  |
| Prévisions (trésorerie)          | « En retard »           | « En retard »                        | « Dans le délai »                         | triangle orange / coche verte  |

Les autres colonnes filtrées en oui / non qui montrent autre chose qu’une icône (pièces jointes, liens, rappels, répétition, référence…) gardent « oui » / « non » dans leur filtre et « Oui » / « Non » comme groupes.

- Une seule brique : `booleanColumn` (voir [Tableaux de données](components/data-table.md)), ses noms `groupLabels` et ses variantes `icons`, ou les états `states` de ses boutons d’état (mêmes icônes, mêmes noms, `groupLabels` alors facultatif).
- Modifiable en place (cellule, ligne de liste, en-tête de page, barre d'outils d'un élément) : un bouton d'état (`StateButton`), une sorte de case ronde : il montre l'état actuel avec les icônes et couleurs de sa colonne, en rond (oui : coche verte ou bleue, triangle orange, chariot bleu ; non : rond gris vide pour un état à atteindre, « À faire », sauf variante de la colonne ; favori : étoile jaune pleine / étoile vide), est nommé d'après cet état (nom de l'état pour une ligne, au singulier : « Faite » / « À faire »), `aria-pressed`, son infobulle dit ce que fait un clic (« Marquer comme faite ») ; un clic bascule. Ses noms, icônes et mots du clic (`YesNoStates`) sont déclarés à côté de la colonne (`DONE_STATES` des activités, repris par `ROUTINE_DONE_STATES`, `CHECKLIST_DONE_STATES`, `CONSUMABLE_STATES`, `OPTIONAL_STATES`, `PERISHABLE_STATES`, `MISSING_STATES`, `BOUGHT_STATES`, `STOCK_TRACKED_STATES`, `AUTO_STOCK_STATES`, `LOAN_STATES`, `MAIL_DONE_STATES`), ceux d'un favori une seule fois (`FAVORITE_STATES`). Règles eslint : pas de `Switch`, `StateSwitch` ni `Checkbox` dans les fichiers de colonnes, de cellules et de tableaux ; nulle part un `Switch`, `StateSwitch` ou `Checkbox` dont un texte parle de favori, ni les mots « Ajouter aux favoris » / « Retirer des favoris » écrits à la main, ni `StarIcon` importée ailleurs que pour `FAVORITE_STATES`.
- Inventaire des interrupteurs et cases : boutons d'état pour la routine faite (tableau des routines, carte de l'accueil, panneau de la routine), « Fait » et « Consommable » de la liste à cocher, « Consommable » et « Facultatif » des éléments d'une liste, « Facultatif » et « Acheté » d'une liste d'achats, « Manque », « Suivi en stock », « Consommable » et « Ajout auto au stock » d’un produit, « Périssable » du stock, « Prêt » d'une ligne de mouvement, « Favori » de l'en-tête d'un client ou d'un projet (étoile), « Traité » de la barre d'un mail, « Acheté » du mode collecte (`StoreMode`, grand bouton `xl`, la ligne entière restant touchable). Restent des interrupteurs : l'alarme active (`AlarmList`) et l'abonnement à un calendrier (`SubscriptionRow`), activation d'un élément ; le mode « Modifier les créneaux et éphémérides » de l'agenda ; les interrupteurs des formulaires, panneaux, réglages et barres d'outils (`DataViewBar`, options de `TableToolbar`, « Afficher les évènements », « Répartitions dépliées », `DocumentEditor`, `ProjectGithubPanel`, `TravelCalculator`, réglages de l'agenda et du compte…). Restent des cases : la sélection de lignes (`RowCheck`, relances, import d'un relevé, temps à facturer, mails, produits proposés) et les cases des formulaires.

### Alignement des cellules

- Les cellules d’une colonne et son en-tête s’alignent selon le type de leur donnée, déclaré une fois par type de colonne (les briques de colonnes le posent), jamais tableau par tableau :
  - **centrées** : une seule valeur dans une pastille (statut, priorité, type, état, origine, mouvement de stock, avancement d’une liste d’achats), les oui / non (icônes et boutons d’état), les heures et plages horaires, les durées et les dates (date, mois, date et heure) ;
  - **à droite** : les nombres (montants, quantités, comptes, pourcentages, numéros), en police monospace ;
  - **à gauche** : les textes, et plusieurs valeurs dans une cellule (valeurs l’une sous l’autre, plusieurs pastilles, les cas d’« Horaires », une date suivie de ses détails).
- La première colonne d’un arbre (titre et pliage) reste à gauche ; les titres de groupes et les exports ne changent pas ; le pied (totaux) s’aligne comme sa colonne ; une cellule modifiable aligne sa valeur comme sa colonne, son éditeur ouvert en popover reste à gauche.
- Briques : `align` de `DataColumn` et `columnAlign` (à droite pour `numeric`, centré pour un filtre `date`, à gauche pour des `values`), `booleanColumn`, `stateColumn` (l’état d’une ligne dans sa pastille colorée), `monthColumn`, et les types `BADGE_COLUMN`, `TIME_COLUMN`, `DURATION_COLUMN`, `STACKED_COLUMN` (voir [Tableaux de données](components/data-table.md#comment-ça-marche)) ; dans une cellule, une rangée d’éléments prend `justify={CELL_JUSTIFY}`.

### Plusieurs valeurs dans une cellule

- Quand une cellule de tableau a plusieurs valeurs, elles s’affichent l’une sous l’autre, une par ligne, jamais à la suite sur une ligne (ni « , », ni « ; », ni « · ») : personnes, catégories, sprints, tâches, routines, évènements, documents, liens, magasins, projets, créneaux, lots, zones d’un lieu (« Maison › Cuisine » puis « Maison › Salle de bain »)…
- Il en va de même des cas : des horaires, une répétition (cas d’une routine, d’un évènement, d’un créneau, « Horaires » d’une tâche) ou une exception qui ont plusieurs cas montrent un cas par ligne, dans les cellules comme dans les résumés des formulaires et des panneaux (champ « Répétition », « Horaires » d’un créneau, infobulle des exceptions, reports d’un évènement « Reporté au … »).
- Au-delà de 5 valeurs, 4 s’affichent puis « X de plus » (dépliable, puis « Réduire »). Une cellule modifiable garde son éditeur : un clic sur les valeurs l’ouvre, « X de plus » reste à part.
- Le texte d’une colonne (export CSV, recherche, nom de groupe) peut les joindre par « , » : l’export est une donnée.
- Briques : `StackedValues`, `StackedLines`, `StackedMultiCell` (choix d’`EditableMultiSelect`), `ChildrenCell`, `EditablePopoverCell` avec `lines`, et `values` d’une colonne (`multiValues`) pour une colonne sans cellule propre ou une ligne en lecture seule (voir [Tableaux de données](components/data-table.md#stackedvaluestsx-et-stackedts)).

### Garde-fous eslint (`apps/web/eslint.config.js`)

Les messages des règles nomment la brique à utiliser. Catégories :

- **Imports interdits** (`no-restricted-imports`) : pièces Mantine enveloppées par une brique (`MultiSelect` → `BatchMultiSelect`, `ColorInput` → `ColorField`, `Menu` → `ActionsMenu`, `TimeInput` → `TimePicker`, `DatePickerInput` / `DateInput` / `DateTimePicker` / `MonthPickerInput` / `DatePicker` → `DateField` / `DateTimeField` / `MonthField` / `PeriodField`, `MonthPicker` / `YearPicker` / `DatePicker` au milieu d'un `PeriodNav` → `PeriodPicker`), icônes « trois points » (→ `ActionsMenu`), chemins uniques vers le partagé (`formatMoney`, `collator`, `normalize`, `monthOfDay`, `yearOfDay`, `dayIn`, `timeIn`, `zonedInstant`, `parisInstant`, `parisParts`, `FILTER_OPERATORS` passent par `lib/format`, `lib/text`, `lib/dates`, `operatorsFor`), champs de la condition de créneaux (`SLOT_CONDITION_FIELDS`, `SLOT_CONDITION_FIELD_OPERATORS` : seulement dans `SlotConditionBuilder`) ; et dépendance d'une brique commune envers une feature.
- **Sens des dépendances** : une brique commune (`components/`, `api/`, `hooks/`, `lib/`) n'importe ni une feature (`NO_FEATURES`) ni `app/` (`NO_APP`) (`restricted-imports/shared-bricks`), `src/lib/` rien de `src/api/` (`LIB_PURE`, `restricted-imports/lib`) et la `lib/` d’une feature n’appelle pas l’API (`FEATURE_LIB_PURE`, `restricted-imports/feature-lib`) ; le web n'importe pas le code de l'API (`NO_API_CODE` : il passe par GraphQL et les types générés dans `src/graphql`). Voir [Architecture](../architecture.md#sens-des-dépendances).
- **Formats** : pas d'`Intl.*Format` ni de `toLocale*String` (→ `lib/format`), pas de `.slice(0, 10)` / `split('T')` sur des dates (→ `lib/dates`), pas de lecture d'une `Date` dans le fuseau du navigateur (`getHours`, `getDate`, `getDay`, `setHours`…, `getTimezoneOffset`, `toDateString`, `new Date(année, mois, …)`, `dayjs()` ou `dayjs(valeur)`, une date et une heure sans fuseau dans `new Date(…)` / `Date.parse(…)` (`'…T10:00'`, `` `${jour}T${heure}` ``, `jour + 'T10:00'`), `Intl.DateTimeFormat()` sans argument, le texte d'une `Date` (`new Date().toString()`, `date.toString()`, `String(new Date())`, `` `${new Date()}` ``) : → `parisDay`, `parisToday`, `parisParts`, `parisInstant` de `lib/dates`, `fmt.*` ; règle `PARIS_TIME_RULES` de `packages/shared/eslint-rules.js`, aussi branchée sur le paquet partagé et l'API ; dans le web seulement, pas de borne `minDate` / `maxDate` tirée de l'horloge du navigateur (`new Date()`, `Date.now()` → `parisToday()` pour un jour, `minInstant` de `DateTimeField` pour un moment) ni de `<FullCalendar>` sans `{...parisCalendarOptions(plugins)}` ; `localDay` n'est importé que par la bibliothèque de documents), séparateurs de nombres (`FRENCH_NUMBER_FORMAT`), champs de nombre (`NumberField`, seul à importer le `NumberInput` de Mantine : un calcul simple dans chacun), nombres à décimales (`DecimalInput`, pas de `decimalScale` sur un `NumberField`), pourcentages, centimes (`fromCents`, `round2`), quantités, comptes (`fmt.count`), retards (`fmt.daysLate`, `LateBadge`, `LATE_COLOR`).
- **Textes et accords** : pluriels (`plural`, `countOf`, `countWith`, pas de « (s) »), accords (`agreed`), noms des mois, jours et ordinaux (listes partagées), comparaison de noms (`sameName`), libellés coupés (`clipText`, `fitName`), tailles des textes (`TEXT_SIZE_RULES` de `packages/shared/eslint-rules.js` : pas de longueur écrite à la main dans `z.string().max(…)`, `optionalText(…)` ou `maxLength`, ni de message « N caractères maximum. » / « Texte trop long. » → `requiredText`, `optionalText`, `shortTextSchema`, `plainTextSchema`, `optionalPlainText`, `markdownSchema`, `markdownTextSchema`, `TEXT_MAX`, `PLAIN_TEXT_MAX`, `MARKDOWN_MAX`), constantes partagées (`NO_SUBJECT`, `SCHEDULE_IN_PAST`, `END_AFTER_START`, `DEFAULT_LABEL_COLOR`, « Brouillon »…), mots selon l'espace (« Relation » / « Proche » : `relationWords`, `relationNoun` ; « Équipe » / « Foyer » : `teamWords` ; « Créneaux » : `schedulesTitle`).
- **Composants d'interface** : boutons (`ActionButton` par priorité, `IconAction` au lieu d'`ActionIcon`, `RemoveButton`, `StateButton` (oui / non d'une cellule ou d'une ligne), `StateSwitch` (réglage, mode), `MenuCaret`, infobulle par `hint`), pliage (`FoldButton`, `FoldHeading`, `FoldChevron`, « Développer / Réduire »), alertes (`ErrorAlert`, `NoticeAlert`), légendes (`Caption`), badges (capitales, `CountBadge`, `FileBadge`), colonnes oui / non (`booleanColumn` : pas de `text` « Oui » / « Non » écrit à la main), colonnes d’état (`stateColumn` : pas de colonne `state`, `statusCategory`, `closeReason`, `kind` ou `origin` écrite à la main), plusieurs valeurs d’une cellule (pas de `.join(` dans le rendu d’une cellule, sa `cell` ou ses `values`, dans les fichiers de colonnes, de cellules et de tableaux des features et dans `components/data-table/cells` → `StackedLines` / `StackedValues` / `multiValues`), alignement des colonnes (pas d’`align` écrit en dur → `BADGE_COLUMN`, `TIME_COLUMN`, `DURATION_COLUMN`, `STACKED_COLUMN`, `booleanColumn`, `monthColumn` ; pas de `ta` / `textAlign` dans les fichiers de colonnes, de cellules et de tableaux → l’alignement de la colonne, `CELL_JUSTIFY`), chargement plein écran (`FullPageLoader`), libellés cachés (élément cité, `item`, `itemCellLabel`, `bulkCellLabels`), sujets des menus (`name` / `about`).
- **Retours et dialogues** : toasts (`components/feedback/notify`, `toastCallbacks`, `formCallbacks`, `ON_ERROR`, `notifyFailure`), modales (`openModal`, `confirmDestructive` avec `run` / `done`, « irréversible » ajouté par lui), états d'attente (`useAsyncAction`).
- **Mots du glossaire et petites briques** (`GLOSSARY_RULES`, `SMALL_BRICK_RULES` de `packages/shared/eslint-rules.js`, aussi branchées sur le paquet partagé et l'API) : « diagramme » (→ « graphique »), « mail programmé » (→ « envoi programmé ») et « produit ou service » (→ « Article ou prestation ») refusés dans les textes ; messages de boucle et d'arbre écrits à la main (→ `TREE_LOOP_MESSAGE`, `LINK_LOOP_MESSAGE`) ; échappement HTML écrit à la main (→ `escapeText`), arrondi `Math.round(x * 100) / 100` (→ `round2`), `Math.round(x * 1000) / 1000` (et 10 000, 100 000 ; → `roundNumber`), `toCents(a * b)` et `round2(a * b)` (un pourcentage `× 100` à part ; → `productCents`, `lineGross` pour une ligne).
- **Rangement** (`folders/*`, `apps/web/eslint.config.js`) : `pages/` d'une feature ne tient que des pages `…Page.tsx` et leurs tests (`only-pages`), une page importée seulement par `app/router.tsx` (`page-imports`), aucun hook exporté ni réexporté par un fichier de `lib/` (`hooks-in-hooks`), pas de JSX dans `src/lib/` ni dans la `lib/` d'une feature (`pure-lib`) ; une grille de cartes triables passe par `SortableGrid` (pas de `SortableArea` en `layout="grid"` ailleurs).
- **Dupliquer** : « Cloner » interdit, « Dupliquer » écrit à la main interdit (→ `duplicateRowsAction`, `DuplicateButton`), pas de formulaire de copie (attributs `copy` / `copyOf`).
- **Archivage** : filtre des archivés (`unarchived`, `archivedIds`, `archivedLabel`, `itemChoices`), interrupteur (`useArchivedToggle`), entrée de menu (`archiveEntry`).
- **Adresses** : pages et routes (`PAGES`, `AUTH_PATHS`, `projectPath`, `settingsPath`, `PROJECT_ROUTE`…), paramètres d'URL (`useSearchParam`, `usePageTab`), liens externes (`EXTERNAL_LINK`).
- **Données et clés** : mutations (`useInvalidatingMutation`), ordre (`movedTo`, `moveToIndex`), ensembles (`toggledIn`, `toggledInList`), clés composées (`taggedKey`, `personKey`, `occurrenceKey`, `joinedKey`, `taskNumberKey`…), arbres (`subtreeOf`), sommes (`sumOf`).
- **Paramètres** : les listes « Priorités » et « Types » seulement par `PriorityTypeSettings`, la liste « Unités » seulement par `ShoppingUnits`, la phrase « … valent pour tout l’espace … » seulement par `SettingsScopeNote`.
- **Briques de features** : règles propres à un domaine (périodes en un champ `PeriodField`, pas d'heures d'un moment de routine lues à la main (`moment.fromTime`, `….moments[…].dueTime`, déstructurées ou en `for…of` aussi : → `momentSpan`), pas de liste de tranches d'un cas parcourue à la main (`….ranges.map(…)`, `for…of`, `const [first] = ….ranges` : → `rangeSpan`, `rangePieces`, `rangesDays`, `plannedSlots` ; l'éditeur des horaires et leur texte déclarés), pas de paire de `TimePicker` écrite à la main (→ `TimeSlotFields` : début, durée, fin d’un horaire), pas de `DateField` étalé d'une borne `{...range.start}`, bornes des cellules via `dateRangeProps`, cellules de `data-table`, mails, facturation, trésorerie, agenda, tâches, achats, lieu d'un élément `addressOf` / `LocationCell`, liens d'un élément `LinksField` / `ItemLinks` / `linkInputs`, glisser-déposer sur `components/dnd`, panneaux d’une tâche, d’une routine et d’un évènement : ni `Grid`, `SimpleGrid`, `Divider`, ni `SaveStatus`, `DetailHeader`, `MarkdownView`, `MarkdownEditor` importés dans `TaskPanel`, `RoutineForm`, `EventForm` → `DetailLayout`, `PanelGroup`, `DescriptionSection` / `FormDescription`…).
- **Pas de référence au plan** (règle locale `ordo/no-plan-references`, `ORDO_PLUGIN` / `planReferencesConfig` de `packages/shared/eslint-rules.js`, branchée sur le web, l'API et le partagé ; son expression `PLAN_REFERENCE` sert aussi à `scripts/check-docs.mjs`, qui vérifie les pages de `docs/` dans `npm run lint`) : un commentaire, ou une chaîne `description` / `message` (descriptions GraphQL, messages des gardes), ne cite ni une décision par sa lettre ou son numéro, ni un lot, ni une passe, ni les notes de travail du dépôt : il dit le comportement ; les règles sont décrites dans `docs/`. Les commentaires `///` de `schema.prisma` et les migrations ne sont pas vus par eslint.

Imports interdits, une règle par ensemble de fichiers : `no-restricted-imports` tient ce que tout fichier n’importe pas (`RESTRICTED_PATHS`, `BASE_PATTERNS` : `RuleField`, le code de l’API, la recherche d’un mouvement de trésorerie hors de `EntryPicker`) ; ce qu’un ensemble de fichiers n’importe pas en plus est une règle à lui, `restricted-imports/<ensemble>` (la règle `no-restricted-imports` d’eslint sous un autre nom) : `pages` (`HiddenChecklist` → `CalendarDisplayChoices`), `treasury` (`Table` → `DataTable`, hors `TeamPanel`), `data-forms` (`Grid`, `SimpleGrid`, `Divider`, `SaveStatus`, `DetailHeader`, `MarkdownView`, `MarkdownEditor` dans les formulaires de données, `DATA_FORMS`), `item-reminders` (`RemindersSelect` → `TaskRemindersField`… dans ces formulaires, `RoutineSchedule` et les alarmes), `people`, `feature-lib`, `shared-bricks`, `lib`. Dans une configuration eslint « flat », les options d’une règle posées par un bloc plus bas remplacent celles d’un bloc plus haut : un fichier de plusieurs ensembles (un formulaire de la trésorerie, la `lib/` des alarmes) garde ainsi les interdits de chacun. Exceptions déclarées en fin de fichier, seuls blocs qui remplacent `no-restricted-imports` (`baseImports(allow)` : l’entrée de la pièce enveloppée retirée, le reste gardé) : `ActionsMenu.tsx` (enveloppe `Menu` et dessine les trois points), les briques de dates (`DateField`, `DateTimeField`, `MonthField`, `PeriodField`, `PeriodPicker`) et `app/theme.ts` (enveloppent les sélecteurs de Mantine), `NumberField.tsx` (`NumberInput`), `RingtoneSelect.tsx` (`RINGTONES`), `SlotConditionBuilder.tsx` (`SLOT_CONDITION_FIELDS`), `delivery-format.ts` (`deliveryState`), `filter-meta.ts` (lit `FILTER_OPERATORS`), `AddressInput.tsx` et `features/library/**` (menus propres). Une exception ponctuelle s'écrit `// eslint-disable-next-line no-restricted-syntax -- <la brique elle-même>`.

### Vérifications

`npx tsc --noEmit -p tsconfig.app.json` et `npx eslint src` dans `apps/web` ; `npx tsc --noEmit` dans l'API et le partagé ; `npm run dup`. JSDoc sur chaque fonction ; icônes `@phosphor-icons/react`.
