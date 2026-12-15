# Hooks web (`hooks`)

Hooks transverses de l'application web, sans rien d'une feature : action envoyée au serveur, heure courante, clés des listes, paramètres d'URL, valeur suivie dans un panneau, place dans la fenêtre, écran. Source : `apps/web/src/hooks/` (un fichier `use-*` par hook ou par famille de hooks). Ces hooks ne dépendent d'aucune feature (règle eslint). Ceux des mutations sont dans [API](api.md) ; les fonctions des formulaires et de l'archivage dont ces hooks se servent sont dans [Utilitaires](lib.md) (`form.ts`, `archive.tsx`). eslint refuse un hook exporté par un fichier de `lib/` (`folders/hooks-in-hooks`).

## Actions

### `use-async-action.ts`

`useAsyncAction(action, { success, fallback, onDone, onError })` : action d'un formulaire envoyée au serveur (mutation, téléchargement) : `loading` pendant l'exécution, toast de succès (`success` : un texte, ou une fonction du résultat) puis `onDone(result)`, ou échec en toast (`fallback` défaut « Action impossible. ») ou par `onError`. Rend `{ run, loading }`. Imposé par eslint (un `setLoading(false)` dans `finally` est interdit).

## Formulaires

### `use-app-form.ts`

- `useAppForm({ initialValues, schema })` : formulaire Mantine aux règles de l'application : validation par schéma (zod, `schemaResolver` synchrone) au blur, puis à chaque changement d'un champ qui a une erreur ; pas de validation au montage. Son `onSubmit` n'envoie pas le formulaire tant qu'un de ses champs de nombre garde un calcul impossible (« Calcul invalide. » sous lui, attribut `INVALID_CALCULATION_ATTRIBUTE` de `NumberField`) : ce champ prend le focus ; envoyé sans évènement (raccourci d’envoi d’un éditeur), il cherche ce champ dans le formulaire du champ en cours de saisie.

### `use-field-save.ts`

- `useFieldSave(base, { save, schema, saved?, onBlur?, readOnly?, onSaved?, toSaved?, check?, together?, derive? })` : panneau de détail d'un élément existant enregistré champ par champ, comme celui des tâches : tous les panneaux de détail d'un élément existant s'enregistrent ainsi, la création reste un formulaire avec son bouton. Prend le formulaire `useAppForm` de l'élément et rend `{ form, saving, commit, settled, fieldProps, commitProps, group }` (interface `FieldSave`, options `FieldSaveOptions`) :
  - `form` : le même formulaire, dont chaque champ est enregistré dès qu'il change (listes, dates, interrupteurs, `getInputProps` d'un champ de choix, `setFieldValue`, `setValues`), ou en le quittant pour ceux de `onBlur` (textes, nombres, description, liens, lieu ; Entrée dans un texte les enregistre aussi : `onSubmit` remplacé). Les champs passés à `LinksField`, `optionalNumberProps` ou un composant qui prend `form` marchent tels quels.
  - Chaque champ est d'abord vérifié par le schéma, sur toutes les valeurs (une règle entre champs compte) : son erreur s'affiche sous lui (règles de `useAppForm` : en le quittant, puis à chaque changement) et il n'est pas enregistré.
  - Le changement s'affiche tout de suite ; les enregistrements passent l'un après l'autre (`save(changes, previous)` : les champs changés seulement, un patch, jamais l'élément entier ; et toutes les valeurs telles qu'enregistrées avant, le dernier envoi). Tous les formulaires n'envoient que `changes` : leur `save` ne prend pas `previous` (garde eslint sur le `save` de tout `useFieldSave`, écrit sur place : une fonction nommée ailleurs est refusée, la garde ne verrait pas ses paramètres), sauf exceptions écrites, où une valeur envoyée se lit dans un autre champ : `TimeEntryForm` (le jour et l'heure de début font un seul champ de l'API), `EntryForm` (le sens est le signe du montant et des lignes), `ImportedDocumentForm` (le nom libre du client dépend de son client), `ShoppingForm` (recoché « périssable », le mode et la date qu'il avait, retenus au décochage, partent avec lui), `SettingsItemForm` (l'entrée d'une liste peut joindre plusieurs champs : ceux qui diffèrent du dernier envoi sont envoyés), `EventForm` (une série, ou une répétition donnée, est enregistrée entière pour sa portée). Un échec remet le champ comme il était enregistré, dans un toast d'erreur (qui reste) ; une erreur de l'API sur l'un des champs va sous lui (la saisie reste) ; une confirmation refusée (`ActionDeclined`, par exemple `withLossConfirmation`) remet le champ sans toast. `onSaved(result, changes)` suit un enregistrement réussi.
  - `saved` : valeurs de l'élément dans le cache, suivies quand elles changent ailleurs (une cellule, un autre onglet), sauf pour un champ en cours de saisie.
  - `commit(fields, { always?, withGroup? })` (`CommitOptions`) : vérifie et enregistre les champs donnés tout de suite ; ceux du groupe (`together`) en sont retirés, sauf `withGroup` : un champ dont le changement vide le groupe l’envoie vidé avec lui (le statut ou le sens d’un mouvement retire ses règlements : `EntryForm`) ; ainsi rien n’envoie le groupe par mégarde (un éditeur sans `getInputProps` : la description en la quittant, un lieu choisi, un lien retiré), quand ils ont changé, ou toujours (`always` : un enregistrement qui emporte plus que ses champs, les déplacements d'une routine rétablis avec sa répétition) ; rend `false` quand l'un est invalide (pas enregistré).
  - `check(values, fields)` : erreurs que le schéma ne peut pas trouver, sur les champs sur le point d'être enregistrés (une connexion dont un serveur a changé attend son mot de passe : `MailAccountForm`, `passwordsToRetype`) ; les champs ne sont pas enregistrés, les erreurs dessous.
  - Ce qui n'est pas encore enregistré (un texte tapé sans quitter le champ, tout champ qui diffère de ce qui est enregistré) l'est quand le panneau qui tient le formulaire se ferme (bouton, Échap, clic dehors : un champ invalide le garde ouvert une fois, son erreur dessous), quand le formulaire disparaît (panneau fermé par son contenu ou remplacé, page quittée dans l'app) et quand le navigateur quitte la page (`pagehide`) : `usePanelFlush` (`components/panels`), sans rien à écrire dans les panneaux. Fermé avant la fin de ses enregistrements, le formulaire laisse une notification qui les suit : « Enregistrement… », puis « Enregistré. » ou l'erreur (qui reste jusqu'à sa fermeture ; une erreur sur un champ y est dite, le champ n'étant plus visible). Rien en lecture seule ni sur un nouvel élément. Imposé par eslint : pas de `onBlur` qui lit `event.currentTarget.value` dans un panneau enregistré champ par champ (liste `DETAIL_PANELS` de la règle).
  - `fieldProps(field)` : `{ value, onChange, onBlur }` d'un éditeur sans `getInputProps` lié à un champ enregistré en le quittant (une description `MarkdownEditor`, une adresse `AddressFields`, des téléphones ou des adresses mail `ContactListField`, une signature `RichEditor` / `LazyRichEditor`). Imposé par eslint (pas de `onBlur={() => commit(...)}` sur ces éditeurs).
  - `commitProps(field)` : props `getInputProps` du champ plus `onCommit`, enregistré seulement quand le champ annonce sa valeur choisie, quelle que soit la liste `onBlur` : une couleur (`ColorField` : prise dans le nuancier, aussitôt ; tapée, en la quittant). Imposé par eslint (pas de `getInputProps` sur `ColorField` dans un panneau enregistré champ par champ). Utilisé par `ProjectForm`, `ClientForm`, `SettingsItemForm`.
  - `settled()` : promesse tenue une fois les enregistrements demandés passés (réussis ou non) : avant une action sur l'élément tel qu'enregistré (aperçu du PDF, validation d'un document).
  - `toSaved(values)` : les valeurs telles qu'elles sont enregistrées, tirées de celles du formulaire (une ligne vierge retirée : `withoutBlankLines` dans `DocumentEditor`) : comparées aux valeurs enregistrées et envoyées ; le formulaire garde ce qui a été saisi (ses erreurs trouvées dessus, à leur place).
  - `together` : les champs qui ne valent qu’ensemble (une connexion, des totaux ; voir [UX](../ux.md#où-se-trouvent-les-formulaires)) : aucun n’est enregistré seul (ni à son changement, ni en le quittant, ni par un `commit` sans `withGroup`) ; fermer le panneau (ou quitter la page, le formulaire disparu) enregistre le groupe changé s’il est valide, et le garde ouvert s’il est invalide, ses erreurs dessous (`groupCloseDecision` : rien, enregistrer, rester ouvert ; une fois, comme un champ invalide) ; une valeur du groupe changée ailleurs pendant qu’il est saisi sans être enregistré : la saisie est gardée et le dernier enregistrement l’emporte, comme pour tout champ ; leur erreur s’affiche sous eux comme ailleurs (en les quittant, puis à chaque changement). `group` (`FieldGroup`) : `active` (élément existant, pas en lecture seule, avec un groupe), `changed`, `invalid` (`fieldGroupState`), `saving` (son enregistrement en cours) et `save()`, qui vérifie (schéma et `check`) et envoie ensemble ceux qui ont changé, avec ce que le groupe donne à d’autres champs (`derive(values)` : l’échéance des conditions de règlement, le montant et le libellé d’un mouvement vide), posé dans le formulaire une fois valide ; un échec remet le groupe et ces valeurs données comme enregistrés (`fieldChanges` les compte parmi les champs envoyés, `groupFields`) ; rend `false` quand l’un est invalide. Son bouton : `GroupSaveButton` ([Actions](components/actions.md#groupsavebuttontsx)). Utilisé par `MailAccountForm`, `ImportedDocumentForm`, `EntryForm`, `DocumentEditor`. Imposé par eslint dans les panneaux de détail : pas de `commit(…, { withGroup })` dans un `onBlur` ou un `onCommit` (le groupe n’est jamais envoyé en quittant l’un de ses champs) ; deux champs côte à côte d’une même valeur hors groupe (montant et type d’une remise ou d’un acompte, voir [UX](../ux.md#où-se-trouvent-les-formulaires)) partent ensemble en quittant le montant, par `commit` sans `withGroup`.
  - `saving` : un enregistrement est en cours (`SaveStatus`).
  - Sans `save` (un nouvel élément) ou en lecture seule : le formulaire tel quel, enregistré par son bouton (`commit` ne fait rien).
  Utilisé par `RoutineForm`, `EventForm`, `TimeEntryForm`, `AlarmForm`, `TaskLinks`, `TaskDescription`, l'effort du panneau d'une tâche (`TaskDetail`), les listes d'une routine, d'un évènement ou d'une tâche (`ListLinksField`), les panneaux de l'économat (`ShoppingForm`, `ShoppingListForm`, `DeliveryForm`, `ListFields`) et des finances (`RecurringForm`, `ImportedDocumentForm`, `ResourceForm`, `ClientDetailsForm`, `ClientServiceForm`, `ClientContactForm`, `CatalogItemForm`, `CompanyForm`, `DocumentEditor`, `EntryForm`, `BudgetForm`, `RelationForm`), des ressources et du transversal (`ProjectForm`, `ClientForm`, `MilestoneForm`, `SprintForm`, `ContributorForm`, `ChartEditor`, `MailAccountForm`, `MailSearchForm`, `SignatureForm`, `SettingsItemForm`, `ScheduleForm`, `LinkForm`) : tous les panneaux de détail de l'app. Imposé par eslint : pas de bouton « Enregistrer » (`FormActions` sans `submitLabel`, ou « Enregistrer… ») dans ces panneaux (liste d’achats des composants dans la règle). Exceptions voulues : « Enregistrer » de la numérotation des documents (`NumberingSettings`), qui change un compteur, et celui des champs qui ne valent qu'ensemble : dans un panneau enregistré champ par champ, `GroupSaveButton` (`together`) ; dans un panneau qui ne tient que ces champs, son formulaire (le jour et les heures d'une occurrence de routine ou d'un créneau depuis l'agenda : `RoutineOccurrenceForm`, `SlotEditForm`, hors de la liste d’achats).

## Archivage

Voir [Règles : archivage](../business-rules/cross-cutting/archiving.md) et les fonctions de `lib/archive.ts` ([Utilitaires](lib.md#archivage-archivets)) et `components/actions/archive-entries.tsx` ([Actions](components/actions.md#archive-entriestsx)).

### `use-set-archived.ts`

- `useSetArchived(kind, invalidate = [[]], confirmLoss?)` : la mutation (`setArchived` de `api/archive.ts`), puis les requêtes rafraîchies (par défaut toutes : l'élément peut apparaître dans beaucoup de listes, sélections, filtres) ; `confirmLoss` (`LossConfirmation`, en pratique `withLossConfirmation` des features) demande ce que l'archivage perd quand l'API le refuse sans confirmation (créneaux, types, personnes : `useSlotSourceArchiving`, garde eslint).

### `use-archived-toggle.ts`

- `ArchivedToggle` (interface) et `useArchivedToggle(items, isArchived?)` : « Afficher les archivés » d'une liste, d'un tableau, d'un tableau de bord : éléments affichés (`shown`), état (`showArchived`) et props de l'interrupteur (`toggle` : `checked`, `onChange`, `count` ; sans archivé, l'interrupteur ne s'affiche pas).

## Temps

### `use-now.ts`

`useNow(active, everyMs = 1000)` : heure courante, rafraîchie à intervalle tant que `active` (juste après chaque changement de seconde, de minute… : une heure affichée à la minute n'est jamais en retard), figée sinon. Utilisé par l'horloge de l'en-tête, les chronos, les routines, l'agenda.

`useToday()` : jour courant de l'utilisateur, qui change tout seul à minuit (vérifié chaque minute) : les pastilles du menu (`NavBadges`), l’accueil (`HomePage`) et « Prévu et réalisé » (`PlannedTime`) suivent le jour sans recharger ni naviguer.

## Listes et panneaux

### `use-item-keys.ts`

`useItemKeys()` et la fabrique qu’il garde, `itemKeys()` (`ItemKeys` : `keyOf(item, replaced?)`, `keysOf(items)`, `removedAt(index)`) : clés stables des éléments d’une liste modifiée sur place (les lignes des « Horaires » d’un évènement, `EventWeekdayHours` ; les exceptions d’une répétition, `PeriodExceptions` ; les moments et horaires d’une routine, `RoutineSchedule` ; les horaires d’un déplacement de routine, `RoutineMoveForm` ; les actions d’une automatisation, `TaskAutomationFields` ; les factures réglées d’un mouvement, `EntryForm` ; les plages d’un créneau, `ScheduleRepetition` ; les liens, `LinksField` ; les contacts, `ContactListField` ; les lignes d’une adresse, `AddressFields` ; les fichiers d’un mail en rédaction, `MailComposer`), jamais leur position : une clé par objet, gardée par celui qui le remplace (`replaced`) ; dans `keysOf`, un objet jamais vu à une place dont l’objet d’avant a disparu prend sa clé (une liste recopiée, des valeurs reprises d’un enregistrement : mêmes champs, pas de focus perdu) ; retirer une ligne du milieu ne donne pas ses champs à la suivante, tant que la liste garde ses objets (une ligne retirée par `filter`, une ligne changée remplacée à sa place ; une liste entièrement recopiée, comme `removeListItem` de Mantine, perdrait les clés après la ligne retirée). Une valeur (un texte, deux peuvent être pareils ; une place vide, `null`) a la clé de sa place, même dans une liste d’objets ; les places après une ligne retirée remontent (`removedAt`) ; une liste vidée repart de clés neuves. Une clé n’est jamais donnée deux fois dans une même liste (un objet deux fois, un objet remis). Gardes eslint : pas d’autre `new WeakMap` dans le web ; pas de clé faite de la position (`key={index}`, `` key={`x-${index}`} ``, `i`, `idx`, `pos`, `position` ; pas `keys[index]` ni `slot.index`) : une liste en lecture seule (lignes d’un résumé, d’une infobulle, d’un menu, squelettes) le dit en exception.

### `use-live-value.ts`

- `useLiveSource(value)` : source (`LiveSource` : `get`, `subscribe`) d'une valeur du composant, le même objet à chaque rendu, annoncée à chaque changement : donnée au contenu d'un panneau ouvert sur une copie (un panneau ne se rend qu'une fois à son ouverture), pour qu'il suive la valeur sans connaître la requête qui la tient. Utilisé par `SettingsList` (ses éléments, pour `SettingsItemForm`), `ClientBillingSection` (client archivé, pour `ClientPartyForms`).
- `useLiveValue(source?)` : la valeur d'une source, suivie (`useSyncExternalStore`) ; rien sans source. Utilisé par `SettingsItemForm`, `ClientDetailsForm`, `ClientServiceForm`, `ClientContactForm`.
- Interne : `liveStore(initial)`.
À préférer à `useCachedItem` quand le composant qui ouvre le panneau tient déjà la liste à jour (une liste reçue en props, de requêtes différentes selon la liste).

## Adresse de la page

### `use-search-params.ts`

- `useSetParams()` : change des paramètres d'URL en gardant les autres (`only` : retire les autres), en remplaçant l'entrée d'historique (`push` : en ajoute une) ; valeur `null`, `undefined` ou vide = paramètre retiré (`changedParams`, `lib/params-request.ts`).
- `useSearchParam(key)` : `[valeur, setter]` d'un paramètre (null le retire). Imposé par eslint (`useSearchParams()[0].get('…')` interdit).
- `useParamsRequest(keys, onRequest, also?)` : une demande faite une fois par des paramètres de l'adresse (`paramsRequest`, `lib/params-request.ts`) (un lien d'une autre page qui ouvre un élément : `/alarms?edit=…`) : leurs valeurs données à `onRequest` pendant le rendu qui les lit (l'état de la page posé), puis les paramètres retirés de l'adresse (entrée d'historique remplacée), avec d'autres changements en même temps (`also` : l'onglet qui montre l'élément), pour qu'un rechargement ou « retour » ne redemande rien ; la même demande refaite plus tard est redonnée. `keys` et `also` constants. Utilisé par `AlarmsPage`.

## Mise en page et écran

### `use-scroll-into-view.ts`

- `useScrollIntoView(active, block = 'nearest')` : ref d'un élément qui défile jusqu'à l'écran, en douceur, quand `active` devient vrai, une fois affiché (`block` : `start` en haut, `nearest` le moins possible). Imposé par eslint (`scrollIntoView` interdit ailleurs). Utilisé par `ExceptionsList` (la liste d'une modale ouverte par « Modifier les exceptions ») et `AlarmList` (la carte d'une alarme ouverte, la nouvelle).

### `use-fill-height.ts`

`useRoomBelow(ref, onMeasure)` (place restante sous un élément pour que la page tienne dans la fenêtre, remesurée au redimensionnement et quand le contenu de la page change ; utilisé par `data-table`) et `useFillHeight(minimum = 320)` (ref + hauteur disponible, au moins le minimum ; mails, carte).

### `use-published-height.ts`

`usePublishedHeight<T>(name, { target? })` — publie la hauteur d’un élément dans une variable CSS, tenue à jour par `ResizeObserver` ; la plus grande hauteur des éléments publiés sous un même nom, sur le même élément écrit, est retenue (la place réservée convient à celui qui est montré) ; la variable est retirée quand il n’y en a plus. Écrite sur la page (`document.documentElement`) par défaut, ou sur l’élément que rend `target` (lu au montage ; `null` : rien n’est publié). Utilisé par `TableToolbar` (`--onoko-table-toolbar-height`), `ViewTabs` (`--onoko-view-tabs-height`), `PageTabs` (`--onoko-page-tabs-height`), `DataViewBar` (`--onoko-table-bar-height`, une barre de la page seulement) et `DialogFooter` (`--onoko-dialog-footer-room`, sur ce qui défile au-dessus de lui).

### `use-is-phone.ts`

`PHONE_QUERY` (sous le point de rupture tablette, `styles/breakpoints.json`, 48em) et `useIsPhone()` ; `BELOW_DESKTOP_QUERY` (sous le point de rupture `desktop`, 70em) et `useIsBelowDesktop()` : des colonnes côte à côte deviennent des onglets (page « Alarmes »).

### `use-color-swatches.ts`

`useColorSwatches()`, la palette des sélecteurs de couleur : nuance 6 de chaque couleur Mantine sauf `dark` et `gray`.
