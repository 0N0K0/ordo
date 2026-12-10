# Code web : inventaire

Référence de chaque fichier de `apps/web/src/features/stock/` : requêtes et mutations du stock et des commandes à distance, page, composants, hooks et fonctions. Les fonctionnalités sont décrites dans [Inventaire](../../../features/supplies/stock.md), les règles de l'API dans [Règles du stock](../../../business-rules/supplies/stock.md). Le stock réutilise beaucoup de briques des achats : voir [Code web : achats](shopping.md).

## api

### `api/index.ts`

Types (déduits des requêtes générées) :

| Export          | Rôle                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| `StockLocation` | Emplacement (`StockLocationsQuery`).                                                                   |
| `StockLine`     | Ligne du stock : un produit à un emplacement (`productId`, `locationId`), son `id` (`produit:emplacement`), sa quantité et ses lots (`StockLinesQuery`). |
| `StockLot`      | Lot d'un produit à un emplacement.                                                                     |
| `StockMovement` | Mouvement (`StockMovementsQuery`), avec `productLabel`, `locationId`, `source`, `shoppingListId`, `sheetId`, `countId`. |
| `StockCount`    | Comptage (`StockCountsQuery`), avec `lines`.                                                           |

Constantes et documents :

- `stockKey` (`['stock']`) : clé des requêtes du stock. Utilisé par `StockTable` (archivage).
- Documents de requêtes (internes) : `StockLocationsDocument`, `StockLinesDocument`, `StockMovementsDocument` (`$productId`), `StockCountsDocument`, `ProductStockDocument`.
- Documents de mutations (internes) : `CreateLocation`, `UpdateLocation`, `MoveLocation`, `DeleteLocation`, `AddToStock`, `RelocateStock`, `DeleteStockLine`, `MoveStock`, `SetLotExpiry`, `RecordCount`, `SetProductStock`, `AddPurchase`, `SetOrder`, `CreateDelivery`, `UpdateDelivery`, `DeleteDelivery`, `SetDeliveryReceived`.

Hooks :

| Export                                | Rôle                                                                                                                                                                                                                                                                                                                                          | Utilisé par                                                                                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `useStockLocations()`                 | Emplacements (`[...stockKey, 'locations']`).                                                                                                                                                                                                                                                                                                  | `StockPage`, `StockTable`, `StockCountForm`, `StockPurchaseForm`, `StockLocations`, `use-location-select`, `use-stock-columns`, `features/shopping/components/ShoppingProducts.tsx`, `features/shopping/hooks/use-shopping-columns.tsx` |
| `useStockLines()`                     | Lignes du stock avec leurs lots (`[...stockKey, 'lines']`).                                                                                                                                                                                                                                                                                   | `useStockRows`                                                                                                                                          |
| `useStockMovements(productId = null)` | Mouvements, tous ou d'un produit à tous ses emplacements (`[...stockKey, 'movements', productId]`).                                                                                                                                                                                                                                           | `MovementsTable`                                                                                                                                       |
| `useStockCounts()`                    | Comptages (`[...stockKey, 'counts']`).                                                                                                                                                                                                                                                                                                       | `StockPage` (`CountsTable`)                                                                                                                            |
| `useProductStockState()`             | Stock des produits qui en ont (`[...stockKey, 'products']`) : `quantities` (produit → quantité, tous emplacements confondus), `history` (produits ayant des mouvements), `isPending`. | `useProductStock`, `features/shopping/components/DeleteProductsDialog.tsx` |
| `useProductStock()`                   | `Map` produit → quantité en stock, tous emplacements confondus (`quantities` de `useProductStockState`).                                                                                                                                                                                                                                                | `features/shopping/pages/ShoppingListPage.tsx`, `features/shopping/hooks/use-shopping-columns.tsx`, `features/shopping/components/ShoppingForm.tsx` |
| `useStockMutations()`                 | Mutations (toutes invalident `stockKey` et `shoppingKey`, sauf `updateDelivery` : les champs changés d'une livraison, la livraison rendue écrite dans sa liste (`patchLists`), `deliveryTouchedKeys`) : `createLocation`, `updateLocation` (les champs changés ; ne recharge que les emplacements, d'où les lignes et les produits les lisent), `moveLocation`, `deleteLocation`, `add` (un produit mis en stock à un emplacement, `addToStock`), `relocate` (le stock d'un produit déplacé d'un emplacement à un autre), `deleteLine` (un produit retiré du stock à un emplacement), `move`, `setLotExpiry`, `recordCount`, `setProductStock` (les réglages changés seulement, `ProductStockPatch`), `addPurchase`, `setOrder`, `createDelivery`, `updateDelivery`, `deleteDelivery`, `setDeliveryReceived`. | composants du stock ; `ShoppingProducts`, `ShoppingForm`, `ShoppingListPage`, `OrderPanel`, `StoreMode` (achats)                                                               |

Interne : `useStockMutation(fn)` (mutation qui invalide le stock et les achats).

## pages

### `pages/StockPage.tsx`

- `StockPage()` : page `/stock` (route dans `app/router.tsx`) : `PageHeader` « Inventaire », onglets `stock` (`StockTable`), `movements` (`MovementsTable`), `counts` (`CountsTable`) via `usePageTab(STOCK_TABS)` (un changement d'onglet ne garde que `tab` : `{ only: true }`), et `StockSettings`.
- Internes :
  - `CountsTable()` : table des comptages (`useDataView` clé `stock-counts`, colonnes `useCountColumns`) ; état vide ;
  - `StockSettings()` : « Paramètres de l'inventaire » (`PageSettings`) avec `StockLocations` (usage = nombre de lignes du stock par emplacement, `countBy` sur `useStockRows`), puis `ShoppingCategories` et `ShoppingUnits` (ceux des achats), puis en dernier les `ColumnDefaults` des tableaux `stock`, `stock-lots` (« Lots d’un produit »), `stock-movements`, `stock-item-movements` (« Historique d’un produit »), `stock-counts`, `stock-count` (« Comptage ») ; interne `NO_COUNTS` ;
  - `STOCK_TABS`.

## components

### `components/StockTable.tsx`

- `StockTable()` : table du stock (`DataTable`, clé `stock`), une ligne par produit à chaque emplacement (`useStockRows`) : colonnes `useStockColumns` : « Produit » (id `label`), « Emplacement », « Catégorie » (`categoryColumn`), « Quantité » (`quantityColumn`), « Unité » (`unitColumn`), « Date de péremption » (`nextExpiry`, badge rouge / orange / gris), « Lots », « Bénéficiaires », « Périssable », « Consommable » (`consumableColumn`), « Manque », « Valeur » (dernier prix × quantité), « Description » (`noteColumn`), « Modifié le », commentaires (ceux du produit). Cellules modifiables sur place et en lot (`bulkSaver`, lignes des produits archivés ignorées) : l'emplacement (`EditableSelect` + `locationSelectProps`) déplace le stock de la ligne (`relocate`) ; libellé, catégorie (`CategoryCell`), unité (`UnitCell`), bénéficiaires (`EditableMultiSelect`, `rowPeopleKeys` / `rowPeopleOf`), périssable, description (`EditableMarkdown`) changent le produit (`updateProduct` des achats, les champs changés seulement). Lots dépliés sous la ligne (`details` → `LotsTable`) via `FoldHeading`. Totaux de chaque groupe : la valeur, quand sa colonne est affichée (`moneyGroupSummary`). Barre : « Afficher les archivés », « Compter » (`StockCountForm`, panneau large), « Ajouter au stock » (`StockAddForm`). Ligne : « Retirer 1 » (mouvement `CONSUMPTION` de 1 à son emplacement), « Consommer, ajouter, perdre… » (`StockMoveForm`), « Historique » (`MovementsTable productId`), « Modifier le produit » (`openShoppingForm`), archiver / restaurer le produit (`SHOPPING_PRODUCT`), « Retirer du stock ». Sélection : archiver les produits, « Retirer du stock ». Utilisé par `StockPage`.
- Internes : `Change` (champs du produit, ou l'emplacement), `SOON` (3 jours avant la date : « bientôt »), `productsOf(rows)` (produits des lignes, une fois chacun, pour l'archivage), `toggle(id)` (déplie les lots), `removeRows(rows, clear?)` (action « Retirer du stock » commune ligne / sélection, `deleteRowsAction`).

### `components/LotsTable.tsx`

- `LotsTable({ line, readOnly? })` : lots d'un produit à un emplacement (clé `stock-lots`, colonnes `LOT_COLUMNS`) : « Quantité » (`EditableNumber` ; l'écart part en mouvement `CORRECTION` sur ce lot), « Date de péremption » (`EditableDate` → `setLotExpiry`), « Entré le ». Modifiable en lot. Utilisé par `StockTable`.

### `components/MovementsTable.tsx`

- `MovementsTable({ productId? })` : mouvements, les plus récents d'abord (clé `stock-movements`, ou `stock-item-movements` pour un produit ; colonnes `useMovementColumns`) : « Date », « Mois » (`monthColumn`), « Produit » (id `item`), « Emplacement », « Mouvement » (pastille de la colonne), « Quantité » (`SignedAmount`, signée), « Origine » (lien vers la liste d'achats ou la fiche), « Description ». Utilisé par `StockPage` et `StockTable` (« Historique »).

### `components/StockAddForm.tsx`

- `StockAddForm({ locationId = null, onDone })` : panneau « Ajouter au stock » (`stockAddSchema`) : « Produit » (`CreatableSelect` + `itemSelectProps` sur les produits non archivés ; un nom tapé absent crée le produit, suivi en stock, `createProduct` avec `stock`), « Emplacement » (`CreatableSelect` + `useLocationSelect` ; celui du produit par défaut quand aucun n'est choisi), « Quantité », « Date de péremption » (produit périssable) ; `add`. Utilisé par `StockTable`.
- Interne : `Values`.

### `components/StockMoveForm.tsx`

- `StockMoveForm({ line, kind = 'CONSUMPTION', onDone })` : entrée ou sortie à la main du stock d'un produit à un emplacement : type (`SegmentedControl` « Consommation », « Achat », « Perte »), quantité, lot (sortie : ceux qui périment le plus tôt par défaut ; ajout : nouveau lot ou le lot de cet emplacement), date d'un nouveau lot périssable, note (`MarkdownEditor`) ; `move`. Utilisé par `StockTable`.
- Internes : `Kind` (types sans `COUNT`), `KINDS` (options du sélecteur ; la correction se fait depuis un lot).

### `components/StockCountForm.tsx`

- `StockCountForm({ onDone })` : panneau « Compter » : emplacement (ses sous-emplacements compris, `isUnderOrSelf`), table des lignes des produits non archivés (`useStockRows`, clé `stock-count`, colonnes `useCountFormColumns(counts)` : « Produit », « Emplacement », « Attendu », « Compté » saisi par `QuantityInput`), description ; « Enregistrer le comptage » envoie seulement les lignes comptées et affichées (produit, emplacement, quantité ; `recordCount`). Utilisé par `StockTable`.
- Interne : `within(id)` (emplacement dans celui choisi).

### `components/StockPurchaseForm.tsx`

- `StockPurchaseForm({ items, onDone })` : panneau « Ajouter au stock » pour des éléments de listes d'achats : une carte par élément (quantité, emplacement, date) ; « Plus tard » ou « Ajouter au stock » (`addPurchase` pour chaque ligne > 0, `useAsyncAction`). Utilisé par `useStockProposal` et `features/shopping/pages/ShoppingListPage.tsx`.
- Internes : `Line` (élément, quantité, emplacement choisi ou indéfini, date), `locationOf(line)` (emplacement choisi, sinon celui du produit, sinon — s'il est archivé — le premier non archivé), `change(index, patch)`.

### `components/StockLocations.tsx`

- `StockLocations({ usage })` : `SettingsList` en arbre des emplacements (glisser-déposer → `moveLocation`, suppression → `deleteLocation`, repli gardé sous `ordo.stock.locations` ; usage : nombre de lignes du stock à chaque emplacement). Utilisé par `StockSettings` (`StockPage`).

## hooks

### `hooks/use-location-select.tsx`

- `useLocationItems()` : définition de la liste de paramètres des emplacements (`STOCK_LOCATION`, `stockLocationSchema`, `treeItemInput`). Utilisé par `StockLocations` et `useLocationSelect`.
- `locationSelectProps(locations, keep)` : props d'un select d'emplacement en arbre (non archivés, l'actuel gardé). Utilisé par `StockTable`, `StockCountForm`.
- `useLocationSelect()` : renvoie `(keep) => props` d'un `CreatableSelect` d'emplacement, avec création d'un emplacement tapé (« Nouvel emplacement », parent parmi les emplacements). Utilisé par `StockAddForm`, `StockPurchaseForm`, `features/shopping/components/ProductStockFields.tsx`.

### `hooks/use-stock-rows.ts`

- `StockRow` : ligne du stock (`StockLine` : produit, emplacement, quantité, lots) avec les champs de son produit (libellé, catégorie, unité, bénéficiaires, conservation, description, archivage, « Manque », dernier prix, `updatedAt`) et le produit lui-même (`product`).
- `useStockRows()` : les lignes du stock, chacune avec son produit (`useStockLines` + `useShoppingData` ; une ligne dont le produit n'est pas encore chargé est laissée de côté), et `isPending`. Utilisé par `StockTable`, `StockCountForm`, `StockPage` (usage des emplacements), `useStockColumns`.

### `hooks/use-stock-proposal.ts`

- `useStockProposal()` : renvoie `(items) => void` qui ouvre « Ajouter au stock » (`StockPurchaseForm`) pour les éléments achetés dont le produit est suivi en stock **sans** ajout automatique (les autres sont ajoutés par le serveur, ou non suivis) ; rien si aucun n'est concerné. Utilisé par `ShoppingListPage`, `StoreMode`, `OrderPanel`.

### `hooks/use-stock-columns.tsx`

Colonnes des tableaux de l’inventaire, chacune lue par son tableau et par `StockSettings` (colonnes des nouvelles vues).

| Export | Rôle |
| --- | --- |
| `useMovementColumns()` | « Date », « Mois », « Produit » (id `item`), « Emplacement » (chemin, filtre en arbre), « Mouvement » (`stateColumn`, dans l'ordre de `STOCK_MOVEMENT_KINDS` ; internes `MOVEMENT_KIND_COLORS` : achat vert, consommation bleu, comptage violet, perte rouge, correction gris, et `MOVEMENT_KIND_STATES`), « Quantité », « Origine », « Description ». `MovementsTable`, `StockSettings`. |
| `LOT_COLUMNS` | « Quantité », « Date de péremption », « Entré le ». `LotsTable`. |
| `useStockColumns()` | Colonnes des lignes du stock (avec les commentaires de leur produit, `SHOPPING_PRODUCT`). `StockTable`, `StockSettings`. |
| `PERISHABLE_STATES` | États de « Périssable » (colonne et bouton d'état) : « Périssable » / « Durable », triangle orange / coche bleue, « Marquer comme périssable » / « Marquer comme durable » (`YesNoStates`). Utilisé par `StockTable`. |
| `useCountColumns()` | « Date », « Emplacement » (chemin ou « Tout le stock »), « Écarts notés », « Description ». `CountsTable`. |
| `useCountFormColumns(counts)` | « Produit », « Emplacement », « Attendu », « Compté » (`counts` : quantité comptée de chaque ligne, par son `id`). `StockCountForm`. |

Interne : `placeOf(places, id)` (chemin d'un emplacement, ou rien).

## lib

### `lib/stock-format.ts`

- `nextExpiry(line)` : première date parmi les lots d'une ligne (`YYYY-MM-DD`), ou null. Utilisé par `StockTable` (badge) et `useStockColumns` (colonne).

## Briques venues des achats

Le stock utilise, de `features/shopping` : `useShoppingData`, `useShoppingMutations` (`updateProduct`, `createProduct`), `ShoppingProduct`, `shoppingKey`, `shoppingListsKey`, `patchLists`, `deliveryTouchedKeys`, `ShoppingItem`, `usePeople`, `rowPeopleKeys`, `rowPeopleOf`, `blankInput`, `openShoppingForm`, `CategoryCell`, `UnitCell`, `categoryColumn`, `quantityColumn`, `unitColumn`, `consumableColumn`, `noteColumn`, `MISSING_STATES`. Leur description est dans [Code web : achats](shopping.md).
