import { COUNTDOWN_ONE_ITEM, routinesRingPage, taskPath } from '@ordo/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma, unscopedPrisma } from '../src/db';
import { deleteCalendarEvent } from '../src/services/calendar/calendar-events';
import { convertRoutineToTask, convertTaskToRoutine } from '../src/services/routines/conversion';
import { bulkDeleteRoutines } from '../src/services/routines/routines';
import { createList, deleteList } from '../src/services/shopping/lists';
import { startCountdown } from '../src/services/tasks/countdowns';
import { bulkDeleteTasks } from '../src/services/tasks/tasks';
import { parisToday } from '../src/today';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { calendarEventFactory, projectFactory, routineFactory, taskFactory, workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace, withDisposableUser } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows, undoneOnError } from './migration-run';

// A timer points to the item it was launched for (a task, a routine, an event, a list) by a foreign key, one item at
// most: the migration that adds the keys (its own SQL, read from the migration file, run over timers written as they
// were before it; `migratedRows`: all in one transaction rolled back afterwards) and what deleting each kind of item does to
// its timers (the link emptied, the timer kept with its name and the link of its ring).

/** Folder of the migration tested. */
const MIGRATION = '20261214140000_countdown_foreign_keys';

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

/** Columns of a timer read after the migration or a deletion. */
interface TimerRow {
  id: string;
  taskId: string | null;
  routineId: string | null;
  eventId: string | null;
  listId: string | null;
  subject: string | null;
  path: string | null;
}

describe('migration des liens des minuteurs vers leurs éléments', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('keeps the links to items that exist, empties the others, keeps one item of several; then refuses an unknown item or two', async () => {
    const after = await migratedRows(
      MIGRATION,
      async (tx) => {
        /**
         * Runs a statement in the workspace of the test.
         * @param {string} sql Statement.
         * @returns {Promise<number>} Rows written.
         */
        const run = (sql: string) => tx.$executeRawUnsafe(sql, workspace.id);
        await tx.$executeRawUnsafe(`INSERT INTO "User" ("id", "username", "email", "passwordHash", "updatedAt") VALUES ('t-user', 't-countdown-keys', 't-countdown-keys@example.org', '-', now())`);
        await run(`INSERT INTO "Task" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-task', 'Lessive', now(), $1)`);
        await run(`INSERT INTO "Routine" ("id", "label", "startDate", "recurrence", "updatedAt", "workspaceId") VALUES ('t-routine', 'Repas', '2026-12-01', '{"freq": "DAILY", "interval": 1}', now(), $1)`);
        await run(`INSERT INTO "Calendar" ("id", "label", "color", "workspaceId") VALUES ('t-calendar', 'Agenda', '#228be6', $1)`);
        await run(
          `INSERT INTO "CalendarEvent" ("id", "label", "calendarId", "startDate", "endDate", "updatedAt", "workspaceId") VALUES ('t-event', 'Atelier', 't-calendar', '2026-12-14', '2026-12-14', now(), $1)`,
        );
        await run(`INSERT INTO "List" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-list', 'Crêpes', now(), $1)`);
        await run(
          `INSERT INTO "Countdown" ("id", "userId", "durationSeconds", "taskId", "routineId", "eventId", "listId", "subject", "path", "updatedAt", "workspaceId") VALUES
           ('t-on-task', 't-user', 600, 't-task', NULL, NULL, NULL, 'Lessive', '/tasks/t-task', now(), $1),
           ('t-on-routine', 't-user', 600, NULL, 't-routine', NULL, NULL, 'Repas', '/routines', now(), $1),
           ('t-on-event', 't-user', 600, NULL, NULL, 't-event', NULL, 'Atelier', '/calendar', now(), $1),
           ('t-on-list', 't-user', 600, NULL, NULL, NULL, 't-list', 'Crêpes', '/lists/t-list', now(), $1),
           ('t-gone-task', 't-user', 600, 't-deleted', NULL, NULL, NULL, 'Vaisselle', '/tasks/t-deleted', now(), $1),
           ('t-gone-routine', 't-user', 600, NULL, 't-deleted', NULL, NULL, 'Sieste', '/routines', now(), $1),
           ('t-gone-event', 't-user', 600, NULL, NULL, 't-deleted', NULL, 'Réunion', '/calendar', now(), $1),
           ('t-gone-list', 't-user', 600, NULL, NULL, NULL, 't-deleted', 'Gaufres', '/lists/t-deleted', now(), $1),
           ('t-several', 't-user', 600, 't-task', 't-routine', 't-event', 't-list', 'Lessive', '/tasks/t-task', now(), $1),
           ('t-list-event', 't-user', 600, NULL, NULL, 't-event', 't-list', 'Crêpes', '/lists/t-list', now(), $1),
           ('t-alone', 't-user', 600, NULL, NULL, NULL, NULL, NULL, NULL, now(), $1)`,
        );
      },
      async (tx) => {
        const rows = await tx.$queryRawUnsafe<TimerRow[]>(`SELECT "id", "taskId", "routineId", "eventId", "listId", "subject", "path" FROM "Countdown" WHERE "workspaceId" = $1 ORDER BY "id"`, workspace.id);
        /**
         * Inserts a timer of the test.
         * @param {string} columns Columns of its item.
         * @param {string} values Their values.
         * @returns {Promise<number>} Rows written.
         */
        const insert = (columns: string, values: string) =>
          tx.$executeRawUnsafe(`INSERT INTO "Countdown" ("id", "userId", "durationSeconds", ${columns}, "updatedAt", "workspaceId") VALUES ('t-new', 't-user', 60, ${values}, now(), $1)`, workspace.id);
        const refusals = [];
        for (const [columns, values] of [
          ['"taskId"', `'t-unknown'`],
          ['"routineId"', `'t-unknown'`],
          ['"eventId"', `'t-unknown'`],
          ['"listId"', `'t-unknown'`],
          ['"taskId", "listId"', `'t-task', 't-list'`],
        ]) {
          refusals.push(
            await undoneOnError(tx, () => insert(columns, values)).then(
              () => 'accepted',
              (error: Error) => (/Countdown_one_target_check/.test(error.message) ? 'two items' : /foreign key|Foreign key/i.test(error.message) ? 'unknown item' : error.message),
            ),
          );
        }
        // Deleting a task empties the link of its timer.
        await tx.$executeRawUnsafe(`DELETE FROM "Task" WHERE "id" = 't-task'`);
        const afterDelete = await tx.$queryRawUnsafe<TimerRow[]>(`SELECT "id", "taskId", "subject", "path" FROM "Countdown" WHERE "id" = 't-on-task'`);
        return { rows, refusals, afterDelete };
      },
    );
    const byId = new Map(after.rows.map((row) => [row.id, row]));
    /**
     * Items of a timer read after the migration.
     * @param {string} id Timer.
     * @returns {(string | null)[]} Its task, routine, event and list.
     */
    const items = (id: string) => {
      const row = byId.get(id)!;
      return [row.taskId, row.routineId, row.eventId, row.listId];
    };
    expect(after.rows).toHaveLength(11);
    expect(items('t-on-task')).toEqual(['t-task', null, null, null]);
    expect(items('t-on-routine')).toEqual([null, 't-routine', null, null]);
    expect(items('t-on-event')).toEqual([null, null, 't-event', null]);
    expect(items('t-on-list')).toEqual([null, null, null, 't-list']);
    for (const id of ['t-gone-task', 't-gone-routine', 't-gone-event', 't-gone-list', 't-alone']) expect(items(id)).toEqual([null, null, null, null]);
    // Its name and the link of its ring stay.
    expect(byId.get('t-gone-task')).toMatchObject({ subject: 'Vaisselle', path: '/tasks/t-deleted' });
    expect(items('t-several')).toEqual(['t-task', null, null, null]);
    expect(items('t-list-event')).toEqual([null, null, null, 't-list']);
    expect(after.refusals).toEqual(['unknown item', 'unknown item', 'unknown item', 'unknown item', 'two items']);
    expect(after.afterDelete).toEqual([{ id: 't-on-task', taskId: null, subject: 'Lessive', path: '/tasks/t-task' }]);
  });
});

describe('minuteurs des éléments supprimés', () => {
  it('keeps the timer of a task, a routine, an event and a list deleted, its link emptied, its name and ring link kept', async () => {
    await withDisposableUser('test-countdown-keys', async (user) => {
      const ids = await inWorkspace(async () => {
        const task = await taskFactory.create();
        const routine = await routineFactory.create();
        const event = await calendarEventFactory.create();
        const list = await createList({ label: 'Crêpes', note: null, projectId: null, categoryIds: [] });
        /**
         * Starts a timer of the user for an item.
         * @param {object} item Item of the timer.
         * @returns {Promise<string>} Timer.
         */
        const start = async (item: { taskId?: string; routineId?: string; eventId?: string; listId?: string }) =>
          (await startCountdown(user.id, { seconds: 600, workspaceId: workspace.id, subject: 'Élément', path: '/tasks', ...item })).id;
        const timers = { task: await start({ taskId: task.id }), routine: await start({ routineId: routine.id }), event: await start({ eventId: event.id }), list: await start({ listId: list.id }) };
        await bulkDeleteTasks([task.id], true);
        await bulkDeleteRoutines([routine.id], true);
        await deleteCalendarEvent(event.id, 'ALL');
        await deleteList(list.id);
        return timers;
      });
      const rows = await unscopedPrisma.countdown.findMany({ where: { id: { in: Object.values(ids) } } });
      expect(rows).toHaveLength(4);
      for (const row of rows) {
        expect([row.taskId, row.routineId, row.eventId, row.listId]).toEqual([null, null, null, null]);
        expect(row).toMatchObject({ subject: 'Élément', path: '/tasks', rungAt: null, workspaceId: workspace.id });
      }
    });
  });

  it('moves the timer of a task turned into a routine to the routine and its first occurrence, its ring linking to the routines', async () => {
    await withDisposableUser('test-countdown-keys', async (user) => {
      const { timer, routineId } = await inWorkspace(async () => {
        const task = await taskFactory.create({ label: 'Lessive' });
        const started = await startCountdown(user.id, { seconds: 600, workspaceId: workspace.id, taskId: task.id, subject: task.label, path: `/tasks?task=${task.id}`, linkLabel: '#1 Lessive' });
        return { timer: started.id, routineId: await convertTaskToRoutine(task.id, true) };
      });
      const firstDate = (await inWorkspace(() => prisma.routine.findUniqueOrThrow({ where: { id: routineId }, select: { startDate: true } }))).startDate;
      expect(await unscopedPrisma.countdown.findUnique({ where: { id: timer }, select: { taskId: true, routineId: true, occurrenceDate: true, subject: true, path: true, linkLabel: true } })).toEqual({
        taskId: null,
        routineId,
        occurrenceDate: firstDate,
        subject: 'Lessive',
        path: routinesRingPage().path,
        linkLabel: routinesRingPage().label,
      });
    });
  });

  it('moves the timers of every user of a routine of a project turned into a task to the task, their ring linking to it as « Projet #N Libellé »', async () => {
    await withDisposableUser('test-countdown-keys', (user) =>
      withDisposableUser('test-countdown-keys-other', async (otherUser) => {
        const { timers, task } = await inWorkspace(async () => {
          const project = await projectFactory.create({ label: 'Site' });
          const routine = await routineFactory.create({ label: 'Repas', projectId: project.id });
          /**
           * Starts a timer of a user for the routine, on its occurrence of today.
           * @param {string} userId User.
           * @returns {Promise<string>} Timer.
           */
          const start = async (userId: string) =>
            (await startCountdown(userId, { seconds: 600, workspaceId: workspace.id, routineId: routine.id, occurrenceDate: parisToday(), subject: 'Repas', path: '/routines' })).id;
          const started = [await start(user.id), await start(otherUser.id)];
          const taskId = await convertRoutineToTask(routine.id, true);
          return { timers: started, task: await prisma.task.findUniqueOrThrow({ where: { id: taskId } }) };
        });
        const rows = await unscopedPrisma.countdown.findMany({ where: { id: { in: timers } }, select: { taskId: true, routineId: true, occurrenceDate: true, subject: true, path: true, linkLabel: true } });
        expect(rows).toHaveLength(2);
        for (const row of rows) {
          expect(row).toEqual({ taskId: task.id, routineId: null, occurrenceDate: null, subject: 'Repas', path: taskPath(task), linkLabel: `Site #${task.number} Repas` });
        }
      }),
    );
  });
});

describe('lancement d’un minuteur pour un élément', () => {
  it('refuses an unknown item, an item of another workspace than the timer’s, an item without workspace and two items; keeps one item of its workspace', async () => {
    const { id: otherId, kind } = await workspaceOf('PERSO', 'Maison');
    const other = { id: otherId, kind };
    await withDisposableUser('test-countdown-keys', async (user) => {
      const elsewhere = await runInWorkspace(other, () => taskFactory.create({ label: 'Ailleurs' }));
      await inWorkspace(async () => {
        const task = await taskFactory.create();
        const list = await createList({ label: 'Crêpes', note: null, projectId: null, categoryIds: [] });
        const base = { seconds: 60, workspaceId: workspace.id };
        await expect(startCountdown(user.id, { ...base, taskId: 'inconnue' })).rejects.toThrow('Tâche introuvable.');
        await expect(startCountdown(user.id, { ...base, routineId: 'inconnue' })).rejects.toThrow('Routine introuvable.');
        await expect(startCountdown(user.id, { ...base, eventId: 'inconnu' })).rejects.toThrow('Évènement introuvable.');
        await expect(startCountdown(user.id, { ...base, listId: 'inconnue' })).rejects.toThrow('Liste introuvable.');
        await expect(startCountdown(user.id, { ...base, taskId: elsewhere.id })).rejects.toThrow('Tâche introuvable.');
        // The item of another workspace, given that workspace: found there, refused here.
        await expect(startCountdown(user.id, { seconds: 60, workspaceId: other.id, taskId: task.id })).rejects.toThrow('Tâche introuvable.');
        // An item without the workspace of the timer: refused, its workspace not looked for.
        await expect(startCountdown(user.id, { seconds: 60, taskId: task.id })).rejects.toThrow('Tâche introuvable.');
        await expect(startCountdown(user.id, { seconds: 60, workspaceId: null, listId: list.id })).rejects.toThrow('Liste introuvable.');
        expect((await startCountdown(user.id, { seconds: 60, workspaceId: other.id, taskId: elsewhere.id })).taskId).toBe(elsewhere.id);
        await expect(startCountdown(user.id, { ...base, taskId: task.id, listId: list.id })).rejects.toMatchObject({ extensions: { fields: { '': COUNTDOWN_ONE_ITEM } } });
        expect((await startCountdown(user.id, { ...base, taskId: task.id })).taskId).toBe(task.id);
        // An empty item id reads as none: it never reaches the foreign key.
        expect(await startCountdown(user.id, { ...base, taskId: '', routineId: '', eventId: '', listId: list.id })).toMatchObject({ taskId: null, routineId: null, eventId: null, listId: list.id });
        expect(await startCountdown(user.id, { ...base, taskId: '' })).toMatchObject({ taskId: null, routineId: null, eventId: null, listId: null });
      });
    });
  });
});
