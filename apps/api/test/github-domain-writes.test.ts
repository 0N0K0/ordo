import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '../src/generated/prisma/client';
import { mergeSprintInto, writePulledSprintValues, writeSprintGithubLink } from '../src/services/tasks/sprints';
import { writeTasksGithubLinks } from '../src/services/tasks/task-github';
import { forgetGithubComments } from '../src/services/core/comments';
import { countingClient, rowsAnswer, type CountedQuery, type FakeAnswer } from './query-counter';
import { runInWorkspace } from '../src/workspace-context';

/** Workspace the services run in. */
const WORKSPACE = { id: 'workspace', kind: 'PRO' as const };

// The writes of the GitHub sync on the tasks, sprints and comments are done by the services of their domain: the same
// rows and the same values as the sync wrote (`docs/business-rules/cross-cutting/github.md`).

const fake = vi.hoisted(() => ({ state: { client: {} as object, updated: 1, tasks: [] as { id: string }[] } }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.state.client, key) }),
  // The work runs on the counting client (no database).
  inTransaction: <T>(work: () => Promise<T>) => work(),
}));

/** A sprint read by the sync, and its last change. */
const SPRINT = { id: 'sprint', updatedAt: new Date('2026-01-02T03:04:05Z') };

/**
 * Answer of the fake database: a conditional write changes as many rows as the test says, the tasks of a sprint are
 * those the test gives; the other queries as `rowsAnswer`.
 * @type {FakeAnswer}
 */
const answer: FakeAnswer = (model, operation, args) => {
  if (operation === 'updateMany') return { count: fake.state.updated };
  if (model === 'task' && operation === 'findMany') return fake.state.tasks;
  return rowsAnswer({ sprint: { ...SPRINT, label: 'Sprint' } })(model, operation, args);
};

const counter = countingClient(answer);
fake.state.client = counter.client;

/**
 * Queries sent, as `model.operation` and their arguments.
 * @returns {{ query: string, args: unknown }[]} Queries.
 */
const sent = () => counter.queries.map((query: CountedQuery) => ({ query: `${query.model}.${query.operation}`, args: query.args }));

describe('writes of the GitHub sync done by the domain of their rows', () => {
  beforeEach(() => {
    counter.reset();
    fake.state.updated = 1;
    fake.state.tasks = [];
  });

  it('the GitHub link of a sprint keeps its last change, then the sprint is read again', async () => {
    const written = await writeSprintGithubLink(SPRINT, { githubIterationId: 'iteration' }, false);
    expect(written).toMatchObject({ id: 'sprint' });
    expect(sent()).toEqual([
      { query: 'sprint.updateMany', args: { where: { id: 'sprint', updatedAt: SPRINT.updatedAt }, data: { githubIterationId: 'iteration', updatedAt: SPRINT.updatedAt } } },
      { query: 'sprint.findUniqueOrThrow', args: { where: { id: 'sprint' } } },
    ]);
  });

  it('a sprint changed meanwhile: its GitHub link not written, unless required (then with the date of now)', async () => {
    fake.state.updated = 0;
    expect(await writeSprintGithubLink(SPRINT, { githubIterationId: null }, false)).toBeNull();
    expect(sent().map((query) => query.query)).toEqual(['sprint.updateMany']);
    counter.reset();
    expect(await writeSprintGithubLink(SPRINT, { githubIterationId: null }, true)).toMatchObject({ id: 'sprint', githubIterationId: null });
    expect(sent()[1]).toEqual({ query: 'sprint.update', args: { where: { id: 'sprint' }, data: { githubIterationId: null } } });
  });

  it('values pulled from an iteration: not written over a change of a user', async () => {
    const values = { label: 'Sprint 2', startDate: new Date('2026-01-05'), endDate: new Date('2026-01-16') };
    fake.state.updated = 0;
    expect(await writePulledSprintValues(SPRINT, values)).toBeNull();
    expect(sent()).toEqual([{ query: 'sprint.updateMany', args: { where: { id: 'sprint', updatedAt: SPRINT.updatedAt }, data: values } }]);
    counter.reset();
    fake.state.updated = 1;
    expect(await writePulledSprintValues(SPRINT, values)).toMatchObject({ id: 'sprint' });
    expect(sent().map((query) => query.query)).toEqual(['sprint.updateMany', 'sprint.findUniqueOrThrow']);
  });

  it('a sprint merged into its twin: its tasks join the twin, then it is deleted', async () => {
    fake.state.tasks = [{ id: 'task' }];
    // The saved filters, locked and read in the workspace to drop the sprint deleted (none holds it here), apart.
    const SAVED_FILTERS = ['$raw.$executeRaw', '$raw.$executeRaw', ...Array<string>(4).fill('$raw.$queryRawUnsafe')];
    const own = () => sent().filter((query) => !query.query.startsWith('$raw.'));
    const raw = () => sent().flatMap((query) => (query.query.startsWith('$raw.') ? [query.query] : []));
    await runInWorkspace(WORKSPACE, () => mergeSprintInto('paired', 'twin'));
    expect(own()).toEqual([
      // Those already in the twin keep their link (written once: `skipDuplicates`).
      { query: 'task.findMany', args: { where: { sprints: { some: { sprintId: 'paired' } } }, select: { id: true } } },
      { query: 'sprint.update', args: { where: { id: 'twin' }, data: { tasks: { createMany: { data: [{ taskId: 'task' }], skipDuplicates: true } } } } },
      { query: 'sprint.delete', args: { where: { id: 'paired' } } },
    ]);
    expect(raw()).toEqual(SAVED_FILTERS);
    counter.reset();
    fake.state.tasks = [];
    await runInWorkspace(WORKSPACE, () => mergeSprintInto('paired', 'twin'));
    expect(own().map((query) => query.query)).toEqual(['task.findMany', 'sprint.delete']);
    expect(raw()).toEqual(SAVED_FILTERS);
  });

  it('a board unlinked: the GitHub columns of the tasks and of their comments cleared as given', async () => {
    const tree = { projectId: { in: ['project'] } };
    await writeTasksGithubLinks(tree, { githubItemId: null, githubSnapshot: Prisma.DbNull });
    await forgetGithubComments({ task: { is: tree } });
    expect(sent()).toEqual([
      { query: 'task.updateMany', args: { where: tree, data: { githubItemId: null, githubSnapshot: Prisma.DbNull } } },
      { query: 'comment.updateMany', args: { where: { task: { is: tree } }, data: { githubCommentId: null, githubBody: null } } },
    ]);
  });
});
