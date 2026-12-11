import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOSED_TASKS_LISTS_MESSAGE, createShoppingListFrom } from '../src/services/shopping/lists';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer } from './query-counter';

/** Rows of the test: two lists, an open task and a closed one. */
const ROWS = {
  list: [
    { id: 'recipe', label: 'Crêpes', archivedAt: null, items: [] },
    { id: 'week', label: 'Semaine', archivedAt: null, items: [] },
  ],
  task: [
    { id: 'open', closedAt: null, archivedAt: null },
    { id: 'closed', closedAt: new Date('2026-12-01T00:00:00Z'), archivedAt: null },
  ],
  shoppingList: { id: 'list', label: 'Courses', closedAt: null, archivedAt: null },
};

// The client of the services, read on each use: the fake one of the test; the transaction is watched.
const fake = vi.hoisted(() => ({ client: {} as object, transactions: 0, inside: false }));

const rows = rowsAnswer(ROWS);
/** Rows created, each with whether it was in the transaction (« shoppingList:true »). */
const created: string[] = [];
const counter = countingClient((model, operation, args) => {
  if (operation === 'create') created.push(`${model}:${fake.inside}`);
  return rows(model, operation, args);
});

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: async (work: () => Promise<unknown>) => {
    // Inside another one, it is part of it (as the real one).
    if (fake.inside) return work();
    fake.transactions += 1;
    fake.inside = true;
    try {
      return await work();
    } finally {
      fake.inside = false;
    }
  },
  afterCommit: (job: () => void) => job(),
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

fake.client = counter.client;

/**
 * Runs a service in a workspace.
 * @param {() => Promise<T>} work Service.
 * @returns {Promise<T>} Its result.
 */
const run = <T>(work: () => Promise<T>): Promise<T> => runInWorkspace({ id: 'workspace', kind: 'PERSO' }, work);

/**
 * Writes sent so far, as « model.operation ».
 * @returns {string[]} Writes.
 */
const writes = () => counter.queries.map((query) => `${query.model}.${query.operation}`).filter((query) => /\.(create|update|createMany|updateMany|delete|deleteMany)$/.test(query));

describe('liste d’achats faite de listes', () => {
  beforeEach(() => {
    counter.reset();
    created.length = 0;
    fake.transactions = 0;
  });

  it('makes the list and adds its lists in one transaction', async () => {
    await run(() => createShoppingListFrom({ label: 'Courses', taskIds: ['open'], missing: false, listIds: ['recipe', 'week'] }));
    expect(fake.transactions).toBe(1);
    expect(created).toContain('shoppingList:true');
    expect(created.filter((row) => row.endsWith(':false'))).toEqual([]);
  });

  it('refuses lists on a list whose tasks are all closed, before writing anything', async () => {
    await expect(run(() => createShoppingListFrom({ label: 'Courses', taskIds: ['closed'], missing: true, listIds: ['recipe'] }))).rejects.toThrow(CLOSED_TASKS_LISTS_MESSAGE);
    expect(writes()).toEqual([]);
    expect(fake.transactions).toBe(0);
  });

  it('makes a list of closed tasks without lists (the missing products only)', async () => {
    await run(() => createShoppingListFrom({ label: 'Courses', taskIds: ['closed'], missing: true, listIds: [] }));
    expect(writes()).toContain('shoppingList.create');
  });
});
