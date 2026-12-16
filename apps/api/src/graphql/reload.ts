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
  return model.findUniqueOrThrow({ ...query, where: { id } });
}

/**
 * Saved records reloaded with the fields the query asks for, in the order they were saved (the answer of a mutation
 * that creates several).
 * @param {ReloadAllDelegate} model Model delegate (`prisma.task`…).
 * @param {object} query Pothos Prisma selection.
 * @param {PromiseLike<readonly { id: string }[]>} saved Their saving.
 * @returns {Promise<T[]>} Records.
 */
export async function reloadedAll<T extends { id: string }>(model: ReloadAllDelegate<T>, query: object, saved: PromiseLike<readonly { id: string }[]>): Promise<T[]> {
  const ids = (await saved).map((record) => record.id);
  // Its id read whatever the query selects: the order of the saving follows it.
  const selected = 'select' in query ? { ...query, select: { ...(query.select as object), id: true } } : query;
  const found = new Map((await model.findMany({ ...selected, where: { id: { in: ids } } })).map((record) => [record.id, record]));
  return ids.flatMap((id) => found.get(id) ?? []);
}
