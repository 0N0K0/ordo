import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteCommentWithGithub, deletePendingGithubComments, pendingGithubCommentDeletionsSummary } from '../src/services/github/comment-deletions';
import { syncComments, syncGithubProject } from '../src/services/github/sync';
import type { RemoteItem } from '../src/services/github/board';

// A task's comment deleted in Ordo is deleted on GitHub, never lost: its deletion is kept pending until GitHub has
// deleted it (or no longer has it), tried again first by every sync, and never copied back into Ordo meanwhile
// (`docs/business-rules/cross-cutting/github.md`, « Commentaires »).

/** Rows of the fake database, the calls to GitHub, and the jobs waiting for the commit. */
const fake = vi.hoisted(() => ({
  pending: [] as { githubCommentId: string; attempts: number; lastError: string | null; createdAt: Date }[],
  comments: [] as Record<string, unknown>[],
  calls: [] as string[],
  jobs: [] as (() => void)[],
  answer: (_operation: string, _id: string): Response | Error => new Response('{}'),
  /** Run when the comments of a task are read (a deletion committed right after). */
  onCommentsRead: () => {},
}));

/**
 * Fake delegate of the pending deletions (the only filters of the service: by id, or among ids).
 * @returns {object} Delegate.
 */
function pendingDelegate() {
  /**
   * Whether a row matches the filter of a query.
   * @param {{ githubCommentId: string }} row Row.
   * @param {{ githubCommentId?: string | { in: string[] } }} [where] Filter. Optional.
   * @returns {boolean} Matches.
   */
  const matches = (row: { githubCommentId: string }, where: { githubCommentId?: string | { in: string[] } } = {}) =>
    where.githubCommentId === undefined || (typeof where.githubCommentId === 'string' ? row.githubCommentId === where.githubCommentId : where.githubCommentId.in.includes(row.githubCommentId));
  return {
    findMany: async ({ where, orderBy }: { where?: { githubCommentId?: { in: string[] } }; orderBy?: { createdAt: 'asc' } }) =>
      fake.pending
        .filter((row) => matches(row, where))
        .sort((a, b) => (orderBy ? a.createdAt.getTime() - b.createdAt.getTime() : 0))
        .map((row) => ({ ...row })),
    create: async ({ data }: { data: { githubCommentId: string } }) => {
      if (fake.pending.some((row) => row.githubCommentId === data.githubCommentId)) throw new Error('unique');
      fake.pending.push({ githubCommentId: data.githubCommentId, attempts: 0, lastError: null, createdAt: new Date() });
    },
    updateMany: async ({ where, data }: { where: { githubCommentId: string }; data: { lastError: string } }) => {
      for (const row of fake.pending.filter((item) => matches(item, where))) Object.assign(row, { attempts: row.attempts + 1, lastError: data.lastError });
      return { count: 1 };
    },
    deleteMany: async ({ where }: { where: { githubCommentId: string } }) => {
      fake.pending = fake.pending.filter((row) => !matches(row, where));
      return { count: 1 };
    },
  };
}

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  inTransaction: (work: () => Promise<unknown>) => work(),
  afterCommit: (job: () => void) => void fake.jobs.push(job),
  prisma: new Proxy(
    {},
    {
      get: (_target, model) => {
        if (model === 'githubPendingCommentDeletion') return pendingDelegate();
        if (model === 'comment') {
          return {
            findMany: async () => {
              const read = [...fake.comments];
              fake.onCommentsRead();
              return read;
            },
            create: async ({ data }: { data: Record<string, unknown> }) => void fake.comments.push(data),
            update: async () => ({}),
            delete: async () => ({}),
          };
        }
        if (model === 'githubProjectLink') return { findUnique: async () => ({ id: 'link', projectId: 'project', githubProjectId: 'board' }), update: async () => ({}) };
        // The rules of the tasks: none.
        return { findMany: async () => [] };
      },
    },
  ),
}));

vi.mock('../src/services/core/comments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/core/comments')>()),
  deleteComment: async (id: string) => ({ id, githubCommentId: id === 'synced' ? 'gh-synced' : null }),
}));

vi.mock('../src/services/github/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/github/client')>()),
  githubToken: async () => 'token',
  currentGithubConnection: async () => ({ login: 'me' }),
}));

/** GitHub refusing a deletion (an error that does not stop the others). */
const refused = () => new Response('{}', { status: 500 });
/** GitHub no longer having the comment. */
const gone = () => new Response(JSON.stringify({ errors: [{ type: 'NOT_FOUND', message: 'Could not resolve to a node.' }] }));
/** GitHub deleting the comment. */
const deleted = () => new Response(JSON.stringify({ data: { deleteIssueComment: { clientMutationId: null } } }));

/**
 * Pending deletion of a GitHub comment, as the database holds it.
 * @param {string} githubCommentId GitHub comment.
 * @param {number} [age] Age in seconds (the oldest go first). Optional. Default = 0.
 * @returns {object} Row.
 */
const pendingRow = (githubCommentId: string, age = 0) => ({ githubCommentId, attempts: 0, lastError: null, createdAt: new Date(Date.now() - age * 1000) });

/**
 * An issue item read by a sync, with its comments.
 * @param {string[]} ids Its comments on GitHub.
 * @returns {RemoteItem} Item.
 */
const issueWith = (ids: string[]) =>
  ({ type: 'ISSUE', contentId: 'issue', comments: ids.map((id) => ({ id, body: `Texte ${id}`, author: 'other', createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z' })) }) as unknown as RemoteItem;

describe('deletion on GitHub of the comments deleted in Ordo', () => {
  beforeEach(() => {
    fake.pending = [];
    fake.comments = [];
    fake.calls = [];
    fake.jobs = [];
    fake.answer = () => deleted();
    fake.onCommentsRead = () => {};
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      const { query, variables } = JSON.parse(init.body) as { query: string; variables: { id?: string } };
      const operation = /(?:query|mutation) (\w+)/.exec(query)?.[1] ?? '';
      fake.calls.push(variables.id ? `${operation} ${variables.id}` : operation);
      const answer = fake.answer(operation, variables.id ?? '');
      if (answer instanceof Error) throw answer;
      return answer;
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('a synchronized comment deleted is kept pending with its deletion, then deleted on GitHub once committed', async () => {
    await deleteCommentWithGithub('synced');
    expect(fake.pending.map((row) => row.githubCommentId)).toEqual(['gh-synced']);
    expect(fake.calls).toEqual([]);
    fake.jobs.forEach((job) => job());
    await vi.waitFor(() => expect(fake.pending).toEqual([]));
    expect(fake.calls).toEqual(['OrdoDeleteComment gh-synced']);
  });

  it('a comment never synchronized leaves nothing pending and calls no GitHub', async () => {
    await deleteCommentWithGithub('local');
    expect(fake.pending).toEqual([]);
    expect(fake.jobs).toEqual([]);
  });

  it('a deletion GitHub refuses stays pending, counted, with its message', async () => {
    fake.answer = () => refused();
    await deleteCommentWithGithub('synced');
    fake.jobs.forEach((job) => job());
    await vi.waitFor(() => expect(fake.pending[0]?.attempts).toBe(1));
    expect(fake.pending[0]).toMatchObject({ githubCommentId: 'gh-synced', lastError: 'GitHub a répondu 500.' });
  });

  it('a refusal is tried again at every pass, never given up, and logged only when its message changes', async () => {
    fake.pending = [pendingRow('gh-1')];
    const warn = vi.mocked(console.warn);
    fake.answer = () => refused();
    await deletePendingGithubComments('token');
    await deletePendingGithubComments('token');
    expect(fake.calls).toEqual(['OrdoDeleteComment gh-1', 'OrdoDeleteComment gh-1']);
    expect(fake.pending[0].attempts).toBe(2);
    expect(warn).toHaveBeenCalledTimes(1);
    fake.answer = () => new Response(JSON.stringify({ errors: [{ type: 'FORBIDDEN', message: 'Resource not accessible.' }] }));
    await deletePendingGithubComments('token');
    expect(warn).toHaveBeenCalledTimes(2);
    expect(fake.pending[0]).toMatchObject({ attempts: 3, lastError: expect.stringContaining('Resource not accessible.') });
  });

  it('a comment GitHub no longer has counts as deleted', async () => {
    fake.pending = [pendingRow('gh-1')];
    fake.answer = () => gone();
    await deletePendingGithubComments('token');
    expect(fake.pending).toEqual([]);
  });

  it('GitHub out of reach stops the tries: the others wait, all kept', async () => {
    fake.pending = [pendingRow('gh-1', 2), pendingRow('gh-2', 1)];
    fake.answer = () => new Error('offline');
    await deletePendingGithubComments('token');
    expect(fake.calls).toEqual(['OrdoDeleteComment gh-1']);
    expect(fake.pending.map((row) => [row.githubCommentId, row.attempts])).toEqual([
      ['gh-1', 1],
      ['gh-2', 0],
    ]);
  });

  it('one refusal does not keep the others: each deleted one leaves the list', async () => {
    fake.pending = [pendingRow('gh-1', 2), pendingRow('gh-2', 1)];
    fake.answer = (_operation, id) => (id === 'gh-1' ? refused() : deleted());
    await deletePendingGithubComments('token');
    expect(fake.pending.map((row) => row.githubCommentId)).toEqual(['gh-1']);
  });

  it('a pending deletion stays without its task or comment (both deleted since): deleted on GitHub by its id alone', async () => {
    fake.pending = [pendingRow('gh-of-a-deleted-task')];
    await deletePendingGithubComments('token');
    expect(fake.calls).toEqual(['OrdoDeleteComment gh-of-a-deleted-task']);
    expect(fake.pending).toEqual([]);
  });

  it('a sync tries the pending deletions first, before it reads the board and its comments', async () => {
    fake.pending = [pendingRow('gh-1')];
    fake.answer = (operation) => (operation === 'OrdoDeleteComment' ? deleted() : refused());
    await expect(syncGithubProject('project')).rejects.toThrow('GitHub a répondu 500.');
    expect(fake.calls[0]).toBe('OrdoDeleteComment gh-1');
    expect(fake.calls.length).toBeGreaterThan(1);
    expect(fake.pending).toEqual([]);
  });

  it('a comment of the issue still pending deletion is never copied back into Ordo; the others are', async () => {
    fake.pending = [pendingRow('gh-deleted')];
    const changes = await syncComments('token', 'task', issueWith(['gh-deleted', 'gh-new']), 'me');
    expect(changes).toBe(1);
    expect(fake.comments.map((comment) => comment.githubCommentId)).toEqual(['gh-new']);
  });

  it('a comment deleted in Ordo while the sync reads the task is neither copied back nor written', async () => {
    fake.comments = [{ id: 'c1', taskId: 'task', body: 'Texte gh-1', githubCommentId: 'gh-1', githubBody: 'Texte gh-1', githubAuthor: 'other', updatedAt: new Date() }];
    // Its deletion committed right after the comments of the task are read.
    fake.onCommentsRead = () => {
      fake.comments = [];
      fake.pending = [pendingRow('gh-1')];
    };
    const changes = await syncComments('token', 'task', issueWith(['gh-1']), 'me');
    expect(changes).toBe(0);
    expect(fake.comments).toEqual([]);
    expect(fake.calls).toEqual([]);
  });

  it('the periodic pass tries the deletions itself: its syncs do not try them again', async () => {
    fake.pending = [pendingRow('gh-1')];
    fake.answer = () => refused();
    await expect(syncGithubProject('project', true)).rejects.toThrow('GitHub a répondu 500.');
    expect(fake.calls.some((call) => call.startsWith('OrdoDeleteComment'))).toBe(false);
  });

  it('the pending deletions are summed up for the settings: none gives null, the error is the oldest failed one', async () => {
    expect(await pendingGithubCommentDeletionsSummary()).toBeNull();
    fake.pending = [pendingRow('gh-new', 10), { ...pendingRow('gh-failed', 60), attempts: 3, lastError: 'GitHub a répondu 500.' }, pendingRow('gh-old', 120)];
    const oldest = fake.pending[2].createdAt;
    expect(await pendingGithubCommentDeletionsSummary()).toEqual({ count: 3, oldestAt: oldest, lastError: 'GitHub a répondu 500.', attempts: 3 });
    fake.pending = [pendingRow('gh-new')];
    expect(await pendingGithubCommentDeletionsSummary()).toEqual({ count: 1, oldestAt: fake.pending[0].createdAt, lastError: null, attempts: 0 });
  });
});
