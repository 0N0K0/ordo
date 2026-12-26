import { ancestorsOf, groupBy, mapById, subtreeOf } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import type { Prisma } from '../../generated/prisma/client';
import { clientError, fieldError } from '../../graphql/errors';
import { DRAFT_PARENT_MESSAGE } from '@ordo/shared';
import { DRAFT_ARCHIVED_MESSAGE, NOT_DRAFT } from './draft-rules';
import { archivedError, cascadeState, type CascadeRows, keptIds, refuseArchivedTreeItem, refuseUnderDraft, type TreeItem, type TreeState } from './archive';
import { modelDelegate } from './delegate';
import { assertAllExist, findOrNotFound } from './lookup';
import { topmostIds } from './trees';

export { DRAFT_ARCHIVED_MESSAGE, NOT_DRAFT } from './draft-rules';

/** Elements that can be drafts, by kind: the Prisma model of each (same names as the kinds of the archive). */
export const DRAFTABLE = {
  TASK: 'task',
  ROUTINE: 'routine',
  TREASURY_ENTRY: 'treasuryEntry',
  TREASURY_BUDGET: 'treasuryBudget',
  RECURRING_INVOICE: 'recurringInvoice',
  SHOPPING_LIST: 'shoppingList',
  LIST: 'list',
} as const;

export type DraftableKind = keyof typeof DRAFTABLE;

/** Kinds of trees whose drafts go down to their sub-items (`draftByCascade`). */
export type DraftTreeKind = 'TASK' | 'ROUTINE';

/** Kinds of elements that are drafts on their own. */
export type DraftFlatKind = Exclude<DraftableKind, DraftTreeKind>;

/** Write of the draft state of rows of one kind, given by the domain that owns them (`draftedRows`). */
export type DraftWrite = (ids: string[], draft: boolean) => Prisma.PrismaPromise<unknown>;

/** Writes of the draft state of every kind, each given by the domain of its rows: the trees with their cascade. */
export type DraftWrites = { [K in DraftFlatKind]: DraftWrite } & { [K in DraftTreeKind]: CascadeRows<TreeItem> };

/**
 * Checks of a domain before elements of its kind change state, from the elements whose state changes (each refusal a
 * BAD_USER_INPUT, which the screen foresees through `draftRefusal`).
 */
export type DraftChecks = Partial<Record<DraftableKind, (ids: string[], draft: boolean) => Promise<void>>>;

/** How elements change state (`draftElements`). */
export interface DraftOptions {
  /** Checks of the domains. Optional. Default = none. */
  checks?: DraftChecks;
  /**
   * Tasks or routines of the selection made drafts on their own, even under another one of it (an undo of an activation
   * giving back the state they had: those drafts on their own); the others given are left. Optional. Default = none.
   */
  ownDrafts?: readonly string[];
}

/** The draft state of the trees: `draft`, and `draftByCascade` on the sub-items made drafts along with their parent. */
const DRAFT_STATE: TreeState = { without: NOT_DRAFT, given: { draft: true }, cleared: NOT_DRAFT, byCascade: 'draftByCascade' };

/**
 * Prisma arguments of the draft state of rows on their own (for the `DraftWrite` of the domains).
 * @param {string[]} ids Rows.
 * @param {boolean} draft Draft (else active).
 * @returns {{ where: { id: { in: string[] } }, data: { draft: boolean } }} Arguments of `updateMany`.
 */
export const draftedRows = (ids: string[], draft: boolean) => ({ where: { id: { in: ids } }, data: { draft } });

/** What the models of the drafts are read with (each delegate of Prisma has these). */
interface DraftDelegate {
  count(args: { where: Record<string, unknown> }): PromiseLike<number>;
  findMany(args: { where: Record<string, unknown>; select: { id: true; archivedAt: true; draft: true } }): PromiseLike<{ id: string; archivedAt: Date | null; draft: boolean }[]>;
}

/**
 * Delegate of the model of a kind, to read it.
 * @param {DraftableKind} kind Kind.
 * @returns {DraftDelegate} Its Prisma delegate (scoped to the current workspace, as every model).
 */
const delegate = (kind: DraftableKind) => modelDelegate<DraftDelegate>(DRAFTABLE[kind]);

/** What is read of the items of a tree to change their draft state. */
const TREE_SELECT = { id: true, parentId: true, archivedAt: true, draft: true, draftByCascade: true } as const;

/** An item of a tree as read for its draft state. */
type DraftTreeItem = TreeItem & { draftByCascade: boolean };

/** What the trees with drafts (tasks, routines) are read with. */
interface DraftTreeDelegate<T> {
  findUnique(args: { where: { id: string } }): PromiseLike<T | null>;
  findMany(args: { select: typeof TREE_SELECT }): PromiseLike<DraftTreeItem[]>;
}

/**
 * Delegate of a tree, to read it.
 * @param {'task' | 'routine'} model Prisma model.
 * @returns {DraftTreeDelegate<T>} Its Prisma delegate (scoped to the current workspace).
 */
const treeDelegate = <T = DraftTreeItem>(model: 'task' | 'routine') => modelDelegate<DraftTreeDelegate<T>>(model);

/**
 * Makes elements of a kind drafts, or active, all at once (an id given twice counts once), in one transaction; a task
 * or a routine goes with its sub-items (`draftTree`; made a draft, one under another one of the selection goes with
 * it; made active, each one of the selection is, from the top down). Each must exist (« Élément introuvable. »); an archived one is read only (« Élément
 * archivé… »). The domain checks the elements whose state changes first (`checks`), then writes its rows (`rows`); made
 * drafts, those of `ownDrafts` are drafts on their own.
 * @param {DraftWrites} rows Writes of the draft state of each kind, given by their domains.
 * @param {DraftableKind} kind Kind of the elements.
 * @param {readonly string[]} ids Elements.
 * @param {boolean} draft Makes them drafts (else active).
 * @param {DraftOptions} [options] Checks of the domains, drafts on their own. Optional. Default = none.
 * @returns {Promise<string[]>} The elements, each once, in the order given.
 */
export async function draftElements(rows: DraftWrites, kind: DraftableKind, ids: readonly string[], draft: boolean, { checks = {}, ownDrafts = [] }: DraftOptions = {}): Promise<string[]> {
  const unique = [...new Set(ids)];
  await assertAllExist(delegate(kind), unique, 'Élément');
  if (!unique.length) return unique;
  if (kind === 'TASK' || kind === 'ROUTINE') {
    const model = DRAFTABLE[kind];
    // All of them or none: a refusal on one leaves the others as they were.
    return inTransaction(async () => {
      const items = treeDelegate(model);
      const byId = mapById(await items.findMany({ select: TREE_SELECT }));
      // An archived one, or one read only through an archived ancestor, refused even under another of the selection.
      for (const id of unique) await refuseArchivedTreeItem(items, byId.get(id)!);
      const topmost = await topmostIds(model, unique);
      await checks[kind]?.(topmost, draft);
      // Made active: those under another of the selection too (a draft on its own stays one), from the top down.
      const order = draft ? topmost : [...unique].sort((a, b) => ancestorsOf(byId, a).length - ancestorsOf(byId, b).length);
      for (const id of order) await draftTree(model, rows[kind], id, draft, kind === 'TASK' ? 'Tâche' : 'Routine');
      // An undo of an activation: those that were drafts on their own are again, under another one of the selection too.
      const own = ownDrafts.filter((ownId) => unique.includes(ownId));
      if (draft && own.length) await rows[kind].writeMany({ id: { in: own }, draft: true }, { draftByCascade: false });
      return unique;
    });
  }
  const found = await delegate(kind).findMany({ where: { id: { in: unique } }, select: { id: true, archivedAt: true, draft: true } });
  // An archived element is read only: restored first.
  if (found.some((item) => item.archivedAt)) throw archivedError();
  const changing = found.filter((item) => item.draft !== draft).map((item) => item.id);
  if (!changing.length) return unique;
  await checks[kind]?.(changing, draft);
  await prisma.$transaction([rows[kind](changing, draft)]);
  return unique;
}

/**
 * Sub-items made drafts along with an item: those reached from it through sub-items made drafts along (`draftByCascade`),
 * not past a draft on its own (its own sub-items are drafts along with it).
 * @param {readonly DraftTreeItem[]} all Items of the tree.
 * @param {string} id Item.
 * @returns {string[]} Sub-items.
 */
function draftedAlong(all: readonly DraftTreeItem[], id: string): string[] {
  const children = groupBy(all, (item) => item.parentId ?? '');
  const along: string[] = [];
  const queue = [id];
  while (queue.length) {
    for (const item of children.get(queue.shift()!) ?? []) {
      if (!item.draftByCascade) continue;
      along.push(item.id);
      queue.push(item.id);
    }
  }
  return along;
}

/**
 * Makes an item of a tree (task, routine) a draft with its active sub-items (`draftByCascade`, those archived left
 * out), or active with the sub-items made drafts along with it (not those drafts on their own, nor what is under them).
 * Already in that state: nothing changes. Read only when archived or under an archived ancestor (« Élément
 * archivé… »); made active under a draft, refused (`DRAFT_PARENT_MESSAGE`); neither for the GitHub sync (`bySync`).
 * @param {'task' | 'routine'} model Prisma model (with `parentId`, `draft` and `draftByCascade`), read here.
 * @param {CascadeRows<T>} rows Writes of its rows, given by its domain.
 * @param {string} id Item.
 * @param {boolean} draft Makes it a draft (else active).
 * @param {string} what Human-readable name of the item (« Tâche », « Routine »), for « X introuvable. ».
 * @param {{ bySync?: boolean }} [options] `bySync`: written by the GitHub sync, which the read only state of an
 * archived parent and the refusal under a draft do not concern. Optional. Default = a user's change.
 * @returns {Promise<T>} Item.
 */
export async function draftTree<T extends { archivedAt: Date | null; draft: boolean; parentId: string | null }>(
  model: 'task' | 'routine',
  rows: CascadeRows<T>,
  id: string,
  draft: boolean,
  what: string,
  { bySync = false }: { bySync?: boolean } = {},
): Promise<T> {
  const items = treeDelegate<T>(model);
  const item = await findOrNotFound(items, id, what);
  if (!bySync) await refuseArchivedTreeItem(items, item);
  if (item.draft === draft) return item;
  const all = await items.findMany({ select: TREE_SELECT });
  if (!draft && !bySync) refuseUnderDraft(mapById(all), item.parentId);
  const descendantIds = draft ? [...subtreeOf(all, id, false)] : draftedAlong(all, id);
  return cascadeState<T>(rows, DRAFT_STATE, id, draft, { descendantIds, skip: { archivedAt: null } });
}

/**
 * Refuses to make active an item of a tree (task, routine) under a draft (BAD_USER_INPUT `DRAFT_PARENT_MESSAGE`), as
 * `draftTree` does: its parent is made active first.
 * @param {'task' | 'routine'} model Prisma model of the tree.
 * @param {string} id Item.
 * @returns {Promise<void>}
 */
export async function assertActivable(model: 'task' | 'routine', id: string): Promise<void> {
  const byId = mapById(await treeDelegate(model).findMany({ select: TREE_SELECT }));
  refuseUnderDraft(byId, byId.get(id)?.parentId ?? null);
}

/** How the parent chosen for an item of a tree is checked. */
export interface DraftParentOptions {
  /** Parent it already has: accepted. Optional. */
  keep?: string | null;
  /** Field of the error. Optional. Default = a toast. */
  field?: string;
}

/**
 * Refuses an active item of a tree (task, routine) newly placed under a draft (BAD_USER_INPUT `DRAFT_PARENT_MESSAGE`):
 * created there, or moved there. A draft goes anywhere.
 * @param {'task' | 'routine'} model Prisma model of the tree.
 * @param {string | null | undefined} parentId Parent chosen. Optional.
 * @param {boolean} draft The item is a draft.
 * @param {DraftParentOptions} [options] Parent kept and field of the error. Optional.
 * @returns {Promise<void>}
 */
export async function assertParentAllows(model: 'task' | 'routine', parentId: string | null | undefined, draft: boolean, options: DraftParentOptions = {}): Promise<void> {
  if (draft || !parentId || keptIds(options.keep).has(parentId)) return;
  if (await modelDelegate<Pick<DraftDelegate, 'count'>>(model).count({ where: { id: parentId, draft: true } })) {
    throw options.field ? fieldError(options.field, DRAFT_PARENT_MESSAGE) : clientError('BAD_USER_INPUT', DRAFT_PARENT_MESSAGE);
  }
}

/**
 * Items of a tree made drafts along with a parent they are no longer under (moved to the top or under an active item):
 * drafts on their own from then on (`draftByCascade` cleared), so making their former parent active leaves them.
 * @param {CascadeRows<unknown>} rows Writes of the rows of the tree, given by its domain.
 * @param {readonly string[]} ids Items moved.
 * @returns {Prisma.PrismaPromise<unknown>} Write.
 */
export function draftsOffTheirParent(rows: Pick<CascadeRows<unknown>, 'writeMany'>, ids: readonly string[]): Prisma.PrismaPromise<unknown> {
  return rows.writeMany({ id: { in: [...ids] }, draftByCascade: true, OR: [{ parentId: null }, { parent: NOT_DRAFT }] }, { draftByCascade: false });
}

/**
 * Items of a tree an undo puts back under the parent they were drafts along with (`draftByCascade`): drafts along with
 * it again, as they were, when they and that parent still are drafts (making it active makes them active again).
 * @param {CascadeRows<unknown>} rows Writes of the rows of the tree, given by its domain.
 * @param {readonly string[]} ids Items put back.
 * @returns {Prisma.PrismaPromise<unknown>} Write.
 */
export function draftsAlongAgain(rows: Pick<CascadeRows<unknown>, 'writeMany'>, ids: readonly string[]): Prisma.PrismaPromise<unknown> {
  return rows.writeMany({ id: { in: [...ids] }, draft: true, parent: { draft: true } }, { draftByCascade: true });
}

/** How a refusal of drafts is given (`refuseDrafts`). */
export interface DraftRefusal {
  /** Message of the refusal. */
  message: string;
  /** Field of the error. Optional. Default = a toast. */
  field?: string;
}

/**
 * Refuses elements of a kind when one of them is a draft (BAD_USER_INPUT, its message under its field): a draft does
 * not count anywhere, it is made active first (a forecast realized, a list added to a shopping list…).
 * @param {DraftableKind} kind Kind of the elements.
 * @param {readonly (string | null | undefined)[] | null | undefined} ids Elements (empty values skipped). Optional.
 * @param {DraftRefusal} refusal Message and field of the error.
 * @returns {Promise<void>}
 */
export async function refuseDrafts(kind: DraftableKind, ids: readonly (string | null | undefined)[] | null | undefined, { message, field }: DraftRefusal): Promise<void> {
  const checked = [...new Set(ids ?? [])].filter((id): id is string => !!id);
  if (!checked.length) return;
  if (await delegate(kind).count({ where: { id: { in: checked }, draft: true } })) throw field ? fieldError(field, message) : clientError('BAD_USER_INPUT', message);
}

/**
 * Refuses to archive drafts (BAD_USER_INPUT `DRAFT_ARCHIVED_MESSAGE`): a draft is made active first.
 * @param {string} kind Kind of the elements archived (only those of `DRAFTABLE` are checked).
 * @param {readonly string[]} ids Elements.
 * @returns {Promise<void>}
 */
export async function refuseDraftsArchived(kind: string, ids: readonly string[]): Promise<void> {
  if (kind in DRAFTABLE) await refuseDrafts(kind as DraftableKind, ids, { message: DRAFT_ARCHIVED_MESSAGE });
}
