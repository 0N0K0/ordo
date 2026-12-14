import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/db';
import { LINK_OPTIONS, linkOptions, optionCorrespondences, writeLinkOptions } from '../src/services/github/link-options';
import { saveGithubLink, unlinkGithubProject, updateGithubLink } from '../src/services/github/links-admin';
import { taskPriorities, taskStatuses, taskTypes } from '../src/services/tasks/task-labels';
import { setArchived } from '../src/services/workspaces/archive';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { projectFactory, workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';

// The correspondences of a GitHub link are rows with foreign keys (`docs/data-model.md`): they go with their link and
// with their Ordo status, priority or type, and are read in the order of the Ordo list.

// The board read on GitHub: told, not reached; its status field offers two options.
vi.mock('../src/services/github/board', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/github/board')>()),
  resolveBoard: async () => ({
    id: 'board-of-the-test',
    url: 'https://github.com/orgs/a/projects/1',
    title: 'Tableau',
    fields: [{ id: 'status', name: 'Status', dataType: 'SINGLE_SELECT', options: [{ id: 'opt-todo', name: 'Todo' }, { id: 'opt-done', name: 'Done' }], iterations: [] }],
    issueTypes: [],
  }),
}));
vi.mock('../src/services/github/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('../src/services/github/client')>()), githubToken: async () => 'token' }));

// The write of the correspondences made to fail once written, when asked: the link written with it must not stay.
const failing = vi.hoisted(() => ({ on: false }));
vi.mock('../src/services/github/link-options', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/github/link-options')>();
  return {
    ...actual,
    /**
     * The real write of the correspondences, then a failure when asked.
     * @param {Parameters<typeof actual.writeLinkOptions>} args Its arguments.
     * @returns {Promise<void>} Once written (or failed).
     */
    writeLinkOptions: async (...args: Parameters<typeof actual.writeLinkOptions>): Promise<void> => {
      await actual.writeLinkOptions(...args);
      if (failing.on) throw new Error('Écriture des correspondances en échec.');
    },
  };
});

let workspace: WorkspaceScope;
let projectId: string;
let linkId: string;
let ids: { todo: string; done: string; high: string; bug: string };

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/**
 * Correspondences of the link of the test, as read.
 * @returns {Promise<object>} Correspondences.
 */
const stored = () => inWorkspace(async () => linkOptions(await prisma.githubProjectLink.findUniqueOrThrow({ where: { id: linkId }, select: LINK_OPTIONS })));

beforeEach(async () => {
  failing.on = false;
  workspace = await freshWorkspace();
  ({ projectId, linkId, ids } = await inWorkspace(async () => {
    const stamp = Date.now();
    const project = await projectFactory.create({ label: 'Site' });
    const todo = await taskStatuses.create({ label: `À faire ${stamp}`, color: '#228be6' });
    const done = await taskStatuses.create({ label: `Fait ${stamp}`, color: '#40c057' });
    const high = await taskPriorities.create({ label: `Haute ${stamp}`, color: '#fa5252' });
    const bug = await taskTypes.create({ label: `Bogue ${stamp}`, color: '#fa5252' });
    // No service links a board without GitHub: the link written past it, its correspondences by their service.
    const link = await prisma.githubProjectLink.create({ data: { projectId: project.id, githubProjectId: `board-${stamp}`, url: 'https://github.com/orgs/a/projects/1', label: 'Tableau' } });
    // The later status first in the map: read back in the order of the list of statuses.
    await writeLinkOptions(link.id, {
      statusOptions: { [done.id]: 'opt-done', [todo.id]: 'opt-todo', missing: 'opt-todo' },
      priorityOptions: { [high.id]: 'opt-high' },
      typeOptions: { [bug.id]: 'type-bug' },
    });
    return { projectId: project.id, linkId: link.id, ids: { todo: todo.id, done: done.id, high: high.id, bug: bug.id } };
  }));
});

describe('correspondances d’une liaison GitHub', () => {
  it('keeps the existing Ordo values only, read in the order of their list', async () => {
    const options = await stored();
    expect(Object.entries(options.statusOptions)).toEqual([
      [ids.todo, 'opt-todo'],
      [ids.done, 'opt-done'],
    ]);
    expect(options.priorityOptions).toEqual({ [ids.high]: 'opt-high' });
    expect(options.typeOptions).toEqual({ [ids.bug]: 'type-bug' });
  });

  it('replaces only the correspondences given', async () => {
    await inWorkspace(() => writeLinkOptions(linkId, { statusOptions: { [ids.todo]: 'opt-done' } }));
    expect(await stored()).toEqual({ statusOptions: { [ids.todo]: 'opt-done' }, priorityOptions: { [ids.high]: 'opt-high' }, typeOptions: { [ids.bug]: 'type-bug' } });
  });

  it('loses the Ordo value deleted, the others stay', async () => {
    await inWorkspace(async () => {
      await taskStatuses.remove(ids.done);
      await taskPriorities.remove(ids.high);
      await taskTypes.remove(ids.bug);
    });
    expect(await stored()).toEqual({ statusOptions: { [ids.todo]: 'opt-todo' }, priorityOptions: {}, typeOptions: {} });
  });

  it('goes with its link', async () => {
    await inWorkspace(() => unlinkGithubProject(projectId));
    const left = await inWorkspace(() =>
      Promise.all([prisma.githubStatusOption.count({ where: { linkId } }), prisma.githubPriorityOption.count({ where: { linkId } }), prisma.githubTypeOption.count({ where: { linkId } })]),
    );
    expect(left).toEqual([0, 0, 0]);
  });

  it('leaves aside a value of another workspace', async () => {
    const other = await workspaceOf('PERSO', 'Maison');
    const elsewhere = await runInWorkspace({ id: other.id, kind: other.kind }, () => taskStatuses.create({ label: `Ailleurs ${Date.now()}`, color: '#fab005' }));
    await inWorkspace(() => writeLinkOptions(linkId, { statusOptions: { [ids.todo]: 'opt-todo', [elsewhere.id]: 'opt-done' } }));
    expect((await stored()).statusOptions).toEqual({ [ids.todo]: 'opt-todo' });
  });

  it('lets two writes of one correspondence at once both pass, the last one winning', async () => {
    const first = { [ids.todo]: 'opt-todo' };
    const second = { [ids.todo]: 'opt-done', [ids.done]: 'opt-done' };
    await inWorkspace(() =>
      Promise.all([updateGithubLink(projectId, { statusFieldId: 'status', statusOptions: first }), updateGithubLink(projectId, { statusFieldId: 'status', statusOptions: second })]),
    );
    expect([first, second]).toContainEqual((await stored()).statusOptions);
  });

  it('writes nothing of the link when its correspondences fail', async () => {
    failing.on = true;
    await expect(inWorkspace(() => updateGithubLink(projectId, { statusFieldId: 'status', statusOptions: { [ids.done]: 'opt-done' } }))).rejects.toThrow(/en échec/);
    const link = await inWorkspace(() => prisma.githubProjectLink.findUniqueOrThrow({ where: { id: linkId }, select: { statusFieldId: true } }));
    expect(link.statusFieldId).toBeNull();
    expect((await stored()).statusOptions).toEqual({ [ids.todo]: 'opt-todo', [ids.done]: 'opt-done' });
  });

  it('pulls a shared option back as its first status not archived, as its first archived one when all are', async () => {
    await inWorkspace(() => writeLinkOptions(linkId, { statusOptions: { [ids.todo]: 'opt-todo', [ids.done]: 'opt-todo' } }));
    /**
     * Ordo status a sync reads the shared option as.
     * @returns {Promise<string | undefined>} Status.
     */
    const pulled = () =>
      inWorkspace(async () => optionCorrespondences(await prisma.githubProjectLink.findUniqueOrThrow({ where: { id: linkId }, select: { ...LINK_OPTIONS, typeSource: true } })).optionStatus.get('opt-todo'));
    expect(await pulled()).toBe(ids.todo);
    await inWorkspace(() => setArchived('TASK_STATUS', [ids.todo], true));
    expect(await pulled()).toBe(ids.done);
    await inWorkspace(() => setArchived('TASK_STATUS', [ids.done], true));
    expect(await pulled()).toBe(ids.todo);
  });

  it('lets two first saves of a project without link at once both pass, the second changing the link the first created', async () => {
    const { other, input } = await inWorkspace(async () => ({
      other: await projectFactory.create({ label: 'Autre site' }),
      input: {
        url: 'https://github.com/orgs/a/projects/1',
        statusFieldId: 'status',
        priorityFieldId: null,
        iterationFieldId: null,
        startFieldId: null,
        endFieldId: null,
        effortFieldId: null,
        deadlineFieldId: null,
        timeSpentFieldId: null,
        typeSource: null,
        typeFieldId: null,
        priorityOptions: {},
        typeOptions: {},
        syncAssignees: true,
        syncLabels: true,
        repositoryName: null,
        pushExisting: false,
        enabled: true,
        writeIterations: false,
      },
    }));
    // The board of the mock is that of the link of the test: unlinked first, so the other project may take it.
    await inWorkspace(() => unlinkGithubProject(projectId));
    const first = { [ids.todo]: 'opt-todo' };
    const second = { [ids.todo]: 'opt-done' };
    const saved = await inWorkspace(() =>
      Promise.all([saveGithubLink(other.id, { ...input, statusOptions: first }), saveGithubLink(other.id, { ...input, statusOptions: second })]),
    );
    expect(saved[0].id).toBe(saved[1].id);
    const links = await inWorkspace(() => prisma.githubProjectLink.findMany({ where: { projectId: other.id }, select: { ...LINK_OPTIONS, id: true } }));
    expect(links).toHaveLength(1);
    expect([first, second]).toContainEqual(linkOptions(links[0]!).statusOptions);
  });
});
