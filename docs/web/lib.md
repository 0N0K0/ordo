# Bibliothèque web (`lib`)

Fonctions transverses de l'application web, et les hooks qui vont avec elles (formulaires, archivage) : formulaires, archivage, formats, dates, téléchargements ; calcul pur, sans JSX (garde eslint `folders/pure-lib`, comme la `lib/` des features : un toast, une entrée de menu avec son icône vont dans `components/`), sans import de `components/`, sans appel ni requête de l’API ni lecture du cache des requêtes (rien de `src/api/`, ni `graphql` : dans `src/api/` ; garde `LIB_PURE`, règle `restricted-imports/lib`). Les toasts sont dans [Retours](components/feedback.md#toasts-notifytsx), l'entrée de menu « Archiver » dans [Actions](components/actions.md#archive-entriestsx). Les hooks seuls sont dans [Hooks](hooks.md), les appels de l'API dans [API](api.md). Source : `apps/web/src/lib/`. Ces briques ne dépendent d'aucune feature ni de `app/` (règles eslint `NO_FEATURES`, `NO_APP`). La semaine de l’espace affiché (`currentWeek`) est dans `api/current-week.ts` ([Appels de l’API](api.md#current-weekts)).

## Données

### `reload-app.ts`

- `reloadApp()` : recharge la page sur la version déployée. L'app installée sert ses pages depuis le cache du service worker : une nouvelle version est cherchée et, s'il y en a une, prend la main d'abord, la page se rechargeant une fois qu'elle est active (`window.ordoSwitchVersion`, déclaré ici, écrit dans `public/version-switch.js` : voir [App](app.md)) ; sinon un simple rechargement. Garde eslint : le message `SKIP_WAITING` ne s’écrit pas dans `src/`. Le « Recharger » des toasts (`RELOAD_ACTION`).

### `lazy.ts`

`lazyNamed(load, pick)` : composant chargé à sa première apparition, avec son code et les bibliothèques qu'il est seul à utiliser (une page, la carte, l'éditeur de mail) ; à rendre sous un `Suspense` qui donne son état de chargement. Seule façon de charger un composant à la demande (règle eslint : pas de `lazy` de React en direct).

## Formulaires et actions

### `form.ts`

Calcul pur des formulaires ; le retour d’une mutation de formulaire (toast, erreurs sous les champs) est dans [Retours](components/feedback.md#retours-dun-formulaire-form-feedbackts).

- `FormSchema` (type) : schéma standard (zod) des valeurs d'un formulaire, celui de `useAppForm` et de `useFieldSave` ([Hooks](hooks.md#formulaires)).
- `fieldOf(path)` : champ d'un chemin du formulaire, son premier segment (`links.0.url` → `links`) : par `hasFieldError` et `useFieldSave`.
- `nestedErrors(errors, field)` : erreurs sous un champ du formulaire, par chemin à l'intérieur (`address.city` → `city`, `phones.0.number` → `0.number`) : pour un éditeur d'un objet ou d'une liste (adresse, téléphones, répartition). `CompanyForm`, `ClientPartyForms`, `EntryForm`. Imposé par eslint (pas de `startsWith('champ.')` écrit à la main).
- `sameValue(a, b)` : même valeur, comparée en JSON (listes, objets) ; un fichier n’est égal qu’à lui-même. Utilisé par `useFieldSave` (champs changés) et `itemMutations` (champs d’une liste de réglages changés).
- `hasFieldError(errors, fields)` : un de ces champs, ou une de leurs parties (`links.0.url`), est en erreur : un groupe réductible (`PanelGroup`) qui les tient se développe. Utilisé par `RoutineForm`, `EventForm` et `fieldGroupState`.
- `fieldErrors(schema, values, fields)` : erreurs de quelques champs, telles que le schéma les trouve sur toutes les valeurs (une règle entre champs compte), par chemin. Utilisé par `useFieldSave` et `fieldGroupState`.
- `fieldGroupState({ schema, values, saved, fields, errors? })` (`FieldGroupState`) : état d’un groupe de champs enregistrés ensemble par « Enregistrer » : `changed` (l’un diffère de ce qui est enregistré), `invalid` (changé, et l’un est refusé par le schéma ou a une erreur affichée dessous). Utilisé par `useFieldSave` (`group`) et `useFormClose` (tous les champs du formulaire).
- `soloFields(fields, together)` : les champs enregistrés seuls (à leur changement, en les quittant, par un `commit`), hors du groupe enregistré ensemble (leurs parties aussi : `allocations.0.amount`). Utilisé par `useFieldSave`.
- `committedFields(fields, together, withGroup)` : les champs qu’envoie un `commit` : ceux du groupe seulement avec `withGroup` (un changement qui le vide). Utilisé par `useFieldSave`.
- `groupFields(together, extra)` : les champs envoyés par l’enregistrement d’un groupe : les siens et ceux auxquels il donne une valeur (`derive`), une fois chacun. Utilisé par `useFieldSave`.
- `fieldChanges(fields, values, saved, always)` : les changements envoyés (les champs qui diffèrent de ce qui est enregistré, ou tous) ; un échec remet ces champs, les valeurs données par un groupe comprises. Utilisé par `useFieldSave`.
- `groupCloseDecision(state)` : ce que fait la fermeture du panneau d’un groupe : `none` (inchangé), `save` (changé et valide), `stay` (changé et invalide : le panneau reste ouvert). Utilisé par `closeGroup`.
- `closeGroup(state, save, showErrors)` : fait ce que décide `groupCloseDecision` : rien (rend vrai), `save()` (rend ce qu'il rend), ou `showErrors()` (rend faux : le panneau reste ouvert). Utilisé par `useGroupClose`.
- `lostChangeMessage(what, reason)` (`LostChangeReason`) : le message d’erreur d’un changement non enregistré que le formulaire ne montre plus : « Modification non enregistrée : {what}, {raison}. », raison `invalid` « un champ est invalide », `readOnly` « plus modifiable », `declined` « question refusée ». Utilisé par `groupLostMessage` et `useFormClose`.
- `giveUpChange({ changed, drop, close, tell })` (`GiveUp`) : le changement d’un formulaire abandonné pour une action sur son élément (le supprimer, l’annuler) : `chosen()`, l’action choisie, retire le changement (`drop`) puis ferme le panneau (`close`) ; `declined()`, une question suivante de l’action refusée, le dit (`tell`) quand il y avait un changement. Utilisé par `useFormClose` (`giveUp`).
- `groupLostMessage(state, what)` : le message d’erreur d’un groupe changé mais invalide quand le formulaire disparaît sans pouvoir rester ouvert : « Modification non enregistrée : {what}, un champ est invalide. » ; `null` sinon. Utilisé par `useGroupClose`.
- `groupSaveState({ changed, invalid, saving })` : état du bouton « Enregistrer » d’un groupe : désactivé tant que rien n’a changé ou qu’un champ est invalide, en attente pendant son enregistrement. Utilisé par `GroupSaveButton`.

Testés par `apps/web/test/field-group.test.ts` (`soloFields`, `committedFields`, `groupFields`, `fieldChanges`, `groupCloseDecision`, `closeGroup`, `groupLostMessage`, `lostChangeMessage`, `giveUpChange`, `fieldGroupState` ; la fermeture des panneaux d'un créneau et d'une occurrence de routine, `groupSaveState`).

### `params-request.ts`

- `paramsRequest(params, keys)`, `ParamsRequest` (type) : la demande que font des paramètres de l'adresse (`/alarms?edit=…`) : leurs valeurs (null : absent) et une clé qui la distingue d'une autre (la même demande, la même clé), dès qu'un au moins est donné ; aucune sinon. Utilisé par `useParamsRequest`.
- `changedParams(current, changes, only?)`, `ParamChanges` (type) : paramètres d'une adresse une fois changés (une valeur en pose un ; `null`, `undefined` ou vide le retire), les autres gardés ou retirés (`only`), sans toucher à `current`. Utilisé par `useSetParams` et `movedTabPath`. Testé par `apps/web/test/params-request.test.ts`.

## Brouillons (`drafts.ts`)

Voir [Règles : brouillons](../business-rules/cross-cutting/drafts.md#où-une-tâche-ou-une-routine-en-brouillon-ne-compte-pas).

- `DraftableKind` (type, réexporté du schéma GraphQL) : sortes d'éléments qui peuvent être des brouillons (`TASK`, `ROUTINE`, `TREASURY_ENTRY`, `TREASURY_BUDGET`, `RECURRING_INVOICE`, `SHOPPING_LIST`, `LIST`).
- `activeWord(feminine?, count?)` : « actif » accordé (« active », « actifs »…).
- `draftActionLabel(draft, feminine?)` : ce que fait un clic : « Mettre en brouillon » ou « Rendre actif » / « Rendre active » ; imposé par eslint (ces mots écrits à la main interdits). Utilisé par `draftStates`, `draftRowsAction`.
- `draftedMessage(label, draft, { feminine, count, left? })` : « Tâche « Bilan » mise en brouillon. », « 3 routines rendues actives. » ; `left` (nombre et raisons des laissées) : « 3 prévisions mises en brouillon, 1 laissée : Prévision pointée : … ». Utilisé par `draftRowsAction`.
- `draftArchiveHint(feminine?, count?)` : « Rendez-le actif pour l’archiver. » (« Rendez-la active… », « Rendez-les actifs pour les archiver. ») : infobulle de « Archiver » désactivé sur un brouillon (`archiveEntry`, `archiveRowsAction`).
- `draftTitle(title, draft?)` : titre du panneau d’un nouvel élément, suivi de « en brouillon » quand il est créé en brouillon (« Nouvelle tâche en brouillon »). Utilisé par `useTaskActions`, `openRoutineForm`, `BudgetsPanel`, `TreasuryPage`, `openRecurringForm`, `DocumentEditor`, `openNewShoppingList`.
- `DraftMutation` (interface) : `{ mutateAsync, isPending? }` (`mutateAsync` rend ceux laissés), lue par `draftRowsAction`.
- Testé par `apps/web/test/drafts.test.ts`.
- `withoutDrafts(items, keep?)` : éléments qui comptent, les brouillons laissés de côté, dans leur ordre (sauf les valeurs actuelles d'un choix, `keep`) ; imposé par eslint (`filter(x => !x.draft)` interdit). Utilisé par les choix d'une liste (`ListPicker`, `ListLinksField`, `NewShoppingListForm`), d'un mouvement qui paie (`EntryPicker` `noDrafts`), des tâches et routines d'un temps (`timeTasks`, `timeRoutineOptions`), l’avancement des sous-tâches (`subtaskProgress`), des jalons (`MilestonesPanel`) et des sprints (`SprintsPanel`), les graphiques (`useChartData`), les tâches et routines de l’accueil (`useMyTodayTasks`, `useHomeTasks`, `RoutinesCard`), la coche groupée des routines (`RoutineBulkBar`), les listes d’achats en cours de l’accueil (`LifeCards`), le prévisionnel des graphiques de trésorerie (`finance-records.ts`).

## Archivage (`archive.ts`)

Calcul de l’archivage ; la mutation `setArchived` est dans [API](api.md#archivets).

Voir [Règles : archivage](../business-rules/cross-cutting/archiving.md).

- `ArchivableKind` (type, réexporté du schéma GraphQL) : sortes d'éléments archivables.
- `ARCHIVED_MESSAGE` : « Élément archivé : restaurez-le pour le modifier. » (le même que l'API : le seul message d'un élément archivé, affiché en erreur sous le champ).
- `LossConfirmation` (type) : exécute un changement refusable par `CONFIRMATION_REQUIRED` en demandant d'abord.
- `MaybeArchived` (interface) : élément qui peut être archivé (`id`, `archived`), lu par `unarchived`, `unarchivedOffered`, `archivedIds` et `useArchivedToggle`.
- `unarchived(items, keep?, idOf?)` : éléments non archivés, comme une sélection ou un filtre les propose, en gardant les valeurs en cours `keep`. ~90 fichiers ; imposé par eslint (`filter(x => !x.archived)` interdit).
- `unarchivedParent(byId, id)` : parent non archivé le plus proche d'un élément d'un arbre (un ancêtre archivé n'est jamais montré, comme dans les tableaux) ; aucun : à la racine. Testé (`apps/web/test/unarchived-parent.test.ts`). Utilisé par `useMyDay` (parents des tâches et des routines).
- `archivedMessage(label, archived, { feminine, count, cascade })` : « « Courses » archivée. », « 3 listes restaurées. », avec ce qui est archivé avec (« avec ses projets »).
- `ArchiveMutation` (interface) : `{ mutateAsync }`, lue par `archiveWithUndo` et `archiveEntry` ([Actions](components/actions.md#archive-entriestsx)).
- `unarchivedOffered(items, keep?)` : quels nœuds d'un arbre peuvent être choisis (non archivés, plus les valeurs en cours ; un parent archivé reste grisé au-dessus).
- `archivedAbove(byId, id)` : un élément d'un arbre est-il en lecture seule par un ancêtre archivé (un brouillon reste brouillon sous un parent archivé). Testé (`apps/web/test/drafts.test.ts`). Utilisé par `TaskPanel` et `RoutineForm` (`DraftButton`).
- `archivedIds(items)` : ids des éléments archivés.
- `archivedLabel(item, feminine?)` : libellé suivi de « (archivé) » / « (archivée) ».

## Formats (`format.ts`)

Un format par rôle (importé en `fmt`) ; à l'écran la forme lisible, la forme numérique seulement dans les exports. Les dates acceptent un jour calendaire (YYYY-MM-DD, affiché tel quel) ou un instant (affiché à l'heure de Paris, quel que soit le fuseau du navigateur). eslint interdit `Intl.*Format` avec options et `toLocale*String` ailleurs.

| Fonction                       | Exemple                                 | Rôle                                                              |
| ------------------------------ | --------------------------------------- | ----------------------------------------------------------------- |
| `day`                          | « 13 nov. 2026 »                        | Date dans un tableau, une liste, un texte                         |
| `dayInWords`                   | « 13 novembre 2026 », « 1er juin 2026 » | Date dans une phrase, sans jour de semaine                        |
| `dayShort`                     | « 13 nov. »                             | Date de l'année en cours, axe de graphique                        |
| `weekday`                      | « ven. 13 nov. »                        | Jour à planifier (agenda, routines, accueil)                      |
| `dayLong`                      | « vendredi 13 novembre 2026 »           | Titre de jour                                                     |
| `dateTime`                     | « 13 nov. 2026, 14:05 »                 | Instant (créé, envoyé, synchronisé)                               |
| `dateTimeShort`                | « ven. 13 nov., 14:05 »                 | Instant à venir (alarme, envoi)                                   |
| `time`                         | « 14:05 »                               | Heure (24 h)                                                      |
| `month`                        | « novembre 2026 »                       | Mois (YYYY-MM accepté)                                            |
| `monthPeriod`                  | « de septembre à décembre 2026 »        | Période en mois dans une phrase (`monthPeriodText`)               |
| `monthShort`                   | « nov. 2026 »                           | Mois sur un axe                                                   |
| `exportDay`                    | « 13/11/2026 »                          | Export seulement                                                  |
| `exportDateTime`               | « 13/11/2026 14:05 »                    | Export seulement                                                  |
| `capitalize`                   | « Novembre 2026 »                       | Première lettre en capitale                                       |
| `money(amount, currency)`      | « 1 234,50 € »                          | Montant en unités                                                 |
| `moneyCents(cents, currency)`  | « 1 234,50 € »                          | Montant en centimes (documents comptables), `formatMoney` partagé |
| `price(amount, currency)`      | « 1,50 € », « 0,12345 € »               | Prix (prix unitaire, budget) : centimes toujours, jusqu’à 5 décimales (`formatPrice` partagé) |
| `currencySymbol(currency)`     | « € »                                   | Symbole après un montant saisi (code ISO pour les autres devises) |
| `moneyCompact`                 | « 1,2 k€ »                              | Montant où la place manque                                        |
| `moneyRound`                   | « 1 235 € »                             | Montant sans centimes (graphique)                                 |
| `count(value)`                 | « 3 », « »                              | Compte dans une colonne ou un export, vide pour 0 (un montant exporté vaut « 0 »)|
| `number(value, decimals = 5)`  | « 1 234,5 », « 0,12345 »                | Nombre (5 décimales au plus : `NUMBER_DECIMALS`)                  |
| `quantity({ quantity, unit })` | « 250 g », « 1,5 kg »                   | Quantité (5 décimales) et unité                                   |
| `percent(value, decimals = 5)` | « 12,5 % »                              | Taux donné en pour cent                                           |
| `fileSize(bytes)`              | « 12 Ko », « 1,5 Mo »                   | Taille de fichier (1 Ko au moins)                                 |
| `daysAgo(days)`                | « aujourd'hui », « il y a 3 jours »     | Ancienneté en jours                                               |
| `daysLate(due, today)`         | « 3 j de retard »                       | Retard                                                            |
| `fromNow(date)`                | « il y a 3 heures », « hier »           | Temps relatif (commentaire)                                       |
| `countdown(seconds)`           | « 12 min », « 2 h », « 3 j »            | Temps jusqu’à un moment, dans sa plus grande unité entière (minutes arrondies au-dessus, 1 min au moins) : pastille « Alarmes » |

`PICKER_FORMATS` : formats d'affichage des sélecteurs de dates Mantine (`D MMM YYYY`, `ddd D MMM YYYY`, `D MMM YYYY HH:mm`, `MMMM YYYY`, `YYYY`), appliqués par défaut dans `app/theme.ts`.

## Dates et périodes

### `dates.ts`

Tout jour et toute heure du web sont ceux de Paris, comme l'API, quel que soit le fuseau du navigateur ; un jour `YYYY-MM-DD` (ou un mois `YYYY-MM`) est gardé tel quel.

- `parisDay(value)` : jour à Paris d'un instant (date, texte ISO ou horodatage), un jour ou un mois tel quel : jour d'un temps, d'une ligne d'un tableau, filtres et groupes par date, colonne « Mois »…
- `parisToday()` : aujourd'hui à Paris (`useToday()` de `hooks/use-now.ts` le suit au passage de minuit).
- `parisParts(instant)` : `{ date: 'YYYY-MM-DD', time: 'HH:MM' }` à Paris d'un instant (date ou texte ISO).
- `parisMidnight(day)` : minuit à Paris d'un jour, en date-heure ISO.
- `untilNextParisDay()` : millisecondes jusqu'au prochain jour à Paris, plus une seconde (`refetchInterval` de `useRoutinesData`, avec la fin des occurrences en cours : rechargées au changement de jour).
- `localDay` : `parisDay` sous son ancien nom, lu seulement par la bibliothèque de documents (à réécrire) ; eslint l'interdit ailleurs.
- Réexports de `@ordo/shared` (seul chemin autorisé par eslint) : `monthOfDay`, `yearOfDay`, `parisInstant` (instant d'un jour et d'une heure de Paris : saisie d'un temps, envoi programmé, coche après coup…).

eslint interdit `.slice(0, 10)`, `.slice(0, 7)`, `.split('T')[0]` et `new Date('…T00:00')`, l'import de `dayIn`, `timeIn`, `zonedInstant`, `parisInstant`, `parisParts` depuis `@ordo/shared`, et la lecture d'une `Date` dans le fuseau du navigateur (`get`/`set` `FullYear`, `Month`, `Date`, `Day`, `Hours`, `Minutes`, `Seconds`, `getTimezoneOffset`, `toDateString`, `toTimeString`, `new Date(année, mois, …)`, `dayjs()` avec ou sans argument, une date et une heure sans fuseau dans `new Date(…)` / `Date.parse(…)`, `Intl.DateTimeFormat()` sans argument, le texte d'une `Date` (`new Date().toString()`, `date.toString()`, `String(new Date())`, `` `${new Date()}` ``) ; règle `PARIS_TIME_RULES` de `packages/shared/eslint-rules.js`, commune au web, au paquet partagé et à l'API) : utiliser ces aides. Voir [Dates](../business-rules/cross-cutting/dates.md).

### `periods.ts`

- `PeriodPreset` (type) et `PERIOD_PRESETS` : périodes des formulaires d'export : « Ce mois-ci », « Le mois dernier », « Ce trimestre », « Le trimestre dernier », « Cette année », « L’année dernière » (libellés `DATE_PERIOD_LABELS` de `@ordo/shared`) et « Dates choisies ».
- `presetRange(preset, today)` : premier et dernier jours (inclus) d'une période prédéfinie.
- `quarterName(day)` : « T4 2026 ».
- `periodName(scale, start)` : « Novembre 2026 », « T4 2026 », « 2026 ».
- `relativePeriodName(scale, previous)` : « Ce mois-ci », « Le trimestre dernier »…
- `PeriodState`, `PERIOD_STATES` et `periodState(start, end, now, { endExclusive })` : où en est une période (sprint, évènement, créneau) : « À venir » (bleu), « En cours » (vert), « Passée » (gris), partout.

### `week.ts`

- `calendarFirstDay(week)` : premier jour de la semaine de l'agenda (FullCalendar, 0 = dimanche à 6) ; les sélecteurs de date commencent toujours le lundi (`WeekDatesProvider`).

## Sonneries (`alarm-sound.ts`)

La banque de sonneries, générées en Web Audio, sans fichier (une brique commune : les alarmes, les mails et `RingtoneSelect` s’en servent).

- `unlockAudioOnGesture()` : crée/reprend l’`AudioContext` au premier `pointerdown` ou `keydown` ; renvoie le nettoyage. Utilisé par `AlarmCenter`.
- `startRingtone(id, { loop, durationMs })` : joue une sonnerie en boucle (toutes les `period` secondes) ou une fois, pendant la durée ; renvoie l’arrêt. Silencieuse tant que l’audio n’est pas débloqué. Seul `startRinging` l’appelle (garde eslint).
- `playRingtone(id)` : une fois (nouveau mail, `MailWatcher`, le carillon).
- `setSettingsRingtone(id)` : la sonnerie des réglages de l’utilisateur (`configureRinging`), jouée par « Écouter » sur « Celle des réglages ».
- `previewRingtone(id)` : « Écouter », depuis le clic (crée l’audio au besoin) ; `null` : la sonnerie des réglages. Seul `RingtoneSelect` l’appelle (garde eslint).
- Internes : `resumedAudio()`, `Note`, `arpeggio(...)`, `RINGTONE_NOTES` (notes et période de chaque sonnerie : carillon 880 / 1 175 / 1 568 Hz, bip carré, marimba triangle, cloche avec harmoniques, réveil alterné, harpe en arpège), `playNotes(context, destination, id)` ; variables de module `audio`, `settingsRingtone`.

## Couleurs des graphiques (`chart-colors.ts`)

- `CHART_PALETTE` : couleurs Mantine des séries d’un graphique sans couleur à elles (bleu, sarcelle, orange, violet, rouge, cyan, citron vert, indigo, rose, jaune).
- `paletteColor(index)` : couleur de la série à ce rang, en recommençant après la dernière. Séries et parts des tableaux de bord (`aggregate`, `datasets`), comptes sans couleur de la trésorerie (`accountColors`). Imposé par eslint (pas d’indice ni de `.at()` écrit à la main dans `CHART_PALETTE`).
- `REAL_LOOK`, `FORECAST_LOOK` : allure d’une courbe de solde, « Réel » (bleu) jusqu’à aujourd’hui, « Prévu » (violet, pointillés `strokeDasharray`) après. Graphique de la trésorerie (`balanceChart`) et solde des tableaux de bord (`finance-records`).

## Téléchargements (`download.ts`)

- `download(content, filename)` : enregistre un fichier dans le navigateur (blob, ou data URL convertie en blob).
- `fileName` : réexport de `@ordo/shared`, nom de fichier nettoyé (eslint impose `fileName(titre, extension)`).
- `downloadCsv(lines, title)` : CSV pour tableurs français : points-virgules, virgules décimales, UTF-8 avec BOM, textes entre guillemets.

### `file-text.ts`

- `readFileText(file, encoding)` : texte d’un fichier choisi, dans l’encodage donné (`FileEncoding` de `@ordo/shared`) ; `null` : UTF-8, sauf caractère de remplacement (U+FFFD), alors Windows-1252 (l’encodage habituel des exports bancaires français). Rend `{ text, encoding }`. Utilisé par `StatementImport` (encodage détecté ou choisi) et `TaskImport` (UTF-8 toujours : un autre encodage est refusé par l’API).

Les téléchargements qui appellent l’API (`fetchDownload`, `postExport`, `postTablePdf`) sont dans `api/exports.ts` ([Appels de l’API](api.md#exportsts)).

### `pdf-table.ts`

- `PdfTableRow` (interface) : ligne d’un tableau PDF, un titre de groupe (en retrait selon sa profondeur), une ligne de cellules, ou les totaux d’un groupe ou du tableau (`total` : en gras sur fond grisé).
- `PdfTable` (interface) : tableau que l’API met en PDF (`postTablePdf`) : titre, sous-titre, colonnes, lignes, alignement de chaque colonne. Calculé par `chartPdfTable` (tableaux de bord) et `shoppingPdfTable` (achats).

## Texte, liens, ensembles

- `text.ts` : réexports de `@ordo/shared` (seul chemin pour `collator` et `normalize`) : `collator`, `countOf`, `countWith`, `elides`, `ellipsis`, `fitName`, `nameKey`, `normalize`, `plural`, `sameName` ; et `removedLinksNote(count)` : fin du message d’un changement de projet qui a retiré des liens, « 2 liens retirés. » (rien sans lien), pour les tâches transférées et les routines déplacées (venu de `features/tasks/lib/bulk-label.ts`). Voir [Partagé : core](../shared/cross-cutting/core.md) et [Noms](../business-rules/cross-cutting/naming.md).
- `links.ts` : `linkInputs(links)` : liens d'un élément (évènement, tâche, routine) reçus de l'API, renvoyés en entrée (adresse et libellé seuls). Imposé par eslint. Utilisé par `occurrenceInput` (agenda), `routineInputOf`, `RoutineForm`, `TaskLinks`.
- `countries.ts` : `countryName(code)` (nom français d’un code pays, `Intl.DisplayNames`), `COUNTRY_OPTIONS` (pays ISO 3166-1 triés par nom ; `AddressFields`).
- `sets.ts` : `toggledIn(set, value)` (ensemble avec une valeur basculée), `toggledInList(list, value, on?)` (liste avec une valeur ajoutée en fin ou retirée, ou mise selon `on`), `patchedById(list, id, change)` (liste où l'élément d'un identifiant est changé : changement optimiste, élément enregistré ; inchangée s'il n'y est pas), `replacedById(list, item)` (liste où l'élément du même identifiant est remplacé par celui donné : la réponse d'un enregistrement). Imposés par eslint (`.map` qui compare `id` pour changer un élément interdit).
- `tagged-key.ts` : réexporte de `@ordo/shared` (`core/tagged-key.ts` : les clés des sonneries servent aussi au serveur) `taggedKey(tag, id)` (`<sorte>:<id>`, valeur d'une liste mêlant des sortes : clients et tiers, ids de glisser-déposer), `parseTaggedKey(key)` (l'id peut contenir « : »), `taggedIds(keys, tag)`. Imposés par eslint.
