# Code web : achats

Référence de chaque fichier de `apps/web/src/features/shopping/` : requêtes et mutations, pages, composants, hooks et fonctions, avec leur rôle et où ils servent. Les fonctionnalités sont décrites dans [Achats](../../../features/supplies/shopping.md), les règles de l'API dans [Règles des achats](../../../business-rules/supplies/shopping.md). Le stock utilise aussi [Code web : inventaire](stock.md).

Plusieurs briques de ce dossier sont partagées avec les listes (`features/lists`), le stock (`features/stock`), les tâches et l'accueil : elles sont signalées « (partagé) ».

## api

### `api/index.ts`

Requêtes GraphQL et mutations TanStack Query de la fonctionnalité.

Types (déduits des requêtes générées) :

| Export                                                                                                        | Rôle                                                                                            |
| ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `ShoppingCategory`, `ShoppingStore`, `ShoppingStorage`, `ShoppingUnit`, `ShoppingProduct` | Lignes de `ShoppingDataQuery` (paramètres, produits) ; ses catégories, `shoppingCategories`, alias de la requête commune `categories`, passées par `categoriesShownFor` dans `useShoppingData` (celles non utilisables pour les achats lues comme archivées).                               |
| `ShoppingList`, `ShoppingItem`                                                                                | Une liste de `ShoppingListsQuery` (avec ses éléments et le mouvement qui paie ses éléments sans commande, `entry`, `entryShared`) et un de ses éléments (sa liste, sa commande, sa livraison). |
| `ShoppingOrder`                                                                                               | Une commande de `ShoppingOrdersQuery` (avec ses livraisons et ses éléments). |

Constantes et documents :

- `shoppingKey` (`['shopping']`) : clé de toutes les requêtes des achats ; invalidée par les mutations des achats, du stock (`features/stock/api`) et des listes (`features/lists/api`). `shoppingListsKey` (`[...shoppingKey, 'lists']`) : les listes d’achats, avec leurs éléments. `shoppingOrdersKey` (`[...shoppingKey, 'orders']`) : les commandes, avec leurs éléments et livraisons. Déclarées dans `api/query-keys` (avec `shoppingDataKey`, interne ici). (partagé)
- Fragments : `ShoppingProductFields`, `ShoppingItemFields` : un produit, un élément (avec sa quantité : `quantity` (tapée à la main, sinon calculée), `typedQuantity` (tapée à la main), `computedQuantity` (calculée), puis `shoppingListId`, `orderId`, `deliveryId`, sa réception : `missingFromDelivery`, `replacementId`, et son retour : `returnedAt`, `returnedQuantity`, `refundEntryId`, `refundEntry`), tels que les requêtes les lisent et que leurs modifications les rendent.
- `ShoppingDataDocument` (interne) : `query ShoppingData` — catégories, modes, unités, magasins, produits (avec renouvellement, seuil de stock et réglages de stock).
- `ShoppingListsDocument` (interne) : `query ShoppingLists($taskId)` — listes et leurs éléments (avec `listSources`).
- Documents de mutations (internes) : `CreateUnit`, `UpdateUnit`, `DeleteUnit`, `CreateStorage`, `UpdateStorage`, `DeleteStorage`, `DuplicateItem`, `CreateStore`, `UpdateStore`, `DeleteStore`, `CreateProduct`, `UpdateProduct`, `SetProductsMissing`, `DeleteProduct`, `CreateShoppingList`, `UpdateShoppingList`, `SetShoppingListClosed`, `DuplicateShoppingList`, `DeleteShoppingList`, `AttachEntry` (`attachShoppingListEntry`), `AddItem`, `AddProducts`, `UpdateItem`, `SetItemPurchased`, `SaveItemAsProduct`, `DeleteItem`.

Hooks :

- `useShoppingData()` : requête `shoppingDataKey` (`[...shoppingKey, 'data']`). Utilisé partout dans les achats, le stock, les listes (`ListPage`, `ChecklistPanel`, `ListsSettings`), l'accueil (`LifeCards`). (partagé)
- `useUnitUsage()` : requête `shoppingUnitUsageKey` (`shoppingUnitUsage`) : nombre d’éléments dans chaque unité, partout (produits, listes d’achats, stock, listes, listes à cocher), en `Map` par id d’unité. Utilisé par `ShoppingUnits`.
- `useCategoryUsage()` : requête `shoppingCategoryUsageKey` (`shoppingCategoryUsage`) : nombre de lignes dans chaque catégorie, partout, en `Map` par id de catégorie (interne `usageMap`, commun aux deux). Utilisé par `ShoppingCategories`.
- `useShoppingLists(taskId = null)` : requête `[...shoppingListsKey, taskId]`, toutes les listes d’achats ou celles d'une tâche. Utilisé aussi par les tâches (`TaskBoard`, `use-task-columns`), les listes et l'accueil. (partagé)
- `useShoppingMutations()` : objet de mutations (toutes invalident `shoppingKey`, sauf `updateProduct`, `updateShoppingList` et `updateItem` : les champs changés seulement, l'élément rendu écrit dans le cache, rechargé ce que ces champs changent) :
  - unités : `createUnit`, `updateUnit`, `deleteUnit` ;
  - modes : `createStorage`, `updateStorage`, `deleteStorage` ;
  - magasins : `createStore`, `updateStore`, `deleteStore` ;
  - produits : `createProduct` (renouvelé régulièrement et sans seuil par défaut, interne `productVariables` ; `stock` facultatif : ses réglages de stock, sinon non suivi, consommable, sans ajout auto ni emplacement), `updateProduct` (les champs changés, optimiste ; le produit rendu écrit dans les données ; son unité changée, l’usage des unités et les listes rechargés : leurs éléments de ce produit sont à acheter dans son unité ; son libellé ou son unité, les lots bientôt périmés, `expiringLotsKey` ; le reste, rien : les listes gardent leur copie), `setMissing` (optimiste), `deleteProduct` (invalide aussi `stockKey` : ses lots partent avec lui) ;
  - listes d’achats : `createShoppingList` (`{ label, taskIds, missing, listIds, projectId?, draft? }` : les produits en manque et / ou des listes ; `draft` : créée en brouillon), `updateShoppingList` (`{ id, label?, taskIds?, projectId?, routineOccurrences? }` : ceux donnés seulement ; la liste d’achats rendue fusionnée dans les listes d’achats, `writeInLists` avec `merged`, `shoppingListTouchedKeys`), `setClosed`, `duplicateShoppingList`, `deleteShoppingList`, `attachEntry({ id, entryId })` (le mouvement qui paie ses éléments sans commande ; invalide aussi `treasuryKey`) ;
  - éléments : `addItem({ target, input })`, `addProducts({ target, productIds })` (à une liste ou à une commande, `ItemTarget` de `@ordo/shared` ; rend les éléments ajoutés ou mis dans la commande, leur nombre dit par le toast), `updateItem` (les champs changés, optimiste : une quantité tapée à la main montrée aussitôt, vidée la quantité calculée (`computedQuantity`), la quantité venue de la réponse ; l'élément rendu écrit dans les listes et les commandes, `itemTouchedKeys`), `duplicateItem`, `setPurchased` (optimiste), `saveAsProduct` (élément qui n’est pas un produit ajouté aux produits), `deleteItem`.
    Utilisé aussi par `features/tasks/components/extra-cells.tsx`.

`targetVariables(target)` (exportée) : variables `shoppingListId` / `orderId` d'une requête sur une liste d’achats ou une commande (`ItemTarget`, l'autre à null). Utilisé par `addItem`, `addProducts` et `features/lists/api` (`addToShoppingList`, `removeFromShoppingList`).

`patchShoppingLists(queryClient, change)` (exportée) : change chaque liste des requêtes des listes en cache (`shoppingListsKey`). Utilisé par `patchItem`. `patchOrders(queryClient, change)` (exportée) : de même pour les commandes (`shoppingOrdersKey`). Utilisé par `patchItem` et `useOrderMutations` (`updateDelivery`).

Fonctions internes : `useShoppingMutation` (mutation qui invalide `shoppingKey`), `useOptimisticMutation` (mutation avec patch optimiste du cache, remis en cas d'échec), `patchItem` (change un élément dans les listes et les commandes en cache), `patchProducts` (change des produits dans le cache des données), `cached` (champs donnés d'une saisie tels que mis en cache : textes vides → null, non périssable sans mode ni date), `itemVariables` / `productVariables` (variables GraphQL, bénéficiaires toujours fournis).

### `api/orders.ts`

Requête et mutations des commandes et de leurs livraisons.

- `ShoppingDelivery` (type) : une livraison d'une commande, telle que le cache la tient.
- Fragments : `ShoppingPaidEntryFields` (le mouvement qui paie une liste ou une commande : id, jour, libellé, montant ; lu par les listes et les commandes), `ShoppingOrderFields` (une commande : son nom `label`, sa liste, son magasin, son jour, son numéro, son lien, son mouvement, `entryShared`, `archived`), `ShoppingDeliveryFields` (une livraison, avec sa commande `orderId` et sa période en instants).
- `useShoppingOrders()` : requête `shoppingOrdersKey`, toutes les commandes (les plus récentes d'abord) avec leurs livraisons et leurs éléments ; celles d'une liste en sont lues. Utilisé par `OrdersTable`, `ShoppingOrderPage`, `ShoppingListPage`, `OrderForm`, `DeliveryForm`, `DeliveryPanel`, `ShoppingListsPanel`.
- `useExpectedDeliveries(range, { includeArchived?, receivedInPeriod?, enabled? })` : requête `expectedDeliveries` (clé `[...expectedDeliveriesKey, from, to, includeArchived, receivedInPeriod]`, sous `shoppingKey` : relue par les écritures des achats qui invalident `shoppingKey`, et par celles enregistrées champ par champ qui changent ce qu'elle montre : `orderTouchedKeys`, `shoppingListTouchedKeys`, `itemTouchedKeys`), les livraisons dont la période touche les jours, lues par le serveur comme les évènements et les routines (règles : [Livraisons d'une période](../../../business-rules/supplies/shopping.md#livraisons-dune-période)), la période d'avant gardée pendant le chargement de la suivante (`keepPreviousData`) ; `range` nul : pas lue. `ExpectedDelivery` (type) : une livraison (`ShoppingDeliveryFields`) avec `archived` (sa commande archivée, seule ou par sa liste), sa commande (`order` : `id`, `label`, `url`) et ses éléments (`items`, `ShoppingItemFields`). `ExpectedDeliveriesOptions` (type). Utilisé par `CalendarPage` et `useMyDay`.
- `useOrderMutations()` : `setOrderList({ id, shoppingListId, positions? })` (la commande rattachée à une liste, déplacée, détachée avec `null`, ses éléments aux places `positions` pour une annulation ; rend `{ orderId, positions }`, les places d’avant ; recharge les achats et les livraisons de l’agenda), `createOrder({ shoppingListId, input })`, `updateOrder({ id, input })` (les champs changés ; la commande rendue fusionnée dans les commandes, `writeInLists` avec `merged`, `orderTouchedKeys`), `deleteOrder`, `attachEntry({ id, entryId })` (invalide aussi `treasuryKey`), `createDelivery({ orderId, input })`, `updateDelivery({ id, input })` (les champs changés, la livraison rendue écrite dans sa commande, `patchOrders`, `orderTouchedKeys`), `deleteDelivery`, `setDeliveryReceived` (invalide aussi `stockKey`). Les autres invalident `shoppingKey`. Utilisé par `OrderForm`, `OrderActions`, `OrderDeliveries`, `DeliveryForm`, `ShoppingItemsTable`, `ShoppingOrderPage`, `StoreMode`.
- `useReceptionMutations()` : réception et retour d'un élément, un champ à la fois : `setMissing({ id, missing })` (« Manquant »), `updatePurchase({ id, input })` (la quantité achetée ou le produit reçu à la place, `ShoppingPurchasePatch`), `setReturn({ id, input })` (le retour, ou les champs changés de lui : quantité, remboursement, `ShoppingReturnPatch`), `cancelReturn({ id })` ; chacune invalide `shoppingKey` et `stockKey`. Utilisé par `ShoppingItemsTable` et `ReturnForm`.
- Interne : `useOrderMutation(fn, also?)`.

### `api/export.ts`

- `downloadShoppingPdf(list, tableRows, people)` : PDF de la liste construit par l'API (`postTablePdf` de `shoppingPdfTable`). Utilisé par `ListActions`.

## pages

### `pages/ShoppingPage.tsx`

- `ShoppingPage()` : page `/shopping` (route dans `app/router.tsx`) : `PageHeader`, `ShoppingPageSettings`, onglets `lists` (« Listes d’achats », `ShoppingListsPanel` de `components/ShoppingListsPanel.tsx`, par défaut) et `orders` (« Commandes », `OrdersTable`) via `usePageTab(SHOPPING_TABS, 'lists', SHOPPING_MOVED_TABS)` ; l’ancien onglet `products` mène à l’onglet « Produits » de l’inventaire (`/stock?tab=products`, `MovedTab` à `path`).
- Internes : `SHOPPING_TABS`, `SHOPPING_MOVED_TABS`.

### `pages/ShoppingListPage.tsx`

- `ShoppingListPage()` : page `/shopping/:id`. En-tête `DetailHeader` (bouton d’état « Brouillon » / « Active », `DraftButton` ; tâches, le mouvement qui paie ses éléments sans commande `PaidEntry`, progression), le tableau des éléments `ShoppingItemsTable` (vue `shopping-list`, ses commandes et leurs livraisons pour les colonnes « Commande » et « Livraison », « Mode collecte » → `StoreMode` avec les livraisons de ses commandes (désactivé sur un brouillon : « Liste d’achats en brouillon : rendez-la active pour l’acheter, la commander ou la payer. »), `ShoppingListActionsMenu`), le total estimé, la section « Commandes » (`OrdersTable` de la liste), les commentaires. « Retirer de la liste », confirmé, le même sur une ligne et sur une sélection : interne `removeFromList(rows, clear?)` (`removeItemsAction`). Page `ShoppingDetail`. Gère les états chargement (`TableSkeleton`), introuvable (`DetailNotFound`), clos / archivé (lecture seule).

### `pages/ShoppingOrderPage.tsx`

- `ShoppingOrderPage()` : page `/shopping/orders/:id` (`shoppingOrderPath`). En-tête `DetailHeader` (son nom, badge de son magasin, son jour et numéro, son lien, sa liste d’achats, son mouvement `PaidEntry`, sa progression ; `OrderActionsMenu`), ses éléments dans `ShoppingItemsTable` (vue `shopping-order`, ajout à la commande `{ orderId }`, produits et listes), Page `ShoppingDetail`. « Retirer de la commande » (interne `removeAction`, `removeItemsAction` : d'une commande d'une liste d’achats, la commande enregistrée sans eux, `updateOrder` ; sans liste d’achats, l'élément supprimé), ses livraisons (`OrderDeliveries`). Lecture seule quand elle est archivée (sans liste d’achats) ou sa liste d’achats ; ses éléments aussi quand sa liste d’achats est close ; « Ajouter des produits » propose les produits de la liste d’achats hors d'elle (`elsewhere`). Introuvable : `DetailNotFound`, retour « Commandes » (`SHOPPING_ORDERS_PATH`).

## components

### `components/ShoppingListsPanel.tsx`

- `ShoppingListsPanel({ projectId?, projectIds?, createProjectId? })` : table des listes (`DataTable`, `useDataView` clé `shopping-lists`), vues `LIST_VIEWS`, cellules modifiables, sur place et pour les listes cochées (libellé `EditableText`, tâches `TasksCell`, projet `EditableSelect` sur `treeSelectProps`, progression `ShoppingProgressBadge`), badge « Payée » / « Partiellement payée » (`paymentOf` du `payment` lu par l'API, `PAYMENT_STATES`), badge « Brouillon » d’un brouillon, menu `ShoppingListActionsMenu`, « Nouvelle liste d’achats » avec « Nouveau brouillon » dans son menu (`newDraftEntry`), actions de sélection (« Mettre en brouillon » / « Rendre active », dupliquer, clôturer / rouvrir, archiver (désactivé avec un brouillon coché), supprimer), interrupteur des archivées. Avec `projectIds`, seules les listes dans ces projets (par l’un de leurs `projectIds` : `shoppingOfProjects`) et les vues du projet ; une nouvelle liste dans `createProjectId` d’avance. Utilisé par `ShoppingPage` et `features/projects/pages/ProjectPage.tsx` (onglet « shopping »).
- Colonnes : `useShoppingListColumns(lists)` (`hooks/use-shopping-columns.tsx`).
- Interne : `LIST_VIEWS` (vues « En cours » / « Clôturées »).

### `components/ShoppingProducts.tsx`

- `ShoppingProducts()` : onglet « Produits » : les produits de l'espace dans `ShoppingTable` (vue `shopping-products`, vues `PRODUCT_VIEWS` groupées par catégorie : « Tous », « Manquants »), colonnes `useProductColumns(products)` ; renouvellement changé sur place (`ChipChoiceCell` sur `RENEWAL_STATES`) et seuil de stock (`EditableNumber`, `shoppingProductSchema.shape.stockThreshold`) par `updateProduct` en lot ; réglages de stock modifiés via `setProductStock` en lot ; bascule `MISSING_TOGGLE` sur chaque produit, à renouveler régulièrement ou occasionnel (`locked` : un produit à renouveler régulièrement qui manque selon son stock, `missingByStock` sur `useProductStockState`, jamais pendant la lecture du stock, montré manquant, bouton désactivé avec `MISSING_BY_STOCK_HINT`, laissé de côté en lot ; un produit occasionnel garde son bouton) ; boutons « Nouveau produit », « Générer une liste (N) » (`openNewShoppingList({ missing: true })`) ; actions de ligne (« Modifier », archiver, « Supprimer ») et de sélection (« Supprimer », archiver) ; « Tout décocher » ; états vides. Utilisé par `StockPage` (onglet « Produits » de l’inventaire).
- Internes : `PRODUCT_VIEWS`, `confirmDelete(product, onConfirm)`, `MISSING_TOGGLE(save, byStock)`, `MISSING_BY_STOCK_HINT`.

### `components/ShoppingTable.tsx`

- `ShoppingTable<T>(props)` : tableau commun des produits et des éléments (sur `DataTable`), groupé seulement par la vue : le regroupement de la vue par « Catégorie », « Magasin », « Conservation » ou « Bénéficiaires » (`groupingOfColumn`) fait des glisser-déposer vers un autre groupe (qui a des lignes) un changement de ce champ (`moveToGroup`) et place la ligne ajoutée dans un groupe (`AddShoppingRow` + `placeInGroup`) ; groupé par une autre colonne ou pas groupé, une ligne lâchée ou ajoutée ne change pas de valeur. Sans tri, la place choisie par glisser-déposer est enregistrée dans la vue (`orderInView` de `DataTable` : `manualOrder`), dans un groupe ou sans regroupement. Cellules modifiables sur place et en lot (`bulkSaver`), bouton d’état en tête (`StateButton` avec les `states` du `toggle`, libellé de cellule `cellLabelOf`), « Facultatif » en bouton d’état (`OPTIONAL_STATES`). Props principales : `items`, `label`, `readOnly`, `rowReadOnly`, `onSave(row, changes)` (les champs changés seulement), `toggle`, `badge`, `extra`, `extraCells`, `actions`, `summary`, `done`, `muted` (ligne grisée sans être barrée : un élément déjà en stock), `toggle.locked` (bouton d'état désactivé, sa raison en bulle : « Déjà en stock »), `add`, `empty` (état vide sans ligne, la ligne d'ajout `add` sous lui), `view`, `selectionActions`, `selectionLabel` ; les catégories du tableau sont toutes celles des paramètres. Utilisé par `ShoppingProducts` et `ShoppingItemsTable`.
- `ShoppingToggle<T>` (interface) : état d'une ligne basculé par son bouton d'état en tête (`id`, `name`, `value`, `states` : `YesNoStates`, `MISSING_STATES` ou `BOUGHT_STATES`, `onChange(rows, on)`, `locked?(row)` : pourquoi l'état d'une ligne ne se change pas, « Déjà en stock », « Manque selon son stock… » : bouton désactivé, ce texte en infobulle). Utilisé par `ShoppingProducts` et `ShoppingItemsTable`.
- Interne : `ShoppingTableProps<T>`, `handleMove(move)`, `cells(item)` (cellules : libellé + note, catégorie, magasin, quantité (un élément de liste d’achats : `QuantityCell`, ce qu'il est à acheter, enregistré comme `typedQuantity` ; en lot, les éléments pas encore achetés seulement), unité, prix, conservation, date, bénéficiaires, lien, facultatif, listes).

### `components/AddShoppingRow.tsx`

- `AddShoppingRow({ label, onCreate, onPick?, place, groupName })` : champ au bout d'un groupe ; nom + Entrée crée une ligne dans le groupe ; si `onPick` est fourni, un menu propose d'abord « Depuis les produits… » ou « Autre élément ». Utilisé par `ShoppingTable`.
- `ShoppingAdd` (interface) : `label`, `onCreate(label, place)`, `onPick?`. Utilisé par `ShoppingTable`.
- Interne : `ShoppingPlace` (champs d'une ligne ajoutée dans un groupe), `AddShoppingRowProps`.

### `components/shopping-cells.tsx`

Cellules modifiables des tables de produits. (partagé avec les listes et le stock)

| Export                                                                            | Rôle                                                                                                 | Utilisé par                                                  |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `UnitCell({ value, label, readOnly?, onSave })`                                   | Choix d'une unité des paramètres, par son identifiant (non archivées, l'actuelle gardée ; `unitOptions`).                                 | `ShoppingTable`, `StockTable`, `ListPage`, `ChecklistPanel` |
| `StoreCell({ value, stores, label, readOnly?, onSave })`                          | Choix d'un magasin ou aucun.                                                                         | `ShoppingTable`, `ListPage`                                 |
| `PeopleCell({ memberIds, relationIds, label, readOnly?, onSave })`                | Multi-choix des bénéficiaires (`usePeople`).                                                         | `ShoppingTable`, `ListPage`                                 |
| `ConservationCell({ perishable, storageId, storages, label, readOnly?, onSave })` | « Non périssable », « Périssable » ou un mode (groupe « Périssable, à conserver »).                  | `ShoppingTable`, `ListPage`                                 |
| `ExpiryCell({ value, label, disabled?, readOnly?, onSave })`                      | Date de péremption, rouge et en gras une fois dépassée (« Date dépassée ») ; rien si non périssable. | `ShoppingTable`                                              |
| `CategoryCell({ value, categories, label, readOnly?, onSave })`                   | Choix d'une catégorie en arbre, avec son avatar.                                                     | `ShoppingTable`, `StockTable`, `ListPage`, `ChecklistPanel` |
| `QuantityCell({ item, label, readOnly?, onSave })`, `QuantityItem` (type) | « Quantité » d'un élément pas encore acheté : ce qu'il est à acheter (`EditableNumber`), la quantité calculée sauf quand une quantité est tapée à la main, marquée alors d'un crayon discret avant le nombre (infobulle `typedQuantityText`) ; vidée, la calculée revient (`onSave(null)`). Classes `quantityCell`, `typedMark` de `Shopping.module.css`. | `ShoppingTable` |
| `TasksCell({ label, items, options, value, onSave, readOnly? })`                  | Tâches d'une liste, multi-sélection (« Aucune tâche »).                                              | `ShoppingPage`                                               |

Interfaces internes : `QuantityCellProps`, `UnitCellProps`, `StoreCellProps`, `PeopleCellProps`, `ConservationCellProps`, `ExpiryCellProps`, `CategoryCellProps`.

### `components/ShoppingForm.tsx`

- `ShoppingForm({ target, onDone })` : formulaire d'un produit (`target.kind === 'product'`, `product?`) ou d'un élément (`kind: 'item'`, `to` : `ItemTarget`, où un nouveau est ajouté, `item?`) : libellé, catégorie (`ShoppingCategoryField`), magasin (`CreatableSelect` + `itemCreator`), « Quantité » (élément : sa quantité tapée à la main, la quantité calculée en indication, `quantityFieldWords` ; acheté : ce qui a été acheté, en lecture seule), unité (`UnitField`), prix, périssable + mode (+ date d'un élément), bénéficiaires (`PeopleField`), lien, description (`FormDescription`, enregistrée en la quittant et dès qu'une case cochée change) ; disposés par `DetailLayout` : en-tête (libellé, `ArchivedBadge` d'un produit archivé, « Enregistré », la ligne « Vient de la liste … » d'un élément venu de listes en `notes`), colonne principale (description, lien, puis `Comments` dans le groupe « Commentaires » d'un produit ou d'un élément existant), côté en `PanelGroup` (`PANEL_GROUPS` : « Classement », « Quantité et prix », « Conservation », « Bénéficiaires », « Stock » pour un produit) ; un produit aussi : « Renouvellement » (`SegmentedControl` dans `LabeledField`, interne `RENEWAL_OPTIONS`), groupe « Stock » (`ProductStockFields` : « Suivi en stock », « Consommable », « Ajout auto au stock », « Emplacement par défaut », puis « Seuil de stock » `QuantityInput`), « Manque » (case, tout produit ; à renouveler régulièrement et manquant selon son stock, `missingByStock` sur `useProductStockState` une fois le stock lu, cochée et désactivée ; suivi en stock, sa quantité en stock dessous). Schéma `shoppingProductSchema` ou `shoppingItemSchema`. Nouveau : formulaire « Ajouter » (`createProduct` avec ses réglages de stock tenus dans le formulaire, interne `NEW_STOCK` / `addItem`, `formCallbacks`). Les réglages de stock d'un produit existant s'enregistrent un par un (`setProductStock`, le réglage changé seulement ; interne `stockOf`). Existant : panneau enregistré champ par champ (`useFieldSave` : libellé, quantité voulue, prix, seuil de stock, lien et description en les quittant, le reste dès qu'il change ; « Enregistré » dans l'en-tête de `DetailLayout` ; `updateProduct` / `updateItem` avec les champs changés seulement, l’élément sans les champs d’un produit, interne `itemInput`, le produit sans la quantité voulue ni la date d'un élément, interne `productInput` ; recoché « périssable », le mode et la date qu'il avait avant d'être décoché avec lui, `conservationKeeper` : exception écrite de la garde eslint du `save`) ; le produit du cache (`useShoppingData`) ou l'élément du cache (sa liste suivie par `useCachedItem` sur les listes ; sans liste, l'élément des commandes) est suivi ; produit archivé ou élément d'une liste close ou archivée (`shoppingListClosed`, aussi ailleurs, le panneau ouvert : ceux du cache) : lecture seule (`readOnly` de `DetailLayout`, commentaires aussi). Garde eslint : ni colonnes, ni `SaveStatus`, ni éditeur markdown écrits à la main. Utilisé par `openShoppingForm`. Élément d'une liste : sa quantité tapée à la main est enregistrée comme `typedQuantity`.
- `ShoppingFormProps` (interface) : `target`, `onDone`. Utilisé par `open-shopping-form.tsx`.
- Internes : `FormValues`, `ON_BLUR`, `shoppingFormValues(target, current?)` (valeurs d'un produit ou d'un élément).

### `components/DeleteProductsDialog.tsx`

- `DeleteProductsDialog({ products, onConfirm, onClose })` : confirmation de la suppression de produits (`DestructiveRisks`, `DestructiveActions`) : leur historique d'achat, leur stock (`stockLossText` sur `useProductStockState`) ; « Supprimer » désactivé tant que le stock se lit. Utilisé par `openDeleteProducts`.

### `components/open-delete-products.tsx`

- `openDeleteProducts(products, onConfirm)` : ouvre `DeleteProductsDialog` (« Supprimer le produit » / « Supprimer les produits », `openModal`). Utilisé par `ShoppingProducts` (ligne et sélection).

### `components/ProductStockFields.tsx`

- `ProductStockFields({ value, onChange, current?, children? })` : réglages de stock d'un produit, l'un sous l'autre (`Stack`, sans boîte ni titre à eux) dans le groupe « Stock » de son panneau : « Suivi en stock » (décoché : « Ajout auto au stock » aussi), « Consommable », « Ajout auto au stock » (suivi en stock seulement), « Emplacement par défaut » (`CreatableSelect` + `useLocationSelect`, l'actuel gardé même archivé), puis `children` (le seuil de stock) ; `onChange` reçoit le réglage changé seulement. Utilisé par `ShoppingForm`.

### `components/ProductFields.tsx`

Champs de formulaire partagés par les achats et le stock.

- `UnitField({ value, onChange, current?, ...SelectProps })` : unité, par son identifiant (`CreatableSelect`), parmi les unités non archivées (l'actuelle gardée) ; une unité tapée absente est créée dans les paramètres (`createSettingsItem`). Utilisé par `ShoppingForm`.
- `ShoppingCategoryField({ value, onChange, current?, ...SelectProps })` : catégorie en arbre (toutes, archivées à part sauf l'actuelle), créable (à la racine ; `useCategoryItems('SHOPPING')` : créée utilisable pour les achats). Utilisé par `ShoppingForm`.
- Interfaces internes : `UnitFieldProps`, `ShoppingCategoryFieldProps`.

### `components/PeopleField.tsx`

- `PeopleField({ form, label, description? })` : bénéficiaires d'un formulaire (`PeopleSelect`), avec les options de `usePeople().optionsFor` ; écrit `memberIds` / `relationIds` ; erreur de l'API sous le champ. Utilisé par `ShoppingForm` (et le commentaire le destine aussi aux éléments de listes). (partagé)
- Interne : `PeopleValues`.

### `components/ProductPicker.tsx`

- `ProductPicker({ target, items, elsewhere?, onDone })` : panneau « Ajouter des produits » à une liste ou une commande (`target`), ceux qui ont un élément pas encore acheté parmi `items` cochés et verrouillés (un élément acheté n'est jamais repris) (« déjà dans la liste » / « déjà dans la commande »), ceux d'`elsewhere` (la liste, hors de la commande) sans commande proposés avec « sur la liste », ceux d'une autre commande cochables (« aussi dans une autre commande » : un nouvel élément fait dans celle-ci) : recherche (`normalize`), « Manquants seulement », tout cocher / décocher, produits par libellé avec le chemin de leur catégorie (déjà présents cochés et verrouillés), « Ajouter (N) » → `addProducts`. Utilisé par `ShoppingItemsTable`.

### `components/NewShoppingListForm.tsx`

- `NewShoppingListForm({ missing, listIds, taskIds, projectId?, draft?, onDone })` : nouvelle liste d’achats (`draft` : créée en brouillon ; libellé proposé selon PRO / PERSO, projet (`ProjectSelect`, `projectId` d’avance), tâches, « Reprendre les produits en manque » (désactivé sans produit en manque non archivé), listes non archivées avec leur avatar (`BatchMultiSelect`, `listSelectProps`, `useLists`)) ; `createShoppingList` puis navigation vers la liste d’achats. Utilisé par `openNewShoppingList`.
- Internes : `schema`, `Values`, `NewShoppingListFormProps`, `missingCount` (produits en manque non archivés), `handleSubmit`.

### `components/ShoppingListActions.tsx`

- `ShoppingListActionsMenu({ list, grouping?, header?, onDeleted? })` : menu des actions d'une liste (`ActionsMenu`, variante bordée dans l'en-tête de la page) ; exports groupés par `grouping` (sur la page de la liste : celui de sa vue s'il est d'achats, sinon par catégorie ; défaut par catégorie) ; « Archiver » désactivé sur un brouillon. Utilisé par `ShoppingPage` et `ShoppingListPage`.
- Internes :
  - `useShoppingListActions(list, grouping, onDeleted?)` : entrées du menu (renommer, rattacher à un mouvement ou détacher, `entryAction`, dupliquer, copier en texte, PDF, clôturer / rouvrir, archiver, supprimer ; réduites pour une liste archivée) ;
  - `ShoppingListForm({ list })` : panneau « Modifier la liste d’achats » (libellé, projet `ProjectSelect`, tâches, occurrences de routines `RoutineOccurrencesField` ; valeurs `listValues(list)`), enregistré champ par champ, le champ changé seulement (`useFieldSave`, libellé en le quittant, `SaveStatus`) par `updateShoppingList` ; la liste du cache (`useShoppingLists`) est suivie ;
  - `ShoppingListActionsMenuProps`, `listSchema`.

### `components/StoreMode.tsx`

- `StoreMode({ list, deliveries, onClose })` : mode collecte plein écran (`Modal fullScreen`), sans les éléments déjà en stock (`stockCovered`) : en-tête (nom, reste à acheter, « Quitter le mode collecte ») collé en haut pendant que la liste défile (`StickyTop`), sections des livraisons de ses commandes (`deliveries`, avec « Réceptionnée », `useOrderMutations`), puis par magasin et arbre de catégories (`shoppingRows` + `visibleRows`), lignes touchables entières avec un `StateButton` « Acheté » (`BOUGHT_STATES`, taille `xl`) en tête, un tap sur le bouton ou la ligne bascule, section « Acheté » ; propose le stock après achat (`useStockProposal`). Utilisé par `ShoppingListPage`.
- Internes : `HeadingProps`, `Heading(props)` (titre repliable avec badge du reste à acheter, vert à 0), `toggle(key)`, `row(item, depth)`, `categories(storeKey, storeItems)`.

### `components/ShoppingItemsTable.tsx`

- `ShoppingItemsTable(props)` : barre (`DataViewBar` : « Ajouter un produit » avec « Depuis les produits… », « Autre élément… » et « Depuis une liste… » (`ListPicker` des listes : ajoutées à `target` par `addToShoppingList`, retirées par `removeFromShoppingList`, celles de ses éléments proposées au retrait, `itemSourceLists`), puis `actions(grouping)`) et tableau des éléments d'une liste d’achats ou d'une commande (`ShoppingTable`), le même sur les deux pages : vues « Tout » / « À acheter » groupées par catégorie (interne `ITEM_VIEWS`), colonnes `useShoppingItemColumns({ items, deliveries, orders })`, bascule « Acheté » (proposition du stock après achat, `useStockProposal` ; un élément déjà en stock grisé, « Acheté » désactivé), cellules « Commande » (choix d'une commande de la liste d’achats, `orders`) et « Livraison » (les livraisons de la commande de l'élément), en lot aussi (interne `regroupSaver` : les commandes ou livraisons quittées et rejointes enregistrées, `regrouped`) ; réception élément par élément (`useReceptionMutations`, hors archivé, figée une fois renvoyé) : un élément acheté a sa cellule « À acheter » remplacée par sa quantité achetée modifiable (`EditableNumber`, `shoppingPurchaseSchema`) et sa cellule « Remplacé par » (`EditableSelect` des produits non archivés de son unité, l'actuel gardé, jamais le sien), un élément d'une livraison son bouton d'état « Manquant » (`StateButton`, `MISSING_FROM_DELIVERY_STATES` ; désactivé une fois acheté, son infobulle le dit) ; badge « renvoyé » / « manquant » après le nom ; actions de ligne et de sélection (« Ajouter au stock… », hors archivé, « Renvoyer… » / « Modifier le retour » (`ReturnForm`) et « Rétablir l’achat » confirmé (`confirmDestructive`, `confirmLabel`, `confirmIcon`) d'un élément acheté ; « Ajouter au stock… » sans les éléments renvoyés, et `removeAction`). Props : `items`, `target` (`ItemTarget`), `elsewhere?` (pour une commande d'une liste d’achats, les éléments de la liste d’achats hors d'elle, proposés par `ProductPicker`), `tableKey`, `title`, `readOnly`, `archived`, `draft?` (une liste d’achats en brouillon : « Acheté », « Ajouter au stock… » et la cellule « Commande » désactivés, `DRAFT_SHOPPING_LIST_MESSAGE` en infobulle), `deliveries`, `orders?`, `actions?`, `removeAction`, `empty` (mots de l'état vide, donné à `ShoppingTable` : la ligne d'ajout reste sous lui). Utilisé par `ShoppingListPage` et `ShoppingOrderPage`.

### `components/ShoppingDetail.tsx`

- `ShoppingDetail({ back, title, badges?, subtitle?, actions?, children })` : page d'un élément des achats, la même pour une liste et une commande : paramètres des achats (`ShoppingPageSettings`), `DetailHeader` sous l'en-tête « Achats » (`PageHeader`), puis son contenu. Utilisé par `ShoppingListPage` et `ShoppingOrderPage`.

### `components/OrdersTable.tsx`

- `OrdersTable({ shoppingListId?, readOnly?, refusal?, projectId?, projectIds?, createProjectId? })` (`refusal` : pourquoi aucune commande ne se fait, sa liste en brouillon : « Nouvelle commande » et « Ajouter une commande existante… » désactivés avec ce message) : table des commandes (avec `projectIds`, celles de ces projets par leur propre projet, `shoppingOfProjects`, et les vues du projet `projectId` ; une nouvelle commande dans `createProjectId` d’avance) (« Afficher les archivées » dans l'onglet, `useArchivedToggle` ; badge `ArchivedBadge` ; « partagé » avec son infobulle dans « Montant » quand le mouvement paie aussi une autre liste ou commande, `SHARED_AMOUNT`, `SHARED_REASON`, `paidEntryText`) (`DataTable`, vue `shopping-orders`, ou `shopping-list-orders` sur une liste : les siennes, sans colonne « Liste d’achats »), colonnes `useOrderColumns`, l'état des livraisons lu chaque minute (`useNow`) en badges l'un sous l'autre (`StackedValues`, `ItemBadge`, `deliveryStateBadge`), nom lien vers sa page et vers la commande sur le site, « Nouvelle commande » (`OrderForm`), menu `OrderActionsMenu` (aucun pour une commande d'une liste archivée, ligne grisée). Utilisé par `ShoppingPage` (onglet « Commandes »), `ShoppingListPage` et `features/projects/pages/ProjectPage.tsx` (onglet « Achats », sous « Commandes »).

### `components/AttachOrderForm.tsx`

- `AttachOrderForm({ order, onDone } | { shoppingListId, onDone })` : panneau qui rattache une commande à une liste d’achats : depuis la commande, la liste choisie parmi les ouvertes (non archivées, pas closes, `shoppingListClosed`) sauf la sienne ; depuis une liste, la commande choisie parmi celles non archivées (`orderArchived`) sans liste ou d’une autre liste ; « Rattacher » par `useSetOrderList` (erreur sous le champ sans choix). Utilisé par `OrderActions` et `OrdersTable` (« Ajouter une commande existante… », sur une liste).

### `components/OrderForm.tsx`

- `OrderForm({ shoppingListId, order?, projectId?, onDone })` : formulaire d'une nouvelle commande (« Ajouter », `createOrder`, puis sa page ouverte) ou panneau d'une commande existante enregistré champ par champ (`useFieldSave` : numéro et lien en les quittant, le reste dès qu'il change ; « Enregistré » dans l'en-tête), disposé par `DetailLayout` sous son nom fixe (`shoppingOrderLabel` lu des valeurs : magasin, numéro, liste, jour), en tête « Projet » (`ProjectSelect`, le sien ; une nouvelle commande : `projectId`) : « Magasin » (`CreatableSelect` + `itemCreator`), « Passée le » (`DateField`), « Numéro de commande », « Lien de la commande », et pour une commande d'une liste le groupe « Contenu » : « Éléments commandés » (`BatchMultiSelect`, par défaut ceux sans commande) ; côté : « Dates et heures » (« Passée le ») ; garde eslint comme `ShoppingForm` ; schéma `shoppingOrderSchema`. Internes : `OrderValues`, `ON_BLUR`, `orderValues(listItems, order?, projectId?)`, `OrderFormProps`. Utilisé par `OrdersTable` et `OrderActions`.

### `components/OrderActions.tsx`

- `OrderActionsMenu({ order, header?, onDeleted? })` : menu des actions d'une commande (`ActionsMenu`) : « Modifier la commande » (`OrderForm`), « Rattacher à une liste d’achats… » (`AttachOrderForm`), « Détacher de la liste » (une commande d’une liste, `useSetOrderList`), « Rattacher à un mouvement » / « Détacher du mouvement », « Archiver » / « Restaurer » d'une commande sans liste (`archiveEntry`, `useSetArchived('SHOPPING_ORDER')` ; archivée : « Restaurer » et « Supprimer » seulement), « Supprimer » confirmé (`confirmDestructive`). Utilisé par `OrdersTable` et `ShoppingOrderPage`.
- Internes : `useOrderActions(order, onDeleted?)` (« Rattacher à un mouvement » / « Détacher du mouvement » : `entryAction`), `OrderActionsMenuProps`.

### `components/entry-action.tsx`

- `entryAction({ kind, payer, attach, refusal? })` : entrée de menu d'une liste d’achats (`kind: 'shoppingList'`, ses éléments sans commande) ou d'une commande (`'order'`), la même pour les deux : « Rattacher à un mouvement » (`EntryPicker` de la trésorerie dans le panneau « Rattacher à un mouvement de trésorerie », sans les prévisions en brouillon, `noDrafts`, puis `attach` ; désactivé avec `refusal` en infobulle, une liste d’achats en brouillon ; toast « Liste d’achats rattachée… » / « Commande rattachée… ») ou, rattachée, « Détacher du mouvement » (sa répartition reste). Internes : `PAYER_WORDS`, `EntryActionOptions`. Utilisé par `ListActions` et `OrderActions`.

### `components/PaidEntry.tsx`

- `PaidEntry({ payer })` : le mouvement qui paie une liste ou une commande, sous son nom sur sa page (libellé · montant · jour, `paidEntryText`, lien vers la trésorerie ; « (partagé : ce mouvement paie aussi une autre liste ou commande) ») ; rien sans mouvement. Interne : `PaidEntryProps`. Utilisé par `ShoppingListPage` et `ShoppingOrderPage`.

### `components/ReturnForm.tsx`

- `ReturnForm({ item, onDone })` : retour d'un élément acheté : « Quantité renvoyée » (`QuantityInput`, `optionalNumberProps` ; vide : tout), le remboursement (`EntryPicker` de la trésorerie, la touche Entrée de sa recherche n'envoie pas le formulaire ; le mouvement choisi montré avec son montant, `SignedAmount`, et « Détacher le remboursement ») ; un nouveau retour : bouton « Renvoyer » (`setReturn`, `formCallbacks`) ; un retour existant enregistré champ par champ (`useFieldSave` : la quantité en la quittant, le remboursement dès qu'il change ; `SaveStatus`). Schéma `shoppingReturnSchema`. Internes : `ReturnValues`, `Refund`. Utilisé par `ShoppingItemsTable`.

### `components/OrderDeliveries.tsx`

- `OrderDeliveries({ order, readOnly })` : section « Livraisons » d'une commande (`SubSection`) : chaque livraison avec le badge de son état lu chaque minute (`deliveryStateBadge`, `ItemBadge`), sa période (`deliveryWindow`), son lieu, ses éléments et ce qu'ils ont reçu (`receptionSummary`), son suivi ; réception par `DeliveryReceivedButton`, modification (`openDeliveryForm`), suppression confirmée ; « Ajouter une livraison ». Utilisé par `ShoppingOrderPage`.

### `components/DeliveryReceivedButton.tsx`

- `DeliveryReceivedButton({ delivery, items, readOnly? })` : bouton d'état « Réceptionnée » / « À réceptionner » d'une livraison (`StateButton` à `DELIVERY_RECEIVED_STATES`, `setDeliveryReceived`) : toast « Livraison réceptionnée. » / « Retrait réceptionné. », ceux de ses éléments (`items`) cochés maintenant proposés pour le stock (`useStockProposal`), échec en toast ; `readOnly` : désactivé (commande archivée). Garde eslint : pas de `StateButton` à `DELIVERY_RECEIVED_STATES` ailleurs. Utilisé par `OrderDeliveries`, `CalendarItemPreview` (aperçu d'une livraison dans l'agenda), `MyDayRows`.

### `components/open-delivery-form.tsx`

- `openDeliveryForm(orderId, deliveryId?)` : ouvre `DeliveryPanel` dans le panneau latéral, « Modifier la livraison » (une livraison donnée) ou « Nouvelle livraison ». Utilisé par `OrderDeliveries`, `useItemPreview` (« Modifier » de l'aperçu de l'agenda), `MyDayRows`.

### `components/DeliveryPanel.tsx`

- `DeliveryPanel({ orderId, deliveryId?, onDone })` : le contenu de ce panneau : la commande et la livraison lues des commandes (`useShoppingOrders` et `useShoppingLists`, chargées à l'ouverture depuis l'agenda ou « Ma journée ») ; en lecture seule quand la commande est archivée (`orderArchived` → `readOnly` de `DeliveryForm`) ; `ListSkeleton` pendant le chargement, « Livraison introuvable. » (`DELIVERY_NOT_FOUND`) quand elle ou sa commande a été supprimée ; sinon `DeliveryForm`. Garde eslint : pas de `<DeliveryForm>` ailleurs (dans toute fonction, déclarée ou fléchée). Utilisé par `openDeliveryForm`.

### `components/DeliveryForm.tsx`

- `DeliveryForm({ order, delivery?, readOnly?, onDone })` : formulaire d'une nouvelle livraison (« Ajouter », `createDelivery`) ou panneau d'une livraison existante enregistré champ par champ (`useFieldSave` : libellé, suivi et période en les quittant, le lieu par `useLocationDraft` — choisi, vidé ou quitté —, le reste dès qu'il change ; « Enregistré » dans l'en-tête ; `updateDelivery` avec les champs changés seulement), la livraison et la commande du cache suivies (`useShoppingOrders`) ; schéma `shoppingDeliverySchema` ; sa période en deux `DateTimeField` liés à `windowFrom` / `windowTo` par `formInstant` (la fin à 23:59 par défaut, `defaultTimeValue`) ; son lieu par `EventLocation` (adresse et carte). Disposé par `DetailLayout` (titre « Libellé » facultatif ; colonne principale : suivi, groupe « Contenu » ; côté : « Dates et heures », « Lieu ») ; garde eslint comme `ShoppingForm`. Internes : `DeliveryValues`, `ON_BLUR`, `deliveryValues(order, delivery?)`. Utilisé par `DeliveryPanel`. `readOnly` (commande archivée) : ses champs désactivés (`readOnly` de `DetailLayout`), rien d'enregistré (`useFieldSave` `readOnly`), sans « Ajouter » ni état d'enregistrement.

### `components/ShoppingSettings.tsx`

- `ShoppingSettings()` : paramètres des achats : `ShoppingCategories`, `SettingsList` des magasins, `ShoppingUnits`, `SettingsList` des modes de conservation, puis en dernier `ProductColumnDefaults`, et les `ColumnDefaults` des tableaux `shopping-lists` (« Listes d’achats ») et `shopping-list` (« Une liste d’achats »). Interne : `NO_PRODUCTS`. Utilisé par `ShoppingPageSettings` et l’onglet « Achats » des paramètres d’un projet.
- `ProductColumnDefaults()` : `ColumnDefaults` du tableau `shopping-products` (« Produits », colonnes `useProductColumns`). Utilisé par `ShoppingSettings` et `StockSettings` (paramètres de l’inventaire).
- `ShoppingPageSettings()` : `ShoppingSettings` dans la barre latérale (`PageSettings` « Paramètres des achats »). Utilisé par `ShoppingPage` et `ShoppingListPage`.

### `components/ShoppingCategories.tsx`

- `ShoppingCategories()` : `CategoriesSettings` des catégories utilisables pour les achats (« Catégories », sous-titre « Utilisables pour les achats ») ; usage de chaque catégorie partout (`useCategoryUsage`). Utilisé par `ShoppingSettings`, `features/lists/components/ListsSettings.tsx` et `StockSettings` (`features/stock/pages/StockPage.tsx`). (partagé)

### `components/ShoppingUnits.tsx`

- `ShoppingUnits()` : `SettingsList` « Unités » (`useUnitItems`), usage de chaque unité partout (`useUnitUsage` : produits, éléments des listes d’achats, des listes et des listes à cocher). Utilisé par `ShoppingSettings`, `ListsSettings` et `StockSettings`. Garde eslint : une `SettingsList` titrée « Unités » ailleurs est refusée. (partagé)

### `components/OccurrenceShopping.tsx`

- `OccurrenceShopping({ routineId, date })` : section « Achats » d’une occurrence de routine dans le panneau de la routine (« Ressources », occurrence ouverte) : ses listes d’achats non archivées (`ShoppingListLinks`, `occurrenceShoppingLists`) ; rien sans. Utilisé par `features/routines/components/RoutineForm.tsx`.

### `components/TaskShopping.tsx`

- `TaskShopping({ task })` : section « Achats » du panneau d'une tâche : ses listes non archivées (`ShoppingListLinks`), « Nouvelle liste d’achats » (avec la tâche), « Rattacher une liste d’achats existante » (listes ouvertes non rattachées). Rien de modifiable pour une tâche archivée. Utilisé par `features/tasks/components/TaskPanel.tsx`.

### `components/ShoppingListLinks.tsx`

- `ShoppingListLinks({ shoppingLists })` : listes d'achats d'un élément en lecture : chacune un lien vers sa liste, sa progression (`ShoppingProgressBadge`) et son total (`shoppingTotal`). Utilisé par `TaskShopping` et l'aperçu de l'agenda (`usePreviewResources`).

### `components/ShoppingProgressBadge.tsx`

- `ShoppingProgressBadge({ items })` : badge « achetés/requis » (`ProgressBadge`, gris, montré même à « 0/0 » ; infobulle « 3 achetées sur 5 requises » ; `shoppingProgress`, `items` de type `ProgressItem`), vert quand tout est acheté. Utilisé par `ShoppingPage` et `ShoppingListLinks`.

### `components/Shopping.module.css`

Classes : `.table` (tables d'achats), `.itemRow` (ligne ; barrée quand `data-done`), `.storeList`, `.storeHeading`, `.storeRow`, `.storeName`, `.nowrap` (mode collecte).

## hooks

### `hooks/use-settings-items.tsx`

Définitions des listes de paramètres (liste + formulaire + création depuis un select, `SettingsItemKind`).

| Export                       | Rôle                                                                                                                   | Utilisé par                                   |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `useStoreItems()`            | Magasins (`SHOPPING_STORE`, `labelFormSchema`), avec `remove`.                                                         | `ShoppingSettings`, `ShoppingForm`            |
| `useStorageItems()`          | Modes de conservation (`SHOPPING_STORAGE`), avec `remove`.                                                             | `ShoppingSettings`, `ShoppingForm`            |
| `useUnitItems()`             | Unités (`SHOPPING_UNIT`, `shoppingUnitSchema` : libellé et image, sans couleur), avec `remove`.                         | `ShoppingUnits`, `UnitField`                  |

Interne : `WithRemove`.

### `hooks/use-delivery-now.ts`

- `nextDeliveryChange(deliveries, now)` : l'instant où l'une des livraisons change d'état d'elle-même : la fin de la période de la première non réceptionnée encore à venir (« En retard » ensuite) ; `null` sans. `useDeliveryNow(deliveries)` : maintenant tel que leurs états le lisent, changé seulement à cet instant (minuterie, interne `LONGEST_WAIT` : au plus 24 jours d'attente, réarmée ensuite), jamais chaque minute : la page n'est redessinée qu'alors. Utilisé par `CalendarPage`. Tests : `apps/web/test/delivery-events.test.ts`.

### `hooks/use-set-order-list.ts`

- `useSetOrderList()` : `{ setList(order, shoppingListId, onDone?), pending }` : change la liste d’une commande (`setOrderList` ; `null` : détachée), puis le toast « Commande rattachée à « X » : ses éléments la suivent. » / « Commande détachée de sa liste d’achats : ses éléments la suivent. » avec « Annuler » (`notifyWithUndo` : la commande remise sur sa liste d’avant, ou sans liste, ses éléments aux places qu’ils avaient). Utilisé par `AttachOrderForm` et `OrderActions`.

### `hooks/use-order-columns.tsx`

- `useOrderColumns({ withList, now })`, `orderColumns({ stores, lists, withList, now, context? })` (les mêmes, sans hook : construites par le hook et par les tests) : colonnes de la table des commandes : « Commande » (son nom), « Liste d’achats » (`withList`, colonne `shoppingList`), « Projet » (masquée, `projectColumn`, sans modification en masse), « Magasin », « Passée le », « Numéro » (masquée), « Livraisons » (l'état de chacune lu à `now`, plusieurs valeurs l'une sous l'autre, filtre par état), « Montant » (`paidAmountColumn`), « Total estimé » (masquée, `orderEstimate`), « Éléments ». Utilisé par `OrdersTable`.
- `orderDeliveryStates(order, now)` : états des livraisons d'une commande, chacun une fois, dans l'ordre des états (filtre de la colonne « Livraisons »).

### `hooks/use-shopping-columns.tsx`

Colonnes des tableaux des achats, chacune lue par son tableau et par `ShoppingSettings` (colonnes des nouvelles vues).

| Export | Rôle |
| --- | --- |
| `useShoppingListColumns(lists)`, `listColumns(env)` (sans les commentaires, sans hook : construites par le hook et par les tests) | Colonnes de la table des listes (`shopping-lists`) : liste, tâches, projet, état (`stateColumn` : « En cours » bleu, « Clôturée » gris ; interne `LIST_STATES`), achats, restant, produits, total estimé, créée le, clôturée le, paiement (colonne `payment`, `stateColumn` de `PAYMENT_STATES` sur `payment`, lu par l'API : « Payée » vert, « Partiellement payée » orange, « À payer » gris ; `paymentOf`), montant (masquée, `paidAmountColumn`), catégories, magasins, libellés des produits, commentaires, brouillon (`draftColumn`). |
| `itemSourceLists(items)` | Listes d'origine des éléments d'une liste d’achats ou d'une commande, chacune une fois (celles supprimées depuis laissées de côté : elles ne se retirent plus). Utilisé aussi par `ShoppingItemsTable` (`ListPicker`). La colonne « Listes » filtre par `sourcesFilter` (`features/lists/lib/list-sources.ts`). |
| `useShoppingItemColumns(source)` | Colonnes des éléments d'une liste d’achats ou d'une commande (`source` : `{ items, deliveries, orders? }`, interne `ItemsSource`) : `itemColumns` (« Quantité » : ce que l'élément est à acheter, tapé à la main ou calculé, en lot) + `optionalColumn` + « Acheté », « En stock », « Commande » (masquée sans commande), « Livraison » (masquée sans livraison), « Manquant » (`booleanColumn` sur `MISSING_FROM_DELIVERY_STATES`, vide hors d'une livraison) et « Remplacé par » (masquées sans livraison), « Retour » (`returnText`, masquée sans élément renvoyé), « Listes », commentaires ; sans éléments (paramètres) : sans commandes, livraisons, listes ni commentaires. Utilisé par `ShoppingItemsTable` et `ShoppingSettings`. |
| `useProductColumns(products)` | Colonnes des produits (`shopping-products`) : `itemColumns` + commentaires, « Dernier achat », « Renouvellement » (`stateColumn` sur `RENEWAL_STATES`), « Seuil de stock » (nombre, masquée), « Manque », « Suivi en stock », « Consommable », « Ajout auto au stock », « Emplacement en stock ». |
| `RENEWAL_STATES` | États du renouvellement (`ColumnState`) : « À renouveler régulièrement » en bleu (`info`), « Occasionnel » en gris ; colonne et cellule `ChipChoiceCell`. Utilisé par `ShoppingProducts`. |
| `MISSING_FROM_DELIVERY_STATES` | États de « Manquant » d'un élément d'une livraison (`YesNoStates`) : « Manquant » (triangle orange) / « Pas manquant » (coche bleue, `WARNING_YES_NEUTRAL_NO_ICONS`), infobulles « Marquer comme manquant (pas livré : à racheter) » / « Marquer comme pas manquant » ; aussi la colonne « Manquant ». Utilisé par `ShoppingItemsTable`. |
| `returnText(item)` | Ce qui a été renvoyé d'un élément : « 2 kg renvoyés le 12 déc. 2026 » (« Tout renvoyé le … » sans quantité) et son remboursement (« · remboursé : … ») ; rien sans retour. Texte de la colonne « Retour ». |
| `MISSING_STATES`, `BOUGHT_STATES`, `STOCK_TRACKED_STATES`, `AUTO_STOCK_STATES` | États des boutons d'état (`YesNoStates`) : « Manque » / « Pourvu » (chariot blanc sur fond bleu, `ShoppingCartIcon` en `badge` / carré gris vide), « Acheté » / « À acheter », « Suivi en stock » / « Non suivi en stock », « Ajouté au stock une fois acheté » / « Pas ajouté au stock », avec ce que fait un clic ; aussi les icônes et noms de leurs colonnes (`booleanColumn({ states })`). Utilisé par `ShoppingProducts`, `ShoppingListPage`, `StoreMode` ; `MISSING_STATES` aussi par `useStockColumns` (colonne « Manque » du stock). |

Internes : `ListEnv`, `projectsOf(list, context)`, `listColumns(env)`.

## lib

### `lib/start-footers.ts`

Pied de départ des nouvelles vues (option `startFooter` de `useDataView`, voir [Tableau de données](../../components/data-table.md#les-vues-enregistrées)) : `ORDERS_START_FOOTER` (« Somme » de « Montant » et « Total estimé » : `OrdersTable`), `SHOPPING_LISTS_START_FOOTER` (« Total estimé » et « Montant » : `ShoppingListsPanel`). Seules les colonnes affichées dans une nouvelle vue gardent leur total (« Total estimé » des commandes et « Montant » des listes, masqués par défaut, seulement s’ils sont affichés dans « Colonnes des nouvelles vues »).

### `lib/shopping-format.ts`

Fonctions de mise en forme et de calcul des produits et éléments. (partagé)

| Export                                              | Rôle                                                                                                                                                                                              | Utilisé par                                                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `taskShoppingLists(lists, taskId)` | Listes d’achats d’une tâche, archivées masquées : « Achats » de `TaskShopping` et compte de « Ressources » du panneau de la tâche. |
| `occurrenceShoppingLists(lists, { routineId, date })` | Listes d’achats d’une occurrence de routine (par sa routine et le jour qui l’identifie), archivées masquées : `OccurrenceShopping`, « Achats » de l’aperçu (`usePreviewResources`). |
| `unitOptions(units, current?)` | Unités proposées (`{ value: id, label }`), les archivées à part, l'actuelle gardée même archivée. | `UnitField`, `UnitCell` |
| `ShoppingFields` (interface)                        | Champs communs d'un produit et d'un élément tels qu'affichés.                                                                                                                                     | `ShoppingTable`, `shopping-columns`                         |
| `offeredProducts(data, keep?)` | Produits proposés à l’ajout dans une liste d’achats ou une liste, ou au choix d’un élément : non archivés, et celui déjà choisi. `ProductPicker`, `ListProductsForm`, `ListPage`. |
| `leftToBuy(items)`                                  | Éléments non achetés, non facultatifs, avec quelque chose à acheter (`nothingToBuy`).                                                                                                                                                          | `ShoppingPage`, `LifeCards` (accueil)                       |
| `shoppingProgress(items)`, `ProgressItem` (type)    | `{ bought, total }` des éléments requis (ni facultatifs, ni sans rien à acheter : `nothingToBuy`) ; `ProgressItem` : ce qu'il lit d'un élément.                                                                                                                                                          | `ShoppingProgressBadge`, `ShoppingPage`, `ShoppingListPage` |
| `blankInput(label, place)`                          | Saisie d'un nouveau produit ou élément avec seulement un libellé, dans un groupe : les champs communs (un élément a sa date et sa quantité tapée à la main vides par défaut : la quantité calculée). | `ShoppingProducts`, `ShoppingListPage`, `StockAddRow`      |
| `ShoppingRowPatch` (type) | Champs d'un produit ou d'un élément changés dans le tableau commun : ceux d'un élément (`expiresAt` et `typedQuantity` compris ; un produit n'a que ceux qu'il partage). | `ShoppingTable` |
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
| `shoppingRows(items, grouping, labels)` | Lignes groupées (arbre des catégories, ou magasins, modes, personnes ; groupes sans ligne retirés ; le groupe « sans » à la fin).                                                                                              | `ShoppingListActions` (exports), `StoreMode`       |
| `visibleRows(rows, collapsed)`                      | Lignes restantes une fois des groupes repliés.                                                                                                                                                    | `StoreMode`                                                 |
| `taskChoices(context)`                              | Tâches ouvertes non archivées et leur libellé (interne en pratique).                                                                                                                              | `taskOptions`                                               |
| `taskOptions(context, chosen)`                      | Options des tâches d'une liste (ouvertes + déjà choisies).                                                                                                                                        | `ShoppingListsPanel`, `ShoppingListForm` (interne à `ShoppingListActions`), `NewShoppingListForm` |
| `shoppingListTasks(list, context)`                          | Tâches d'une liste connues du contexte.                                                                                                                                                           | `ShoppingPage`, `ShoppingListPage`                          |
| `shoppingListClosed(list, context)`                         | Liste close (à la main, ou toutes ses tâches fermées, d'après le contexte à jour).                                                                                                                | `ShoppingPage`, `ShoppingListPage`, `ListActions`           |
| `shoppingOfProjects(rows, projectIds)`       | Listes d’achats dont l’un des projets (`projectIds` : le sien, ceux de ses tâches et des routines de ses occurrences), commandes dont le projet, est parmi ces projets. | `ShoppingListsPanel`, `OrdersTable` |
| `TYPED_QUANTITY`, `typedQuantityText(item)` | « Quantité modifiée à la main », puis « (calculée : 2 kg) » (« aucune » sans quantité calculée) : la marque d'une quantité tapée à la main. | `QuantityCell`, `quantityFieldWords` |
| `quantityFieldWords(item?)` | Indication et description du champ « Quantité » d'un élément : la quantité calculée en indication, ce que fait une quantité tapée ; acheté : ce qui a été acheté. | `ShoppingForm` |
| `listSourceText(source, unit?)` | « Crêpes · 2 kg » : liste d'origine et ce qu'elle demande (`needed`, avant le stock ; sinon sa part), dans l'unité de l'élément. | `ShoppingTable`, `ShoppingForm` |
| `listsAddedMessage(done, { added, covered })` | Toast une fois des listes ajoutées à une liste d'achats ou à une commande : « Liste ajoutée. », ou, quand le stock en couvre une part, « Liste ajoutée : 2 éléments ajoutés, 3 déjà en stock. ». | `ShoppingItemsTable` (`ListPicker`), `NewShoppingListForm` |
| `stockCovered(item)` | Élément couvert par le stock (`covered` de l'API, `coveredByStock`), pas acheté : ligne grisée avec « déjà en stock », « Acheté » désactivé, hors de ce qui reste à acheter. | `ShoppingItemsTable`, `nothingToBuy` |
| `nothingToBuy(item)`, `nothingToBuyHint(item)` | Élément pas acheté sans rien à acheter : couvert par le stock, ou à 0 tapé à la main (l'API refuse de le cocher) ; « Acheté » désactivé avec la bulle « Déjà en stock » ou « Quantité à 0 », hors de ce qui reste à acheter et de la progression. | `ShoppingItemsTable`, `StoreMode`, `leftToBuy`, `shoppingProgress` |
| `STOCK_LACK_NOTE` | « Un produit suivi en stock n’ajoute que ce qui manque au stock. », dit où les listes d'une liste d'achats se choisissent. | `ShoppingItemsTable` (`ListPicker`), `NewShoppingListForm` |

Interne : `ShoppingGroupLabels`.

### `lib/shopping-columns.ts`

- `itemColumns<T>(names, extra?, { items? })` : colonnes communes des produits et éléments (libellé, catégorie, magasin, unité, prix, conservation, bénéficiaires, lien ; avec `items` : aussi « Quantité » et « Date de péremption », un produit n'en ayant pas), toutes affichées ; « Catégorie » (arbre), « Magasin », « Conservation » (`groupValue` : le mode d'un périssable) et « Bénéficiaires » se groupent avec leurs groupes dans l'ordre des paramètres (`groupTree`) et leur groupe « sans » (`groupNoneLabel` = `NO_GROUP_NAME`). Utilisé par `ShoppingProducts`, `ShoppingListPage`, `StockTable` (« Modifier le produit »).
- `optionalColumn<T>()` : colonne oui / non « Facultatif » (`booleanColumn`, « Facultatif » / « Obligatoire », `NEUTRAL_YES_WARNING_NO_ICONS`). Utilisé par `ShoppingListPage`, `ListPage`.
- `OPTIONAL_STATES` : états de « Facultatif » (colonne et bouton d'état) : « Facultatif » / « Obligatoire », coche bleue / triangle orange, « Marquer comme facultatif » / « Marquer comme obligatoire ». Utilisé par `ShoppingTable`, `ListPage`.
- `listShoppingColumns<T>(names)` : colonnes magasin, conservation, bénéficiaires, lien pour les éléments de listes. Utilisé par `ListPage`.
- Internes : `ItemNames`, `LIST_SHOPPING_COLUMNS`, `flatGroups(items)` (groupes des magasins, modes), `peopleGroups(names)` (membres puis relations, par clé de personne).

### `lib/product-columns.ts`

Colonnes de produits partagées par achats, stock, listes et listes à cocher. (partagé)

| Export                                 | Rôle                                                                  | Utilisé par                                                                |
| -------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `quantityColumn(options?)`             | « Quantité », numérique.                                              | `itemColumns`, `ListPage`, `ChecklistPanel`            |
| `unitColumn(units, options?)` | « Unité » : son libellé ; filtre et groupes par unité (son identifiant, l'ordre des paramètres, « Sans unité »). | idem |
| `categoryColumn(categories, options?)` | « Catégorie » : chemin complet, filtre en arbre (archivées marquées), groupée en arbre (`groupTree` : `categoryGroups`, couleur héritée), « Sans catégorie ». | idem                                                                       |
| `consumableColumn(options?)`           | « Consommable », colonne oui / non (`booleanColumn`, « Consommable » / « Permanent »). | `useStockColumns`, `useListItemColumns`, `useChecklistColumns`, `useProductColumns` |
| `CONSUMABLE_STATES`                    | États de « Consommable » (colonne et bouton d'état) : « Consommable » / « Permanent », « Marquer comme consommable » / « Marquer comme permanent ». | `ShoppingProducts`, `ListPage`, `ChecklistPanel` |
| `noteColumn(options?)`                 | « Description » (note).                                               | `StockPage`, `StockTable`, `MovementsTable`, `ListPage`, `ChecklistPanel` |

Interne : `ColumnOptions<T>`.

### `lib/conservation.ts`

Clés de conservation (filtres, regroupement, cellule). (partagé)

- `Conservation` (interface) : `{ perishable, storageId }`.
- `NOT_PERISHABLE` (`'no'`), `PERISHABLE` (`'yes'`).
- `conservationKey(item)` : clé d'une ligne (non périssable, périssable sans mode, ou id du mode). Utilisé par `ConservationCell`, `itemColumns`.
- `conservationOf(key)` : inverse. Utilisé par `ConservationCell`, `features/lists/lib/list-format.ts`.
- `Kept` (interface) : `{ storageId, expiresAt }`.
- `conservationPatch(changes, kept)` : patch d'un produit ou d'un élément depuis ses champs changés : recoché « périssable », le mode et la date qu'il avait (`kept`) partent avec lui (écrits ensemble ; décoché, l'API les avait vidés).
- `conservationKeeper(start)` : patchs successifs d'un produit ou d'un élément enregistré champ par champ : décoché « périssable », retient son mode et sa date tels qu'enregistrés (la réponse les vide ensuite dans le formulaire), et les renvoie quand il est recoché (`conservationPatch`). Testés sans navigateur (décocher, attendre la réponse, recocher). Utilisé par `ShoppingForm`.

### `lib/export.ts`

- `shoppingTotal(items)` : total estimé (éléments sans prix ignorés, `shoppingCost`). Utilisé par `ShoppingPage`, `ShoppingListPage`, `TaskShopping`.
- `shoppingText(list, rows, people)` : liste en texte (« Copier en texte »). Utilisé par `ListActions`.
- `shoppingPdfTable(list, tableRows, people)` : la liste telle que le PDF la montre (`PdfTable` de `lib/pdf-table`) : catégories en arbre, « Acheté », produit, quantité, bénéficiaires, note, prix estimé ; total estimé en sous-titre. Envoyée par `downloadShoppingPdf`.
- Interne : `peopleText(item, people)` (noms des bénéficiaires d'un élément).

### `lib/delivery-format.ts`

- `DELIVERY_RECEIVED_STATES` : états du bouton d'état « Réceptionnée » d'une livraison : « Réceptionnée » (rond vert coché) / « À réceptionner » (rond gris vide), infobulles « Marquer comme réceptionnée (ses éléments reçus comme prévu, sauf les manquants) » / « Marquer comme pas encore réceptionnée ». Utilisé par `DeliveryReceivedButton`.
- `receptionSummary(items)` : ce que les éléments d'une livraison ont reçu : « 2 reçus, 1 manquant, 1 remplacé, 1 renvoyé » (ceux qui le sont), rien tant qu'aucun ne l'est. Utilisé par `OrderDeliveries`, `CalendarItemPreview`.
- `deliveryWindow(delivery)` : période d'une livraison : « ven. 12 déc. 17:00 – 19:00 » dans un jour, « du … au … », « dès le … », « jusqu’au … », ou rien. Utilisé par `OrderDeliveries`, `StoreMode`, `deliveryName`, `CalendarItemPreview`, `MyDayRows`.
- `deliveryStateBadge(delivery, now?)` : état d'une livraison (`deliveryState` de `@ordo/shared`, seul fichier qui le lit : garde eslint) en badge : `{ id, label, color }` : « À venir » et « À retirer avant le … » bleus, « En retard » orange, « Livrée le … » et « Retirée le … » verts (interne `STATE_COLORS`). Utilisé par `OrderDeliveries`, `OrdersTable`, `useOrderColumns`, `deliveryEvents` (agenda), `CalendarItemPreview`, `MyDayRows`.
- `DELIVERY_NOT_FOUND` : « Livraison introuvable. » (une livraison, ou sa commande, supprimée depuis). Utilisé par `DeliveryPanel` et `CalendarItemPreview`.
- `deliveryOrderTitle(delivery)` : son nom court et celui de sa commande, « Drive · Commande Drive Leclerc n° 4521 » (l'agenda, le titre de son aperçu). Utilisé par `deliveryEvents` et `useItemPreview`.
- `deliveryTitle(delivery)` : nom court, là où sa période se lit à part (agenda, « Ma journée ») : son libellé, sinon « Retrait » / « Livraison ». Utilisé par `deliveryName`, `deliveryEvents`, `MyDayRows`.
- `deliveryName(delivery)` : son libellé, sinon « Retrait » / « Livraison » et sa période. `deliveryLabel(deliveries, id)` : celui d'une livraison parmi d'autres (rien sans livraison). Utilisés par `ShoppingItemsTable`, `OrderDeliveries` et `useShoppingItemColumns`.

### `lib/order-format.ts`

- `regrouped(groups, members, moved, groupId, save)` : met des éléments dans un groupe (une livraison, une commande) ou hors de tout : chaque groupe dont les éléments changent (celui rejoint, ceux quittés) est enregistré avec ses éléments. Utilisé par `ShoppingItemsTable`.
- `paidAmount(payer)` : montant d'une liste ou d'une commande, celui du mouvement qui la paie seule (dépense positive), aucun sans mouvement ni quand le mouvement paie aussi une autre liste ou commande (`entryShared` : jamais compté deux fois) ; `SHARED_AMOUNT` (« partagé ») le dit alors, `SHARED_REASON` dit pourquoi. `paidAmountColumn(options?)` : la colonne « Montant » des listes et des commandes (`paidAmount`, « partagé » hors des totaux). `paidEntryText(entry)` : le mouvement en mots (libellé · montant · jour). Utilisés par `useOrderColumns`, `useShoppingListColumns`, `OrdersTable` et `PaidEntry`. Interne : `Paid`.
- `orderArchived(order, lists)` : une commande archivée, seule (sans liste) ou par sa liste (sa liste non chargée : seule). Garde eslint : pas de `….archived || ….archived` d'une liste (ni de `listArchived(…)`) écrit à la main, quels que soient les noms, dans toute fonction. Le serveur le lit pareil (`archived` d'une livraison, `UNARCHIVED_ORDER`). Utilisé par `OrdersTable`, `ShoppingOrderPage`. Tests : `apps/web/test/expiring-lots.test.ts`.
- `orderEstimate(order)` : total estimé de ses éléments (`shoppingTotal`). Utilisé par `useOrderColumns` et `ShoppingOrderPage`.

### `lib/remove-items.ts`

- `removeItemsAction(rows, { label, risks, remove }, clear?)` : « Retirer » d'éléments d'une liste ou d'une commande, sur une ligne ou une sélection, toujours confirmé (`deleteRowsAction` : « Retirer l’élément » / « Retirer les éléments », toast « N éléments retirés. »). Utilisé par `ShoppingListPage` et `ShoppingOrderPage`.

### `lib/touched-keys.ts`

Requêtes que recharge une modification, en plus de l'élément écrit depuis la réponse (logique pure, testée sans navigateur ; clés de `api/query-keys`).

- `itemTouchedKeys(input)` : un élément d'une liste : sa date ou « périssable », les produits (la date de son produit, celle de son dernier achat) ; son libellé, les livraisons de l'agenda et de « Ma journée » (`expectedDeliveriesKey` : leur aperçu nomme leurs éléments) ; son unité, les listes et les commandes (les quantités de son produit, lues, changent) ; sa quantité tapée à la main, les listes et les commandes (leur paiement laisse de côté les éléments sans rien à acheter) ; les autres champs, rien. Utilisé par `useShoppingMutations` (`updateItem`).
- `shoppingListTouchedKeys({ label?, taskIds? })` : une liste : ses tâches, les listes (celles de chaque tâche) ; son libellé, les livraisons de l'agenda et de « Ma journée » (une commande sans magasin ni numéro porte le nom de sa liste). Utilisé par `useShoppingMutations` (`updateShoppingList`).
- `orderTouchedKeys(input)` : une commande ou une livraison : les éléments qu'elle prend, les listes et les commandes (leurs éléments montrent leur commande et leur livraison) ; son magasin, les commandes (leur nom) ; chaque champ, aussi les livraisons de l'agenda et de « Ma journée » (`expectedDeliveriesKey` : le nom et le lien de leur commande, leur période, leur lieu, leur libellé, leurs éléments). Utilisé par `useOrderMutations` (`updateOrder`, `updateDelivery`).

## `components/`

### `components/open-new-shopping-list.tsx`

- `openNewShoppingList({ missing?, listIds?, taskIds?, projectId?, draft? })` : ouvre « Nouvelle liste d’achats » (« … en brouillon » avec `draft`) dans le panneau latéral (`panelId: 'new-shopping-list'`), avec « Reprendre les produits en manque » coché si `missing` (non par défaut), dans le projet `projectId` d’avance. Utilisé par `ShoppingListsPanel`, `ShoppingProducts`, `TaskShopping`, `features/tasks/components/extra-cells.tsx`.

### `components/open-shopping-form.tsx`

- `openShoppingForm(target, readOnly?)` : ouvre `ShoppingForm` avec le bon titre (« Nouveau produit », « Modifier le produit », « Autre élément », « Modifier l'élément », « Élément » quand `readOnly` : liste close ou archivée ; le panneau suit sa liste). Utilisé par `ShoppingProducts`, `ShoppingListPage`, `StockTable` (« Modifier le produit »).

## `hooks/`

### `hooks/use-people.ts`

| Export                                              | Rôle                                                                                                                                                                                              | Utilisé par                                                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `usePeople()`                                       | Personnes possibles (tout contributeur, toute relation ; relation liée à un contributeur proposée comme lui) : `members`, `relations`, `byKey`, `options`, `optionsFor(relationIds)`, `archived`. | tables et formulaires des achats, `StockTable`, `ListPage` |

