import { CATEGORY_USAGE_FIELD_LIST, categoryKey, pathOf, subtreeOf, type CategoryUsageField } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import type { Category, Prisma } from '../../generated/prisma/client';
import { clientError } from '../../graphql/errors';
import { currentWorkspaceId } from '../../workspace-context';
import { findActive, refuseArchived } from '../core/archive';
import { idsReplaced, withReferencesRewritten } from '../core/json';
import { findOrNotFound } from '../core/lookup';
import { lockSavedFilters } from '../core/saved-filters';
import { BY_POSITION, nextPositionIn } from '../core/ordering';
import { changedLinkRows } from '../core/relations';
import { replaceCategoryInShopping } from '../shopping/shopping';
import { inTurnWithRules } from '../tasks/task-automation-engine';
import { markCategoriesChanged } from '../tasks/task-github';
import { replaceFilterIds, savedFilterColumns } from '../workspaces/saved-filters';
import { CATEGORY_LINK_KEYS, CATEGORY_LINKS, CATEGORY_ROWS, lockCategories } from './categories';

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
  const select = Object.fromEntries(CATEGORY_LINKS.map((relation) => [relation, { select: { [CATEGORY_LINK_KEYS[relation]]: true } }])) as Prisma.CategorySelect;
  const linked: Record<string, unknown> = await prisma.category.findUniqueOrThrow({ where: { id: fromId }, select });
  /**
   * Ids of the items of a relation having the merged category.
   * @param {(typeof CATEGORY_LINKS)[number]} relation Relation.
   * @returns {string[]} Item ids.
   */
  const itemIds = (relation: (typeof CATEGORY_LINKS)[number]) => (linked[relation] as Record<string, string>[]).map((link) => link[CATEGORY_LINK_KEYS[relation]]);
  // Its links written for the kept one (one already there kept); those of the merged one go with it.
  const data = Object.fromEntries(
    CATEGORY_LINKS.filter((relation) => itemIds(relation).length).map((relation) => [relation, changedLinkRows(CATEGORY_LINK_KEYS[relation], itemIds(relation), [])]),
  );
  if (Object.keys(data).length) await CATEGORY_ROWS.writeOne(intoId, data);
  // Their tasks change categories: their labels go to GitHub as any change of the categories of a task.
  await markCategoriesChanged(itemIds('tasks'));
}

/**
 * Pattern of a regular expression finding any of some ids in a text.
 * @param {Iterable<string>} ids Ids.
 * @returns {string} Pattern.
 */
const anyOf = (ids: Iterable<string>): string => [...ids].map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');

/**
 * Replaces the ids of categories merged by those of the categories kept in every JSON value of the workspace that holds
 * them (rules of the tasks, views, charts, settings of « Ma journée »…), each id given once in a list
 * (`withReferencesRewritten` with `idsReplaced`): the saved filters by their domain, after the rewrites of the
 * workspace running (`replaceFilterIds`, written as any rewrite of them); the other JSON columns in one pass, read
 * once, one reading per table, the rows keeping their time of last change. The tables are read from the database: a new JSON column is covered as it comes.
 * @param {ReadonlyMap<string, string>} merged Category kept, by category merged.
 * @returns {Promise<void>}
 */
async function replaceIdsInJson(merged: ReadonlyMap<string, string>): Promise<void> {
  if (!merged.size) return;
  await replaceFilterIds(merged);
  const filters = new Set(savedFilterColumns().map(({ table, column }) => `${table}.${column}`));
  const rewrite = idsReplaced(merged);
  const columns = (
    await prisma.$queryRaw<{ table: string; column: string; type: string }[]>`
    SELECT c."table_name" AS "table", c."column_name" AS "column", c."data_type" AS "type"
    FROM information_schema.columns c
    WHERE c."table_schema" = current_schema() AND c."data_type" IN ('json', 'jsonb')
      AND EXISTS (SELECT 1 FROM information_schema.columns w WHERE w."table_schema" = c."table_schema" AND w."table_name" = c."table_name" AND w."column_name" = 'workspaceId')
      AND EXISTS (SELECT 1 FROM information_schema.columns i WHERE i."table_schema" = c."table_schema" AND i."table_name" = c."table_name" AND i."column_name" = 'id')
    ORDER BY c."table_name", c."column_name"`
  ).filter(({ table, column }) => !filters.has(`${table}.${column}`));
  const tables = new Map<string, { column: string; type: string }[]>();
  for (const { table, column, type } of columns) tables.set(table, [...(tables.get(table) ?? []), { column, type: type === 'json' ? 'json' : 'jsonb' }]);
  const workspaceId = currentWorkspaceId();
  const pattern = anyOf(merged.keys());
  const found = new RegExp(pattern);
  for (const [table, held] of tables) {
    const read = held.map(({ column }) => `${quoted(column)}::text AS ${quoted(column)}`).join(', ');
    const holding = held.map(({ column }) => `${quoted(column)}::text ~ $2`).join(' OR ');
    const rows = await prisma.$queryRawUnsafe<Record<string, string | null>[]>(`SELECT "id", ${read} FROM ${quoted(table)} WHERE "workspaceId" = $1 AND (${holding})`, workspaceId, pattern);
    for (const row of rows) {
      const changed = held.filter(({ column }) => row[column] !== null && found.test(row[column]!));
      const values = changed.map(({ column }) => JSON.stringify(withReferencesRewritten(JSON.parse(row[column]!), rewrite)));
      const set = changed.map(({ column, type }, index) => `${quoted(column)} = $${index + 1}::${type}`).join(', ');
      await prisma.$executeRawUnsafe(`UPDATE ${quoted(table)} SET ${set} WHERE "id" = $${changed.length + 1} AND "workspaceId" = $${changed.length + 2}`, ...values, row.id, workspaceId);
    }
  }
}

/**
 * Merges a category into another, in the transaction of its caller: the kept one becomes usable for what either was
 * (within what its parent allows); the sub-categories of the merged one go under it, last, keeping only its usages, one
 * of the label of one of its sub-categories (`categoryKey`) merged into it in turn (never into a category being merged
 * itself); the items and the budgets having the merged one get the kept one (once); the merged one is deleted. The tree
 * is read as it is at each step.
 * @param {Category} from Category merged.
 * @param {Category} into Category kept.
 * @param {Usages | null} allowed Usages of the parent of the kept one (none at the top level).
 * @param {Map<string, string>} merged Category kept, by category merged so far or being merged (completed here).
 * @returns {Promise<void>}
 */
async function mergeInto(from: Category, into: Category, allowed: Usages | null, merged: Map<string, string>): Promise<void> {
  merged.set(from.id, into.id);
  const united = combined(from, into, (a, b) => a || b);
  const usages = allowed ? combined(united, allowed, (a, b) => a && b) : united;
  await CATEGORY_ROWS.writeOne(into.id, usages);
  // Its label freed first: a sub-category of the same label may go next to it (merged into its own parent).
  await CATEGORY_ROWS.writeOne(from.id, { label: from.id });
  const siblings = await prisma.category.findMany({ where: { parentId: into.id, id: { notIn: [...merged.keys()] } }, orderBy: BY_POSITION });
  let position = await nextPositionIn('category', { parentId: into.id });
  for (const child of await prisma.category.findMany({ where: { parentId: from.id }, orderBy: BY_POSITION })) {
    const same = siblings.find((sibling) => categoryKey(sibling.label) === categoryKey(child.label));
    if (same) {
      if (same.archivedAt) {
        const tree = await prisma.category.findMany({ select: { id: true, parentId: true, label: true } });
        refuseArchived(same, undefined, `Catégorie « ${pathOf(new Map(tree.map((category) => [category.id, category])), same.id, (category) => category.label)} »`);
      }
      await mergeInto(child, same, usages, merged);
      continue;
    }
    const written = { parentId: into.id, position: position++, ...combined(child, usages, (a, b) => a && b) };
    await CATEGORY_ROWS.writeOne(child.id, written);
    siblings.push({ ...child, ...written });
  }
  await moveLinks(from.id, into.id);
  await replaceCategoryInShopping(from.id, into.id);
  await CATEGORY_ROWS.removeOne(from.id);
}

/**
 * Merges a category into another, in one transaction, every category of the workspace locked until it is done (a
 * category created, moved or given to an item meanwhile waits for it): the kept one becomes usable for what either was
 * (within what its parent allows), takes the sub-categories of the merged one (one of the label of one of its own merged
 * into it in turn), its items and budgets; the ids of the merged ones are replaced in the values of the app (rules of
 * the tasks, views, charts: each once); the merged one is deleted. Refused: the same category, a sub-category of the
 * merged one, an archived kept one (or an archived sub-category of it a sub-category would merge into). No rule of the
 * tasks applies: a merge reorganises the categories, the categories of the tasks change without a write of the tasks.
 * @param {string} fromId Category merged (deleted).
 * @param {string} intoId Category kept.
 * @returns {Promise<Category>} Category kept.
 */
async function merge(fromId: string, intoId: string): Promise<Category> {
  if (fromId === intoId) throw clientError('BAD_USER_INPUT', CATEGORY_MERGED_WITH_ITSELF);
  return inTransaction(async () => {
    await lockCategories({ deleting: true });
    // Before any row is written: a deletion rewriting the saved filters (holding their lock, then deleting rows) runs
    // wholly before or after the merge.
    await lockSavedFilters();
    const from = await findOrNotFound(prisma.category, fromId, 'Catégorie');
    const into = await findActive(prisma.category, intoId, 'Catégorie');
    if (subtreeOf(await prisma.category.findMany({ select: { id: true, parentId: true } }), from.id).has(into.id)) throw clientError('BAD_USER_INPUT', CATEGORY_MERGED_INTO_SUB);
    const parent = into.parentId ? await prisma.category.findUniqueOrThrow({ where: { id: into.parentId } }) : null;
    const merged = new Map<string, string>();
    await mergeInto(from, into, parent, merged);
    await replaceIdsInJson(merged);
    return prisma.category.findUniqueOrThrow({ where: { id: intoId } });
  });
}

/**
 * Merges a category into another (`merge`), in turn with the writes applying the rules of the tasks (`inTurnWithRules`):
 * none of them, running meanwhile, takes the categories its tasks get by the merge for a change of its own.
 */
export const mergeCategories = inTurnWithRules(merge);
