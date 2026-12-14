import { shownCategoryColor, usableFor, type CategoryUsage, type CategoryUsageFlags } from '@ordo/shared';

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
