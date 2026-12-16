import { formatOptionalDay } from '@ordo/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { inTransaction, prisma } from '../src/db';
import { BY_POSITION, BY_POSITION_ONLY } from '../src/services/core/ordering';
import { linkEventsOnTheirDay } from '../src/services/calendar/occurrence-rows';
import { convertRoutineToTask, convertTaskToRoutine } from '../src/services/routines/conversion';
import { addComment } from '../src/services/core/comments';
import { addListItem, checklist, copyEventListLinks, createList, moveConvertedLists, setListLinks } from '../src/services/shopping/lists';
import { createTaskFromRoutine, deleteTaskMadeRoutine } from '../src/services/tasks/converted-tasks';
import { createTimeEntry } from '../src/services/tasks/time-entries';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { alarmFactory, calendarEventFactory, parisAt, routineFactory, taskFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// A task made a routine and back (`docs/business-rules/activities/tasks.md#transformer-en-routine`,
// `routines.md#transformer-en-tâche`): what it keeps of other domains is written by their services, in the one
// transaction of the conversion.

let workspace: WorkspaceScope;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

/**
 * Runs a piece of work in the workspace of the test.
 * @param {() => Promise<T>} work Work.
 * @returns {Promise<T>} Result.
 */
const run = <T>(work: () => Promise<T>) => runInWorkspace(workspace, work);

/**
 * A list of one item, linked to a task, with its checklist made.
 * @param {string} taskId Task.
 * @returns {Promise<{ listId: string, checklistId: string }>} List and checklist.
 */
async function taskWithList(taskId: string): Promise<{ listId: string; checklistId: string }> {
  const list = await createList({ label: 'Crêpes', note: null, projectId: null, categoryIds: [] });
  await addListItem(list.id, { productId: null, label: 'Farine', categoryId: null, quantity: null, unitId: null, note: null, consumable: false, perishable: false, storageId: null, memberIds: [], relationIds: [], optional: false });
  await setListLinks({ taskId }, [{ listId: list.id, multiplier: 2 }]);
  const made = await checklist({ taskId });
  return { listId: list.id, checklistId: made!.id };
}

describe('tâche transformée en routine', () => {
  it('gives the routine its lists and checklist, keeps its alarms without it and links its one-off events on their day', async () => {
    await run(async () => {
      const task = await taskFactory.create({ deadline: '2026-11-05' });
      const { listId, checklistId } = await taskWithList(task.id);
      const alarm = await alarmFactory.create({ taskId: task.id });
      const event = await calendarEventFactory.create({ taskIds: [task.id], startDate: '2026-11-04', endDate: '2026-11-04' });
      const routineId = await convertTaskToRoutine(task.id, true);
      expect(await prisma.task.findUnique({ where: { id: task.id } })).toBeNull();
      expect(await prisma.listLink.findMany({ where: { listId }, select: { taskId: true, routineId: true } })).toEqual([{ taskId: null, routineId }]);
      const moved = await prisma.checklist.findUniqueOrThrow({ where: { id: checklistId } });
      expect(moved).toMatchObject({ taskId: null, routineId });
      expect(formatOptionalDay(moved.occurrenceDate)).toBe('2026-11-05');
      expect(await prisma.alarm.findUniqueOrThrow({ where: { id: alarm.id } })).toMatchObject({ taskId: null });
      expect(await prisma.calendarEventRoutine.findMany({ where: { routineId }, select: { eventId: true } })).toEqual([{ eventId: event.id }]);
    });
  });

  it('rolls every domain back when the conversion fails', async () => {
    await run(async () => {
      const task = await taskFactory.create();
      const { listId } = await taskWithList(task.id);
      const alarm = await alarmFactory.create({ taskId: task.id });
      await expect(
        inTransaction(async () => {
          await moveConvertedLists({ taskId: task.id }, { routineId: (await routineFactory.create()).id });
          await deleteTaskMadeRoutine(task.id);
          throw new Error('échec');
        }),
      ).rejects.toThrow('échec');
      expect(await prisma.task.findUnique({ where: { id: task.id } })).not.toBeNull();
      expect(await prisma.listLink.findMany({ where: { listId }, select: { taskId: true, routineId: true } })).toEqual([{ taskId: task.id, routineId: null }]);
      expect(await prisma.alarm.findUniqueOrThrow({ where: { id: alarm.id } })).toMatchObject({ taskId: task.id });
    });
  });

  it('keeps a link of an event already on that day of the routine', async () => {
    await run(async () => {
      const routine = await routineFactory.create();
      const event = await calendarEventFactory.create({ startDate: '2026-11-04', endDate: '2026-11-04' });
      const day = { id: event.id, startDate: event.startDate };
      await linkEventsOnTheirDay(routine.id, [day]);
      await linkEventsOnTheirDay(routine.id, [day]);
      await linkEventsOnTheirDay(routine.id, []);
      expect(await prisma.calendarEventRoutine.count({ where: { routineId: routine.id } })).toBe(1);
    });
  });
});

describe('routine transformée en tâche', () => {
  it('gives the task its lists and the checklist of its occurrence, without an occurrence', async () => {
    await run(async () => {
      const task = await taskFactory.create({ deadline: '2026-11-02' });
      const { listId, checklistId } = await taskWithList(task.id);
      const routineId = await convertTaskToRoutine(task.id, true);
      const taskId = await convertRoutineToTask(routineId, true);
      expect(await prisma.listLink.findMany({ where: { listId }, select: { taskId: true, routineId: true } })).toEqual([{ taskId, routineId: null }]);
      expect(await prisma.checklist.findUniqueOrThrow({ where: { id: checklistId } })).toMatchObject({ taskId, routineId: null, occurrenceDate: null });
    });
  });

  it('gives the task its times and the events of its occurrence, and the routine those of the task', async () => {
    await run(async () => {
      const task = await taskFactory.create({ deadline: '2026-11-02' });
      const time = await createTimeEntry({ taskIds: [task.id], startedAt: parisAt('2026-11-02', 8), duration: 1800 });
      // Task made a routine: its time goes to the routine.
      const routineId = await convertTaskToRoutine(task.id, true);
      expect(await prisma.routineTimeEntry.findMany({ where: { routineId }, select: { timeEntryId: true } })).toEqual([{ timeEntryId: time.id }]);
      // An event of its occurrence (the day of its rule), then the routine made a task: its time and the event go to the task.
      const event = await calendarEventFactory.create({ startDate: '2026-11-02', endDate: '2026-11-02' });
      const routine = await prisma.routine.findUniqueOrThrow({ where: { id: routineId }, select: { startDate: true } });
      await linkEventsOnTheirDay(routineId, [{ id: event.id, startDate: routine.startDate }]);
      const taskId = await convertRoutineToTask(routineId, true);
      expect(await prisma.taskTimeEntry.findMany({ where: { taskId }, select: { timeEntryId: true } })).toEqual([{ timeEntryId: time.id }]);
      expect(await prisma.calendarEventTask.findMany({ where: { taskId }, select: { eventId: true } })).toEqual([{ eventId: event.id }]);
      expect(await prisma.timeEntry.count({ where: { id: time.id } })).toBe(1);
    });
  });

  it('creates the task with the first status « À faire », placed last', async () => {
    await run(async () => {
      const last = await taskFactory.create();
      const todo = await prisma.taskStatus.findFirst({ where: { category: 'TODO', archivedAt: null }, orderBy: BY_POSITION });
      const made = await createTaskFromRoutine({ label: 'Arroser' });
      expect(made.statusId).toBe(todo?.id ?? null);
      expect(made.position).toBeGreaterThan(last.position);
    });
  });
});

describe('routine refusée', () => {
  it('a conversion not confirmed leaves the comments written before occurrences unplaced', async () => {
    await run(async () => {
      const routine = await routineFactory.create();
      const comment = await addComment('ROUTINE', routine.id, 'Ancien', '2026-11-02');
      await prisma.comment.update({ where: { id: comment.id }, data: { occurrenceDate: null } });
      await expect(convertRoutineToTask(routine.id, false)).rejects.toMatchObject({ extensions: { code: 'CONFIRMATION_REQUIRED' } });
      expect(await prisma.comment.findUniqueOrThrow({ where: { id: comment.id } })).toMatchObject({ routineId: routine.id, occurrenceDate: null });
    });
  });
});

describe('listes d’un évènement copiées', () => {
  it('gives the new event the same lists, multipliers and order, and nothing without lists', async () => {
    await run(async () => {
      const from = await calendarEventFactory.create();
      const to = await calendarEventFactory.create();
      const lists = await Promise.all(['Pâtes', 'Sauce'].map((label) => createList({ label, note: null, projectId: null, categoryIds: [] })));
      await setListLinks({ eventId: from.id }, [{ listId: lists[1].id, multiplier: 0.5 }, { listId: lists[0].id, multiplier: 3 }]);
      await copyEventListLinks(from.id, to.id);
      const links = await prisma.listLink.findMany({ where: { eventId: to.id }, orderBy: BY_POSITION_ONLY, select: { listId: true, multiplier: true, position: true } });
      expect(links.map((link) => [link.listId, Number(link.multiplier), link.position])).toEqual([[lists[1].id, 0.5, 0], [lists[0].id, 3, 1]]);
      const empty = await calendarEventFactory.create();
      await copyEventListLinks(empty.id, to.id);
      expect(await prisma.listLink.count({ where: { eventId: to.id } })).toBe(2);
    });
  });
});
