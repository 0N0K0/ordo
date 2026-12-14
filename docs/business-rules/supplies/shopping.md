# Règles des achats

Règles appliquées par l'API aux produits, aux listes d'achats, éléments, commandes, livraisons et paramètres des achats. Sources : `apps/api/src/services/shopping/shopping.ts`, `orders.ts`, `entry-links.ts`, `purchases.ts`, `holders.ts`, `item-products.ts`, `refs.ts`, `people.ts`, `lists.ts` (`createShoppingListFrom`), `apps/api/src/graphql/modules/shopping.ts`, `orders.ts` et `stock.ts`, `packages/shared/src/shopping/shopping.ts`, `orders.ts` et `stock.ts`. Ce que voit l'utilisateur : [Achats](../../features/supplies/shopping.md).

Toutes les données sont propres à l'espace de travail courant (colonne `workspaceId`, voir [Espaces et accès](../cross-cutting/workspaces-and-access.md)). Les erreurs suivent le format commun ([Erreurs](../cross-cutting/errors.md)) : « X introuvable. » (NOT_FOUND), « Élément archivé : restaurez-le pour le modifier. » (BAD_USER_INPUT, sous le champ quand il y en a un).

## Limites et formats communs

Source : `packages/shared/src/shopping/shopping.ts`.

| Champ                                             | Règle                                                                    | Message                                                                           |
| ------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| Libellé d'un produit ou d'un élément              | Requis, 250 caractères (`TEXT_MAX`), espaces retirés        | « Le libellé est requis. », « 250 caractères maximum. »                           |
| Libellé d'une liste                               | Requis, 250 caractères (`shoppingListLabelSchema`)                       | idem                                                                              |
| Libellé d'une catégorie                           | Requis, 250 caractères                                                   | idem                                                                              |
| Libellé d'un magasin, mode de conservation, unité | Requis, 250 caractères (`labelFormSchema`)                               | idem                                                                              |
| Quantité, seuil de stock d'un produit             | Nombre, 0 à 999 999, facultatif                                          | « Nombre attendu. », « Quantité positive attendue. », « Quantité trop grande. »   |
| Renouvellement d'un produit                       | `REGULAR` (« À renouveler régulièrement », par défaut) ou `OCCASIONAL` (« Occasionnel ») | —                                                                    |
| Unité                                             | Identifiant d'une unité des paramètres, facultatif (`unitIdSchema`) ; archivée : refusée si nouvellement choisie | « Élément archivé : restaurez-le pour le modifier. » |
| Note (description)                                | Markdown facultatif, 65 536 caractères (`itemNoteSchema`) ; blanc → null | « Texte trop long. »                                                              |
| Prix unitaire                                     | 0 à 9 999 999, facultatif                                                | « Montant attendu. », « Le prix ne peut pas être négatif. », « Prix trop grand. » |
| Lien                                              | URL http ou https, ou vide (→ null)                                      | « Lien invalide (http ou https). »                                                |
| Bénéficiaires                                     | 50 membres et 50 relations au plus                                       | —                                                                                 |
| Date de péremption                                | `YYYY-MM-DD` ou null                                                     | —                                                                                 |

Ces limites (unité, note, quantité) sont les mêmes pour les listes et le stock, par les mêmes schémas (`unitIdSchema`, `itemNoteSchema`, `quantitySchema`, `packages/shared/src/shopping/shopping.ts`).

Stockage : quantité et seuil de stock en décimal (14, 5), prix en décimal (15, 5) : 5 décimales.

## Paramètres : catégories, magasins, modes de conservation, unités

Source : `apps/api/src/services/shopping/shopping.ts`, `services/core/trees.ts`, `services/core/labels.ts`.

### Catégories (arbre)

- Créée en dernier parmi ses sœurs ; déplacée sous un autre parent, elle passe en dernier. Déplacement (`moveShoppingCategory`) sous un parent ou à la racine, à un index (dernier sans index), en gardant nom et couleur. Les catégories rangent les produits : tout produit peut en prendre une.
- Le parent doit exister (« Catégorie parente introuvable. ») et ne pas être la catégorie ni une descendante (« Un élément ne peut pas être rangé sous lui-même ni sous l’un de ses sous-éléments. », sous `parentId`).
- Rien de nouveau sous un parent archivé (le parent actuel reste valable). Une catégorie archivée ne se modifie ni ne se déplace.
- Couleur facultative (`#rrggbb`) ; l’affichage d’une sous-catégorie sans couleur : voir [Paramètres des achats](../../features/supplies/shopping.md#paramètres-des-achats).
- Modification (`updateShoppingCategory`, `ShoppingCategoryPatch`) : les champs changés seulement, vérifiés comme la catégorie entière (voir [Ordre](../cross-cutting/ordering.md)).
- Suppression : ses sous-catégories remontent d'un niveau (sous son parent), ses produits, éléments, éléments de listes et de listes à cocher restent sans catégorie.
- Usage d'une catégorie (`categoryUsage`, requête `shoppingCategoryUsage`) : le nombre de lignes de ces cinq sortes qui la désignent (archivées comprises), comme celui d'une unité.

### Magasins et modes de conservation

- Liste à ordre manuel, créé en dernier, libellé unique dans l'espace : « Un magasin porte déjà ce libellé. » / « Un mode de conservation porte déjà ce libellé. » (CONFLICT).
- Couleur requise (`labelFormSchema`). Un élément archivé ne se modifie pas.
- Suppression : les produits, éléments (et éléments de listes) qui l'utilisaient restent sans magasin / sans mode.

### Unités

- Même service de libellés, libellé unique (« Une unité porte déjà ce libellé. ») ; une unité n'a pas de couleur : son libellé seul (`shoppingUnitSchema`, entrées `LabelInput` / `LabelPatch`) et son image (sans image : ses initiales). Une couleur donnée à son apparence (`setSettingsItemLook`) est refusée : « Les éléments de cette liste n’ont pas de couleur. » (sous `color`).
- Les produits, les éléments des listes d'achats, les éléments des listes et les éléments des listes à cocher désignent leur unité par son identifiant (`unitId`, clé étrangère) ; l'API donne aussi son libellé (`unit`). Renommer une unité : toutes ses lignes montrent le nouveau libellé, rien n'est réécrit.
- Supprimer une unité la retire de tout ce qui l'avait (`onDelete: SetNull` ; leur quantité reste).
- Usage d'une unité (`unitUsage`, requête `shoppingUnitUsage`) : le nombre de lignes de ces cinq sortes qui la désignent (archivées comprises) ; même forme que celui des catégories (`ShoppingUsage` : `id`, `count`).
- Un nouvel espace commence avec les unités `DEFAULT_SHOPPING_UNITS` (« pièce », « kg », « g », « L », « cl », « boîte », « paquet », « bouteille », « sachet », « lot », « rouleau », « carton », « paire »), si l'espace n'en a aucune (`services/workspaces/workspaces.ts`).

### Archivage des paramètres

Catégories, magasins, modes, unités et emplacements sont des listes de paramètres archivables par la mutation générique ([Archivage](../cross-cutting/archiving.md)). Règle commune des valeurs choisies (`services/shopping/refs.ts`, `assertActiveRefs`) : une catégorie, un magasin, un mode, un emplacement, un produit (archivé : `assertProductsActive`) ou une unité **archivés** sont refusés quand on les choisit de nouveau, mais restent valables sur un élément qui les a déjà. L'unité suit la même règle, par son identifiant (`SHOPPING_UNIT`), et doit être une unité de l'espace (« Unité introuvable. »).

## Produits

Les produits de l’espace : chaque produit est une ligne de `ShoppingProduct`, rangée par sa catégorie (l'arbre des catégories des achats), sans autre groupe. Les listes regroupent des produits pour les ajouter ensemble (voir [Listes](lists.md)).

### Création et modification

- Champs : ceux d'un élément sans sa date ni sa quantité tapée à la main (un produit n'a ni quantité ni date : celles de ses lots en stock et de ses éléments) + `renewal` (renouvellement) + `missing` (« Manque » à la main) + `stockThreshold` (seuil de stock) ; à la création, ses réglages de stock en plus (`createShoppingProduct`, argument `stock` : voir [Règles du stock](stock.md#réglages-de-stock-dun-produit)).
- La catégorie, le magasin et le mode doivent exister (« Catégorie introuvable. », « Magasin introuvable. », « Mode de conservation introuvable. ») et ne pas être nouvellement archivés.
- Modification refusée pour un produit archivé (« Produit introuvable. » s'il n'existe pas).
- Non périssable : le mode de conservation (et la date de péremption d'un élément) sont mis à null, quoi qu'on envoie.
- Les bénéficiaires sont vérifiés comme des bénéficiaires : tout contributeur, toute relation (`assertPeople` → `assertBeneficiaries`, voir [Personnes](../cross-cutting/people.md)).
- Modifier un produit ne change pas les listes déjà faites (elles en ont une copie).
- Modification (`updateShoppingProduct`, `ShoppingProductPatch`) : les champs changés seulement (un `null` vide un champ facultatif, le seuil de stock compris), vérifiés comme le produit entier ; ce à quoi renvoient les champs donnés est vérifié (catégorie, magasin, mode, unité, bénéficiaires ; ceux qu'il garde restent valables), seules leurs colonnes sont écrites (le mode avec « périssable ») ; rend le produit.

### Renouvellement et seuil de stock

- `renewal` : `REGULAR` (« À renouveler régulièrement » : le lait, consommé chaque jour ; par défaut) ou `OCCASIONAL` (« Occasionnel » : la pâte feuilletée, achetée quand une liste en demande).
- Un produit occasionnel se marque manquant à la main comme un autre, mais ne manque jamais selon son stock (même suivi en stock) ; rendu occasionnel, il garde sa marque à la main.
- `stockThreshold` : quantité en stock, tous emplacements confondus, dans l'unité du produit, sous laquelle un produit suivi en stock manque (aucun, ou 0 : quand il n'en reste plus) ; 0 à 999 999 ou vide ; contrainte de la base `ShoppingProduct_stockThreshold_check` (pas négatif).

### Manque

- Un produit manque (`missing` lu de l'API, calculé par `productMissing`, un seul endroit) quand il est marqué « Manque » à la main (tout produit) ; à renouveler régulièrement et suivi en stock, aussi quand sa quantité en stock, tous emplacements confondus, est sous son seuil (sans seuil, ou à 0 : quand il n'en reste plus, 0 ou moins ; `missingByStock`, voir [Règles du stock](stock.md#produit-en-manque)) ; un produit occasionnel jamais selon son stock.
- `setShoppingProductsMissing(ids, missing)` : tous les produits doivent exister et ne pas être archivés ; tous sont marqués (ou démarqués) en une écriture, quel que soit leur renouvellement ou leur suivi en stock (démarqué, un produit à renouveler régulièrement suivi en stock sous son seuil manque encore selon son stock).
- Cocher acheté un élément issu d'un produit : le produit n'est plus marqué manquant, `lastPurchasedAt` = maintenant, `lastPrice` = prix unitaire de l'élément (s'il en a un). Décocher : le produit est marqué manquant de nouveau s'il est à renouveler régulièrement et non suivi en stock (`MISSING_AGAIN` ; jamais un produit occasionnel, qui ne manque que coché à la main ; un produit suivi en stock manque selon son stock) ; sa date et son prix de dernier achat restent.
- Les dates de péremption sont celles des lots du stock et des éléments ; une date passée ne marque pas le produit manquant : un produit périmé n'est pas forcément manquant.

### Suppression d'un produit

`deleteShoppingProduct` : possible même archivé ; les éléments des listes d’achats qui en viennent restent (lien vidé), les éléments des listes et des listes à cocher gardent leur libellé (lien vidé) ; ses lots et ses mouvements du stock sont supprimés avec lui (cascade).

## Listes d'achats

### Création

`createShoppingList(label, taskIds, missing, listIds)` (`createShoppingListFrom` de `lists.ts`, puis `createShoppingList` de `shopping.ts`) :

- Tâches : doivent exister et ne pas être archivées (« Tâche introuvable. »).
- Listes : 50 au plus (« 50 listes au plus. », sous `listIds`), chacune existante et non archivée (« Liste introuvable. », « Élément archivé… »), vérifiées avant toute écriture ; une liste répétée compte une fois. Avec des listes, des tâches toutes fermées sont refusées (la liste d’achats serait clôturée avec elles) : « Les tâches choisies sont toutes fermées : la liste d’achats serait clôturée, les listes ne peuvent pas y être ajoutées. » (sous `taskIds`, `CLOSED_TASKS_LISTS_MESSAGE`).
- Toute la création (la liste d’achats, ses produits en manque, ses listes) est une seule transaction : tout est écrit, ou rien.
- `missing` : la liste reçoit une copie de chaque produit **en manque** (marqué à la main, ou selon son stock : voir « Manque » ci-dessus) **et non archivé** triés par libellé : libellé, catégorie, magasin, lien, note, unité, prix, périssable, mode, bénéficiaires, lien `productId`. Chacun vient sans quantité (ni date) : sans liste qui le demande, il n'a pas de quantité calculée ; une quantité se tape sur la liste.
- Puis chaque liste est ajoutée une fois (multiplicateur 1), dans l'ordre donné, comme [Ajouter une liste à une liste d'achats](lists.md#ajouter-une-liste-à-une-liste-dachats) : ses éléments s'additionnent à ceux de la liste d’achats de même produit (ou même libellé et unité) ; les listes choisies et les produits en manque repris se partagent le stock (voir [Quantité d'un élément](#quantité-dun-élément)).
- Rend la liste d’achats (`id`) et ce que ses listes ont fait (`lists` : `added`, `covered`, type GraphQL `NewShoppingList`).
- Une tâche du projet (depuis un projet) est demandée par le formulaire, pas par l’API : voir [Nouvelle liste](../../features/supplies/shopping.md#nouvelle-liste).

### Liste payée en magasin

Une liste d’achats achetée en magasin est payée par un mouvement de trésorerie, comme une commande (`entryId`, voir [Rattachement à un mouvement de trésorerie](#rattachement-à-un-mouvement-de-trésorerie)) : ce mouvement paie ses éléments achetés qui ne sont dans aucune commande ; ceux d'une commande comptent pour la commande, payée par son propre mouvement. Un élément acheté sans commande d'une liste d’achats rattachée est payé avec elle (`PAID_WITH_LIST_ITEMS` de `holders.ts`) : il n'entre jamais dans une commande : mis parmi ses éléments, refusé, « Élément déjà payé avec la liste d’achats. » (`PAID_WITH_LIST`, `assertNotPaidWithShoppingList`) ; son produit ajouté à une commande, il reste sur la liste d’achats et un nouvel élément est fait dans la commande (un élément acheté n'est jamais repris) ; une liste ne s'additionne qu'à des éléments pas encore achetés. Inversement, tant que la liste d’achats est rattachée, un élément acheté dans une commande ne la quitte pas (retiré de la commande, la commande supprimée) : « Élément acheté avec la commande : il ne peut pas revenir sur la liste d’achats payée. » (`BOUGHT_IN_ORDER`, `assertNotBackToPaidShoppingList`). Les deux sous le verrou du porteur. Son montant est celui du mouvement qui la paie seule (« partagé » sinon), comme celui d'une commande.

Son paiement (`payment` de GraphQL, lu par l'API : `shoppingListPayments` de `entry-links.ts`, règle unique `shoppingListPayment` de `packages/shared/src/shopping/orders.ts`) : comptent tous ses éléments, sauf ceux qui n'ont rien à payer (pas achetés et rien à acheter, 0 : couverts par le stock, 0 tapé à la main, ou rien de demandé ; facultatifs pas achetés : la liste est faite sans eux ; renvoyés en entier, `returnedInFull` : un retour sans quantité, ou d'au moins ce qui a été acheté). Un élément a un payeur quand il est dans une commande rattachée à un mouvement (une commande paie tous ses éléments), ou acheté sans commande, la liste rattachée. « Payée » (`PAID`) : chacun de ceux qui comptent a un payeur ; « Partiellement payée » (`PARTIAL`) : certains ; rien (null) : aucun. Sans élément qui compte, payée dès que la liste ou l'une de ses commandes est rattachée, rien sinon. Une liste payée en magasin avec un élément pas encore acheté : partiellement payée.

### Modification d'une liste

`updateShoppingList(id, label?, taskIds?)` : le libellé et / ou les tâches, ceux donnés seulement (les tâches lues et vérifiées quand elles sont données) ; refusé si la liste est archivée. Les tâches déjà rattachées restent valables même archivées ; une nouvelle tâche archivée est refusée. Rend la liste.

### Clôture

- Une liste est **close** si `closedAt` est rempli (à la main) **ou** si elle a des tâches et que toutes sont fermées (champ calculé `closed`).
- `setShoppingListClosed(id, closed)` : refusé si archivée. Clore garde la date d'une clôture déjà faite.
- Rouvrir une liste dont toutes les tâches sont fermées est refusé : « La tâche de cette liste d’achats est fermée : rouvrez la tâche. » (une tâche) ou « Les tâches de cette liste d’achats sont fermées : rouvrez-en une. » (plusieurs).
- Une liste d’achats close a ses éléments en lecture seule : ajouter (élément, produits, liste), modifier (et déplacer), dupliquer, ajouter aux produits, retirer un élément ou une liste sont refusés (« Liste d’achats clôturée : rouvrez-la, ou rouvrez l’une de ses tâches, pour changer ses éléments. », `findEditableShoppingList`). Restent permis sur une liste d’achats close : cocher et décocher ses éléments (mode collecte), leur réception élément par élément et leurs retours, son rattachement à un mouvement, ses commandes (leurs champs, les éléments qu’elles commandent, leurs livraisons et leur réception, leur rattachement à un mouvement), la modification de la liste d’achats (libellé, tâches), sa duplication, sa réouverture, son archivage et sa suppression, les commentaires.

### Duplication

`duplicateShoppingList` : refusée si archivée. La copie garde le libellé, ouverte, avec une copie de tous les éléments (dans l'ordre), **sans** tâche, mouvement ni commande. Les éléments copiés (`copyOf`) ne sont pas achetés (ni quantité achetée, ni ce qu'ils ont pris du stock) et n'ont ni date de péremption, ni « Facultatif », ni commande, ni livraison ; leur lien au produit, leurs champs d'achat et leurs bénéficiaires sont gardés, comme les parts de leurs listes d'origine (leurs sources, avec ce que chacune demande, `copiedSourceRows`) : la copie a les mêmes listes ajoutées, chacune retirée d'elle seule sans toucher l'original. Chaque élément copié garde la quantité tapée à la main de l'original (aucune : aucune) ; sans elle, sa quantité est calculée de ses listes et du stock, que la copie compte pour elle-même (5 kg de farine demandés, 3 en stock : 2 à acheter sur l'original comme sur la copie, que l'original soit acheté ou non).

### Suppression d'une liste

`deleteShoppingList` : supprime la liste, ses éléments et ses commandes avec leurs livraisons (cascade). Les lignes de répartition ajoutées aux mouvements de trésorerie restent. Les mouvements de stock qui venaient de ses éléments restent (lien vidé).

## Éléments d'une liste ou d'une commande

### Règles générales

- Un élément est sur une liste d’achats, dans une commande, ou les deux : l'élément d'une commande d'une liste d’achats est un élément de la liste d’achats ; l'élément d'une commande sans liste d’achats n'est que dans la commande (ses produits ajoutés directement). Son **porteur** (`holderId`) est sa liste d’achats, sinon sa commande : jamais vide, tenu par la base (`ShoppingItem_holder_check`) ; les éléments d'un porteur se comptent ensemble (stock, places) et s'écrivent un à la fois. Les règles d'une liste d’achats ci-dessous valent pour une commande sans liste d’achats, sauf ce qui tient à la liste d’achats (clôture, listes) ; archivée, une commande sans liste d’achats est en lecture seule comme une liste d’achats archivée.

- Toute modification d'un élément d'une liste (ajout, modification, achat, duplication, ajout aux produits, ajout au stock, retrait) est refusée si la liste est archivée (« Liste d’achats introuvable. » si absente, « Élément introuvable. » pour un élément absent) ; si la liste est close, tout sauf l'achat (voir [Clôture](#clôture)).
- Mêmes validations que les produits (catégorie, magasin, mode, valeurs archivées, bénéficiaires, périssable).
- `optional` (« Facultatif ») : acheté si possible, la liste est faite sans ; ne compte pas dans la progression ni dans « Restant ».
- Sources (`ShoppingItemSource`, `listSources` en GraphQL) : listes d'origine avec ce que chacune demande (`needed`, avant le stock), une ligne par liste avec sa clé étrangère (aucune : ajouté à la main ; une liste supprimée laisse sa part, sans liste, avec son libellé). Remplies par l'ajout d'une liste, voir [Listes](lists.md) ; copiées avec leurs éléments par la duplication d'une liste d'achats (voir [Duplication](#duplication)), jamais par celle d'un élément.
- Ordre : position manuelle, un nouvel élément va en dernier.
- Les écritures qui lisent les éléments d'une liste d’achats avant d'écrire se font une à la fois sur un porteur (une liste d’achats, ou une commande sans liste d’achats : `holderId`), sous le verrou de ses éléments (`lockHolderItems` de `holders.ts`, `LOCKS.shoppingListItems`), les éléments lus après lui (les éléments et livraisons d'une commande compris : voir [Commandes et livraisons](#commandes-et-livraisons)) : l'achat (et la réception d'une livraison, « Manquant », la quantité achetée, le remplacement, le retour), la modification d'un élément, l'ajout de produits (ceux déjà présents), l'ajout et le retrait d'une liste (à une liste d’achats ou à une commande), le rattachement d'une liste d’achats ou d'une commande à un mouvement (ses éléments lus après lui).

### Quantité d'un élément

Source : `itemsToBuy` (`apps/api/src/services/shopping/list-stock.ts`), le stock lu par `quantitiesInStock` (`stock-quantities.ts`, comme le « Manque » calculé), `linesAfterStock`, `coveredByStock` (paquet partagé) ; GraphQL : `quantity`, `computedQuantity` et `covered` de `ShoppingItem`, lus par lot (`batchedBy`).

- Un élément a une seule **quantité** (`quantity` en GraphQL, jamais saisie), lue quand la liste d’achats est lue, jamais enregistrée tant qu'il n'est pas acheté : sa **quantité tapée à la main** (`typedQuantity`) quand il en a une, sinon sa **quantité calculée** (`computedQuantity`). La quantité tapée à la main est le champ `typedQuantity` de sa saisie (`ShoppingItemInput`, `ShoppingItemPatch`) et de GraphQL ; vidée (null), la quantité calculée revient. Elle remplace la quantité calculée telle quelle : le stock n'en est pas retiré, et une liste ajoutée ou retirée ne la change pas.
- **Quantité calculée** : ce que demandent ses listes (leurs besoins, `needed`) moins le stock. Pour un produit suivi en stock (à renouveler régulièrement ou occasionnel), les éléments pas encore achetés de la liste d’achats et du produit dans son unité (ou tous deux sans unité) se partagent son stock de tous ses emplacements, qui couvre ce que demandent leurs listes, dans l'ordre des éléments (leur place, puis leur identifiant) : ils sont à acheter pour max(0, Σ besoins des listes − stock) (3 en stock, une liste de 2 puis une de 2 : 1 à acheter). Un élément qui a une quantité tapée à la main garde sa part du stock (ce que demandent ses listes) : taper une quantité sur un élément ne change jamais ce que les autres ont à acheter (3 en stock, deux éléments demandant 2 chacun : 0 et 1 ; 5 tapé sur le premier : 5 et 1). Sinon (produit non suivi, autre unité, libellé propre), la quantité calculée est ce que demandent ses listes ; sans liste, elle est vide.
- Un élément acheté d'un produit suivi en stock, dans son unité, garde sur le stock d'aujourd'hui ce qu'il veut en tout moins ce qui a été renvoyé et ce qui a été acheté sans entrer au stock (`purchaseClaim`, `packages/shared/src/shopping/lists.ts`) : ce qu'il veut en tout (`wantedInAll`) est, avec une quantité tapée à la main, ce qu'il a pris du stock quand il a été acheté plus ce qu'il a tapé ; sans, ce que demandent ses listes. Ce qu'il a pris du stock (`stockTaken`, gardé au cochage et à la réception de sa livraison, sous le verrou de la liste ; effacé au décochage) est ce que demandaient ses listes moins sa quantité calculée à ce moment : acheter ne libère ni ne prend rien du stock des autres (2 en stock, 3 demandés, 1 calculé, 4 tapés et achetés : il garde 6, rien de libre avant ni après ; 10 en stock, 3 demandés couverts, 2 tapés en plus et achetés : il garde 5, 7 libres avant comme après ; 3 demandés sans stock, 3 tapés et achetés, puis 4 mis en stock depuis lui : il garde 3, les 4 autres couvrent un élément demandant 4). Avec une quantité tapée, ce qu'il garde ne suit pas ses listes (une liste retirée ensuite, la quantité tapée remplace toujours ce qu'elles demandaient ; une liste ne s'ajoute qu'aux éléments pas encore achetés) ; max(0, (voulu en tout − renvoyé) − max(0, (acheté − renvoyé) − entré au stock)), où « entré au stock » est ce que ses mouvements « Achat » ont mis dans le stock de son produit moins ce que ses mouvements « Retour » en ont sorti, jamais plus que ce qu'il veut ; un retour n'est pas à racheter (5 achetés, entrés au stock, 2 renvoyés : il en garde 3, les autres éléments du produit gardent ce qu'ils avaient à acheter) ; un achat remplacé par un autre produit (« Remplacé par… ») ne garde rien du stock de son produit : il compte, comme un élément du produit reçu, sur le stock de celui-ci, ce que son achat y a mis (« Lait » demandant 4 remplacé par « Lait bio », 4 entrés au stock ; un élément « Lait bio » demandant 4 a toujours 4 à acheter) ; un achat sans quantité compte pour 1, comme son entrée au stock et son retour ; compté avant les autres éléments du produit, que son achat soit entré au stock ou non ; ce qui est entré au-delà de l'achat (mis en stock à la main depuis l'élément) est libre pour les autres (2 demandés et achetés, 5 mis en stock : il en garde 2, les 3 autres couvrent les autres éléments). Un achat ne couvre ainsi jamais son propre besoin et un autre (3 en stock, un élément demandant 5 et un autre 4 : 2 et 4 à acheter ; le premier acheté, 2, entré au stock (5 en stock) ou non (3) : l'autre a toujours 4 à acheter ; 5 œufs tapés à la main, sans stock, achetés et entrés au stock, puis une liste de 3 : 3 à acheter).
- Lue, elle suit tout : un mouvement du stock, un réglage du produit (suivi en stock, unité), un élément retiré, coché ou décoché, une liste ajoutée ou retirée. Le seuil de stock n'entre pas dans le calcul. Chaque liste d’achats, ouverte, close ou archivée, compte tout le stock : deux listes d’achats ne se le partagent pas ; une commande sans liste d’achats compte comme une liste d’achats (ses éléments), une commande d'une liste d’achats avec les éléments de sa liste d’achats.
- Un élément ne garde une quantité qu'une fois acheté : ce qu'il était à acheter à ce moment (lu sous le verrou de la liste). Décoché, il n'en a plus. Sa quantité tapée à la main changée une fois acheté, ce qui a été acheté ne change pas (un achat est un fait).
- Une quantité tapée à la main à 0 : rien à acheter ; l'élément ne se coche pas acheté (« Quantité à 0 : rien à acheter. », CONFLICT, `NOTHING_TO_BUY_MESSAGE`) et la réception de sa livraison le laisse de côté (`typedZero`, `list-parts.ts`).
- Un élément **couvert par le stock** (`covered`, `coveredByStock`) : pas acheté, sans quantité tapée à la main, rien à acheter (0) alors qu'une de ses listes demande quelque chose. Il reste sur la liste d’achats ; il ne se coche pas acheté (voir [Achat](#achat)). Une quantité tapée à la main, même 0, n'est jamais couverte : c'est ce qui est acheté.

### Ajouts

- Ajouts à une liste d’achats (`shoppingListId`) ou à une commande (`orderId`), l'un des deux (« Une liste d’achats ou une commande attendue. », `itemTarget` de `apps/api/src/graphql/item-target.ts`, le même pour les listes) ; ajouté à une commande d'une liste d’achats, l'élément va aussi sur sa liste d’achats (qui doit pouvoir changer d'éléments) ; une commande absente : « Commande introuvable. ».
- `addShoppingItem` : « autre élément » (sans produit), avec sa quantité tapée à la main (`typedQuantity`), sans quantité (elle se lit).
- `addShoppingProducts(shoppingListId | orderId, productIds)` (produits) : 500 produits au plus à la fois (« 500 produits au plus à la fois. ») ; produits existants et non archivés ; un produit qui a un élément pas encore acheté parmi ses éléments (même `productId`) est ignoré (un élément acheté n'est jamais repris : un nouveau est ajouté) ; pour une commande d'une liste d’achats, parmi ceux de la commande ; sinon il prend l'élément de la liste d’achats du même produit pas encore acheté et dans aucune commande (mis dans la commande ; jamais un élément payé avec la liste d’achats, qui est acheté), sinon un nouvel élément est fait dans la commande ; l'élément d'une autre commande n'est jamais touché. Un produit peut avoir plusieurs éléments au même endroit (dans aucune commande, ou dans une même commande) : une autre date (« Ajouter avec une autre date »), un nouvel achat après un premier, un élément revenu d'une commande, et un élément dans chacune de plusieurs commandes (le même pantalon commandé à deux magasins) ; un ajout (produit ou liste) reprend l'élément pas encore acheté de ce produit (ou de même libellé et unité, sans produit) à cet endroit au lieu d'en faire un nouveau. Rend le nombre de produits ajoutés ou mis dans la commande ; ajoutés par libellé, après les éléments existants, chacun sans quantité tapée à la main (sans liste, il n'a pas de quantité calculée) ; ceux déjà présents lus sous le verrou de la liste d’achats. Renvoie ce nombre.
- Listes (`addListToShoppingList(shoppingListId | orderId, listId, multiplier)`, `removeListFromShoppingList(shoppingListId | orderId, listId)`) : voir [Listes](lists.md#ajouter-une-liste-à-une-liste-dachats) ; ajoutée à une commande d'une liste d’achats, une liste va sur sa liste d’achats et dans la commande, comme les produits ci-dessus (l'élément d'une autre commande n'est jamais touché : un nouveau est fait dans la commande) ; retirée d'une commande d'une liste d’achats, sa part revient toujours sur la liste d’achats, dans aucune commande (voir [Listes](lists.md#ajouter-une-liste-à-une-liste-dachats)).
- `duplicateShoppingItem` : ajoute la même ligne (même produit, mêmes champs copiés par `copyOf`, même liste d’achats et même commande), non achetée, sans date ni listes (sur la même liste d'achats, elles y demanderaient deux fois), avec pour quantité tapée à la main la quantité que montre l'original (`shownQuantity` : ce qui a été acheté, sinon sa quantité tapée à la main, sinon sa quantité calculée), en dernier — pour le même produit acheté avec une autre date.
- `saveShoppingItemAsProduct(id)` : refusé si l'élément vient déjà d'un produit (« Cet élément est déjà un produit. »). Crée le produit (à renouveler régulièrement) avec les champs de l'élément (sa quantité et sa date restent à l'élément) ; acheté : avec `lastPurchasedAt`, `lastPrice`, non manquant ; non acheté : manquant. L'élément est lié au nouveau produit (`productOfItem` de `item-products.ts`, le même pour un élément sans produit mis en stock : suivi en stock, non marqué manquant).

### Modification d'un élément

`updateShoppingItem` (`ShoppingItemPatch`) : les champs changés seulement, vérifiés comme l'élément entier, comme un produit ci-dessus ; la quantité tapée à la main donnée (`typedQuantity`) est écrite (null : la quantité calculée revient) ; un élément acheté garde ce qui a été acheté ; l'élément est lu et écrit sous le verrou de sa liste ; rend l'élément. Le produit ne change pas.

### Achat

`setShoppingItemPurchased(id, purchased)` (transaction) :

- Cocher garde la date d'un achat déjà fait.
- Cocher : l'élément garde ce qu'il est à acheter à ce moment (sa quantité), lu sous le verrou de la liste, et n'est plus « Manquant » ; décocher efface sa quantité et son remplacement (`writePurchased` de `purchases.ts`, le même pour la réception d'une livraison et « Manquant »). Décocher un élément renvoyé est refusé : « Élément renvoyé : annulez son retour pour changer son achat. » (`RETURNED_MESSAGE`). Cocher un élément couvert par le stock est refusé : « Déjà en stock : rien à acheter. » (CONFLICT, `COVERED_MESSAGE`) ; un élément à 0 tapé à la main aussi : « Quantité à 0 : rien à acheter. » (CONFLICT, `NOTHING_TO_BUY_MESSAGE`). Une coche en masse à l'écran les laisse de côté, comme la réception d'une livraison.
- Produit d'origine : voir « Manque » ci-dessus.
- Stock : voir [Règles du stock](stock.md#achats-et-stock) (ajout automatique d'un produit suivi, reprise au décochage).

### Retrait

`deleteShoppingItem` : supprime l'élément (les mouvements de stock qui en viennent restent, lien vidé ; un remboursement lié reste dans la trésorerie).

## Commandes et livraisons

Source : `apps/api/src/services/shopping/orders.ts`, `apps/api/src/graphql/modules/orders.ts`, `packages/shared/src/shopping/orders.ts`.

### Commande

- Une commande est passée à un magasin (sur son site, par téléphone, à son comptoir…) : son magasin (facultatif, un magasin des paramètres : « Magasin introuvable. », un magasin archivé refusé s'il est nouvellement choisi), son jour (`date`, requis : « Date invalide. »), son numéro (250 caractères, vide → null), le lien de la commande sur le site du magasin (http(s) : « Lien invalide (http ou https). »), son mouvement de trésorerie et ses livraisons (`shoppingOrderSchema`).
- Son nom (`shoppingOrderLabel`), le même partout (sa page, ses lignes, les lignes de répartition qu'elle ajoute, la source d'un mouvement du stock) : « Commande », son magasin et son numéro (« Commande Drive Leclerc n° 4521 ») ; sans l'un ni l'autre, sa liste (« Commande « Courses » »), sinon son jour (« Commande du 12 déc. 2026 »).
- Son montant est celui du mouvement qui la paie **seule** : aucune autre commande ni aucune liste n'a le même mouvement (`entryId`) (`entryShared` de GraphQL, `services/shopping/entry-links.ts`, le même pour une liste). Un mouvement qui paie plusieurs listes ou commandes (une liste et l'une de ses commandes comprises) est « partagé » : son montant n'est jamais compté comme celui de l'une d'elles. Sans mouvement, elle n'a que le total estimé de ses éléments.
- Son **porteur** (`holderId`) est sa liste, sinon elle-même (`ShoppingOrder_holder_check`) ; un élément pointe sa commande avec son porteur (clé étrangère `(orderId, holderId)`) : la base refuse un élément d'une liste dans une commande d'une autre liste, un élément sans liste dans une commande d'une liste.
- **Commande d'une liste** (`createShoppingOrder(shoppingListId, input)`) : elle commande des éléments de sa liste (`itemIds`, 500 au plus, tous de la liste : sinon « Élément introuvable. ») ; une liste a plusieurs commandes, un élément est dans une seule (un produit peut avoir plusieurs éléments au même endroit, voir [Ajouts](#ajouts)) : le mettre dans une commande l'enlève de la précédente et de sa livraison ; enregistrer une commande retire d'elle (et de sa livraison) les éléments qui ne sont plus dans `itemIds` ; un élément payé avec sa liste (acheté sans commande d'une liste rattachée) est refusé : « Élément déjà payé avec la liste d’achats. » ; un élément acheté qui la quitte alors que la liste est rattachée aussi : « Élément acheté avec la commande : il ne peut pas revenir sur la liste d’achats payée. » ; un élément acheté dans une commande rattachée à un mouvement ne la quitte jamais (retour sur la liste, ou dans une autre commande), quelle que soit sa liste : « Élément acheté avec une commande payée : il ne peut plus la quitter. » (`BOUGHT_IN_PAID_ORDER`, `assertNotOutOfPaidOrder`). Liste archivée : refusé ; liste close : permis (ses éléments restent en lecture seule).
- **Commande sans liste** (`shoppingListId` vide) : ses produits et éléments lui sont ajoutés directement (voir [Ajouts](#ajouts)) ; `itemIds` non vide refusé : « Cette commande n’a pas de liste d’achats : ajoutez-lui ses produits un par un. » (sous `itemIds`, `ORDER_WITHOUT_LIST_ITEMS`).
- Modification (`updateShoppingOrder`, `ShoppingOrderPatch`) : les champs changés seulement, vérifiés comme la commande entière ; son magasin vérifié s'il est donné (celui qu'elle a reste valable même archivé) ; ses éléments lus et écrits seulement quand ils sont donnés ; rend la commande.
- Archivage : une commande sans liste s'archive comme une liste, par la mutation générique (`SHOPPING_ORDER`) : archivée, elle et ses éléments sont en lecture seule (modification, ajouts, achat, livraisons, réception, rattachement, commentaires de ses éléments refusés : « Élément archivé : restaurez-le pour le modifier. »), elle reste supprimable. Une commande d'une liste suit sa liste : elle ne s'archive pas seule (« Une commande d’une liste d’achats suit sa liste : archivez la liste d’achats. », `ORDER_OF_LIST_ARCHIVED` ; la base le tient aussi, `ShoppingOrder_archived_without_list_check`) et elle est en lecture seule quand sa liste est archivée.
- Verrou : l’écriture des éléments d’une commande (ses éléments, ceux de ses livraisons, la suppression d’une livraison, sa suppression) prend d'abord le verrou de son porteur (`lockHolderItems`), puis lit ce qu'elle change : une livraison qui prend un élément et une autre commande qui le prend en même temps se suivent, l'élément n'est jamais dans la livraison d'une autre commande que la sienne.
- Suppression (`deleteShoppingOrder`) : refusée quand un élément de sa liste qu'elle a acheté reviendrait sur la liste rattachée à un mouvement (« Élément acheté avec la commande : il ne peut pas revenir sur la liste d’achats payée. »), et pour une commande rattachée à un mouvement qui a un élément acheté (« Élément acheté avec une commande payée : il ne peut plus la quitter. ») ; sinon la commande et ses livraisons ; les éléments de sa liste restent sur la liste, sans commande ni livraison (détachés d'abord : sa clé les emporterait) ; ceux d'une commande sans liste partent avec elle (cascade) ; les lignes de répartition ajoutées au mouvement restent. Une liste supprimée emporte ses commandes.

### Rattachement à un mouvement de trésorerie

`attachShoppingListEntry(id, entryId)` et `attachShoppingOrderEntry(id, entryId)`, un seul service pour les deux (`attachEntry`, `services/shopping/entry-links.ts`) : une liste (achetée en magasin) ou une commande est payée par un mouvement (réel ou prévu). Un élément compte pour un seul payeur : sa commande quand il est dans une, sinon sa liste (acheté) ; une liste et l'une de ses commandes rattachées au même mouvement n'y comptent jamais un élément deux fois, et un élément payé avec sa liste n'entre plus dans une commande (voir [Liste payée en magasin](#liste-payée-en-magasin)).

- En une transaction, le verrou du porteur de ses éléments d'abord (`lockHolderItems`, comme toute écriture des éléments : un élément mis dans une commande, ou retiré d'une, et un autre rattachement de la même liste ou commande attendent), puis le mouvement (`lockEntries`, comme tout ce qui écrit des lignes de trésorerie : voir [Trésorerie](../finances/treasury.md#enregistrement-ligne-par-ligne)), puis la liste ou la commande relue (son mouvement, l'archivage de sa liste) et ses éléments. Ordre des verrous des achats : le porteur, puis les mouvements ; aucun chemin ne prend un mouvement puis un porteur. Deux rattachements en même temps à deux mouvements : le second est refusé (« Détachez d’abord du mouvement actuel. »).
- Refusé si la liste, la commande sans liste ou la liste de la commande est archivée (« Élément archivé… ») ; absente : « Liste d’achats introuvable. », « Commande introuvable. ». Permis sur une liste close.
- `entryId` null : détache ; les lignes de répartition ajoutées restent.
- Déjà rattachée à ce mouvement : « La liste d’achats est déjà rattachée à ce mouvement. », « La commande est déjà rattachée à ce mouvement. » ; à un autre mouvement : « Détachez d’abord du mouvement actuel. » (`ATTACHED_ELSEWHERE`).
- Mouvement archivé refusé ; absent : « Mouvement introuvable. ».
- Une répartition ajoutée ne change plus : un élément mis ensuite dans une commande, ou retiré d'une, ne la change pas.
- Calcul sur les éléments qu'il paie : ceux de la liste achetés et dans aucune commande (ceux pas encore achetés n'ont rien coûté), ou tous ceux de la commande (`shoppingShares`, `packages/shared/src/shopping/shopping.ts`) :
  - coût d'un élément = quantité (à acheter, lue ; achetée, une fois acheté ; 1 sans quantité) × prix unitaire de l'élément, arrondi au centime (`shoppingCost`) ; sans prix, 0 ; un retour ne change pas la répartition déjà ajoutée (son remboursement est un mouvement à part) ;
  - un élément pour plusieurs personnes est partagé à parts égales ; les centimes restants vont aux premières personnes (membres puis relations) ;
  - un élément pour personne n'est pas réparti.
- Une ligne de répartition par personne, ajoutée par la trésorerie (`appendShareLines` de `services/treasury/treasury-shares.ts`, dans la transaction du rattachement : le mouvement relu, puis les lignes ajoutées comme celles des mouvements mis dans une répartition, `appendLines`) après les lignes existantes, libellée du nom de la liste, ou de celui de la commande (`shoppingOrderLabel`, 250 caractères au plus, comme une ligne) :
  - en montant : valeur = part en euros, du signe du mouvement (négatif pour un mouvement à 0), même quand ces éléments coûtent plus que le mouvement ou que ce qu’il reste à répartir.
- Aucun élément à répartir (rien d'acheté sans commande, une commande vide) : le mouvement ne change pas (ni lignes, ni pièces, ni liens, ni catégories), seul le lien est écrit.
- Un mouvement pas encore réparti, avec des catégories, un contexte ou un projet, les garde sur ce que les nouvelles lignes laissent, une ligne à son libellé en premier ; ses pièces et ses liens vont à sa première ligne (comme [Mettre dans une répartition](../finances/treasury.md)) ; rien ne reste : cette ligne est écrite à 0, avec eux.
- Plus de 500 lignes au total (`TREASURY_LINES_MAX`) : « 500 lignes maximum. » (`TOO_MANY_LINES`).
- Les nouvelles lignes peuvent faire dépasser la répartition du montant du mouvement : jamais refusé, le dépassement est affiché (voir [Lignes de répartition](../finances/treasury.md#lignes-de-répartition)).
- Voir aussi [Trésorerie](../finances/treasury.md).

### Livraisons

- Une livraison (`shoppingDeliverySchema`) est un colis ou un retrait (`pickup` : point relais, drive, retrait en magasin) :
  - « Libellé » 250 caractères (« 250 caractères maximum. »), vide → null ;
  - lien de suivi http(s) (« Lien invalide (http ou https). ») ;
  - période attendue `windowFrom` / `windowTo` : deux instants (date et heure, lus à l'heure de Paris), la fin doit suivre le début (« La fin doit suivre le début. ») ;
  - lieu de livraison ou de retrait : adresse 250 caractères, et son point quand elle est choisie dans la recherche ; sans adresse, lat / lon sont mis à null ;
  - `itemIds` : 500 au plus, tous de sa commande (sinon « Élément introuvable. »).
- Un élément appartient à une seule livraison, de sa commande : l'assigner à une livraison l'enlève de la précédente ; enregistrer une livraison retire d'elle les éléments qui ne sont plus dans `itemIds`. Un élément qui quitte sa livraison (une autre livraison, une autre commande, aucune, sa livraison supprimée) n'est plus « Manquant ». La base le tient : un élément n'a de livraison qu'avec une commande (`ShoppingItem_delivery_order_check`), et pointe sa livraison avec sa commande (clé étrangère `(deliveryId, orderId)`, vérifiée à la fin de la transaction : changer de commande et quitter sa livraison se font en une écriture) ; une livraison supprimée laisse ses éléments sans livraison.
- Création (`createShoppingDelivery(orderId, input)`) en dernier parmi les livraisons de la commande ; modification, suppression et réception refusées quand la liste de la commande est archivée (« Livraison introuvable. » si absente, « Commande introuvable. » pour une commande absente).
- Modification (`updateShoppingDelivery`, `ShoppingDeliveryPatch`) : les champs changés seulement, vérifiés comme la livraison entière (période, lieu) ; seules leurs colonnes sont écrites (le point avec l'adresse), ses éléments seulement quand ils sont donnés ; rend la livraison.
- Suppression : ses éléments restent dans la commande, sans livraison (et plus « Manquants » : détachés d'abord).
- **État** (`deliveryState`, lu, jamais enregistré) : réceptionnée, « Livrée le … » (un colis) ou « Retirée le … » (un retrait), le jour de sa réception ; pas réceptionnée, « En retard » une fois la fin de sa période passée, sinon « À retirer avant le … » (la fin de sa période ; sans fin, « À retirer ») pour un retrait, « À venir » pour un colis.
- Réception en un clic (`setShoppingDeliveryReceived(id, true)`), tout reçu comme prévu : `receivedAt` (garde une date déjà mise) ; chaque élément non encore acheté de la livraison, sauf ceux couverts par le stock, ceux à 0 tapé à la main et ceux marqués « Manquant » (lus sous le verrou de la liste de la commande, ou de la commande sans liste), est coché acheté avec ce qu'il est à acheter, comme un achat (`writePurchased`, puis `purchaseEffects` de `services/shopping/stock.ts`, le même code : produit plus manquant, date et prix du dernier achat, date du produit recalculée, stock automatique). Renvoie les éléments cochés maintenant (écran : voir [Inventaire](../../features/supplies/stock.md#lien-avec-les-achats)). Annuler la réception vide seulement `receivedAt` : les éléments restent achetés. L'état de la livraison reste celui ci-dessus ; ce que chaque élément a reçu se lit sur lui (voir ci-dessous).

- **Agenda et « Ma journée »** : une livraison qui a une période apparaît dans l'agenda (à ses heures, réceptionnée barrée ; celle d'une commande archivée, ou d'une liste archivée, seulement avec « Afficher les archivés », estompée, en lecture seule) et dans « Ma journée » (les jours de sa période, en retard aujourd'hui en tête, réceptionnée le jour de sa réception parmi les faits ; jamais d'une commande archivée) ; lue par période (voir [Livraisons d'une période](#livraisons-dune-période)) ; règles : [Ma journée › Éléments de la page](../activities/my-day.md#éléments-de-la-page), écran : [Agenda › Ce que l’agenda affiche](../../features/activities/calendar.md#ce-que-lagenda-affiche).

### Livraisons d'une période

Source : `apps/api/src/services/shopping/expected-deliveries.ts` (`expectedDeliveriesWhere`), requête `expectedDeliveries(from, to, includeArchived, late, receivedInPeriod)` de `graphql/modules/orders.ts`. Lues par l'agenda et « Ma journée » comme les évènements et les routines, filtrées par la base :

- celles dont la période, telle que l'agenda la dessine, touche les jours (de minuit du premier à minuit après le dernier, à l'heure de Paris) : avec ses deux bornes, un début avant la fin des jours et une fin après leur début (une période qui finit à minuit n'est pas sur le lendemain) ; son début seul, 30 minutes à partir de lui (`DELIVERY_ONE_BOUND_MINUTES`) ; sa fin seule, 30 minutes jusqu'à elle ; sans période, jamais ;
- avec `late`, aussi celles pas réceptionnées dont la période a fini avant maintenant (« Ma journée » aujourd'hui) ; avec `receivedInPeriod`, aussi celles réceptionnées pendant les jours (« Ma journée ») ;
- celles des commandes non archivées seulement (ni la commande sans liste, ni sa liste : `UNARCHIVED_ORDER`), sauf `includeArchived` (« Afficher les archivés » de l'agenda) ; chaque livraison dit `archived` (sa commande archivée, seule ou par sa liste : lecture seule) ;
- avec sa commande (son nom, son lien) et ses éléments ; les commandes les plus récentes d'abord, puis dans l'ordre de leurs livraisons.

### Réception élément par élément

Source : `apps/api/src/services/shopping/purchases.ts`. Chaque écriture se fait sous le verrou du porteur de l'élément (`lockHolderItems`), l'élément relu après lui ; permise sur une liste close (comme l'achat), refusée sur une liste archivée (ou une commande sans liste archivée).

- **Reçu** : l'élément est acheté (coché, sur la liste ou par la réception de sa livraison), avec ce qu'il était à acheter ; sa **quantité achetée** (reçue) se change ensuite (`updateShoppingPurchase(id, { quantity })`, `ShoppingPurchasePatch`, `shoppingPurchaseSchema` : positive, « Quantité positive attendue. », ou vide). Ce que son achat a mis de lui-même dans le stock suit (`restockPurchase`) ; ce qui a été ajouté à la main (« Ajouter au stock ») reste.
- **Manquant** (`setShoppingItemMissing(id, missing)`, colonne `missingFromDelivery`) : sa livraison ne l'a pas apporté ; il n'est pas acheté et reste à acheter, ce qu'il veut intact (sa quantité tapée à la main, ses listes). Seulement pour un élément d'une livraison : « Seul un élément d’une livraison peut manquer : mettez-le dans une livraison. » (`MISSING_WITHOUT_DELIVERY`) ; refusé pour un élément renvoyé (`RETURNED_MESSAGE`, vérifié d'abord) ou acheté : « Décochez l’élément d’abord : il est acheté. » (`MISSING_BOUGHT_MESSAGE`). La base tient qu'un élément manquant n'est pas acheté (`ShoppingItem_missing_check`) ; « Manquant » ne se lit qu'avec une livraison, et les services l'effacent quand l'élément la quitte (la base ne le lie pas à la livraison : une cascade qui supprime livraisons et éléments, d'un espace, d'une liste d’achats ou d'une commande, ne bute jamais dessus). Coché acheté de nouveau, il n'est plus manquant.
- **Remplacé par…** (`updateShoppingPurchase(id, { replacementId })`, colonne `replacementId`, clé étrangère vers le produit, `SetNull`) : le magasin a apporté un autre produit. Un produit de l'espace (« Produit introuvable. »), pas nouvellement archivé, jamais le sien : « C’est déjà son produit : choisissez-en un autre. » (`SAME_PRODUCT_MESSAGE`, sous `replacementId`), de l'unité de l'élément (le stock et ce qu'il garde se comptent dans cette unité) : « Le produit reçu à la place et l’élément doivent avoir la même unité. » (`REPLACEMENT_UNIT_MESSAGE`, sous `replacementId`) ; vide : son propre produit de nouveau. Remplacé, l'élément ne change pas d'unité (`updateShoppingItem`, le même message sous `unitId`). Le produit reçu supprimé, l'élément compte de nouveau sur son propre produit (`SetNull`), dont la date de dernier achat n'est pas mise à jour. Le produit reçu entre au stock à la place du sien (`stockedProductId` de `packages/shared/src/shopping/orders.ts` : le produit qui reçoit l'achat, partout : ajout automatique, « Ajouter au stock », proposition d'ajout au stock) Les effets d'un achat (`productPurchaseEffects` de `stock.ts`) vont au produit qui reçoit l'achat : quand il change (remplacé, remplacé par un autre, le remplacement retiré, l'élément décoché), celui qu'il quitte est traité comme au décochage (sa date recalculée ; son propre produit de nouveau marqué « Manque » s'il l'est à la main, jamais un produit reçu à la place : ce n'était pas le besoin de l'élément, seule son entrée au stock et sa date sont reprises) et celui qu'il rejoint comme à la coche (plus marqué « Manque », sa date et son prix de dernier achat ceux de l'élément, sa date recalculée). Comme au décochage, la date et le prix de dernier achat du produit quitté ne reviennent pas à ceux d'avant. La date d'un produit (`syncExpiry`) se lit des éléments achetés dont il a reçu l'achat : les siens non remplacés et ceux remplacés par lui. Le besoin de la liste est couvert : l'élément reste acheté et ne garde rien du stock de son produit (voir [Quantité d'un élément](#quantité-dun-élément)).
- Changer la quantité achetée ou le remplacement est refusé pour un élément pas encore acheté (« Pas encore acheté : cochez-le acheté d’abord. », `NOT_BOUGHT_MESSAGE`) ou renvoyé (`RETURNED_MESSAGE`) ; « Manquant » aussi pour un élément renvoyé. La base tient qu'un remplacement n'existe qu'une fois acheté, jamais par son propre produit (`ShoppingItem_replacement_check`).

### Retours

Source : `apps/api/src/services/shopping/purchases.ts` (`setItemReturn`, `cancelItemReturn`), `services/shopping/stock.ts` (`returnStock`).

- `setShoppingItemReturn(id, input)` (`ShoppingReturnPatch`, `shoppingReturnSchema`) : un élément acheté (« Pas encore acheté : cochez-le acheté d’abord. ») est renvoyé au magasin, ou son retour change (les champs donnés seulement) : la quantité renvoyée (positive, jamais plus que la quantité achetée, 1 sans quantité : « Pas plus que la quantité achetée. », `RETURN_OVER_MESSAGE`, sous `quantity` ; vide : tout), le mouvement de trésorerie de son remboursement (`refundEntryId`, clé étrangère `SetNull` : réel ou prévu, de l'espace, « Mouvement introuvable. », pas nouvellement archivé ; vide : aucun). Un premier retour est daté du moment où il est enregistré (`returnedAt`). Lier le remboursement n'écrit rien sur le mouvement (sa répartition ne change pas) ; un mouvement supprimé laisse le retour sans remboursement.
- Stock : la quantité renvoyée ressort du stock par un mouvement « Retour » (`RETURN`) lié à l'élément, des lots qui périment le plus tôt, de chaque produit où son achat est entré (le sien, ou celui reçu à la place), jamais plus que ce qui y est entré (ce qui n'est jamais entré au stock n'en sort pas) ; rien d'un produit archivé. Changer la quantité renvoyée reprend d'abord ce que le retour avait sorti, puis sort la nouvelle quantité.
- Un retour n'est pas remis à acheter : l'élément reste acheté, ce qu'il garde du stock diminue d'autant (voir [Quantité d'un élément](#quantité-dun-élément)) ; pour le racheter, il est ajouté de nouveau à une liste.
- Tant qu'il est renvoyé, son achat ne change pas : décocher, « Manquant », la quantité achetée, le remplacement et « Ajouter au stock » sont refusés (`RETURNED_MESSAGE`).
- « Rétablir l’achat » (`cancelShoppingItemReturn(id)`) : ce que le retour avait sorti du stock y revient (ses mouvements « Retour » repris, sans trace), sa date, sa quantité et son remboursement sont effacés (le mouvement de trésorerie reste).
- La base le tient (`ShoppingItem_return_check`) : un retour seulement une fois acheté, sa quantité positive, une quantité ou un remboursement seulement avec un retour.

## Commentaires

Les listes, produits et éléments prennent des commentaires (`services/core/comments.ts`) ; un commentaire sur un élément est bloqué quand sa liste est archivée (ou, sans liste, sa commande), sur un produit quand il est archivé. Voir [Commentaires](../cross-cutting/comments.md).

## Archivage

Listes d’achats, commandes sans liste d’achats et produits sont archivés par la mutation générique (`SHOPPING_LIST`, `SHOPPING_ORDER`, `SHOPPING_PRODUCT`), un produit seul ; une commande d'une liste d’achats suit sa liste d’achats. Archivé = lecture seule jusqu'à restauration. Un produit archivé n'est plus copié dans les nouvelles listes d’achats ni proposé à l'ajout (listes d’achats, listes, stock) ; il reste supprimable. Voir [Archivage](../cross-cutting/archiving.md).

## Tâches de fond

Aucune.
