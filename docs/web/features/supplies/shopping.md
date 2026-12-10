# Code web : achats

Référence de chaque fichier de `apps/web/src/features/shopping/` : requêtes et mutations, pages, composants, hooks et fonctions, avec leur rôle et où ils servent. Les fonctionnalités sont décrites dans [Achats](../../../features/supplies/shopping.md), les règles de l'API dans [Règles des achats](../../../business-rules/supplies/shopping.md). Le stock et les commandes à distance utilisent aussi [Code web : inventaire](stock.md).

Plusieurs briques de ce dossier sont partagées avec les fiches (`features/sheets`), le stock (`features/stock`), les tâches et l'accueil : elles sont signalées « (partagé) ».

## api

### `api/index.ts`

Requêtes GraphQL et mutations TanStack Query de la fonctionnalité.

Types (déduits des requêtes générées) :

| Export                                                                                                        | Rôle                                                                                            |
| ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `ShoppingCategory`, `ShoppingStore`, `ShoppingStorage`, `ShoppingUnit`, `ShoppingProduct` | Lignes de `ShoppingDataQuery` (paramètres, produits).                               |
| `ShoppingList`, `ShoppingItem`                                                                                | Une liste de `ShoppingListsQuery` (avec mouvement, livraisons, éléments) et un de ses éléments. |

Constantes et documents :

- `shoppingKey` (`['shopping']`) : clé de toutes les requêtes des achats ; invalidée par les mutations des achats, du stock (`features/stock/api`) et des fiches (`features/sheets/api`). `shoppingListsKey` (`[...shoppingKey, 'lists']`) : les listes, avec leurs éléments et livraisons. Déclarées dans `api/query-keys` (avec `shoppingDataKey`, interne ici). (partagé)
- Fragments : `ShoppingProductFields`, `ShoppingItemFields`, `ShoppingDeliveryFields` : un produit, un élément, une livraison, tels que les requêtes les lisent et que leurs modifications les rendent.
- `ShoppingDataDocument` (interne) : `query ShoppingData` — catégories, modes, unités, magasins, produits (avec renouvellement, seuil de stock et réglages de stock).
- `ShoppingListsDocument` (interne) : `query ShoppingLists($taskId)` — listes, leur mouvement, livraisons et éléments (avec `sheetSources`).
- Documents de mutations (internes) : `CreateCategory`, `UpdateCategory`, `DeleteCategory`, `MoveCategory`, `CreateUnit`, `UpdateUnit`, `DeleteUnit`, `CreateStorage`, `UpdateStorage`, `DeleteStorage`, `DuplicateItem`, `CreateStore`, `UpdateStore`, `DeleteStore`, `CreateProduct`, `UpdateProduct`, `SetProductsMissing`, `DeleteProduct`, `CreateList`, `UpdateList`, `SetListClosed`, `DuplicateList`, `DeleteList`, `AttachEntry`, `AddItem`, `AddProducts`, `UpdateItem`, `SetItemPurchased`, `SaveItemAsProduct`, `DeleteItem`.

Hooks :

- `useShoppingData()` : requête `shoppingDataKey` (`[...shoppingKey, 'data']`). Utilisé partout dans les achats, le stock, les fiches (`SheetPage`, `ChecklistPanel`, `SheetsSettings`), l'accueil (`LifeCards`). (partagé)
- `useUnitUsage()` : requête `shoppingUnitUsageKey` (`shoppingUnitUsage`) : nombre d’éléments dans chaque unité, partout (produits, listes d’achats, stock, fiches, listes à cocher), en `Map` par id d’unité. Utilisé par `ShoppingUnits`.
- `useCategoryUsage()` : requête `shoppingCategoryUsageKey` (`shoppingCategoryUsage`) : nombre de lignes dans chaque catégorie, partout, en `Map` par id de catégorie (interne `usageMap`, commun aux deux). Utilisé par `ShoppingCategories`.
- `useShoppingLists(taskId = null)` : requête `[...shoppingListsKey, taskId]`, toutes les listes ou celles d'une tâche. Utilisé aussi par les tâches (`TaskBoard`, `use-task-columns`), les fiches et l'accueil. (partagé)
- `useShoppingMutations()` : objet de mutations (toutes invalident `shoppingKey`, sauf `updateProduct`, `updateList` et `updateItem` : les champs changés seulement, l'élément rendu écrit dans le cache, rechargé ce que ces champs changent) :
  - catégories : `createCategory`, `updateCategory` (les champs changés ; ne recharge que les données des achats, `shoppingDataKey`, d'où les listes, les fiches et le stock la lisent), `deleteCategory`, `moveCategory` (optimiste, `moveInTree`) ;
  - unités : `createUnit`, `updateUnit`, `deleteUnit` ;
  - modes : `createStorage`, `updateStorage`, `deleteStorage` ;
  - magasins : `createStore`, `updateStore`, `deleteStore` ;
  - produits : `createProduct` (renouvelé régulièrement et sans seuil par défaut, interne `productVariables` ; `stock` facultatif : ses réglages de stock, sinon non suivi, consommable, sans ajout auto ni emplacement), `updateProduct` (les champs changés, optimiste ; le produit rendu écrit dans les données ; son unité changée, l’usage des unités et les listes rechargés : leurs éléments de ce produit sont à acheter dans son unité ; le reste, rien : les listes gardent leur copie), `setMissing` (optimiste), `deleteProduct` ;
  - listes : `createList` (`{ label, taskIds, missing, sheetIds }` : les produits en manque et / ou des fiches), `updateList` (`{ id, label?, taskIds? }` : ceux donnés seulement ; la liste rendue fusionnée dans les listes, `writeInLists` avec `merged`, `listTouchedKeys`), `setClosed`, `duplicateList`, `deleteList`, `attachEntry` (invalide aussi `treasuryKey`) ;
  - éléments : `addItem`, `addProducts`, `updateItem` (les champs changés, optimiste, la quantité à acheter venue de la réponse ; l'élément rendu écrit dans les listes, `itemTouchedKeys`), `duplicateItem`, `setPurchased` (optimiste), `saveAsProduct` (élément qui n’est pas un produit ajouté aux produits), `deleteItem`.
    Utilisé aussi par `features/tasks/components/extra-cells.tsx`.

`patchLists(queryClient, change)` (exportée) : change chaque liste des requêtes des listes en cache (`shoppingListsKey`). Utilisé par `patchItem` et `useStockMutations` (`updateDelivery`).

Fonctions internes : `useShoppingMutation` (mutation qui invalide `shoppingKey`), `useOptimisticMutation` (mutation avec patch optimiste du cache, remis en cas d'échec), `patchItem` (change un élément dans les listes en cache), `patchProducts` (change des produits dans le cache des données), `cached` (champs donnés d'une saisie tels que mis en cache : textes vides → null, non périssable sans mode ni date), `itemVariables` / `productVariables` (variables GraphQL, bénéficiaires toujours fournis).

### `api/export.ts`

- `downloadShoppingPdf(list, tableRows, people)` : PDF de la liste construit par l'API (`postTablePdf` de `shoppingPdfTable`). Utilisé par `ListActions`.

## pages

### `pages/ShoppingPage.tsx`

- `ShoppingPage()` : page `/shopping` (route dans `app/router.tsx`) : `PageHeader`, `ShoppingPageSettings`, onglets `products` (« Produits », `ShoppingProducts`) et `lists` (« Listes », `ListsPanel` de `components/ListsPanel.tsx`) via `usePageTab(SHOPPING_TABS)`.
- Interne : `SHOPPING_TABS`.

### `pages/ShoppingListPage.tsx`

- `ShoppingListPage()` : page `/shopping/:id`. Charge listes, données, contexte des tâches, stock par produit (`useProductStock`) ; prend les colonnes de `useShoppingItemColumns(list)`, la vue `shopping-list` (vues `LIST_VIEWS`, colonne de lot « Acheté »), l'en-tête `DetailHeader`, la barre `DataViewBar` (ajout depuis les produits / autre élément / une fiche via `SheetPicker`, « Commande à distance » → `OrderPanel`, « Mode collecte » → `StoreMode`, `ListActionsMenu`), le tableau `ShoppingTable` (bascule « Acheté » qui appelle `useStockProposal` après achat, actions de ligne, actions de sélection « Ajouter au stock… » (pas sur une liste archivée, ni l’action de ligne) et « Retirer de la liste », confirmé, le même sur une ligne et sur une sélection : interne `removeItemsAction(rows, clear?)`), le total estimé et les commentaires. Gère les états chargement (`TableSkeleton`), introuvable (`DetailNotFound`), vide (`EmptyState`), clos / archivé (lecture seule ; « Voir » ouvre un élément en lecture seule). Un élément déjà en stock (`stockCovered`) : ligne grisée (`muted`) avec le badge « déjà en stock », « Acheté » désactivé (`toggle.locked`, « Déjà en stock »), laissé de côté par une coche en masse et par le compte « achetés / requis » de l'en-tête des groupes (`shoppingProgress`).
- Internes : `LIST_VIEWS` (« Tout », « À acheter », groupées par catégorie), `deliveryName` (nom affiché d'une livraison, `deliveryLabel`), `assignDelivery(moved, deliveryId)` (met des éléments dans une livraison en enregistrant les éléments des livraisons qu'ils quittent et rejoignent, ce seul champ), `bulkDelivery` (cellule « Livraison » en lot).

## components

### `components/ListsPanel.tsx`

- `ListsPanel({ projectId?, projectIds? })` : table des listes (`DataTable`, `useDataView` clé `shopping-lists`), vues `LIST_VIEWS`, total estimé de chaque groupe (`moneyGroupSummary`), cellules modifiables (libellé `EditableText`, tâches `TasksCell`, progression `ShoppingProgressBadge`), menu `ListActionsMenu`, actions de sélection (dupliquer, clôturer / rouvrir, archiver, supprimer), interrupteur des archivées. Avec `projectIds`, seules les listes des tâches de ces projets (`listsOfProjects`) et les vues du projet. Utilisé par `ShoppingPage` et `features/projects/pages/ProjectPage.tsx` (onglet « shopping »).
- Colonnes : `useShoppingListColumns(lists)` (`hooks/use-shopping-columns.tsx`).
- Interne : `LIST_VIEWS` (vues « En cours » / « Clôturées »).

### `components/ShoppingProducts.tsx`

- `ShoppingProducts()` : onglet « Produits » : les produits de l'espace dans `ShoppingTable` (vue `shopping-products`, vues `PRODUCT_VIEWS` groupées par catégorie : « Tous », « Manquants »), colonnes `useProductColumns(products)` ; renouvellement changé sur place (`ChipChoiceCell` sur `RENEWAL_STATES`) et seuil de stock (`EditableNumber`, `shoppingProductSchema.shape.stockThreshold`) par `updateProduct` en lot ; réglages de stock modifiés via `setProductStock` en lot ; bascule `MISSING_TOGGLE` (`applies` : rien sur un produit occasionnel ; `shownOnly` : sur un produit suivi en stock, le manque selon son stock en icône carrée, sans bouton ; seuls les produits `canBeMissing` changés en lot) ; boutons « Nouveau produit », « Générer une liste (N) » (`openNewList({ missing: true })`) ; actions de ligne (« Modifier », archiver, « Supprimer ») et de sélection (« Supprimer », archiver) ; « Tout décocher » ; états vides. Utilisé par `ShoppingPage`.
- Internes : `PRODUCT_VIEWS`, `confirmDelete(product, onConfirm)`, `MISSING_TOGGLE(save)`.

### `components/ShoppingTable.tsx`

- `ShoppingTable<T>(props)` : tableau commun des produits et des éléments (sur `DataTable`), groupé seulement par la vue : le regroupement de la vue par « Catégorie », « Magasin », « Conservation » ou « Bénéficiaires » (`groupingOfColumn`) fait des glisser-déposer vers un autre groupe (qui a des lignes) un changement de ce champ (`moveToGroup`) et place la ligne ajoutée dans un groupe (`AddShoppingRow` + `placeInGroup`) ; groupé par une autre colonne ou pas groupé, une ligne lâchée ou ajoutée ne change pas de valeur. Sans tri, la place choisie par glisser-déposer est enregistrée dans la vue (`orderInView` de `DataTable` : `manualOrder`), dans un groupe ou sans regroupement. Cellules modifiables sur place et en lot (`bulkSaver`), bouton d’état en tête (`StateButton` avec les `states` du `toggle`, libellé de cellule `cellLabelOf`), « Facultatif » en bouton d’état (`OPTIONAL_STATES`). Props principales : `items`, `label`, `readOnly`, `rowReadOnly`, `onSave(row, changes)` (les champs changés seulement), `toggle`, `badge`, `extra`, `extraCells`, `actions`, `summary`, `done`, `muted` (ligne grisée sans être barrée : un élément déjà en stock), `toggle.locked` (bouton d'état désactivé, sa raison en bulle : « Déjà en stock »), `add`, `view`, `selectionActions`, `selectionLabel` ; les catégories du tableau sont toutes celles des paramètres. Utilisé par `ShoppingProducts` et `ShoppingListPage`.
- `ShoppingToggle<T>` (interface) : état d'une ligne basculé par son bouton d'état en tête (`id`, `name`, `value`, `states` : `YesNoStates`, `MISSING_STATES` ou `BOUGHT_STATES`, `onChange(rows, on)`, `applies?(row)` : sans lui la cellule est vide, `shownOnly?(row)` : l'état seulement montré, en icône carrée `YesNoIcon`, sans bouton). Utilisé par `ShoppingProducts` et `ShoppingListPage`.
- Interne : `ShoppingTableProps<T>`, `handleMove(move)`, `cells(item)` (cellules : libellé + note, catégorie, magasin, quantité (celle d'un élément de liste en lecture seule : à acheter), quantité voulue (élément de liste, enregistrée comme `wanted`), unité, prix, conservation, date, bénéficiaires, lien, facultatif, fiches).

### `components/AddShoppingRow.tsx`

- `AddShoppingRow({ label, onCreate, onPick?, place, groupName })` : champ au bout d'un groupe ; nom + Entrée crée une ligne dans le groupe ; si `onPick` est fourni, un menu propose d'abord « Depuis les produits… » ou « Autre élément ». Utilisé par `ShoppingTable`.
- `ShoppingAdd` (interface) : `label`, `onCreate(label, place)`, `onPick?`. Utilisé par `ShoppingTable`.
- Interne : `ShoppingPlace` (champs d'une ligne ajoutée dans un groupe), `AddShoppingRowProps`.

### `components/shopping-cells.tsx`

Cellules modifiables des tables de produits. (partagé avec les fiches et le stock)

| Export                                                                            | Rôle                                                                                                 | Utilisé par                                                  |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `UnitCell({ value, label, readOnly?, onSave })`                                   | Choix d'une unité des paramètres, par son identifiant (non archivées, l'actuelle gardée ; `unitOptions`).                                 | `ShoppingTable`, `StockTable`, `SheetPage`, `ChecklistPanel` |
| `StoreCell({ value, stores, label, readOnly?, onSave })`                          | Choix d'un magasin ou aucun.                                                                         | `ShoppingTable`, `SheetPage`                                 |
| `PeopleCell({ memberIds, relationIds, label, readOnly?, onSave })`                | Multi-choix des bénéficiaires (`usePeople`).                                                         | `ShoppingTable`, `SheetPage`                                 |
| `ConservationCell({ perishable, storageId, storages, label, readOnly?, onSave })` | « Non périssable », « Périssable » ou un mode (groupe « Périssable, à conserver »).                  | `ShoppingTable`, `SheetPage`                                 |
| `ExpiryCell({ value, label, disabled?, readOnly?, onSave })`                      | Date de péremption, rouge et en gras une fois dépassée (« Date dépassée ») ; rien si non périssable. | `ShoppingTable`                                              |
| `CategoryCell({ value, categories, label, readOnly?, onSave })`                   | Choix d'une catégorie en arbre, avec son avatar.                                                     | `ShoppingTable`, `StockTable`, `SheetPage`, `ChecklistPanel` |
| `TasksCell({ label, items, options, value, onSave, readOnly? })`                  | Tâches d'une liste, multi-sélection (« Aucune tâche »).                                              | `ShoppingPage`                                               |

Interfaces internes : `UnitCellProps`, `StoreCellProps`, `PeopleCellProps`, `ConservationCellProps`, `ExpiryCellProps`, `CategoryCellProps`.

### `components/ShoppingForm.tsx`

- `ShoppingForm({ target, onDone })` : formulaire d'un produit (`target.kind === 'product'`, `product?`) ou d'un élément (`kind: 'item'`, `listId`, `item?`) : libellé, catégorie (`ShoppingCategoryField`), magasin (`CreatableSelect` + `itemCreator`), quantité, unité (`UnitField`), prix, périssable + mode + date, bénéficiaires (`PeopleField`), lien, description (`MarkdownEditor`) ; un produit aussi : « Renouvellement » (`SegmentedControl` dans `LabeledField`, interne `RENEWAL_OPTIONS`), section « Stock » (`ProductStockFields` : « Suivi en stock », « Consommable », « Ajout auto au stock », « Emplacement par défaut », puis « Seuil de stock » `QuantityInput`), « Manque » (seulement quand `canBeMissing` avec ses réglages de stock), ou, suivi en stock, « Manque » / « Pourvu » selon son stock avec la quantité en stock (`useProductStock`). Schéma `shoppingProductSchema` ou `shoppingItemSchema`. Nouveau : formulaire « Ajouter » (`createProduct` avec ses réglages de stock tenus dans le formulaire, interne `NEW_STOCK` / `addItem`, `formCallbacks`). Les réglages de stock d'un produit existant s'enregistrent un par un (`setProductStock`, le réglage changé seulement ; interne `stockOf`). Existant : panneau enregistré champ par champ (`useFieldSave` : libellé, quantité, prix, seuil de stock, lien et description en les quittant, le reste dès qu'il change ; `SaveStatus` en tête ; `updateProduct` / `updateItem` avec les champs changés seulement, l’élément sans les champs d’un produit (sa quantité comprise), interne `itemInput`, le produit sans la quantité voulue, interne `productInput` ; recoché « périssable », le mode et la date qu'il avait avant d'être décoché avec lui, `conservationKeeper` : exception écrite de la garde eslint du `save`) ; le produit du cache (`useShoppingData`) ou l'élément du cache (sa liste suivie par `useCachedItem` sur les listes) est suivi ; produit archivé ou élément d'une liste close ou archivée (`listClosed`, aussi ailleurs, le panneau ouvert : ceux du cache) : lecture seule (`Fieldset` désactivé, commentaires aussi). Commentaires sous le formulaire. Utilisé par `openShoppingForm`. Élément d'une liste : sa quantité est la « Quantité voulue » (valeur `wanted`), avec « À acheter : … » dessous.
- `ShoppingFormProps` (interface) : `target`, `onDone`. Utilisé par `open-shopping-form.tsx`.
- Internes : `FormValues`, `ON_BLUR`, `shoppingFormValues(target, current?)` (valeurs d'un produit ou d'un élément).

### `components/DeleteProductsDialog.tsx`

- `DeleteProductsDialog({ products, onConfirm, onClose })` : confirmation de la suppression de produits (`DestructiveRisks`, `DestructiveActions`) : leur historique d'achat, leur stock (`stockLossText` sur `useProductStockState`) ; « Supprimer » désactivé tant que le stock se lit. Utilisé par `openDeleteProducts`.

### `components/open-delete-products.tsx`

- `openDeleteProducts(products, onConfirm)` : ouvre `DeleteProductsDialog` (« Supprimer le produit » / « Supprimer les produits », `openModal`). Utilisé par `ShoppingProducts` (ligne et sélection).

### `components/ProductStockFields.tsx`

- `ProductStockFields({ value, onChange, current?, children? })` : réglages de stock d'un produit dans son formulaire (`Fieldset` « Stock ») : « Suivi en stock » (décoché : « Ajout auto au stock » aussi), « Consommable », « Ajout auto au stock » (suivi en stock seulement), « Emplacement par défaut » (`CreatableSelect` + `useLocationSelect`, l'actuel gardé même archivé), puis `children` (le seuil de stock) ; `onChange` reçoit le réglage changé seulement. Utilisé par `ShoppingForm`.

### `components/ProductFields.tsx`

Champs de formulaire partagés par les achats et le stock.

- `UnitField({ value, onChange, current?, ...SelectProps })` : unité, par son identifiant (`CreatableSelect`), parmi les unités non archivées (l'actuelle gardée) ; une unité tapée absente est créée dans les paramètres (`createSettingsItem`). Utilisé par `ShoppingForm`.
- `ShoppingCategoryField({ value, onChange, current?, ...SelectProps })` : catégorie en arbre (toutes, archivées à part sauf l'actuelle), créable (à la racine). Utilisé par `ShoppingForm`.
- Interfaces internes : `UnitFieldProps`, `ShoppingCategoryFieldProps`.

### `components/PeopleField.tsx`

- `PeopleField({ form, label, description? })` : bénéficiaires d'un formulaire (`PeopleSelect`), avec les options de `usePeople().optionsFor` ; écrit `memberIds` / `relationIds` ; erreur de l'API sous le champ. Utilisé par `ShoppingForm` (et le commentaire le destine aussi aux éléments de fiches). (partagé)
- Interne : `PeopleValues`.

### `components/ProductPicker.tsx`

- `ProductPicker({ list, onDone })` : panneau « Ajouter des produits » : recherche (`normalize`), « Manquants seulement », tout cocher / décocher, produits par libellé avec le chemin de leur catégorie (déjà présents cochés et verrouillés), « Ajouter (N) » → `addProducts`. Utilisé par `ShoppingListPage`.

### `components/NewListForm.tsx`

- `NewListForm({ missing, sheetIds, taskIds, projectIds?, onDone })` : nouvelle liste (libellé proposé selon PRO / PERSO, tâches — une requise depuis un projet —, « Reprendre les produits en manque » (désactivé sans produit en manque non archivé), fiches non archivées avec leur avatar (`BatchMultiSelect`, `listSelectProps`, `useSheets`)) ; `createList` puis navigation vers la liste. Utilisé par `openNewList`.
- Internes : `schema`, `Values`, `NewListFormProps`, `missingCount` (produits en manque non archivés), `handleSubmit`.

### `components/ListActions.tsx`

- `ListActionsMenu({ list, grouping?, header?, onDeleted? })` : menu des actions d'une liste (`ActionsMenu`, variante bordée dans l'en-tête de la page) ; exports groupés par `grouping` (sur la page de la liste : celui de sa vue s'il est d'achats, sinon par catégorie ; défaut par catégorie). Utilisé par `ShoppingPage` et `ShoppingListPage`.
- Internes :
  - `useListActions(list, grouping, onDeleted?)` : entrées du menu (renommer, rattacher / détacher un mouvement, dupliquer, copier en texte, PDF, clôturer / rouvrir, archiver, supprimer ; réduites pour une liste archivée) ;
  - `ListForm({ list })` : panneau « Modifier la liste » (libellé, tâches), enregistré champ par champ, le champ changé seulement (`useFieldSave`, libellé en le quittant, `SaveStatus`) par `updateList` ; la liste du cache (`useShoppingLists`) est suivie ;
  - `EntryPicker({ list, onDone })` : recherche d'un mouvement de trésorerie (`useTreasuryEntrySearch`, saisie retardée de 250 ms) et rattachement ;
  - `ListActionsMenuProps`, `listSchema`.

### `components/StoreMode.tsx`

- `StoreMode({ list, onClose })` : mode collecte plein écran (`Modal fullScreen`), sans les éléments déjà en stock (`stockCovered`) : en-tête (nom, reste à acheter, « Quitter le mode collecte ») collé en haut pendant que la liste défile (`StickyTop`), sections des livraisons (avec « Réceptionnée »), puis par magasin et arbre de catégories (`shoppingRows` + `visibleRows`), lignes touchables entières avec un `StateButton` « Acheté » (`BOUGHT_STATES`, taille `xl`) en tête, un tap sur le bouton ou la ligne bascule, section « Acheté » ; propose le stock après achat (`useStockProposal`). Utilisé par `ShoppingListPage`.
- Internes : `HeadingProps`, `Heading(props)` (titre repliable avec badge du reste à acheter, vert à 0), `toggle(key)`, `row(item, depth)`, `categories(storeKey, storeItems)`.

### `components/OrderPanel.tsx`

- `OrderPanel({ listId })` : panneau « Commande à distance » ; relit la liste à chaque changement et affiche `OrderFields`. Utilisé par `ShoppingListPage`.
- Internes :
  - `OrderFields({ list })` : interrupteur, lieu de livraison (`AddressInput`, enregistré au choix d'une adresse proposée ou au texte vidé), liste des livraisons (réception par le bouton d'état commun `StateButton` avec `DELIVERY_RECEIVED_STATES`, modification, suppression confirmée) ;
  - `DeliveryForm({ list, delivery?, onDone })` : formulaire d'une nouvelle livraison (« Ajouter », `createDelivery`) ou panneau d'une livraison existante enregistré champ par champ (`useFieldSave` : libellé et suivi en les quittant, le lieu par `useLocationDraft` — choisi, vidé ou quitté —, le reste dès qu'il change ; `SaveStatus` ; `updateDelivery` avec les champs changés seulement), la livraison et la liste du cache suivies (`useShoppingLists`) ; schéma `shoppingDeliverySchema` ; ses dates sont liées à `windowFrom` / `windowTo` par `formRange`. Internes : `DeliveryValues`, `ON_BLUR`, `deliveryValues(list, delivery?)`.

### `components/ShoppingSettings.tsx`

- `ShoppingSettings()` : paramètres des achats : `ShoppingCategories`, `SettingsList` des magasins, `ShoppingUnits`, `SettingsList` des modes de conservation, puis en dernier les `ColumnDefaults` des tableaux `shopping-products` (« Produits »), `shopping-lists` (« Listes ») et `shopping-list` (« Une liste »). Interne : `NO_PRODUCTS`. Utilisé par `ShoppingPageSettings` et l’onglet « Achats » des paramètres d’un projet.
- `ShoppingPageSettings()` : `ShoppingSettings` dans la barre latérale (`PageSettings` « Paramètres des achats »). Utilisé par `ShoppingPage` et `ShoppingListPage`.

### `components/ShoppingCategories.tsx`

- `ShoppingCategories()` : `SettingsList` en arbre des catégories (glisser-déposer → `moveCategory`, suppression → `deleteCategory`) ; usage de chaque catégorie partout (`useCategoryUsage`). Utilisé par `ShoppingSettings`, `features/sheets/components/SheetsSettings.tsx` et `StockSettings` (`features/stock/pages/StockPage.tsx`). (partagé)

### `components/ShoppingUnits.tsx`

- `ShoppingUnits()` : `SettingsList` « Unités » (`useUnitItems`), usage de chaque unité partout (`useUnitUsage` : produits, éléments des listes d’achats, des fiches et des listes à cocher). Utilisé par `ShoppingSettings`, `SheetsSettings` et `StockSettings`. Garde eslint : une `SettingsList` titrée « Unités » ailleurs est refusée. (partagé)

### `components/TaskShopping.tsx`

- `TaskShopping({ task })` : section « Achats » du panneau d'une tâche : ses listes non archivées (`ShoppingListLinks`), « Nouvelle liste » (avec la tâche), « Rattacher une liste existante » (listes ouvertes non rattachées). Rien de modifiable pour une tâche archivée. Utilisé par `features/tasks/components/TaskPanel.tsx`.

### `components/ShoppingListLinks.tsx`

- `ShoppingListLinks({ lists })` : listes d'achats d'un élément en lecture : chacune un lien vers sa liste, sa progression (`ShoppingProgressBadge`) et son total (`shoppingTotal`). Utilisé par `TaskShopping` et l'aperçu de l'agenda (`usePreviewResources`).

### `components/ShoppingProgressBadge.tsx`

- `ShoppingProgressBadge({ items })` : badge « achetés/requis » (`ProgressBadge`, gris, montré même à « 0/0 » ; infobulle « 3 achetées sur 5 requises » ; `shoppingProgress`, `items` de type `ProgressItem`), vert quand tout est acheté. Utilisé par `ShoppingPage` et `ShoppingListLinks`.

### `components/Shopping.module.css`

Classes : `.table` (tables d'achats), `.itemRow` (ligne ; barrée quand `data-done`), `.storeList`, `.storeHeading`, `.storeRow`, `.storeName`, `.nowrap` (mode collecte, et `.storeRow` pour les résultats de `EntryPicker`).

## hooks

### `hooks/use-settings-items.tsx`

Définitions des listes de paramètres (liste + formulaire + création depuis un select, `SettingsItemKind`).

| Export                       | Rôle                                                                                                                   | Utilisé par                                   |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `useStoreItems()`            | Magasins (`SHOPPING_STORE`, `labelFormSchema`), avec `remove`.                                                         | `ShoppingSettings`, `ShoppingForm`            |
| `useStorageItems()`          | Modes de conservation (`SHOPPING_STORAGE`), avec `remove`.                                                             | `ShoppingSettings`, `ShoppingForm`            |
| `useUnitItems()`             | Unités (`SHOPPING_UNIT`, `shoppingUnitSchema` : libellé et image, sans couleur), avec `remove`.                         | `ShoppingUnits`, `UnitField`                  |
| `useShoppingCategoryItems()` | Catégories (`SHOPPING_CATEGORY`, `shoppingCategorySchema` : libellé, couleur, image, parent). | `ShoppingCategories`, `ShoppingCategoryField` |

Interne : `WithRemove`.

### `hooks/use-shopping-columns.tsx`

Colonnes des tableaux des achats, chacune lue par son tableau et par `ShoppingSettings` (colonnes des nouvelles vues).

| Export | Rôle |
| --- | --- |
| `useShoppingListColumns(lists)` | Colonnes de la table des listes (`shopping-lists`) : liste, tâches, projet, état (`stateColumn` : « En cours » bleu, « Clôturée » gris ; interne `LIST_STATES`), achats, restant, produits, total estimé, créée le, clôturée le, payée, catégories, magasins, libellés des produits, commentaires. |
| `listSheets(items)` | Fiches d'origine des éléments d'une liste, chacune une fois (celles supprimées depuis laissées de côté : elles ne se retirent plus). Utilisé aussi par `ShoppingListPage` (`SheetPicker`). La colonne « Fiches » filtre par `sourcesFilter` (`features/sheets/lib/sheet-sources.ts`). |
| `useShoppingItemColumns(list)` | Colonnes des éléments d'une liste (`shopping-list`) : `itemColumns` (« Quantité » devenue « À acheter », hors lot, suivie de « Quantité voulue » : `WANTED_COLUMN`, interne) + `optionalColumn` + « Acheté », « En stock », « Livraison » (masquée hors commande à distance), « Fiches », commentaires ; sans liste (paramètres) : sans livraisons, fiches ni commentaires. |
| `useProductColumns(products)` | Colonnes des produits (`shopping-products`) : `itemColumns` + commentaires, « Dernier achat », « Renouvellement » (`stateColumn` sur `RENEWAL_STATES`), « Seuil de stock » (nombre, masquée), « Manque », « Suivi en stock », « Consommable », « Ajout auto au stock », « Emplacement en stock ». |
| `RENEWAL_STATES` | États du renouvellement (`ColumnState`) : « À renouveler régulièrement » en bleu (`info`), « Occasionnel » en gris ; colonne et cellule `ChipChoiceCell`. Utilisé par `ShoppingProducts`. |
| `MISSING_STATES`, `BOUGHT_STATES`, `STOCK_TRACKED_STATES`, `AUTO_STOCK_STATES` | États des boutons d'état (`YesNoStates`) : « Manque » / « Pourvu » (chariot blanc sur fond bleu, `ShoppingCartIcon` en `badge` / carré gris vide), « Acheté » / « À acheter », « Suivi en stock » / « Non suivi en stock », « Ajouté au stock une fois acheté » / « Pas ajouté au stock », avec ce que fait un clic ; aussi les icônes et noms de leurs colonnes (`booleanColumn({ states })`). Utilisé par `ShoppingProducts`, `ShoppingListPage`, `StoreMode` ; `MISSING_STATES` aussi par `useStockColumns` (colonne « Manque » du stock). |

Internes : `ListEnv`, `projectsOf(list, context)`, `listColumns(env)`.

## lib

### `lib/shopping-format.ts`

Fonctions de mise en forme et de calcul des produits et éléments. (partagé)

| Export                                              | Rôle                                                                                                                                                                                              | Utilisé par                                                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `taskShoppingLists(lists, taskId)` | Listes d’achats d’une tâche, archivées masquées : « Achats » de `TaskShopping` et compte de « Ressources » du panneau de la tâche. |
| `unitOptions(units, current?)` | Unités proposées (`{ value: id, label }`), les archivées à part, l'actuelle gardée même archivée. | `UnitField`, `UnitCell` |
| `ShoppingFields` (interface)                        | Champs communs d'un produit et d'un élément tels qu'affichés.                                                                                                                                     | `ShoppingTable`, `shopping-columns`                         |
| `offeredProducts(data, keep?)` | Produits proposés à l’ajout dans une liste ou une fiche, ou au choix d’un élément : non archivés, et celui déjà choisi. `ProductPicker`, `SheetProductsForm`, `SheetPage`. |
| `leftToBuy(items)`                                  | Éléments non achetés, non facultatifs et non couverts par le stock (`stockCovered`).                                                                                                                                                          | `ShoppingPage`, `LifeCards` (accueil)                       |
| `shoppingProgress(items)`, `ProgressItem` (type)    | `{ bought, total }` des éléments requis (ni facultatifs, ni couverts par le stock) ; `ProgressItem` : ce qu'il lit d'un élément.                                                                                                                                                          | `ShoppingProgressBadge`, `ShoppingPage`, `ShoppingListPage` |
| `blankInput(label, place)`                          | Saisie d'un nouveau produit ou élément avec seulement un libellé, dans un groupe : les champs communs (un produit y ajoute `quantity: null`, un élément a `wanted` vide par défaut). | `ShoppingProducts`, `ShoppingListPage`, `StockAddForm`      |
| `ShoppingRowPatch` (type) | Champs d'un produit ou d'un élément changés dans le tableau commun : ceux d'un élément (`wanted` compris) et la `quantity` d'un produit. | `ShoppingTable` |
| `stockLossText(products, stock)`                    | Ce que la suppression de produits retire du stock, dans sa confirmation (`stock` : quantités en stock et produits ayant un historique, `useProductStockState`) : un produit, ses lots avec sa quantité en stock et l’historique de son stock ; plusieurs, combien ont du stock ou un historique ; rien pour un produit ni suivi, ni en stock, ni avec un historique. | `DeleteProductsDialog` |
| `ShoppingGrouping` (type)                           | `'category' \| 'store' \| 'storage' \| 'people'`.                                                                                                                                                 | tables, exports                                             |
| `groupingOfColumn(columnId)` | Regroupement d'achats d'une vue groupée par « Catégorie », « Magasin », « Conservation » ou « Bénéficiaires » (`category`, `store`, `storage`, `people`) ; `null` pour une autre colonne ou aucune. | `ShoppingTable`, `ShoppingListPage` (exports) |
| `NO_GROUP_NAME`                                     | Nom du groupe « sans » de chaque regroupement.                                                                                                                                                    | `shopping-columns` (`groupNoneLabel`), `shoppingRows`                             |
| `rowPeopleKeys(row)`                                | Clés de personnes (`m:id`, `r:id`) d'une ligne.                                                                                                                                                   | cellules, colonnes, `PeopleField`, `StockTable`             |
| `rowPeopleOf(keys)`                                 | `{ memberIds, relationIds }` à partir de clés.                                                                                                                                                    | `PeopleCell`, `PeopleField`, `StockTable`                   |
| `groupsOfRow(row, grouping)`                        | Groupes d'une ligne (plusieurs pour les personnes).                                                                                                                                               | `shoppingRows`                                             |
| `moveToGroup(row, grouping, from, to)`              | Champs changés quand une ligne passe d'un groupe à un autre (null si rien).                                                                                                                       | `ShoppingTable`                                             |
| `placeInGroup(grouping, groupId)`                   | Champs d'une ligne ajoutée dans un groupe.                                                                                                                                                        | `ShoppingTable`                                             |
| `ShoppingRow<T>` (type)                             | Ligne d'un rendu groupé : titre de groupe ou produit / élément.                                                                                                                                   | `export.ts`, `StoreMode`                                    |
| `NO_GROUP`                                          | Clé du groupe « sans » dans les groupes repliés (`'none'`).                                                                                                                                       | `StoreMode`                                                 |
| `shoppingRows(items, grouping, labels)` | Lignes groupées (arbre des catégories, ou magasins, modes, personnes ; groupes sans ligne retirés ; le groupe « sans » à la fin).                                                                                              | `ListActions` (exports), `StoreMode`       |
| `visibleRows(rows, collapsed)`                      | Lignes restantes une fois des groupes repliés.                                                                                                                                                    | `StoreMode`                                                 |
| `taskChoices(context)`                              | Tâches ouvertes non archivées et leur libellé (interne en pratique).                                                                                                                              | `taskOptions`                                               |
| `taskOptions(context, chosen)`                      | Options des tâches d'une liste (ouvertes + déjà choisies).                                                                                                                                        | `ListsPanel`, `ListForm`, `NewListForm`                     |
| `listTasks(list, context)`                          | Tâches d'une liste connues du contexte.                                                                                                                                                           | `ShoppingPage`, `ShoppingListPage`                          |
| `listClosed(list, context)`                         | Liste close (à la main, ou toutes ses tâches fermées, d'après le contexte à jour).                                                                                                                | `ShoppingPage`, `ShoppingListPage`, `ListActions`           |
| `listsOfProjects(lists, context, projectIds)`       | Listes dont une tâche appartient à ces projets.                                                                                                                                                   | `ListsPanel`                                                |
| `sheetSourceText(source, unit?)` | « Crêpes · 2 kg » : fiche d'origine et ce qu'elle demande (`needed`, avant le stock ; sinon sa part), dans l'unité de l'élément. | `ShoppingTable`, `ShoppingForm` |
| `sheetsAddedMessage(done, { added, covered })` | Toast une fois des fiches ajoutées à une liste d'achats : « Fiche ajoutée. », ou, quand le stock en couvre une part, « Fiche ajoutée : 2 éléments ajoutés, 3 déjà en stock. ». | `ShoppingListPage` (`SheetPicker`), `NewListForm` |
| `stockCovered(item)` | Élément couvert par le stock (`covered` de l'API, `coveredByStock`), pas acheté : ligne grisée avec « déjà en stock », « Acheté » désactivé, hors de ce qui reste à acheter. | `ShoppingListPage`, `StoreMode`, `leftToBuy`, `shoppingProgress` |
| `STOCK_LACK_NOTE` | « Un produit suivi en stock n’ajoute que ce qui manque au stock. », dit où les fiches d'une liste d'achats se choisissent. | `ShoppingListPage` (`SheetPicker`), `NewListForm` |

Interne : `ShoppingGroupLabels`.

### `lib/shopping-columns.ts`

- `itemColumns<T>(names, extra?)` : colonnes communes des produits et éléments (libellé, catégorie, magasin, quantité, unité, prix, conservation, date, bénéficiaires, lien), toutes affichées ; « Catégorie » (arbre), « Magasin », « Conservation » (`groupValue` : le mode d'un périssable) et « Bénéficiaires » se groupent avec leurs groupes dans l'ordre des paramètres (`groupTree`) et leur groupe « sans » (`groupNoneLabel` = `NO_GROUP_NAME`). Utilisé par `ShoppingProducts`, `ShoppingListPage`, `StockTable` (« Modifier le produit »).
- `optionalColumn<T>()` : colonne oui / non « Facultatif » (`booleanColumn`, « Facultatif » / « Obligatoire », `NEUTRAL_YES_WARNING_NO_ICONS`). Utilisé par `ShoppingListPage`, `SheetPage`.
- `OPTIONAL_STATES` : états de « Facultatif » (colonne et bouton d'état) : « Facultatif » / « Obligatoire », coche bleue / triangle orange, « Marquer comme facultatif » / « Marquer comme obligatoire ». Utilisé par `ShoppingTable`, `SheetPage`.
- `sheetShoppingColumns<T>(names)` : colonnes magasin, conservation, bénéficiaires, lien pour les éléments de fiches. Utilisé par `SheetPage`.
- Internes : `ItemNames`, `SHEET_SHOPPING_COLUMNS`, `flatGroups(items)` (groupes des magasins, modes), `peopleGroups(names)` (membres puis relations, par clé de personne).

### `lib/product-columns.ts`

Colonnes de produits partagées par achats, stock, fiches et listes à cocher. (partagé)

| Export                                 | Rôle                                                                  | Utilisé par                                                                |
| -------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `quantityColumn(options?)`             | « Quantité », numérique.                                              | `itemColumns`, `useStockColumns`, `SheetPage`, `ChecklistPanel`            |
| `unitColumn(units, options?)` | « Unité » : son libellé ; filtre et groupes par unité (son identifiant, l'ordre des paramètres, « Sans unité »). | idem |
| `categoryColumn(categories, options?)` | « Catégorie » : chemin complet, filtre en arbre (archivées marquées), groupée en arbre (`groupTree` : `categoryGroups`, couleur héritée), « Sans catégorie ». | idem                                                                       |
| `consumableColumn(options?)`           | « Consommable », colonne oui / non (`booleanColumn`, « Consommable » / « Permanent »). | `useStockColumns`, `useSheetItemColumns`, `useChecklistColumns`, `useProductColumns` |
| `CONSUMABLE_STATES`                    | États de « Consommable » (colonne et bouton d'état) : « Consommable » / « Permanent », « Marquer comme consommable » / « Marquer comme permanent ». | `ShoppingProducts`, `SheetPage`, `ChecklistPanel` |
| `noteColumn(options?)`                 | « Description » (note).                                               | `StockPage`, `StockTable`, `MovementsTable`, `SheetPage`, `ChecklistPanel` |

Interne : `ColumnOptions<T>`.

### `lib/conservation.ts`

Clés de conservation (filtres, regroupement, cellule). (partagé)

- `Conservation` (interface) : `{ perishable, storageId }`.
- `NOT_PERISHABLE` (`'no'`), `PERISHABLE` (`'yes'`).
- `conservationKey(item)` : clé d'une ligne (non périssable, périssable sans mode, ou id du mode). Utilisé par `ConservationCell`, `itemColumns`.
- `conservationOf(key)` : inverse. Utilisé par `ConservationCell`, `features/sheets/lib/sheet-format.ts`.
- `Kept` (interface) : `{ storageId, expiresAt }`.
- `conservationPatch(changes, kept)` : patch d'un produit ou d'un élément depuis ses champs changés : recoché « périssable », le mode et la date qu'il avait (`kept`) partent avec lui (écrits ensemble ; décoché, l'API les avait vidés).
- `conservationKeeper(start)` : patchs successifs d'un produit ou d'un élément enregistré champ par champ : décoché « périssable », retient son mode et sa date tels qu'enregistrés (la réponse les vide ensuite dans le formulaire), et les renvoie quand il est recoché (`conservationPatch`). Testés sans navigateur (décocher, attendre la réponse, recocher). Utilisé par `ShoppingForm`.

### `lib/export.ts`

- `shoppingTotal(items)` : total estimé (éléments sans prix ignorés, `shoppingCost`). Utilisé par `ShoppingPage`, `ShoppingListPage`, `TaskShopping`.
- `shoppingText(list, rows, people)` : liste en texte (« Copier en texte »). Utilisé par `ListActions`.
- `shoppingPdfTable(list, tableRows, people)` : la liste telle que le PDF la montre (`PdfTable` de `lib/pdf-table`) : catégories en arbre, « Acheté », produit, quantité, bénéficiaires, note, prix estimé ; total estimé en sous-titre. Envoyée par `downloadShoppingPdf`.
- Interne : `peopleText(item, people)` (noms des bénéficiaires d'un élément).

### `lib/delivery-format.ts`

- `DELIVERY_RECEIVED_STATES` : états du bouton d'état « Réceptionnée » d'une livraison : « Réceptionnée » (rond vert coché) / « À réceptionner » (rond gris vide), infobulles « Marquer comme réceptionnée (ses éléments achetés) » / « Marquer comme pas encore réceptionnée ». Utilisé par `OrderPanel`.
- `deliveryWindow(delivery)` : « du 12 au 14 nov. », « le 12 nov. », ou rien. Utilisé par `OrderPanel`, `StoreMode`, `deliveryLabel`.
- `deliveryLabel(deliveries, id)` : nom d'une livraison d'une liste (son libellé, sinon « Retrait » / « Livraison » et quand elle est attendue ; rien sans livraison). Utilisé par `ShoppingListPage` et `useShoppingItemColumns`.

### `lib/touched-keys.ts`

Requêtes que recharge une modification, en plus de l'élément écrit depuis la réponse (logique pure, testée sans navigateur ; clés de `api/query-keys`).

- `itemTouchedKeys(input)` : un élément d'une liste : sa date ou « périssable », les produits (la date de son produit, celle de son dernier achat) ; son unité ou sa quantité voulue, les listes (les quantités à acheter de son produit, lues, changent) ; les autres champs, rien. Utilisé par `useShoppingMutations` (`updateItem`).
- `listTouchedKeys({ label?, taskIds? })` : une liste : ses tâches, les listes (celles de chaque tâche) ; son libellé, rien. Utilisé par `useShoppingMutations` (`updateList`).
- `deliveryTouchedKeys(input)` : une livraison : les éléments qu'elle apporte, les listes (leurs éléments montrent leur livraison) ; les autres champs, rien. Utilisé par `useStockMutations` (`updateDelivery`).

## `components/`

### `components/open-new-list.tsx`

- `openNewList({ missing?, sheetIds?, taskIds?, projectIds? })` : ouvre « Nouvelle liste » dans le panneau latéral (`panelId: 'new-shopping-list'`), avec « Reprendre les produits en manque » coché si `missing` (non par défaut). Utilisé par `ListsPanel`, `ShoppingProducts`, `TaskShopping`, `features/tasks/components/extra-cells.tsx`.

### `components/open-shopping-form.tsx`

- `openShoppingForm(target, readOnly?)` : ouvre `ShoppingForm` avec le bon titre (« Nouveau produit », « Modifier le produit », « Autre élément », « Modifier l'élément », « Élément » quand `readOnly` : liste close ou archivée ; le panneau suit sa liste). Utilisé par `ShoppingProducts`, `ShoppingListPage`, `StockTable` (« Modifier le produit »).

## `hooks/`

### `hooks/use-people.ts`

| Export                                              | Rôle                                                                                                                                                                                              | Utilisé par                                                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `usePeople()`                                       | Personnes possibles (tout contributeur, toute relation ; relation liée à un contributeur proposée comme lui) : `members`, `relations`, `byKey`, `options`, `optionsFor(relationIds)`, `archived`. | tables et formulaires des achats, `StockTable`, `SheetPage` |

