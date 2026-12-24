import { NOT_DRAFT } from '../src/services/core/drafts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ARCHIVABLE, type ArchivableKind } from '../src/services/core/archive';
import { setArchived } from '../src/services/workspaces/archive';
import { moveMilestone } from '../src/services/tasks/milestones';
import { moveTask, setTaskArchived } from '../src/services/tasks/tasks';
import { inTransaction, prisma } from '../src/db';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, type CountedQuery, type FakeAnswer, rowsAnswer } from './query-counter';

// The rows archived and moved by the engines of services/core are written by the domain of each model: the same rows
// and the same values as the engine decides (`docs/business-rules/cross-cutting/archiving.md`,
// `docs/business-rules/cross-cutting/ordering.md`).

// The client of the services, read on each use: the fake one of the test, or the one of the transaction inside
// `inTransaction` (as `prisma` is routed to the current transaction, `src/db`).
const fake = vi.hoisted(() => {
  const state = { client: {} as object, transaction: {} as object, tx: null as object | null };
  return { state, current: () => state.tx ?? state.client };
});

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.current(), key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.state.client, key) }),
  inTransaction: async (work: () => Promise<unknown>) => {
    fake.state.tx = fake.state.transaction;
    try {
      return await work();
    } finally {
      fake.state.tx = null;
    }
  },
  afterCommit: (job: () => void) => job(),
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client?: object) => Reflect.get(client ?? fake.current(), model),
}));

/** Rows of the fake database: a tree of tasks (a parent, its child, a third one), two milestones of a project. */
const ROWS = {
  task: [
    { id: 'parent', parentId: null, position: 0, archivedAt: null, projectId: null },
    { id: 'child', parentId: 'parent', position: 1, archivedAt: null, projectId: null },
    { id: 'other', parentId: null, position: 2, archivedAt: null, projectId: null },
  ],
  milestone: [
    { id: 'first', projectId: 'project', position: 0, archivedAt: null },
    { id: 'second', projectId: 'project', position: 1, archivedAt: null },
  ],
  project: { id: 'project', archivedAt: null },
};

/**
 * Answer of the fake database: an element asked by its id exists and is active; none is read only by an archived
 * parent (a count with another condition than its id is zero), and those asked by their ids are found; the other
 * queries as `rowsAnswer`.
 * @type {FakeAnswer}
 */
const answer: FakeAnswer = (model, operation, args) => {
  const where = (args as { where?: Record<string, unknown> } | undefined)?.where ?? {};
  const ids = (where.id as { in?: string[] } | undefined)?.in;
  if (operation === 'count') return Object.keys(where).every((key) => key === 'id') ? (ids?.length ?? 1) : 0;
  if (operation === 'findMany' && ids) return ids.map((id) => ({ id }));
  return rowsAnswer(ROWS)(model, operation, args);
};

const counter = countingClient(answer);
fake.state.client = counter.client;

/** Client of the transaction opened by `inTransaction`. */
const transaction = countingClient(answer);
fake.state.transaction = transaction.client;

/**
 * Runs a service in a workspace.
 * @param {() => Promise<T>} work Service.
 * @returns {Promise<T>} Its result.
 */
const run = <T>(work: () => Promise<T>): Promise<T> => runInWorkspace({ id: 'workspace', kind: 'PRO' }, work);

/**
 * Writes sent, as `model.operation` and their arguments.
 * @param {CountedQuery[]} [queries] Queries sent. Optional. Default = those of the client outside a transaction.
 * @returns {{ query: string, args: unknown }[]} Writes.
 */
const writes = (queries: CountedQuery[] = counter.queries) => queries.filter((query) => /^(create|update|delete|upsert)/.test(query.operation)).map((query) => ({ query: `${query.model}.${query.operation}`, args: query.args }));

/** Kinds whose rows are also archived along with a parent: archived or restored here, they are on their own. */
const ON_THEIR_OWN = new Set<ArchivableKind>(['CONTRIBUTOR', 'CLIENT_CONTACT']);

describe('rows written by their domain for the engines of services/core', () => {
  beforeEach(() => {
    counter.reset();
    transaction.reset();
  });

  it.each(Object.keys(ARCHIVABLE) as ArchivableKind[])('setArchived(%s): its own model, the archive date, then null on a restore', async (kind) => {
    const extra = ON_THEIR_OWN.has(kind) ? { archivedByCascade: false } : {};
    await run(() => setArchived(kind, ['row', 'row'], true));
    const [archive] = writes();
    expect(writes()).toHaveLength(1);
    // eslint-disable-next-line no-restricted-syntax -- the arguments expected, written out.
    expect(archive).toEqual({ query: `${ARCHIVABLE[kind]}.updateMany`, args: { where: { id: { in: ['row'] } }, data: { archivedAt: expect.any(Date), ...extra } } });
    counter.reset();
    await run(() => setArchived(kind, ['row'], false));
    // eslint-disable-next-line no-restricted-syntax -- the arguments expected, written out.
    expect(writes()).toEqual([{ query: `${ARCHIVABLE[kind]}.updateMany`, args: { where: { id: { in: ['row'] } }, data: { archivedAt: null, ...extra } } }]);
  });

  it('people along: those also archived along with a parent on their own, every kind before the other writes', async () => {
    const settled: unknown[] = [];
    await run(() =>
      setArchived('TREASURY_RELATION', ['relation'], true, {
        along: async () => ({ CONTRIBUTOR: ['contributor'], CLIENT_CONTACT: ['contact'] }),
        settle: async (changing) => {
          settled.push(changing);
        },
        writes: (changing) => [prisma.calendarSubscription.deleteMany({ where: { calendarId: { in: [...(changing.CALENDAR ?? [])] } } })],
      }),
    );
    expect(settled).toEqual([{ TREASURY_RELATION: ['relation'], CONTRIBUTOR: ['contributor'], CLIENT_CONTACT: ['contact'] }]);
    expect(writes()).toEqual([
      // eslint-disable-next-line no-restricted-syntax -- the arguments expected, written out.
      { query: 'treasuryRelation.updateMany', args: { where: { id: { in: ['relation'] } }, data: { archivedAt: expect.any(Date) } } },
      // eslint-disable-next-line no-restricted-syntax -- the arguments expected, written out.
      { query: 'contributor.updateMany', args: { where: { id: { in: ['contributor'] } }, data: { archivedAt: expect.any(Date), archivedByCascade: false } } },
      // eslint-disable-next-line no-restricted-syntax -- the arguments expected, written out.
      { query: 'clientContact.updateMany', args: { where: { id: { in: ['contact'] } }, data: { archivedAt: expect.any(Date), archivedByCascade: false } } },
      { query: 'calendarSubscription.deleteMany', args: { where: { calendarId: { in: [] } } } },
    ]);
  });

  it('a task archived: its active sub-tasks along with it (not its drafts), then itself on its own', async () => {
    await run(() => setTaskArchived('parent', true));
    expect(writes()).toEqual([
      { query: 'task.updateMany', args: { where: { id: { in: ['child'] }, archivedAt: null, ...NOT_DRAFT }, data: { archivedAt: expect.any(Date), archivedByCascade: true } } },
      { query: 'task.update', args: { where: { id: 'parent' }, data: { archivedAt: expect.any(Date), archivedByCascade: false } } },
    ]);
  });

  it('a milestone moved: every position of its project rewritten', async () => {
    await run(() => moveMilestone('second', 0));
    expect(writes()).toEqual([
      // eslint-disable-next-line no-restricted-syntax -- the arguments expected, written out.
      { query: 'milestone.update', args: { where: { id: 'second' }, data: { position: 0 } } },
      // eslint-disable-next-line no-restricted-syntax -- the arguments expected, written out.
      { query: 'milestone.update', args: { where: { id: 'first' }, data: { position: 1 } } },
    ]);
  });

  it('a task moved before another: only the positions that change', async () => {
    await run(() => moveTask('other', 'child'));
    expect(writes()).toEqual([
      // eslint-disable-next-line no-restricted-syntax -- the arguments expected, written out.
      { query: 'task.update', args: { where: { id: 'other' }, data: { position: 1 } } },
      // eslint-disable-next-line no-restricted-syntax -- the arguments expected, written out.
      { query: 'task.update', args: { where: { id: 'child' }, data: { position: 2 } } },
    ]);
  });

  it.each([
    ['a milestone moved (moveInList)', () => moveMilestone('second', 0), 'milestone'],
    ['a task moved (moveBefore)', () => moveTask('other', 'child'), 'task'],
  ] as const)('%s inside a transaction: its reads and its positions through the client of the transaction', async (_name, move, model) => {
    await run(() => inTransaction(move));
    expect(counter.queries).toEqual([]);
    expect(transaction.queries).toContainEqual(expect.objectContaining({ model, operation: 'findMany' }));
    expect(writes(transaction.queries).map((write) => write.query)).toEqual([`${model}.update`, `${model}.update`]);
  });
});
