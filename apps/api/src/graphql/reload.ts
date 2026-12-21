import { inOrderOf } from '@ordo/shared';

/** Model delegate able to find one record by id, or throw (`prisma.task`…). */
interface ReloadDelegate<T> {
  findUniqueOrThrow(args: { where: { id: string } }): PromiseLike<T>;
}

/** Model delegate able to find records by their ids (`prisma.task`…). */
interface ReloadAllDelegate<T> {
  findMany(args: { where: { id: { in: string[] } } }): PromiseLike<T[]>;
}

/**
 * Saved record reloaded with the fields the query asks for (the answer of a create or update mutation).
 * @param {ReloadDelegate} model Model delegate (`prisma.task`…).
 * @param {object} query Pothos Prisma selection.
 * @param {{ id: string } | PromiseLike<{ id: string }>} saved Saved record, or its saving.
 * @returns {Promise<T>} Record.
 */
export async function reloaded<T>(model: ReloadDelegate<T>, query: object, saved: { id: string } | PromiseLike<{ id: string }>): Promise<T> {
  const { id } = await saved;
  // eslint-disable-next-line no-restricted-syntax -- reloaded itself.
  return model.findUniqueOrThrow({ ...query, where: { id } });
}

/**
 * Records reloaded with the fields the query asks for, in the order given (the answer of a mutation that creates or
 * changes several, or of a query whose service gives the records or their ids in order); an id without record is
 * skipped.
 * @param {ReloadAllDelegate} model Model delegate (`prisma.task`…).
 * @param {object} query Pothos Prisma selection.
 * @param {PromiseLike<readonly ({ id: string } | string)[]>} saved Their saving, or their reading: the records or their ids, in order.
 * @returns {Promise<T[]>} Records.
 */
export async function reloadedAll<T extends { id: string }>(model: ReloadAllDelegate<T>, query: object, saved: PromiseLike<readonly ({ id: string } | string)[]>): Promise<T[]> {
  const ids = (await saved).map((record) => (typeof record === 'string' ? record : record.id));
  // Its id read whatever the query selects: the order given follows it.
  const selected = 'select' in query ? { ...query, select: { ...(query.select as object), id: true } } : query;
  // eslint-disable-next-line no-restricted-syntax -- reloadedAll itself.
  return inOrderOf(ids, await model.findMany({ ...selected, where: { id: { in: ids } } }));
}
