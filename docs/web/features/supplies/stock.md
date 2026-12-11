# Code web : inventaire

Référence de chaque fichier de `apps/web/src/features/stock/` : requêtes et mutations du stock, page, composants, hooks et fonctions. Les fonctionnalités sont décrites dans [Inventaire](../../../features/supplies/stock.md), les règles de l'API dans [Règles du stock](../../../business-rules/supplies/stock.md). Le stock réutilise beaucoup de briques des achats : voir [Code web : achats](shopping.md).

## api

### `api/index.ts`

Types (déduits des requêtes générées) :

| Export          | Rôle                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| `StockLocation` | Emplacement (`StockLocationsQuery`).                                                                   |
| `StockLine`     | Ligne du stock : un produit à un emplacement (`productId`, `locationId`), son `id` (`produit:emplacement`), sa quantité et ses lots (`StockLinesQuery`). |
| `StockLot`      | Lot d'un produit à un emplacement.                                                                     |
| `StockMovement` | Mouvement (`StockMovementsQuery`), avec `productLabel`, `locationId`, `source`, `shoppingListId`, `listId`, `countId`. |
| `StockCount`    | Comptage (`StockCountsQuery`), avec `lines`.                                                           |

Constantes et documents :

- `stockKey` (`['stock']`) : clé des requêtes du stock. Utilisé par `StockTable` (archivage).
- Documents de requêtes (internes) : `StockLocationsDocument`, `StockLinesDocument`, `ExpiringLotsDocument`, `StockMovementsDocument` (`$productId`), `StockCountsDocument`, `ProductStockDocument`.
- Documents de mutations (internes) : `CreateLocation`, `UpdateLocation`, `MoveLocation`, `DeleteLocation`, `AddToStock`, `RelocateStock`, `DeleteStockLine`, `MoveStock`, `SetLotExpiry`, `RecordCount`, `SetProductStock`, `AddPurchase`, `SetOrder`, `CreateDelivery`, `UpdateDelivery`, `DeleteDelivery`, `SetDeliveryReceived`.

Hooks :

| Export                                | Rôle                                                                                                                                                                                                                                                                                                                                          | Utilisé par                                                                                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `useStockLocations()`                 | Emplacements (`[...stockKey, 'locations']`).                                                                                                                                                                                                                                                                                                  | `StockPage`, `StockTable`, `StockCountForm`, `StockPurchaseForm`, `StockLocations`, `use-location-select`, `use-stock-columns`, `features/shopping/components/ShoppingProducts.tsx`, `features/shopping/hooks/use-shopping-columns.tsx` |
| `useExpiringLots()` | Lots périmés ou qui périment dans `EXPIRY_SOON_DAYS` jours (`[...expiringLotsKey, aujourd’hui]` : relus au changement de jour, `useToday` ; et par ce qui recharge le stock, `stockKey`, ou change le libellé ou l’unité d’un produit, requête `expiringLots(days)` : avec date et quantité, de produits non archivés, par date), chacun avec son produit (libellé, unité) : ce que lit « Bientôt périmés », sans les lignes du stock. Type `ExpiringStockLot`. | `ExpiringLotsCard` |
| `useStockLines()`                     | Lignes du stock avec leurs lots (`[...stockKey, 'lines']`).                                                                                                                                                                                                                                                                                   | `useStockRows`                                                                                                                                          |
| `useStockMovements(productId = null)` | Mouvements, tous ou d'un produit à tous ses emplacements (`[...stockKey, 'movements', productId]`).                                                                                                                                                                                                                                           | `MovementsTable`                                                                                                                                       |
| `useStockCounts()`                    | Comptages (`[...stockKey, 'counts']`).                                                                                                                                                                                                                                                                                                       | `StockPage` (`CountsTable`)                                                                                                                            |
| `useProductStockState()`             | Stock des produits qui en ont (`[...stockKey, 'products']`) : `quantities` (produit → quantité, tous emplacements confondus), `history` (produits ayant des mouvements), `isPending`. | `useProductStock`, `features/shopping/components/DeleteProductsDialog.tsx` |
| `useProductStock()`                   | `Map` produit → quantité en stock, tous emplacements confondus (`quantities` de `useProductStockState`).                                                                                                                                                                                                                                                | `features/shopping/pages/ShoppingListPage.tsx`, `features/shopping/hooks/use-shopping-columns.tsx`, `features/shopping/components/ShoppingForm.tsx` |
| `useStockMutations()`                 | Mutations (toutes invalident `stockKey` et `shoppingKey`) : `createLocation`, `updateLocation` (les champs changés ; ne recharge que les emplacements, d'où les lignes et les produits les lisent), `moveLocation`, `deleteLocation`, `add` (un produit mis en stock à un emplacement, `addToStock`), `relocate` (le stock d'un produit déplacé d'un emplacement à un autre), `deleteLine` (un produit retiré du stock à un emplacement), `move`, `setLotExpiry`, `recordCount`, `setProductStock` (les réglages changés seulement, `ProductStockPatch`), `addPurchase`. Les commandes et leurs livraisons : `useOrderMutations` ([Code web : achats](shopping.md)). | composants du stock ; `ShoppingProducts`, `ShoppingForm` (achats)                                                               |

Interne : `useStockMutation(fn)` (mutation qui invalide le stock et les achats).

## pages

### `pages/StockPage.tsx`

- `StockPage()` : page `/stock` (route dans `app/router.tsx`) : `PageHeader` « Inventaire », onglets `stock` (`StockTable`), `products` (« Produits », `ShoppingProducts` des achats), `movements` (`MovementsTable`), `counts` (`CountsTable`) via `usePageTab(STOCK_TABS)` (un changement d'onglet ne garde que `tab` : `{ only: true }`), et `StockSettings`.
- Internes :
  - `CountsTable()` : table des comptages (`useDataView` clé `stock-counts`, colonnes `useCountColumns`) ; état vide ;
  - `StockSettings()` : « Paramètres de l'inventaire » (`PageSettings`) avec `StockLocations` (usage = nombre de lignes du stock par emplacement, `countBy` sur `useStockRows`), puis `ShoppingCategories` et `ShoppingUnits` (ceux des achats), puis en dernier les `ColumnDefaults` des tableaux `stock`, `shopping-products` (`ProductColumnDefaults` des achats), `stock-lots` (« Lots d’un produit »), `stock-movements`, `stock-item-movements` (« Historique d’un produit »), `stock-counts`, `stock-count` (« Comptage ») ; interne `NO_COUNTS` ;
  - `STOCK_TABS`.

## components

### `components/StockTable.tsx`

- `StockTable()` : table du stock (`DataTable`, clé `stock`), une ligne par produit à chaque emplacement (`useStockRows`) : colonnes `useStockColumns` : « Produit » (id `label`), « Emplacement », « Catégorie » (`categoryColumn`), « Quantité » (`quantityColumn`), « Unité » (`unitColumn`), « Date de péremption » (`nextExpiry`, `ExpiryBadge`), « Péremption » (id `expiryStatus`, `stateColumn` à `EXPIRY_STATES` sur `lineExpiryStatus` : filtre, groupe et tri par état), « Lots », « Bénéficiaires », « Périssable », « Consommable » (`consumableColumn`), « Manque », « Valeur » (dernier prix × quantité), « Description » (`noteColumn`), « Modifié le », commentaires (ceux du produit). Cellules modifiables sur place et en lot (`bulkSaver`, lignes des produits archivés ignorées) : l'emplacement (`EditableSelect` + `locationSelectProps`) déplace le stock de la ligne (`relocate`) ; libellé, catégorie (`CategoryCell`), unité (`UnitCell`), bénéficiaires (`EditableMultiSelect`, `rowPeopleKeys` / `rowPeopleOf`), périssable, description (`EditableMarkdown`) changent le produit (`updateProduct` des achats, les champs changés seulement). Lots dépliés sous la ligne (`details` → `LotsTable`) via `FoldHeading`. Barre : « Afficher les archivés », « Compter » (`StockCountForm`, panneau large), « Ajouter au stock » (`StockAddForm`). Ligne : « Retirer 1 » (mouvement `CONSUMPTION` de 1 à son emplacement), « Consommer, ajouter, perdre… » (`StockMoveForm`), « Historique » (`MovementsTable productId`), « Modifier le produit » (`openShoppingForm`), archiver / restaurer le produit (`SHOPPING_PRODUCT`), « Retirer du stock ». Sélection : archiver les produits, « Retirer du stock ». Utilisé par `StockPage`.
- Internes : `Change` (champs du produit, ou l'emplacement), `productsOf(rows)` (produits des lignes, une fois chacun, pour l'archivage), `toggle(id)` (déplie les lots), `removeRows(rows, clear?)` (action « Retirer du stock » commune ligne / sélection, `deleteRowsAction`).

### `components/ExpiryBadge.tsx`

- `ExpiryBadge({ date, today })` : date de péremption en badge dans la couleur de `expiryStatus` (rouge `FEEDBACK_COLORS.error` passée, orange `warning` bientôt, ces deux avec le triangle `WarningIcon`, gris plus tard), son état dans son infobulle et son nom accessible (« Périmé : 10 déc. », « Bientôt périmé : … », « À consommer avant : … »). Couleurs de `EXPIRY_STATES` ; interne : `STATUS_NAMES`. Utilisé par `StockTable` (colonne « Date de péremption ») et `ExpiringLotsCard`.

### `components/ExpiringLotsCard.tsx`

- `ExpiringLotsCard({ hideEmpty? })` : carte « Bientôt périmés » (`SummaryCard`, `CardList` / `CardRow` de `components/cards`, groupes « Périmés » puis « Bientôt périmés ») : les lots lus par le serveur seul (`useExpiringLots`, jamais les lignes du stock), rangés par `expiringLots` à `useToday` (change à minuit), une ligne par lot (produit, chemin de son emplacement `categoryPaths` sur `useStockLocations` ou « Sans emplacement », quantité et unité, `ExpiryBadge`), vers l'inventaire ; squelette au chargement, « Chargement impossible. » (`failed`), `EmptyState` sans lot. `hideEmpty` : rien pendant le chargement, en échec ou sans lot. Interne : `GROUP_TITLES`. Utilisé par `HomePage` (carte `expiring`) et `MyDayPage` (`hideEmpty`).

### `components/LotsTable.tsx`

- `LotsTable({ line, readOnly? })` : lots d'un produit à un emplacement (clé `stock-lots`, colonnes `LOT_COLUMNS`) : « Quantité » (`EditableNumber` ; l'écart part en mouvement `CORRECTION` sur ce lot), « Date de péremption » (`EditableDate` → `setLotExpiry`), « Entré le ». Modifiable en lot. Utilisé par `StockTable`.

### `components/MovementsTable.tsx`

- `MovementsTable({ productId? })` : mouvements, les plus récents d'abord (clé `stock-movements`, ou `stock-item-movements` pour un produit ; colonnes `useMovementColumns`) : « Date », « Mois » (`monthColumn`), « Produit » (id `item`), « Emplacement », « Mouvement » (pastille de la colonne), « Quantité » (`SignedAmount`, signée), « Origine » (lien vers la liste d'achats ou la liste), « Description ». Utilisé par `StockPage` et `StockTable` (« Historique »).

### `components/StockAddForm.tsx`

- `StockAddForm({ locationId = null, onDone })` : panneau « Ajouter au stock » (`stockAddSchema`) : « Produit » (`CreatableSelect` + `itemSelectProps` sur les produits non archivés ; un nom tapé absent crée le produit, suivi en stock, `createProduct` avec `stock`), « Emplacement » (`CreatableSelect` + `useLocationSelect` ; celui du produit par défaut quand aucun n'est choisi), « Quantité », « Date de péremption » (produit périssable) ; `add`. Utilisé par `StockTable`.
- Interne : `Values`.

### `components/StockMoveForm.tsx`

- `StockMoveForm({ line, kind = 'CONSUMPTION', onDone })` : entrée ou sortie à la main du stock d'un produit à un emplacement : type (`SegmentedControl` « Consommation », « Achat », « Perte » ; interne `Kind` : ni comptage ni retour), quantité, lot (sortie : ceux qui périment le plus tôt par défaut ; ajout : nouveau lot ou le lot de cet emplacement), date d'un nouveau lot périssable, note (`MarkdownEditor`) ; `move`. Utilisé par `StockTable`.
- Internes : `Kind` (types sans `COUNT`), `KINDS` (options du sélecteur ; la correction se fait depuis un lot).

### `components/StockCountForm.tsx`

- `StockCountForm({ onDone })` : panneau « Compter » : emplacement (ses sous-emplacements compris, `isUnderOrSelf`), table des lignes des produits non archivés (`useStockRows`, clé `stock-count`, colonnes `useCountFormColumns(counts)` : « Produit », « Emplacement », « Attendu », « Compté » saisi par `QuantityInput`), description ; « Enregistrer le comptage » envoie seulement les lignes comptées et affichées (produit, emplacement, quantité ; `recordCount`). Utilisé par `StockTable`.
- Interne : `within(id)` (emplacement dans celui choisi).

### `components/StockPurchaseForm.tsx`

- `StockPurchaseForm({ items, onDone })` : panneau « Ajouter au stock » pour des éléments de listes d'achats : une carte par élément (quantité, emplacement : par défaut celui du produit qui reçoit l'achat, `stockedProductId`, date) ; « Plus tard » ou « Ajouter au stock » (`addPurchase` pour chaque ligne > 0, `useAsyncAction`). Utilisé par `useStockProposal` et `features/shopping/pages/ShoppingListPage.tsx`.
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

- `useStockProposal()` : renvoie `(items) => void` qui ouvre « Ajouter au stock » (`StockPurchaseForm`) pour les éléments achetés dont le produit (celui reçu à la place, s'il est remplacé : `stockedProductId`) est suivi en stock **sans** ajout automatique (les autres sont ajoutés par le serveur, ou non suivis) ; rien si aucun n'est concerné. Utilisé par `ShoppingListPage`, `StoreMode`, `OrderPanel`.

### `hooks/use-stock-columns.tsx`

Colonnes des tableaux de l’inventaire, chacune lue par son tableau et par `StockSettings` (colonnes des nouvelles vues).

| Export | Rôle |
| --- | --- |
| `useMovementColumns()` | « Date », « Mois », « Produit » (id `item`), « Emplacement » (chemin, filtre en arbre), « Mouvement » (`stateColumn`, dans l'ordre de `STOCK_MOVEMENT_KINDS` ; internes `MOVEMENT_KIND_COLORS` : achat vert, consommation bleu, comptage violet, perte rouge, correction gris, retour orange, et `MOVEMENT_KIND_STATES`), « Quantité », « Origine », « Description ». `MovementsTable`, `StockSettings`. |
| `LOT_COLUMNS` | « Quantité », « Date de péremption », « Entré le ». `LotsTable`. |
| `useStockColumns()`, `stockColumns(env)`, `StockColumnsEnv` | `stockColumns` : les mêmes colonnes, sans hook, depuis ce qu’elles lisent (emplacements, catégories, unités, personnes, jour, commentaires) : construites par `useStockColumns` et par les tests. — Colonnes des lignes du stock (avec les commentaires de leur produit, `SHOPPING_PRODUCT`), dont « Péremption » (`stateColumn`, états `EXPIRY_STATES` lus à `useToday`). `StockTable`, `StockSettings`. |
| `PERISHABLE_STATES` | États de « Périssable » (colonne et bouton d'état) : « Périssable » / « Durable », triangle orange / coche bleue, « Marquer comme périssable » / « Marquer comme durable » (`YesNoStates`). Utilisé par `StockTable`. |
| `useCountColumns()` | « Date », « Emplacement » (chemin ou « Tout le stock »), « Écarts notés », « Description ». `CountsTable`. |
| `useCountFormColumns(counts)` | « Produit », « Emplacement », « Attendu », « Compté » (`counts` : quantité comptée de chaque ligne, par son `id`). `StockCountForm`. |

Interne : `placeOf(places, id)` (chemin d'un emplacement, ou rien).

## lib

### `lib/start-footers.ts`

Pied de départ des nouvelles vues (option `startFooter` de `useDataView`, voir [Tableau de données](../../components/data-table.md#les-vues-enregistrées)) : `STOCK_START_FOOTER` (« Somme » de « Valeur » : `StockTable`) ; « Valeur » étant masquée par défaut, une nouvelle vue n’a de pied que si elle est affichée dans « Colonnes des nouvelles vues ».

### `lib/stock-format.ts`

- `nextExpiry(line)` : première date parmi les lots d'une ligne (`YYYY-MM-DD`), ou null. Utilisé par `StockTable` (badge) et `useStockColumns` (colonne).
- `EXPIRY_SOON_DAYS` (3) : jours avant sa date où un lot est « bientôt périmé » (ce jour compris), pour le badge du tableau et « Bientôt périmés ».
- `ExpiryStatus` (type) et `expiryStatus(date, today)` : `EXPIRED` (date passée), `SOON` (d'aujourd'hui à `EXPIRY_SOON_DAYS` jours après, bornes comprises), `LATER`. Utilisé par `ExpiryBadge`, `expiringLots` et `lineExpiryStatus`.
- `EXPIRY_STATES` : états de « Péremption » (`ColumnState<ExpiryStatus>`), dans leur ordre : « Périmé » (`FEEDBACK_COLORS.error`), « Bientôt périmé » (`warning`), « Plus tard » (gris) ; aussi les couleurs de `ExpiryBadge`. Utilisé par `useStockColumns` et `ExpiryBadge`.
- `lineExpiryStatus(line, today)` : état de la première date des lots d'une ligne (`nextExpiry`, `expiryStatus`), `null` sans date : la colonne « Péremption ». Utilisé par `useStockColumns`. Tests : `apps/web/test/expiring-lots.test.ts`.
- `ExpiringLot<T>` (type) et `expiringLots(lots, today)` : les lots périmés puis bientôt périmés, chacun par date (puis dans l'ordre donné), avec son état et sa date ; sans date, sans quantité ou plus tard : laissés de côté (ceux d'un produit archivé ne sont pas lus : `expiringLots` de l'API). Utilisé par `ExpiringLotsCard`.

## Briques venues des achats

Le stock utilise, de `features/shopping` : `useShoppingData`, `useShoppingMutations` (`updateProduct`, `createProduct`), `ShoppingProduct`, `shoppingKey`, `ShoppingItem`, `usePeople`, `rowPeopleKeys`, `rowPeopleOf`, `blankInput`, `openShoppingForm`, `CategoryCell`, `UnitCell`, `categoryColumn`, `quantityColumn`, `unitColumn`, `consumableColumn`, `noteColumn`, `MISSING_STATES`. Leur description est dans [Code web : achats](shopping.md).
