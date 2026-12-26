# Règles des listes

Règles des listes (listes d'éléments réutilisables), de leurs catégories, de leur ajout aux listes d'achats, de leur usage sur le stock, et des listes à cocher des routines, évènements et tâches. Sources : `apps/api/src/services/shopping/lists.ts`, `apps/api/src/services/shopping/list-parts.ts` (listes dépliées, sources), `apps/api/src/services/shopping/stock.ts` (`useList`, `syncChecklistStock`), `apps/api/src/graphql/modules/lists.ts`, `packages/shared/src/shopping/lists.ts`. L'usage côté écran est dans [Listes](../../features/supplies/lists.md).

## Modèle

| Table           | Rôle                                                                                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `List`         | Liste : libellé, couleur et image (son avatar), note, portions (facultatives), projet (sinon liste de l'espace), catégories, ordre, archivage.                                                                                                            |
| `ListItem`     | Ligne : un produit ou un libellé propre (catégorie des achats, quantité, unité, note, consommable, magasin, lien, périssable et conservation, bénéficiaires, facultatif), ou une autre liste avec un multiplicateur (`childListId`, `multiplier`) ; commentaires. Une seule de ces cibles (contrainte `ListItem_one_target_check`), jamais la liste elle-même (`ListItem_not_itself_check`). |
| `ListLink`     | Liste attachée à une routine, un évènement ou une tâche, avec un multiplicateur.                                                                                                                  |
| `Checklist`     | Liste à cocher d'une occurrence de routine ou d'évènement (`occurrenceDate`), ou d'une tâche.                                                                                                     |
| `ChecklistItem` | Élément d'une liste à cocher : produit ou libellé, catégorie, quantité, unité, note, sources, consommable, `checkedAt`.                                                                           |
| `ShoppingItemSource`, `ChecklistItemSource` | Part d'une liste dans un élément d'une liste d'achats ou d'une liste à cocher : la liste ajoutée (clé étrangère, `SetNull` : supprimée, la part reste avec son libellé), son libellé au moment de l'ajout, la quantité apportée (liste d'achats : aussi ce que la liste demande avant le stock, `needed`), l'ordre ; une par élément et par liste (contrainte d'unicité). |

Une liste sert aussi à regrouper des produits achetés ensemble (« Courses de la semaine ») : choisie à la création d’une liste d’achats ([Création](shopping.md#création)) ou ajoutée ensuite.

Une liste peut contenir d'autres listes (« Week-end ski » contient « Valise de base » × 1) : un lien vivant, la changer change toutes les listes qui la contiennent ; une liste d'achats ou une liste à cocher déjà faite garde sa copie. Partout où une liste sert (ajoutée à une liste d'achats, attachée à une routine, un évènement ou une tâche, utilisée sur le stock), elle est **dépliée** (`partsOf`, `unfoldList`) : ses éléments et ceux des listes qu'elle contient, à toute profondeur, dans l'ordre, chacun multiplié par le multiplicateur demandé et par ceux des listes au-dessus de lui (« Week-end ski » × 2 contenant « Valise de base » × 1,5 : les éléments de la valise × 3). Une liste contenue archivée est dépliée aussi (elle fait partie de celle qui la contient). La part notée sur la liste d’achats est celle de la liste ajoutée, quelle que soit la liste contenue d'où vient l'élément.

Portions : une liste peut être faite pour un nombre de portions (une recette pour 4). Demandée « pour 6 », elle est multipliée par 1,5 (6 / 4) : l'écran donne ce multiplicateur à l'API (`portionsMultiplier`), qui ne reçoit que des multiplicateurs. Il est arrondi à 5 décimales, comme un multiplicateur enregistré : une liste utilisée une fois et une liste attachée donnent les mêmes quantités (5 portions d'une liste pour 3 : × 1,66667). Il ne descend jamais sous le multiplicateur le plus petit (0,25, `LIST_MULTIPLIER_MIN`) : 1 portion d'une liste pour 999 donne × 0,25. Relu en portions (`portionsOf`), un multiplicateur donne un nombre entier quand il en est à 0,05 près (× 1,67 d'une liste pour 3 : 5), sinon arrondi à 5 décimales. Le multiplicateur d'une ligne qui contient une liste s'applique tel quel (les portions de la liste contenue n'entrent pas dans le calcul).

Une liste « consommable » (recette) est consommée quand elle sert ; un élément non consommable (valise) revient. Un élément est consommable par défaut (schéma, GraphQL et base, élément ajouté à la main dans une liste à cocher compris) ; dans une liste à cocher, une ligne faite depuis les listes l'est si l'une de ses parts l'est.

## Validation

Source : `packages/shared/src/shopping/lists.ts`, `packages/shared/src/shopping/shopping.ts`.

Liste (`listSchema`) :

| Champ         | Règle et message                                                                                            |
| ------------- | ----------------------------------------------------------------------------------------------------------- |
| `label`       | Requis (« Le libellé est requis. »), 250 caractères au plus (`TEXT_MAX`) ; unique dans l’espace, archivées comprises (« Une liste porte déjà ce libellé. », `LIST_TAKEN`). |
| `color`       | Couleur `#rrggbb` facultative (« Couleur invalide (format #rrggbb). ») ; vide enregistrée `null`. L'image (JPG, PNG, WebP ou SVG, 1 Mo au plus) est donnée à part : remplacée ou retirée ; une image que plus rien n'utilise est supprimée (`resolveIconUpdate`, `deleteOrphanIcons`). |
| `note`        | Texte multiligne, 4 000 caractères au plus (« 4 000 caractères maximum. ») ; vide enregistrée `null`.       |
| `portions`    | Nombre entier facultatif (`listPortionsSchema`) : « Nombre attendu. », « Nombre entier attendu. », de 1 (« 1 au moins. ») à 999 (« 999 au plus. ») ; vide `null` ; aussi contrainte de la base `List_portions_check`. |
| `projectId`   | Projet actif (« Projet ») ; un projet archivé déjà en place est accepté.                                    |
| `categoryIds` | 50 au plus ; doublons retirés ; existantes, non archivées et utilisables pour les listes, sauf celles déjà sur la liste (« Catégorie », « Cette catégorie n’est pas utilisable pour les listes. »). |

Élément de liste (`listItemSchema`, aussi `checklistItemSchema`) :

| Champ                      | Règle et message                                                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `label`                    | Requis, 250 caractères au plus.                                                                                        |
| `productId`, `categoryId`  | Doivent exister (« Produit », « Catégorie ») ; non archivés (la catégorie : utilisable pour les achats), sauf ceux déjà sur l'élément. |
| `quantity`                 | Nombre (« Nombre attendu. »), ≥ 0 (« Quantité positive attendue. »), ≤ 999 999 (« Quantité trop grande. »), ou `null`. |
| `unitId`                   | Une unité de l'espace (`unitIdSchema` ; « Unité introuvable. » sinon), vide = `null` ; unité archivée refusée si nouvelle. |
| `note`                     | Markdown, 65 536 caractères au plus (`itemNoteSchema`), vide = `null`.                                                 |
| `consumable`               | Vrai par défaut (élément de liste).                                                                                    |
| `storeId`                  | Magasin non archivé (sauf déjà en place).                                                                              |
| `url`                      | Lien `http(s)` (« Lien invalide (http ou https). ») ou vide.                                                           |
| `perishable`, `storageId`  | Le mode de conservation n'est gardé que pour un élément périssable ; non archivé sauf déjà en place.                   |
| `memberIds`, `relationIds` | 50 au plus chacun ; personnes vérifiées (`assertPeople`).                                                              |
| `optional`                 | Faux par défaut.                                                                                                       |

Liste contenue (`listChildSchema`) : `childListId` (liste existante et non archivée, « Liste introuvable. » / « Élément archivé… » sous le champ), `multiplier` nouveau (0,25 à 999, `newListMultiplierSchema`).

Multiplicateur (`listMultiplierSchema`) : strictement positif (« Multiplicateur positif attendu. »), 999 au plus (« 999 au plus. ») ; enregistré avec 5 décimales. Un multiplicateur nouveau ou changé vaut 0,25 au moins (« 0,25 au moins. », `LIST_MULTIPLIER_MIN`) : une liste utilisée, ajoutée à une liste d’achats ou à une liste à cocher (`newListMultiplierSchema`), une liste attachée à une routine, un évènement ou une tâche (`setListLinks`, sous `links.N.multiplier`). Un multiplicateur déjà enregistré plus petit reste valable tant que sa liste le garde tel quel (enregistrer les autres listes de l’élément ne le refuse pas). Écran : voir [Listes](../../features/supplies/lists.md#utiliser-une-liste).

## Listes

Source : `createList`, `updateList`, `duplicateList`, `deleteList`.

- Créée en dernière de la liste ; ses éléments s'ajoutent ensuite un par un.
- Modification (`updateList`, `ListPatch`) : les champs changés seulement (nom, couleur, image, note, portions, projet, catégories), vérifiés comme la liste entière ; le projet et les catégories ne sont vérifiés que donnés (le projet ou les catégories qu’elle a restent valables, même archivés), seuls les champs donnés sont écrits ; rend la liste.
- Liste archivée : lecture seule (« Liste » archivée refusée à la modification, à l'ajout, au changement et au retrait d'éléments, à la duplication, à l'usage). L'archivage passe par la mutation commune `setArchived` (type `LIST`) : voir [Archivage](../cross-cutting/archiving.md).
- Minuteurs enregistrés (`savedCountdownIds`) : ceux de l’espace que la liste lance (20 au plus), changés par `setSavedCountdownLinks` (pas par `updateList`), refusé pour une liste archivée ; voir [Alarmes](../activities/alarms.md#minuteurs-enregistrés).
- Duplication : son libellé numéroté, le premier numéro libre (« Valise (2) », puis « Valise (3) »… : `freeLabel`), mêmes couleur, image, note, portions, projet, catégories (gardés même archivés : ils sont déjà les siens), minuteurs enregistrés, éléments (tous leurs champs, bénéficiaires compris, même ordre ; la copie contient les mêmes listes, avec leurs multiplicateurs), en dernière de la liste d’achats, en une seule transaction ; les commentaires ne sont pas copiés.
- Suppression : ses éléments (et leurs commentaires), ses rattachements aux routines, évènements et tâches et les lignes des listes qui la contiennent partent avec elle (cascade), son image aussi quand plus rien ne l'utilise ; les listes d'achats et listes à cocher déjà faites gardent leurs éléments (leurs sources gardent le libellé de la liste, sans liste).
- Requête `lists(projectId?)` : toutes, ou celles d'un projet, dans l'ordre ; `usedBy` = nombre de rattachements, `containedBy` = nombre de lignes d'autres listes qui la contiennent.

## Éléments de liste

Source : `addListItem`, `addListProducts`, `addListChild`, `setListChildMultiplier`, `updateListItem`, `deleteListItems`.

- Ajouté en dernier.
- Depuis les produits (`addListProducts`) : produits non archivés, triés par libellé, chacun avec sa catégorie, unité, consommable, magasin, lien, conservation et bénéficiaires, sans quantité (un produit n’en a pas : à remplir sur la liste) ; rend les éléments ajoutés, dans leur ordre.
- Retrait de plusieurs éléments refusé si l'un est dans une liste archivée ; leurs commentaires partent avec eux.
- Modification (`updateListItem`, `ListItemPatch`) : les champs changés seulement, vérifiés comme l'élément entier ; seul ce qu'ils désignent est vérifié de nouveau (produit, catégorie, magasin, conservation, unité, bénéficiaires : ceux qu'il a restent valables, même archivés), seuls les champs donnés sont écrits (la conservation avec « périssable ») ; refusée dans une liste archivée.
- Un élément dont le produit est supprimé garde son libellé.
- Liste contenue (`addListChild`) : ajoutée en dernier, dans une liste non archivée ; la liste mise dedans existe, n'est pas archivée ni en brouillon (« Liste en brouillon : rendez-la active pour l’ajouter. », sous `childListId`) ; une boucle est refusée, sous `childListId` (« Ce lien créerait une boucle. », `LINK_LOOP_MESSAGE`) : la liste elle-même, ou une liste qui la contient déjà, même par d'autres (`listWouldLoop`). La vérification et l'écriture de la ligne se font dans une seule transaction, sous un verrou de l'espace (`lockUntilCommit`, `LOCKS.listChildren`) : deux listes mises l'une dans l'autre en même temps ne peuvent pas fermer une boucle. Une même liste peut être contenue deux fois.
- Ligne qui contient une liste : seul son multiplicateur se change (`setListChildMultiplier`, 0,25 à 999 ; refusé dans une liste archivée, et sur une ligne qui n'est pas une liste : « Cette ligne n’est pas une liste : elle n’a pas de multiplicateur. », `NOT_A_LIST_LINE_MESSAGE`) ; `updateListItem` la refuse (« Cette ligne est une liste : seul son multiplicateur se change. », `LIST_LINE_MESSAGE`). Son libellé lu (`label` en GraphQL) est le nom de la liste contenue.

## Catégories de listes

Les catégories des listes sont les [catégories](../cross-cutting/categories.md) utilisables pour les listes (`forLists`), en arbre, partagées avec les autres fonctionnalités ; créée depuis les réglages des listes, une catégorie demande une couleur et est utilisable pour les listes. La catégorie d’un élément de liste ou de liste à cocher est une catégorie utilisable pour les achats ([Achats](shopping.md#catégories)).

- Supprimer une catégorie la retire des listes (les listes restent).
- Archivée : plus choisissable, celles déjà en place restent.

## Ajouter une liste à une liste d'achats

Source : `addListToShoppingList`, `addPartsToList`, `removeListFromShoppingList`, `fitForShopping`, `withSource` (`lists.ts`), `editablePlace` (`shopping.ts`), `itemsToBuy` (`list-stock.ts`), `linesAfterStock` et `coveredByStock` (paquet partagé).

Une liste s'ajoute à une liste d’achats ou à une commande (`shoppingListId` ou `orderId`, l'un des deux : « Une liste d’achats ou une commande attendue. »), par le même calcul (besoins, stock, verrou) ; une commande sans liste d’achats compte comme une liste d’achats (ses éléments), une commande d'une liste d’achats avec les éléments de sa liste d’achats.

- La liste d’achats (celle de la commande) ne doit être ni archivée (« Élément archivé : restaurez-le pour le modifier. ») ni close (« Liste d’achats clôturée : rouvrez-la, ou rouvrez l’une de ses tâches, pour changer ses éléments. », voir [Clôture](shopping.md#clôture)), la liste ni archivée ni en brouillon (`DRAFT_LIST_MESSAGE`, voir [Brouillons](#brouillons)).
- La liste est dépliée (listes contenues comprises, voir plus haut), chaque élément multiplié (`timesList`, arrondi à 5 décimales) puis adapté aux limites des achats : libellé coupé à 250 caractères, note à 65 536 (textes enregistrés avant ces limites), quantité plafonnée à 999 999.
- Clé d'addition (`productKey`) : le produit, sinon le libellé normalisé (`nameKey` : sans casse, accents ni espaces en trop) et l'unité. Un élément de la liste d’achats (ou de la commande sans liste d’achats) **pas encore acheté** de même clé reçoit la part de la liste ajoutée dans ses sources ; il ne reste facultatif que si toutes ses listes le disent. Sinon un nouvel élément est créé en dernier (sur la liste d’achats et dans la commande, quand la liste est ajoutée à une commande), sans quantité tapée à la main (ni quantité) : avec un produit, ses champs (ceux de l'élément de liste en priorité) ; sans produit, ceux de l'élément de liste.
- Sources (`ShoppingItemSource`) : une ligne par liste et par élément, toujours écrite, gardée avec son identifiant : la liste, son libellé, ce qu'elle demande (`needed`, avant le stock, augmenté si la liste est ajoutée de nouveau) ; une nouvelle se place après les autres (position la plus grande + 1), et les sources se lisent par position puis identifiant (`SOURCES_ORDER`).
- **Quantité** : lue, jamais enregistrée, comme le dit [Quantité d'un élément](shopping.md#quantité-dun-élément) : ce que demandent les listes de l'élément moins le stock du produit suivi en stock (3 kg en stock, une liste de 2 kg puis une de 2 kg : 1 kg ; 5 kg puis 2 kg : 4 kg), sauf quand une quantité est tapée à la main sur l'élément : elle reste telle quelle, la liste ajoutée ne la change pas. Un élément que le stock couvre (sans quantité tapée à la main) reste sur la liste d’achats à 0, avec ses sources (il est **couvert par le stock**).
- **Commande d'une liste d’achats** : ses lignes vont sur la liste d’achats et dans la commande, comme les produits ajoutés à une commande (voir [Ajouts](shopping.md#ajouts)) : la part va à l'élément de même clé de la commande, sinon à celui de la liste d’achats qui n'est dans aucune commande (mis dans la commande ; jamais un élément payé avec sa liste d’achats, qui est acheté : une liste ne s'additionne qu'à des éléments pas encore achetés, voir [Liste d’achats payée en magasin](shopping.md#liste-payée-en-magasin)) , sinon un nouvel élément est fait sur la liste d’achats et dans la commande : l'élément d'une autre commande n'est jamais touché (un produit peut avoir plusieurs éléments au même endroit, voir [Ajouts](shopping.md#ajouts)). Une liste d’achats « Courses » avec du lait (dans aucune commande) et du pain (commande A) : une liste « Petit-déjeuner » (lait, pain, café) ajoutée à la commande B met le lait dans B avec sa part, laisse le pain de A tel quel et crée un pain dans B, et crée le café sur la liste d’achats et dans B.
- **Commande sans liste** : ses lignes vont dans la commande seule, additionnées à ses éléments.
- Ajout et retrait se font un à la fois sur un porteur (la liste d’achats, ou la commande sans liste d’achats), sous le verrou de ses éléments (`lockHolderItems`, `LOCKS.shoppingListItems`, les éléments lus après lui) : deux listes ajoutées en même temps s'additionnent l'une après l'autre, sur un seul élément.
- Renvoie `added` (sources des listes ajoutées qui ajoutent quelque chose à acheter, ou sans quantité), et `covered` (celles que le stock couvre : à 0), lus après l'ajout ; GraphQL : type `ListsAdded`.
- Retirer une liste d'une liste d’achats : sa ligne de sources est supprimée de tous les éléments de la liste d’achats (dans une commande ou non) ; d'une commande : de ses éléments seulement (ceux de la liste d’achats dans aucune commande ou dans une autre commande gardent leur part) ; d'une commande d'une liste d’achats, la part de chaque élément pas encore acheté de la commande revient toujours sur la liste d’achats, dans aucune commande, que l'élément veuille autre chose ou non (`partBackToList`) : à l'élément du même produit (ou même libellé et unité) pas encore acheté dans aucune commande, ajoutée à la part de la même liste ou en source de plus, sinon dans un nouvel élément dans aucune commande (les champs de l'élément, sans quantité tapée à la main) ; l'élément de la commande garde ce qu'il veut d'autre, et sans rien d'autre il est supprimé, sauf s'il a des commentaires (il reste dans la commande, sans rien) ; un élément qu'elle seule apportait, sans commentaires, quand la liste d’achats n'a pas d'élément du même produit dans aucune commande, quitte simplement la commande (et sa livraison, plus « Manquant ») avec sa part. Deux éléments de la commande d'un même produit : leurs parts s'additionnent sur le même élément de la liste d’achats ; un élément acheté garde ce qui a été acheté ; un élément pas encore acheté qu'elle seule apportait, sans quantité tapée à la main, est supprimé, sauf s'il a des commentaires (il reste, sans quantité) ; retirée d'une commande d'une liste d’achats, voir ci-dessus ; une liste supprimée depuis ne peut plus être retirée (sa part n'a plus de liste).

## Utiliser une liste (stock)

Source : `useList` dans `apps/api/src/services/shopping/stock.ts`.

- Liste non archivée, pas en brouillon (« Liste en brouillon : rendez-la active pour l’utiliser. »), multiplicateur valide.
- La liste est dépliée (listes contenues comprises) ; les éléments consommables, de produit, avec quantité sont additionnés par produit (`usedProducts`) ; chaque produit voit sa quantité retirée du stock (tous ses emplacements, rien d'un produit archivé), les lots qui périment le plus tôt d'abord ; mouvement de type `CONSUMPTION` lié à la liste utilisée.
- Renvoie `taken` (produits dont quelque chose a été retiré) et `short` (en manque, au libellé de leur premier élément : ce qu'il y avait a été pris).

Voir [Règles du stock](stock.md).

## Listes d'une routine, d'un évènement, d'une tâche

Source : `setListLinks`, `ownerScope`.

- Exactement un propriétaire : routine, évènement ou tâche (« Une routine, un évènement ou une tâche, un seul. ») ; il doit exister (« Routine », « Évènement », « Tâche ») et ne pas être archivé (« Élément archivé : restaurez-le pour le modifier. »).
- 50 listes au plus (« 50 listes au plus. »), chacune existante, avec son multiplicateur.
- Une liste archivée déjà attachée reste ; elle n'est pas attachée à nouveau.
- L'enregistrement remplace tous les rattachements, dans l'ordre donné.
- Les listes à cocher déjà faites ne changent pas ; celles faites ensuite suivent les nouvelles listes.
- Supprimer la routine, l'évènement ou la tâche supprime ses rattachements et ses listes à cocher.
- Une série d'évènement coupée ou séparée (« Celle-ci et les suivantes », décalage mixte), ou une occurrence reportée : chaque nouvelle série, et le report, reprend ses listes (mêmes multiplicateurs, même ordre) ; les listes à cocher déjà faites suivent leur occurrence (`copyEventListLinks`).
- Une occurrence qu'un changement de règle fait disparaître (évènement ou routine, voir [Agenda](../activities/calendar.md) et [Routines](../activities/routines.md#occurrences-qui-disparaissent)) perd sa liste à cocher, comme une occurrence supprimée (évènement : « Cette occurrence », « Celle-ci et les suivantes » ; routine : « Supprimer celle-ci et les suivantes ») ; la confirmation compte les listes commencées (au moins un élément coché, `checklists`), les autres partent sans être comptées. De même pour une tâche, une routine, un évènement ou un calendrier supprimé, et pour les listes perdues d’une transformation tâche ↔ routine. Une liste à cocher qui part ainsi avec son propriétaire ou son occurrence (cascade de la base, `deleteGoneChecklists`) ne rend pas au stock ce que ses éléments cochés avaient sorti : ce qui a été coché a été consommé, la consommation reste dans les mouvements du stock, sans lien vers la liste (seuls « Retirer » un élément, « Refaire » la liste et décocher rendent au stock).
- Une tâche transformée en routine lui passe ses listes et sa liste à cocher (sur la première occurrence) ; une routine transformée en tâche lui passe ses listes et la liste à cocher de son occurrence en cours (sinon la suivante, sinon la première), les autres partent avec elle.

## Listes à cocher

Source : `checklist`, `resetChecklist`, `addListToChecklist`, `addChecklistItem`, `updateChecklistItem`, `setChecklistItemsChecked`, `deleteChecklistItem`.

- Propriétaire : une routine ou un évènement avec une date d'occurrence (sinon « Date de l'occurrence requise. »), ou une tâche ; aucun : « Une routine, un évènement ou une tâche. ».
- Une seule liste par occurrence de routine, par occurrence d'évènement, par évènement unique et par tâche (contraintes d'unicité de la base) ; celle d'un évènement unique est sur sa seule occurrence, sans jour (`checklistDay`, comme ses commentaires) : son jour changé, la même liste reste ; faite en même temps par deux requêtes : la seconde reprend celle de la première.
- Faite à la première demande (`checklist`) à partir des listes du propriétaire ni archivées ni en brouillon, dépliées (listes contenues comprises) : éléments multipliés et additionnés par clé (même produit, ou même libellé et unité), sources notées, consommable si l'une des parts l'est, dans l'ordre des listes. Sans liste attachée : pas de liste à cocher (`null`). Si deux requêtes la créent en même temps, la première créée est renvoyée.
- Refaire (`resetChecklist`) : ce que ses éléments cochés avaient sorti du stock est rendu, puis tous ses éléments sont supprimés et recréés depuis les listes actuelles (coches et changements perdus) ; rend la liste à cocher telle qu’enregistrée.
- Ajouter une liste : liste ni archivée ni en brouillon, dépliée ; éléments additionnés à ceux de la liste d’achats de même clé (cochés ou non ; consommable si l'une des parts l'est, comme à la création), sinon ajoutés en dernier. Une ligne déjà cochée : le complément sort aussitôt du stock (ce qu'elle avait sorti rendu, puis sa nouvelle quantité sortie).
- Élément ajouté à la main : schéma d'un élément de liste (seuls produit, libellé, catégorie, quantité, unité, note, consommable sont gardés) ; produit et catégorie vérifiés.
- Cocher / décocher (`setChecklistItemsChecked`) : `checkedAt` mis à maintenant ou effacé ; dans la même transaction, chaque élément consommable de produit avec quantité est retiré du stock à la coche (une seule fois : pas de nouveau retrait s'il a déjà un mouvement) et rendu au décochage.
- Retirer un élément : ce qu'il avait sorti du stock est rendu, puis il est supprimé.
- Modifier un élément (`updateChecklistItem`, `ListItemPatch`) : les champs changés seulement, vérifiés comme l'élément entier ; seul ce qu'ils désignent est vérifié de nouveau, seuls les champs donnés sont écrits.
- Modifier un élément coché : si son produit, sa quantité ou « consommable » change, ce qu'il avait sorti du stock est rendu, puis ce qu'il sort maintenant sort (de 2 à 3 piles : une de plus).
- Les listes à cocher ne sont pas archivables ; elles sont en lecture seule avec leur propriétaire archivé (routine, évènement, tâche) : refaire, ajouter une liste ou un élément, modifier, cocher, décocher et retirer sont refusés (« Élément archivé : restaurez-le pour le modifier. »). La première demande (`checklist`) fait encore la liste à cocher d'un propriétaire archivé, pour la lire.

## Brouillons

Une liste peut être un brouillon (`draft` ; `createList(input, draft)`, `setDraft(LIST, …)`), vérifiée comme une liste active ; elle n’est pas archivée. Voir [Brouillons](../cross-cutting/drafts.md).

Tant qu’elle est un brouillon, elle se prépare (ses éléments, ses listes contenues) mais ne sert nulle part : « Liste en brouillon : rendez-la active pour l’ajouter. » (`DRAFT_LIST_MESSAGE`, `assertListsUsable` de `lists.ts`) quand elle est ajoutée à une liste d’achats ou à une commande (`addListToShoppingList`), choisie à la création d’une liste d’achats (`createShoppingList`, sous `listIds`), ajoutée à une liste à cocher (`addListToChecklist`), mise dans une autre liste (`addListChild`, sous `childListId`) ou nouvellement attachée à une routine, un évènement ou une tâche (`setListLinks`) ; utilisée sur le stock (`useList`) : « Liste en brouillon : rendez-la active pour l’utiliser. » (`DRAFT_LIST_USED_MESSAGE`). Attachée avant d’être un brouillon, elle reste attachée mais les listes à cocher faites ou refaites ensuite la laissent de côté, comme une liste archivée (`listPartsOf`).

Une liste contenue dans une autre ne passe pas en brouillon : « Liste contenue dans une autre liste : retirez-la d’abord pour la mettre en brouillon. » (`CONTAINED_LIST_DRAFT_MESSAGE`, `assertListsDraftable`) ; une liste en brouillon n’est ainsi jamais dans une autre. La liste qui en contient d’autres peut être un brouillon. À l’écran, son bouton « Brouillon » est alors désactivé avec ce message, et une liste en brouillon n’est proposée dans aucun choix d’une liste.
