import { movedTo } from '@ordo/shared';
import { modelDelegate } from './delegate';
import { prisma, unscopedPrisma } from '../../db';
import { notFound } from '../../graphql/errors';
import type { Prisma } from '../../generated/prisma/client';

/** Manual order of a list: by position, then by label (two items at the same position). */
// eslint-disable-next-line no-restricted-syntax -- the orders themselves
export const BY_POSITION: { position?: 'asc'; label?: 'asc' }[] = [{ position: 'asc' }, { label: 'asc' }];

/** Manual order of a list of people (clients, counterparties): by position, then by name. */
// eslint-disable-next-line no-restricted-syntax -- the orders themselves
export const BY_POSITION_NAME: { position?: 'asc'; name?: 'asc' }[] = [{ position: 'asc' }, { name: 'asc' }];

/** Manual order of a list whose items have no label (sheet links, calendar subscriptions): by position only. */
// eslint-disable-next-line no-restricted-syntax -- the orders themselves
export const BY_POSITION_ONLY: { position: 'asc' } = { position: 'asc' };

/** Ordered models named by `name` (people) or by nothing, ordered by `BY_POSITION_NAME` or `BY_POSITION_ONLY`. */
const UNLABELLED_ORDERS: Partial<Record<string, typeof BY_POSITION_NAME | typeof BY_POSITION_ONLY>> = {
  client: BY_POSITION_NAME,
  treasuryCounterparty: BY_POSITION_NAME,
  documentFolder: BY_POSITION_NAME,
  sheetLink: BY_POSITION_ONLY,
  calendarSubscription: BY_POSITION_ONLY,
  libraryDocument: BY_POSITION_ONLY,
};

/**
 * Moves an id inside an ordered list.
 * @param {string[]} orderedIds Sibling ids in their current order (may contain `id`).
 * @param {string} id Id to move.
 * @param {number} index Target index in the resulting list.
 * @returns {string[]} New order.
 */
export function moveInOrder(orderedIds: string[], id: string, index: number): string[] {
  // eslint-disable-next-line no-restricted-syntax -- moveInOrder itself.
  return movedTo(
    orderedIds.filter((other) => other !== id),
    id,
    index,
  );
}

/**
 * Write of the position of one row of an ordered list, given by the domain that owns the rows (with `atPosition`).
 */
export type PositionWrite = (id: string, position: number) => Prisma.PrismaPromise<unknown>;

/**
 * Prisma arguments of the write of a row's position (for the `PositionWrite` of the domains).
 * @param {string} id Row.
 * @param {number} position Its position.
 * @returns {{ where: { id: string }, data: { position: number } }} Arguments of `update`.
 */
// eslint-disable-next-line no-restricted-syntax -- atPosition itself.
export const atPosition = (id: string, position: number) => ({ where: { id }, data: { position } });

/**
 * Saves the new order of siblings after one of them moved: each sibling gets its index as position.
 * @param {string[]} orderedIds Sibling ids in their current order (may contain `id`).
 * @param {string} id Id moved.
 * @param {number} index Target index among the siblings.
 * @param {PositionWrite} save Update of one sibling's position.
 * @param {{ $transaction: (queries: Prisma.PrismaPromise<unknown>[]) => Promise<unknown> }} [client] Client running the transaction (the one of `save`). Optional. Default = the client scoped to the current workspace.
 * @returns {Promise<void>}
 */
export async function saveSiblingOrder(
  orderedIds: string[],
  id: string,
  index: number,
  save: PositionWrite,
  client: { $transaction: (queries: Prisma.PrismaPromise<unknown>[]) => Promise<unknown> } = prisma,
): Promise<void> {
  await client.$transaction(moveInOrder(orderedIds, id, index).map((siblingId, position) => save(siblingId, position)));
}

/** What the ordered models are read with (each delegate of Prisma has these). */
interface OrderedDelegate {
  findMany(args: { where?: object; orderBy: object; select: { id: true } }): Promise<{ id: string }[]>;
  aggregate(args: { where?: object; _max: { position: true } }): Promise<{ _max: { position: number | null } }>;
}

/** Name of the delegate of a model with a manual order (`dashboard`, `taskView`…). */
export type OrderedModel = Uncapitalize<Prisma.ModelName>;

/** Client the positions are read with: the scoped client, a transaction, or the unscoped one (workspaces). */
export type OrderingClient = typeof prisma | typeof unscopedPrisma | Prisma.TransactionClient;

/**
 * Delegate of an ordered model, to read it (scoped to the current workspace, as every model, unless the client is not).
 * @param {OrderedModel} model Model.
 * @param {OrderingClient} [client] Client. Optional. Default = the scoped client.
 * @returns {OrderedDelegate} Delegate.
 */
const delegate = (model: OrderedModel, client: OrderingClient = prisma) => modelDelegate<OrderedDelegate>(model, client);

/**
 * Manual order of a model: `BY_POSITION`, or the order of its kind when it has no label.
 * @param {OrderedModel} model Model.
 * @returns {object} Prisma `orderBy`.
 */
const positionOrder = (model: OrderedModel): object => UNLABELLED_ORDERS[model] ?? BY_POSITION;

/**
 * Moves an item to an index among its siblings (the items matching `where`), all their positions saved at once, in
 * one transaction. The siblings are read here, their positions written by the domain of the model (`save`).
 * @param {OrderedModel} model Model, read here.
 * @param {PositionWrite} save Write of a sibling's position, given by the domain of the model.
 * @param {string} id Item moved (one of the siblings).
 * @param {number} index Its new index.
 * @param {object} [where] Its siblings: its scope (its project, its dashboard…). Optional. Default = every item.
 * @returns {Promise<void>}
 */
export async function moveInList(model: OrderedModel, save: PositionWrite, id: string, index: number, where: object = {}): Promise<void> {
  const siblings = await delegate(model).findMany({ where, orderBy: positionOrder(model), select: { id: true } });
  await saveSiblingOrder(
    siblings.map((item) => item.id),
    id,
    index,
    save,
  );
}

/** Delegate of a model with one global manual order (tasks, routines), to read it. */
interface GlobalOrderDelegate {
  findMany(args: { orderBy: object; select: { id: true; position: true } }): Promise<{ id: string; position: number }[]>;
}

/**
 * Moves an item in the one global manual order of its model (tasks, routines), just before another item (or at the
 * end): placing relative to a neighbour works the same in a filtered view. Only the rows whose position changes are
 * written (by the domain of the model, `save`), in one transaction with the other writes given (a change of parent…).
 * @param {OrderedModel} model Model, read here.
 * @param {PositionWrite} save Write of an item's position, given by the domain of the model.
 * @param {string} id Item moved.
 * @param {string | null} beforeId Item to place it before, or null for the end.
 * @param {string} what Human-readable name of an item (« Tâche »), for a neighbour not found.
 * @param {Prisma.PrismaPromise<unknown>[]} [also] Other writes of the same transaction, first. Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function moveBefore(model: OrderedModel, save: PositionWrite, id: string, beforeId: string | null, what: string, also: Prisma.PrismaPromise<unknown>[] = []): Promise<void> {
  if (beforeId === id) {
    await prisma.$transaction(also);
    return;
  }
  const ordered = await modelDelegate<GlobalOrderDelegate>(model).findMany({ orderBy: positionOrder(model), select: { id: true, position: true } });
  const others = ordered.filter((item) => item.id !== id).map((item) => item.id);
  const index = beforeId === null ? others.length : others.indexOf(beforeId);
  if (index < 0) throw notFound(what);
  const current = new Map(ordered.map((item) => [item.id, item.position]));
  await prisma.$transaction([
    ...also,
    // eslint-disable-next-line no-restricted-syntax -- moveBefore itself.
    ...movedTo(others, id, index)
      .map((itemId, position) => ({ itemId, position }))
      .filter(({ itemId, position }) => current.get(itemId) !== position)
      .map(({ itemId, position }) => save(itemId, position)),
  ]);
}

/**
 * Position of an item added at the end of a list.
 * @param {OrderedModel} model Model.
 * @param {object} [where] Its future siblings: its scope (its parent, its project…). Optional. Default = every item.
 * @param {OrderingClient} [client] Client to read with (a transaction, the unscoped client). Optional. Default = the scoped client.
 * @returns {Promise<number>} Position after the last one.
 */
export async function nextPositionIn(model: OrderedModel, where: object = {}, client?: OrderingClient): Promise<number> {
  const { _max } = await delegate(model, client).aggregate({ where, _max: { position: true } });
  return (_max.position ?? -1) + 1;
}
