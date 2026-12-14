import { CATEGORY_USAGE_FIELDS, categoryNotUsableMessage, type CategoryUsage } from '@ordo/shared';
import { prisma } from '../../db';
import { clientError, fieldError, notFound } from '../../graphql/errors';
import { keptIds, refuseArchived, type ActiveOptions } from '../core/archive';

/** Usage filter of the categories: those usable for it. */
export const usableWhere = (usage: CategoryUsage) => ({ [CATEGORY_USAGE_FIELDS[usage]]: true });

/**
 * Checks the categories given to an item of a usage (an event, a task, an entry…): each exists (NOT_FOUND
 * « Catégorie introuvable. »), and one newly given is neither archived (« Élément archivé… ») nor unusable for that
 * usage (BAD_USER_INPUT « Cette catégorie n’est pas utilisable pour les tâches. »); those the item already has
 * (`keep`) stay valid, whatever they became. Empty values are skipped.
 * @param {CategoryUsage} usage Usage of the item.
 * @param {readonly (string | null | undefined)[] | null | undefined} ids Categories given. Optional.
 * @param {ActiveOptions} [options] Categories kept, field of the errors and of a missing one. Optional.
 * @returns {Promise<string[]>} The categories, each once.
 */
export async function usableCategoryIds(usage: CategoryUsage, ids: readonly (string | null | undefined)[] | null | undefined, options: ActiveOptions = {}): Promise<string[]> {
  const unique = [...new Set(ids ?? [])].filter((id): id is string => !!id);
  if (!unique.length) return unique;
  const field = CATEGORY_USAGE_FIELDS[usage];
  const rows = await prisma.category.findMany({ where: { id: { in: unique } } });
  if (rows.length !== unique.length) throw notFound('Catégorie', options.missingField);
  const kept = keptIds(options.keep);
  for (const row of rows) {
    if (kept.has(row.id)) continue;
    refuseArchived(row, options.field);
    if (!row[field]) {
      const message = categoryNotUsableMessage(usage);
      throw options.field ? fieldError(options.field, message) : clientError('BAD_USER_INPUT', message);
    }
  }
  return unique;
}

/**
 * Checks one category given to an item of a usage (a product, an item of a list…), as `usableCategoryIds`.
 * @param {CategoryUsage} usage Usage of the item.
 * @param {string | null | undefined} id Category given (none: nothing to check).
 * @param {ActiveOptions} [options] Category kept, field of the errors and of a missing one. Optional.
 * @returns {Promise<void>}
 */
export async function assertUsableCategory(usage: CategoryUsage, id: string | null | undefined, options: ActiveOptions = {}): Promise<void> {
  await usableCategoryIds(usage, [id], options);
}

/**
 * Categories among those given that are usable for a usage (archived ones included: values already there), in the order
 * given: what an item keeps when it becomes an item of that usage (a task made a routine…).
 * @param {CategoryUsage} usage Usage of the item it becomes.
 * @param {readonly string[]} ids Categories it has.
 * @returns {Promise<string[]>} Those usable.
 */
export async function usableAmong(usage: CategoryUsage, ids: readonly string[]): Promise<string[]> {
  if (!ids.length) return [];
  const usable = new Set((await prisma.category.findMany({ where: { id: { in: [...ids] }, ...usableWhere(usage) }, select: { id: true } })).map((row) => row.id));
  return ids.filter((id) => usable.has(id));
}

