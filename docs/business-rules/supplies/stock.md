# Règles du stock

Règles appliquées par l'API au stock : emplacements, stock des produits (lots), mouvements, réglages de stock des produits, entrées des achats et sorties des listes et listes à cocher. Sources : `apps/api/src/services/shopping/stock.ts`, `item-products.ts`, `refs.ts`, `people.ts`, `apps/api/src/graphql/modules/stock.ts`, `packages/shared/src/shopping/stock.ts`. Ce que voit l'utilisateur : [Inventaire](../../features/supplies/stock.md). Les commandes et leurs livraisons (`orders.ts`) sont décrites dans [Règles des achats](shopping.md#commandes-et-livraisons).

Toutes les données sont propres à l'espace courant. Erreurs au format commun ([Erreurs](../cross-cutting/errors.md)).

## Quantités

- Les quantités sont des décimaux (14, 5), arrondies à 5 décimales (`roundNumber`) à chaque calcul.
- Tout ce qui est en stock est un produit de l'espace : un lot appartient à un produit et à un emplacement (aucun : sans emplacement). La quantité d'un produit à un emplacement est la somme de ses lots là (`lotsQuantity`), celle d'un produit la somme de tous ses lots, lue à un seul endroit pour plusieurs produits à la fois (`quantitiesInStock`, `services/shopping/stock-quantities.ts` : le « Manque » calculé, le stock par produit, les quantités à acheter des listes ; garde eslint : pas d'autre somme des lots par produit, `groupBy` / `aggregate` de `stockLot` ou lots lus avec leur quantité dans un produit) ; elles ne sont pas stockées.
- Un lot vidé (quantité ≤ 0) est supprimé.

## Emplacements

Source : `stock.ts` (« Places »), `services/core/trees.ts`.

- Arbre à ordre manuel : créé en dernier parmi ses frères ; changé de parent, il passe en dernier ; déplacement (`moveStockLocation`) sous un parent ou à la racine, à un index (dernier sans index).
- Libellé requis, 250 caractères (`TEXT_MAX`) ; couleur facultative (`#rrggbb`).
- Modification (`updateStockLocation`, `TreeItemPatch`) : les champs changés seulement, vérifiés comme l'emplacement qu'il sera ; seuls ceux dont la valeur change sont écrits (voir [Ordre](../cross-cutting/ordering.md)).
- Parent existant (« Emplacement parent introuvable. ») et ni lui-même ni un descendant (« Un élément ne peut pas être rangé sous lui-même ni sous l’un de ses sous-éléments. »). Rien de nouveau sous un emplacement archivé.
- Un emplacement archivé ne se modifie ni ne se déplace, et n'est plus accepté comme nouveau choix (mise en stock, déplacement d'un lot, achat, réglage d'un produit) ; il reste valable là où il est déjà.
- Suppression : ses sous-emplacements remontent d'un niveau, ses lots, ses mouvements et les produits qui y allaient restent sans emplacement.

## Stock d'un produit

Source : `stock.ts` (« Stock of a product at a place »), `stockAddSchema`, `stockLotSchema`.

- Lignes du stock (`stockLines`) : chaque produit à chaque emplacement où il a des lots (ses lots, ceux qui périment le plus tôt d'abord), et chaque produit suivi en stock sans lot, à son emplacement par défaut (aucun : sans emplacement) ; produits archivés compris, dans l'ordre des produits. Clé d'une ligne : `produit:emplacement` (`stockLineKey`). Le web en montre une ligne par lot.
- Mise en stock d'un lot (`addToStock`, `stockAddSchema`) : un produit (« Produit introuvable. » ; archivé refusé) à un emplacement (existant, non archivé), une quantité facultative (0 à 999 999 ; sans quantité, le produit est seulement suivi en stock) et une date facultative. Le produit est suivi en stock dès lors (sa marque « Manque » à la main reste), son emplacement par défaut est celui donné s'il n'en avait pas ; la quantité entre comme une entrée ([Entrée](#entrée-addin) : dans son lot de la même date à cet emplacement, sinon un nouveau lot) par un mouvement « Correction » (`CORRECTION`) noté « Ajouté au stock » (`ADDED_NOTE`). Rend le lot où la quantité est allée (aucun sans quantité ou à 0) ; la mise en stock d’un achat (`addPurchase`) aussi.
- Modification d'un lot (`updateLot(id, changes)`, `StockLotPatch`, vérifiée par `stockLotSchema`) : les champs donnés seulement, vérifiés comme le lot entier ; « Lot introuvable. » ; refusée si son produit est archivé. Son emplacement (existant, non nouvellement archivé ; l'historique reste là où il a été fait) ; sa date : ses mouvements la prennent (`lotExpiresAt`) : une fois le lot disparu, ce qu'ils ont pris revient dans un lot de cette date. Arrivé à l'emplacement et à la date d'un autre lot du produit, il y est fusionné (la règle d'une entrée : un lot par date à un emplacement) : sa quantité s'ajoute à celle de l'autre, ses mouvements passent à l'autre, il est supprimé. Lu et écrit sous le verrou du produit. Rend le lot qu’il est devenu (lui-même, ou celui où il est fusionné), que la mutation `updateStockLot` rend tel qu’enregistré.
- Quantité d'un lot corrigée (`setLotQuantity(id, quantity)`, `setStockLotQuantity`) : la quantité voulue (0 à 999 999, `quantitySchema`) ; l'écart avec la quantité du lot, relue sous le verrou du produit, est écrit comme une « Correction » (entrée dans le lot, ou sortie : vidé, il est supprimé) ; la même quantité, rien. Deux corrections à la suite, ou une pendant qu'autre chose change le lot, comptent chacune depuis le lot tel qu'il est alors. Refusée si son produit est archivé ; rend l'écart (signé).
- Retrait d'un lot (`deleteLot(id)`) : le lot est supprimé avec ses mouvements (son historique) ; le produit reste suivi en stock (à 0 si c'était son dernier lot). Possible même archivé ; « Lot introuvable. ». Un produit suivi en stock sans lot cesse de l'être par son réglage « Suivi en stock » (`setProductStock`).
- Libellé, catégorie, unité, périssable, bénéficiaires, description, consommable, archivage et commentaires sont ceux du produit (voir [Règles des achats](shopping.md#produits)) ; ils se changent sur le produit, pour tous ses lots. Un produit n'a ni quantité ni date à lui : ce sont celles de ses lots.

## Mouvements

Types (`STOCK_MOVEMENT_KINDS`, noms `STOCK_MOVEMENT_LABELS`) :

| Type          | Nom              | Origine                                                                                 |
| ------------- | ---------------- | --------------------------------------------------------------------------------------- |
| `PURCHASE`    | « Achat »        | Ajout à la main, achat d'une liste d'achats.                                            |
| `CONSUMPTION` | « Consommation » | Sortie à la main, liste utilisée, liste à cocher cochée.                                |
| `LOSS`        | « Perte »        | Sortie à la main.                                                                       |
| `CORRECTION`  | « Correction »   | Quantité d'un lot changée à la main, lot mis en stock à la main (« Ajouté au stock »).  |
| `RETURN`      | « Retour »       | Sortie d'un élément d'une liste d'achats renvoyé au magasin (voir [Retours](shopping.md#retours)). |

Un mouvement est signé (positif : entrée, négatif : sortie), daté de sa création, d'un produit et de l'emplacement où il a été fait (celui de son lot alors), avec son lot (vidé si le lot a disparu) et la date de ce lot à ce moment (`lotExpiresAt`, gardée quand le lot disparaît), sa note et sa source : élément de liste d'achats, liste ou élément de liste à cocher (une au plus : contrainte `StockMovement_one_origin_check`). Source affichée (`source`) : « Liste d’achats « X » », « Liste « X » », « Liste à cocher ». Le libellé (`productLabel`) et l'unité (`unit`) de son produit sont lus avec lui. La requête `stockMovements` renvoie les 2000 plus récents (d'un produit, à tous ses emplacements, ou de tous).

### Entrée (`addIn`)

Une quantité entre dans le stock d'un produit à un emplacement, sous le verrou du produit (`lockProductStock` : `LOCKS.productStock`, par produit ; deux entrées à la fois ne font jamais deux lots d'une date ; une sortie le prend aussi) :

1. dans le lot donné (doit être un lot du produit à cet emplacement : « Lot introuvable. ») ;
2. sinon dans son lot de la même date à cet emplacement (sans date : un lot sans date ; le plus ancien s'il y en a plusieurs) ;
3. sinon dans un nouveau lot de cette date (sans date s'il n'y en a pas).

### Sortie (`takeOut`)

Une quantité sort du stock d'un produit à un emplacement (ou à tous ses emplacements : listes, listes à cocher, reprises) : du lot donné (« Lot introuvable. » s'il n'en est pas), sinon des lots qui périment le plus tôt (sans date en dernier, puis du plus ancien). On prend ce qu'il y a : si le stock est insuffisant, la sortie est partielle. Un mouvement est créé par lot touché.

### Mouvement à la main (`moveStock`)

- `stockMoveSchema` : type parmi « Achat », « Consommation », « Perte », « Correction » (pas « Retour ») ; quantité non nulle (« Quantité non nulle attendue. »), entre −999 999 et 999 999, positive sauf pour une correction (« Quantité positive attendue. ») ; note markdown de 65 536 caractères (`markdownSchema`, « Texte trop long. »), blanche → null, enregistrée telle qu'écrite.
- Produit (`productId`, « Produit introuvable. ») et emplacement (`locationId`, aucun : sans emplacement) de la ligne ; produit archivé refusé.
- Achat ou correction positive : entrée (lot donné, ou date `expiresAt`). Consommation, perte ou correction négative : sortie.
- Rien n'a pu sortir : « Il n'y en a plus en stock. ».
- Rend le produit tel qu’enregistré (son stock).

### Date d'un lot

Lue un jour (le web, `expiryStatus` de `features/stock/lib/stock-format.ts`) : une date passée est « Périmé » ; une date d'aujourd'hui à 3 jours après (`EXPIRY_SOON_DAYS`, bornes comprises : le 11, du 11 au 14) est « Bientôt périmé » ; plus tard, rien. La carte « Bientôt périmés » montre ces lots, lus par la requête `expiringLots(days)` (`expiringLotsWhere` de `services/shopping/stock.ts` : une date jusqu'à `days` jours après aujourd'hui à Paris, ceux passés compris, de 0 à 365 jours, `EXPIRING_DAYS_MAX` ; une quantité ; un produit non archivé ; par date puis du plus ancien, `LOTS_ORDER`, l'ordre des lots partout : ceux qui périment le plus tôt d'abord, ceux sans date en dernier, puis du plus ancien), rangés par le web (`expiringLots`) ; écran : voir [Inventaire › Bientôt périmés](../../features/supplies/stock.md#bientôt-périmés).

Sa date se change par `updateLot` (voir [Stock d'un produit](#stock-dun-produit)).

## Réglages de stock d'un produit

`setProductStock(id, input)` (`ProductStockPatch`, vérifié par `productStockSchema`) : les réglages changés seulement, vérifiés comme l'ensemble ; l'emplacement n'est vérifié que donné ; seuls les réglages donnés sont écrits (« Ajout auto au stock » avec « Suivi en stock », `productStockColumns` ; sa marque « Manque » à la main reste). Un nouveau produit prend ses réglages de stock à sa création (`createShoppingProduct`, argument `stock`, mêmes règles ; non donnés : non suivi, consommable, pas d'ajout auto, sans emplacement).

| Champ             | Rôle                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `stockTracked`    | « Suivi en stock » : ses achats entrent dans le stock ; à renouveler régulièrement, il manque aussi selon son stock (voir [Manque](shopping.md#produits)).                    |
| `consumable`      | « Consommable » (vrai par défaut) : sort du stock quand une liste ou une liste à cocher l'utilise ; faux pour ce qui dure (une casserole). |
| `autoStock`       | « Ajout auto au stock » : entre dans le stock tout seul une fois acheté (sinon proposé). Forcé à faux si le produit n'est pas suivi.    |
| `stockLocationId` | Emplacement par défaut ; l'emplacement actuel reste valable même archivé.                                                                  |

Produit absent : « Produit introuvable. » ; archivé : refusée (« Élément archivé : restaurez-le pour le modifier. »). Le seuil de stock d'un produit (`stockThreshold`) est un champ du produit, pas un réglage de stock : voir [Règles des achats](shopping.md#produits).

### Produit en manque

Tout produit, à renouveler régulièrement ou occasionnel, manque quand il est marqué « Manque » à la main (`ShoppingProduct.missing`) ; un produit à renouveler régulièrement et suivi en stock manque aussi selon son stock (`missingByStock`) ; un produit occasionnel jamais selon son stock, même suivi : quand sa quantité en stock, tous emplacements confondus, est sous son seuil (`stockThreshold`) ; sans seuil, ou à 0 : quand il n'en reste plus (0 ou moins). La valeur est calculée à la lecture, en un seul endroit (`productMissing` du paquet partagé, lu par `isMissing` avec `MISSING_SELECT` et le stock de `quantitiesInStock`, pour plusieurs produits à la fois par `productsMissing` : par lot dans l'API, `batchedBy`) : le champ `missing` d'un produit dans l'API, les produits en manque d'une nouvelle liste (`createShoppingList` avec `missing`). La marque à la main reste jusqu'à ce que le produit soit acheté (`productPurchaseEffects`) ou décoché ; ni sa mise en stock ni son suivi en stock ne l'effacent (garde eslint : pas de `where: { missing: true }` dans l'API).

Le même stock, tous emplacements confondus (`quantitiesInStock`), sert à lire la quantité calculée des éléments d'une liste d'achats (lue, jamais enregistrée ; une quantité tapée à la main la remplace) : les éléments d'un produit suivi en stock, régulier ou occasionnel, sont à acheter pour max(0, ce que demandent leurs listes − stock), un élément acheté gardant ce qu'il veut moins ce qui a été renvoyé et ce qui a été acheté sans entrer au stock (remplacé par un autre produit : sur le stock de celui-ci) ; un élément couvert reste à 0. Un mouvement du stock change aussitôt ce que les listes d’achats ont à acheter. Chaque liste d’achats, ouverte, close ou archivée, compte tout le stock : deux listes d’achats ne se le partagent pas, chacune le compte en entier (voir [Quantité d'un élément](shopping.md#quantité-dun-élément)). Les listes à cocher, elles, listent ce qui sert : le stock n'y change rien.

## Achats et stock

### Stock qui reçoit un achat

Un achat entre dans le stock de son produit à l'emplacement donné (aucun : sans emplacement), comme une entrée ; remplacé par un autre produit (« Remplacé par… »), dans le stock de celui-ci (`stockedProductId`). Un élément sans produit devient d'abord un produit (`productOfItem`, comme « Ajouter aux produits », suivi en stock, non marqué « Manque ») ; un produit archivé est refusé (« Élément archivé : restaurez-le pour le modifier. »). Le produit est suivi en stock dès lors, son emplacement par défaut celui donné s'il n'en avait pas.

### Ajout d'un achat (`addStockPurchase`)

`stockPurchaseSchema` : élément de liste (« Élément introuvable. ») d’une liste non archivée (« Élément archivé : restaurez-le pour le modifier. » : une liste archivée est en lecture seule), pas renvoyé (« Élément renvoyé : annulez son retour pour changer son achat. », sous `shoppingItemId`), quantité > 0 (« Quantité positive attendue. »), emplacement facultatif existant et non archivé, date facultative (sinon celle de l'élément). L'entrée est un mouvement « Achat » lié à l'élément, ajouté à la main (`manual`) : décocher l'élément ne le reprend pas.

### Ajout automatique et reprise (`syncPurchaseStock`)

- Élément coché acheté (sur la liste ou par la réception d'une livraison) : si son produit (non archivé ; celui reçu à la place, s'il est remplacé) est suivi en stock **et** en ajout automatique, et que l'élément n'a encore aucun mouvement « Achat » (un ajout à la main par « Ajouter au stock » compte : l'achat n'entre pas deux fois), il entre : sa quantité (1 sans quantité ou à 0), à l'emplacement du produit, à la date de l'élément.
- Élément décoché : les mouvements ajoutés automatiquement pour cet élément sont repris : les entrées ressortent de leur lot (ce qu'il n'a plus, des lots du produit qui périment le plus tôt à l'emplacement du mouvement, puis ailleurs), les sorties rentrent dans leur lot (où qu'il ait été déplacé), ou, s'il a disparu, dans un lot de sa date (`lotExpiresAt`) à l'emplacement du mouvement ; ces mouvements sont supprimés, sans correction écrite : rien ne reste dans l'historique (une correction saisie à la main reste). Ceux ajoutés à la main par « Ajouter au stock » (`manual`) restent : l'achat a bien eu lieu. Les mouvements d'avant cette distinction ne se distinguent pas : ils sont tous repris.
- Achat changé (sa quantité achetée, le produit reçu à la place : `restockPurchase`) : ses entrées « Achat » ajoutées automatiquement sont reprises comme au décochage, puis il entre de nouveau comme il est maintenant ; celles ajoutées à la main restent.

### Retour d'un élément (`returnStock`)

Un élément renvoyé (voir [Retours](shopping.md#retours)) sort du stock la quantité renvoyée (vide : tout) par des mouvements « Retour » liés à lui, des lots qui périment le plus tôt, de chaque produit où ses mouvements « Achat » sont entrés, jamais plus que ce qui y est entré ; rien d'un produit archivé. Changé ou annulé, ses mouvements « Retour » sont d'abord repris (comme au décochage, sans trace), puis la nouvelle quantité sort (rien, annulé).

### Quantité en stock d'un produit

`productStock` : pour chaque produit qui a des lots ou un historique, la somme de ses lots à tous ses emplacements et s'il a des mouvements (`history`) (`stockByProduct`). Écran : voir [Inventaire](../../features/supplies/stock.md#lien-avec-les-achats).

## Listes et listes à cocher

Voir aussi [Listes](lists.md).

- Sortie d'un produit (`consumeProduct`) : prend sur ses lots de tous ses emplacements, ceux qui périment le plus tôt d'abord, comme une sortie (chaque mouvement à l'emplacement de son lot) ; partielle si le stock manque ; rien d'un produit archivé.
- Utiliser une liste (`useList(listId, multiplier)`) : multiplicateur > 0 (« Multiplicateur positif attendu. »), 999 au plus (« 999 au plus. ») ; liste archivée refusée (« Liste introuvable. » si absente), liste en brouillon aussi (« Liste en brouillon : rendez-la active pour l’utiliser. », `DRAFT_LIST_USED_MESSAGE`). La liste est dépliée (les listes qu'elle contient, leurs multiplicateurs multipliés, voir [Listes](lists.md#utiliser-une-liste-stock)) ; les éléments consommables, liés à un produit et avec une quantité sont additionnés par produit, et chaque produit sort sa quantité (mouvement « Consommation » lié à la liste). Renvoie le nombre de produits sortis et les libellés de ceux qui manquaient (`short`).
- Liste à cocher (`syncChecklistStock`) : élément consommable, lié à un produit, avec une quantité. Coché : sort sa quantité (une seule fois, s'il n'a pas déjà de mouvement). Décoché, retiré, liste refaite, ou modifié coché (produit, quantité, consommable) : ce qu'il avait sorti est repris comme un achat décoché (`releaseChecklistStock`), quoi qu'il soit devenu.

## Commentaires et archivage

- Les commentaires du stock sont ceux du produit ([Commentaires](../cross-cutting/comments.md)).
- Le stock d'un produit archivé (`SHOPPING_PRODUCT`, mutation générique) est en lecture seule : ni mise en stock, ni déplacement ou date d'un lot, ni mouvement ; il ne reçoit plus d'achats ni de consommations. Emplacements archivés par la liste de paramètres (`STOCK_LOCATION`). Voir [Archivage](../cross-cutting/archiving.md).

## Tâches de fond

Aucune.
