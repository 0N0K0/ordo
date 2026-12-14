import { CATEGORY_LABEL_TAKEN, CATEGORY_USAGE_FIELDS, CATEGORY_USAGES, categorySchema, clipText, parentNotUsableMessage, sameName, type CategoryInput, type CategoryUsage, type CategoryUsageField } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import type { Category, Prisma } from '../../generated/prisma/client';
import { fieldError, parseInput, rethrowUnique } from '../../graphql/errors';
import { archivedRows, type ArchiveWrites } from '../core/archive';
import { assertLabelFree } from '../core/labels';
import { findOrNotFound } from '../core/lookup';
import { BY_POSITION, nextPositionIn } from '../core/ordering';
import { CATEGORY_TREE_MESSAGES, treeListService, type TreeListRows } from '../core/trees';
import { deleteBudgetsOnlyIn } from '../treasury/treasury-settings';
import { automated } from '../tasks/task-automation-engine';

/** Fields of the usages of a category, in the order of the usages. */
const USAGE_FIELDS: readonly CategoryUsageField[] = CATEGORY_USAGES.map((usage) => CATEGORY_USAGE_FIELDS[usage]);

/** Category as validated. */
type ParsedCategory = ReturnType<typeof categorySchema.parse>;

/** Writes of the categories: only this domain writes them. */
export const CATEGORY_ROWS: TreeListRows<Category> = {
  insertOne: (data) => prisma.category.create({ data: data as Prisma.CategoryUncheckedCreateInput }),
  writeOne: (id, data) => prisma.category.update({ where: { id }, data }),
  liftChildren: (id, parentId) => prisma.category.updateMany({ where: { parentId: id }, data: { parentId } }),
  removeOne: (id) => prisma.category.delete({ where: { id } }),
};

/**
 * Usages of a category, every flag given (an omitted one: not usable).
 * @param {Partial<Record<CategoryUsageField, boolean | null>>} item Category.
 * @returns {Record<CategoryUsageField, boolean>} Flags.
 */
const usagesOf = (item: Partial<Record<CategoryUsageField, boolean | null>>): Record<CategoryUsageField, boolean> =>
  Object.fromEntries(USAGE_FIELDS.map((field) => [field, item[field] === true])) as Record<CategoryUsageField, boolean>;

/**
 * Input saving a category as stored under a parent, all else kept (the base of a patch, or a move).
 * @param {Category} item Category as stored.
 * @param {string | null} parentId Parent, null for the top level.
 * @returns {CategoryInput} Input.
 */
const storedInput = (item: Category, parentId: string | null): CategoryInput => ({ label: item.label, color: item.color, parentId, ...usagesOf(item) });

/**
 * The categories, in one tree: a parent exists, is not the category itself nor one of its sub-categories, and is not
 * archived for a new child; a label is unique among the siblings; a sub-category is usable only for what its parent
 * is; a deleted one's sub-categories go up a level.
 */
const categories = treeListService<Category, ParsedCategory, CategoryInput>('category', CATEGORY_ROWS, CATEGORY_TREE_MESSAGES, {
  async parse(input, current) {
    const data = parseInput(categorySchema, input);
    const parentId = data.parentId ?? null;
    await assertLabelFree('category', data.label, { message: CATEGORY_LABEL_TAKEN, exceptId: current?.id, where: { parentId } });
    if (parentId) {
      const parent = await findOrNotFound(prisma.category, parentId, 'Catégorie parente');
      for (const usage of CATEGORY_USAGES) {
        const field = CATEGORY_USAGE_FIELDS[usage];
        if (data[field] && !parent[field]) throw fieldError(field, parentNotUsableMessage(usage));
      }
    }
    return data;
  },
  moveInput: storedInput,
});

/**
 * Creates a category, last among its siblings; it is usable for the usages given (those of its parent at most).
 * @param {CategoryInput} input Category.
 * @returns {Promise<Category>} Category.
 */
export async function createCategory(input: CategoryInput): Promise<Category> {
  try {
    return await categories.create(input);
  } catch (error) {
    rethrowUnique(error, CATEGORY_LABEL_TAKEN);
  }
}

/**
 * Updates a category, the fields given over those it has, checked as the whole category: under another parent it goes
 * last and keeps only the usages its new parent has (those not given); a usage unchecked is unchecked on its
 * sub-categories (by the database); the items that have it keep it.
 * @param {string} id Category id.
 * @param {Partial<CategoryInput>} input Fields given.
 * @returns {Promise<Category>} Category.
 */
async function update(id: string, input: Partial<CategoryInput>): Promise<Category> {
  const current = await findOrNotFound(prisma.category, id, 'Catégorie');
  const clamped: Partial<CategoryInput> = { ...input };
  if (input.parentId !== undefined && (input.parentId ?? null) !== current.parentId && input.parentId) {
    const parent = await prisma.category.findUnique({ where: { id: input.parentId } });
    // A missing parent is refused by the check of the whole category.
    if (parent) for (const field of USAGE_FIELDS) if (input[field] === undefined) clamped[field] = current[field] && parent[field];
  }
  try {
    return await categories.update(id, clamped);
  } catch (error) {
    rethrowUnique(error, CATEGORY_LABEL_TAKEN);
  }
}

/** Updates a category (`update`), through the rules of the tasks (the label of a category they have). */
export const updateCategory = automated(update);

/**
 * Moves a category under another parent (or to the top level), keeping only the usages its new parent has, then at an
 * index among its siblings.
 * @param {string} id Category id.
 * @param {string | null | undefined} parentId New parent, null for the top level; undefined: unchanged.
 * @param {number | null} [index] Index among its (new) siblings; last when omitted. Optional.
 * @returns {Promise<void>}
 */
export async function moveCategory(id: string, parentId: string | null | undefined, index?: number | null): Promise<void> {
  if (parentId !== undefined) await update(id, { parentId });
  await categories.move(id, undefined, index);
}

/**
 * Deletes a category, in one transaction: its sub-categories go up a level (under its parent); the items that have it
 * lose it (events, tasks, routines, projects, lists, entries, lines, invoicing settings; products and items of lists
 * are left without category); a budget it was the only category of is deleted with it.
 * @param {string} id Category id.
 * @returns {Promise<void>}
 */
async function remove(id: string): Promise<void> {
  await inTransaction(async () => {
    await deleteBudgetsOnlyIn(id);
    await categories.remove(id);
  });
}

/** Deletes a category (`remove`), through the rules of the tasks (the tasks that lose it). */
export const deleteCategory = automated(remove);

/** Archive of the categories, written by this domain (an archived category stays on the items that have it). */
export const CATEGORIES_ARCHIVE_WRITES = {
  CATEGORY: (ids, archivedAt) => prisma.category.updateMany(archivedRows(ids, archivedAt)),
} satisfies Partial<ArchiveWrites>;

/**
 * Category of a label for a usage, as an import or a synchronization gives it (a label of a GitHub item, of a table of
 * tasks): among those usable for it, the one of the same name (`sameName`, the label cut to its rule); else the
 * category of that name at the top level, made usable for it; else a new one at the top level, usable for it. Written
 * in the current transaction when there is one.
 * @param {CategoryUsage} usage Usage.
 * @param {string} label Label.
 * @param {string} color Color of a new category.
 * @returns {Promise<Category>} Category.
 */
export async function categoryForLabel(usage: CategoryUsage, label: string, color: string): Promise<Category> {
  const field = CATEGORY_USAGE_FIELDS[usage];
  const name = clipText(label);
  const usable = await prisma.category.findMany({ where: { [field]: true }, orderBy: BY_POSITION });
  const found = usable.find((category) => sameName(category.label, name));
  if (found) return found;
  const top = (await prisma.category.findMany({ where: { parentId: null } })).find((category) => sameName(category.label, name));
  if (top) return CATEGORY_ROWS.writeOne(top.id, { [field]: true });
  return CATEGORY_ROWS.insertOne({ label: name, color, parentId: null, [field]: true, position: await nextPositionIn('category', { parentId: null }) });
}
