import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LABEL_COLOR } from '@ordo/shared';
import { prisma } from '../src/db';
import { convertRoutineToTask, convertTaskToRoutine } from '../src/services/routines/conversion';
import { copySubRoutines, patchRoutine } from '../src/services/routines/routines';
import { createMilestone } from '../src/services/tasks/milestones';
import { effectiveTaskOf, githubDeadline, inheritEqualTaskValues, loadTaskInheritance, settleEqualTaskValues } from '../src/services/tasks/task-inheritance';
import { taskPriorities } from '../src/services/tasks/task-labels';
import { duplicateTask, moveTask, updateTask } from '../src/services/tasks/tasks';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, projectFactory, routineFactory, rule, taskFactory } from '../prisma/fixtures/factories';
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

/**
 * Two priorities of the workspace.
 * @returns {Promise<[{ id: string }, { id: string }]>} « Haute » and « Basse ».
 */
const twoPriorities = () => inWorkspace(() => Promise.all([taskPriorities.create({ label: 'Haute', color: DEFAULT_LABEL_COLOR }), taskPriorities.create({ label: 'Basse', color: DEFAULT_LABEL_COLOR })]));

/**
 * A sub-task whose own priority is its parent's, written as data from before the rule (not inherited).
 * @param {string} parentId Parent.
 * @param {string} priorityId Priority of the parent.
 * @param {string} otherId Another priority (given at its creation).
 * @returns {Promise<string>} Sub-task.
 */
async function equalSubTask(parentId: string, priorityId: string, otherId: string): Promise<string> {
  const child = await inWorkspace(() => taskFactory.create({ label: 'Stand', parentId, priorityId: otherId, inheritedFields: [] }));
  await inWorkspace(() => prisma.task.update({ where: { id: child.id }, data: { priorityId } }));
  expect(await taskInherits(child.id)).not.toContain('PRIORITY');
  return child.id;
}

describe('valeur égale à celle du parent : copies', () => {
  it('a copy of a sub-task under the same parent inherits a value equal to its parent’s; its source stays as it is', async () => {
    const [high, low] = await twoPriorities();
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Salon', priorityId: high.id }));
    const childId = await equalSubTask(parent.id, high.id, low.id);
    const copy = await inWorkspace(() => duplicateTask(childId, false));
    expect(copy.parentId).toBe(parent.id);
    expect(await taskInherits(copy.id)).toContain('PRIORITY');
    expect(await taskInherits(childId)).not.toContain('PRIORITY');
  });

  it('the copies of sub-tasks inherit a value equal to the copy of their parent', async () => {
    const [high, low] = await twoPriorities();
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Salon', priorityId: high.id }));
    await equalSubTask(parent.id, high.id, low.id);
    const copy = await inWorkspace(() => duplicateTask(parent.id, true));
    const [copiedChild] = await inWorkspace(() => prisma.task.findMany({ where: { parentId: copy.id } }));
    expect(copiedChild.inheritedFields).toContain('PRIORITY');
  });

  it('the copies of sub-routines inherit a value equal to their parent’s', async () => {
    const parent = await inWorkspace(() => routineFactory.create({ label: 'Jardin', location: 'Potager' }));
    const child = await inWorkspace(() => routineFactory.create({ label: 'Arroser', parentId: parent.id, location: 'Serre', inheritedFields: [] }));
    await inWorkspace(() => prisma.routine.update({ where: { id: child.id }, data: { location: 'Potager' } }));
    const copy = await inWorkspace(() => routineFactory.create({ label: 'Jardin bis', location: 'Potager' }));
    const copies = await inWorkspace(() => copySubRoutines(parent.id, copy.id));
    const [copiedChild] = await inWorkspace(() => prisma.routine.findMany({ where: { parentId: copy.id } }));
    // The copies given back: its sub-routine's.
    expect(copies).toEqual([copiedChild.id]);
    expect(copiedChild.inheritedFields).toContain('LOCATION');
  });
});

describe('valeur égale à celle du parent : synchronisation GitHub', () => {
  it('a priority received equal to its parent’s is inherited, GitHub receiving the same value', async () => {
    const [high, low] = await twoPriorities();
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Salon', priorityId: high.id }));
    const childId = await equalSubTask(parent.id, high.id, low.id);
    const before = effectiveTaskOf(await inWorkspace(loadTaskInheritance), childId)!;
    await inWorkspace(async () => settleEqualTaskValues([childId], await loadTaskInheritance(), { sameGithubValues: true }));
    expect(await taskInherits(childId)).toContain('PRIORITY');
    expect(effectiveTaskOf(await inWorkspace(loadTaskInheritance), childId)!.priorityId).toBe(before.priorityId);
  });

  it('an « Échéance » received equal only to its milestone’s stays its own: GitHub keeps it (no value sent back)', async () => {
    const project = await inWorkspace(() => projectFactory.create({ label: 'Salon' }));
    const milestone = await inWorkspace(() => createMilestone({ projectId: project.id, label: 'Ouverture', dueDate: '2026-11-20' }));
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Stands', projectId: project.id, milestoneId: milestone.id }));
    const child = await inWorkspace(() => taskFactory.create({ label: 'Stand', parentId: parent.id }));
    // Received from GitHub: its own.
    await inWorkspace(() => prisma.task.update({ where: { id: child.id }, data: { deadline: new Date('2026-11-20'), inheritedFields: (child.inheritedFields as string[]).filter((field) => field !== 'DEADLINE') as typeof child.inheritedFields } }));
    const sent = async () => {
      const context = await inWorkspace(loadTaskInheritance);
      return githubDeadline(context, effectiveTaskOf(context, child.id)!);
    };
    expect(await sent()).toBe('2026-11-20');
    await inWorkspace(async () => settleEqualTaskValues([child.id], await loadTaskInheritance(), { sameGithubValues: true }));
    expect(await taskInherits(child.id)).not.toContain('DEADLINE');
    expect(await sent()).toBe('2026-11-20');
    // Saved in Ordo, the same value is inherited (GitHub then receives none: the milestone's date).
    await inWorkspace(() => inheritEqualTaskValues([child.id]));
    expect(await taskInherits(child.id)).toContain('DEADLINE');
    expect(await sent()).toBeNull();
  });

  it('an « Échéance » received equal to its parent’s typed one is inherited, GitHub receiving the same', async () => {
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Salon', deadline: '2026-11-20' }));
    const child = await inWorkspace(() => taskFactory.create({ label: 'Stand', parentId: parent.id, deadline: '2026-11-21', inheritedFields: [] }));
    await inWorkspace(() => prisma.task.update({ where: { id: child.id }, data: { deadline: new Date('2026-11-20') } }));
    await inWorkspace(async () => settleEqualTaskValues([child.id], await loadTaskInheritance(), { sameGithubValues: true }));
    expect(await taskInherits(child.id)).toContain('DEADLINE');
    const context = await inWorkspace(loadTaskInheritance);
    expect(githubDeadline(context, effectiveTaskOf(context, child.id)!)).toBe('2026-11-20');
  });
});

describe('valeur égale à celle du parent : valeur reçue de GitHub par le parent', () => {
  it('its direct sub-task inherits a value now equal; the context given back is the inheritance as written', async () => {
    const [high, low] = await twoPriorities();
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Salon', priorityId: high.id }));
    const child = await inWorkspace(() => taskFactory.create({ label: 'Stand', parentId: parent.id, priorityId: low.id, inheritedFields: [] }));
    // Received from GitHub by the parent.
    await inWorkspace(() => prisma.task.update({ where: { id: parent.id }, data: { priorityId: low.id } }));
    const loaded = await inWorkspace(loadTaskInheritance);
    const settled = await inWorkspace(() => settleEqualTaskValues([parent.id], loaded, { sameGithubValues: true }));
    expect([...settled.changed]).toEqual([child.id]);
    expect(settled.context).not.toBe(loaded);
    expect(settled.context.tasks.get(child.id)!.inheritedFields).toContain('PRIORITY');
    expect(await taskInherits(child.id)).toContain('PRIORITY');
    // Nothing more to write: the same context.
    const again = await inWorkspace(() => settleEqualTaskValues([parent.id], settled.context, { sameGithubValues: true }));
    expect(again.changed.size).toBe(0);
    expect(again.context).toBe(settled.context);
  });

  it('its direct sub-task keeps an « Échéance » equal only to the milestone’s now followed by its parent', async () => {
    const project = await inWorkspace(() => projectFactory.create({ label: 'Salon' }));
    const milestone = await inWorkspace(() => createMilestone({ projectId: project.id, label: 'Ouverture', dueDate: '2026-11-20' }));
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Stands', projectId: project.id, milestoneId: milestone.id, deadline: '2026-11-18' }));
    const child = await inWorkspace(() => taskFactory.create({ label: 'Stand', projectId: project.id, parentId: parent.id, deadline: '2026-11-20', inheritedFields: [] }));
    expect(await taskInherits(child.id)).not.toContain('DEADLINE');
    // The parent's « Échéance » emptied on GitHub: it goes by its milestone's, the date of its sub-task.
    await inWorkspace(() => prisma.task.update({ where: { id: parent.id }, data: { deadline: null } }));
    const settled = await inWorkspace(async () => settleEqualTaskValues([parent.id], await loadTaskInheritance(), { sameGithubValues: true }));
    expect(settled.changed.has(child.id)).toBe(false);
    expect(await taskInherits(child.id)).not.toContain('DEADLINE');
    expect(githubDeadline(settled.context, effectiveTaskOf(settled.context, child.id)!)).toBe('2026-11-20');
    // Saved in Ordo instead, it is inherited.
    await inWorkspace(() => inheritEqualTaskValues([parent.id]));
    expect(await taskInherits(child.id)).toContain('DEADLINE');
  });
});

describe('valeur égale à celle du parent : transformations', () => {
  it('a sub-task made a routine has no parent: the routine has the values it followed, all its own', async () => {
    const [high] = await twoPriorities();
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Salon', priorityId: high.id }));
    const child = await inWorkspace(() => taskFactory.create({ label: 'Stand', parentId: parent.id }));
    expect(await taskInherits(child.id)).toContain('PRIORITY');
    const routineId = await inWorkspace(() => convertTaskToRoutine(child.id, true));
    const routine = await inWorkspace(() => prisma.routine.findUniqueOrThrow({ where: { id: routineId } }));
    expect(routine).toMatchObject({ parentId: null, inheritedFields: [], priorityId: high.id });
  });

  it('a sub-routine made a task has no parent: the task has the values it followed, all its own', async () => {
    const parent = await inWorkspace(() => routineFactory.create({ label: 'Jardin', location: 'Potager' }));
    const child = await inWorkspace(() => routineFactory.create({ label: 'Arroser', parentId: parent.id, inheritedFields: ['LOCATION'] }));
    const taskId = await inWorkspace(() => convertRoutineToTask(child.id, true));
    expect(await inWorkspace(() => prisma.task.findUniqueOrThrow({ where: { id: taskId } }))).toMatchObject({ parentId: null, inheritedFields: [], location: 'Potager' });
  });
});
