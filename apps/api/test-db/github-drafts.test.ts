import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GITHUB_ISSUE_DRAFT_MESSAGE, GITHUB_SEND_REFUSALS, removedDraftFromBoardComment } from '@ordo/shared';
import { prisma } from '../src/db';
import { setIssueParent, type RemoteItem } from '../src/services/github/board';
import { sendTasksToGithub, syncGithubProject } from '../src/services/github/sync';
import { setDraft } from '../src/services/workspaces/drafts';
import { NOT_DRAFT } from '../src/services/core/drafts';
import { createTask, setTaskArchived, setTasksClosed } from '../src/services/tasks/tasks';
import { parisToday } from '../src/today';
import { projectFactory } from '../prisma/fixtures/factories';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { freshWorkspace } from './database';

// Drafts and GitHub (`docs/business-rules/cross-cutting/github.md`, « Brouillons »): with a repository, a draft task is a
// draft issue of the board and an active one an issue (its draft issue turned into one, the item kept); without, a draft
// is not on the board. GitHub is never called: the board is a fake kept in memory.

/** The fake board: its items, and the number of the next issue. */
const fake = vi.hoisted(() => ({ items: [] as RemoteItem[], next: 1 }));

vi.mock('../src/services/github/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/github/client')>()),
  githubToken: async () => 'token',
  currentGithubConnection: async () => ({ login: 'moi' }),
  // What the fake board throws for an item it no longer has.
  isGoneOnGithub: (error: unknown) => error instanceof Error && error.message === 'NOT_FOUND',
}));

vi.mock('../src/services/github/board', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/services/github/board')>();
  /**
   * An item of the fake board.
   * @param {string} itemId Item id.
   * @returns {RemoteItem} Item.
   */
  const itemOf = (itemId: string) => fake.items.find((item) => item.itemId === itemId)!;
  return {
    // Every other call: a write GitHub accepts without anything to keep in the fake (spied on).
    ...Object.fromEntries(Object.keys(original).map((key) => [key, vi.fn(async () => undefined)])),
    boardById: async () => ({ id: 'board', title: 'Tableau', url: 'https://github.com/users/moi/projects/1', fields: [], issueTypes: [] }),
    boardItems: async () => fake.items.map((item) => ({ ...item })),
    createItem: async (_token: string, input: { repositoryId: string | null; title: string; body: string }) => {
      const issue = Boolean(input.repositoryId);
      const number = issue ? fake.next++ : null;
      const item = remoteItem({ itemId: `item-${fake.items.length + 1}-${Date.now()}`, type: issue ? 'ISSUE' : 'DRAFT_ISSUE', title: input.title, body: input.body, number, repositoryId: input.repositoryId });
      fake.items.push(item);
      return { itemId: item.itemId, contentId: item.contentId, type: item.type, number: item.number, url: item.url };
    },
    convertDraftToIssue: async (_token: string, itemId: string, repositoryId: string) => {
      const item = itemOf(itemId);
      const number = fake.next++;
      Object.assign(item, { type: 'ISSUE', contentId: `issue-${number}`, number, url: `https://github.com/moi/depot/issues/${number}`, closed: false, repositoryId });
      return { contentId: item.contentId, number, url: item.url! };
    },
    deleteItem: async (_token: string, _board: string, itemId: string) => {
      if (!fake.items.some((item) => item.itemId === itemId)) throw new Error('NOT_FOUND');
      fake.items = fake.items.filter((item) => item.itemId !== itemId);
    },
    setItemArchived: async (_token: string, _board: string, itemId: string, archived: boolean) => void (itemOf(itemId).archived = archived),
    updateContent: async (_token: string, _type: string, contentId: string, changes: { title?: string; body?: string; closed?: RemoteItem['closeReason'] | false }) => {
      const item = fake.items.find((entry) => entry.contentId === contentId);
      if (!item) return;
      if (changes.title !== undefined) item.title = changes.title;
      if (changes.body !== undefined) item.body = changes.body;
      if (changes.closed !== undefined) Object.assign(item, { closed: changes.closed !== false, closeReason: changes.closed || null });
    },
  };
});

/**
 * An item of the board, as GitHub gives it.
 * @param {Partial<RemoteItem> & Pick<RemoteItem, 'itemId' | 'type' | 'title'>} given Its values.
 * @returns {RemoteItem} Item.
 */
function remoteItem(given: Partial<RemoteItem> & Pick<RemoteItem, 'itemId' | 'type' | 'title'>): RemoteItem {
  const issue = given.type === 'ISSUE';
  return {
    contentId: `content-${given.itemId}`,
    number: null,
    url: issue && given.number ? `https://github.com/moi/depot/issues/${given.number}` : null,
    body: '',
    closed: issue ? false : null,
    archived: false,
    closeReason: null,
    assignees: [],
    labels: [],
    repositoryId: null,
    parentId: null,
    issueTypeId: null,
    milestone: null,
    blockedBy: [],
    relatesTo: [],
    comments: [],
    updatedAt: '2026-01-01T00:00:00Z',
    contentUpdatedAt: '2026-01-01T00:00:00Z',
    fields: {},
    ...given,
  };
}

let workspace: WorkspaceScope;

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/**
 * A project linked to the fake board.
 * @param {boolean} withRepository New tasks become issues of a repository (else drafts).
 * @returns {Promise<string>} Project id.
 */
async function linkedProject(withRepository: boolean): Promise<string> {
  const project = await projectFactory.create({ label: 'Projet lié' });
  await prisma.githubProjectLink.create({
    data: {
      projectId: project.id,
      githubProjectId: 'board',
      url: 'https://github.com/users/moi/projects/1',
      label: 'Tableau',
      syncAssignees: false,
      syncLabels: false,
      ...(withRepository && { repositoryId: 'repo', repositoryName: 'moi/depot' }),
    },
  });
  return project.id;
}

/**
 * GitHub columns and state of a task.
 * @param {string} id Task.
 * @returns {Promise<object>} Its state.
 */
const stateOf = (id: string) =>
  prisma.task.findUniqueOrThrow({ where: { id }, select: { draft: true, archivedAt: true, closedAt: true, githubItemId: true, githubContentType: true, githubContentId: true, githubNumber: true } });

/**
 * Synchronizes the project, no task failing.
 * @param {string} projectId Linked project.
 * @returns {Promise<Awaited<ReturnType<typeof syncGithubProject>>>} Summary.
 */
async function synced(projectId: string): Promise<Awaited<ReturnType<typeof syncGithubProject>>> {
  const summary = await syncGithubProject(projectId);
  expect(summary.failed).toBe(0);
  return summary;
}

beforeEach(async () => {
  workspace = await freshWorkspace();
  fake.items = [];
  fake.next = 1;
  vi.clearAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('brouillons et tableau GitHub avec dépôt', () => {
  it('sends a draft as a draft issue, turns it into an issue once active (same item), and refuses a draft again', async () => {
    await inWorkspace(async () => {
      const projectId = await linkedProject(true);
      const task = await createTask({ label: 'Préparer', projectId }, true);
      await synced(projectId);
      expect(fake.items).toMatchObject([{ type: 'DRAFT_ISSUE', title: 'Préparer' }]);
      const itemId = fake.items[0].itemId;
      expect(await stateOf(task.id)).toMatchObject({ draft: true, githubItemId: itemId, githubContentType: 'DRAFT_ISSUE' });

      await setTasksClosed([task.id], true);
      await setDraft('TASK', [task.id], false);
      await synced(projectId);
      expect(fake.items).toHaveLength(1);
      // Done in Ordo: the new issue is closed as done, the task not reopened.
      expect(fake.items[0]).toMatchObject({ itemId, type: 'ISSUE', number: 1, closed: true, closeReason: 'COMPLETED' });
      expect((await stateOf(task.id)).closedAt).not.toBeNull();
      expect(await stateOf(task.id)).toMatchObject({ githubItemId: itemId, githubContentType: 'ISSUE', githubContentId: 'issue-1', githubNumber: 1 });
      expect((await stateOf(task.id)).draft).toBe(false);
      // Synchronized again: nothing new, nothing reopened.
      await synced(projectId);
      expect(fake.items).toHaveLength(1);
      expect((await stateOf(task.id)).closedAt).not.toBeNull();
      expect(fake.items[0].closed).toBe(true);

      await expect(setDraft('TASK', [task.id], true)).rejects.toThrow(GITHUB_ISSUE_DRAFT_MESSAGE);
    });
  });

  it('refuses to make a draft of a parent whose sub-task is an issue', async () => {
    await inWorkspace(async () => {
      const projectId = await linkedProject(true);
      const parent = await createTask({ label: 'Parent', projectId });
      await createTask({ label: 'Enfant', parentId: parent.id });
      await prisma.task.updateMany({ where: { label: 'Enfant' }, data: { githubContentType: 'ISSUE', githubContentId: 'issue-9' } });
      await expect(setDraft('TASK', [parent.id], true)).rejects.toThrow(GITHUB_ISSUE_DRAFT_MESSAGE);
      expect((await stateOf(parent.id)).draft).toBe(false);
    });
  });

  it('takes a draft issue made on GitHub as a draft task, made active once GitHub turns it into an issue', async () => {
    await inWorkspace(async () => {
      const projectId = await linkedProject(true);
      fake.items.push(remoteItem({ itemId: 'gh-draft', type: 'DRAFT_ISSUE', title: 'Idée' }));
      await synced(projectId);
      const task = await prisma.task.findFirstOrThrow({ where: { label: 'Idée' } });
      expect(task.draft).toBe(true);

      Object.assign(fake.items[0], { type: 'ISSUE', contentId: 'issue-gh', number: 7, url: 'https://github.com/moi/depot/issues/7', closed: false, repositoryId: 'repo' });
      await synced(projectId);
      expect(await stateOf(task.id)).toMatchObject({ githubContentType: 'ISSUE', githubContentId: 'issue-gh' });
      expect((await stateOf(task.id)).draft).toBe(false);
    });
  });

  it('turns into issues in one pass a parent made active and its sub-tasks made drafts along with it, the parent sent', async () => {
    await inWorkspace(async () => {
      const projectId = await linkedProject(true);
      const parent = await createTask({ label: 'Parent', projectId });
      const child = await createTask({ label: 'Enfant', parentId: parent.id });
      await setDraft('TASK', [parent.id], true);
      await synced(projectId);
      expect(fake.items.map((item) => item.type)).toEqual(['DRAFT_ISSUE', 'DRAFT_ISSUE']);
      const parentSpy = vi.mocked(setIssueParent);
      await setDraft('TASK', [parent.id], false);
      await synced(projectId);
      expect(fake.items.map((item) => item.type)).toEqual(['ISSUE', 'ISSUE']);
      expect((await stateOf(child.id)).githubContentType).toBe('ISSUE');
      const parentIssue = (await stateOf(parent.id)).githubContentId;
      expect(parentSpy.mock.calls.some((call) => call.includes(parentIssue))).toBe(true);
    });
  });

  it('turns into an issue an active task linked to a draft issue', async () => {
    await inWorkspace(async () => {
      const projectId = await linkedProject(true);
      fake.items.push(remoteItem({ itemId: 'gh-draft', type: 'DRAFT_ISSUE', title: 'Ancienne' }));
      await synced(projectId);
      const task = await prisma.task.findFirstOrThrow({ where: { label: 'Ancienne' } });
      // Active and linked to a draft issue (taken from GitHub before drafts were mirrored).
      await prisma.task.update({ where: { id: task.id }, data: { ...NOT_DRAFT } });
      await synced(projectId);
      expect(fake.items).toMatchObject([{ itemId: 'gh-draft', type: 'ISSUE' }]);
    });
  });

  it('makes active a sub-task turned into an issue on GitHub under a draft, with its parents that are drafts, their items turned into issues in the same pass', async () => {
    await inWorkspace(async () => {
      const projectId = await linkedProject(true);
      const grand = await createTask({ label: 'Grand-parent', projectId }, true);
      const parent = await createTask({ label: 'Parent', parentId: grand.id }, true);
      await setDraft('TASK', [parent.id], true);
      const child = await createTask({ label: 'Enfant', parentId: parent.id }, true);
      await synced(projectId);
      const item = fake.items.find((entry) => entry.title === 'Enfant')!;
      Object.assign(item, { type: 'ISSUE', contentId: 'issue-child', number: 3, url: 'https://github.com/moi/depot/issues/3', closed: false, repositoryId: 'repo' });
      await synced(projectId);
      for (const id of [child.id, parent.id, grand.id]) expect(await stateOf(id)).toMatchObject({ ...NOT_DRAFT, githubContentType: 'ISSUE' });
      expect(fake.items.map((entry) => entry.type)).toEqual(['ISSUE', 'ISSUE', 'ISSUE']);
    });
  });

  it('archives along with its archived parent a draft turned into an issue on GitHub', async () => {
    await inWorkspace(async () => {
      const projectId = await linkedProject(true);
      const parent = await createTask({ label: 'Parent', projectId });
      const child = await createTask({ label: 'Enfant', parentId: parent.id }, true);
      await synced(projectId);
      await setTaskArchived(parent.id, true);
      await synced(projectId);
      const item = fake.items.find((entry) => entry.title === 'Enfant')!;
      Object.assign(item, { type: 'ISSUE', contentId: 'issue-child', number: 3, url: 'https://github.com/moi/depot/issues/3', closed: false, repositoryId: 'repo' });
      await synced(projectId);
      expect(await prisma.task.findUniqueOrThrow({ where: { id: child.id } })).toMatchObject({ ...NOT_DRAFT, archivedByCascade: true });
      expect((await stateOf(child.id)).archivedAt).not.toBeNull();
      // The parent of its issue sent to GitHub (the fake keeps no parent of its own).
      item.parentId = (await stateOf(parent.id)).githubContentId;
      // The board as Ordo: its item archived too.
      await synced(projectId);
      expect(fake.items.find((entry) => entry.title === 'Enfant')!.archived).toBe(true);
      // Restored with its parent.
      await setTaskArchived(parent.id, false);
      expect((await stateOf(child.id)).archivedAt).toBeNull();
    });
  });

  it('restores an issue taken out of the archive on GitHub under a draft parent: the parent made active first', async () => {
    await inWorkspace(async () => {
      const projectId = await linkedProject(true);
      const parent = await createTask({ label: 'Parent', projectId });
      const child = await createTask({ label: 'Enfant', parentId: parent.id });
      await synced(projectId);
      await setTaskArchived(child.id, true);
      await synced(projectId);
      // The parent made a draft while the issue is archived (the issue is not made a draft with it).
      await prisma.task.update({ where: { id: parent.id }, data: { draft: true } });
      const item = fake.items.find((entry) => entry.title === 'Enfant')!;
      item.parentId = (await stateOf(parent.id)).githubContentId;
      Object.assign(item, { archived: false, updatedAt: '2030-01-01T00:00:00Z' });
      await synced(projectId);
      expect(await stateOf(child.id)).toMatchObject({ ...NOT_DRAFT, archivedAt: null });
      expect((await stateOf(parent.id)).draft).toBe(false);
    });
  });

  it('keeps a draft whose draft issue was deleted on GitHub: not archived, off the board, with a comment', async () => {
    await inWorkspace(async () => {
      const projectId = await linkedProject(true);
      const task = await createTask({ label: 'Préparer', projectId }, true);
      await synced(projectId);
      fake.items = [];
      const summary = await synced(projectId);
      expect(summary.unlinked).toBe(1);
      expect(await stateOf(task.id)).toMatchObject({ draft: true, archivedAt: null, githubItemId: null, githubContentType: 'REMOVED' });
      expect(await prisma.comment.findMany({ where: { taskId: task.id }, select: { body: true } })).toEqual([{ body: removedDraftFromBoardComment(parisToday()) }]);
    });
  });

  it('does not archive a draft whose item is archived on GitHub: the item is taken out of the archive', async () => {
    await inWorkspace(async () => {
      const projectId = await linkedProject(true);
      const task = await createTask({ label: 'Préparer', projectId }, true);
      await synced(projectId);
      Object.assign(fake.items[0], { archived: true, updatedAt: '2030-01-01T00:00:00Z' });
      await synced(projectId);
      expect(await stateOf(task.id)).toMatchObject({ draft: true, archivedAt: null });
      await synced(projectId);
      expect(fake.items[0].archived).toBe(false);
    });
  });
});

describe('brouillons et tableau GitHub sans dépôt', () => {
  it('keeps a draft off the board, sends it once active, removes its draft issue when it is a draft again', async () => {
    await inWorkspace(async () => {
      const projectId = await linkedProject(false);
      const task = await createTask({ label: 'Préparer', projectId }, true);
      await synced(projectId);
      expect(fake.items).toEqual([]);

      await setDraft('TASK', [task.id], false);
      await synced(projectId);
      expect(fake.items).toMatchObject([{ type: 'DRAFT_ISSUE', title: 'Préparer' }]);

      await setDraft('TASK', [task.id], true);
      await synced(projectId);
      expect(fake.items).toEqual([]);
      expect(await stateOf(task.id)).toMatchObject({ draft: true, archivedAt: null, githubItemId: null, githubContentType: 'DRAFT_ISSUE' });

      await setDraft('TASK', [task.id], false);
      await synced(projectId);
      expect(fake.items).toHaveLength(1);
      expect((await stateOf(task.id)).githubItemId).toBe(fake.items[0].itemId);
    });
  });

  it('refuses to send a draft on request, and takes a draft issue deleted on GitHub as off the board', async () => {
    await inWorkspace(async () => {
      const projectId = await linkedProject(false);
      const task = await createTask({ label: 'Préparer', projectId });
      await synced(projectId);
      await setDraft('TASK', [task.id], true);
      // Deleted on GitHub before the sync removes it: off the board all the same, back once active.
      fake.items = [];
      await synced(projectId);
      expect(await stateOf(task.id)).toMatchObject({ draft: true, githubItemId: null, githubContentType: 'DRAFT_ISSUE' });
      expect(await sendTasksToGithub([task.id])).toEqual({ sent: 0, errors: [GITHUB_SEND_REFUSALS.draft] });
      await setDraft('TASK', [task.id], false);
      await synced(projectId);
      expect(fake.items).toHaveLength(1);
    });
  });

  it('keeps a draft issue made on GitHub an active task', async () => {
    await inWorkspace(async () => {
      const projectId = await linkedProject(false);
      fake.items.push(remoteItem({ itemId: 'gh-draft', type: 'DRAFT_ISSUE', title: 'Idée' }));
      await synced(projectId);
      expect((await prisma.task.findFirstOrThrow({ where: { label: 'Idée' } })).draft).toBe(false);
      expect(fake.items).toHaveLength(1);
    });
  });
});
