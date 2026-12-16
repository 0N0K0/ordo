import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { bulkUpdateTasks, duplicateTask, updateTask } from '../src/services/tasks/tasks';
import { createSprint, mergeSprintInto } from '../src/services/tasks/sprints';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { projectFactory, taskFactory } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';

// The links of the activities are rows of tables of their own (`TaskSprint`…, `docs/data-model.md`): a link already
// there is kept, never written twice (the pair is their key), whether a list replaces them, a bulk change adds one a
// task has already, two sprints are merged or a task is copied.

let workspace: WorkspaceScope;

beforeEach(async () => {
  workspace = await freshWorkspace();
});

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/**
 * Sprints of a task, by their label.
 * @param {string} taskId Task.
 * @returns {Promise<string[]>} Labels, sorted.
 */
const sprintsOf = async (taskId: string): Promise<string[]> =>
  (await prisma.taskSprint.findMany({ where: { taskId }, select: { sprint: { select: { label: true } } } })).map((link) => link.sprint.label).sort();

describe('liens des sprints', () => {
  it('replaces the sprints of a task keeping one, adds in bulk one a task has already, merges two sprints a task is in', async () => {
    await inWorkspace(async () => {
      const project = await projectFactory.create({ label: 'Site' });
      /**
       * A sprint of the project.
       * @param {string} label Label.
       * @param {string} day First day.
       * @returns {Promise<string>} Its id.
       */
      const sprint = async (label: string, day: string) => (await createSprint(project.id, { label, startDate: day, endDate: day })).id;
      const [a, b, c] = [await sprint('A', '2026-11-02'), await sprint('B', '2026-11-09'), await sprint('C', '2026-11-16')];
      const task = await taskFactory.create({ label: 'Tâche', projectId: project.id, sprintIds: [a, b] });
      const other = await taskFactory.create({ label: 'Autre', projectId: project.id, sprintIds: [] });

      await updateTask(task.id, { sprintIds: [b, c] });
      expect(await sprintsOf(task.id)).toEqual(['B', 'C']);

      await bulkUpdateTasks([task.id, other.id], { addSprintIds: [b], removeSprintIds: [] });
      expect(await sprintsOf(task.id)).toEqual(['B', 'C']);
      expect(await sprintsOf(other.id)).toEqual(['B']);

      await mergeSprintInto(c, b);
      expect(await sprintsOf(task.id)).toEqual(['B']);
    });
  });

  it('copies a task with its sprints and documents of its project', async () => {
    await inWorkspace(async () => {
      const project = await projectFactory.create({ label: 'Site' });
      const sprintId = (await createSprint(project.id, { label: 'A', startDate: '2026-11-02', endDate: '2026-11-13' })).id;
      const resource = await prisma.projectResource.create({ data: { projectId: project.id, kind: 'LINK', label: 'Maquette', url: 'https://example.org', position: 0 } });
      const task = await taskFactory.create({ label: 'Tâche', projectId: project.id, sprintIds: [sprintId], projectResourceIds: [resource.id] });
      const copy = await duplicateTask(task.id, false);
      expect(await sprintsOf(copy.id)).toEqual(['A']);
      expect(await prisma.taskProjectResource.findMany({ where: { taskId: copy.id }, select: { resourceId: true, workspaceId: true } })).toEqual([{ resourceId: resource.id, workspaceId: workspace.id }]);
    });
  });
});
