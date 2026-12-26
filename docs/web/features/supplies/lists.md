# Code web : listes

Tous les fichiers de `apps/web/src/features/lists/` (api, pages, components, lib) avec leurs exports et fonctions internes notables. Fonctionnalités : [Listes](../../../features/supplies/lists.md) ; règles : [Règles des listes](../../../business-rules/supplies/lists.md).

## `api/`

### `api/index.ts`

Requêtes et mutations GraphQL des listes et listes à cocher.

| Export                           | Rôle                                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `List`                          | Type d'une liste de la requête des listes (`ListsQuery`), avec ses portions, ses éléments (une liste contenue : `childListId`, `multiplier`, son nom en `label`), `usedBy` et `containedBy`.                                                    |
| `ListDetail`, `ListDetailItem` | Liste de sa page (`ListQuery`) et son élément.                                                                                 |
| `ListCategory`                  | Catégorie de listes : une catégorie partagée (`Category`), avec sa couleur affichée.                                             |
| `ListItem`                      | Élément d'une liste de la liste d’achats.                                                                                                |
| `ListLink`                      | Rattachement (`listId`, `multiplier`).                                                                                         |
| `Checklist`, `ChecklistItem`     | Liste à cocher et son élément (avec `sources`, chacune avec l'`id` de sa ligne, `checkedAt`).                                                                    |
| `ListOwner`                     | `{ routineId } \| { eventId } \| { taskId }`.                                                                                   |
| `listsKey`                      | Clé de cache `['lists']` (toutes les requêtes du dossier en dépendent ; archivage via `useSetArchived('LIST', [listsKey])`) ; déclarée dans `api/query-keys` avec `allListsKey` (toutes les listes) et `listKey` (une liste ouverte). |
| `useLists(projectId?)`          | Listes, toutes ou d'un projet. Utilisée aussi par `features/shopping/components/ShoppingSettings.tsx` (usage des catégories).   |
| `useList(id)`                   | Une liste avec ses éléments.                                                                                                    |
| `useListCategories()`           | Toutes les catégories (`useCategories`), celles non utilisables pour les listes lues comme archivées (`categoriesShownFor`).   |
| `useListLinks(owner)`           | Listes d'une routine, d'un évènement ou d'une tâche (`null` : rien chargé).                                                     |
| `useChecklist(owner)`            | Liste à cocher d'un propriétaire et d'une occurrence (faite côté API à la première demande).                                    |
| `useListMutations()`            | Mutations (toutes invalident `listsKey` et `shoppingKey`, sauf `update` : les champs changés d’une liste, la liste rendue fusionnée dans sa page et dans les listes d’achats, `writeInLists` avec `merged`, et rechargé ce que ses champs changent, `listTouchedKeys`). |

Clés de `useListMutations()` (`updateItem` et `updateChecklistItem` : les champs changés seulement, `ListItemPatch`) : `create` (`draft` : créée en brouillon), `update`, `addItem`, `addProducts`, `addChild` (une liste mise dans la liste, `addListChild`), `setChildMultiplier` (`setListChildMultiplier`), `updateItem`, `removeItems`, `use` (`useList`, renvoie `{ taken, short }`), `duplicate`, `remove`, `addToShoppingList({ target, listId, multiplier })`, `removeFromShoppingList({ target, listId })` (à une liste d’achats ou à une commande ; l’ajout rend `added`, `covered` et `ordered`, `ItemTarget`, variables par `targetVariables` des achats), `setLinks`, `resetChecklist`, `addToChecklist`, `addChecklistItem`, `updateChecklistItem`, `setChecked`, `removeChecklistItem`. `useListMutations` est aussi utilisé par `features/shopping/components/ShoppingItemsTable.tsx`.

Internes : `ownerVariables(owner)` (variables `routineId` / `eventId` / `taskId`), `useListMutation(fn)`, documents GraphQL.

## `pages/`

### `pages/ListsPage.tsx`

| Export         | Rôle                                                                                    |
| -------------- | --------------------------------------------------------------------------------------- |
| `ListsPage()` | Page `/lists` : en-tête, `ListsTable`, `ListsPageSettings`. Route dans `app/router.tsx`. |

### `pages/ListPage.tsx`

| Export        | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ListPage()` | Page `/lists/:id` : `DetailHeader` (retour, badge archivée, sous-titre avec `containedBy`, bouton d’état « Brouillon » / « Active » (`DraftButton`), « Utiliser cette liste » avec ses portions, menu « Ajouter à une liste d’achats… » (`ListToShoppingList`, désactivé sur un brouillon : « Liste en brouillon : rendez-la active pour l’ajouter. ») / Dupliquer / Archiver (désactivé sur un brouillon) / Supprimer, puis « Lancer » ses minuteurs enregistrés : `useCountdownMenuEntries`, `listCountdownItem`), `ListFields`, tableau des éléments (vue `list-items`, colonnes `useListItemColumns` : produit, catégorie, quantité, unité, consommable, colonnes des achats, facultatif, description en markdown `EditableMarkdown`, commentaires), ligne d'ajout (reconnaît un produit par son nom, valeur du groupe via `itemGroupFields` ; aussi sous l'état vide, posée par `DataTable`), « Depuis les produits », « Une liste » (`ListPicker` : `offered` sans les listes qui fermeraient une boucle, `listWouldLoop` sur les lignes de `useLists` ; `withPortions` faux ; `addChild`), lignes des listes contenues (`childCells` : `ListName`, multiplicateur `EditableNumber` enregistré par `setChildMultiplier`, autres cellules vides ; laissées de côté par la modification en masse), retrait, `ListsPageSettings`. Squelette au chargement, `DetailNotFound` si absente. Route dans `app/router.tsx`. |

Internes : `ItemChange`, `ListProductsForm({ listId, onDone })` (produits non archivés, par libellé, `addProducts`), `childCells(item)`, `childrenOf(id)`, `ListFields({ list })` (libellé, projet, catégories, portions (`NumberField` entier, `optionalNumberProps`, en le quittant), couleur (`ColorField`), image (`IconField`, `formIconProps` : envoyée avec `update`, comme celle d'un projet), note sur `useFieldSave` + `listSchema` : enregistrés chacun dès qu'il change, le champ changé seulement, les textes en les quittant, `SaveStatus` ; la liste du cache suivie par `saved` ; lecture seule si archivée ; puis « Minuteurs », `SavedCountdownsField` `LIST`, enregistré à part), `ListValues`, `listValues(list)`, `addRow(group)`.

## `components/`

### `components/ListsTable.tsx`

| Export                        | Rôle                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ListsTable({ projectId? })` | Tableau des listes (vue `lists`) : ligne cliquable vers la page, libellé précédé de l’avatar de la liste (`ItemAvatar`), catégories et projet éditables (en masse), éléments empilés, badge « Brouillon » d’un brouillon, interrupteur des archivées, « Nouvelle liste » avec « Nouveau brouillon » dans son menu (`newDraftEntry`), menu (Modifier / Voir, Utiliser, Dupliquer, Archiver (désactivé sur un brouillon), Supprimer), sélection (Dupliquer, « Mettre en brouillon » / « Rendre active », Archiver, Supprimer). Utilisé par `ListsPage` et `features/projects/pages/ProjectPage.tsx` (onglet « Listes »). |

Colonnes : `useListColumns(inProject)`. Interne : `createList(draft?)` (créée en brouillon avec `draft`).

### `components/ChecklistPanel.tsx`

| Export                                       | Rôle                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ChecklistPanel({ owner, occurrenceDate? })` | Liste à cocher (vue `checklist`) : compteur faits / total, « Ajouter une liste » (`ListPicker`), « Refaire depuis les listes » (confirmation), colonnes `useChecklistColumns` : Fait, Élément, Quantité, Unité, Catégorie, Consommable, Description (`EditableMarkdown`), Listes ; édition sur place et en masse, ligne d'ajout (aussi sous son état vide, `empty` de `DataTable`), retrait ; `ListLinksField` en dessous. Sans liste à cocher : état vide et champ des listes. |

Internes : `ItemChange`, `saveItem(item, change)` (coche par `setChecked`, sinon `updateChecklistItem` avec les champs changés seulement), `removeItemsAction(rows, clear?)` (« Retirer » confirmé, le même sur une ligne, `rowMenuEntry`, et sur une sélection, `deleteRowsAction`).

### `components/ListsSection.tsx`

| Export                                             | Rôle                                                                                                                                                                                                                                                                       |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ListsSection({ owner, occurrenceDate?, label })` | Section « Listes » (`ListLinksField`) et bouton « Liste à cocher » ouvrant `ChecklistPanel` dans le panneau latéral. Utilisé par `features/routines/components/RoutineForm.tsx`, `features/calendar/components/EventForm.tsx`, `features/tasks/components/TaskPanel.tsx`. |

### `components/ListLinksList.tsx`

`ListLinksList({ links })` : listes d’une routine, d’un évènement ou d’une tâche en lecture : chacune son nom (`ListName`, libellés de `useLists`), suivie de « × 2 » quand elle sert plusieurs fois ; une liste introuvable laissée de côté. Utilisé par l’aperçu de l’agenda (`usePreviewResources`).

### `components/ListName.tsx`

`ListName({ list, children? })` : une liste nommée par un lien vers sa page (`listPath`), après son avatar (`ItemAvatar`), suivie de `children` (« × 2 »). Utilisé par `ListLinksList` et les lignes des listes contenues de `ListPage`.

### `components/ListLinksField.tsx`

| Export                       | Rôle                                                                                                                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ListLinksField({ owner })` | Listes attachées avec leur multiplicateur (chaque choix avec son avatar : `itemOptions`, `itemRenderOption`, `chosenAvatar`), une fois chargées (`useListLinks`) : rend `ListLinksForm`. |
| `ListLinksForm({ owner, links })` (interne) | Multiplicateur demandé en portions pour une liste qui en a (`portionsOf`). Enregistré champ par champ (`useFieldSave` sur `listLinksFormSchema`, `setLinks` avec toutes les listes) : liste choisie, ajoutée ou retirée aussitôt (`commit`), multiplicateur en le quittant (`getInputProps`, erreur dessous) et à la fermeture du panneau ; listes du cache suivies (`saved`) ; listes archivées non proposées sauf déjà attachées ; « Ajouter une liste » prend la première libre. Dans la garde eslint des panneaux enregistrés champ par champ (`DETAIL_PANELS`). Types internes `LinkValue`, `LinksValues`. |

### `components/ListPicker.tsx`

| Export                                                | Rôle                                                                                                                                                                                                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ListPicker({ onAdd, added?, present?, onRemove?, from?, onDone, offered?, description?, note?, withPortions?, list?, before?, ready? })` | Choix d'une liste (non archivée, avec son avatar : `itemSelectProps` ; `offered` en retire d'autres) et d'un multiplicateur (en portions quand la liste choisie en a, sauf `withPortions` faux) à ajouter à une liste d’achats (`description` : le texte au-dessus, celui d'une liste d’achats par défaut ; `note` : dit après lui) ; toast « Liste ajoutée. », ou celui que `added` fait du résultat de `onAdd` ; les listes présentes avec « Retirer » (confirmation) si `present` et `onRemove` sont donnés (`from` : d'où elles sortent, son nom dans le libellé accessible « Retirer « … » de … » et le texte de la confirmation ; par défaut `removalFrom('la liste d’achats')`) ; `list` : la liste donnée (depuis sa page), sans choix de liste, seulement son multiplicateur ; `before` : des champs au-dessus (où elle va) ; `ready` : « Ajouter » attend qu'ils soient remplis. Utilisé par `ChecklistPanel`, `ListPage` (« Une liste »), `ListToShoppingList` et `features/shopping/components/ShoppingItemsTable.tsx`. |

Internes : `ListPickerProps`, `LIST_DESCRIPTION`, `LIST_ADDED`.

### `components/ListToShoppingList.tsx`

| Export | Rôle |
| --- | --- |
| `ListToShoppingList({ list, onDone })` | « Ajouter à une liste d’achats… » du menu de `ListPage` : `ListPicker` avec la liste donnée (`list`), en `before` le choix d'une liste d'achats ouverte (`useShoppingLists`, ni archivée ni close : `shoppingListClosed`) et « Nouvelle liste d’achats » (`openNewShoppingList({ listIds })`, le panneau fermé) ; ajout par `addToShoppingList` de `useListMutations`, toast `listsAddedMessage('Liste ajoutée', …)`, `note` `STOCK_LACK_NOTE` ; `FormSkeleton` pendant le chargement des listes d'achats ; deux listes de même nom (`sameName`) suivies du jour de leur création (`fmt.day`) ; la nouvelle liste d'achats reprend la liste une fois (`NewShoppingListForm` ne prend pas de multiplicateur). |

### `lib/list-removal.ts`

| Export | Rôle |
| --- | --- |
| `ListRemoval` (interface), `removalFrom(the)` | Ce dont sort une liste retirée (`the` : « la liste d’achats », « la commande ») et le risque dit dans sa confirmation (`risk(label)`) ; `removalFrom` : sa part des quantités retirée, les éléments qu'elle seule apportait supprimés. `ShoppingItemsTable` donne aussi, pour une commande d'une liste d'achats, « La part de « … » quittera la commande : elle revient sur la liste d’achats, dans aucune commande. ». |

### `components/ListUseForm.tsx`

| Export                                     | Rôle                                                                                                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ListUseForm({ listId, label, portions?, onDone })` | « Utiliser « … » » : multiplicateur (en portions quand la liste en a), mutation `use`, toast de succès ou d'information (manques, rien de suivi en stock). Utilisé par `ListPage` et `ListsTable`. |

### `components/MultiplierInput.tsx`

| Export                   | Rôle                                                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `MultiplierInput({ portions?, ...props })` | `DecimalInput` de 0,25 (`LIST_MULTIPLIER_MIN`) à 999, 5 décimales, préfixe « × » ; avec `portions` (celles de la liste) : le champ compte des portions (préfixe « pour », libellé « Portions », bornes × portions), sa valeur reste le multiplicateur (`portionsMultiplier`, `portionsOf`). Utilisé par `ListLinksField`, `ListPicker`, `ListUseForm`. |

### `components/ListsSettings.tsx`

| Export             | Rôle                                                                                                                                                                                                                                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ListsSettings()` | Paramètres des listes : `CategoriesSettings` des catégories utilisables pour les listes (« Catégories », sous-titre « Utilisables pour les listes », couleur requise, usage par liste) puis `ShoppingCategories` et `ShoppingUnits` (ceux des achats), puis en dernier les `ColumnDefaults` des tableaux `lists` (« Listes »), `list-items` (« Une liste ») et `checklist` (« Listes à cocher »). Utilisé par `ListsPageSettings` et l’onglet « Listes » des paramètres d’un projet. |
| `ListsPageSettings()` | `ListsSettings` dans la barre latérale (`PageSettings` « Paramètres des listes »). Utilisé par `ListsPage` et `ListPage`. |

## `hooks/`

### `hooks/use-list-columns.tsx`

Colonnes des tableaux des listes, chacune lue par son tableau et par `ListsSettings` (colonnes des nouvelles vues).

| Export | Rôle |
| --- | --- |
| `useListColumns(inProject)` | Colonnes des listes (`lists`) : `label`, `categories`, `project` (masquée par défaut dans un projet), `items`, `usedBy`, `updatedAt`, `draft` (`draftColumn`). Utilisé par `ListsTable`. |
| `useListItemColumns(list)` | Colonnes des éléments d'une liste (`list-items`) : élément, produit, catégorie, quantité, unité, consommable, colonnes des achats (`listShoppingColumns`), facultatif, description, commentaires (sans liste : aucun compté). Utilisé par `ListPage`. |
| `useChecklistColumns(list)` | Colonnes d'une liste à cocher (`checklist`) : fait, élément, quantité, unité, catégorie, consommable, description, listes. Utilisé par `ChecklistPanel`. |
| `CHECKLIST_DONE_STATES` | États du bouton d'état « Fait » d'un élément : « Fait » / « À faire », « Marquer comme fait » / « Marquer comme à faire » (`YesNoStates`). Utilisé par `ChecklistPanel`. |

Interne : `listColumns(context, categories, inProject)`.

## `lib/`

### `lib/list-format.ts`

| Export                           | Rôle                                                                                                                                                                                                                                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `listInput(list, change)`      | `ListInput` complet d'une liste avec des champs changés (valeurs de son formulaire, `ListFields`).                                                                                                                                                                                                                        |
| `listLineAmount(item)` | « 250 g » d'un élément, « × 2 » d'une liste contenue (vide sans quantité). Utilisé par `ListsTable` et `useListColumns` (colonne « Éléments »). |
| `itemGroupFields(columnId, key)` | Champs d'un élément ajouté dans un groupe (catégorie, unité, magasin, consommable, facultatif, conservation via `conservationOf`, bénéficiaires via `idsOfKind`) ; `null` quand rien ne peut y être ajouté (groupe « avec produit », « fait », autre colonne avec valeur). Utilisé par `ListPage` et `ChecklistPanel`. |

### `lib/touched-keys.ts`

- `listTouchedKeys(input)` : requêtes que recharge un changement de champs d’une liste, en plus de la liste écrite depuis la réponse : son projet, les tableaux des listes (celles d’un projet) ; son nom, les tableaux et les pages des listes (les lignes des listes qui la contiennent montrent son nom) ; sa note, ses portions et ses catégories, rien (les listes d’achats et à cocher gardent le nom avec lequel elles ont été faites). Logique pure, testée sans navigateur. Utilisé par `useListMutations`.

### `lib/list-countdowns.ts`

- `listCountdownItem(list)` : une liste telle que le minuteur lancé pour elle la garde (`listId`, son nom, lien « Ouvrir la liste » vers sa page). Voir [minuteurs](../activities/countdowns.md).

### `lib/delete-lists.ts`

| Export                                     | Rôle                                                                                                                                                                                                                             |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deleteListsAction(rows, remove, clear?)` | Action « Supprimer » de listes (`deleteItemsAction`), mêmes textes sur une ligne, une sélection et la page : éléments supprimés, rattachements retirés, listes d’achats déjà faites conservées. Utilisé par `ListsTable` et `ListPage`. |

Internes : `DeletedList` (`label`, `items` avec leur `childListId`, `usedBy?`, `containedBy?` : le texte dit aussi les listes qui la contiennent), `linesText(lines)` (ses éléments et ses listes contenues comptés à part, « (les listes elles-mêmes restent) », `LISTS_STAY`), `isListLine(line)`.

### `lib/list-sources.ts`

| Export | Rôle |
| --- | --- |
| `SourceShape` | Part d'une liste dans un élément de liste d’achats telle que les listes d’achats la lisent (`listId` vide une fois la liste supprimée, `label`). |
| `sourceKey(source)` | Valeur de filtre d'une part : sa liste, ou son libellé (`taggedKey('label', …)`) une fois la liste supprimée. Utilisé par `sourcesFilter` (les parts affichées ont pour clé l'`id` de leur ligne). |
| `sourcesFilter(items, sourcesOf)` | Filtre d'une colonne « Listes » (liste d'achats, liste à cocher) : les listes d'où viennent les éléments, chacune une fois. Utilisé par `useChecklistColumns` et `features/shopping/hooks/use-shopping-columns.tsx`.

## Utilisations hors du dossier

- `app/router.tsx` : `ListsPage`, `ListPage`.
- `features/projects/pages/ProjectPage.tsx` : `ListsTable`.
- `features/routines/components/RoutineForm.tsx`, `features/calendar/components/EventForm.tsx`, `features/tasks/components/TaskPanel.tsx` : `ListsSection`.
- `features/shopping/components/ShoppingItemsTable.tsx` : `ListPicker`, `useListMutations` (une liste ajoutée à une liste d’achats ou à une commande).
- `features/shopping/components/ShoppingSettings.tsx` : `useLists`.
- `features/shopping/hooks/use-shopping-columns.tsx` : `sourcesFilter`.
