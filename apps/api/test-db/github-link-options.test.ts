import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { LINK_OPTIONS, linkOptions, writeLinkOptions } from '../src/services/github/link-options';
import { unlinkGithubProject } from '../src/services/github/links-admin';
import { taskPriorities, taskStatuses, taskTypes } from '../src/services/tasks/task-labels';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { projectFactory } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';

// The correspondences of a GitHub link are rows with foreign keys (`docs/data-model.md`): they go with their link and
// with their Ordo status, priority or type, and are read in the order of the Ordo list.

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
});
