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
| `StockMovement` | Mouvement (`StockMovementsQuery`), avec `productLabel`, `unit` (celle de son produit), `locationId`, `source`, `shoppingListId`, `listId`. |

Constantes et documents :

- `stockKey` (`['stock']`) : clé des requêtes du stock. Utilisé par `StockTable` (archivage).
- Documents de requêtes (internes) : `StockLocationsDocument`, `StockLinesDocument`, `ExpiringLotsDocument`, `StockMovementsDocument` (`$productId`), `ProductStockDocument`.
- Documents de mutations (internes) : `CreateLocation`, `UpdateLocation`, `MoveLocation`, `DeleteLocation`, `AddToStock`, `UpdateLot`, `SetLotQuantity`, `DeleteLot`, `MoveStock`, `SetProductStock`, `AddPurchase`, `SetOrder`, `CreateDelivery`, `UpdateDelivery`, `DeleteDelivery`, `SetDeliveryReceived`.

Hooks :

| Export                                | Rôle                                                                                                                                                                                                                                                                                                                                          | Utilisé par                                                                                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `useStockLocations()`                 | Emplacements (`[...stockKey, 'locations']`).                                                                                                                                                                                                                                                                                                  | `StockPage`, `StockTable`, `StockPurchaseForm`, `StockLocations`, `use-location-select`, `use-stock-columns`, `features/shopping/components/ShoppingProducts.tsx`, `features/shopping/hooks/use-shopping-columns.tsx` |
| `useExpiringLots()` | Lots périmés ou qui périment dans `EXPIRY_SOON_DAYS` jours (`[...expiringLotsKey, aujourd’hui]` : relus au changement de jour, `useToday` ; et par ce qui recharge le stock, `stockKey`, ou change le libellé ou l’unité d’un produit, requête `expiringLots(days)` : avec date et quantité, de produits non archivés, par date), chacun avec son produit (libellé, unité) : ce que lit « Bientôt périmés », sans les lignes du stock. Type `ExpiringStockLot`. | `ExpiringLotsCard` |
| `useStockLines()`                     | Lignes du stock avec leurs lots (`[...stockKey, 'lines']`).                                                                                                                                                                                                                                                                                   | `useStockRows`                                                                                                                                          |
| `useStockMovements(productId = null)` | Mouvements, tous ou d'un produit à tous ses emplacements (`[...stockKey, 'movements', productId]`).                                                                                                                                                                                                                                           | `MovementsTable`                                                                                                                                       |
| `useProductStockState()`             | Stock des produits qui en ont (`[...stockKey, 'products']`) : `quantities` (produit → quantité, tous emplacements confondus), `history` (produits ayant des mouvements), `isPending`. | `useProductStock`, `features/shopping/components/DeleteProductsDialog.tsx`, `ShoppingProducts`, `ShoppingForm` (« Manque » selon le stock, une fois lu) |
| `useProductStock()`                   | `Map` produit → quantité en stock, tous emplacements confondus (`quantities` de `useProductStockState`).                                                                                                                                                                                                                                                | `features/shopping/components/ShoppingItemsTable.tsx`, `features/shopping/hooks/use-shopping-columns.tsx` |
| `useStockMutations()`                 | Mutations (toutes invalident `stockKey` et `shoppingKey`) : `createLocation`, `updateLocation` (les champs changés ; ne recharge que les emplacements, d'où les lignes et les produits les lisent), `moveLocation`, `deleteLocation`, `add` (un lot mis en stock, `addToStock`), `updateLot` (les champs changés d'un lot : emplacement, date, `updateStockLot`), `deleteLot` (un lot retiré du stock avec son historique, `deleteStockLot`), `setLotQuantity` (la quantité tapée d'un lot : le serveur écrit l'écart comme une correction, `setStockLotQuantity`), `move`, `setProductStock` (les réglages changés seulement, `ProductStockPatch`), `addPurchase`. Les commandes et leurs livraisons : `useOrderMutations` ([Code web : achats](shopping.md)). | composants du stock ; `ShoppingProducts`, `ShoppingForm` (achats)                                                               |

Interne : `useStockMutation(fn)` (mutation qui invalide le stock et les achats).

## pages

### `pages/StockPage.tsx`

- `StockPage()` : page `/stock` (route dans `app/router.tsx`) : `PageHeader` « Inventaire », onglets `products` (« Produits », `ShoppingProducts` des achats, par défaut), `stock` (`StockTable`), `movements` (`MovementsTable`) via `usePageTab(STOCK_TABS)` (un changement d'onglet ne garde que `tab` : `{ only: true }`), et `StockSettings`.
- Internes :
  - `StockSettings()` : « Paramètres de l'inventaire » (`PageSettings`) avec `StockLocations` (usage = nombre de lignes du stock, des lots, par emplacement, `countBy` sur `useStockRows`), puis `ShoppingCategories` et `ShoppingUnits` (ceux des achats), puis en dernier les `ColumnDefaults` des tableaux `stock`, `shopping-products` (`ProductColumnDefaults` des achats), `stock-movements`, `stock-item-movements` (« Historique d’un produit ») ;
  - `STOCK_TABS` (le premier : l'onglet par défaut).

## components

### `components/StockTable.tsx`

- `StockTable()` : table du stock (`DataTable`, clé `stock`), une ligne par lot (`useStockRows`) : colonnes `useStockColumns` : « Produit » (id `label`), « Emplacement », « Quantité » (`EditableNumber`, l'unité du produit en `suffix`), « Date de péremption » (id `expiresAt`, `EditableDate`), « Péremption » (id `expiryStatus`, `stateColumn` à `EXPIRY_STATES` sur `lotExpiryStatus` : filtre, groupe et tri par état), « Catégorie » (`categoryColumn`), « Bénéficiaires », « Périssable », « Consommable » (`consumableColumn`), « Manque », « Valeur » (dernier prix × quantité, au centime : `productCents`), « Description » (`noteColumn`), « Entré le » (`createdAt`), « Modifié le », commentaires (ceux du produit). Cellules modifiables sur place et en lot (`bulkSaver`, lignes des produits archivés ignorées) : l'emplacement (`EditableSelect` + `locationSelectProps`) déplace le lot (`updateLot`) ou, sans lot, change l'emplacement par défaut du produit (`setProductStock`) ; la quantité tapée part telle quelle (`setLotQuantity` : le serveur compte l'écart avec le lot et l'écrit comme une correction ; sans lot : un mouvement `CORRECTION` qui crée un lot) ; la date (`updateLot`, lecture seule sans lot) ; libellé, catégorie (`CategoryCell`), bénéficiaires (`EditableMultiSelect`, `rowPeopleKeys` / `rowPeopleOf`), périssable, description (`EditableMarkdown`) changent le produit (`updateProduct` des achats, les champs changés seulement). Ligne d'ajout (`addRow` → `StockAddRow`, au bout du tableau et de chaque groupe ; groupé par emplacement, celui du groupe proposé). Barre : « Afficher les archivés », « Ajouter au stock » (focus du champ produit de la ligne d'ajout, `STOCK_ADD_FIELD`). Ligne : « Retirer 1 » (mouvement `CONSUMPTION` de 1 sur son lot ; aucune sans lot), « Consommer, ajouter, perdre… » (`StockMoveForm`, un lot), « Historique » (`MovementsTable productId`), « Modifier le produit » (`openShoppingForm`), archiver / restaurer le produit (`SHOPPING_PRODUCT`), « Retirer du stock » (`deleteLot` ; sans lot, `setProductStock` « Suivi en stock » à faux ; absente sur une ligne sans lot d'un produit archivé). Sélection : archiver les produits, « Retirer du stock » (sans les lignes sans lot de produits archivés). Utilisé par `StockPage`.
- Internes : `Change` (champs du produit, ou l'emplacement, la quantité, la date du lot), `productsOf(rows)` (produits des lignes, une fois chacun, pour l'archivage), `removable(row)` (un lot, ou une ligne sans lot d'un produit non archivé), `focusAddRow()`, `removeRows(rows, clear?)` (action « Retirer du stock » commune ligne / sélection, `deleteRowsAction`).

### `components/StockAddRow.tsx`

- `StockAddRow({ locationId? })` : ligne d'ajout du stock : « Produit » (`CreatableSelect` + `itemSelectProps` sur les produits non archivés, id `STOCK_ADD_FIELD` ; un nom tapé absent crée le produit, suivi en stock, `createProduct` avec `stock`), « Emplacement » (`CreatableSelect` + `useLocationSelect` ; celui du produit quand aucun n'est choisi, `locationId` du groupe proposé), « Quantité » (`QuantityInput`, l'unité du produit), « Date de péremption » (`DateField`), « Ajouter » (ou Entrée dans la quantité seulement : dans les choix, Entrée choisit l'option ; désactivé sans produit ni quantité > 0) : `add` (`addToStock`) ; le produit et l'emplacement restent, la quantité et la date se vident. Utilisé par `StockTable`.
- `STOCK_ADD_FIELD` : id de son champ produit. Utilisé par `StockTable`.

### `components/ExpiryBadge.tsx`

- `ExpiryBadge({ date, today })` : date de péremption en badge dans la couleur de `expiryStatus` (rouge `FEEDBACK_COLORS.error` passée, orange `warning` bientôt, ces deux avec le triangle `WarningIcon`, gris plus tard), son état dans son infobulle et son nom accessible (« Périmé : 10 déc. », « Bientôt périmé : … », « À consommer avant : … »). Couleurs de `EXPIRY_STATES` ; interne : `STATUS_NAMES`. Utilisé par `ExpiringLotsCard`.

### `components/ExpiringLotsCard.tsx`

- `ExpiringLotsCard({ hideEmpty? })` : carte « Bientôt périmés » (`SummaryCard`, `CardList` / `CardRow` de `components/cards`, groupes « Périmés » puis « Bientôt périmés ») : les lots lus par le serveur seul (`useExpiringLots`, jamais les lignes du stock), rangés par `expiringLots` à `useToday` (change à minuit), une ligne par lot (produit, chemin de son emplacement `categoryPaths` sur `useStockLocations` ou « Sans emplacement », quantité et unité, `ExpiryBadge`), vers l'onglet « Stock » de l'inventaire (`STOCK_LOTS_PATH`, comme le lien de la carte) ; squelette au chargement, « Chargement impossible. » (`failed`), `EmptyState` sans lot. `hideEmpty` : rien pendant le chargement, en échec ou sans lot. Interne : `GROUP_TITLES`. Utilisé par `HomePage` (carte `expiring`) et `MyDayPage` (`hideEmpty`).

### `components/MovementsTable.tsx`

- `MovementsTable({ productId? })` : mouvements, les plus récents d'abord (clé `stock-movements`, ou `stock-item-movements` pour un produit ; colonnes `useMovementColumns`) : « Date », « Mois » (`monthColumn`), « Produit » (id `item`), « Emplacement », « Mouvement » (pastille de la colonne), « Quantité » (`SignedAmount`, signée, avec l'unité du produit), « Origine » (lien vers la liste d'achats ou la liste), « Description ». Utilisé par `StockPage` et `StockTable` (« Historique »).

### `components/StockMoveForm.tsx`

- `StockMoveForm({ row, kind = 'CONSUMPTION', onDone })` : entrée ou sortie à la main d'un lot : rappel « Dans ce lot : … », type (`SegmentedControl` « Consommation », « Achat », « Perte »), quantité, note (`MarkdownEditor`) ; `move` sur le lot (`lotId`). Utilisé par `StockTable`.
- Internes : `Kind` (types sans `CORRECTION` ni `RETURN`), `KINDS` (options du sélecteur ; la correction se fait en changeant la quantité du lot).

### `components/StockPurchaseForm.tsx`

- `StockPurchaseForm({ items, onDone })` : panneau « Ajouter au stock » pour des éléments de listes d'achats : une carte par élément (quantité, emplacement : par défaut celui du produit qui reçoit l'achat, `stockedProductId`, date) ; « Plus tard » ou « Ajouter au stock » (`addPurchase` pour chaque ligne > 0, `useAsyncAction`). Utilisé par `useStockProposal` et `features/shopping/pages/ShoppingListPage.tsx`.
- Internes : `Line` (élément, quantité, emplacement choisi ou indéfini, date), `locationOf(line)` (emplacement choisi, sinon celui du produit, sinon — s'il est archivé — le premier non archivé), `change(index, patch)`.

### `components/StockLocations.tsx`

- `StockLocations({ usage })` : `SettingsList` en arbre des emplacements (glisser-déposer → `moveLocation`, suppression → `deleteLocation`, repli gardé sous `ordo.stock.locations` ; usage : nombre de lignes du stock à chaque emplacement). Utilisé par `StockSettings` (`StockPage`).

## hooks

### `hooks/use-location-select.tsx`

- `useLocationItems()` : définition de la liste de paramètres des emplacements (`STOCK_LOCATION`, `stockLocationSchema`, `treeItemInput`). Utilisé par `StockLocations` et `useLocationSelect`.
- `locationSelectProps(locations, keep)` : props d'un select d'emplacement en arbre (non archivés, l'actuel gardé). Utilisé par `StockTable`.
- `useLocationSelect()` : renvoie `(keep) => props` d'un `CreatableSelect` d'emplacement, avec création d'un emplacement tapé (« Nouvel emplacement », parent parmi les emplacements). Utilisé par `StockAddRow`, `StockPurchaseForm`, `features/shopping/components/ProductStockFields.tsx`.

### `hooks/use-stock-rows.ts`

- `StockRow` : ligne du stock : un lot (`lot`, son `id`, `quantity`, `expiresAt`, `createdAt`, `productId`, `locationId`) avec les champs de son produit (libellé, catégorie, unité, bénéficiaires, conservation, description, archivage, « Manque », dernier prix, `updatedAt`) et le produit lui-même (`product`) ; un produit suivi en stock sans lot : une ligne sans lot (`lot` nul, `id` de sa ligne `produit:emplacement`, à 0, sans date).
- `useStockRows()` : les lignes du stock, une par lot, chacune avec son produit (`useStockLines` + `useShoppingData` ; une ligne dont le produit n'est pas encore chargé est laissée de côté), et `isPending`. Utilisé par `StockTable`, `StockPage` (usage des emplacements), `useStockColumns`.

### `hooks/use-stock-proposal.ts`

- `useStockProposal()` : renvoie `(items) => void` qui ouvre « Ajouter au stock » (`StockPurchaseForm`) pour les éléments achetés dont le produit (celui reçu à la place, s'il est remplacé : `stockedProductId`) est suivi en stock **sans** ajout automatique (les autres sont ajoutés par le serveur, ou non suivis) ; rien si aucun n'est concerné. Utilisé par `ShoppingListPage`, `StoreMode`, `OrderPanel`.

### `hooks/use-stock-columns.tsx`

Colonnes des tableaux de l’inventaire, chacune lue par son tableau et par `StockSettings` (colonnes des nouvelles vues).

| Export | Rôle |
| --- | --- |
| `useMovementColumns()` | « Date », « Mois », « Produit » (id `item`), « Emplacement » (chemin, filtre en arbre), « Mouvement » (`stateColumn`, dans l'ordre de `STOCK_MOVEMENT_KINDS`, filtrable : les seules corrections ; internes `MOVEMENT_KIND_COLORS` : achat vert, consommation bleu, perte rouge, correction gris, retour orange, et `MOVEMENT_KIND_STATES`), « Quantité » (avec l'unité du produit), « Origine », « Description ». `MovementsTable`, `StockSettings`. |
| `useStockColumns()`, `stockColumns(env)`, `StockColumnsEnv` | `stockColumns` : les mêmes colonnes, sans hook, depuis ce qu’elles lisent (emplacements, catégories, personnes, jour, commentaires) : construites par `useStockColumns` et par les tests. — Colonnes des lots du stock (avec les commentaires de leur produit, `SHOPPING_PRODUCT`), dont « Quantité » (avec l'unité du produit) et « Péremption » (`stateColumn`, états `EXPIRY_STATES` lus à `useToday`). `StockTable`, `StockSettings`. |
| `PERISHABLE_STATES` | États de « Périssable » (colonne et bouton d'état) : « Périssable » / « Durable », triangle orange / coche bleue, « Marquer comme périssable » / « Marquer comme durable » (`YesNoStates`). Utilisé par `StockTable`. |

Interne : `placeOf(places, id)` (chemin d'un emplacement, ou rien).

## lib

### `lib/start-footers.ts`

Pied de départ des nouvelles vues (option `startFooter` de `useDataView`, voir [Tableau de données](../../components/data-table.md#les-vues-enregistrées)) : `STOCK_START_FOOTER` (« Somme » de « Valeur » : `StockTable`) ; « Valeur » étant masquée par défaut, une nouvelle vue n’a de pied que si elle est affichée dans « Colonnes des nouvelles vues ».

### `lib/stock-format.ts`

- `EXPIRY_SOON_DAYS` (3) : jours avant sa date où un lot est « bientôt périmé » (ce jour compris), pour le badge du tableau et « Bientôt périmés ».
- `ExpiryStatus` (type) et `expiryStatus(date, today)` : `EXPIRED` (date passée), `SOON` (d'aujourd'hui à `EXPIRY_SOON_DAYS` jours après, bornes comprises), `LATER`. Utilisé par `ExpiryBadge`, `expiringLots` et `lotExpiryStatus`.
- `EXPIRY_STATES` : états de « Péremption » (`ColumnState<ExpiryStatus>`), dans leur ordre : « Périmé » (`FEEDBACK_COLORS.error`), « Bientôt périmé » (`warning`), « Plus tard » (gris) ; aussi les couleurs de `ExpiryBadge`. Utilisé par `useStockColumns` et `ExpiryBadge`.
- `lotExpiryStatus(lot, today)` : état de la date d'un lot (`expiryStatus`), `null` sans date : la colonne « Péremption ». Utilisé par `useStockColumns`. Tests : `apps/web/test/expiring-lots.test.ts`.
- `ExpiringLot<T>` (type) et `expiringLots(lots, today)` : les lots périmés puis bientôt périmés, chacun par date (puis dans l'ordre donné), avec son état et sa date ; sans date, sans quantité ou plus tard : laissés de côté (ceux d'un produit archivé ne sont pas lus : `expiringLots` de l'API). Utilisé par `ExpiringLotsCard`.

## Briques venues des achats

Le stock utilise, de `features/shopping` : `useShoppingData`, `useShoppingMutations` (`updateProduct`, `createProduct`), `ShoppingProduct`, `shoppingKey`, `ShoppingItem`, `usePeople`, `rowPeopleKeys`, `rowPeopleOf`, `blankInput`, `openShoppingForm`, `CategoryCell`, `categoryColumn`, `consumableColumn`, `noteColumn`, `MISSING_STATES`. Leur description est dans [Code web : achats](shopping.md).
