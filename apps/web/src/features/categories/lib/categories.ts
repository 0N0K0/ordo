import { countOf, shownCategoryColor, usableFor, type CategoryUsage, type CategoryUsageFlags } from '@ordo/shared';
import type { CategoryUses } from '../api';

/** A category as a feature reads it: its usages, whether it is archived, its parent and its color (none: its parent's). */
type UsableCategory = Partial<CategoryUsageFlags> & { id: string; archived: boolean; parentId: string | null; color: string | null };

/**
 * Categories usable for a feature (its settings list): the others are left out. A sub-category is usable only for what
 * its parent is, so the tree stays whole.
 * @param {readonly C[]} categories Every category.
 * @param {CategoryUsage} usage Feature.
 * @returns {C[]} Those usable for it.
 */
export function usableCategories<C extends Partial<CategoryUsageFlags>>(categories: readonly C[], usage: CategoryUsage): C[] {
  return categories.filter((category) => usableFor(category, usage));
}

/**
 * Categories as a feature shows and offers them: every one (its items may keep one no longer usable for it), each with
 * the color it is shown with (`shownCategoryColor`), those not usable for it read as archived (shown on the items having them,
 * never offered for a new choice).
 * @param {readonly C[]} categories Every category.
 * @param {CategoryUsage} usage Feature.
 * @returns {(C & { color: string })[]} Categories, those not usable archived.
 */
export function categoriesShownFor<C extends UsableCategory>(categories: readonly C[], usage: CategoryUsage): (C & { color: string })[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  return categories.map((category) => ({ ...category, color: shownCategoryColor(byId, category), archived: category.archived || !usableFor(category, usage) }));
}

/**
 * Items of every feature having a category, in words (« 3 évènements », « 2 tâches », « 1 produit »), the budgets apart
 * unless asked.
 * @param {CategoryUses} uses What uses it.
 * @param {{ budgets?: boolean }} [options] The budgets counted too. Optional. Default = apart.
 * @returns {string[]} Parts, empty without any.
 */
export function usedBy(uses: CategoryUses, { budgets = false }: { budgets?: boolean } = {}): string[] {
  return [
    uses.events ? countOf(uses.events, 'évènement') : '',
    uses.tasks ? countOf(uses.tasks, 'tâche') : '',
    uses.routines ? countOf(uses.routines, 'routine') : '',
    uses.projects ? countOf(uses.projects, 'projet') : '',
    uses.lists ? countOf(uses.lists, 'liste') : '',
    uses.treasuryEntries ? countOf(uses.treasuryEntries, 'mouvement') : '',
    uses.treasuryLines ? countOf(uses.treasuryLines, 'ligne de répartition', 'lignes de répartition') : '',
    budgets && uses.treasuryBudgets ? countOf(uses.treasuryBudgets, 'budget') : '',
    uses.invoiceSettings ? 'les réglages de facturation' : '',
    uses.products ? countOf(uses.products, 'produit') : '',
    uses.shoppingItems ? countOf(uses.shoppingItems, 'élément de liste', 'éléments de listes') : '',
  ].filter(Boolean);
}

/**
 * Parts joined in words: « a, b et c ».
 * @param {string[]} parts Parts.
 * @returns {string} Text.
 */
export const joined = (parts: string[]): string => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} et ${parts.at(-1)}` : (parts[0] ?? ''));

/**
 * What merging a category into another does, in words: what passes to the kept one (« 3 évènements et 1 budget passent
 * à « Nourriture » »), the merged one deleted, its sub-categories moved (one of a label already there merged in turn),
 * the usages united (within those of the parent of the kept one), the budgets that then have the same categories added
 * up in the report.
 * @param {CategoryUses} uses What uses the merged category.
 * @param {string} from Full name of the merged category.
 * @param {string} into Full name of the kept category.
 * @param {{ underParent?: boolean }} [options] The kept one is a sub-category. Optional. Default = at the top level.
 * @returns {string} Text.
 */
export function mergeRisks(uses: CategoryUses, from: string, into: string, { underParent = false }: { underParent?: boolean } = {}): string {
  const items = usedBy(uses, { budgets: true });
  const passing = items.length ? `${joined(items)} ${items.length > 1 || !/^1 /.test(items[0]) ? 'passent' : 'passe'} à « ${into} » ; ` : '';
  const many = uses.subCategories > 1;
  const children = uses.subCategories
    ? ` ${many ? `Ses ${countOf(uses.subCategories, 'sous-catégorie')} passent` : 'Sa sous-catégorie passe'} sous « ${into} » ; ${many ? 'celles d’un libellé qu’elle a déjà y sont fusionnées' : 'elle y est fusionnée si elle en a déjà une de ce libellé'}.`
    : '';
  const usable = ` « ${into} » devient utilisable pour tout ce pour quoi « ${from} » l’était${underParent ? ', dans la limite de ce que permet sa catégorie parente' : ''}.`;
  const budgets = uses.treasuryBudgets ? ' Les budgets qui ont alors les mêmes catégories s’additionnent dans le rapport des budgets.' : '';
  return `${passing}« ${from} » est supprimée.${children}${usable}${budgets}`;
}
