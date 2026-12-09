import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LABEL_COLOR } from '@ordo/shared';
import { prisma } from '../src/db';
import { patchRoutine } from '../src/services/routines/routines';
import { taskPriorities } from '../src/services/tasks/task-labels';
import { moveTask, updateTask } from '../src/services/tasks/tasks';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, routineFactory, rule, taskFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// A value of a sub-task or a sub-routine equal to its parent's is inherited (`docs/business-rules/activities/tasks.md`,
// « Héritage »): at the save of the sub-item and at that of its parent, empty equal to empty.

let workspace: WorkspaceScope;

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/**
 * Inherited list of a task.
 * @param {string} id Task.
 * @returns {Promise<string[]>} Fields.
 */
const taskInherits = async (id: string) => (await inWorkspace(() => prisma.task.findUniqueOrThrow({ where: { id } }))).inheritedFields;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

describe('valeur égale à celle du parent', () => {
  it('a sub-task created with its parent’s values inherits them', async () => {
    const high = await inWorkspace(() => taskPriorities.create({ label: 'Haute', color: DEFAULT_LABEL_COLOR }));
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Salon', priorityId: high.id, deadline: '2026-11-20' }));
    const child = await inWorkspace(() => taskFactory.create({ label: 'Stand', parentId: parent.id, priorityId: high.id, deadline: '2026-11-20', inheritedFields: [] }));
    expect(await taskInherits(child.id)).toEqual(expect.arrayContaining(['PRIORITY', 'DEADLINE']));
  });

  it('a parent changed to its sub-task’s value: the sub-task inherits it', async () => {
    const [high, low] = await inWorkspace(() => Promise.all([taskPriorities.create({ label: 'Haute', color: DEFAULT_LABEL_COLOR }), taskPriorities.create({ label: 'Basse', color: DEFAULT_LABEL_COLOR })]));
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Salon', priorityId: high.id }));
    const child = await inWorkspace(() => taskFactory.create({ label: 'Stand', parentId: parent.id, priorityId: low.id, inheritedFields: [] }));
    expect(await taskInherits(child.id)).not.toContain('PRIORITY');
    await inWorkspace(() => updateTask(parent.id, { priorityId: low.id }));
    expect(await taskInherits(child.id)).toContain('PRIORITY');
  });

  it('a task put under a parent with the same value inherits it', async () => {
    const high = await inWorkspace(() => taskPriorities.create({ label: 'Haute', color: DEFAULT_LABEL_COLOR }));
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Salon', priorityId: high.id }));
    const task = await inWorkspace(() => taskFactory.create({ label: 'Stand', priorityId: high.id }));
    await inWorkspace(() => moveTask(task.id, null, parent.id));
    expect(await taskInherits(task.id)).toContain('PRIORITY');
  });

  it('a field emptied while its parent has none is inherited', async () => {
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Salon' }));
    const child = await inWorkspace(() => taskFactory.create({ label: 'Stand', parentId: parent.id, location: 'Paris', inheritedFields: [] }));
    expect(await taskInherits(child.id)).not.toContain('LOCATION');
    await inWorkspace(() => updateTask(child.id, { clear: ['LOCATION'] }));
    expect(await taskInherits(child.id)).toContain('LOCATION');
  });

  it('a sub-routine given its parent’s place inherits it; its repetition only when all of it is the same', async () => {
    const parent = await inWorkspace(() => routineFactory.create({ label: 'Jardin', startDate: '2026-11-02', recurrence: rule({ frequency: 'DAILY' }), location: 'Potager' }));
    const child = await inWorkspace(() => routineFactory.create({ label: 'Arroser', parentId: parent.id, startDate: '2026-11-02', recurrence: rule({ frequency: 'WEEKLY' }), inheritedFields: [] }));
    await inWorkspace(() => patchRoutine(child.id, { location: 'Potager' }));
    const inherits = async () => (await inWorkspace(() => prisma.routine.findUniqueOrThrow({ where: { id: child.id } }))).inheritedFields;
    expect(await inherits()).toContain('LOCATION');
    expect(await inherits()).not.toContain('RECURRENCE');
  });

  it('a sub-routine’s own exception identical to its parent’s on the same day is left out', async () => {
    const parent = await inWorkspace(() => routineFactory.create({ label: 'Jardin', startDate: '2026-11-02', recurrence: rule({ frequency: 'DAILY' }) }));
    const child = await inWorkspace(() => routineFactory.create({ label: 'Arroser', parentId: parent.id, startDate: '2026-11-02', recurrence: rule({ frequency: 'DAILY' }) }));
    const day = { date: '2026-11-10', kind: 'NONE' };
    await inWorkspace(async () => {
      await prisma.routine.update({ where: { id: parent.id }, data: { exceptions: [day] } });
      await prisma.routine.update({ where: { id: child.id }, data: { exceptions: [day, { date: '2026-11-11', kind: 'NONE' }] } });
    });
    // The parent saved: its sub-routine settled with it.
    await inWorkspace(() => patchRoutine(parent.id, { location: 'Potager' }));
    const saved = await inWorkspace(() => prisma.routine.findUniqueOrThrow({ where: { id: child.id } }));
    expect(saved.inheritedFields).toContain('EXCEPTIONS');
    expect(saved.exceptions).toEqual([{ date: '2026-11-11', kind: 'NONE' }]);
  });

  it('a sub-routine with a repetition of its own keeps its exceptions its own, even the same as its parent’s', async () => {
    const parent = await inWorkspace(() => routineFactory.create({ label: 'Jardin', startDate: '2026-11-02', recurrence: rule({ frequency: 'DAILY' }) }));
    const child = await inWorkspace(() => routineFactory.create({ label: 'Arroser', parentId: parent.id, startDate: '2026-11-02', recurrence: rule({ frequency: 'WEEKLY' }), inheritedFields: [] }));
    const day = { date: '2026-11-10', kind: 'NONE' };
    await inWorkspace(async () => {
      await prisma.routine.update({ where: { id: parent.id }, data: { exceptions: [day] } });
      await prisma.routine.update({ where: { id: child.id }, data: { exceptions: [day] } });
    });
    await inWorkspace(() => patchRoutine(child.id, { location: 'Potager' }));
    const saved = await inWorkspace(() => prisma.routine.findUniqueOrThrow({ where: { id: child.id } }));
    expect(saved.inheritedFields).not.toContain('EXCEPTIONS');
    expect(saved.exceptions).toEqual([day]);
  });

  it('a sub-task’s « Horaires » with its parent’s cases and exceptions are inherited', async () => {
    const hours = { cases: [{ rule: null, ranges: [{ start: '09:00', end: '12:00' }] }], exceptions: [{ date: '2026-11-10', kind: 'NONE' }] };
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Salon' }));
    const child = await inWorkspace(() => taskFactory.create({ label: 'Stand', parentId: parent.id, inheritedFields: [] }));
    await inWorkspace(async () => {
      await prisma.task.update({ where: { id: parent.id }, data: { hours } });
      await prisma.task.update({ where: { id: child.id }, data: { hours } });
    });
    await inWorkspace(() => updateTask(child.id, { location: 'Paris' }));
    expect(await taskInherits(child.id)).toContain('HOURS');
  });
});
