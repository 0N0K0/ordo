# Règles des fiches

Règles des fiches (listes d'éléments réutilisables), de leurs catégories, de leur ajout aux listes d'achats, de leur usage sur le stock, et des listes à cocher des routines, évènements et tâches. Sources : `apps/api/src/services/shopping/sheets.ts`, `apps/api/src/services/shopping/stock.ts` (`useSheet`, `syncChecklistStock`), `apps/api/src/graphql/modules/sheets.ts`, `packages/shared/src/shopping/sheets.ts`. L'usage côté écran est dans [Fiches](../../features/supplies/sheets.md).

## Modèle

| Table           | Rôle                                                                                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Sheet`         | Fiche : libellé, couleur et image (son avatar), note, projet (sinon fiche de l'espace), catégories, ordre, archivage.                                                                                                            |
| `SheetItem`     | Élément : produit ou libellé propre, catégorie des achats, quantité, unité, note, consommable, magasin, lien, périssable et conservation, bénéficiaires, facultatif, commentaires. |
| `SheetCategory` | Catégorie de fiches (liste plate, libellé et couleur).                                                                                                                                            |
| `SheetLink`     | Fiche attachée à une routine, un évènement ou une tâche, avec un multiplicateur.                                                                                                                  |
| `Checklist`     | Liste à cocher d'une occurrence de routine ou d'évènement (`occurrenceDate`), ou d'une tâche.                                                                                                     |
| `ChecklistItem` | Élément d'une liste à cocher : produit ou libellé, catégorie, quantité, unité, note, sources, consommable, `checkedAt`.                                                                           |

Une fiche sert aussi à regrouper des produits achetés ensemble (« Courses de la semaine ») : choisie à la création d’une liste d’achats ([Création](shopping.md#création)) ou ajoutée ensuite.

Une fiche « consommable » (recette) est consommée quand elle sert ; un élément non consommable (valise) revient. Un élément est consommable par défaut (schéma, GraphQL et base, élément ajouté à la main dans une liste à cocher compris) ; dans une liste à cocher, une ligne faite depuis les fiches l'est si l'une de ses parts l'est.

## Validation

Source : `packages/shared/src/shopping/sheets.ts`, `packages/shared/src/shopping/shopping.ts`.

Fiche (`sheetSchema`) :

| Champ         | Règle et message                                                                                            |
| ------------- | ----------------------------------------------------------------------------------------------------------- |
| `label`       | Requis (« Le libellé est requis. »), 250 caractères au plus (`TEXT_MAX`).                      |
| `color`       | Couleur `#rrggbb` facultative (« Couleur invalide (format #rrggbb). ») ; vide enregistrée `null`. L'image (JPG, PNG, WebP ou SVG, 1 Mo au plus) est donnée à part : remplacée ou retirée ; une image que plus rien n'utilise est supprimée (`resolveIconUpdate`, `deleteOrphanIcons`). |
| `note`        | Texte multiligne, 4 000 caractères au plus (« 4 000 caractères maximum. ») ; vide enregistrée `null`.       |
| `projectId`   | Projet actif (« Projet ») ; un projet archivé déjà en place est accepté.                                    |
| `categoryIds` | 50 au plus ; doublons retirés ; existantes et non archivées, sauf celles déjà sur la fiche (« Catégorie »). |

Élément de fiche (`sheetItemSchema`, aussi `checklistItemSchema`) :

| Champ                      | Règle et message                                                                                                       |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `label`                    | Requis, 250 caractères au plus.                                                                                        |
| `productId`, `categoryId`  | Doivent exister (« Produit », « Catégorie ») ; non archivés, sauf ceux déjà sur l'élément. |
| `quantity`                 | Nombre (« Nombre attendu. »), ≥ 0 (« Quantité positive attendue. »), ≤ 999 999 (« Quantité trop grande. »), ou `null`. |
| `unitId`                   | Une unité de l'espace (`unitIdSchema` ; « Unité introuvable. » sinon), vide = `null` ; unité archivée refusée si nouvelle. |
| `note`                     | Markdown, 65 536 caractères au plus (`itemNoteSchema`), vide = `null`.                                                 |
| `consumable`               | Vrai par défaut (élément de fiche).                                                                                    |
| `storeId`                  | Magasin non archivé (sauf déjà en place).                                                                              |
| `url`                      | Lien `http(s)` (« Lien invalide (http ou https). ») ou vide.                                                           |
| `perishable`, `storageId`  | Le mode de conservation n'est gardé que pour un élément périssable ; non archivé sauf déjà en place.                   |
| `memberIds`, `relationIds` | 50 au plus chacun ; personnes vérifiées (`assertPeople`).                                                              |
| `optional`                 | Faux par défaut.                                                                                                       |

Catégorie de fiches (`sheetCategorySchema`) : libellé requis, 250 caractères au plus, unique dans l'espace (« Une catégorie porte déjà ce libellé. ») ; couleur `#rrggbb` requise (« Couleur invalide (format #rrggbb). »).

Multiplicateur (`sheetMultiplierSchema`) : strictement positif (« Multiplicateur positif attendu. »), 999 au plus (« 999 au plus. ») ; enregistré avec 2 décimales. Un multiplicateur nouveau ou changé vaut 0,25 au moins (« 0,25 au moins. », `SHEET_MULTIPLIER_MIN`) : une fiche utilisée, ajoutée à une liste d’achats ou à une liste à cocher (`newSheetMultiplierSchema`), une fiche attachée à une routine, un évènement ou une tâche (`setSheetLinks`, sous `links.N.multiplier`). Un multiplicateur déjà enregistré plus petit reste valable tant que sa fiche le garde tel quel (enregistrer les autres fiches de l’élément ne le refuse pas). Écran : voir [Fiches](../../features/supplies/sheets.md#utiliser-une-fiche).

## Fiches

Source : `createSheet`, `updateSheet`, `duplicateSheet`, `deleteSheet`.

- Créée en dernière de la liste ; ses éléments s'ajoutent ensuite un par un.
- Modification (`updateSheet`, `SheetPatch`) : les champs changés seulement (nom, couleur, image, note, projet, catégories), vérifiés comme la fiche entière ; le projet et les catégories ne sont vérifiés que donnés (le projet ou les catégories qu’elle a restent valables, même archivés), seuls les champs donnés sont écrits ; rend la fiche.
- Fiche archivée : lecture seule (« Fiche » archivée refusée à la modification, à l'ajout, au changement et au retrait d'éléments, à la duplication, à l'usage). L'archivage passe par la mutation commune `setArchived` (type `SHEET`) : voir [Archivage](../cross-cutting/archiving.md).
- Minuteurs enregistrés (`savedCountdownIds`) : ceux de l’espace que la fiche lance (20 au plus), changés par `setSavedCountdownLinks` (pas par `updateSheet`), refusé pour une fiche archivée ; voir [Alarmes](../activities/alarms.md#minuteurs-enregistrés).
- Duplication : même libellé, mêmes couleur, image, note, projet, catégories (gardés même archivés : ils sont déjà les siens), minuteurs enregistrés, éléments (tous leurs champs, bénéficiaires compris, même ordre), en dernière de la liste, en une seule transaction ; les commentaires ne sont pas copiés.
- Suppression : ses éléments (et leurs commentaires) et ses rattachements aux routines, évènements et tâches partent avec elle, son image aussi quand plus rien ne l'utilise ; les listes d'achats et listes à cocher déjà faites gardent leurs éléments (leurs sources gardent le libellé de la fiche).
- Requête `sheets(projectId?)` : toutes, ou celles d'un projet, dans l'ordre ; `usedBy` = nombre de rattachements.

## Éléments de fiche

Source : `addSheetItem`, `addSheetProducts`, `updateSheetItem`, `deleteSheetItems`.

- Ajouté en dernier.
- Depuis les produits (`addSheetProducts`) : produits non archivés, triés par libellé, chacun avec sa catégorie, quantité, unité, consommable, magasin, lien, conservation et bénéficiaires ; renvoie le nombre ajouté.
- Retrait de plusieurs éléments refusé si l'un est dans une fiche archivée ; leurs commentaires partent avec eux.
- Modification (`updateSheetItem`, `SheetItemPatch`) : les champs changés seulement, vérifiés comme l'élément entier ; seul ce qu'ils désignent est vérifié de nouveau (produit, catégorie, magasin, conservation, unité, bénéficiaires : ceux qu'il a restent valables, même archivés), seuls les champs donnés sont écrits (la conservation avec « périssable ») ; refusée dans une fiche archivée.
- Un élément dont le produit est supprimé garde son libellé.

## Catégories de fiches

Source : `sheetCategories = createLabelService('sheetCategory', …)` ; mutations communes `labelMutations('SheetCategory', …)` ; voir [Noms et libellés](../cross-cutting/naming.md).

- Supprimer une catégorie la retire des fiches (les fiches restent).
- Archivée : plus choisissable, celles déjà en place restent.

## Ajouter une fiche à une liste d'achats

Source : `addSheetToShoppingList`, `removeSheetFromShoppingList`, `fitForShopping`, `withSource`.

- La liste ne doit être ni archivée (« Élément archivé : restaurez-le pour le modifier. ») ni close (« Liste clôturée : rouvrez-la, ou rouvrez l’une de ses tâches, pour changer ses éléments. », voir [Clôture](shopping.md#clôture)), la fiche non archivée.
- Chaque élément est multiplié (`timesSheet`, arrondi au millième) puis adapté aux limites des achats : libellé coupé à 250 caractères, note à 65 536 (textes enregistrés avant ces limites), quantité plafonnée à 999 999.
- Clé d'addition (`productKey`) : le produit, sinon le libellé normalisé (`nameKey` : sans casse, accents ni espaces en trop) et l'unité. Un élément de la liste **pas encore acheté** de même clé voit sa quantité augmentée et la part de la fiche notée dans ses sources (`sheetSources` : `[{ sheetId, label, quantity }]`) ; il ne reste facultatif que si toutes ses fiches le disent.
- Sinon un nouvel élément est créé en dernier : avec un produit, ses champs (ceux de l'élément de fiche en priorité) ; sans produit, ceux de l'élément de fiche.
- Renvoie le nombre d'éléments de la fiche.
- Retirer une fiche d'une liste : sa part est retirée des quantités (jamais en dessous de 0) et de ses sources ; un élément qu'elle seule apportait, pas encore acheté, sans quantité restante, est supprimé.

## Utiliser une fiche (stock)

Source : `useSheet` dans `apps/api/src/services/shopping/stock.ts`.

- Fiche non archivée, multiplicateur valide.
- Pour chaque élément consommable, de produit, avec quantité : quantité × multiplicateur retirée du stock de ce produit (tous ses emplacements, rien d'un produit archivé), les lots qui périment le plus tôt d'abord ; mouvement de type `CONSUMPTION` lié à la fiche.
- Renvoie `taken` (éléments dont quelque chose a été retiré) et `short` (libellés en manque : ce qu'il y avait a été pris).

Voir [Règles du stock](stock.md).

## Fiches d'une routine, d'un évènement, d'une tâche

Source : `setSheetLinks`, `ownerScope`.

- Exactement un propriétaire : routine, évènement ou tâche (« Une routine, un évènement ou une tâche, un seul. ») ; il doit exister (« Routine », « Évènement », « Tâche ») et ne pas être archivé (« Élément archivé : restaurez-le pour le modifier. »).
- 50 fiches au plus (« 50 fiches au plus. »), chacune existante, avec son multiplicateur.
- Une fiche archivée déjà attachée reste ; elle n'est pas attachée à nouveau.
- L'enregistrement remplace tous les rattachements, dans l'ordre donné.
- Les listes à cocher déjà faites ne changent pas ; celles faites ensuite suivent les nouvelles fiches.
- Supprimer la routine, l'évènement ou la tâche supprime ses rattachements et ses listes à cocher.
- Une série d'évènement coupée ou séparée (« Celle-ci et les suivantes », décalage mixte), ou une occurrence reportée : chaque nouvelle série, et le report, reprend ses fiches (mêmes multiplicateurs, même ordre) ; les listes à cocher déjà faites suivent leur occurrence (`copiedEventSheetLinks`).
- Une occurrence qu'un changement de règle fait disparaître (évènement ou routine, voir [Agenda](../activities/calendar.md) et [Routines](../activities/routines.md#occurrences-qui-disparaissent)) perd sa liste à cocher, comme une occurrence supprimée (évènement : « Cette occurrence », « Celle-ci et les suivantes » ; routine : « Supprimer celle-ci et les suivantes ») ; la confirmation compte les listes commencées (au moins un élément coché, `checklists`), les autres partent sans être comptées. De même pour une tâche, une routine, un évènement ou un calendrier supprimé, et pour les listes perdues d’une transformation tâche ↔ routine.
- Une tâche transformée en routine lui passe ses fiches et sa liste à cocher (sur la première occurrence) ; une routine transformée en tâche lui passe ses fiches et la liste à cocher de son occurrence en cours (sinon la suivante, sinon la première), les autres partent avec elle.

## Listes à cocher

Source : `checklist`, `resetChecklist`, `addSheetToChecklist`, `addChecklistItem`, `updateChecklistItem`, `setChecklistItemsChecked`, `deleteChecklistItem`.

- Propriétaire : une routine ou un évènement avec une date d'occurrence (sinon « Date de l'occurrence requise. »), ou une tâche ; aucun : « Une routine, un évènement ou une tâche. ».
- Une seule liste par occurrence de routine, par occurrence d'évènement, par évènement unique et par tâche (contraintes d'unicité de la base) ; celle d'un évènement unique est sur sa seule occurrence, sans jour (`checklistDay`, comme ses commentaires) : son jour changé, la même liste reste ; faite en même temps par deux requêtes : la seconde reprend celle de la première.
- Faite à la première demande (`checklist`) à partir des fiches non archivées du propriétaire : éléments multipliés et additionnés par clé (même produit, ou même libellé et unité), sources notées, consommable si l'une des parts l'est, dans l'ordre des fiches. Sans fiche attachée : pas de liste (`null`). Si deux requêtes la créent en même temps, la première créée est renvoyée.
- Refaire (`resetChecklist`) : ce que ses éléments cochés avaient sorti du stock est rendu, puis tous ses éléments sont supprimés et recréés depuis les fiches actuelles (coches et changements perdus).
- Ajouter une fiche : fiche non archivée ; éléments additionnés à ceux de la liste de même clé (cochés ou non ; consommable si l'une des parts l'est, comme à la création), sinon ajoutés en dernier. Une ligne déjà cochée : le complément sort aussitôt du stock (ce qu'elle avait sorti rendu, puis sa nouvelle quantité sortie).
- Élément ajouté à la main : schéma d'un élément de fiche (seuls produit, libellé, catégorie, quantité, unité, note, consommable sont gardés) ; produit et catégorie vérifiés.
- Cocher / décocher (`setChecklistItemsChecked`) : `checkedAt` mis à maintenant ou effacé ; dans la même transaction, chaque élément consommable de produit avec quantité est retiré du stock à la coche (une seule fois : pas de nouveau retrait s'il a déjà un mouvement) et rendu au décochage.
- Retirer un élément : ce qu'il avait sorti du stock est rendu, puis il est supprimé.
- Modifier un élément (`updateChecklistItem`, `SheetItemPatch`) : les champs changés seulement, vérifiés comme l'élément entier ; seul ce qu'ils désignent est vérifié de nouveau, seuls les champs donnés sont écrits.
- Modifier un élément coché : si son produit, sa quantité ou « consommable » change, ce qu'il avait sorti du stock est rendu, puis ce qu'il sort maintenant sort (de 2 à 3 piles : une de plus).
- Les listes à cocher ne sont pas archivables ; elles sont en lecture seule avec leur propriétaire archivé (routine, évènement, tâche) : refaire, ajouter une fiche ou un élément, modifier, cocher, décocher et retirer sont refusés (« Élément archivé : restaurez-le pour le modifier. »). La première demande (`checklist`) fait encore la liste d'un propriétaire archivé, pour la lire.
