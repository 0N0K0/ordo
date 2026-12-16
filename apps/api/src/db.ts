import { AsyncLocalStorage } from 'node:async_hooks';
import { PrismaPg } from '@prisma/adapter-pg';
import { env } from './env';
import { PrismaClient, type Prisma } from './generated/prisma/client';
import { getDatamodel } from './generated/pothos-types';
import { currentWorkspaceId } from './workspace-context';
import { modelDelegate } from './services/core/delegate';

/** Models shared by every workspace (accounts, rate limits, rings and timers of the user); every other one belongs to a workspace. */
const SHARED = new Set(['Workspace', 'User', 'Session', 'AuthToken', 'RateLimit', 'AlarmRing', 'Countdown', 'PushSubscription']);

type Data = Record<string, unknown>;

const models = Object.entries(getDatamodel().datamodel.models);

/** Relation fields of each model: field name → related model. */
const relations = new Map(models.map(([model, { fields }]) => [model, new Map(fields.filter((field) => field.kind === 'object').map((field) => [field.name, field.type]))]));

/** Names of the relations whose foreign key holds the workspace (`(key, workspaceId)`), on the side holding the key. */
const workspaceKeyed = new Set(
  models.flatMap(([, { fields }]) => fields.filter((field) => field.kind === 'object' && field.relationFromFields?.includes('workspaceId') && field.type !== 'Workspace').map((field) => field.relationName)),
);

/**
 * Relations of each model whose rows created through them take their workspace from the row they are created from
 * (field name → whether): the key of the related rows holds the workspace, Prisma gives it to them and refuses it given.
 */
const workspaceGiven = new Map(
  models.map(([model, { fields }]) => [
    model,
    new Set(fields.filter((field) => field.kind === 'object' && !field.relationFromFields?.length && workspaceKeyed.has(field.relationName)).map((field) => field.name)),
  ]),
);

/** Relation fields of each model holding the foreign key (set through them, Prisma's "checked" input). */
const owningRelations = new Map(
  models.map(([model, { fields }]) => [model, new Set(fields.filter((field) => field.kind === 'object' && field.relationFromFields?.length).map((field) => field.name))]),
);

/**
 * Tells whether a model belongs to a workspace.
 * @param {string} model Model.
 * @returns {boolean} Whether its rows have a workspace.
 */
const scoped = (model: string) => !SHARED.has(model);

/**
 * Applies a function to a value or to each item of a list.
 * @param {unknown} value Value or list.
 * @param {(item: Data) => Data} fn Function.
 * @returns {unknown} Mapped value or list.
 */
const each = (value: unknown, fn: (item: Data) => Data): unknown => (Array.isArray(value) ? value.map((item: Data) => fn(item)) : fn(value as Data));

/**
 * Tells whether a value is a plain object (not a list, a date or binary data).
 * @param {unknown} value Value.
 * @returns {boolean} Whether it is a plain object.
 */
const isObject = (value: unknown): value is Data => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  // GraphQL arguments have no prototype.
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

/**
 * Gives the workspace to the rows created by the nested writes of a relation (create, createMany,
 * connectOrCreate, upsert, and the creations inside nested updates).
 * @param {string} model Related model.
 * @param {Data} ops Nested write.
 * @param {string} workspaceId Workspace.
 * @param {boolean} [given] The rows created take their workspace from the row they are created from (`workspaceGiven`). Optional. Default = false.
 * @returns {Data} Nested write.
 */
function nestedWrite(model: string, ops: Data, workspaceId: string, given = false): Data {
  const out: Data = { ...ops };
  if (out.create) out.create = each(out.create, (data) => createData(model, data, workspaceId, given));
  if (isObject(out.createMany) && out.createMany.data && scoped(model) && !given) {
    out.createMany = { ...out.createMany, data: each(out.createMany.data, (data) => ({ ...data, workspaceId })) };
  }
  if (out.connectOrCreate) out.connectOrCreate = each(out.connectOrCreate, (item) => ({ ...item, create: createData(model, item.create as Data, workspaceId, given) }));
  if (out.upsert) {
    out.upsert = each(out.upsert, (item) => ({ ...item, create: createData(model, item.create as Data, workspaceId, given), update: updateData(model, item.update as Data, workspaceId) }));
  }
  if (out.update) {
    out.update = each(out.update, (item) => ('where' in item && isObject(item.data) ? { ...item, data: updateData(model, item.data, workspaceId) } : updateData(model, item, workspaceId)));
  }
  return out;
}

/**
 * Walks the relations of written data for their nested writes.
 * @param {string} model Model.
 * @param {Data} data Data.
 * @param {string} workspaceId Workspace.
 * @returns {Data} Data.
 */
function relationWrites(model: string, data: Data, workspaceId: string): Data {
  const fields = relations.get(model);
  if (!fields || !isObject(data)) return data;
  const given = workspaceGiven.get(model);
  const out: Data = { ...data };
  for (const [name, target] of fields) {
    if (isObject(out[name])) out[name] = nestedWrite(target, out[name], workspaceId, given?.has(name));
  }
  return out;
}

/**
 * Data of an update, with the workspace given to the rows it creates (the workspace of a row never changes).
 * @param {string} model Model.
 * @param {Data} data Data.
 * @param {string} workspaceId Workspace.
 * @returns {Data} Data.
 */
function updateData(model: string, data: Data, workspaceId: string): Data {
  if (!isObject(data)) return data;
  const { workspaceId: _ignored, workspace: _ignoredToo, ...rest } = data;
  return relationWrites(model, rest, workspaceId);
}

/**
 * Data of a creation, with its workspace: as a relation when the data sets its other foreign keys through their
 * relations (Prisma's "checked" input), as the foreign key otherwise; none when it is created through a relation whose
 * key holds the workspace (Prisma gives it the workspace of the row it is created from).
 * A row is never created with the row it points at through such a key (`{ task: { create } }` from a comment): Prisma
 * would take the workspace from both; the services create the row pointed at first.
 * @param {string} model Model.
 * @param {Data} data Data.
 * @param {string} workspaceId Workspace.
 * @param {boolean} [given] Created through such a relation. Optional. Default = false.
 * @returns {Data} Data.
 */
function createData(model: string, data: Data, workspaceId: string, given = false): Data {
  if (!isObject(data)) return data;
  const owning = owningRelations.get(model);
  const { workspaceId: _ignored, workspace: _ignoredToo, ...rest } = data;
  const out = relationWrites(model, rest, workspaceId);
  if (!scoped(model) || given) return out;
  const checked = Object.keys(out).some((key) => owning?.has(key) && out[key] !== undefined);
  return checked ? { ...out, workspace: { connect: { id: workspaceId } } } : { ...out, workspaceId };
}

/** Operations filtered by their `where`. */
const FILTERED = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'delete',
  'deleteMany',
  'upsert',
]);

/**
 * Limits a query to the current workspace: filters what it reads, updates and deletes, and gives the workspace
 * to what it creates (nested creations included).
 * @param {string} model Model.
 * @param {string} operation Operation.
 * @param {Data} args Arguments.
 * @returns {Data} Arguments.
 */
function scopeArgs(model: string, operation: string, args: Data): Data {
  const workspaceId = currentWorkspaceId();
  const out: Data = { ...args };
  if (FILTERED.has(operation)) out.where = { ...(out.where as Data | undefined), workspaceId };
  if (operation === 'create') out.data = createData(model, out.data as Data, workspaceId);
  if (operation === 'createMany' || operation === 'createManyAndReturn') out.data = each(out.data, (data) => ({ ...data, workspaceId }));
  if (operation === 'update' || operation === 'updateMany' || operation === 'updateManyAndReturn') out.data = updateData(model, out.data as Data, workspaceId);
  if (operation === 'upsert') {
    out.create = createData(model, out.create as Data, workspaceId);
    out.update = updateData(model, out.update as Data, workspaceId);
  }
  return out;
}

/** How long an idle connection to the database stays open (5 minutes; reopening one costs each save after a pause). */
const IDLE_CONNECTION_MS = 5 * 60_000;

const base = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL, idleTimeoutMillis: IDLE_CONNECTION_MS }),
});

/** Transaction the current work runs in (`inTransaction`): every query of `prisma` goes through it. */
const ambient = new AsyncLocalStorage<Prisma.TransactionClient>();

/** Jobs to start once the current `inTransaction` is committed (`afterCommit`). */
const committed = new AsyncLocalStorage<(() => void)[]>();

/** Raw SQL methods, run in the current transaction when there is one. */
const RAW = new Set(['$queryRaw', '$queryRawUnsafe', '$executeRaw', '$executeRawUnsafe']);

/**
 * Delegate of a model on a transaction client (`Task` → `tx.task`).
 * @param {Prisma.TransactionClient} tx Transaction client.
 * @param {string} model Model.
 * @returns {Record<string, (args: unknown) => Promise<unknown>>} Its operations.
 */
const delegateOf = (tx: Prisma.TransactionClient, model: string) => modelDelegate<Record<string, (args: unknown) => Promise<unknown>>>(model.charAt(0).toLowerCase() + model.slice(1), tx);

const extended = base.$extends({
  name: 'workspaces',
  query: {
    $allModels: {
      /**
       * Limits the query to the current workspace; inside `inTransaction`, runs it in that transaction.
       * @param {object} params Query.
       * @returns {Promise<unknown>} Result.
       */
      $allOperations({ model, operation, args, query }) {
        const raw: unknown = args;
        const given: unknown = scoped(model) ? scopeArgs(model, operation, (raw ?? {}) as Data) : raw;
        const tx = ambient.getStore();
        if (tx) return delegateOf(tx, model)[operation](given);
        return query(given as typeof args);
      },
    },
  },
});

/**
 * Database client. Every row but the accounts and the workspaces belongs to a workspace: queries only see the rows
 * of the current one (see `runInWorkspace`), and fail outside one. Raw SQL is not limited: it filters by
 * `currentWorkspaceId()` itself, but for the removal of the subscriptions of the other workspaces to an archived
 * calendar or schedule type (`archivedUnsubscribed`). Inside `inTransaction`, everything it runs (raw SQL and nested `$transaction`
 * included) is part of that one transaction.
 */
export const prisma = new Proxy(extended, {
  /**
   * Gives the client's members, routed to the current transaction inside `inTransaction`.
   * @param {object} target Client.
   * @param {string | symbol} key Member.
   * @returns {unknown} Member.
   */
  get(target, key) {
    const tx = ambient.getStore();
    if (tx && key === '$transaction') {
      return async (work: unknown) => {
        // Already in one: a callback runs on this client, a batch runs in order.
        if (typeof work === 'function') return (work as (client: unknown) => Promise<unknown>)(prisma);
        const results: unknown[] = [];
        for (const query of work as Promise<unknown>[]) results.push(await query);
        return results;
      };
    }
    if (tx && typeof key === 'string' && RAW.has(key)) return modelDelegate<(...args: unknown[]) => unknown>(key, tx).bind(tx);
    return Reflect.get(target, key);
  },
}) as unknown as PrismaClient;

/**
 * Runs a piece of work in one database transaction: every query of `prisma` made during it (in the services it calls
 * too) is part of it, all written or none (a failure rolls everything back). Inside another one, it is part of it.
 * A query of `unscopedPrisma` made during it runs outside the transaction (it does not see its writes not yet committed,
 * and is not rolled back): only reads may go through it there, never writes. The jobs given to `afterCommit` during
 * it start once it is committed, never if it fails.
 * @param {() => Promise<T>} work Work.
 * @param {number} [timeout=60000] Time it may take, in milliseconds, before it is rolled back (a long work run by hand, as an import from the command line, may give more). Optional.
 * @returns {Promise<T>} What it returns.
 */
export async function inTransaction<T>(work: () => Promise<T>, timeout = 60_000): Promise<T> {
  if (ambient.getStore()) return work();
  const jobs: (() => void)[] = [];
  const result = await base.$transaction((tx) => ambient.run(tx, () => committed.run(jobs, work)), { maxWait: 10_000, timeout });
  // Committed: the jobs start now, outside the transaction (none if it failed).
  for (const job of jobs) {
    try {
      job();
    } catch (error) {
      // Written already: a job that fails does not fail the work.
      console.warn('Tâche après validation non lancée.', error);
    }
  }
  return result;
}

/**
 * Whether the work under way runs in a transaction of `inTransaction`: what a lock of rows (`FOR NO KEY UPDATE`)
 * needs, held until it is committed.
 * @returns {boolean} In a transaction.
 */
export function inOpenTransaction(): boolean {
  return Boolean(ambient.getStore());
}

/**
 * Starts a job (a background call to another service, which a rollback could not undo) once the current work is
 * written: at once outside `inTransaction`; inside it, after its commit, and never if it fails.
 * @param {() => void} job Job (it handles its own errors).
 * @returns {void}
 */
export function afterCommit(job: () => void): void {
  const jobs = committed.getStore();
  if (jobs) jobs.push(job);
  else job();
}

/** Client without the workspace limits: for the workspaces themselves (and their deletion). */
export const unscopedPrisma = base;
