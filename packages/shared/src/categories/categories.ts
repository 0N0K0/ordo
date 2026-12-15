import { z } from 'zod';
import { requiredText } from '../core/rules';
import { nameKey } from '../core/text';
import { lineageOf } from '../core/tree';
import { DEFAULT_LABEL_COLOR, optionalColorSchema } from '../core/workspace';

/** What a category may be used for (« Utilisable pour »), in the order of the menu. */
export const CATEGORY_USAGES = ['EVENTS', 'TASKS', 'ROUTINES', 'PROJECTS', 'LISTS', 'TREASURY', 'SHOPPING'] as const;
export type CategoryUsage = (typeof CATEGORY_USAGES)[number];

/** Field of a category telling whether it is usable for each usage (a column of the table). */
export const CATEGORY_USAGE_FIELDS = {
  EVENTS: 'forEvents',
  TASKS: 'forTasks',
  ROUTINES: 'forRoutines',
  PROJECTS: 'forProjects',
  LISTS: 'forLists',
  TREASURY: 'forTreasury',
  SHOPPING: 'forShopping',
} as const satisfies Record<CategoryUsage, string>;
export type CategoryUsageField = (typeof CATEGORY_USAGE_FIELDS)[CategoryUsage];

/** Fields of the usages, in the order of the usages. */
export const CATEGORY_USAGE_FIELD_LIST: readonly CategoryUsageField[] = CATEGORY_USAGES.map((usage) => CATEGORY_USAGE_FIELDS[usage]);

/**
 * Key of the label of a category: two categories of the same key under the same parent are the same category (refused
 * by its service, merged by the migration that made the shared list). The key of a name (`nameKey`: spaces, case and
 * accents aside), the ligatures spelt out (« Cœur » is « coeur »).
 * @param {string} label Label.
 * @returns {string} Key.
 */
export function categoryKey(label: string): string {
  return nameKey(label).replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ß/g, 'ss');
}

/** Words of each usage: its label (« Utilisable pour » : « Tâches ») and what it is for in a sentence (« les tâches »). */
export const CATEGORY_USAGE_WORDS: Record<CategoryUsage, { label: string; of: string }> = {
  EVENTS: { label: 'Évènements', of: 'les évènements' },
  TASKS: { label: 'Tâches', of: 'les tâches' },
  ROUTINES: { label: 'Routines', of: 'les routines' },
  PROJECTS: { label: 'Projets', of: 'les projets' },
  LISTS: { label: 'Listes', of: 'les listes' },
  TREASURY: { label: 'Trésorerie', of: 'la trésorerie' },
  SHOPPING: { label: 'Achats', of: 'les achats' },
};

/** Usages of a category, one flag per usage (`forEvents`…). */
export type CategoryUsageFlags = Record<CategoryUsageField, boolean>;

/**
 * Whether a category is usable for a usage.
 * @param {Partial<CategoryUsageFlags>} category Category (its flags).
 * @param {CategoryUsage} usage Usage.
 * @returns {boolean} Usable.
 */
export function usableFor(category: Partial<CategoryUsageFlags>, usage: CategoryUsage): boolean {
  return category[CATEGORY_USAGE_FIELDS[usage]] === true;
}

/**
 * Message refusing a category newly given to an item of a usage it is not usable for.
 * @param {CategoryUsage} usage Usage.
 * @returns {string} Message.
 */
export const categoryNotUsableMessage = (usage: CategoryUsage): string => `Cette catégorie n’est pas utilisable pour ${CATEGORY_USAGE_WORDS[usage].of}.`;

/**
 * Message refusing a usage a sub-category's parent does not have.
 * @param {CategoryUsage} usage Usage.
 * @returns {string} Message.
 */
export const parentNotUsableMessage = (usage: CategoryUsage): string => `La catégorie parente n’est pas utilisable pour ${CATEGORY_USAGE_WORDS[usage].of}.`;

/** Message of a label already taken among the siblings of a category. */
export const CATEGORY_LABEL_TAKEN = 'Une catégorie porte déjà ce libellé.';

/** Flags of the usages, each optional (none: not usable for it). */
const usageFlags = Object.fromEntries(CATEGORY_USAGE_FIELD_LIST.map((field) => [field, z.boolean().optional()])) as Record<CategoryUsageField, z.ZodOptional<z.ZodBoolean>>;

/**
 * Category (the shared list « Catégories »): a label, a color (none: the one of its parent), a parent (none: the top
 * level) and what it is usable for.
 */
export const categorySchema = z.object({
  label: requiredText(),
  color: optionalColorSchema.optional(),
  parentId: z.string().nullable(),
  ...usageFlags,
});
export type CategoryInput = z.input<typeof categorySchema>;

/**
 * Color a category is shown with (in the app, on GitHub): its own, else the one of its nearest ancestor that has one,
 * else the default color.
 * @param {ReadonlyMap<string, C>} byId Every category, by id (built once by the caller): its ancestors are read there.
 * @param {C} category Category.
 * @returns {string} Color.
 */
export function shownCategoryColor<C extends { id: string; parentId: string | null; color: string | null }>(byId: ReadonlyMap<string, C>, category: C): string {
  return category.color ?? lineageOf(byId, category.parentId).find((item) => item.color)?.color ?? DEFAULT_LABEL_COLOR;
}
