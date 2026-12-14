import { CATEGORY_USAGE_FIELD_LIST, categoryKey, pathOf, subtreeOf, type CategoryUsageField } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import type { Category } from '../../generated/prisma/client';
import { clientError } from '../../graphql/errors';
import { currentWorkspaceId } from '../../workspace-context';
import { findActive, refuseArchived } from '../core/archive';
import { withIdReplaced } from '../core/json';
import { LOCKS, lockUntilCommit } from '../core/locks';
import { findOrNotFound } from '../core/lookup';
import { BY_POSITION, nextPositionIn } from '../core/ordering';
import { ID_ONLY, idsOf } from '../core/relations';
import { replaceCategoryInShopping } from '../shopping/shopping';
import { automated } from '../tasks/task-automation-engine';
import { markCategoriesChanged } from '../tasks/task-github';
import { CATEGORY_LINKS, CATEGORY_ROWS } from './categories';

/** Refusal of a category merged with itself. */
export const CATEGORY_MERGED_WITH_ITSELF = 'Choisissez une autre catégorie que celle fusionnée.';

/** Refusal of a category merged into one of its sub-categories. */
export const CATEGORY_MERGED_INTO_SUB = 'Une catégorie ne fusionne pas avec l’une de ses sous-catégories.';

/** Usages of a category, one flag per usage. */
type Usages = Record<CategoryUsageField, boolean>;

/**
 * Usages of two categories combined, usage by usage.
 * @param {Usages} a Usages of one.
 * @param {Usages} b Usages of the other.
 * @param {(x: boolean, y: boolean) => boolean} join How two flags combine (either, both).
 * @returns {Usages} Usages.
 */
const combined = (a: Usages, b: Usages, join: (x: boolean, y: boolean) => boolean): Usages =>
  Object.fromEntries(CATEGORY_USAGE_FIELD_LIST.map((field) => [field, join(a[field], b[field])])) as Usages;

/**
 * Quotes a name of a table or a column of the database for a statement.
 * @param {string} name Name, as the database gives it.
 * @returns {string} Quoted name.
 */
const quoted = (name: string): string => `"${name.replaceAll('"', '""')}"`;

/**
 * Gives the links of the items of a category (events, tasks, routines, projects, lists, entries, lines, budgets,
 * invoicing settings) to another one: an item having both keeps the other once. Written from the category side (its
 * join tables), the links of the merged one going with it; its tasks marked changed (`markCategoriesChanged`).
 * @param {string} fromId Category merged.
 * @param {string} intoId Category kept.
 * @returns {Promise<void>}
 */
async function moveLinks(fromId: string, intoId: string): Promise<void> {
  const linked = await prisma.category.findUniqueOrThrow({
    where: { id: fromId },
    select: {
      events: ID_ONLY,
      tasks: ID_ONLY,
      routines: ID_ONLY,
      projects: ID_ONLY,
      lists: ID_ONLY,
      treasuryEntries: ID_ONLY,
      treasuryLines: ID_ONLY,
      treasuryBudgets: ID_ONLY,
      invoiceProfiles: ID_ONLY,
      creditNoteProfiles: ID_ONLY,
    },
  });
  const data = Object.fromEntries(CATEGORY_LINKS.filter((relation) => linked[relation].length).map((relation) => [relation, { connect: linked[relation] }]));
  if (Object.keys(data).length) await CATEGORY_ROWS.writeOne(intoId, data);
  // Their tasks change categories: their labels go to GitHub as any change of the categories of a task.
  await markCategoriesChanged(idsOf(linked.tasks));
}

/**
 * Replaces the id of a category by another in every JSON value of the workspace that holds it (rules of the tasks,
 * views, charts, settings of « Ma journée »…), each once in a list (`withIdReplaced`); the rows keep their time of last
 * change. The tables are read from the database: a new JSON column is covered as it comes.
 * @param {string} fromId Category merged.
 * @param {string} intoId Category kept.
 * @returns {Promise<void>}
 */
async function replaceIdInJson(fromId: string, intoId: string): Promise<void> {
  const columns = await prisma.$queryRaw<{ table: string; column: string; type: string }[]>`
    SELECT c."table_name" AS "table", c."column_name" AS "column", c."data_type" AS "type"
    FROM information_schema.columns c
    WHERE c."table_schema" = current_schema() AND c."data_type" IN ('json', 'jsonb')
      AND EXISTS (SELECT 1 FROM information_schema.columns w WHERE w."table_schema" = c."table_schema" AND w."table_name" = c."table_name" AND w."column_name" = 'workspaceId')
      AND EXISTS (SELECT 1 FROM information_schema.columns i WHERE i."table_schema" = c."table_schema" AND i."table_name" = c."table_name" AND i."column_name" = 'id')`;
  const workspaceId = currentWorkspaceId();
  for (const { table, column, type } of columns) {
    const rows = await prisma.$queryRawUnsafe<{ id: string; value: string }[]>(
      `SELECT "id", ${quoted(column)}::text AS "value" FROM ${quoted(table)} WHERE "workspaceId" = $1 AND strpos(${quoted(column)}::text, $2) > 0`,
      workspaceId,
      fromId,
    );
    for (const row of rows) {
      const value = JSON.stringify(withIdReplaced(JSON.parse(row.value), fromId, intoId));
      await prisma.$executeRawUnsafe(`UPDATE ${quoted(table)} SET ${quoted(column)} = $1::${type === 'json' ? 'json' : 'jsonb'} WHERE "id" = $2 AND "workspaceId" = $3`, value, row.id, workspaceId);
    }
  }
}

/**
 * Merges a category into another, in the transaction of its caller: the kept one becomes usable for what either was
 * (within what its parent allows); the sub-categories of the merged one go under it, last, keeping only its usages, one
 * of the label of one of its sub-categories (`categoryKey`) merged into it in turn; the items, the budgets and the
 * values of the app having the merged one get the kept one (once); the merged one is deleted.
 * @param {Category[]} tree Every category of the workspace, in their order, as read before the merge.
 * @param {Category} from Category merged.
 * @param {Category} into Category kept.
 * @param {Usages | null} allowed Usages of the parent of the kept one (none at the top level).
 * @returns {Promise<void>}
 */
async function mergeInto(tree: Category[], from: Category, into: Category, allowed: Usages | null): Promise<void> {
  const united = combined(from, into, (a, b) => a || b);
  const usages = allowed ? combined(united, allowed, (a, b) => a && b) : united;
  await CATEGORY_ROWS.writeOne(into.id, usages);
  const byId = new Map(tree.map((category) => [category.id, category]));
  const siblings = tree.filter((category) => category.parentId === into.id && category.id !== from.id);
  // Merged into its own parent: its label freed first, for a sub-category of the same label going up next to it.
  if (from.parentId === into.id) await CATEGORY_ROWS.writeOne(from.id, { label: from.id });
  let position = await nextPositionIn('category', { parentId: into.id });
  for (const child of tree.filter((category) => category.parentId === from.id)) {
    const same = siblings.find((sibling) => categoryKey(sibling.label) === categoryKey(child.label));
    if (same) {
      refuseArchived(same, undefined, `Catégorie « ${pathOf(byId, same.id, (category) => category.label)} »`);
      await mergeInto(tree, child, same, usages);
      continue;
    }
    const written = { parentId: into.id, position: position++, ...combined(child, usages, (a, b) => a && b) };
    await CATEGORY_ROWS.writeOne(child.id, written);
    siblings.push({ ...child, ...written });
  }
  await moveLinks(from.id, into.id);
  await replaceCategoryInShopping(from.id, into.id);
  await replaceIdInJson(from.id, into.id);
  await CATEGORY_ROWS.removeOne(from.id);
}

/**
 * Merges a category into another, in one transaction, one merge at a time in a workspace: the kept one becomes usable
 * for what either was (within what its parent allows), takes the sub-categories of the merged one (one of the label of
 * one of its own merged into it in turn), its items, budgets and values of the app (rules of the tasks, views, charts:
 * each once); the merged one is deleted. Refused: the same category, a sub-category of the merged one, an archived kept
 * one (or an archived sub-category of it a sub-category would merge into).
 * @param {string} fromId Category merged (deleted).
 * @param {string} intoId Category kept.
 * @returns {Promise<Category>} Category kept.
 */
async function merge(fromId: string, intoId: string): Promise<Category> {
  if (fromId === intoId) throw clientError('BAD_USER_INPUT', CATEGORY_MERGED_WITH_ITSELF);
  return inTransaction(async () => {
    await lockUntilCommit(prisma, LOCKS.categoryMerge, currentWorkspaceId());
    const from = await findOrNotFound(prisma.category, fromId, 'Catégorie');
    const into = await findActive(prisma.category, intoId, 'Catégorie');
    const tree = await prisma.category.findMany({ orderBy: BY_POSITION });
    if (subtreeOf(tree, from.id).has(into.id)) throw clientError('BAD_USER_INPUT', CATEGORY_MERGED_INTO_SUB);
    const parent = tree.find((category) => category.id === into.parentId);
    await mergeInto(tree, from, into, parent ?? null);
    return prisma.category.findUniqueOrThrow({ where: { id: intoId } });
  });
}

/** Merges a category into another (`merge`), through the rules of the tasks (the tasks that get the kept one). */
export const mergeCategories = automated(merge);
