# Code web : fiches

Tous les fichiers de `apps/web/src/features/sheets/` (api, pages, components, lib) avec leurs exports et fonctions internes notables. Fonctionnalités : [Fiches](../../../features/supplies/sheets.md) ; règles : [Règles des fiches](../../../business-rules/supplies/sheets.md).

## `api/`

### `api/index.ts`

Requêtes et mutations GraphQL des fiches et listes à cocher.

| Export                           | Rôle                                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `Sheet`                          | Type d'une fiche de la liste (`SheetsQuery`), avec ses portions, ses éléments (une fiche contenue : `childSheetId`, `multiplier`, son nom en `label`), `usedBy` et `containedBy`.                                                    |
| `SheetDetail`, `SheetDetailItem` | Fiche de sa page (`SheetQuery`) et son élément.                                                                                 |
| `SheetCategory`                  | Catégorie de fiches.                                                                                                            |
| `SheetItem`                      | Élément d'une fiche de la liste.                                                                                                |
| `SheetLink`                      | Rattachement (`sheetId`, `multiplier`).                                                                                         |
| `Checklist`, `ChecklistItem`     | Liste à cocher et son élément (avec `sources`, chacune avec l'`id` de sa ligne, `checkedAt`).                                                                    |
| `SheetOwner`                     | `{ routineId } \| { eventId } \| { taskId }`.                                                                                   |
| `sheetsKey`                      | Clé de cache `['sheets']` (toutes les requêtes du dossier en dépendent ; archivage via `useSetArchived('SHEET', [sheetsKey])`) ; déclarée dans `api/query-keys` avec `sheetListsKey` (listes de fiches) et `sheetKey` (une fiche ouverte). |
| `useSheets(projectId?)`          | Fiches, toutes ou d'un projet. Utilisée aussi par `features/shopping/components/ShoppingSettings.tsx` (usage des catégories).   |
| `useSheet(id)`                   | Une fiche avec ses éléments.                                                                                                    |
| `useSheetCategories()`           | Catégories de fiches.                                                                                                           |
| `useSheetLinks(owner)`           | Fiches d'une routine, d'un évènement ou d'une tâche (`null` : rien chargé).                                                     |
| `useChecklist(owner)`            | Liste à cocher d'un propriétaire et d'une occurrence (faite côté API à la première demande).                                    |
| `useSheetMutations()`            | Mutations (toutes invalident `sheetsKey` et `shoppingKey`, sauf `update` : les champs changés d’une fiche, la fiche rendue fusionnée dans sa page et dans les listes, `writeInLists` avec `merged`, et rechargé ce que ses champs changent, `sheetTouchedKeys`). |

Clés de `useSheetMutations()` (`updateItem` et `updateChecklistItem` : les champs changés seulement, `SheetItemPatch`) : `create`, `update`, `addItem`, `addProducts`, `addChild` (une fiche mise dans la fiche, `addSheetChild`), `setChildMultiplier` (`setSheetChildMultiplier`), `updateItem`, `removeItems`, `use` (`useSheet`, renvoie `{ taken, short }`), `createCategory`, `updateCategory`, `deleteCategory`, `duplicate`, `remove`, `addToShoppingList({ target, sheetId, multiplier })`, `removeFromShoppingList({ target, sheetId })` (à une liste ou à une commande ; l’ajout rend `added`, `covered` et `ordered`, `ItemTarget`, variables par `targetVariables` des achats), `setLinks`, `resetChecklist`, `addToChecklist`, `addChecklistItem`, `updateChecklistItem`, `setChecked`, `removeChecklistItem`. `useSheetMutations` est aussi utilisé par `features/shopping/components/ShoppingItemsTable.tsx`.

Internes : `ownerVariables(owner)` (variables `routineId` / `eventId` / `taskId`), `useSheetMutation(fn)`, documents GraphQL.

## `pages/`

### `pages/SheetsPage.tsx`

| Export         | Rôle                                                                                    |
| -------------- | --------------------------------------------------------------------------------------- |
| `SheetsPage()` | Page `/sheets` : en-tête, `SheetsTable`, `SheetsPageSettings`. Route dans `app/router.tsx`. |

### `pages/SheetPage.tsx`

| Export        | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SheetPage()` | Page `/sheets/:id` : `DetailHeader` (retour, badge archivée, sous-titre avec `containedBy`, « Utiliser cette fiche » avec ses portions, menu Dupliquer / Archiver / Supprimer, puis « Lancer » ses minuteurs enregistrés : `useCountdownMenuEntries`, `sheetCountdownItem`), `SheetFields`, tableau des éléments (vue `sheet-items`, colonnes `useSheetItemColumns` : produit, catégorie, quantité, unité, consommable, colonnes des achats, facultatif, description en markdown `EditableMarkdown`, commentaires), ligne d'ajout (reconnaît un produit par son nom, valeur du groupe via `itemGroupFields`), « Depuis les produits », « Une fiche » (`SheetPicker` : `offered` sans les fiches qui fermeraient une boucle, `sheetWouldLoop` sur les lignes de `useSheets` ; `withPortions` faux ; `addChild`), lignes des fiches contenues (`childCells` : `SheetName`, multiplicateur `EditableNumber` enregistré par `setChildMultiplier`, autres cellules vides ; laissées de côté par la modification en masse), retrait, `SheetsPageSettings`. Squelette au chargement, `DetailNotFound` si absente. Route dans `app/router.tsx`. |

Internes : `ItemChange`, `SheetProductsForm({ sheetId, onDone })` (produits non archivés, par libellé, `addProducts`), `childCells(item)`, `childrenOf(id)`, `SheetFields({ sheet })` (libellé, projet, catégories, portions (`NumberInput` entier, `optionalNumberProps`, en le quittant), couleur (`ColorField`), image (`IconField`, `formIconProps` : envoyée avec `update`, comme celle d'un projet), note sur `useFieldSave` + `sheetSchema` : enregistrés chacun dès qu'il change, le champ changé seulement, les textes en les quittant, `SaveStatus` ; la fiche du cache suivie par `saved` ; lecture seule si archivée ; puis « Minuteurs », `SavedCountdownsField` `SHEET`, enregistré à part), `SheetValues`, `sheetValues(sheet)`, `addRow(group)`.

## `components/`

### `components/SheetsTable.tsx`

| Export                        | Rôle                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SheetsTable({ projectId? })` | Tableau des fiches (vue `sheets`) : ligne cliquable vers la page, libellé précédé de l’avatar de la fiche (`ItemAvatar`), catégories et projet éditables (en masse), éléments empilés, interrupteur des archivées, « Nouvelle fiche », menu (Modifier / Voir, Utiliser, Dupliquer, Archiver, Supprimer), sélection (Dupliquer, Archiver, Supprimer). Utilisé par `SheetsPage` et `features/projects/pages/ProjectPage.tsx` (onglet « Fiches »). |

Colonnes : `useSheetColumns(inProject)`. Interne : `createSheet()`.

### `components/ChecklistPanel.tsx`

| Export                                       | Rôle                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ChecklistPanel({ owner, occurrenceDate? })` | Liste à cocher (vue `checklist`) : compteur faits / total, « Ajouter une fiche » (`SheetPicker`), « Refaire depuis les fiches » (confirmation), colonnes `useChecklistColumns` : Fait, Élément, Quantité, Unité, Catégorie, Consommable, Description (`EditableMarkdown`), Fiches ; édition sur place et en masse, ligne d'ajout, retrait ; `SheetLinksField` en dessous. Sans liste : état vide et champ des fiches. |

Internes : `ItemChange`, `saveItem(item, change)` (coche par `setChecked`, sinon `updateChecklistItem` avec les champs changés seulement), `removeItemsAction(rows, clear?)` (« Retirer » confirmé, le même sur une ligne, `rowMenuEntry`, et sur une sélection, `deleteRowsAction`).

### `components/SheetsSection.tsx`

| Export                                             | Rôle                                                                                                                                                                                                                                                                       |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SheetsSection({ owner, occurrenceDate?, label })` | Section « Fiches » (`SheetLinksField`) et bouton « Liste à cocher » ouvrant `ChecklistPanel` dans le panneau latéral. Utilisé par `features/routines/components/RoutineForm.tsx`, `features/calendar/components/EventForm.tsx`, `features/tasks/components/TaskPanel.tsx`. |

### `components/SheetLinksList.tsx`

`SheetLinksList({ links })` : fiches d’une routine, d’un évènement ou d’une tâche en lecture : chacune son nom (`SheetName`, libellés de `useSheets`), suivie de « × 2 » quand elle sert plusieurs fois ; une fiche introuvable laissée de côté. Utilisé par l’aperçu de l’agenda (`usePreviewResources`).

### `components/SheetName.tsx`

`SheetName({ sheet, children? })` : une fiche nommée par un lien vers sa page (`sheetPath`), après son avatar (`ItemAvatar`), suivie de `children` (« × 2 »). Utilisé par `SheetLinksList` et les lignes des fiches contenues de `SheetPage`.

### `components/SheetLinksField.tsx`

| Export                       | Rôle                                                                                                                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SheetLinksField({ owner })` | Fiches attachées avec leur multiplicateur (chaque choix avec son avatar : `itemOptions`, `itemRenderOption`, `chosenAvatar`), une fois chargées (`useSheetLinks`) : rend `SheetLinksForm`. |
| `SheetLinksForm({ owner, links })` (interne) | Multiplicateur demandé en portions pour une fiche qui en a (`portionsOf`). Enregistré champ par champ (`useFieldSave` sur `sheetLinksFormSchema`, `setLinks` avec toutes les fiches) : fiche choisie, ajoutée ou retirée aussitôt (`commit`), multiplicateur en le quittant (`getInputProps`, erreur dessous) et à la fermeture du panneau ; fiches du cache suivies (`saved`) ; fiches archivées non proposées sauf déjà attachées ; « Ajouter une fiche » prend la première libre. Dans la garde eslint des panneaux enregistrés champ par champ (`DETAIL_PANELS`). Types internes `LinkValue`, `LinksValues`. |

### `components/SheetPicker.tsx`

| Export                                                | Rôle                                                                                                                                                                                                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SheetPicker({ onAdd, added?, present?, onRemove?, onDone, offered?, description?, note?, withPortions? })` | Choix d'une fiche (non archivée, avec son avatar : `itemSelectProps` ; `offered` en retire d'autres) et d'un multiplicateur (en portions quand la fiche choisie en a, sauf `withPortions` faux) à ajouter à une liste (`description` : le texte au-dessus, celui d'une liste par défaut ; `note` : dit après lui) ; toast « Fiche ajoutée. », ou celui que `added` fait du résultat de `onAdd` ; liste des fiches présentes avec « Retirer » (confirmation) si `present` et `onRemove` sont donnés. Utilisé par `ChecklistPanel`, `SheetPage` (« Une fiche ») et `features/shopping/pages/ShoppingListPage.tsx`. |

Internes : `SheetPickerProps`, `LIST_DESCRIPTION`, `SHEET_ADDED`.

### `components/SheetUseForm.tsx`

| Export                                     | Rôle                                                                                                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SheetUseForm({ sheetId, label, portions?, onDone })` | « Utiliser « … » » : multiplicateur (en portions quand la fiche en a), mutation `use`, toast de succès ou d'information (manques, rien de suivi en stock). Utilisé par `SheetPage` et `SheetsTable`. |

### `components/MultiplierInput.tsx`

| Export                   | Rôle                                                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `MultiplierInput({ portions?, ...props })` | `DecimalInput` de 0,25 (`SHEET_MULTIPLIER_MIN`) à 999, 2 décimales, préfixe « × » ; avec `portions` (celles de la fiche) : le champ compte des portions (préfixe « pour », libellé « Portions », bornes × portions), sa valeur reste le multiplicateur (`portionsMultiplier`, `portionsOf`). Utilisé par `SheetLinksField`, `SheetPicker`, `SheetUseForm`. |

### `components/SheetsSettings.tsx`

| Export             | Rôle                                                                                                                                                                                                                                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SheetsSettings()` | Paramètres des fiches : `SettingsList` des catégories de fiches (`SHEET_CATEGORY`, `labelFormSchema`, usage par fiche) puis `ShoppingCategories` et `ShoppingUnits` (ceux des achats), puis en dernier les `ColumnDefaults` des tableaux `sheets` (« Fiches »), `sheet-items` (« Une fiche ») et `checklist` (« Listes à cocher »). Utilisé par `SheetsPageSettings` et l’onglet « Fiches » des paramètres d’un projet. |
| `SheetsPageSettings()` | `SheetsSettings` dans la barre latérale (`PageSettings` « Paramètres des fiches »). Utilisé par `SheetsPage` et `SheetPage`. |

## `hooks/`

### `hooks/use-sheet-columns.tsx`

Colonnes des tableaux des fiches, chacune lue par son tableau et par `SheetsSettings` (colonnes des nouvelles vues).

| Export | Rôle |
| --- | --- |
| `useSheetColumns(inProject)` | Colonnes des fiches (`sheets`) : `label`, `categories`, `project` (masquée par défaut dans un projet), `items`, `usedBy`, `updatedAt`. Utilisé par `SheetsTable`. |
| `useSheetItemColumns(sheet)` | Colonnes des éléments d'une fiche (`sheet-items`) : élément, produit, catégorie, quantité, unité, consommable, colonnes des achats (`sheetShoppingColumns`), facultatif, description, commentaires (sans fiche : aucun compté). Utilisé par `SheetPage`. |
| `useChecklistColumns(list)` | Colonnes d'une liste à cocher (`checklist`) : fait, élément, quantité, unité, catégorie, consommable, description, fiches. Utilisé par `ChecklistPanel`. |
| `CHECKLIST_DONE_STATES` | États du bouton d'état « Fait » d'un élément : « Fait » / « À faire », « Marquer comme fait » / « Marquer comme à faire » (`YesNoStates`). Utilisé par `ChecklistPanel`. |

Interne : `sheetColumns(context, categories, inProject)`.

## `lib/`

### `lib/sheet-format.ts`

| Export                           | Rôle                                                                                                                                                                                                                                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sheetInput(sheet, change)`      | `SheetInput` complet d'une fiche avec des champs changés (valeurs de son formulaire, `SheetFields`).                                                                                                                                                                                                                        |
| `sheetLineAmount(item)` | « 250 g » d'un élément, « × 2 » d'une fiche contenue (vide sans quantité). Utilisé par `SheetsTable` et `useSheetColumns` (colonne « Éléments »). |
| `itemGroupFields(columnId, key)` | Champs d'un élément ajouté dans un groupe (catégorie, unité, magasin, consommable, facultatif, conservation via `conservationOf`, bénéficiaires via `idsOfKind`) ; `null` quand rien ne peut y être ajouté (groupe « avec produit », « fait », autre colonne avec valeur). Utilisé par `SheetPage` et `ChecklistPanel`. |

### `lib/touched-keys.ts`

- `sheetTouchedKeys(input)` : requêtes que recharge un changement de champs d’une fiche, en plus de la fiche écrite depuis la réponse : son projet, les listes de fiches (celles d’un projet) ; son nom, les listes et les pages des fiches (les lignes des fiches qui la contiennent montrent son nom) ; sa note, ses portions et ses catégories, rien (les listes d’achats et à cocher gardent le nom avec lequel elles ont été faites). Logique pure, testée sans navigateur. Utilisé par `useSheetMutations`.

### `lib/sheet-countdowns.ts`

- `sheetCountdownItem(sheet)` : une fiche telle que le minuteur lancé pour elle la garde (`sheetId`, son nom, lien « Ouvrir la fiche » vers sa page). Voir [minuteurs](../activities/countdowns.md).

### `lib/delete-sheets.ts`

| Export                                     | Rôle                                                                                                                                                                                                                             |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deleteSheetsAction(rows, remove, clear?)` | Action « Supprimer » de fiches (`deleteItemsAction`), mêmes textes sur une ligne, une sélection et la page : éléments supprimés, rattachements retirés, listes déjà faites conservées. Utilisé par `SheetsTable` et `SheetPage`. |

Internes : `DeletedSheet` (`label`, `items` avec leur `childSheetId`, `usedBy?`, `containedBy?` : le texte dit aussi les fiches qui la contiennent), `linesText(lines)` (ses éléments et ses fiches contenues comptés à part, « (les fiches elles-mêmes restent) », `SHEETS_STAY`), `isSheetLine(line)`.

### `lib/sheet-sources.ts`

| Export | Rôle |
| --- | --- |
| `SourceShape` | Part d'une fiche dans un élément de liste telle que les listes la lisent (`sheetId` vide une fois la fiche supprimée, `label`). |
| `sourceKey(source)` | Valeur de filtre d'une part : sa fiche, ou son libellé (`taggedKey('label', …)`) une fois la fiche supprimée. Utilisé par `sourcesFilter` (les parts affichées ont pour clé l'`id` de leur ligne). |
| `sourcesFilter(items, sourcesOf)` | Filtre d'une colonne « Fiches » (liste d'achats, liste à cocher) : les fiches d'où viennent les éléments, chacune une fois. Utilisé par `useChecklistColumns` et `features/shopping/hooks/use-shopping-columns.tsx`.

## Utilisations hors du dossier

- `app/router.tsx` : `SheetsPage`, `SheetPage`.
- `features/projects/pages/ProjectPage.tsx` : `SheetsTable`.
- `features/routines/components/RoutineForm.tsx`, `features/calendar/components/EventForm.tsx`, `features/tasks/components/TaskPanel.tsx` : `SheetsSection`.
- `features/shopping/components/ShoppingItemsTable.tsx` : `SheetPicker`, `useSheetMutations` (une fiche ajoutée à une liste ou à une commande).
- `features/shopping/components/ShoppingSettings.tsx` : `useSheets`.
- `features/shopping/hooks/use-shopping-columns.tsx` : `sourcesFilter`.
