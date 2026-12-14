# Catégories

Règles de la liste unique « Catégories » : un arbre par espace, partagé par les évènements, les tâches, les routines, les projets, les listes, la trésorerie et les achats ; ce pour quoi chaque catégorie est utilisable, la règle d’une sous-catégorie et de sa catégorie parente, le choix d’une catégorie sur un élément, la suppression. Sources : `apps/api/src/services/categories/categories.ts` (`createCategory`, `updateCategory`, `moveCategory`, `deleteCategory`, `categoryForLabel`, `CATEGORY_ROWS`, `CATEGORIES_ARCHIVE_WRITES`), `apps/api/src/services/categories/usable.ts` (`usableCategoryIds`, `assertUsableCategory`, `usableWhere`), `apps/api/src/graphql/modules/categories.ts`, `packages/shared/src/categories/categories.ts`, `apps/api/prisma/schema.prisma` (`Category`), migration `20261214150000_shared_categories` (déclencheurs `Category_usages_check` et `Category_usages_cascade`, index `Category_top_label_key`).

Voir aussi : [Archivage](archiving.md), [Nommage](naming.md), [Ordre manuel](ordering.md), [Code partagé : catégories](../../shared/cross-cutting/categories.md), [Code web : catégories](../../web/features/cross-cutting/categories.md).

## Une liste, un arbre

- Une catégorie (`Category`) : un libellé, une couleur facultative, une image, une catégorie parente (aucune : le premier niveau), un ordre manuel parmi ses sœurs, une date d’archivage, et ce pour quoi elle est utilisable. Seul `services/categories` écrit la table (garde eslint `DOMAIN_WRITERS` : `category`).
- Un seul arbre par espace, quelle que soit la fonctionnalité : une même catégorie (« Santé ») sert aux évènements, aux tâches et aux routines quand elle est utilisable pour eux.
- Couleur facultative : sans couleur, une catégorie prend celle de sa parente la plus proche qui en a une, sinon la couleur par défaut (`DEFAULT_LABEL_COLOR`, dans le web : `shownColor`). Les réglages des évènements, des tâches, des projets et des listes demandent une couleur à la création, comme leurs catégories en avaient toujours une.
- Création : dernière parmi ses sœurs ; une catégorie créée depuis les réglages d’une fonctionnalité est utilisable pour elle. Modification (`updateCategory`, `CategoryPatch`) : les champs donnés sur ceux qu’elle a, vérifiés comme la catégorie entière ; un parent `null` la met au premier niveau, une couleur `null` l’efface. Déplacement (`moveCategory`) : sous une autre catégorie ou au premier niveau, à un rang parmi ses sœurs (dernière sans rang). Une catégorie ne va ni sous elle-même ni sous l’une de ses sous-catégories, ni sous une catégorie archivée (voir [Ordre manuel](ordering.md)).
- Libellé unique parmi ses sœurs, premier niveau compris : « Une catégorie porte déjà ce libellé. » (vérifié par le service, `assertLabelFree`, puis par la base : index unique `Category_workspaceId_parentId_label_key` et, pour le premier niveau, `Category_top_label_key`). Le même libellé reste libre sous une autre parente.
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

`deleteCategory`, en une transaction : ses sous-catégories remontent d’un niveau (sous sa parente) ; les éléments qui l’avaient la perdent (liens retirés des évènements, tâches, routines, projets, listes, mouvements, lignes, budgets et réglages de la société ; produits et éléments laissés sans catégorie) ; un budget dont c’était la seule catégorie est supprimé d’abord (`deleteBudgetsOnlyIn`, `services/treasury/treasury-settings.ts`). La modification et la suppression passent par les règles des tâches (`automated`).

## Libellés reçus d’ailleurs

`categoryForLabel(usage, label, color)` donne la catégorie d’un libellé d’un label GitHub (synchronisation) ou d’une colonne d’un tableau importé de tâches : parmi celles utilisables pour l’usage, celle de même nom (`sameName`, libellé coupé à 250 caractères) ; sinon la catégorie de même nom du premier niveau, rendue utilisable pour l’usage ; sinon une nouvelle au premier niveau, utilisable pour lui.

## Dans le web

Les réglages de chaque fonctionnalité montrent les catégories utilisables pour elle (`CategoriesSettings`), en arbre ; une catégorie créée là l’est pour elle. Ailleurs dans la fonctionnalité, les catégories qui ne lui sont pas utilisables sont lues comme archivées (`categoriesShownFor`) : affichées sur les éléments qui les ont, jamais proposées.

## Migration des sept listes

La migration `20261214150000_shared_categories` a fait une seule table des catégories d’agenda, étiquettes de tâches, catégories de routines, de projets, de listes, de trésorerie et d’achats :

1. Chaque catégorie copiée avec son identifiant (les liens restent justes), utilisable pour sa liste d’origine.
2. Les catégories de même libellé (sans casse ni accents, espaces de bord retirés et internes réduits à un) sous la même parente dans le même espace fusionnées dans la plus ancienne (date de création, puis rang, puis identifiant), niveau après niveau : elle est utilisable pour tous les usages des fusionnées, active si l’une l’était, garde sa couleur et son image, reçoit leurs liens (chaque lien une fois) et leurs sous-catégories, fusionnées à leur tour.
3. Les identifiants des fusionnées remplacés par le sien partout où une valeur de l’app les garde (règles des tâches, vues, graphiques, réglages).
4. Les anciennes tables supprimées.
