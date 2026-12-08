# Hooks web (`hooks`)

Hooks transverses de l'application web, sans rien d'une feature : action envoyée au serveur, heure courante, clés des listes, paramètres d'URL, valeur suivie dans un panneau, place dans la fenêtre, écran. Source : `apps/web/src/hooks/` (un fichier `use-*` par hook ou par famille de hooks). Ces hooks ne dépendent d'aucune feature (règle eslint). Ceux des mutations sont dans [API](api.md) ; ceux des formulaires et de l'archivage sont encore à côté de leurs fonctions, dans [Utilitaires](lib.md) ([Écarts relevés](../discrepancies.md#sens-des-dépendances)).

## Actions

### `use-async-action.ts`

`useAsyncAction(action, { success, fallback, onDone, onError })` : action d'un formulaire envoyée au serveur (mutation, téléchargement) : `loading` pendant l'exécution, toast de succès (`success`) puis `onDone(result)`, ou échec en toast (`fallback` défaut « Action impossible. ») ou par `onError`. Rend `{ run, loading }`. Imposé par eslint (un `setLoading(false)` dans `finally` est interdit).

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

- `useSetParams()` : change des paramètres d'URL en gardant les autres (`only` : retire les autres), en remplaçant l'entrée d'historique (`push` : en ajoute une) ; valeur `null`, `undefined` ou vide = paramètre retiré.
- `useSearchParam(key)` : `[valeur, setter]` d'un paramètre (null le retire). Imposé par eslint (`useSearchParams()[0].get('…')` interdit).

## Mise en page et écran

### `use-fill-height.ts`

`useRoomBelow(ref, onMeasure)` (place restante sous un élément pour que la page tienne dans la fenêtre, remesurée au redimensionnement et quand le contenu de la page change ; utilisé par `data-table`) et `useFillHeight(minimum = 320)` (ref + hauteur disponible, au moins le minimum ; mails, carte).

### `use-published-height.ts`

`usePublishedHeight<T>(name, { target? })` — publie la hauteur d’un élément dans une variable CSS, tenue à jour par `ResizeObserver` ; la plus grande hauteur des éléments publiés sous un même nom, sur le même élément écrit, est retenue (la place réservée convient à celui qui est montré) ; la variable est retirée quand il n’y en a plus. Écrite sur la page (`document.documentElement`) par défaut, ou sur l’élément que rend `target` (lu au montage ; `null` : rien n’est publié). Utilisé par `TableToolbar` (`--onoko-table-toolbar-height`), `ViewTabs` (`--onoko-view-tabs-height`), `PageTabs` (`--onoko-page-tabs-height`), `DataViewBar` (`--onoko-table-bar-height`, une barre de la page seulement) et `DialogFooter` (`--onoko-dialog-footer-room`, sur ce qui défile au-dessus de lui).

### `use-is-phone.ts`

`PHONE_QUERY` (sous le point de rupture tablette, `styles/breakpoints.json`, 48em) et `useIsPhone()` ; `BELOW_DESKTOP_QUERY` (sous le point de rupture `desktop`, 70em) et `useIsBelowDesktop()` : des colonnes côte à côte deviennent des onglets (page « Alarmes »).

### `use-color-swatches.ts`

`useColorSwatches()`, la palette des sélecteurs de couleur : nuance 6 de chaque couleur Mantine sauf `dark` et `gray`.
