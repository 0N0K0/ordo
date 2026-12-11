# Code web : listes

Tous les fichiers de `apps/web/src/features/sheets/` (api, pages, components, lib) avec leurs exports et fonctions internes notables. Fonctionnalités : [Listes](../../../features/supplies/sheets.md) ; règles : [Règles des listes](../../../business-rules/supplies/sheets.md).

## `api/`

### `api/index.ts`

Requêtes et mutations GraphQL des listes et listes à cocher.

| Export                           | Rôle                                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `Sheet`                          | Type d'une liste de la requête des listes (`SheetsQuery`), avec ses portions, ses éléments (une liste contenue : `childSheetId`, `multiplier`, son nom en `label`), `usedBy` et `containedBy`.                                                    |
| `SheetDetail`, `SheetDetailItem` | Liste de sa page (`SheetQuery`) et son élément.                                                                                 |
| `SheetCategory`                  | Catégorie de listes.                                                                                                            |
| `SheetItem`                      | Élément d'une liste de la liste d’achats.                                                                                                |
| `SheetLink`                      | Rattachement (`sheetId`, `multiplier`).                                                                                         |
| `Checklist`, `ChecklistItem`     | Liste à cocher et son élément (avec `sources`, chacune avec l'`id` de sa ligne, `checkedAt`).                                                                    |
| `SheetOwner`                     | `{ routineId } \| { eventId } \| { taskId }`.                                                                                   |
| `sheetsKey`                      | Clé de cache `['sheets']` (toutes les requêtes du dossier en dépendent ; archivage via `useSetArchived('SHEET', [sheetsKey])`) ; déclarée dans `api/query-keys` avec `sheetListsKey` (toutes les listes) et `sheetKey` (une liste ouverte). |
| `useSheets(projectId?)`          | Listes, toutes ou d'un projet. Utilisée aussi par `features/shopping/components/ShoppingSettings.tsx` (usage des catégories).   |
| `useSheet(id)`                   | Une liste avec ses éléments.                                                                                                    |
| `useSheetCategories()`           | Catégories de listes.                                                                                                           |
| `useSheetLinks(owner)`           | Listes d'une routine, d'un évènement ou d'une tâche (`null` : rien chargé).                                                     |
| `useChecklist(owner)`            | Liste à cocher d'un propriétaire et d'une occurrence (faite côté API à la première demande).                                    |
| `useSheetMutations()`            | Mutations (toutes invalident `sheetsKey` et `shoppingKey`, sauf `update` : les champs changés d’une liste, la liste rendue fusionnée dans sa page et dans les listes d’achats, `writeInLists` avec `merged`, et rechargé ce que ses champs changent, `sheetTouchedKeys`). |

Clés de `useSheetMutations()` (`updateItem` et `updateChecklistItem` : les champs changés seulement, `SheetItemPatch`) : `create`, `update`, `addItem`, `addProducts`, `addChild` (une liste mise dans la liste, `addSheetChild`), `setChildMultiplier` (`setSheetChildMultiplier`), `updateItem`, `removeItems`, `use` (`useSheet`, renvoie `{ taken, short }`), `createCategory`, `updateCategory`, `deleteCategory`, `duplicate`, `remove`, `addToShoppingList({ target, sheetId, multiplier })`, `removeFromShoppingList({ target, sheetId })` (à une liste d’achats ou à une commande ; l’ajout rend `added`, `covered` et `ordered`, `ItemTarget`, variables par `targetVariables` des achats), `setLinks`, `resetChecklist`, `addToChecklist`, `addChecklistItem`, `updateChecklistItem`, `setChecked`, `removeChecklistItem`. `useSheetMutations` est aussi utilisé par `features/shopping/components/ShoppingItemsTable.tsx`.

Internes : `ownerVariables(owner)` (variables `routineId` / `eventId` / `taskId`), `useSheetMutation(fn)`, documents GraphQL.

## `pages/`

### `pages/SheetsPage.tsx`

| Export         | Rôle                                                                                    |
| -------------- | --------------------------------------------------------------------------------------- |
| `SheetsPage()` | Page `/sheets` : en-tête, `SheetsTable`, `SheetsPageSettings`. Route dans `app/router.tsx`. |

### `pages/SheetPage.tsx`

| Export        | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SheetPage()` | Page `/sheets/:id` : `DetailHeader` (retour, badge archivée, sous-titre avec `containedBy`, « Utiliser cette liste » avec ses portions, menu « Ajouter à une liste d’achats… » (`SheetToShoppingList`) / Dupliquer / Archiver / Supprimer, puis « Lancer » ses minuteurs enregistrés : `useCountdownMenuEntries`, `sheetCountdownItem`), `SheetFields`, tableau des éléments (vue `sheet-items`, colonnes `useSheetItemColumns` : produit, catégorie, quantité, unité, consommable, colonnes des achats, facultatif, description en markdown `EditableMarkdown`, commentaires), ligne d'ajout (reconnaît un produit par son nom, valeur du groupe via `itemGroupFields`), « Depuis les produits », « Une liste » (`SheetPicker` : `offered` sans les listes qui fermeraient une boucle, `sheetWouldLoop` sur les lignes de `useSheets` ; `withPortions` faux ; `addChild`), lignes des listes contenues (`childCells` : `SheetName`, multiplicateur `EditableNumber` enregistré par `setChildMultiplier`, autres cellules vides ; laissées de côté par la modification en masse), retrait, `SheetsPageSettings`. Squelette au chargement, `DetailNotFound` si absente. Route dans `app/router.tsx`. |

Internes : `ItemChange`, `SheetProductsForm({ sheetId, onDone })` (produits non archivés, par libellé, `addProducts`), `childCells(item)`, `childrenOf(id)`, `SheetFields({ sheet })` (libellé, projet, catégories, portions (`NumberInput` entier, `optionalNumberProps`, en le quittant), couleur (`ColorField`), image (`IconField`, `formIconProps` : envoyée avec `update`, comme celle d'un projet), note sur `useFieldSave` + `sheetSchema` : enregistrés chacun dès qu'il change, le champ changé seulement, les textes en les quittant, `SaveStatus` ; la liste du cache suivie par `saved` ; lecture seule si archivée ; puis « Minuteurs », `SavedCountdownsField` `SHEET`, enregistré à part), `SheetValues`, `sheetValues(sheet)`, `addRow(group)`.

## `components/`

### `components/SheetsTable.tsx`

| Export                        | Rôle                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SheetsTable({ projectId? })` | Tableau des listes (vue `sheets`) : ligne cliquable vers la page, libellé précédé de l’avatar de la liste (`ItemAvatar`), catégories et projet éditables (en masse), éléments empilés, interrupteur des archivées, « Nouvelle liste », menu (Modifier / Voir, Utiliser, Dupliquer, Archiver, Supprimer), sélection (Dupliquer, Archiver, Supprimer). Utilisé par `SheetsPage` et `features/projects/pages/ProjectPage.tsx` (onglet « Listes »). |

Colonnes : `useSheetColumns(inProject)`. Interne : `createSheet()`.

### `components/ChecklistPanel.tsx`

| Export                                       | Rôle                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ChecklistPanel({ owner, occurrenceDate? })` | Liste à cocher (vue `checklist`) : compteur faits / total, « Ajouter une liste » (`SheetPicker`), « Refaire depuis les listes » (confirmation), colonnes `useChecklistColumns` : Fait, Élément, Quantité, Unité, Catégorie, Consommable, Description (`EditableMarkdown`), Listes ; édition sur place et en masse, ligne d'ajout, retrait ; `SheetLinksField` en dessous. Sans liste à cocher : état vide et champ des listes. |

Internes : `ItemChange`, `saveItem(item, change)` (coche par `setChecked`, sinon `updateChecklistItem` avec les champs changés seulement), `removeItemsAction(rows, clear?)` (« Retirer » confirmé, le même sur une ligne, `rowMenuEntry`, et sur une sélection, `deleteRowsAction`).

### `components/SheetsSection.tsx`

| Export                                             | Rôle                                                                                                                                                                                                                                                                       |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SheetsSection({ owner, occurrenceDate?, label })` | Section « Listes » (`SheetLinksField`) et bouton « Liste à cocher » ouvrant `ChecklistPanel` dans le panneau latéral. Utilisé par `features/routines/components/RoutineForm.tsx`, `features/calendar/components/EventForm.tsx`, `features/tasks/components/TaskPanel.tsx`. |

### `components/SheetLinksList.tsx`

`SheetLinksList({ links })` : listes d’une routine, d’un évènement ou d’une tâche en lecture : chacune son nom (`SheetName`, libellés de `useSheets`), suivie de « × 2 » quand elle sert plusieurs fois ; une liste introuvable laissée de côté. Utilisé par l’aperçu de l’agenda (`usePreviewResources`).

### `components/SheetName.tsx`

`SheetName({ sheet, children? })` : une liste nommée par un lien vers sa page (`sheetPath`), après son avatar (`ItemAvatar`), suivie de `children` (« × 2 »). Utilisé par `SheetLinksList` et les lignes des listes contenues de `SheetPage`.

### `components/SheetLinksField.tsx`

| Export                       | Rôle                                                                                                                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SheetLinksField({ owner })` | Listes attachées avec leur multiplicateur (chaque choix avec son avatar : `itemOptions`, `itemRenderOption`, `chosenAvatar`), une fois chargées (`useSheetLinks`) : rend `SheetLinksForm`. |
| `SheetLinksForm({ owner, links })` (interne) | Multiplicateur demandé en portions pour une liste qui en a (`portionsOf`). Enregistré champ par champ (`useFieldSave` sur `sheetLinksFormSchema`, `setLinks` avec toutes les listes) : liste choisie, ajoutée ou retirée aussitôt (`commit`), multiplicateur en le quittant (`getInputProps`, erreur dessous) et à la fermeture du panneau ; listes du cache suivies (`saved`) ; listes archivées non proposées sauf déjà attachées ; « Ajouter une liste » prend la première libre. Dans la garde eslint des panneaux enregistrés champ par champ (`DETAIL_PANELS`). Types internes `LinkValue`, `LinksValues`. |

### `components/SheetPicker.tsx`

| Export                                                | Rôle                                                                                                                                                                                                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SheetPicker({ onAdd, added?, present?, onRemove?, from?, onDone, offered?, description?, note?, withPortions?, sheet?, before?, ready? })` | Choix d'une liste (non archivée, avec son avatar : `itemSelectProps` ; `offered` en retire d'autres) et d'un multiplicateur (en portions quand la liste choisie en a, sauf `withPortions` faux) à ajouter à une liste d’achats (`description` : le texte au-dessus, celui d'une liste d’achats par défaut ; `note` : dit après lui) ; toast « Liste ajoutée. », ou celui que `added` fait du résultat de `onAdd` ; les listes présentes avec « Retirer » (confirmation) si `present` et `onRemove` sont donnés (`from` : d'où elles sortent, son nom dans le libellé accessible « Retirer « … » de … » et le texte de la confirmation ; par défaut `removalFrom('la liste d’achats')`) ; `sheet` : la liste donnée (depuis sa page), sans choix de liste, seulement son multiplicateur ; `before` : des champs au-dessus (où elle va) ; `ready` : « Ajouter » attend qu'ils soient remplis. Utilisé par `ChecklistPanel`, `SheetPage` (« Une liste »), `SheetToShoppingList` et `features/shopping/components/ShoppingItemsTable.tsx`. |

Internes : `SheetPickerProps`, `LIST_DESCRIPTION`, `SHEET_ADDED`.

### `components/SheetToShoppingList.tsx`

| Export | Rôle |
| --- | --- |
| `SheetToShoppingList({ sheet, onDone })` | « Ajouter à une liste d’achats… » du menu de `SheetPage` : `SheetPicker` avec la liste donnée (`sheet`), en `before` le choix d'une liste d'achats ouverte (`useShoppingLists`, ni archivée ni close : `listClosed`) et « Nouvelle liste d’achats » (`openNewList({ sheetIds })`, le panneau fermé) ; ajout par `addToShoppingList` de `useSheetMutations`, toast `sheetsAddedMessage('Liste ajoutée', …)`, `note` `STOCK_LACK_NOTE` ; `FormSkeleton` pendant le chargement des listes d'achats ; deux listes de même nom (`sameName`) suivies du jour de leur création (`fmt.day`) ; la nouvelle liste d'achats reprend la liste une fois (`NewListForm` ne prend pas de multiplicateur). |

### `lib/sheet-removal.ts`

| Export | Rôle |
| --- | --- |
| `SheetRemoval` (interface), `removalFrom(the)` | Ce dont sort une liste retirée (`the` : « la liste d’achats », « la commande ») et le risque dit dans sa confirmation (`risk(label)`) ; `removalFrom` : sa part des quantités retirée, les éléments qu'elle seule apportait supprimés. `ShoppingItemsTable` donne aussi, pour une commande d'une liste d'achats, « La part de « … » quittera la commande : elle revient sur la liste d’achats, dans aucune commande. ». |

### `components/SheetUseForm.tsx`

| Export                                     | Rôle                                                                                                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SheetUseForm({ sheetId, label, portions?, onDone })` | « Utiliser « … » » : multiplicateur (en portions quand la liste en a), mutation `use`, toast de succès ou d'information (manques, rien de suivi en stock). Utilisé par `SheetPage` et `SheetsTable`. |

### `components/MultiplierInput.tsx`

| Export                   | Rôle                                                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `MultiplierInput({ portions?, ...props })` | `DecimalInput` de 0,25 (`SHEET_MULTIPLIER_MIN`) à 999, 2 décimales, préfixe « × » ; avec `portions` (celles de la liste) : le champ compte des portions (préfixe « pour », libellé « Portions », bornes × portions), sa valeur reste le multiplicateur (`portionsMultiplier`, `portionsOf`). Utilisé par `SheetLinksField`, `SheetPicker`, `SheetUseForm`. |

### `components/SheetsSettings.tsx`

| Export             | Rôle                                                                                                                                                                                                                                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SheetsSettings()` | Paramètres des listes : `SettingsList` des catégories de listes (`SHEET_CATEGORY`, `labelFormSchema`, usage par liste) puis `ShoppingCategories` et `ShoppingUnits` (ceux des achats), puis en dernier les `ColumnDefaults` des tableaux `sheets` (« Listes »), `sheet-items` (« Une liste ») et `checklist` (« Listes à cocher »). Utilisé par `SheetsPageSettings` et l’onglet « Listes » des paramètres d’un projet. |
| `SheetsPageSettings()` | `SheetsSettings` dans la barre latérale (`PageSettings` « Paramètres des listes »). Utilisé par `SheetsPage` et `SheetPage`. |

## `hooks/`

### `hooks/use-sheet-columns.tsx`

Colonnes des tableaux des listes, chacune lue par son tableau et par `SheetsSettings` (colonnes des nouvelles vues).

| Export | Rôle |
| --- | --- |
| `useSheetColumns(inProject)` | Colonnes des listes (`sheets`) : `label`, `categories`, `project` (masquée par défaut dans un projet), `items`, `usedBy`, `updatedAt`. Utilisé par `SheetsTable`. |
| `useSheetItemColumns(sheet)` | Colonnes des éléments d'une liste (`sheet-items`) : élément, produit, catégorie, quantité, unité, consommable, colonnes des achats (`sheetShoppingColumns`), facultatif, description, commentaires (sans liste : aucun compté). Utilisé par `SheetPage`. |
| `useChecklistColumns(list)` | Colonnes d'une liste à cocher (`checklist`) : fait, élément, quantité, unité, catégorie, consommable, description, listes. Utilisé par `ChecklistPanel`. |
| `CHECKLIST_DONE_STATES` | États du bouton d'état « Fait » d'un élément : « Fait » / « À faire », « Marquer comme fait » / « Marquer comme à faire » (`YesNoStates`). Utilisé par `ChecklistPanel`. |

Interne : `sheetColumns(context, categories, inProject)`.

## `lib/`

### `lib/sheet-format.ts`

| Export                           | Rôle                                                                                                                                                                                                                                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sheetInput(sheet, change)`      | `SheetInput` complet d'une liste avec des champs changés (valeurs de son formulaire, `SheetFields`).                                                                                                                                                                                                                        |
| `sheetLineAmount(item)` | « 250 g » d'un élément, « × 2 » d'une liste contenue (vide sans quantité). Utilisé par `SheetsTable` et `useSheetColumns` (colonne « Éléments »). |
| `itemGroupFields(columnId, key)` | Champs d'un élément ajouté dans un groupe (catégorie, unité, magasin, consommable, facultatif, conservation via `conservationOf`, bénéficiaires via `idsOfKind`) ; `null` quand rien ne peut y être ajouté (groupe « avec produit », « fait », autre colonne avec valeur). Utilisé par `SheetPage` et `ChecklistPanel`. |

### `lib/touched-keys.ts`

- `sheetTouchedKeys(input)` : requêtes que recharge un changement de champs d’une liste, en plus de la liste écrite depuis la réponse : son projet, les tableaux des listes (celles d’un projet) ; son nom, les tableaux et les pages des listes (les lignes des listes qui la contiennent montrent son nom) ; sa note, ses portions et ses catégories, rien (les listes d’achats et à cocher gardent le nom avec lequel elles ont été faites). Logique pure, testée sans navigateur. Utilisé par `useSheetMutations`.

### `lib/sheet-countdowns.ts`

- `sheetCountdownItem(sheet)` : une liste telle que le minuteur lancé pour elle la garde (`sheetId`, son nom, lien « Ouvrir la liste » vers sa page). Voir [minuteurs](../activities/countdowns.md).

### `lib/delete-sheets.ts`

| Export                                     | Rôle                                                                                                                                                                                                                             |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deleteSheetsAction(rows, remove, clear?)` | Action « Supprimer » de listes (`deleteItemsAction`), mêmes textes sur une ligne, une sélection et la page : éléments supprimés, rattachements retirés, listes d’achats déjà faites conservées. Utilisé par `SheetsTable` et `SheetPage`. |

Internes : `DeletedSheet` (`label`, `items` avec leur `childSheetId`, `usedBy?`, `containedBy?` : le texte dit aussi les listes qui la contiennent), `linesText(lines)` (ses éléments et ses listes contenues comptés à part, « (les listes elles-mêmes restent) », `SHEETS_STAY`), `isSheetLine(line)`.

### `lib/sheet-sources.ts`

| Export | Rôle |
| --- | --- |
| `SourceShape` | Part d'une liste dans un élément de liste d’achats telle que les listes d’achats la lisent (`sheetId` vide une fois la liste supprimée, `label`). |
| `sourceKey(source)` | Valeur de filtre d'une part : sa liste, ou son libellé (`taggedKey('label', …)`) une fois la liste supprimée. Utilisé par `sourcesFilter` (les parts affichées ont pour clé l'`id` de leur ligne). |
| `sourcesFilter(items, sourcesOf)` | Filtre d'une colonne « Listes » (liste d'achats, liste à cocher) : les listes d'où viennent les éléments, chacune une fois. Utilisé par `useChecklistColumns` et `features/shopping/hooks/use-shopping-columns.tsx`.

## Utilisations hors du dossier

- `app/router.tsx` : `SheetsPage`, `SheetPage`.
- `features/projects/pages/ProjectPage.tsx` : `SheetsTable`.
- `features/routines/components/RoutineForm.tsx`, `features/calendar/components/EventForm.tsx`, `features/tasks/components/TaskPanel.tsx` : `SheetsSection`.
- `features/shopping/components/ShoppingItemsTable.tsx` : `SheetPicker`, `useSheetMutations` (une liste ajoutée à une liste d’achats ou à une commande).
- `features/shopping/components/ShoppingSettings.tsx` : `useSheets`.
- `features/shopping/hooks/use-shopping-columns.tsx` : `sourcesFilter`.
