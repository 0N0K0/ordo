# Champs de saisie communs

Champs de formulaire partagés : montants, quantités, couleurs, icônes, sélections multiples, sélections avec création à la volée, dates, dates et heures, mois, périodes, rappels (tâches, routines, évènements), interrupteurs. Source : `apps/web/src/components/inputs/`. Les règles de validation des formulaires (au blur puis à chaque changement) sont dans `useAppForm` (voir [hooks](../hooks.md#use-app-formts)).

## Nombres et montants

### `number-format.ts`

- `FRENCH_NUMBER_FORMAT` : séparateurs d'un nombre saisi, les mêmes partout : `{ decimalSeparator: ',', thousandSeparator: ' ' }` (« 1 000,5 »), à étaler dans un `NumberField`. Imposé par eslint.
- `optionalNumber(value)` : nombre saisi dans un champ facultatif : `null` quand le champ est vidé ou pas encore un nombre (le `NumberField` donne alors du texte).
- `countLeft(typed, { min, max, fallback, unbounded? })` : nombre entier qu’un champ de nombre borné garde en le quittant : ce qui est tapé arrondi et ramené dans ses bornes (gardé tel quel avec `unbounded`), `fallback` quand rien n’est tapé. Utilisé par `CountInput`.
- `typedNumber(value)` : nombre d'un texte que donne le `NumberField` pendant la saisie d'une décimale (« 12, », « 1,50 » arrivent en textes `12.`, `1.50`) : le nombre, ou le texte quand ce n'en est pas encore un (vide, « - »). Utilisé par `DecimalInput`.
- `optionalNumberProps(form, field)` : props d'un `NumberField` facultatif d'un formulaire Mantine : valeur (vide pour aucune), erreur, et `null` enregistré quand on vide le champ. Utilisé par le stock, les achats, les routines, les alarmes.
- `CALCULATION_ERROR` : « Calcul invalide. », sous un champ de nombre dont le calcul ne se fait pas ; `NEGATIVE_CALCULATION_ERROR` : « Nombre négatif impossible. », sous un champ qui refuse les nombres négatifs quand son calcul en donne un. `INVALID_CALCULATION_ATTRIBUTE` : attribut (`data-invalid-calculation`) du champ d’un calcul impossible, que `useAppForm` cherche avant d’envoyer un formulaire.
- `countTyped(next, value, { min, max })` : ce que garde un champ de nombre borné (`CountInput`) d’un nombre tapé ou du résultat d’un calcul (`CountDraft` : le texte et la valeur sur laquelle il est tapé), et le nombre transmis (un entier dans les bornes ; sinon aucun). `countSettled(draft, value, bounds)` : le nombre qu’il garde en le quittant (`countLeft` de ce qu’il garde ; sa valeur quand rien n’a été tapé dessus ou qu’elle a changé depuis).
- `opensCalculation(key, before, allowNegative)` : une touche ouvre le calcul d’un champ de nombre : `+`, `*`, `/`, une parenthèse, ou un signe moins après un chiffre (partout dans un champ qui ne prend pas de nombre négatif) ; un signe moins en tête reste le signe du nombre. `pastedCalculation(pasted)` : de même pour un texte collé.
- `calculationStart({ text, start, end, typed }, { prefix?, suffix?, thousandSeparator? })` : texte de départ d’un calcul : le nombre affiché sans son préfixe, son suffixe ni ses séparateurs de milliers (« 1 000,5 € » → « 1000,5 »), ce qui est tapé (ou collé) à la place de la sélection, et la place du curseur.
- `settleCalculation(text, { decimalScale?, allowDecimal?, allowNegative?, min?, max?, clamp? })` : ce qu’un champ de nombre garde de son calcul en le quittant (ou par Entrée) : le résultat (`evaluateCalculation` de `@ordo/shared`) arrondi aux décimales du champ (un entier sans décimales, 5 décimales au plus quand le champ n’en fixe pas, `NUMBER_DECIMALS` : 10 / 3 → 3,33333) et ramené dans ses bornes comme un nombre tapé (`clamp` faux : `clampBehavior="none"`, pas ramené) ; rien de tapé : le champ vidé (`''`) ; pas un calcul, une division par zéro `{ error: CALCULATION_ERROR }` ; un résultat négatif dans un champ qui n’en prend pas : `{ error: NEGATIVE_CALCULATION_ERROR }`.

### `NumberField`

Le champ de nombre de l’app : le `NumberInput` de Mantine (mêmes props, et `ref`), qui prend aussi un calcul simple. Taper un signe d’opération (`+ - * /`, un signe moins après un chiffre) ou une parenthèse (la touche, ou le texte que donne un clavier virtuel, `beforeinput`, les claviers Android ne donnant pas la touche), ou coller un calcul (« 12+3 »), change le champ en champ de texte qui garde le nombre et ce qui est tapé, exactement comme tapé (`calculationStart`, le curseur en place) ; le calcul se fait en quittant le champ ou par Entrée (qui garde le champ ouvert, sans envoyer le formulaire) : son résultat (`settleCalculation`) est transmis par `onChange` comme un nombre tapé, puis l’`onBlur` est appelé au tour suivant, le dernier reçu et sans évènement (l’enregistrement, ou `CountInput` qui ramène le nombre dans ses bornes, lit le résultat : « Semaine du mois » à 5, `*2` donne 6 comme 10 tapé ; `onBlur?: (event?) => void` dans `NumberFieldProps`, la base des props des champs de nombre) ; le champ montre de nouveau un nombre. Un calcul impossible (`3 +`, `4 / 0`, une lettre) : « Calcul invalide. » sous le champ (un résultat négatif dans un champ qui n’en prend pas : « Nombre négatif impossible. »), rien de transmis, un formulaire de `useAppForm` pas envoyé (le champ prend le focus), le texte gardé pour être corrigé (vérifié de nouveau à chaque changement). Échap abandonne le calcul (le nombre d’avant revient). Seul le résultat est transmis, jamais le calcul. Le focus et le blur du passage d’un champ à l’autre ne sont pas transmis. Base de `DecimalInput` (donc `AmountInput`, `QuantityInput`, `EffortInput`, `MultiplierInput`, `DiscountInput`), `CountInput`, `DurationInput`, des cellules de nombre de `data-table` (`EditableNumber`), et des autres champs de nombre (alarmes, import de relevés, réglages de facturation, sonnerie, répétitions, listes, ports des comptes mail, date de naissance, filtres, rappels). Garde eslint : `NumberInput` de `@mantine/core` n’est importé que par `NumberField`.

### `CountInput`

Champ d’un nombre entier entre deux bornes (`min`, `max`) : un nombre de jours, une semaine, un intervalle, un trajet. Ce qui est tapé reste tel quel tant que le champ est utilisé (vide, hors des bornes) ; un entier dans les bornes est transmis à chaque frappe ; en quittant le champ, le nombre est arrondi et ramené dans ses bornes (`countLeft` ; vide : `fallback`, par défaut `min` ; `unbounded` : gardé tel quel, son erreur dite sous le champ), transmis, puis l’`onBlur` est appelé (au tour suivant quand le nombre a changé : l’enregistrement lit le nombre ramené). Props : `value`, `onChange(number)`, `min`, `max`, `fallback?`, `unbounded?`, et celles de `NumberField`. Le résultat d’un calcul suit le chemin d’un nombre tapé (`countTyped`, `countSettled`). La seule brique d’un nombre borné : la durée et la semaine d’une répétition (`DurationFields`, `RecurrenceEditor`), le jour du mois (`MonthDayField`), l’« Ouverture » d’une routine (`OpensOnInput`), la répétition d’un budget (`BudgetsPanel`), les trajets (`TravelField`). Garde eslint : pas de `Math.min` / `Math.max` / `Math.round` ni de `Number(…) ||` dans un `onChange` (une saisie n’est jamais bornée ni remplacée pendant la frappe).

### `DecimalInput`

Champ de nombre à décimales, séparateurs français (« 1 000,5 ») : ce qui est tapé reste tel quel tant que le champ est utilisé (« 12, », « 1,50 »), et son nombre est transmis à chaque frappe (12, 1,5), jamais un texte qui en est un (`typedNumber`) ; la valeur reçue revient quand on quitte le champ. 5 décimales au plus (`NUMBER_DECIMALS`), sauf un `decimalScale` donné. Props : celles de `NumberField` (`NumberFieldProps`). Base de `AmountInput`, `QuantityInput`, `EffortInput`, `MultiplierInput`, du pourcentage d'acompte, des heures par jour de la facturation du temps et de la valeur d’un nombre (l’effort) des automatisations des tâches. Imposé par eslint : pas de `decimalScale` sur un `NumberField`.

### `AmountInput`

Champ de montant (`DecimalInput`) : saisi avec jusqu'à `decimals` décimales (défaut 5, `NUMBER_DECIMALS` : un prix unitaire de 0,12345 €, un budget, une remise ; 2, `MONEY_DECIMALS`, pour l’argent qui bouge : montant d’un mouvement, d’une occurrence « modifiée », d’une ligne de répartition en montant, d’un règlement, solde d’ouverture, totaux d’un document importé), affiché hors du champ avec ses centimes toujours et ses autres décimales (« 1,50 € », « 0,12345 € », `decimalsOf`), séparateurs français, suivi du symbole de sa devise (`currencySymbol`). Props : celles de `NumberField` (`NumberFieldProps`), plus `currency` (code ISO, défaut `EUR` ; `null` : pas de symbole ; un `suffix` donné l'emporte) et `decimals`. Utilisé par la facturation, la trésorerie, les achats, les cellules de `data-table`.

### `QuantityInput`

Champ de quantité (`DecimalInput` ; stock, achats, facturation) : 5 décimales au plus, séparateurs français, unité après (`unit`). Props de `NumberField` en plus.

## Sélections

### `BatchMultiSelect`

Sélection multiple qui coche plusieurs options d'un coup (remplace `MultiSelect`, interdit par eslint) :

- tant que la liste est ouverte, les choix sont un brouillon, transmis une seule fois à la fermeture (enregistrer à chaque clic redessinerait la ligne du tableau et fermerait la liste) ; une puce retirée liste fermée est transmise tout de suite ;
- les options déjà choisies viennent d'abord, dans un groupe « Sélectionnés » (puis « Autres » ou leurs groupes), dans l'ordre de l'ouverture (fonction interne `selectedFirst`) ; une liste en arbre (options avec `depth`) garde son ordre ;
- les valeurs s'empilent dans le champ : 5 au plus (`MAX_STACKED`) ; au-delà, 4 puis « X de plus » (`StackedToggle`), dépliable et repliable ;
- chaque puce montre l'avatar de l'option si elle a une couleur ou une image (`hasAvatar`, `ItemAvatar`) ;
- `onCreate(label)` : création à la volée (« Créer « … » », voir `creatable.ts`), la nouvelle valeur ajoutée au brouillon ou enregistrée ; échec en toast.

Props : celles de `MultiSelect` (`value` / `onChange` = la valeur enregistrée), plus `onCreate` et `onPillClick(value)` : le libellé de chaque pastille devient un bouton (« Ouvrir « … » », souligné au survol et au focus) qui ouvre ce qu'il nomme, sans ouvrir la liste ; la croix retire toujours (« Sous-routines » d'une routine : son panneau). Styles : `BatchMultiSelect.module.css`. ~26 fichiers.

### `CreatableSelect`

`Select` d'un réglage (catégorie, magasin, unité…) qui crée aussi ce qui est saisi : « Créer « … » » quand le texte n'est aucun des choix ; le nouveau choix est alors sélectionné. Sans `onCreate`, un `Select` simple. Utilisé par la trésorerie, le stock, les achats, les tâches, les projets, l'agenda : la création à la volée est offerte partout où l'on choisit un réglage (statuts, catégories, unités, magasins, lieux…).

### `creatable.ts`

- `CREATE_VALUE` : valeur `'__create__'` de l'option de création.
- `withCreate(data, search)` : options + « Créer « … » » quand le texte saisi n'est le nom d'aucune (comparaison `sameName` : casse, accents et espaces ignorés). Fonction interne `labelsOf(data)` (libellés à plat, groupes ouverts).
- `keepCreate(filter)` : recherche des options qui garde toujours l'option de création (par défaut : libellés contenant le texte normalisé, groupes compris).

### `RemindersSelect`

« Rappels » d'une tâche, d'une routine, d'un évènement, d'une éphéméride ou d'un anniversaire, le seul éditeur de tous, dans un `LabeledField` : **une ligne par rappel** (10 au plus, `REMINDERS_MAX`), « Ajouter un rappel » (`AddItemButton` ; la ligne ajoutée : « 15 min avant » là où il y a des « avant », sinon « Le jour J à 09:00 »), « Retirer » sur chaque ligne (`RemoveButton`) ; sans rappel : `emptyLabel` (« Aucun rappel. »). Pas de préréglages ni de saisie rapide : chaque rappel se règle par ses champs. Chaque ligne n'a que les champs de son type, parmi ceux de l'élément (`kinds`) :

- case « Le jour J » (`dayLabel` ; « Chaque jour » pour une tâche), quand l'élément a des rappels à une heure et d'autres : cochée, un rappel « À HH:MM » le jour même ;
- décochée : un nombre, son unité (« min » / « h » avant un moment, `kinds` `before` ; « jours » avant un jour, `kinds` `days` : un `Select` s'il y en a plusieurs, sinon le mot) et « avant » ; « 0 min avant » est « Au début » ;
- « Depuis » (un `Select`) quand l'élément a plusieurs repères (`anchors`) : évènements (`EVENT_REMINDER_ANCHORS`) « le début » / « la fin » (« le premier jour » / « le dernier jour » pour un rappel à une heure) ; routines (`ROUTINE_REMINDER_ANCHORS`) « le début de l’ouverture », « la fin de l’ouverture », « le début de l’échéance », « la fin de l’échéance » (« l’ouverture » / « l’échéance », ou « le jour de l’ouverture » / « le jour de l’échéance », pour un rappel à une heure) ; aucun pour une tâche, une éphéméride ou un anniversaire ;
- « à » et l'heure (`TimePicker`) pour un rappel à une heure (le jour J ou N jours avant).

Une ligne est envoyée (`onChange`, `Reminder[]` dans l'ordre enregistré, `normalizedReminders`) dès qu'elle est valide : en quittant son nombre ou son heure, à un choix (case, unité, repère), à l'ajout ou au retrait d'une ligne (un panneau enregistré champ par champ l'enregistre alors). Ses erreurs s'affichent sous ses champs une fois quittée, avec les messages de `reminderSchema` (« Nombre attendu. », « 24 heures maximum. », « Au moins 1 jour. », « 30 jours maximum. », « Heure attendue (HH:MM). ») ; une ligne déjà dans la liste : « Ce rappel est déjà dans la liste. » sous elle. Des rappels changés ailleurs (autre élément d'une sélection, l'API) remplacent les lignes. Props : `label`, `description`, `error` (de la liste, sous les lignes), `kinds` (défaut : les trois), `anchors` (défaut : `start`), `value` (rappels du formulaire ou de GraphQL, lus par `readReminders`), `onChange`, `day` (jour des heures dans les libellés, « le jour J » par défaut, vide pour une tâche), `dayLabel`, `emptyLabel`, `disabled`, `readOnly`. Sous les lignes, « Sonneries » (replié ; « Sonneries (N) » quand N rappels en nomment une) : pour chaque rappel, sa sonnerie (« Celle des réglages » ou l'une de la banque) ; gardée par clé quand on change les autres. Internes : `ReminderDraft`, `draftOf`, `readDraft`, `rowAnchors`, `anchorLabel`, `ReminderRingtones`. Utilisé par les « Rappels » d’une tâche, d’une routine et d’un évènement (`ItemReminders.tsx`, ci-dessous), les éphémérides (`WorkSchedulesManager`), les routines (`RemindersCell`, qui garde les sonneries d'une sélection : tous les types, ou `DAY_REMINDER_KINDS` pour une routine sans aucune heure, `routineHasHours` ; aide de `RoutineSchedule` sans heure : « À une heure du jour de l’ouverture ou de l’échéance, ou de quelques jours avant : donnez une heure « dès » ou « jusqu’à » à ses moments (ou un créneau) pour des rappels avant eux. »), les tâches (`TaskRemindersField`) et les personnes (`PersonDetailsFields`), ces deux-là avec `DAY_REMINDER_KINDS` (`at` et `days`). Garde eslint : `kinds` reçoit `REMINDER_KINDS` / `DAY_REMINDER_KINDS`, pas un tableau écrit sur place.

### `ItemReminders.tsx`

Les « Rappels » d’une tâche, d’une routine et d’un évènement : un champ par sorte d’élément (`RemindersSelect` réglé pour elle), le même dans son formulaire, son panneau et le panneau de ses rappels (« Rappels à venir » de la page « Alarmes »). Props communes : `value`, `onChange(reminders)`, `error`, `disabled`.

- `TaskRemindersField({ value, minDate, startDate, deadline, noDueDay?, onChange, error?, disabled? })` (`noDueDay` : sans échéance réelle, désactivé avec `NO_DUE_DAY_REMINDERS`, « Aucun jour possible selon ses horaires : rien ne sonnera. ») : « À HH:MM » et « N jours avant » l’échéance (`DAY_REMINDER_KINDS`, `day` vide, case « Chaque jour ») ; aide selon « Ouverture » / « Début » / « Échéance » ; désactivé sans échéance (« Donnez-lui une échéance pour recevoir des rappels. »). Utilisé par `TaskCreateForm`, `TaskDetail` (tâches), `ReminderItemPanel` (alarmes).
- `RoutineRemindersField({ timed, value, onChange, error?, disabled? })` : aux quatre repères (`ROUTINE_REMINDER_ANCHORS`) ; `timed` faux (routine sans aucune heure, `routineHasHours`) : à une heure du jour seulement (`DAY_REMINDER_KINDS`), avec son aide. Utilisé par `RoutineReminders` (routines), `ReminderItemPanel`.
- `EventRemindersField({ allDay, value, onChange, error?, disabled? })` : depuis le début ou la fin (`EVENT_REMINDER_ANCHORS`), aide selon la journée entière. Utilisé par `EventForm` (agenda), `ReminderItemPanel`.
- `EphemerisRemindersField({ value, onChange, error?, disabled? })` : rappels d’une éphéméride, comptés depuis le premier jour de chaque suite de jours qu’elle couvre. Utilisé par `ScheduleForm`.

Garde eslint : `RemindersSelect` ne s’importe pas dans les panneaux d’une tâche, d’une routine et d’un évènement, ni dans les formulaires de la disposition commune (`DetailLayout`, dont `TaskCreateForm` et `ScheduleForm`), `RoutineSchedule` et `features/alarms` (hors pages) : ils prennent ces champs.

### `RingtoneSelect`

La sonnerie de ce qui sonne (un rappel dans « Sonneries » de `RemindersSelect`, un temps mort, un minuteur, un minuteur enregistré, les réglages de « Mon compte »), la même partout : « Celle des réglages » en tête, puis les sonneries de la banque (`RINGTONES`) ; au début du champ, « Écouter » (icône lecture, `IconAction` « Écouter « Carillon » ») joue une fois la sonnerie choisie (`previewRingtone` de `lib/alarm-sound.ts` ; « Celle des réglages » : celle des réglages de l’utilisateur), utilisable même champ désactivé. Props : celles d’un `Select` sans `data` ni `leftSection`, `value` (`RingtoneId | null` : null = celle des réglages), `onChange(ringtone | null)`, `withSettings` (défaut oui ; non : la banque seule, pour les réglages eux-mêmes). Gardes eslint : `RINGTONES` ne s’importe que dans `RingtoneSelect` ; `previewRingtone` ne s’importe pas ailleurs.

### `reminder-presets.ts`

Mots des rappels, les mêmes dans l'éditeur et là où ils sont dits :

- `ReminderTarget` (type) : `item` (tâche, éphéméride, anniversaire), `event`, `routine` ; `reminderTargetOf(anchors)` (les quatre repères : une routine ; `end` : un évènement).
- `anchorWords(target, anchor)` : les mots d'un repère (`at` « Au début de l’ouverture », `moment` « le début de l’ouverture », `daysBefore` « l’ouverture », `on` « le jour de l’ouverture ») ; aucun pour `item`.
- `REMINDER_DAYS_TIME` : 09:00, l'heure d'une ligne « jours avant » ajoutée.
- `REMINDER_DAY` : « le jour J ».
- `reminderLabel(reminder, { day?, target? })` : « Au début », « 15 min avant », « 2 h avant », « À 08:00 le jour J » (`day` vide : « À 08:00 »), « 3 jours avant, à 08:00 » ; évènement : « À la fin », « 15 min avant la fin », « À 18:00, le dernier jour », « 3 jours avant le premier jour, à 09:00 » ; routine : « Au début de l’ouverture », « 15 min avant la fin de l’échéance », « À 18:00, le jour de l’échéance », « 3 jours avant l’ouverture, à 09:00 ». Utilisé par « Sonneries » de `RemindersSelect`.
- `alarmWords(reminders, target, countdowns)` : les « Alarmes » d’une tâche (`item` : sans jour), d’une routine ou d’un évènement en mots, les mêmes dans le résumé du groupe de son panneau et dans son aperçu : `{ reminders, countdowns }` (ses rappels par `reminderLabel`, « 2 minuteurs » ou `null`). `alarmSummary(reminders, target, countdowns)` : le résumé du groupe (ses rappels puis ses minuteurs). Utilisés par `TaskPanel`, `RoutineForm`, `EventForm` (résumés) et `item-preview.ts` (agenda). Garde eslint : une liste de `reminderLabel` écrite à la main (`.map`) est refusée.

### `ContactListField`

`ContactListField({ kind, value, onChange, errors?, onBlur? })` : liste à libellés pour joindre une personne ou une organisation, la même pour chaque sorte : `kind="phones"` « Téléphones » (libellé et numéro, « Ajouter un numéro ») ou `kind="emails"` « Adresses mail » (libellé « Libellé de l’adresse mail » et adresse, « Ajouter une adresse », « Retirer l’adresse »), ajout et retrait ; l’erreur de chacun sous lui (`errors`, chemins `N.label`, `N.number` ou `N.address`) ; `onBlur` : un champ quitté, une entrée retirée (enregistrés alors dans un panneau enregistré champ par champ). Téléphones : clients, services et contacts (`ClientPartyForms`), contributeurs et relations ; adresses mail : contributeurs et relations (`PersonDetailsFields`).

## Libellé

- `LabelField` (`LabelField.tsx`) : champ du libellé d'un formulaire (« Libellé » par défaut, « Nom » d'une personne, d'un client), requis par défaut, le même dans tous les formulaires : **fixe en haut du panneau latéral** pendant que le reste du formulaire défile (dans `StickyTop`, voir [Panneaux](panels.md)). Props de `TextInput`, et `sticky` (défaut vrai ; faux : le libellé d'une page, d'une ligne de liste ou d'un jeu de données). Fixe seulement dans son parent : placé dans une ligne (`Group`), il défile avec elle. eslint interdit un `TextInput` qui fait son travail à la main : titré « Libellé » (écrit, entre accolades ou dans une branche d’une condition), titré « Nom » et lié au nom de l’élément (`getInputProps('name')`), ou lié au libellé de l’élément (`getInputProps('label')`) quel que soit son titre (« Objet » d’un document). Un titre calculé ailleurs (une variable, un appel) sur un champ qui n’est pas lié par `getInputProps('label')` ou `getInputProps('name')` ne se voit pas : un tel champ de titre passe par `LabelField` (son `label`), jamais par `TextInput`.
- `LabelFieldProps` (interface) : props de `LabelField`.

## Couleur, icône, liens, groupe de contrôles

- `ColorField` : champ couleur d'un formulaire, le même partout : hexadécimal, palette du thème (`useColorSwatches`) en rangées de 9, libellé « Couleur » par défaut. `onCommit(color)` : la couleur choisie, aussitôt quand elle est prise dans le nuancier, le sélecteur ou la pipette, en quittant le champ quand elle est tapée (une couleur tapée à moitié n’en est pas une) ; non contrôlé (`defaultValue`), seulement quand elle a changé. `onChangeEnd` de Mantine n'est pas dans ses props (il annonce chaque couleur valide en cours de frappe). Dans un panneau enregistré champ par champ : `commitProps('color')` de `useFieldSave` (imposé par eslint dans ces panneaux). Tient lieu de `ColorInput`, interdit par eslint.
- `IconField` : choix d'une icône avec aperçu (`ItemAvatar` grand, initiales sinon) : bouton « Choisir une image », bouton « Retirer » (tertiaire rouge), aide « JPG, PNG, WebP ou SVG — 1 Mo maximum. ». Le fichier est vérifié avant d'être gardé (`ICON_MIME_TYPES`, `MAX_ICON_BYTES`, messages `ICON_ERRORS` de `@ordo/shared`). Props : `value` (`IconValue`), `onChange`, `currentUrl`, `name`, `color`, `error`, `contain` (image entière, logos clients). L'URL d'aperçu est libérée au démontage. Dans un formulaire : `formIconProps(form, champ du fichier, champ du retrait)` (`icon-field.ts`) donne `value` et `onChange` depuis deux champs du formulaire (`File | null` et `boolean`, envoyés avec les valeurs ; dans un panneau enregistré champ par champ, enregistrés ensemble dès qu'ils changent). Imposé par eslint (pas de `value` / `onChange` écrits à la main sur `IconField`). Utilisé par `ProjectForm`, `ClientForm`, `ContributorForm`, `SettingsItemForm`.
- `IconValue` (interface) : `{ file: File | null; remove: boolean }` (nouveau fichier, ou retrait de l'icône actuelle).
- `LinksField` : champ « Liens » d'un évènement, d'une tâche ou d'une routine, le même partout : une ligne par lien (adresse `https://…` avec icône de lien, « Libellé (facultatif) », « Retirer »), « Ajouter un lien » (désactivé à 20, `ITEM_LINKS_MAX`). Props : `form` (le formulaire `useAppForm` de l'élément, son champ `links` validé par `itemLinksSchema`, ou celui de `useFieldSave` : un lien est alors enregistré une fois tapé, en quittant ses champs), `onRemoved` (suite d'un retrait : son enregistrement immédiat, `commit(['links'])`). Utilisé par `EventForm`, `RoutineForm`, `TaskCreateForm`, `TaskLinks`. Imposé par eslint (« Ajouter un lien » dans un `AddItemButton`, placeholder « Libellé (facultatif) »).
- `LabeledField` : libellé au-dessus de contrôles qui ne sont pas un seul champ (liste de champs, groupe de boutons), comme le libellé d'un champ ; les contrôles forment un groupe (`role="group"`) nommé par le libellé. Props : `label`, `description`, `error`, `required` (astérisque), `gap` (4), `children`.

## Interrupteur

### `StateSwitch`

Interrupteur d'un réglage ou d'un mode (un état des données, même dans un en-tête de page ou une barre d'outils, est un bouton d'état, [`StateButton`](data-table.md#statebuttontsx) : fait, traité, favori…) : un élément activé ou non (alarme active, abonnement), un mode d'édition. Nom caché sauf `showLabel`, infobulle (`hint`) affichée même désactivé (`ActionTooltip wrapped`). Props : `label`, `showLabel`, `checked`, `onChange(checked)`, `hint`, `color`, `icon` (dans le curseur quand actif), `size` (`sm`), `disabled`. Utilisé par `AlarmList`, `CalendarPage`. eslint interdit `aria-pressed` (sauf dans `StateButton`), un `Switch` à libellé caché écrit à la main et un `Switch` / `StateSwitch` de favori.

## Dates et périodes

Aujourd'hui (« Aujourd’hui » et le jour mis en avant dans le calendrier) est le jour à Paris dans chacun d'eux, quel que soit le fuseau du navigateur (`parisToday`, `parisTodayDays`). Un seul champ par rôle, partout (gardes eslint : `DatePickerInput`, `DateInput`, `DateTimePicker`, `MonthPickerInput` et `DatePicker` de Mantine ne s'importent que dans ces briques, `PeriodPicker` (`components/page`, avec `MonthPicker` et `YearPicker`) et `app/theme.ts` ; une période n'est pas deux `DateField` / `DateTimeField` étalés d'une borne `{...range.start}`). Chaque sélecteur met en avant le jour du jour dans son calendrier (`highlightToday`) et offre « Aujourd’hui » à côté (« Ce mois-ci » pour un mois), sauf quand ce jour ne peut pas être choisi ; les semaines commencent le lundi (`WeekDatesProvider`). Validation inchangée : au blur (à la fermeture du calendrier pour une période), messages des schémas, `END_AFTER_START` pour une fin avant le début.

### `DateField`

Un jour : `DatePickerInput` de Mantine avec « Aujourd’hui » (`todayPresets`). Props : celles de `DatePickerInput` d'un jour (sans `type`, `presets`, `highlightToday`), et `excludedDay?` : jours grisés, toujours choisissables (`excludedDays` de `date-fields.ts` : l’« Échéance » d’une tâche, les jours que ses horaires excluent, `taskExcludedDay`). Formulaires, panneaux, cellules (`EditableDate`, `DateCell`, `EventWhenCell` d'un évènement journée entière, `ExpiryCell`), filtres (« Date précise »).

### `DateTimeField`

Un jour et son heure dans un seul sélecteur : `DateTimePicker` de Mantine (24 h), « Aujourd’hui » à l'heure déjà choisie. Props : celles de `DateTimePicker` (sans `type`, `value`, `onChange`, `presets`, `date`), `day` (YYYY-MM-DD), `time` (HH:mm ; vide : le champ dit « 3 nov. 2026, heure à choisir »), `onChange(day, time)` (les deux vides une fois effacé), `minInstant` (premier moment possible, à la place de `minDate`, qui est alors ignoré : lu à l’heure de Paris et arrondi à la minute supérieure, les jours d’avant grisés, les heures d’avant de ce jour refusées par le sélecteur d’heure, « Aujourd’hui » pas avant lui ; `pickerMoment`). Une journée entière (sans heure) est un `DateField`. Utilisé par les alarmes (« Date et heure »), les temps (« Début »), « Faite le » d'une occurrence de routine passée, l'envoi programmé d'un mail, `EventWhenCell`.

### `MonthField`

Un mois : `MonthPickerInput` de Mantine avec « Ce mois-ci » (`thisMonthPresets`). Budgets de la trésorerie (mois, « À partir de » / « Jusqu’à », `MonthCell`), graphiques (`CalendarPeriodPicker`).

### `PeriodField`

Une période « du … au … » en un seul champ, partout où un début et une fin vont ensemble : le champ dit la période (« Du 3 nov. 2026 au 12 nov. 2026 », « Dès le 3 nov. 2026 », « Jusqu’au 12 nov. 2026 », « lun. 3 nov. 2026, 09:00 – 17:00 ») et ouvre un calendrier de plage :

- en tête, la borne en cours de choix (`SegmentedControl` : « Début » / « Fin », ou les noms donnés par `bounds`, avec leur valeur ou « Dès le début » / « Jusqu’à la fin », `openBounds`) ; on choisit le début, puis la fin ; un début après la fin déplace la fin, une fin avant le début déplace le début (`followBounds`), les jours avant le début sont grisés pour la fin ; `keepLength` : déplacer le début déplace la fin d'autant ;
- chaque bout non requis (`required` : `true` les deux, `'start'` ou `'end'`) peut rester vide et se vide seul : « Sans début » / « Sans fin » (« Sans » + le nom de la borne) ; un bouton efface toute la période dans le champ fermé ;
- « Aujourd’hui » choisit aujourd'hui pour la borne en cours ;
- `times` : période date et heure, l'heure de chaque bout sous son nom (`TimePicker`), « Valider » ferme ; `optionalTimes` : heures effaçables ; `sameDay` : un seul jour et ses deux heures (un créneau, une occurrence de routine) ;
- la période est donnée (`onChange(days, times?)`) quand elle est complète (sa fin choisie ; sans heure, le calendrier se ferme alors), quand un bout est vidé, et à la fermeture s'il reste un changement : un panneau enregistré champ par champ l'enregistre alors (une seule fois) ; puis ses bouts sont quittés (`onBlur`, validation au blur) ;
- un bout hérité : grisé dans le champ (`hints` : ce que suit un bout vide, « 12 nov. 2026 (parent) » ; une valeur héritée), et sous le champ, bout par bout, `InheritanceNote` (« Ouverture : Hérité de … », « Vider » / « Rétablir l’héritage », `inheritance`).

`excluded?` : pour chaque borne, les jours grisés dans le calendrier, toujours choisissables (`excludedDays`) ; `shownBounds?` : ce que le champ montre pour une borne à la place de son jour (l’échéance réelle d’une tâche, `RealDueDate`), le calendrier s’ouvrant sur son jour. Props : celles de `RangeBinding` (`value`, `times`, `onChange`, `errors`, `onBlur` : `formRange(form, début, fin, heures?)` s'étale tel quel), `label`, `aria-label`, `description`, `placeholder` (« — »), `required`, `bounds`, `openBounds`, `hints`, `inheritance`, `min`, `max`, `sameDay`, `keepLength`, `optionalTimes`, `weekday` (jours avec leur jour de semaine), `error`, `disabled`, `readOnly`, `size`, `w`, `style`, `popoverProps`, `data-autofocus`. Interne : `indexOf`. Styles : `PeriodField.module.css`. `PeriodBoundInheritance` (interface) : `InheritedFieldState` et `from`.

Champs en `PeriodField` : tâche (« Dates » : début et fin ; « Ouverture et échéance », chaque bout hérité à part ; panneau et création), sprint (« Période », requis), projet (« Dates »), créneau et éphéméride (« Période » de la répétition, début requis ; « Période » de chaque exception, requise), cas d'une répétition (« Période », chaque bout facultatif), évènement (« Dates » avec les heures, sauf journée entière ; « Nouvelle date » d'un report), un créneau ou une occurrence de routine dans l'agenda (« Jour » et ses heures, `sameDay`), livraison (« Attendue » / « À retirer »), période de prestation d'un document, temps à facturer (« Période »), recherche de mails (« Reçu »), exports (« Dates », `PeriodRangeFields`). Restent une cellule par bout dans les tableaux (`DateCell`, `EventWhenCell`, `dateRangeProps`), les deux mois d'un budget (`MonthField`), et les heures seules (créneaux d'une routine, cas d'une répétition : `TimePicker` avec `rangeProps`).

### `period-field.ts`

- `PeriodSide` (type), `PeriodDraft` (interface : `days`, `times`, `side`, la période en cours de choix), `PeriodPickOptions` (`sameDay`, `keepLength`).
- `PERIOD_BOUNDS` (« Début », « Fin »), `PERIOD_OPEN_BOUNDS` (« Dès le début », « Jusqu’à la fin »).
- `pickPeriodDay(draft, day, options)` : la période après un jour choisi, et si elle est complète.
- `periodError(days, times)` : `END_AFTER_START` pour une fin avant le début, heures comprises (strictement après).
- `boundText(day, time?, weekday?)` : un bout en mots, comme les sélecteurs (`PICKER_FORMATS`).

### `date-fields.ts`

- `TODAY_LABEL` (« Aujourd’hui »), `THIS_MONTH_LABEL` (« Ce mois-ci »).
- `pickerDay(bound)` : jour d'une borne donnée à un sélecteur (jour, « YYYY-MM-DD HH:mm:ss » ou instant).
- `pickerMoment(instant)` : borne d'un sélecteur de date et heure depuis un instant : son jour et son heure à Paris (« YYYY-MM-DD HH:mm:00 »), arrondis à la minute supérieure (jamais avant l'instant). Utilisé par `DateTimeField` (`minInstant`).
- `parisTodayDays(getDayProps?)` : `getDayProps` d'un calendrier Mantine qui marque aujourd'hui à Paris (`data-today`, mis en avant par `highlightToday` ; Mantine marquerait le jour du fuseau du navigateur), les props de chaque jour données gardées. Utilisé par `DateField`, `DateTimeField`, `PeriodField`.
- `todayPresets({ min, max, time })` : « Aujourd’hui » (à Paris) d'un sélecteur (`presets` de Mantine ; avec l'heure pour un date et heure, pas avant une borne `min` « YYYY-MM-DD HH:mm:ss » d'aujourd'hui), aucun quand aujourd'hui ne peut pas être choisi ; `thisMonthPresets({ min, max })` : « Ce mois-ci ».
- `formDateTime(form, champ du jour, champ de l'heure)` : lien d'un `DateTimeField` avec deux champs d'un formulaire Mantine (valeurs, les deux mis d'un coup, erreur, blur).
- `formInstant(form, champ)` : lien d'un `DateTimeField` avec un champ d'instant (texte ISO, `null` pour aucun) d'un formulaire Mantine : son jour et son heure à Paris, l'instant écrit depuis le jour et l'heure choisis (`parisInstant`, vidé : `null`), erreur, blur. Utilisé par `DeliveryForm` (période d'une livraison). Interne : `PickerPreset`, `DateTimeBinding`.

### `date-range.ts`

Règles d'une période : la fin suit le début, un seul message (`END_AFTER_START`, « La fin doit suivre le début. »), les jours impossibles grisés.

- `RangeBinding` (interface) : `value`, `onChange(next, times?)`, `times?`, `errors?`, `onBlur?` ; `RangeTimes` (type) : heures du début et de la fin.
- `followBounds(bounds, side, value)` : bornes après un changement : un début mis après la fin déplace la fin à lui, une fin mise avant le début déplace le début.
- `rangeError(start, end, strict?)` : `END_AFTER_START` si la fin précède le début (`strict` : strictement après, pour des heures).
- `rangeProps(binding, strict?, onLeave?)` : props des deux champs (valeur, changement avec `followBounds`, erreur, blur) ; avec `onLeave` (heures tapées : chaque frappe est un changement), l'autre borne ne suit qu'en quittant le champ, jamais pendant la saisie (heures d'un moment de routine `SlotTimesFields`, d'un cas de créneau `ScheduleRepetition`) ; la fin reçoit `END_AFTER_START` si besoin. Heures seules (`TimePicker`).
- `dateRangeProps(binding, { min, max, month })` : props des deux sélecteurs d'une période gardée en deux champs (une cellule par bout, les deux `MonthField` d'un budget), à étaler (`{...range.start}`) ; la fin ne peut pas être choisie avant le début (`minDate`) ; `month` : bornes en mois (YYYY-MM).
- `formRange(form, startKey, endKey, timeKeys?)` : lien (`RangeBinding`) avec les champs d'un formulaire Mantine : valeurs (et heures avec `timeKeys`), toutes mises à jour d'un coup, erreurs (celle d'une heure quand son jour n'en a pas) et validation au blur.
- Types internes : `Bound`, `RangeSide`, `BoundProps`, `DateBoundProps`, `DateRangeOptions`.

eslint impose ces aides : `minDate` / `maxDate` tirés d'une autre borne et les anciens messages (« Avant la date de début »…) sont interdits.

### `use-period-range.ts`

- `PeriodRange<P>` (interface) : période d'un formulaire d'export : `today`, `preset` / `setPreset`, `custom` / `setCustom` (dates saisies pour « Dates choisies »), `from`, `to`, `valid` (deux jours connus et dans l'ordre).
- `usePeriodRange(initial, resolve?)` : état de cette période ; les dates saisies partent du mois dernier ; `resolve` donne les jours des préréglages propres au formulaire au-delà de `PERIOD_PRESETS`. Utilisé par les exports de la facturation et de la trésorerie.

### `TimeSlotFields`

Un horaire sur une ligne, le même partout : « Début [HH:MM] Durée [j] [h] [min] Fin [HH:MM] [jour] ». La durée et la fin se recalculent l'une l'autre, sans limite de 24 h ni champ verrouillé (« 22:00 » pendant 3 h finit à « 01:00 » « le lendemain ») ; changer le début garde la durée ; une fin saisie avant le début passe au lendemain, une fin égale au début reste (durée nulle, interdite partout : « La fin doit suivre le début. » sous elle, jamais le lendemain) ; une heure tapée s'applique une fois son champ quitté (chaque chiffre tapé est un changement). Le jour de la fin : « le jour même » (défaut, discret : sans bordure), « le lendemain », « J+2 »… jusqu'à J+30 (`endDayText`). Avec `sameDay` (des heures d'un même jour ; plus d'utilisateur aujourd'hui), ni jours dans la durée ni jour de la fin : une fin avant le début garde sa valeur et montre « La fin doit suivre le début. » sous elle, une fois un champ quitté ; changer le début garde la fin si la durée la ferait passer au lendemain, et une durée tapée au-delà de 23:59 reste telle quelle pendant la frappe, ramenée à 23:59 en quittant le champ. Props : `value` (`{ start, minutes }`), `onChange` (`TimeSlotValue` : `start`, `minutes`, `end` `{ time, days }`), `name` (dans les noms accessibles : « Début, cas 1 »), `sameDay`, `onCommit` (un champ quitté, un jour choisi), `withDuration` (défaut vrai ; faux : sans les champs de la durée, « Début [HH:MM] Fin [HH:MM] [jour] », la plage d'un moment de routine dont la « Durée » est un autre champ), `maxMinutes` (durée la plus longue : 24 heures pour les « Horaires » d’un évènement, `EventWeekdayHours`, `EventDays` avec des lignes ; une durée tapée plus longue ou nulle reste dans son champ sans être donnée, jamais changée pendant la frappe, la nulle avec « La fin doit suivre le début. », la plus longue ramenée à elle une fois le champ quitté ; une fin égale au début refusée de même ; le choix du jour de la fin va jusqu’au jour qu’elle atteint). Sa durée est un `DurationInput` (avec les jours ; jamais vide). Calculs : `timeSlotEnd`, `timeSlotDuration` de `@ordo/shared`. Utilisé par les horaires des créneaux, éphémérides et tâches (`ScheduleTimesFields`) et les heures d'un évènement (`EventDays`), sur plusieurs jours tous deux, et par la plage d'un moment de routine (`SlotTimesFields`, sans durée) ; `sameDay` n'a plus d'utilisateur. Le choix du jour de la fin va jusqu'à J+30, ou jusqu'à celui de la fin s'il est plus loin. Garde eslint : deux `TimePicker` voisins écrits à la main sont refusés.

### `DurationInput`

Une durée, le même champ partout : « Durée [j] [h] [min] », un nombre par partie (les jours seulement avec `withDays`), son libellé au-dessus, son erreur dessous. Chaque changement donne les minutes ; toutes les parties vidées : aucune (`null`), sauf `required` (vide vaut 0). Props : `value` (minutes ou `null`), `onChange`, `onBlur?`, `onFocus?`, `label?` (« Durée »), `name?` (dans les noms accessibles : « Durée en heures, moment 1, cas 1 »), `withDays?`, `maxHours?` (999 avec les jours, sinon 24), `required?`, `error?`, `size?`, `readOnly?`. Utilisé par `TimeSlotFields` (la durée d'un horaire), la « Durée » d'un moment de routine (`SlotTimesFields`) et celle d'une tâche (`TaskPanel`) : même champ et même mot pour les deux. Garde eslint : un champ nombre au suffixe « min » écrit à la main (`rightSection` « min ») est refusé.

### `DayChips`

Des jours à cocher, plusieurs d'un coup, en petites puces sur une ligne (`Chip.Group` multiple) ; la valeur rendue est triée. Props : `days` (jours proposés), `value`, `onChange`, `label(day)`. Utilisé par les jours d'une règle hebdomadaire (`RecurrenceEditor`), les jours d'une plage horaire (`ScheduleTimesFields`, `rangeDayChoices`) et les jours d'un moment d'une routine dont les occurrences peuvent tomber sur plusieurs jours de la semaine (`MomentsEditor`, `momentWeekdaysOffered`). Garde eslint : une puce par jour de la semaine écrite à la main (`WEEKDAY_SHORT_LABELS.map(…)` dans du JSX) est refusée.

### `PeriodRangeFields`

Champ « Dates » d'une période d'export (`PeriodField`, début et fin requis) : affiché (désactivé) pour un préréglage, choisi pour « Dates choisies » (`custom`). Prop : `range` (`usePeriodRange`).
