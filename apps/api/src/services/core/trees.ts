import { modelDelegate } from './delegate';
import { ancestorsOf, isUnderOrSelf, lineageOf, mapById, subtreeOf, TREE_LOOP_MESSAGE } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import type { Prisma } from '../../generated/prisma/client';
import type { z } from 'zod';
import { fieldError, notFound, parseInput } from '../../graphql/errors';
import { findOrNotFound, type FindRecordDelegate } from './lookup';
import { assertNotArchived, type ArchivableModel } from './archive';
import { atPosition, moveInList, nextPositionIn, type OrderedModel } from './ordering';
import type { InsertableRows } from './settings-lists';

/** What the models of a tree are read with (each delegate of Prisma has these). */
interface TreeDelegate {
  findMany(args: { select: { id: true; parentId: true } }): Promise<{ id: string; parentId: string | null }[]>;
  findUnique(args: { where: { id: string }; select: { id: true; parentId: true } }): Promise<{ id: string; parentId: string | null } | null>;
}

/** Writes of the deletion of one item of a tree, its children going up a level, given by the domain of its rows. */
export interface TreeNodeRows {
  /** Puts the children of an item under another parent (`updateMany` of the rows whose parent it is). */
  liftChildren(id: string, parentId: string | null): Prisma.PrismaPromise<unknown>;
  /** Deletes one row (`delete`). */
  removeOne(id: string): Prisma.PrismaPromise<unknown>;
  /** Run once rows are deleted, in the same transaction: their ids dropped from the saved filters (`forgetFilterValues`). Optional. */
  forget?(ids: readonly string[]): Promise<void>;
}

/** Writes of the deletion of items of a tree (tasks, routines), alone or with their sub-trees, given by their domain. */
export interface TreeItemRows extends TreeNodeRows {
  /** Deletes rows (`deleteMany` of these ids). */
  removeAll(ids: string[]): Prisma.PrismaPromise<unknown>;
  /**
   * Run, in the same transaction, on the children gone up a level under the parent of their deleted parent (a draft
   * along with it becomes one on its own under an active parent, `draftsOffTheirParent`). Optional.
   */
  lifted?(ids: string[]): PromiseLike<unknown>;
}

/**
 * Delegate of a tree model, to read it (scoped to the current workspace, as every model).
 * @param {OrderedModel} model Model.
 * @returns {TreeDelegate} Delegate.
 */
const delegate = (model: OrderedModel) => modelDelegate<TreeDelegate>(model);

/**
 * Checks the parent of an item of a tree: it exists, and is not the item itself nor one of its descendants
 * (`TREE_LOOP_MESSAGE`).
 * @param {OrderedModel} model Model.
 * @param {string | null | undefined} parentId Parent chosen (none: nothing to check).
 * @param {string | null | undefined} id Item placed (none: a new one).
 * @param {{ missing: string, field?: string }} messages Name of the missing parent (« Catégorie parente »), field of the error (default « parentId »).
 * @returns {Promise<void>}
 */
export async function assertTreeParent(
  model: OrderedModel,
  parentId: string | null | undefined,
  id: string | null | undefined,
  messages: { missing: string; field?: string },
): Promise<void> {
  if (!parentId) return;
  const parentOf = new Map((await delegate(model).findMany({ select: { id: true, parentId: true } })).map((item) => [item.id, item.parentId]));
  if (!parentOf.has(parentId)) throw notFound(messages.missing);
  if (id && isUnderOrSelf(parentOf, parentId, id)) throw fieldError(messages.field ?? 'parentId', TREE_LOOP_MESSAGE);
}

/**
 * Ids of an item of a tree and of all its descendants.
 * @param {OrderedModel} model Model.
 * @param {string} id Item.
 * @param {boolean} [withSelf] Whether the item itself is included. Optional. Default = true.
 * @returns {Promise<string[]>} Ids.
 */
export async function subtreeIds(model: OrderedModel, id: string, withSelf = true): Promise<string[]> {
  return [...subtreeOf(await delegate(model).findMany({ select: { id: true, parentId: true } }), id, withSelf)];
}

/**
 * Ids of an item of a tree and of its ancestors, the item first and its root last.
 * @param {OrderedModel} model Model.
 * @param {string | null | undefined} id Item (none: no id).
 * @returns {Promise<string[]>} Ids.
 */
export async function lineageIds(model: OrderedModel, id: string | null | undefined): Promise<string[]> {
  if (!id) return [];
  const items = await delegate(model).findMany({ select: { id: true, parentId: true } });
  return lineageOf(new Map(items.map((item) => [item.id, item])), id).map((item) => item.id);
}

/**
 * Deletes an item of a tree, its children going up a level (under its parent), at once (its id dropped from the saved
 * filters when its domain gives `forget`).
 * @param {TreeNodeRows} rows Writes of the rows of its model, given by its domain.
 * @param {{ id: string, parentId: string | null }} item Item.
 * @returns {Promise<void>}
 */
export async function deleteTreeNode(rows: TreeNodeRows, item: { id: string; parentId: string | null }): Promise<void> {
  await inTransaction(async () => {
    await removeTreeNode(rows, item);
    await rows.forget?.([item.id]);
  });
}

/**
 * Deletes an item of a tree, its children going up a level (under its parent), at once, its saved filters left to
 * its caller.
 * @param {TreeNodeRows} rows Writes of the rows of its model, given by its domain.
 * @param {{ id: string, parentId: string | null }} item Item.
 * @returns {Promise<void>}
 */
async function removeTreeNode(rows: TreeNodeRows, item: { id: string; parentId: string | null }): Promise<void> {
  await prisma.$transaction([rows.liftChildren(item.id, item.parentId), rows.removeOne(item.id)]);
}

/**
 * Topmost items of a selection in a tree already read: a selected item under another selected one moves or goes with it.
 * @param {ReadonlyMap<string, TreeNode>} byId Items of the tree, by id.
 * @param {readonly string[]} ids Selected items.
 * @returns {string[]} Those without a selected ancestor, in the order given.
 */
export function topmostIn(byId: ReadonlyMap<string, TreeNode>, ids: readonly string[]): string[] {
  const selected = new Set(ids);
  // eslint-disable-next-line no-restricted-syntax -- topmostIds itself.
  return ids.filter((id) => !ancestorsOf(byId, id).some((parent) => selected.has(parent.id)));
}

/**
 * Topmost items of a selection: a selected item under another selected one moves or goes with it.
 * @param {OrderedModel} model Model.
 * @param {readonly string[]} ids Selected items.
 * @returns {Promise<string[]>} Those without a selected ancestor, in the order given.
 */
export async function topmostIds(model: OrderedModel, ids: readonly string[]): Promise<string[]> {
  return topmostIn(mapById(await delegate(model).findMany({ select: { id: true, parentId: true } })), ids);
}

/**
 * Items a deletion of tree items takes (`deleteTreeItems`): those given, with their whole sub-trees or not.
 * @param {OrderedModel} model Model.
 * @param {readonly string[]} ids Items.
 * @param {boolean} withSubtree Their sub-trees are deleted too.
 * @returns {Promise<string[]>} Ids deleted.
 */
export async function deletedTreeIds(model: OrderedModel, ids: readonly string[], withSubtree: boolean): Promise<string[]> {
  if (!withSubtree || !ids.length) return [...new Set(ids)];
  const items = await delegate(model).findMany({ select: { id: true, parentId: true } });
  return [...new Set(ids.flatMap((id) => [...subtreeOf(items, id)]))];
}

/**
 * Deletes items of a tree (tasks, routines): with their whole sub-tree, or alone, their children going up a level.
 * Ids missing are skipped; selected items moved up by the deletion of their parent are deleted too. The tree is read
 * once, here, its rows deleted by its domain (`rows`), in one transaction (that of its caller when it has one), the ids
 * deleted dropped from the saved filters once at the end when its domain gives `forget`, the children moved up a level
 * given to `lifted`.
 * @param {OrderedModel} model Model, read here.
 * @param {TreeItemRows} rows Writes of its rows, given by its domain.
 * @param {readonly string[]} ids Items.
 * @param {boolean} withSubtree Their sub-trees are deleted too (else moved up a level).
 * @param {(ids: string[]) => Promise<void>} [before] Run once before the deletions, with the ids about to go (links to
 *   forget…): the sub-trees, or alone every item selected. Optional.
 * @returns {Promise<void>}
 */
export async function deleteTreeItems(model: OrderedModel, rows: TreeItemRows, ids: readonly string[], withSubtree: boolean, before?: (ids: string[]) => Promise<void>): Promise<void> {
  await inTransaction(async () => {
    const unique = [...new Set(ids)];
    if (!unique.length) return;
    const tree = await delegate(model).findMany({ select: { id: true, parentId: true } });
    const byId = mapById(tree);
    const topmost = topmostIn(byId, unique).flatMap((id) => byId.get(id) ?? []);
    if (withSubtree) {
      const gone = [...new Set(topmost.flatMap((item) => [...subtreeOf(tree, item.id)]))];
      if (!gone.length) return;
      await before?.(gone);
      await rows.removeAll(gone);
      await rows.forget?.(gone);
      return;
    }
    const selected = unique.filter((id) => byId.has(id));
    if (!selected.length) return;
    const chosen = new Set(selected);
    await before?.(selected);
    /**
     * Where the children of a deleted item go: under its nearest ancestor not deleted (a selected item under another
     * selected one: under the parent of the topmost of them), else at the top.
     * @param {string} id Item deleted.
     * @returns {string | null} New parent of its children.
     */
    const above = (id: string): string | null => {
      let parent = byId.get(id)?.parentId ?? null;
      while (parent && chosen.has(parent)) parent = byId.get(parent)?.parentId ?? null;
      return parent;
    };
    for (const id of selected) await rows.liftChildren(id, above(id));
    const lifted = tree.filter((item) => item.parentId && chosen.has(item.parentId) && !chosen.has(item.id)).map((item) => item.id);
    if (lifted.length) await rows.lifted?.(lifted);
    await rows.removeAll(selected);
    await rows.forget?.(selected);
  });
}

/**
 * Fields of a parsed item whose value differs from the item as stored (the values of a settings tree are plain: text,
 * numbers, booleans, ids).
 * @param {object} parsed Item as parsed.
 * @param {Record<string, unknown>} stored Item as stored, in the shape of an input.
 * @returns {Record<string, unknown>} Fields changed, with their parsed values.
 */
function changedFields(parsed: object, stored: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(parsed).filter(([field, value]) => (value ?? null) !== (stored[field] ?? null)));
}

/** Item of a tree as its service reads it. */
type TreeNode = { id: string; parentId: string | null };

/** Writes of the rows of a settings tree, given by the domain that owns them: create, change, and delete one row. */
export interface TreeListRows<T> extends InsertableRows<T>, TreeNodeRows {}

/** Models of a settings tree: an order, a parent, an archive date. */
export type TreeListModel = OrderedModel & ArchivableModel;

/** Messages of a tree service. */
export interface TreeListMessages {
  /** Name of a missing item (« Catégorie »). */
  notFound: string;
  /** Name of a missing parent (« Catégorie parente »). */
  missingParent: string;
}

/** What differs from one tree to another. */
export interface TreeListHooks<T extends TreeNode, D extends { parentId?: string | null }, R = T> {
  /** Validates an input (its schema, the checks of the model), knowing the item changed (none: a new one). */
  parse(input: unknown, current: T | null): Promise<D> | D;
  /** Input saving an item under another parent, all else kept (for a move; under its own parent: the item as stored, the base of a patch). */
  moveInput(current: T, parentId: string | null): unknown;
  /** Saves a changed item, in place of a plain update (a cascade…), giving back the row written. Optional. */
  save?(id: string, data: Record<string, unknown>, current: T, parsed: D): Promise<R>;
}

/** Messages of a tree of categories (routines, shopping, agenda, treasury). */
export const CATEGORY_TREE_MESSAGES: TreeListMessages = { notFound: 'Catégorie', missingParent: 'Catégorie parente' };

/**
 * Input saving an item of a tree of a label and a color under another parent, all else kept.
 * @param {{ label: string, color: string | null }} item Item as stored.
 * @param {string | null} parentId Parent, null for the top level.
 * @returns {{ label: string, color: string | null, parentId: string | null }} Input.
 */
export const colorTreeMoveInput = (item: { label: string; color: string | null }, parentId: string | null) => ({ label: item.label, color: item.color, parentId });

/**
 * Hooks of a tree whose items are a label and a color (categories, places of the stock): the input checked by its
 * schema alone, moved with its label and color.
 * @param {S} schema Schema of an item.
 * @returns {Pick<TreeListHooks<T, z.output<S>>, 'parse' | 'moveInput'>} Hooks.
 */
export function colorTreeHooks<T extends TreeNode & { label: string; color: string | null }, S extends z.ZodType<{ parentId?: string | null }>>(schema: S): Pick<TreeListHooks<T, z.output<S>>, 'parse' | 'moveInput'> {
  return { parse: (input) => parseInput(schema, input), moveInput: colorTreeMoveInput };
}

/**
 * CRUD of a settings tree, with the same rules everywhere: a parent exists and is not the item or one of its
 * descendants, nothing new goes under an archived parent, an archived item is not changed, an item goes last among
 * its siblings when created or put under another parent, and a deleted item's children go up a level. The model is read
 * here, its rows written by its domain (`rows`).
 * An item is read as `T`, and written and given back as `R`, the row its domain writes
 * (the same, by default).
 * @param {TreeListModel} model Model, read here.
 * @param {TreeListRows<R>} rows Writes of its rows, given by its domain.
 * @param {TreeListMessages} messages Error messages.
 * @param {TreeListHooks<T, D, R>} hooks What differs from one tree to another.
 * @returns {object} Tree service: `create`, `update`, `move` and `remove`, taking inputs of type `I`.
 */
export function treeListService<T extends TreeNode, D extends { parentId?: string | null }, I = unknown, R = T>(model: TreeListModel, rows: TreeListRows<R>, messages: TreeListMessages, hooks: TreeListHooks<T, D, R>) {
  /**
   * Delegate of the model, to read it (scoped to the current workspace, as every model).
   * @returns {FindRecordDelegate<T>} Delegate.
   */
  const items = () => modelDelegate<FindRecordDelegate<T>>(model);

  /**
   * Loads an item, NOT_FOUND when missing.
   * @param {string} id Item id.
   * @returns {Promise<T>} Item.
   */
  const find = (id: string) => findOrNotFound(items(), id, messages.notFound);

  /**
   * Position after the last child of a parent.
   * @param {string | null} parentId Parent, null for the top level.
   * @returns {Promise<number>} Position.
   */
  const lastPosition = (parentId: string | null) => nextPositionIn(model, { parentId });

  /**
   * Validates an input and its parent.
   * @param {unknown} input Input.
   * @param {T | null} current Item changed, or null for a new one.
   * @returns {Promise<D>} Parsed input.
   */
  const parse = async (input: unknown, current: T | null): Promise<D> => {
    const data = await hooks.parse(input, current);
    const parentId = data.parentId ?? null;
    await assertTreeParent(model, parentId, current?.id, { missing: messages.missingParent });
    // An archived item takes no new child (those already there stay).
    await assertNotArchived(model, parentId, { keep: current?.parentId, field: 'parentId' });
    return data;
  };

  /**
   * Updates an item: the fields given over those it has (a field left undefined stays as stored: a patch), checked as
   * the item will be (its schema; the rules of its domain run for what changes); only the fields whose value changes
   * are written (with what the domain derives from them, as the address a zone loses), so that two changes of two
   * other fields at once never write over each other; under another parent, it goes last.
   * @param {string} id Item id.
   * @param {Partial<I>} input Fields given (all of them: the whole item).
   * @returns {Promise<R>} Row written.
   */
  const update = async (id: string, input: Partial<I>): Promise<R> => {
    const current = await find(id);
    await assertNotArchived(model, id);
    const given = Object.fromEntries(Object.entries(input as object).filter(([, value]) => value !== undefined));
    const stored = hooks.moveInput(current, current.parentId) as Record<string, unknown>;
    const parsed = await parse({ ...stored, ...given }, current);
    const parentId = parsed.parentId ?? null;
    const data = { ...changedFields(parsed, stored), ...(parentId !== current.parentId && { position: await lastPosition(parentId) }) };
    return hooks.save ? hooks.save(id, data, current, parsed) : rows.writeOne(id, data);
  };

  return {
    /**
     * Creates an item, last among its siblings.
     * @param {I} input Item.
     * @returns {Promise<R>} Row written.
     */
    async create(input: I): Promise<R> {
      const parsed = await parse(input, null);
      return rows.insertOne({ ...parsed, position: await lastPosition(parsed.parentId ?? null) });
    },

    update,

    /**
     * Moves an item under another parent (or to the top level), then at an index among its siblings.
     * @param {string} id Item id.
     * @param {string | null | undefined} parentId New parent, null for the top level; undefined: unchanged.
     * @param {number | null} [index] Index among its (new) siblings; last when omitted. Optional.
     * @returns {Promise<void>}
     */
    async move(id: string, parentId: string | null | undefined, index?: number | null): Promise<void> {
      const current = await find(id);
      await assertNotArchived(model, id);
      const parent = parentId === undefined ? current.parentId : parentId;
      if (parent !== current.parentId) await update(id, hooks.moveInput(current, parent) as I);
      if (index === null || index === undefined) return;
      await moveInList(model, (itemId, position) => rows.writeOne(itemId, atPosition(itemId, position).data), id, index, { parentId: parent });
    },

    /**
     * Deletes an item: its children go up a level (under its parent).
     * @param {string} id Item id.
     * @returns {Promise<void>}
     */
    async remove(id: string): Promise<void> {
      await deleteTreeNode(rows, await find(id));
    },
  };
}
