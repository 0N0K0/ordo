import { beforeEach, describe, expect, it, vi } from 'vitest';
import { projectLosses } from '../src/services/projects/projects';
import { clientProjectsLosses } from '../src/services/projects/clients';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer, type CountedQuery } from './query-counter';

// The confirmation of the deletion of a project counts what goes with it and what stays, without project
// (`docs/business-rules/cross-cutting/projects.md`, « Suppression »): the counts follow what the deletion does.

const fake = vi.hoisted(() => ({ client: {} as object }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: (work: () => Promise<unknown>) => work(),
  afterCommit: (job: () => void) => job(),
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

/** Rows of the fake database: a client with two projects (one a sub-project of the other). */
const ROWS = {
  client: { id: 'client', name: 'Dupont', archivedAt: null },
  project: [
    { id: 'p1', clientId: 'client', parentId: null },
    { id: 'p2', clientId: 'client', parentId: 'p1' },
  ],
};

/**
 * Answer of the fake database: each count gives its number (`timeEntry`: 2 deleted out of 7), the rest the rows.
 * @param {string} model Model.
 * @param {string} operation Operation.
 * @param {unknown} args Arguments.
 * @returns {unknown} Answer.
 */
const answer = (model: string, operation: string, args: unknown): unknown => {
  if (operation !== 'count') return rowsAnswer(ROWS)(model, operation, args);
  if (model === 'timeEntry') return (args as { where: { documentId?: null } }).where.documentId === null ? 2 : 7;
  return { milestone: 3, accountingDocument: 1, importedDocument: 2 }[model] ?? 1;
};

let counter = countingClient(answer);

beforeEach(() => {
  counter = countingClient(answer);
  fake.client = counter.client;
});

/**
 * Runs a service in the workspace.
 * @param {() => Promise<T>} work Service.
 * @returns {Promise<T>} Result.
 */
const run = <T>(work: () => Promise<T>) => runInWorkspace({ id: 'workspace', kind: 'PRO' }, work);

/**
 * The count of a model.
 * @param {string} model Model.
 * @returns {CountedQuery | undefined} Query.
 */
const countOf = (model: string): CountedQuery | undefined => counter.queries.find((query) => query.model === model && query.operation === 'count');

describe('projectLosses', () => {
  it('counts the times deleted as the deletion deletes them, and the other times as kept', async () => {
    const losses = await run(() => projectLosses(['p1', 'p2']));
    expect(losses).toMatchObject({ milestones: 3, times: 2, keptTimes: 5, documents: 3, tasks: 1 });
    const times = counter.queries.filter((query) => query.model === 'timeEntry');
    expect(times.map((query) => query.args)).toContainEqual({
      where: { projectId: { in: ['p1', 'p2'] }, documentId: null, routines: { none: {} }, events: { none: {} }, tasks: { none: {} } },
    });
    // The comments of those times only.
    expect(countOf('comment')?.args).toEqual({ where: { timeEntry: { is: expect.objectContaining({ documentId: null }) } } });
  });

  it('counts a treasury entry by itself or by one of its lines in the projects', async () => {
    await run(() => projectLosses(['p1']));
    expect(countOf('treasuryEntry')?.args).toEqual({ where: { OR: [{ projectId: { in: ['p1'] } }, { lines: { some: { projectId: { in: ['p1'] } } } }] } });
  });

  it('counts every project of a client, its sub-projects included', async () => {
    await run(() => clientProjectsLosses('client'));
    expect(countOf('milestone')?.args).toEqual({ where: { projectId: { in: ['p1', 'p2'] } } });
  });
});
