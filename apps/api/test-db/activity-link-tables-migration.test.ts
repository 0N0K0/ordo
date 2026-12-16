import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows, undoneOnError } from './migration-run';

// The migration that moves the links of the activities and of the projects to tables of their own, with the workspace:
// its own SQL (read from the migration file, never copied here) run over rows written as they were before it, on the
// database as it was right before it, all in one transaction rolled back afterwards (`migratedRows`; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261216200000_activity_link_tables';

/**
 * Writes a project with a sprint and a document, a task, a routine, an event, a list, a saved timer, a time and a
 * shopping list, and one link in each old table; the sprint of the task in a workspace given apart.
 * @param {Prisma.TransactionClient} tx Client of the schema of before.
 * @param {string} workspaceId Workspace of the rows.
 * @param {string} sprintWorkspaceId Workspace of the sprint.
 * @returns {Promise<void>} Once written.
 */
async function rowsWritten(tx: Prisma.TransactionClient, workspaceId: string, sprintWorkspaceId: string): Promise<void> {
  /**
   * Runs a statement with the two workspaces.
   * @param {string} sql Statement ($1: workspace of the rows, $2: that of the sprint; only those it uses given).
   * @returns {Promise<number>} Rows written.
   */
  const run = (sql: string) => tx.$executeRawUnsafe(sql, ...[workspaceId, sprintWorkspaceId].slice(0, sql.includes('$2') ? 2 : sql.includes('$1') ? 1 : 0));
  await run(`INSERT INTO "Project" ("id", "label", "position", "updatedAt", "workspaceId") VALUES ('u-site', 'Site', 0, now(), $1), ('u-other', 'Autre', 0, now(), $2)`);
  await run(`INSERT INTO "Sprint" ("id", "label", "startDate", "endDate", "projectId", "updatedAt", "workspaceId") VALUES ('u-sprint', 'Sprint 1', '2026-11-02', '2026-11-13', CASE WHEN $1 = $2 THEN 'u-site' ELSE 'u-other' END, now(), $2)`);
  await run(`INSERT INTO "ProjectResource" ("id", "kind", "label", "url", "projectId", "position", "workspaceId") VALUES ('u-doc', 'LINK', 'Maquette', 'https://example.org', 'u-site', 0, $1)`);
  await run(`INSERT INTO "Task" ("id", "label", "projectId", "updatedAt", "workspaceId") VALUES ('u-task', 'Tâche', 'u-site', now(), $1)`);
  await run(`INSERT INTO "TimeEntry" ("id", "startedAt", "endedAt", "duration", "updatedAt", "workspaceId") VALUES ('u-time', now(), now(), 60, now(), $1)`);
  await run(`INSERT INTO "ShoppingList" ("id", "label", "updatedAt", "workspaceId") VALUES ('u-list', 'Courses', now(), $1)`);
  await run(`INSERT INTO "Routine" ("id", "label", "startDate", "recurrence", "updatedAt", "workspaceId") VALUES ('u-routine', 'Arroser', '2026-11-02', '{}', now(), $1)`);
  await run(`INSERT INTO "Calendar" ("id", "label", "color", "workspaceId") VALUES ('u-calendar', 'Travail', '#228be6', $1)`);
  await run(`INSERT INTO "CalendarEvent" ("id", "label", "startDate", "endDate", "calendarId", "updatedAt", "workspaceId") VALUES ('u-event', 'Réunion', '2026-11-02', '2026-11-02', 'u-calendar', now(), $1)`);
  await run(`INSERT INTO "List" ("id", "label", "updatedAt", "workspaceId") VALUES ('u-checklist', 'Valise', now(), $1)`);
  await run(`INSERT INTO "SavedCountdown" ("id", "label", "color", "minutes", "workspaceId") VALUES ('u-timer', 'Thé', '#fab005', 4, $1)`);
  // Each old table, its columns A and B as Prisma named them (A: the model first by name).
  for (const [table, a, b] of [
    ['_TaskSprints', 'u-sprint', 'u-task'],
    ['_TaskProjectResources', 'u-doc', 'u-task'],
    ['_RoutineProjectResources', 'u-doc', 'u-routine'],
    ['_EventProjectResources', 'u-event', 'u-doc'],
    ['_TaskSavedCountdowns', 'u-timer', 'u-task'],
    ['_RoutineSavedCountdowns', 'u-routine', 'u-timer'],
    ['_EventSavedCountdowns', 'u-event', 'u-timer'],
    ['_ListSavedCountdowns', 'u-checklist', 'u-timer'],
    ['_TaskToTimeEntry', 'u-task', 'u-time'],
    ['_RoutineToTimeEntry', 'u-routine', 'u-time'],
    ['_CalendarEventTasks', 'u-event', 'u-task'],
    ['_ShoppingListTasks', 'u-list', 'u-task'],
  ])
    await run(`INSERT INTO "${table}" ("A", "B") VALUES ('${a}', '${b}')`);
}

describe('migration des tables de liaison des activités', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('copies every link with its workspace and drops the old tables; then refuses a link to another workspace', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await workspaceOf('PERSO', 'Maison');
    const after = await migratedRows(
      MIGRATION,
      (tx) => rowsWritten(tx, workspaceId, workspaceId),
      async (tx) => {
        /**
         * Rows of a link table.
         * @param {string} sql Query.
         * @returns {Promise<unknown[]>} Rows.
         */
        const rows = (sql: string) => tx.$queryRawUnsafe<unknown[]>(sql);
        const old = await rows(`SELECT count(*)::int AS n FROM pg_tables WHERE tablename IN ('_TaskSprints', '_TaskProjectResources', '_RoutineProjectResources', '_EventProjectResources', '_TaskSavedCountdowns', '_RoutineSavedCountdowns', '_EventSavedCountdowns', '_ListSavedCountdowns', '_TaskToTimeEntry', '_RoutineToTimeEntry', '_CalendarEventTasks', '_ShoppingListTasks')`);
        const sprints = await rows(`SELECT "taskId", "sprintId", "workspaceId" FROM "TaskSprint"`);
        await tx.$executeRawUnsafe(`DELETE FROM "TaskSprint"`);
        const refused = await undoneOnError(tx, () => tx.$executeRawUnsafe(`INSERT INTO "TaskSprint" ("taskId", "sprintId", "workspaceId") VALUES ('u-task', 'u-sprint', $1)`, otherId)).then(
          () => 'accepted',
          (error: Error) => (/TaskSprint_taskId_workspaceId_fkey/.test(error.message) ? 'refused' : error.message),
        );
        return {
          sprints,
          links: await rows(`SELECT 'TaskProjectResource' AS t, "taskId" AS a, "resourceId" AS b, "workspaceId" AS w FROM "TaskProjectResource"
            UNION ALL SELECT 'RoutineProjectResource', "routineId", "resourceId", "workspaceId" FROM "RoutineProjectResource"
            UNION ALL SELECT 'CalendarEventProjectResource', "eventId", "resourceId", "workspaceId" FROM "CalendarEventProjectResource"
            UNION ALL SELECT 'TaskSavedCountdown', "taskId", "savedCountdownId", "workspaceId" FROM "TaskSavedCountdown"
            UNION ALL SELECT 'RoutineSavedCountdown', "routineId", "savedCountdownId", "workspaceId" FROM "RoutineSavedCountdown"
            UNION ALL SELECT 'CalendarEventSavedCountdown', "eventId", "savedCountdownId", "workspaceId" FROM "CalendarEventSavedCountdown"
            UNION ALL SELECT 'ListSavedCountdown', "listId", "savedCountdownId", "workspaceId" FROM "ListSavedCountdown"
            UNION ALL SELECT 'TaskTimeEntry', "taskId", "timeEntryId", "workspaceId" FROM "TaskTimeEntry"
            UNION ALL SELECT 'RoutineTimeEntry', "routineId", "timeEntryId", "workspaceId" FROM "RoutineTimeEntry"
            UNION ALL SELECT 'CalendarEventTask', "eventId", "taskId", "workspaceId" FROM "CalendarEventTask"
            UNION ALL SELECT 'ShoppingListTask', "shoppingListId", "taskId", "workspaceId" FROM "ShoppingListTask"
            ORDER BY 1`),
          old,
          refused,
        };
      },
    );
    expect(after.sprints).toEqual([{ taskId: 'u-task', sprintId: 'u-sprint', workspaceId }]);
    // Each link with the row of each side in its column (the row of the item first, the row linked second).
    expect(after.links).toEqual(
      [
        ['CalendarEventProjectResource', 'u-event', 'u-doc'],
        ['CalendarEventSavedCountdown', 'u-event', 'u-timer'],
        ['CalendarEventTask', 'u-event', 'u-task'],
        ['ListSavedCountdown', 'u-checklist', 'u-timer'],
        ['RoutineProjectResource', 'u-routine', 'u-doc'],
        ['RoutineSavedCountdown', 'u-routine', 'u-timer'],
        ['RoutineTimeEntry', 'u-routine', 'u-time'],
        ['ShoppingListTask', 'u-list', 'u-task'],
        ['TaskProjectResource', 'u-task', 'u-doc'],
        ['TaskSavedCountdown', 'u-task', 'u-timer'],
        ['TaskTimeEntry', 'u-task', 'u-time'],
      ].map(([t, a, b]) => ({ t, a, b, w: workspaceId })),
    );
    expect(after.old).toEqual([{ n: 0 }]);
    expect(after.refused).toBe('refused');
  });

  it('fails, naming the table, while a link joins two workspaces', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const { id: otherId } = await workspaceOf('PERSO', 'Maison');
    await expect(migratedRows(MIGRATION, (tx) => rowsWritten(tx, workspaceId, otherId), async () => null)).rejects.toThrow(/deux espaces[\s\S]*_TaskSprints : 1/);
  });
});
