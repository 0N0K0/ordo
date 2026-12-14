import { DEFAULT_LABEL_COLOR, usableFor, type CategoryUsage, type CategoryUsageFlags } from '@ordo/shared';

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
 * Color a category is shown with: its own, else the one of its nearest ancestor that has one, else the default color.
 * @param {ReadonlyMap<string, C>} byId Every category, by id.
 * @param {C} category Category.
 * @returns {string} Color.
 */
export function shownColor<C extends Pick<UsableCategory, 'parentId' | 'color'>>(byId: ReadonlyMap<string, C>, category: C): string {
  const seen = new Set<C>();
  for (let current: C | undefined = category; current && !seen.has(current); current = current.parentId ? byId.get(current.parentId) : undefined) {
    if (current.color) return current.color;
    seen.add(current);
  }
  return DEFAULT_LABEL_COLOR;
}

/**
 * Categories as a feature shows and offers them: every one (its items may keep one no longer usable for it), each with
 * the color it is shown with (`shownColor`), those not usable for it read as archived (shown on the items having them,
 * never offered for a new choice).
 * @param {readonly C[]} categories Every category.
 * @param {CategoryUsage} usage Feature.
 * @returns {(C & { color: string })[]} Categories, those not usable archived.
 */
export function categoriesShownFor<C extends UsableCategory>(categories: readonly C[], usage: CategoryUsage): (C & { color: string })[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  return categories.map((category) => ({ ...category, color: shownColor(byId, category), archived: category.archived || !usableFor(category, usage) }));
}
