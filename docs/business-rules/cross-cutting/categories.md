# Catégories

Règles de la liste unique « Catégories » : un arbre par espace, partagé par les évènements, les tâches, les routines, les projets, les listes, la trésorerie et les achats ; ce pour quoi chaque catégorie est utilisable, la règle d’une sous-catégorie et de sa catégorie parente, le choix d’une catégorie sur un élément, la suppression, la fusion. Sources : `apps/api/src/services/categories/categories.ts` (`createCategory`, `updateCategory`, `moveCategory`, `deleteCategory`, `liftedLabelTaken`, `categoryUses`, `categoryForLabel`, `categoriesForLabels`, `CATEGORY_ROWS`, `CATEGORY_LINKS`, `CATEGORIES_ARCHIVE_WRITES`), `apps/api/src/services/categories/merge.ts` (`mergeCategories`, `CATEGORY_MERGED_WITH_ITSELF`, `CATEGORY_MERGED_INTO_SUB`), `replaceCategoryInShopping` (`apps/api/src/services/shopping/shopping.ts`), `withIdReplaced` (`apps/api/src/services/core/json.ts`), `apps/api/src/services/categories/usable.ts` (`usableCategoryIds`, `assertUsableCategory`, `usableAmong`, `usableWhere`), `apps/api/src/services/routines/conversion.ts`, `apps/api/src/graphql/modules/categories.ts`, `packages/shared/src/categories/categories.ts`, `apps/api/prisma/schema.prisma` (`Category`), migration `20261214150000_shared_categories` (déclencheurs `Category_usages_check` et `Category_usages_cascade`, index `Category_top_label_key`).

Voir aussi : [Archivage](archiving.md), [Nommage](naming.md), [Ordre manuel](ordering.md), [Code partagé : catégories](../../shared/cross-cutting/categories.md), [Code web : catégories](../../web/features/cross-cutting/categories.md).

## Une liste, un arbre

- Une catégorie (`Category`) : un libellé, une couleur facultative, une image, une catégorie parente (aucune : le premier niveau), un ordre manuel parmi ses sœurs, une date d’archivage, et ce pour quoi elle est utilisable. Seul `services/categories` écrit la table (garde eslint `DOMAIN_WRITERS` : `category`).
- Un seul arbre par espace, quelle que soit la fonctionnalité : une même catégorie (« Santé ») sert aux évènements, aux tâches et aux routines quand elle est utilisable pour eux.
- Couleur facultative : sans couleur, une catégorie prend celle de sa parente la plus proche qui en a une, sinon la couleur par défaut (`DEFAULT_LABEL_COLOR`) : `shownCategoryColor` (`@ordo/shared`), la même dans le web et sur GitHub. Les réglages des évènements, des tâches, des projets et des listes demandent une couleur à la création, comme leurs catégories en avaient toujours une.
- Création : dernière parmi ses sœurs ; une catégorie créée depuis les réglages d’une fonctionnalité est utilisable pour elle. Modification (`updateCategory`, `CategoryPatch`) : les champs donnés sur ceux qu’elle a, vérifiés comme la catégorie entière ; un parent `null` la met au premier niveau, une couleur `null` l’efface ; renommée, les tâches qui l’ont ont pour date de dernier changement celle du renommage (`markCategoriesChanged`), leurs labels passant à GitHub comme tout changement de leurs catégories (voir [GitHub](github.md#fusion-à-trois-voies-mergefields)) ; rangée sous une autre parente, rien ne change pour elles (un label est son libellé seul). Déplacement (`moveCategory`) : sous une autre catégorie ou au premier niveau, à un rang parmi ses sœurs (dernière sans rang). Une catégorie ne va ni sous elle-même ni sous l’une de ses sous-catégories, ni sous une catégorie archivée (voir [Ordre manuel](ordering.md)).
- Libellé unique parmi ses sœurs, premier niveau compris : « Une catégorie porte déjà ce libellé. ». Le service compare les libellés par leur clé (`categoryKey` : sans casse ni accents — tout signe diacritique —, espaces réduits, ligatures « œ », « æ », « ß » écrites « oe », « ae », « ss » : « Cœur » est « COEUR », « Ōsaka » est « Osaka ») pour une catégorie nouvelle, renommée ou rangée sous une autre parente ; une modification qui garde son libellé et sa parente (couleur, image, usages) ne le vérifie pas : deux sœurs que la migration a laissées de même clé (sa comparaison est plus étroite, voir plus bas) restent modifiables ; la base refuse un libellé exactement égal écrit en même temps (index unique `Category_workspaceId_parentId_label_key` et, pour le premier niveau, `Category_top_label_key`). Le même libellé reste libre sous une autre parente.
- Archivage générique (type `CATEGORY` de `setArchived`) ; apparence et ordre par les listes de réglages (`setSettingsItemLook`, `reorderSettingsItems`, type `CATEGORY`).

## Utilisable pour

| Usage       | Colonne       | Ce qui prend la catégorie                                                                          |
| ----------- | ------------- | -------------------------------------------------------------------------------------------------- |
| Évènements  | `forEvents`   | les évènements                                                                                     |
| Tâches      | `forTasks`    | les tâches                                                                                         |
| Routines    | `forRoutines` | les routines                                                                                       |
| Projets     | `forProjects` | les projets                                                                                        |
| Listes      | `forLists`    | les listes                                                                                         |
| Trésorerie  | `forTreasury` | les mouvements, les lignes de répartition, les budgets, les catégories de paiement de la société |
| Achats      | `forShopping` | les produits, les éléments des listes d’achats, des listes et des listes à cocher                  |

- Une sous-catégorie n’est utilisable que pour ce pour quoi sa parente l’est : une case cochée que la parente n’a pas est refusée sous son champ (« La catégorie parente n’est pas utilisable pour les évènements. »), et la base refuse de même (déclencheur `Category_usages_check`).
- Un usage décoché sur une catégorie l’est aussi sur ses sous-catégories, à tous les niveaux (déclencheur `Category_usages_cascade`).
- Rangée sous une autre parente (modification du parent ou déplacement), une catégorie ne garde que les usages de sa nouvelle parente (ceux que la modification ne donne pas ; ses sous-catégories suivent).
- Un usage décoché, comme une catégorie archivée, ne retire rien : les éléments qui ont la catégorie la gardent (elle reste affichée) ; elle n’est plus proposée et n’est plus donnée de nouveau : « Cette catégorie n’est pas utilisable pour les tâches. » ou « Élément archivé : restaurez-le pour le modifier. » sous le champ. Chaque fonctionnalité vérifie les catégories données par une seule brique, `usableCategoryIds(usage, ids, { keep, field })` (`assertUsableCategory` pour une seule), qui vérifie aussi qu’elles existent (« Catégorie introuvable. »).

## Nombre de catégories par élément

Inchangé d’une fonctionnalité à l’autre : un évènement, une tâche, une routine, un projet, une liste en ont plusieurs ; un mouvement, une ligne de répartition, un budget (au moins une) et chacun des deux choix de la société (paiements des factures, remboursements des avoirs) un ensemble ; un produit, un élément de liste d’achats, de liste ou de liste à cocher au plus une.

## Suppression

Ce qui utilise une catégorie est compté à l’ouverture de la confirmation (`categoryUses`, requête `categoryUses`) : évènements, tâches, routines, projets, listes, mouvements, lignes de répartition, budgets (et ceux qui n’avaient qu’elle, supprimés), réglages de facturation, produits, éléments des listes d’achats, des listes et des listes à cocher, sous-catégories. La confirmation, la même dans les réglages de chaque fonctionnalité, les cite tous, quelle que soit la fonctionnalité d’où l’on supprime (« « Santé » sera supprimée définitivement et retirée de ce qui l’a, qui est conservé : 3 évènements et 2 tâches ; 1 budget qui n’avait qu’elle sera supprimé. Ses 2 sous-catégories remontent d’un niveau. »).

Une sous-catégorie qui remonterait à côté d’une catégorie de même libellé (même clé `categoryKey`) est refusée d’abord, rien n’est supprimé : « « Enfants » existe déjà au niveau au-dessus : renommez-la ou fusionnez-la d’abord. » (`liftedLabelTaken`).

`deleteCategory`, en une transaction : ses sous-catégories remontent d’un niveau (sous sa parente) ; les éléments qui l’avaient la perdent (liens retirés des évènements, tâches, routines, projets, listes, mouvements, lignes, budgets et réglages de la société ; produits et éléments laissés sans catégorie) ; les tâches qui la perdent ont pour date de dernier changement celle de la suppression (`markCategoriesChanged`), leurs labels passant à GitHub comme tout changement de leurs catégories (voir [GitHub](github.md#fusion-à-trois-voies-mergefields)) ; un budget dont c’était la seule catégorie est supprimé d’abord (`deleteBudgetsOnlyIn`, `services/treasury/treasury-settings.ts`). La modification et la suppression passent par les règles des tâches (`automated`).

## Fusion

« Fusionner avec… » (menu « … » d’une catégorie dans les réglages de chaque fonctionnalité, mutation `mergeCategories(fromId, intoId)`) fait d’une catégorie (« Alimentation ») une autre déjà là (« Nourriture »), choisie parmi toutes les catégories de l’espace, quels que soient leurs usages. La confirmation (destructive : « Fusionner » d’abord, « Annuler » ensuite) dit ce qui passe à la catégorie gardée, compté à l’ouverture (`categoryUses`) : « 3 évènements, 2 tâches et 1 budget passent à « Nourriture » ; « Alimentation » est supprimée. Ses 2 sous-catégories passent sous « Nourriture » ; celles d’un libellé qu’elle a déjà y sont fusionnées. « Nourriture » devient utilisable pour tout ce pour quoi « Alimentation » l’était. » ; un toast le dit fait (« « Alimentation » fusionnée avec « Nourriture ». »).

`mergeCategories`, en une transaction, une fusion à la fois dans un espace (`LOCKS.categoryMerge`), par les règles des tâches (`automated`) :

- Refusée, rien n’est écrit : la même catégorie (« Choisissez une autre catégorie que celle fusionnée. »), une sous-catégorie de la fusionnée, à tout niveau (« Une catégorie ne fusionne pas avec l’une de ses sous-catégories. »), une catégorie gardée archivée (« Élément archivé : restaurez-le pour le modifier. » : elle serait modifiée ; la fusionnée peut l’être, elle est supprimée comme par une suppression), une catégorie d’un autre espace (« Catégorie introuvable. »).
- La gardée devient utilisable pour tout ce pour quoi l’une ou l’autre l’était, dans la limite de ce que permet sa parente (une sous-catégorie n’est utilisable que pour ce pour quoi sa parente l’est) ; elle garde son libellé, sa couleur, son image et sa place.
- Les sous-catégories de la fusionnée passent sous la gardée, après les siennes, dans leur ordre, ne gardant que les usages de leur nouvelle parente (comme rangées sous une autre parente) ; celle dont le libellé est celui d’une sous-catégorie de la gardée (même clé `categoryKey`) y est fusionnée à son tour, selon la même règle, à tous les niveaux ; refusée, rien n’est écrit, quand cette sous-catégorie est archivée (« Catégorie « Nourriture › Fruits » : Élément archivé : restaurez-le pour le modifier. »). Fusionnée dans sa propre parente, une sous-catégorie de même libellé qu’elle prend sa place à côté d’elle.
- Ce qui avait la fusionnée a la gardée, une fois quand il avait les deux : évènements, tâches, routines, projets, listes, mouvements, lignes de répartition, budgets (gardés tous : un budget qui avait les deux a la gardée une fois) et réglages de facturation, écrits du côté de la catégorie (ses tables de liaison, seul endroit où un autre domaine que celui de l’élément les écrit) ; produits, éléments des listes d’achats, des listes et des listes à cocher par les achats (`replaceCategoryInShopping`) ; ces éléments ne sont pas modifiés pour autant (leur date de dernière modification reste), sauf les tâches : leurs catégories changent comme par une modification, la date de leur dernier changement est celle de la fusion (`markCategoriesChanged`), et leurs labels passent à GitHub (voir [GitHub](github.md#fusion-à-trois-voies-mergefields)).
- Son identifiant est remplacé par celui de la gardée dans toute valeur JSON de l’espace qui le garde (règles des tâches, qui continuent de s’appliquer, vues, graphiques, réglages de « Ma journée »…), une fois dans une liste (là où il était d’abord), comme l’a fait la migration (`withIdReplaced` ; les colonnes JSON lues dans la base, une nouvelle est couverte d’elle-même ; seule écriture de ces tables hors de leur domaine) ; ces lignes ne sont pas modifiées pour autant.
- La fusionnée est supprimée.

## Libellés reçus d’ailleurs

`categoryForLabel(usage, label, color, known?)` donne la catégorie d’un libellé d’un label GitHub (synchronisation) ou d’une colonne d’un tableau importé de tâches : parmi celles utilisables pour l’usage, celle de même clé (`categoryKey`, libellé coupé à 250 caractères ; celle du premier niveau d’abord) ; sinon la catégorie de même clé du premier niveau, rendue utilisable pour l’usage ; sinon une nouvelle au premier niveau, utilisable pour lui. Une synchronisation lit les catégories une fois (`known`) et les tient à jour.

- Labels d’un item GitHub : `categoriesForLabels` garde d’abord la catégorie de ce nom que la tâche a déjà (même sous une parente), puis passe par `categoryForLabel` ; chaque catégorie une fois (deux labels « Bug » et « bug » en donnent une). La couleur envoyée à GitHub est celle montrée dans l’app (`shownCategoryColor`).
- Import d’un tableau de tâches : ses catégories comparées à celles des tâches par `categoryKey` ; une catégorie absente parmi celles des tâches dont le nom est celui d’une catégorie archivée du premier niveau est refusée au contrôle (« Catégorie « X » : Élément archivé… », restaurez-la d’abord).

## Transformation d’une tâche en routine, et inversement

L’élément créé garde les catégories utilisables pour lui (même archivées : valeurs déjà là) ; les autres sont perdues, comptées dans les pertes à confirmer (`tags` d’une tâche, `categories` d’une routine ; `usableAmong`).

## Dans le web

Les réglages de chaque fonctionnalité montrent les catégories utilisables pour elle (`CategoriesSettings`), en arbre ; une catégorie créée là l’est pour elle. Ailleurs dans la fonctionnalité, les catégories qui ne lui sont pas utilisables sont lues comme archivées (`categoriesShownFor`) : affichées sur les éléments qui les ont, jamais proposées.

## Migration des sept listes

La migration `20261214150000_shared_categories` a fait une seule table des catégories d’agenda, étiquettes de tâches, catégories de routines, de projets, de listes, de trésorerie et d’achats :

1. Chaque catégorie copiée avec son identifiant (les liens restent justes), utilisable pour sa liste d’origine.
2. Les catégories de même libellé (sans casse, sans les accents de sa liste — à, â, ä, á, ã, å, ç, é, è, ê, ë, í, ì, î, ï, ñ, ó, ò, ô, ö, õ, ú, ù, û, ü, ý, ÿ et leurs majuscules — ni les accents décomposés, ligatures « œ », « æ », « ß » écrites « oe », « ae », « ss », espaces de bord retirés et internes réduits à un ; plus étroit que `categoryKey`, qui écarte tout signe diacritique : « Ōsaka » et « Osaka » restent deux sœurs) sous la même parente dans le même espace fusionnées dans la plus ancienne (date de création, puis rang, puis identifiant), niveau après niveau : elle est utilisable pour tous les usages des fusionnées, active si l’une l’était, garde sa couleur et son image (sans elles, la première couleur et la première image des fusionnées, dans le même ordre), reçoit leurs liens (chaque lien une fois) et leurs sous-catégories, fusionnées à leur tour.
3. Les identifiants des fusionnées remplacés par le sien partout où une valeur de l’app les garde (règles des tâches, vues, graphiques, réglages), une fois dans une liste (là où il était d’abord ; les autres valeurs des listes inchangées).
4. Les anciennes tables supprimées.
