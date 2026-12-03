/** One query a service sent to the database client: its model (`$raw` for raw SQL) and its operation. */
export interface CountedQuery {
  model: string;
  operation: string;
  args: unknown;
}

/** Answer of the fake database to a query: the rows of the test, by model. */
export type FakeAnswer = (model: string, operation: string, args: unknown) => unknown;

/**
 * Default answer of the fake database: a row of a model is the one the test gives (null without), a list holds it (empty
 * without), a count is zero, a write gives back the row of the model with what it writes.
 * @param {Record<string, Record<string, unknown>>} rows Row of each model (`task`, `timeEntry`…).
 * @returns {FakeAnswer} Answer.
 */
export function rowsAnswer(rows: Record<string, Record<string, unknown>>): FakeAnswer {
  return (model, operation, args) => {
    const row = rows[model] ?? null;
    const data = (args as { data?: Record<string, unknown> } | undefined)?.data ?? {};
    if (operation === 'findMany') return row ? [row] : [];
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
    (args?: unknown): Promise<unknown> => {
      queries.push({ model, operation, args });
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
