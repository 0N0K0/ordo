# Retours : alertes, états vides, chargements, badges d'état

Briques qui disent l'état de ce qui est affiché : alertes, états vides, pages d'erreur, squelettes de chargement, badges « Archivé », retard et compteurs. Source : `apps/web/src/components/feedback/`. Les toasts aussi (`notify.tsx`, [Toasts](#toasts-notifytsx)), avec les couleurs et icônes de ce dossier.

## Couleurs et icônes

### `feedback-colors.ts`

- `FEEDBACK_COLORS` : couleur de chaque type de retour, commune aux alertes et aux toasts, avec une icône par type : `success` vert, `info` bleu, `warning` orange, `error` rouge.
- `FAVORITE_COLOR` : couleur d'un favori (son étoile pleine), le jaune Mantine du thème (`yellow`). Utilisé par `YesNoIcon`.
- `LATE_COLOR` : couleur d'un retard (accueil, facturation, trésorerie, tâches, routines, badge de navigation…), orange (`FEEDBACK_COLORS.warning`), partout ; seuls les impayés de plus de 45 jours passent au rouge (second palier). Imposée par eslint (pas de `red` / `orange` choisi à la main sur un test `late` / `overdue`).

### `feedback-icons.tsx`

Une icône par type de retour, commune aux alertes et aux toasts : `SuccessFeedbackIcon` (cercle coché), `ErrorFeedbackIcon` (cercle d'avertissement), `InfoFeedbackIcon` (info), `WarningFeedbackIcon` (triangle).

## Alertes

- `ErrorAlert` (`ErrorAlert.tsx`) : erreur affichée dans une page ou un panneau (chargement échoué, lien cassé), alerte rouge avec son icône. Props d'`Alert` sauf `color` et `icon`. Imposée par eslint (`Alert color="red"` interdit). Utilisée par les mails, les tableaux de bord, l'authentification, la facturation…
- `NoticeAlert` (`NoticeAlert.tsx`) : avis dans une page, un panneau ou un formulaire ; `kind` = `'success'` (vert), `'info'` (bleu, aussi « à configurer d'abord ») ou `'warning'` (orange), chacun avec son icône (table interne `KINDS`). Imposée par eslint pour les autres couleurs d'`Alert`.
- `ArchivedNotice` (`ArchivedNotice.tsx`) : bandeau gris (icône archive) d'un élément archivé affiché en lecture seule (formulaire, éditeur, tableau de bord), qui dit comment le restaurer. Props : `title` (facultatif), `children`. Utilisé par les tableaux de bord et la facturation.

## États vides et pages d'erreur

### `EmptyState`

Ce qu'affiche une liste, un tableau ou une section sans contenu (~60 fichiers). Props :

- `message` : ce qui est vide et quoi faire ;
- `icon`, `iconColor` (défaut `gray` ; vert : plus rien à faire) ;
- `action` : seulement une action donnée nulle part ailleurs (« Retour… », « Effacer les filtres ») ; un « Nouveau… » est dans l'en-tête, à droite ;
- `compact` : dans une section, un panneau ou la barre latérale (« Aucun client pour le moment. »), sur une ligne sans cadre (action à droite) ;
- `plain` : centré sans cadre (dans un graphique, une liste de mails).

Par défaut : bloc encadré centré (`Paper`), icône dans un `ThemeIcon` rond.

### `PageMessage`

Page qui ne peut pas s'afficher (introuvable, indisponible dans cet espace) : icône, code HTTP facultatif au-dessus (« 404 »), titre (`h1` taille `h3`), message, et bouton « Retour à l'accueil » (`secondary`, vers `APP_PATHS.home` de `@ordo/shared`, l’adresse que reprend `PAGES.home` : une brique commune n’importe pas `app/`). Utilisé par `NotFoundPage`, `DetailNotFound` et `features/workspaces` (`ProOnly`).

### `DetailNotFound`

Page de détail dont l'élément n'existe pas (supprimé, mauvaise adresse) : `BackLink` vers sa liste d’achats au-dessus (si `backTo`), puis `PageMessage` « Introuvable », « `what` n’existe pas ou a été supprimé. » (« supprimée » au féminin). Props : `what` (« Cette liste »), `feminine` (accord via `agreed`), `backTo`, `backLabel`. Utilisé par les projets, la facturation, les tâches, les achats, les listes.

### `SaveStatus`

État d'un panneau de détail enregistré champ par champ (`useFieldSave`), en haut du panneau, en 1rem (`SaveStatus.module.css`) : « Enregistrement… » (chargement), qui clignote doucement pendant un enregistrement (pas d'animation si l'utilisateur réduit les mouvements), puis « Enregistré » (coche), en vert pendant 3 secondes juste après, ensuite estompé ; même place dans les deux cas, lu par les lecteurs d'écran quand il change (`role="status"`). Prop `saving`. Dans l’en-tête de `DetailLayout` pour les tâches, les routines, les évènements, les produits et éléments des achats, les commandes et les livraisons. Utilisé par tous les panneaux de détail enregistrés champ par champ (tâches, routines, évènements, temps, alarmes, achats, listes, facturation, trésorerie, projets, clients, réglages, mail…).

### `RunningPill`

Pastille de l’en-tête de ce qui tourne, la même pour les chronos (`TimerWidget`, point rouge) et les minuteurs (`CountdownWidget`, `tone="countdown"`, point orange) : point qui pulse (gris et immobile en pause, `paused`), sujet (masqué sur téléphone), horloge ; clic : bulle `details` (largeur `detailsWidth`, 380 par défaut), refermée quand la page change (un lien de la bulle, un minuteur lancé sur la page « Alarmes ») ; puis `controls`. Props : `label` (nom du bouton, « Détails du chrono »), `tone?`, `paused?`, `subject?`, `clock`, `details`, `detailsWidth?`, `controls?`. Styles `RunningPill.module.css` (`running`, `summary`, `dot`).

### `FullPageLoader`

Chargement plein écran (`Center` de hauteur `100dvh` + `Loader`) pendant le chargement de ce dont toute page a besoin (session, espace). Prop `label` (libellé accessible). Utilisé par `features/auth` (gardes) et `features/workspaces` (`WorkspaceGate`). Imposé par eslint.

### `Refreshing`

`Refreshing({ active, children })` — contenu affiché pendant le chargement de ses données suivantes (un autre compte, une autre période, données d’avant gardées par `keepPreviousData`) : estompé (opacité 0,6, plus légère que l’état désactivé, transition sobre, `Refreshing.module.css`) et marqué occupé (`aria-busy`), sans bouger. Utilisé par `TreasuryPage` (tuiles et graphique).

## Squelettes (`Skeletons.tsx`)

Squelettes de chargement alignés sur le rythme vertical (`--onoko-vertical-step`, 24 px) : la fonction interne `steps(n)` donne `calc(n * var(--onoko-vertical-step))`. Chaque squelette porte `aria-label="Chargement"`. Styles : `Skeletons.module.css`.

| Composant        | Rôle                                                                               | Props                                                                         |
| ---------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `TextSkeleton`   | Lignes de texte (titre, paragraphe, carte), un pas chacune ; dernière ligne à 60 % | `lines` (3), `title` (ligne de titre plus épaisse, 2 pas)                     |
| `TableSkeleton`  | Tableau : en-tête puis lignes de deux pas, sur les mêmes colonnes (chaque barre d'en-tête au-dessus de sa colonne), des barres de texte à la hauteur d'une ligne de texte, rien qui ressemble à une icône | `rows` (5), `columns` (4)                                                     |
| `ListSkeleton`   | Liste (cartes, réglages, dossiers) : éléments d'un pas de plus que leurs lignes    | `items` (3), `lines` (1), `avatar`, `dense` (éléments d'un pas : menu, arbre) |
| `FormSkeleton`   | Formulaire : chaque champ = ligne de libellé + champ (3 pas)                       | `fields` (4)                                                                  |
| `DetailSkeleton` | Détail (panneau, page) : titre, deux lignes, puis champs                           | `fields` (3)                                                                  |
| `BlockSkeleton`  | Bloc de hauteur connue (graphique, agenda, éditeur)                                | `height` (en pas)                                                             |

Composant interne `Line` (barre d'une ligne de texte, un demi-pas d'épaisseur centrée sur un pas). Constante interne `WIDTHS` (largeurs variées des lignes).

## Badges

Tous les badges sont en capitales (défaut de Mantine) ; aucun ne les annule (`tt="none"` interdit).

- `ArchivedBadge` : badge gris « Archivé » / « Archivée » (icône archive) d'un élément archivé (tâche, projet, liste, compte), le même partout (~27 fichiers). Props : `feminine`, `size`.
- `DraftBadge` : badge gris « Brouillon » (icône crayon) d'un brouillon (une tâche, une routine, une prévision, un budget, une facture récurrente, une liste d'achats, une liste) ou d'un document de facturation pas encore validé, le même partout. Props : `size` (`sm` par défaut, `xs` dans une ligne, `md` dans l'en-tête d'un document), `style`. Garde eslint : un `Badge` de `DRAFT_NAME` écrit à la main est refusé. Utilisé par `EditableLabel` (`draft`), `TaskRef`, les cellules des libellés du prévisionnel, des budgets définis, des factures récurrentes, des listes d'achats et des listes, `draftColumn`, `TrackingBadge`, `DocumentsTable`, `DocumentEditor`.
- `CancelledBadge` : badge gris « Annulé » / « Annulée » (icône calendrier barré) d'une occurrence annulée (un évènement, une occurrence de routine), avec le motif de son exception quand elle en a un (« Annulée · Fermeture », le texte entier en infobulle), le même partout : panneau d'un évènement et d'une routine, « Ma journée », aperçus de l'agenda (`CalendarItemPreview`). Props : `feminine`, `reason`, `size`. Garde eslint : un `Badge` « Annulé » / « Annulée » écrit à la main est refusé.
- `PostponedBadge` (`PostponedBadge.tsx`) : badge gris « Reporté » (flèche en arc) d'un évènement reporté à un autre jour, le même partout : panneau d'un évènement (`EventForm`) et son aperçu (`CalendarItemPreview`). Prop : `size`. Garde eslint : un `Badge` « Reporté » écrit à la main est refusé.
- `RealDueDate({ day, ruleDay, reason, noneLabel })` (`RealDueDate.tsx`, `realDueTooltip` et le type `RealDue` dans `real-due.ts`) : échéance réelle d’un élément, la même pour les tâches et les routines, montrée seule à la place de celle de sa règle : le jour réel (« ven. 27 nov. »), infobulle « Échéance du dim. 29 nov., hors horaires » (`reason`) quand ils diffèrent (`realDueTooltip`) ; sans jour réel quand la règle en a un : triangle orange nommé `noneLabel` (`RealDueWarning`, `YesNoIcon` `warning`). Un éditeur de l’échéance (un champ de date) la montre de même par `realDueTooltip` et `RealDueWarning`. Utilisé par `DateCell` et `TaskPanel` (« Échéance » des tâches), `StateCell` / `DueBadge` (routines).
- `AlertWords({ icon, words, color })` (`AlertWords.tsx`) : icône d’alerte avec ses mots à côté, dans la teinte foncée de sa couleur de retour (`<color>.7`), l’icône alors décorative. Utilisé par `DayLoadAlert` et `TaskDayAlert`.
- `LateBadge` : retard d'une ligne de l'accueil, « 3 j de retard » (`fmt.daysLate`) en orange (`LATE_COLOR`). Props : `due`, `today` (YYYY-MM-DD). Utilisé par `features/home`.
- `ProgressBadge({ done, total, label, size?, color?, withEmpty? })` : avancement « 2/3 », le même partout où des éléments sont faits sur un nombre prévu (pastille « Routines » du menu, routine parente, liste d'achats) : clair, `color` (couleur primaire par défaut) tant que tout n’est pas fait, vert ensuite ; `label` en infobulle et pour les lecteurs d’écran ; rien pour un total nul, sauf `withEmpty` (« 0/0 »). Taille `sm` par défaut. Utilisé par `RoutinesNavBadge`, `RoutineGroupProgress` et `ShoppingProgressBadge`. Imposé par eslint (pas de `Badge` « a/b » écrit à la main).
- `WaitingIcon({ waiting })` (`WaitingIcon.tsx`) : sablier orange « En attente de : … » d’une routine qui en attend d’autres ; rien sans attente. Utilisé par `RoutinesPanel` et `LifeCards` (accueil).
- `CountBadge` : petit compte d'un onglet, d'un bouton ou d'une entrée de navigation (filtres, documents à envoyer, mails non lus) ; rond tant qu'il tient sur un chiffre (taille `xs`), rien pour 0 ou moins. Props : `count`, `color` (défaut couleur primaire), `variant` (`filled` par défaut, `light`), `size` (`xs`), `label` (pour les lecteurs d'écran, « 3 non lus ») ; les autres props vont au badge. Imposé par eslint (pas de `Badge` avec un compte seul).

## Toasts (`notify.tsx`)

Toasts (en haut à droite, `Notifications` de `main.tsx`) : une erreur reste jusqu'à fermeture ; les autres se ferment seules (4 s, 8 s avec un titre, du texte à lire ou des actions ; en pause au survol).

- `NotifyAction` (interface) : bouton d'un toast (`label`, `icon` défaut flèche, `onClick`), qui ferme le toast puis agit.
- `notifyInfo({ id, title, lines, actions, icon })` : toast d'information (nouveau mail, nouvelle version) ; un même `id` remplace le toast affiché.
- `notifyAlarm({ id, title, lines, actions, icon, ringing })` : toast d'une alarme ou d'un rappel qui sonne : reste jusqu'à une de ses actions, sans bouton de fermeture, couleur d'avertissement pendant qu'il sonne ; un même `id` le met à jour sur place. Seul `startRinging` l'appelle (garde eslint).
- `closeToast(id)` : ferme un toast (une sonnerie arrêtée dans un autre onglet).
- `notifySuccess(message, actions?)` : succès (4 s) ; avec des actions (`NotifyAction`, ouvrir l’élément fait…), sous le message, 8 s.
- `notifyWarning(title, message)` : avertissement (8 s).
- `notifyError(message, actions?, toastId?)` : erreur, titre « Erreur », persistante ; avec ses actions (`NotifyAction`, ex. « Réessayer »), chacune fermant le toast d'abord ; avec `toastId`, un toast de cet id déjà affiché reste seul.
- `RELOAD_ACTION` : action « Recharger » (`reloadApp`), du toast de nouvelle version (`UpdatePrompt`) et de celui d'une page d'une ancienne version.
- `onMutationError(error)` : le gestionnaire de tout `onError` (→ `notifyFailure`).
- `ON_ERROR` : `{ onError: onMutationError }`, options d'une mutation sans toast de succès.
- `revertOnError(revert?)` : gestionnaire `onError` d’un changement montré avant d’être enregistré (un glisser dans l’agenda) : `onMutationError`, puis `revert`. Utilisé par `CalendarPage` et `useCalendarEdits`.
- `toastCallbacks(message)` : `onSuccess` (toast) et `onError` d'une mutation sans formulaire ; `message` peut être fait du résultat de la mutation : `{ info }` pour un toast d'information quand rien n'a été fait mais que c'est à dire (« Ce chrono était déjà arrêté. »), `null` pour ne pas afficher de toast.
- `notifyFailure(error, fallback?, actions?)` : échec d'une action quelconque en toast d'erreur : son message, ou « Une erreur inattendue est survenue. » ; une session expirée (`UNAUTHENTICATED`) reste silencieuse (retour à la connexion), une action refusée à sa confirmation (`ActionDeclined`) aussi. Une écriture refusée parce que la page date d'avant une mise à jour (`STALE_PAGE`) : un seul toast d'erreur, persistant, quel que soit le nombre d'écritures refusées (id fixe `ordo-stale-page`), « Cette page date d’avant une mise à jour : rechargez-la. » avec `RELOAD_ACTION`.
- `ActionDeclined` (classe) : erreur d'une action que l'utilisateur a refusée à sa confirmation (« Action annulée. ») ; elle s'arrête sans toast. Lancée par `withLossConfirmation`.
- `notifyWithUndo(message, onUndo)` : succès avec bouton « Annuler » (8 s).
- `formFailureMessage(error, fallback?)` : message d'un échec d'écriture à montrer dans son formulaire (sous son champ), ou `null` quand il est dit ailleurs : une écriture refusée parce que la page date d'avant une mise à jour (`STALE_PAGE`) va dans son toast avec « Recharger ». Garde eslint : `setError(error.message)` à la main refusé (réglages GitHub).
- `notifyProgress(message)` → `ProgressToast` `{ success, error, failure }` : toast avec roue d’attente, sans bouton de fermeture, pendant une action longue (« Envoi sur GitHub… »), changé sur place en toast de succès ou d’erreur (`failure` : règles de `notifyFailure`, fermé quand l’échec est silencieux ou que la page date d'avant une mise à jour, dit par son propre toast) ; écarté entre-temps (glissé), l’issue est montrée dans un nouveau toast.
- Internes : `toastBody` (lignes de texte et boutons `tertiary`), `successToast`, `errorToast` (les toasts de succès et d’erreur, partagés avec `notifyProgress`), `failureMessage` (message d’un échec, `null` quand il est silencieux), `notifiedStalePage` (le toast d’un `STALE_PAGE`, `STALE_PAGE_TOAST`).

eslint interdit `notifications.show` / `update` hors de ce fichier, `notifySuccess` seul dans un `onSuccess`, `{ onError: onMutationError }` écrit à la main, et `notifyError(error.message)`.

## Retours d’un formulaire (`form-feedback.ts`)

- `showFormError(form, error)` : erreur de l'API : messages par champ sur le formulaire si l'un des champs y est (`form` `null` : le formulaire disparu, panneau fermé : toujours un toast) (`GraphQLRequestError.fields`, préfixe avant le premier « . »), sinon un toast (`notifyFailure`).
- `formCallbacks(form, message, onDone?, { then })` : `onSuccess` / `onError` de la mutation d'un formulaire : toast de succès (`message`, ou fonction du résultat ; `null` : pas de toast), fermeture (`onDone(result)`), suite (`then`) ; erreur sur les champs (ou en toast, et toujours en toast sans formulaire). ~53 fichiers ; imposé par eslint.
