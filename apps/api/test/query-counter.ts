/** One query a service sent to the database client: its model (`$raw` for raw SQL) and its operation. */
export interface CountedQuery {
  model: string;
  operation: string;
  args: unknown;
  /** Values of a raw SQL query (`$queryRaw` as a tagged template: those after its strings). */
  values?: unknown[];
}

/** Answer of the fake database to a query: the rows of the test, by model. */
export type FakeAnswer = (model: string, operation: string, args: unknown) => unknown;

/**
 * Default answer of the fake database: the rows the test gives by model (one row, or several); a row asked by its id
 * is the one of that id (one other than an id asked by `not`; the first without id asked, null without row), a list holds them all (those of the ids asked,
 * when it asks some), a count is zero, a write gives back the row with what it writes.
 * @param {Record<string, Record<string, unknown> | Record<string, unknown>[]>} rows Rows of each model (`task`, `timeEntry`…).
 * @returns {FakeAnswer} Answer.
 */
export function rowsAnswer(rows: Record<string, Record<string, unknown> | Record<string, unknown>[]>): FakeAnswer {
  return (model, operation, args) => {
    const given = rows[model];
    const list = given === undefined ? [] : Array.isArray(given) ? given : [given];
    const where = (args as { where?: { id?: unknown } } | undefined)?.where;
    // A row asked by its id; one other than an id (`{ not }`); else the first.
    const not = (where?.id as { not?: unknown } | undefined)?.not;
    const row = (typeof where?.id === 'string' ? list.find((item) => item.id === where.id) : typeof not === 'string' ? list.find((item) => item.id !== not) : list[0]) ?? null;
    const data = (args as { data?: Record<string, unknown> } | undefined)?.data ?? {};
    const ids = (where?.id as { in?: unknown } | undefined)?.in;
    if (operation === 'findMany') return Array.isArray(ids) ? list.filter((item) => ids.includes(item.id)) : list;
    if (operation === 'groupBy') return [];
    if (operation === 'count') return 0;
    if (operation === 'aggregate') return { _max: {}, _min: {}, _count: {}, _sum: {} };
    if (operation === 'updateMany' || operation === 'deleteMany' || operation === 'createMany') return { count: 1 };
    if (operation === 'update' || operation === 'upsert' || operation === 'create') return { ...row, ...data };
    if (model === '$raw') return [];
    return row;
  };
}

/**
 * Fake database client counting the queries a service sends (no database reached): `prisma.<model>.<operation>()`,
 * raw SQL (`$queryRaw`…), a `$transaction` running its callback on it or its batch in order. A count is one query of
 * the client: a nested write (`set` of a relation) is one, even when the database runs several statements for it.
 * @param {FakeAnswer} answer What each query gives back.
 * @returns {{ client: object, queries: CountedQuery[], reset: () => void }} Client, queries sent so far, and their reset.
 */
export function countingClient(answer: FakeAnswer): { client: object; queries: CountedQuery[]; reset: () => void } {
  const queries: CountedQuery[] = [];
  /**
   * Operation of a model, counted.
   * @param {string} model Model.
   * @param {string} operation Operation.
   * @returns {(args?: unknown) => Promise<unknown>} Operation.
   */
  const operationOf =
    (model: string, operation: string) =>
    (args?: unknown, ...values: unknown[]): Promise<unknown> => {
      queries.push({ model, operation, args, ...(model === '$raw' && { values }) });
      return Promise.resolve(answer(model, operation, args));
    };
  const client: object = new Proxy(
    {},
    {
      get(_target, key) {
        if (typeof key !== 'string') return undefined;
        if (key === 'then') return undefined;
        if (key === '$transaction') {
          return async (work: unknown) => (typeof work === 'function' ? (work as (tx: unknown) => Promise<unknown>)(client) : Promise.all(work as Promise<unknown>[]));
        }
        if (key.startsWith('$')) return operationOf('$raw', key);
        return new Proxy({}, { get: (_model, operation) => (typeof operation === 'string' ? operationOf(key, operation) : undefined) });
      },
    },
  );
  return {
    client,
    queries,
    reset: () => {
      queries.length = 0;
    },
  };
}
