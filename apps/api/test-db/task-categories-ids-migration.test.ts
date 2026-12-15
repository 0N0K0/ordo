import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows } from './migration-run';

// The migration that names `categories` the categories of a task wherever an id of them is kept: the column of the
// task table, the grouping of the charts, the field of the task rules. Its own SQL (read from the migration file,
// never copied here) run over rows written as they were before it, on the database as it was right before it, all in one transaction rolled back afterwards (`migratedRows`; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261214170000_task_categories_ids';

/**
 * A filter of the task table with a condition on a column, in a nested group, and a condition whose value is the
 * word of the old id (a value, kept).
 * @param {string} column Column of the categories.
 * @returns {object} Filter.
 */
const filterOn = (column: string) => ({
  type: 'group',
  id: 'root',
  combinator: 'and',
  children: [
    { type: 'condition', id: 'c1', field: column, operator: 'containsAny', value: ['cat-a', 'tags'] },
    { type: 'group', id: 'g1', combinator: 'or', children: [{ type: 'condition', id: 'c2', field: column, operator: 'isEmpty' }] },
    { type: 'condition', id: 'c3', field: 'label', operator: 'contains', value: 'tags' },
  ],
});

/**
 * A saved view of the tasks holding the column wherever a column id is kept.
 * @param {string} column Column of the categories.
 * @returns {object} Configuration.
 */
const taskView = (column: string) => ({
  columnOrder: ['label', column, 'status'],
  hiddenColumns: [column],
  columnSizing: { [column]: 200, label: 300 },
  sorting: [{ id: column, desc: true }, { id: 'status', desc: false }],
  groupBy: column,
  footer: { [column]: 'count' },
  filter: filterOn(column),
  search: 'tags',
});

/**
 * A view of the calendar (or the settings of « Ma journée ») filtering the tasks on the column and showing it in their blocks.
 * @param {string} column Column of the categories.
 * @returns {object} Configuration.
 */
const calendarView = (column: string) => ({
  display: 'WEEK',
  filters: { tasks: filterOn(column), events: filterOn('tags') },
  blockFields: { tasks: [column, 'status'], events: ['tags'] },
});

/**
 * A chart of the tasks grouped by the categories (axis of the main data set, series of another), filtered on them.
 * @param {string} group Grouping of the categories.
 * @returns {object} Configuration.
 */
const chartOf = (group: string) => ({
  source: 'tasks',
  type: 'bar',
  dimension: group,
  series: null,
  filter: filterOn(group),
  label: 'tags',
  datasets: [{ id: 'd1', label: 'Autres', source: 'tasks', measure: 'count', series: group, filter: filterOn(group) }],
});

/**
 * A rule on the categories: its trigger, its condition and its actions.
 * @param {string} field Field of the rule.
 * @param {string} column Column of the condition.
 * @returns {{ trigger: object, condition: object, actions: object[] }} Rule.
 */
const rule = (field: string, column: string) => ({
  trigger: { event: 'FIELD_CHANGED', field, change: 'IS', value: 'cat-a' },
  condition: filterOn(column),
  actions: [
    { kind: 'ADD', field, value: ['cat-b'] },
    { kind: 'SET', field: 'STATUS', value: 'TAGS' },
  ],
});

/** A view holding both ids (the new one written by a newer app beside the old one): each kept once. */
const BOTH = {
  columnOrder: ['categories', 'label', 'tags', 'status'],
  hiddenColumns: ['tags', 'effort', 'categories'],
  columnSizing: { tags: 120, categories: 200 },
};

/** What the test reads once the migration has run. */
interface After {
  views: { id: string; config: unknown }[];
  tableColumns: unknown;
  myDay: unknown;
  charts: { id: string; config: unknown }[];
  rules: { id: string; trigger: unknown; condition: unknown; actions: unknown }[];
}

/**
 * Rows of a query of the workspace of the test.
 * @param {Prisma.TransactionClient} tx Transaction.
 * @param {string} sql Query, the workspace as `$1`.
 * @param {string} workspaceId Workspace.
 * @returns {Promise<T[]>} Rows.
 */
const rowsOf = <T,>(tx: Prisma.TransactionClient, sql: string, workspaceId: string): Promise<T[]> => tx.$queryRawUnsafe(sql, workspaceId) as Promise<T[]>;

describe('migration des identifiants des catégories des tâches', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('names `categories` the column, the grouping and the field of the categories of the tasks wherever they are kept, and nothing else', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const after = await migratedRows<After>(
      MIGRATION,
      async (tx) => {
        /**
         * Runs a statement in the workspace of the test.
         * @param {string} sql Statement, the workspace as `$1`.
         * @param {unknown[]} values Other values (`$2`…).
         * @returns {Promise<number>} Rows written.
         */
        const run = (sql: string, ...values: unknown[]) => tx.$executeRawUnsafe(sql, workspaceId, ...values);
        await run(
          `INSERT INTO "TaskView" ("id", "label", "kind", "tableKey", "config", "updatedAt", "workspaceId") VALUES
           ('t-view-tasks', 'Tâches', 'TABLE', 'tasks', $2::jsonb, now(), $1),
           ('t-view-old', 'Anciennes', 'TASKS', NULL, $2::jsonb, now(), $1),
           ('t-view-routines', 'Routines', 'TABLE', 'routines', $2::jsonb, now(), $1),
           ('t-view-calendar', 'Agenda', 'TABLE', 'calendar', $3::jsonb, now(), $1),
           ('t-view-both', 'Les deux', 'TABLE', 'tasks', $4::jsonb, now(), $1)`,
          JSON.stringify(taskView('tags')),
          JSON.stringify(calendarView('tags')),
          JSON.stringify(BOTH),
        );
        await run(
          `UPDATE "Workspace" SET "tableColumns" = $2::jsonb WHERE "id" = $1`,
          JSON.stringify({ tasks: { columnOrder: ['label', 'tags'], hiddenColumns: ['tags'] }, routines: { columnOrder: ['tags'], hiddenColumns: [] } }),
        );
        await tx.$executeRawUnsafe(`INSERT INTO "User" ("id", "username", "email", "passwordHash", "updatedAt") VALUES ('t-user', 't-task-categories', 't-task-categories@example.org', '-', now())`);
        await run(
          `INSERT INTO "UserWorkspaceSettings" ("id", "userId", "myDay", "updatedAt", "workspaceId") VALUES ('t-my-day', 't-user', $2::jsonb, now(), $1)`,
          JSON.stringify({ tasks: true, filters: calendarView('tags').filters }),
        );
        await run(`INSERT INTO "Dashboard" ("id", "label", "workspaceId") VALUES ('t-dashboard', 'Suivi', $1)`);
        await run(
          `INSERT INTO "DashboardChart" ("id", "dashboardId", "label", "config", "updatedAt", "workspaceId") VALUES
           ('t-chart', 't-dashboard', 'Par catégorie', $2::jsonb, now(), $1),
           ('t-chart-other', 't-dashboard', 'Par statut', $3::jsonb, now(), $1)`,
          JSON.stringify(chartOf('tags')),
          JSON.stringify({ ...chartOf('status'), filter: filterOn('status'), datasets: [] }),
        );
        const tagsRule = rule('TAGS', 'tags');
        const otherRule = rule('PRIORITY', 'priority');
        await run(
          `INSERT INTO "TaskAutomation" ("id", "label", "color", "trigger", "condition", "actions", "updatedAt", "workspaceId") VALUES
           ('t-rule', 'Repas', '#40c057', $2::jsonb, $3::jsonb, $4::jsonb, now(), $1),
           ('t-rule-other', 'Urgent', '#fa5252', $5::jsonb, NULL, $6::jsonb, now(), $1)`,
          JSON.stringify(tagsRule.trigger),
          JSON.stringify(tagsRule.condition),
          JSON.stringify(tagsRule.actions),
          JSON.stringify(otherRule.trigger),
          JSON.stringify(otherRule.actions),
        );
      },
      async (tx) => ({
        views: await rowsOf(tx, `SELECT "id", "config" FROM "TaskView" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId),
        tableColumns: (await rowsOf<{ tableColumns: unknown }>(tx, `SELECT "tableColumns" FROM "Workspace" WHERE "id" = $1`, workspaceId))[0]?.tableColumns,
        myDay: (await rowsOf<{ myDay: unknown }>(tx, `SELECT "myDay" FROM "UserWorkspaceSettings" WHERE "workspaceId" = $1`, workspaceId))[0]?.myDay,
        charts: await rowsOf(tx, `SELECT "id", "config" FROM "DashboardChart" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId),
        rules: await rowsOf(tx, `SELECT "id", "trigger", "condition", "actions" FROM "TaskAutomation" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId),
      }),
    );
    expect(after.views).toEqual([
      // The calendar: the filter and the block fields of the tasks; those of the events keep their own ids.
      // Both ids: the new one once, where the first of them was; the width of the new one kept.
      { id: 't-view-both', config: { columnOrder: ['categories', 'label', 'status'], hiddenColumns: ['categories', 'effort'], columnSizing: { categories: 200 } } },
      { id: 't-view-calendar', config: { ...calendarView('tags'), filters: { tasks: filterOn('categories'), events: filterOn('tags') }, blockFields: { tasks: ['categories', 'status'], events: ['tags'] } } },
      // The views of the old kind of the tasks too.
      { id: 't-view-old', config: taskView('categories') },
      // Another table keeps its ids.
      { id: 't-view-routines', config: taskView('tags') },
      // A filter value and the search are values, not columns.
      { id: 't-view-tasks', config: taskView('categories') },
    ]);
    expect(after.tableColumns).toEqual({ tasks: { columnOrder: ['label', 'categories'], hiddenColumns: ['categories'] }, routines: { columnOrder: ['tags'], hiddenColumns: [] } });
    expect(after.myDay).toEqual({ tasks: true, filters: { tasks: filterOn('categories'), events: filterOn('tags') } });
    expect(after.charts).toEqual([
      // The axis, the series of another data set and every filter; the label stays.
      { id: 't-chart', config: chartOf('categories') },
      { id: 't-chart-other', config: { ...chartOf('status'), filter: filterOn('status'), datasets: [] } },
    ]);
    const renamed = rule('CATEGORIES', 'categories');
    const other = rule('PRIORITY', 'priority');
    expect(after.rules).toEqual([
      // The field of the trigger and of the actions, the column of the condition; an action on another field keeps it, its value too.
      { id: 't-rule', ...renamed },
      { id: 't-rule-other', trigger: other.trigger, condition: null, actions: other.actions },
    ]);
  });
});
