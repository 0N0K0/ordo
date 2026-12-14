import { z } from 'zod';
import { requiredText } from '../core/rules';
import { optionalColorSchema } from '../core/workspace';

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
const usageFlags = Object.fromEntries(Object.values(CATEGORY_USAGE_FIELDS).map((field) => [field, z.boolean().optional()])) as Record<CategoryUsageField, z.ZodOptional<z.ZodBoolean>>;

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
