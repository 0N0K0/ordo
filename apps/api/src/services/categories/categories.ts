import { ancestorsOf, CATEGORY_LABEL_TAKEN, CATEGORY_USAGE_FIELD_LIST, CATEGORY_USAGE_FIELDS, CATEGORY_USAGES, categoryKey, categorySchema, clipText, nameKey, parentNotUsableMessage, type CategoryInput, type CategoryUsage, type CategoryUsageField } from '@ordo/shared';
import { forgetFilterValues } from '../workspaces/saved-filters';
import { inTransaction, prisma } from '../../db';
import type { Category, Prisma } from '../../generated/prisma/client';
import { clientError, fieldError, notFound, orNotFound, parseInput, rethrowUnique } from '../../graphql/errors';
import { archivedError, archivedRows, refuseArchived, type ArchiveWrites } from '../core/archive';
import { findOrNotFound } from '../core/lookup';
import { BY_POSITION, nextPositionIn } from '../core/ordering';
import { CATEGORY_TREE_MESSAGES, treeListService, type TreeListRows } from '../core/trees';
import { deleteBudgetsOnlyIn, soleBudgetCounts } from '../treasury/treasury-settings';
import { automated } from '../tasks/task-automation-engine';
import { markCategoriesChanged } from '../tasks/task-github';
import { idsOf } from '../core/relations';
import { currentWorkspaceId } from '../../workspace-context';

/** Fields of the usages of a category, in the order of the usages. */
const USAGE_FIELDS = CATEGORY_USAGE_FIELD_LIST;

/**
 * Refuses a label taken among the siblings of a category (the same key, `categoryKey`: case, accents and ligatures
 * aside), under `label`; the database refuses the same label written meanwhile (its unique indexes).
 * @param {string} label Label wanted.
 * @param {string | null} parentId Parent of the category (null: the top level).
 * @param {string} [exceptId] Category changed (left out). Optional.
 * @returns {Promise<void>}
 */
async function assertLabelFree(label: string, parentId: string | null, exceptId?: string): Promise<void> {
  const key = categoryKey(label);
  const siblings = await prisma.category.findMany({ where: { parentId, ...(exceptId && { id: { not: exceptId } }) }, select: { label: true } });
  if (siblings.some((sibling) => categoryKey(sibling.label) === key)) throw fieldError('label', CATEGORY_LABEL_TAKEN);
}

/**
 * Query locking every category of the workspace for the transaction it runs in, in the order of their ids (two writers
 * never wait for each other): a change of the usages or of the tree reads the categories as last saved, and another one
 * waits for its end (two changes of the same category, or a sub-category checked while its parent loses the usage, one
 * after the other, none written over). `FOR NO KEY UPDATE` lets an item take a category meanwhile; a merge, which
 * deletes some, takes `FOR UPDATE` (an item given a category meanwhile waits for it). Taken first by every write of the
 * categories but the import of a label (`categoryForLabel`, one field of a top category): creation, update, move,
 * usage restored, archive (`CATEGORIES_ARCHIVE_WRITES`), deletion, merge.
 * @param {{ deleting?: boolean }} [options] Categories deleted by the transaction (`FOR UPDATE`). Optional. Default = not deleted.
 * @returns {Prisma.PrismaPromise<unknown>} Query (run in a batch of `$transaction`, or awaited: `lockCategories`).
 */
const categoriesLock = ({ deleting = false }: { deleting?: boolean } = {}): Prisma.PrismaPromise<unknown> =>
  deleting
    ? prisma.$queryRaw`SELECT "id" FROM "Category" WHERE "workspaceId" = ${currentWorkspaceId()} ORDER BY "id" FOR UPDATE`
    : prisma.$queryRaw`SELECT "id" FROM "Category" WHERE "workspaceId" = ${currentWorkspaceId()} ORDER BY "id" FOR NO KEY UPDATE`;

/**
 * Locks every category of the workspace for the transaction under way (`categoriesLock`).
 * @param {{ deleting?: boolean }} [options] Categories deleted by the transaction (`FOR UPDATE`). Optional. Default = not deleted.
 * @returns {Promise<void>}
 */
export async function lockCategories(options: { deleting?: boolean } = {}): Promise<void> {
  await categoriesLock(options);
}

/** Category as validated. */
type ParsedCategory = ReturnType<typeof categorySchema.parse>;

/** Writes of the categories: only this domain writes them. */
export const CATEGORY_ROWS: TreeListRows<Category> = {
  insertOne: (data) => prisma.category.create({ data: data as Prisma.CategoryUncheckedCreateInput }),
  writeOne: (id, data) => prisma.category.update({ where: { id }, data }),
  liftChildren: (id, parentId) => prisma.category.updateMany({ where: { parentId: id }, data: { parentId } }),
  removeOne: (id) => prisma.category.delete({ where: { id } }),
  forget: (ids) => forgetFilterValues(ids),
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
 * archived for a new child; a label (new, changed or put under another parent) is unique among the siblings; a sub-category is usable only for what its parent
 * is; a deleted one's sub-categories go up a level.
 */
const categories = treeListService<Category, ParsedCategory, CategoryInput>('category', CATEGORY_ROWS, CATEGORY_TREE_MESSAGES, {
  async parse(input, current) {
    const data = parseInput(categorySchema, input);
    const parentId = data.parentId ?? null;
    // The label checked when it is new or changed, or put under another parent: a category the migration kept next to one
    // of the same key (a wider key than its merge) still changes its other fields.
    if (!current || data.label !== current.label || parentId !== current.parentId) await assertLabelFree(data.label, parentId, current?.id);
    // A usage checked against the parent when newly given (a new category, a usage checked) or under another parent.
    const checked = CATEGORY_USAGES.filter((usage) => {
      const field = CATEGORY_USAGE_FIELDS[usage];
      return data[field] && (!current || !current[field] || parentId !== current.parentId);
    });
    if (parentId && checked.length) {
      const parent = await findOrNotFound(prisma.category, parentId, 'Catégorie parente');
      for (const usage of checked) if (!parent[CATEGORY_USAGE_FIELDS[usage]]) throw fieldError(CATEGORY_USAGE_FIELDS[usage], parentNotUsableMessage(usage));
    }
    return data;
  },
  moveInput: storedInput,
});

/**
 * Creates a category, last among its siblings; it is usable for the usages given (those of its parent at most). Created
 * for a usage (from the settings of a feature, a select of its items): a category of the same label at the same level
 * (`categoryKey`) not usable for it yet becomes usable for it instead, all else kept (its label, color, image and other
 * usages); refused when it is archived (« Élément archivé… », under the label), or already usable for it (the label
 * taken). In one transaction, the categories locked (`lockCategories`): its parent read as last saved.
 * @param {CategoryInput} input Category.
 * @param {CategoryUsage} [usage] Usage it is created for. Optional. Default = none: a label taken is refused.
 * @returns {Promise<Category>} Category created, or the one of the same label made usable for the usage.
 */
export async function createCategory(input: CategoryInput, usage?: CategoryUsage): Promise<Category> {
  try {
    return await inTransaction(async () => {
      // Its parent read as last saved (its usages, the label of its children).
      await lockCategories();
      if (usage) {
        const field = CATEGORY_USAGE_FIELDS[usage];
        const key = categoryKey(input.label);
        const siblings = await prisma.category.findMany({ where: { parentId: input.parentId ?? null } });
        const same = siblings.find((sibling) => categoryKey(sibling.label) === key);
        if (same && !same[field]) {
          refuseArchived(same, 'label');
          return categories.update(same.id, { [field]: true });
        }
        return categories.create({ ...input, [field]: true });
      }
      return categories.create(input);
    });
  } catch (error) {
    rethrowUnique(error, CATEGORY_LABEL_TAKEN);
  }
}

/**
 * Tasks having a category.
 * @param {string} id Category.
 * @returns {Promise<string[]>} Tasks.
 */
const taskIdsHaving = async (id: string): Promise<string[]> => idsOf(await prisma.task.findMany({ where: { categories: { some: { categoryId: id } } }, select: { id: true } }));

/**
 * Updates a category, the fields given over those it has, checked as the category will be; only the fields that
 * change are written (`treeListService`): under another parent it goes
 * last and keeps only the usages its new parent has (those not given); a usage unchecked is unchecked on its
 * sub-categories (by the database); the items that have it keep it; renamed to another label for GitHub (`nameKey`),
 * its tasks are marked changed in the same transaction (`markCategoriesChanged`: their labels go to GitHub). Read and
 * written with the categories locked (`lockCategories`): two changes at once run one after the other.
 * @param {string} id Category id.
 * @param {Partial<CategoryInput>} input Fields given.
 * @returns {Promise<Category>} Category.
 */
async function update(id: string, input: Partial<CategoryInput>): Promise<Category> {
  try {
    return await inTransaction(async () => {
      // Read as last saved, the other changes of the categories waiting: none of the fields it keeps is written over.
      await lockCategories();
      const current = await findOrNotFound(prisma.category, id, 'Catégorie');
      const clamped: Partial<CategoryInput> = { ...input };
      if (input.parentId !== undefined && (input.parentId ?? null) !== current.parentId && input.parentId) {
        const parent = await prisma.category.findUnique({ where: { id: input.parentId } });
        // A missing parent is refused by the check of the whole category.
        if (parent) for (const field of USAGE_FIELDS) if (input[field] === undefined) clamped[field] = current[field] && parent[field];
      }
      const written = await categories.update(id, clamped);
      // Renamed (another label for GitHub, `nameKey`): the labels of its tasks change (a label is the category's own
      // label, not its path), sent to GitHub as any change of their categories.
      if (nameKey(written.label) !== nameKey(current.label)) await markCategoriesChanged(await taskIdsHaving(id));
      return written;
    });
  } catch (error) {
    rethrowUnique(error, CATEGORY_LABEL_TAKEN);
  }
}

/** Updates a category (`update`), through the rules of the tasks (the label of a category they have). */
export const updateCategory = automated(update);

/**
 * Gives a usage back to categories that just lost it (the undo of a usage unchecked: the category and its
 * sub-categories the database unchecked with it), in one transaction, the categories locked (`lockCategories`), parents
 * before their children. An archived one
 * only with its parent listed too (a sub-category the cascade unchecked: its state is put back as it was); otherwise
 * refused (« Élément archivé : restaurez-le pour le modifier. »). Refused, nothing written, when the parent of one of
 * them, not listed, no longer has the usage (« La catégorie parente n’est pas utilisable pour les tâches. »).
 * @param {CategoryUsage} usage Usage given back.
 * @param {readonly string[]} ids Categories.
 * @returns {Promise<void>}
 */
export async function restoreCategoryUsage(usage: CategoryUsage, ids: readonly string[]): Promise<void> {
  const field = CATEGORY_USAGE_FIELDS[usage];
  await inTransaction(async () => {
    await lockCategories();
    const all = await prisma.category.findMany();
    const byId = new Map(all.map((category) => [category.id, category]));
    const listed = new Set(ids);
    for (const id of listed) if (!byId.has(id)) throw notFound('Catégorie');
    for (const id of [...listed].sort((a, b) => ancestorsOf(byId, a).length - ancestorsOf(byId, b).length)) {
      const { parentId, archivedAt } = byId.get(id)!;
      const parent = parentId ? byId.get(parentId) : undefined;
      if (parent && !listed.has(parent.id) && !parent[field]) throw clientError('BAD_USER_INPUT', parentNotUsableMessage(usage));
      // Archived: given back only as part of the cascade undone, its parent listed with it.
      if (archivedAt && !(parent && listed.has(parent.id))) throw archivedError();
      await CATEGORY_ROWS.writeOne(id, { [field]: true });
    }
  });
}

/**
 * Moves a category under another parent (or to the top level), keeping only the usages its new parent has, then at an
 * index among its siblings, in one transaction, the categories locked (`lockCategories`).
 * @param {string} id Category id.
 * @param {string | null | undefined} parentId New parent, null for the top level; undefined: unchanged.
 * @param {number | null} [index] Index among its (new) siblings; last when omitted. Optional.
 * @returns {Promise<void>}
 */
export async function moveCategory(id: string, parentId: string | null | undefined, index?: number | null): Promise<void> {
  await inTransaction(async () => {
    await lockCategories();
    if (parentId !== undefined) await update(id, { parentId });
    await categories.move(id, undefined, index);
  });
}

/**
 * Message refusing the deletion of a category whose sub-category would go up a level next to a category of the same
 * label.
 * @param {string} label Label of the sub-category.
 * @returns {string} Message.
 */
export const liftedLabelTaken = (label: string): string => `« ${label} » existe déjà au niveau au-dessus : renommez-la ou fusionnez-la d’abord.`;

/**
 * Deletes a category, in one transaction: its sub-categories go up a level (under its parent; refused when one of them
 * has the label of a category already there, `liftedLabelTaken`); the items that have it
 * lose it (events, tasks, routines, projects, lists, entries, lines, invoicing settings; products and items of lists
 * are left without category; the tasks marked changed, `markCategoriesChanged`); a budget it was the only category of is
 * deleted with it.
 * @param {string} id Category id.
 * @returns {Promise<void>}
 */
async function remove(id: string): Promise<void> {
  await inTransaction(async () => {
    // The tree read as last saved, the other changes of the categories waiting (taken in the order of the others).
    await lockCategories();
    const category = await findOrNotFound(prisma.category, id, 'Catégorie');
    // Its sub-categories go up a level: one of the label of a category already there is refused first.
    const tree = await prisma.category.findMany({ select: { id: true, parentId: true, label: true } });
    const children = tree.filter((item) => item.parentId === id);
    const siblings = tree.filter((item) => item.parentId === category.parentId && item.id !== id);
    const taken = new Set(siblings.map((sibling) => categoryKey(sibling.label)));
    const colliding = children.find((child) => taken.has(categoryKey(child.label)));
    if (colliding) throw clientError('BAD_USER_INPUT', liftedLabelTaken(colliding.label));
    const tasks = await taskIdsHaving(id);
    await deleteBudgetsOnlyIn(id);
    await categories.remove(id);
    // Its tasks lose it: their labels go to GitHub as any change of the categories of a task.
    await markCategoriesChanged(tasks);
  });
}

/** Deletes a category (`remove`), through the rules of the tasks (the tasks that lose it). */
export const deleteCategory = automated(remove);

/** Archive of the categories, written by this domain (an archived category stays on the items that have it). */
export const CATEGORIES_ARCHIVE_WRITES = {
  // The categories locked first, in the order of the other changes of the tree (`categoriesLock`).
  CATEGORY: (ids, archivedAt) => [categoriesLock(), prisma.category.updateMany(archivedRows(ids, archivedAt))],
} satisfies Partial<ArchiveWrites>;

/**
 * Category of a label for a usage, as an import or a synchronization gives it (a label of a GitHub item, of a table of
 * tasks): among those usable for it, the one of the same key (`categoryKey`, the label cut to its rule); else the
 * category of that key at the top level, made usable for it; else a new one at the top level, usable for it. Written
 * in the current transaction when there is one. Given the categories read once (a synchronization of many items), it
 * reads them there and keeps them up to date.
 * @param {CategoryUsage} usage Usage.
 * @param {string} label Label.
 * @param {string} color Color of a new category.
 * @param {Category[]} [known] Every category of the workspace, read once by the caller (completed here). Optional. Default = read here.
 * @returns {Promise<Category>} Category.
 */
export async function categoryForLabel(usage: CategoryUsage, label: string, color: string, known?: Category[]): Promise<Category> {
  const field = CATEGORY_USAGE_FIELDS[usage];
  const name = clipText(label);
  const key = categoryKey(name);
  const all = known ?? (await prisma.category.findMany({ orderBy: BY_POSITION }));
  const same = all.filter((category) => categoryKey(category.label) === key);
  const found = same.find((category) => category[field] && category.parentId === null) ?? same.find((category) => category[field]);
  if (found) return found;
  const top = same.find((category) => category.parentId === null);
  const written = top ? await CATEGORY_ROWS.writeOne(top.id, { [field]: true }) : await CATEGORY_ROWS.insertOne({ label: name, color, parentId: null, [field]: true, position: await nextPositionIn('category', { parentId: null }) });
  if (known) known.splice(0, known.length, ...known.filter((category) => category.id !== written.id), written);
  return written;
}

/**
 * Categories of labels given to an item (the labels of its GitHub item): for each label, the category the item already
 * has of that key (`categoryKey`) stays; else `categoryForLabel`.
 * @param {CategoryUsage} usage Usage of the item.
 * @param {readonly string[]} labels Labels, as given.
 * @param {readonly { id: string, label: string }[]} own Categories the item has.
 * @param {string} color Color of a new category.
 * @param {Category[]} [known] Every category of the workspace, read once by the caller (completed here). Optional. Default = read here.
 * @returns {Promise<string[]>} Ids, in the order of the labels, each once.
 */
export async function categoriesForLabels(usage: CategoryUsage, labels: readonly string[], own: readonly { id: string; label: string }[], color: string, known?: Category[]): Promise<string[]> {
  const ids: string[] = [];
  for (const label of labels) {
    const kept = own.find((category) => categoryKey(category.label) === categoryKey(label));
    ids.push(kept?.id ?? (await categoryForLabel(usage, label, color, known)).id);
  }
  // Two labels of the same category (« Bug », « bug »): it once.
  return [...new Set(ids)];
}

/**
 * Relations of a category to the items having it through a table of links (events, tasks… invoicing settings), each
 * with the column of the item in its links.
 */
export const CATEGORY_LINK_KEYS = {
  events: 'eventId',
  tasks: 'taskId',
  routines: 'routineId',
  projects: 'projectId',
  lists: 'listId',
  treasuryEntries: 'entryId',
  treasuryLines: 'lineId',
  treasuryBudgets: 'budgetId',
  invoiceProfiles: 'profileId',
  creditNoteProfiles: 'profileId',
} as const;

/** Relations of a category to the items having it through a table of links (`CATEGORY_LINK_KEYS`). */
export const CATEGORY_LINKS = Object.keys(CATEGORY_LINK_KEYS) as (keyof typeof CATEGORY_LINK_KEYS)[];

/** What uses a category: what its deletion takes from each feature, and its sub-categories that go up a level. */
export interface CategoryUses {
  events: number;
  tasks: number;
  routines: number;
  projects: number;
  lists: number;
  treasuryEntries: number;
  treasuryLines: number;
  /** Budgets having it (those it is the only category of included). */
  treasuryBudgets: number;
  /** Budgets it is the only category of: deleted with it. */
  budgetsDeleted: number;
  /** Invoicing settings (payments of invoices, refunds of credit notes) having it. */
  invoiceSettings: number;
  products: number;
  /** Items of shopping lists, of lists and of checklists. */
  shoppingItems: number;
  subCategories: number;
}

/**
 * What uses a category, counted when its deletion is asked: the items of every feature having it, the budgets deleted
 * with it, its sub-categories.
 * @param {string} id Category.
 * @returns {Promise<CategoryUses>} Counts.
 */
export async function categoryUses(id: string): Promise<CategoryUses> {
  const relations = [...CATEGORY_LINKS, 'products', 'shoppingItems', 'listItems', 'checklistItems', 'children'] as const;
  const select = Object.fromEntries(relations.map((relation) => [relation, true])) as Record<(typeof relations)[number], true>;
  const category = await orNotFound(prisma.category.findUnique({ where: { id }, select: { _count: { select } } }), 'Catégorie');
  const counts = category._count;
  const [budgetsDeleted] = await soleBudgetCounts([id]);
  return {
    events: counts.events,
    tasks: counts.tasks,
    routines: counts.routines,
    projects: counts.projects,
    lists: counts.lists,
    treasuryEntries: counts.treasuryEntries,
    treasuryLines: counts.treasuryLines,
    treasuryBudgets: counts.treasuryBudgets,
    budgetsDeleted,
    invoiceSettings: counts.invoiceProfiles + counts.creditNoteProfiles,
    products: counts.products,
    shoppingItems: counts.shoppingItems + counts.listItems + counts.checklistItems,
    subCategories: counts.children,
  };
}
