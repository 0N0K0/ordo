import { COMPANY_CARD } from '@ordo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { createRequire } from 'node:module';
import { ensureWorkspace, updateWorkspace } from '../src/services/workspaces/workspaces';
import { meContributorId } from '../src/services/people/contributors';
import { workspaceMiddleware } from '../src/routes/http';
import { currentWorkspaceId, hasWorkspace } from '../src/workspace-context';
import { schema } from '../src/graphql/schema';
import type { Context } from '../src/graphql/context';
import { countingClient, rowsAnswer, type CountedQuery } from './query-counter';

// A workspace made personal (`docs/business-rules/cross-cutting/workspaces.md`, « Modification ») and the « Pro » one
// created when there is none (« Choix de l’espace d’une requête »): what is refused, what the creation sets up, one
// creation for concurrent requests, and the first login of an app without workspace.

const fake = vi.hoisted(() => ({ client: {} as object }));
const session = vi.hoisted(() => ({ signedIn: false, reads: 0 }));
const shared = vi.hoisted(() => ({ workspaceIds: [] as string[] }));
const transactions = vi.hoisted(() => ({ count: 0 }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: async (work: () => Promise<unknown>) => {
    transactions.count += 1;
    // A transaction takes a while: concurrent callers meet while it runs.
    await new Promise((resolve) => setTimeout(resolve, 5));
    return work();
  },
}));

vi.mock('../src/services/account/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/account/account')>()),
  login: () => Promise.resolve({ id: 'user', username: 'tom', email: 'tom@example.org' }),
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

vi.mock('../src/services/account/sessions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/account/sessions')>()),
  getSession: () => {
    session.reads += 1;
    return Promise.resolve(session.signedIn ? { id: 'session', userId: 'user' } : null);
  },
}));

vi.mock('../src/services/treasury/treasury-contexts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/treasury/treasury-contexts')>()),
  addSharedContexts: () => {
    shared.workspaceIds.push(currentWorkspaceId());
    return Promise.resolve();
  },
}));

/** The copy of graphql the schema is built with (its CommonJS one): an object of one copy is refused by the other. */
const { execute, parse } = createRequire(import.meta.url)('graphql') as typeof import('graphql');

/** Counts the fake database gives, by model (zero for the others). */
let counts: Record<string, number> = {};

/** Workspace each read of a « Moi » profile ran in (null: outside any). */
let profileReads: (string | null)[] = [];

/**
 * The fake database of a test: a user, a calendar, the workspaces given (none: the app has no workspace yet), the
 * counts given; a workspace created gets the id « new ».
 * @param {Record<string, unknown>[]} workspaces Workspaces.
 * @returns {ReturnType<typeof countingClient>} Client.
 */
function database(workspaces: Record<string, unknown>[]): ReturnType<typeof countingClient> {
  const answer = rowsAnswer({
    workspace: workspaces,
    user: { id: 'user', username: 'tom', email: 'tom@example.org', pendingEmail: null, ringSettings: {} },
    calendar: { id: 'calendar', label: 'Pro', archivedAt: null },
    contributor: { id: 'me', name: 'tom', handle: 'tom', userId: 'user' },
  });
  return countingClient((model, operation, args) => {
    if (operation === 'count') return counts[model] ?? 0;
    if (model === 'contributor' && operation === 'findFirst') profileReads.push(hasWorkspace() ? currentWorkspaceId() : null);
    if (model === 'workspace' && operation === 'create') return { id: 'new', ...(args as { data: object }).data };
    return answer(model, operation, args);
  });
}

let counter = database([]);

beforeEach(() => {
  counts = {};
  session.signedIn = false;
  session.reads = 0;
  shared.workspaceIds = [];
  transactions.count = 0;
  profileReads = [];
  counter = database([]);
  fake.client = counter.client;
});

/**
 * Queries of a model and an operation.
 * @param {CountedQuery[]} queries Queries sent.
 * @param {string} model Model.
 * @param {string} operation Operation.
 * @returns {CountedQuery[]} Queries.
 */
const sent = (queries: CountedQuery[], model: string, operation: string) => queries.filter((query) => query.model === model && query.operation === operation);

/**
 * Runs the workspace middleware on a request without header nor cookie.
 * @returns {Promise<string | null>} Workspace the rest of the request works in, null outside any.
 */
async function middlewareWorkspace(): Promise<string | null> {
  let workspaceId: string | null | undefined;
  const next: NextFunction = () => {
    try {
      workspaceId = currentWorkspaceId();
    } catch {
      workspaceId = null;
    }
  };
  await workspaceMiddleware({ headers: {} } as Request, {} as Response, next);
  if (workspaceId === undefined) throw new Error('The request did not go on.');
  return workspaceId;
}

describe('workspace of a request when there is none', () => {
  it('an anonymous request creates none and goes on outside any workspace', async () => {
    expect(await middlewareWorkspace()).toBeNull();
    expect(sent(counter.queries, 'workspace', 'create')).toEqual([]);
    expect(counter.queries.filter((query) => ['create', 'createMany', 'update', 'upsert'].includes(query.operation))).toEqual([]);
  });

  it('a signed-in request creates « Pro » set up as any new workspace', async () => {
    session.signedIn = true;
    expect(await middlewareWorkspace()).toBe('new');
    expect(sent(counter.queries, 'workspace', 'create')[0].args).toMatchObject({ data: { label: 'Pro', kind: 'PRO', position: 0 } });
    // Set up in one transaction, under the creation lock: a calendar, the usual shopping units, the shared contexts.
    expect(transactions.count).toBe(1);
    expect(sent(counter.queries, '$raw', '$executeRaw')).toHaveLength(1);
    expect(sent(counter.queries, 'calendar', 'findFirst')).toHaveLength(1);
    expect(sent(counter.queries, 'shoppingUnit', 'createMany')).toHaveLength(1);
    expect(shared.workspaceIds).toEqual(['new']);
  });

  it('two concurrent requests share one creation', async () => {
    const [first, second] = await Promise.all([ensureWorkspace(), ensureWorkspace()]);
    expect(first).toBe(second);
    expect(transactions.count).toBe(1);
    expect(sent(counter.queries, 'workspace', 'create')).toHaveLength(1);
  });

  it('the first login creates « Pro » and answers its profile in it', async () => {
    const context: Context = { req: {} as Request, res: {} as Response, session: null, enteredWorkspace: null };
    const result = await execute({
      schema,
      document: parse('mutation { login(identifier: "tom", password: "secret") { id username contributorId } }'),
      contextValue: context,
    });
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ login: { id: 'user', username: 'tom', contributorId: 'me' } });
    expect(sent(counter.queries, 'workspace', 'create')).toHaveLength(1);
    expect(profileReads.at(-1)).toBe('new');
  });

  it('a profile read outside any workspace is none', async () => {
    expect(await meContributorId('user')).toBeNull();
    expect(profileReads).toEqual([]);
  });

  it('an existing workspace is used without reading the session nor creating one', async () => {
    counter = database([{ id: 'home', label: 'Maison', kind: 'PERSO' }]);
    fake.client = counter.client;
    expect(await middlewareWorkspace()).toBe('home');
    expect(session.reads).toBe(0);
    expect(sent(counter.queries, 'workspace', 'create')).toEqual([]);
  });
});

describe('updateWorkspace: a professional workspace made personal', () => {
  beforeEach(() => {
    counter = database([{ id: 'pro', label: 'Pro', kind: 'PRO' }]);
    fake.client = counter.client;
  });

  it('is refused with catalogue items or a company profile, naming what remains', async () => {
    counts = { catalogItem: 2, companyProfile: 1 };
    await expect(updateWorkspace('pro', { label: 'Pro', kind: 'PERSO' })).rejects.toThrow(`Cet espace a des articles du catalogue et une ${COMPANY_CARD} : il ne peut pas devenir personnel.`);
    expect(sent(counter.queries, 'workspace', 'update')).toEqual([]);
  });

  it('names everything that remains, in order', async () => {
    counts = { client: 1, importedDocument: 1, catalogItem: 1, companyProfile: 1 };
    await expect(updateWorkspace('pro', { label: 'Pro', kind: 'PERSO' })).rejects.toThrow(
      `Cet espace a des clients, des documents de facturation, des articles du catalogue et une ${COMPANY_CARD} : il ne peut pas devenir personnel.`,
    );
  });

  it('counts only a company profile named or with a logo (the empty one made on first reading does not)', async () => {
    await updateWorkspace('pro', { label: 'Pro', kind: 'PERSO' });
    expect(sent(counter.queries, 'companyProfile', 'count')[0].args).toEqual({ where: { OR: [{ name: { not: '' } }, { logoId: { not: null } }] } });
    expect(sent(counter.queries, 'workspace', 'update')[0].args).toMatchObject({ where: { id: 'pro' }, data: { kind: 'PERSO' } });
  });

  it('a label alone: written alone, the kind neither checked nor set up again', async () => {
    await updateWorkspace('pro', { label: 'Atelier' });
    expect(sent(counter.queries, 'workspace', 'update').map((query) => query.args)).toEqual([{ where: { id: 'pro' }, data: { label: 'Atelier' } }]);
    expect(sent(counter.queries, 'companyProfile', 'count')).toEqual([]);
    expect(sent(counter.queries, 'shoppingUnit', 'count')).toEqual([]);
  });

  it('the same kind given again: not set up again', async () => {
    await updateWorkspace('pro', { kind: 'PRO' });
    expect(sent(counter.queries, 'shoppingUnit', 'count')).toEqual([]);
  });

  it('a kind changed: written and set up again in one transaction, under the lock of the creation; a label alone takes neither', async () => {
    await updateWorkspace('pro', { label: 'Atelier' });
    expect(transactions.count).toBe(0);
    expect(sent(counter.queries, '$raw', '$executeRaw')).toEqual([]);
    await updateWorkspace('pro', { kind: 'PERSO' });
    expect(transactions.count).toBe(1);
    expect(sent(counter.queries, '$raw', '$executeRaw')).toHaveLength(1);
  });

  it('a kind alone made personal: the kind written alone, its label kept, set up again', async () => {
    await updateWorkspace('pro', { kind: 'PERSO' });
    expect(sent(counter.queries, 'workspace', 'update')[0].args).toEqual({ where: { id: 'pro' }, data: { kind: 'PERSO' } });
    expect(sent(counter.queries, 'shoppingUnit', 'count')).toHaveLength(1);
  });
});
