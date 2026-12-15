import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows } from './migration-run';

// The migration that leaves only the current ids and values in the stored table views and column defaults: the old id
// of the label column (`title` / `name`) renamed `label`, the old value `none` of the « who » and « context » filters
// of the budget tables renamed `me`. Its own SQL (read from the migration file, never copied here) run over rows
// written as they were before it, on the database as it was right before it, a schema of its own dropped afterwards
// (`migratedRows`; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261215100000_label_column_and_budget_filter_values';

/**
 * A saved view holding a column wherever a column id is kept.
 * @param {string} column Column.
 * @returns {object} Configuration.
 */
const view = (column: string) => ({
  columnOrder: [column, 'due'],
  hiddenColumns: ['due'],
  columnSizing: { [column]: 200 },
  sorting: [{ id: column, desc: true }],
  groupBy: column,
  footer: { [column]: 'count' },
  filter: { type: 'group', id: 'g', combinator: 'and', children: [{ type: 'condition', id: 'c', field: column, operator: 'contains', value: 'title' }] },
});

/**
 * A saved view of a budget table filtered on « who » and « context ».
 * @param {unknown} who Value of the « who » condition.
 * @param {unknown} context Value of the « context » condition.
 * @returns {object} Configuration.
 */
const budgetView = (who: unknown, context: unknown) => ({
  filter: {
    type: 'group',
    id: 'g',
    combinator: 'and',
    children: [
      { type: 'condition', id: 'w', field: 'who', operator: 'anyOf', value: who },
      { type: 'group', id: 'h', combinator: 'or', children: [{ type: 'condition', id: 'x', field: 'context', operator: 'anyOf', value: context }] },
      { type: 'condition', id: 'o', field: 'other', operator: 'anyOf', value: ['none'] },
    ],
  },
});

/** What the test reads once the migration has run. */
interface After {
  views: { id: string; config: unknown }[];
  tableColumns: Record<string, unknown> | null;
}

/**
 * Runs the migration over the views and column defaults of a workspace written as before it, and reads them.
 * @param {string} workspaceId Workspace.
 * @param {{ id: string; kind: string; tableKey: string | null; config: object }[]} views Views of before.
 * @param {object | null} tableColumns Column defaults of before.
 * @returns {Promise<After>} Rows after.
 */
function migrated(workspaceId: string, views: { id: string; kind: string; tableKey: string | null; config: object }[], tableColumns: object | null): Promise<After> {
  return migratedRows(
    MIGRATION,
    async (tx: Prisma.TransactionClient) => {
      for (const item of views) {
        await tx.$executeRawUnsafe(
          `INSERT INTO "TaskView" ("id", "label", "kind", "tableKey", "config", "updatedAt", "workspaceId") VALUES ($1, 'Vue', $2::"ViewKind", $3, $4::jsonb, now(), $5)`,
          item.id,
          item.kind,
          item.tableKey,
          JSON.stringify(item.config),
          workspaceId,
        );
      }
      await tx.$executeRawUnsafe(`UPDATE "Workspace" SET "tableColumns" = $2::jsonb WHERE "id" = $1`, workspaceId, tableColumns && JSON.stringify(tableColumns));
    },
    async (tx) => ({
      views: (await tx.$queryRawUnsafe(`SELECT "id", "config" FROM "TaskView" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId)) as After['views'],
      tableColumns:
        ((await tx.$queryRawUnsafe(`SELECT "tableColumns" FROM "Workspace" WHERE "id" = $1`, workspaceId)) as { tableColumns: Record<string, unknown> | null }[])[0]?.tableColumns ?? null,
    }),
  );
}

describe('migration de la colonne du libellé et des valeurs des filtres des budgets', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('renames the old id of the label column in the views and column defaults of its tables only, and `none` in the budget filters', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const after = await migrated(
      workspaceId,
      [
        { id: 't-a-tasks', kind: 'TABLE', tableKey: 'tasks', config: view('title') },
        { id: 't-b-invoice', kind: 'TABLE', tableKey: 'documents-invoice', config: view('title') },
        { id: 't-c-lists', kind: 'TABLE', tableKey: 'lists', config: view('name') },
        { id: 't-d-old-kind', kind: 'SHOPPING_LISTS', tableKey: null, config: view('name') },
        // A table whose `name` is not its label, and a label table whose other old id is not its own.
        { id: 't-e-people', kind: 'TABLE', tableKey: 'contacts', config: view('name') },
        { id: 't-f-tasks-name', kind: 'TABLE', tableKey: 'tasks', config: view('name') },
        { id: 't-g-budgets', kind: 'TABLE', tableKey: 'treasury-budgets', config: budgetView(['none', 'm1'], 'none') },
        { id: 't-h-report', kind: 'TABLE', tableKey: 'treasury-budget-report', config: budgetView(['me', 'none'], ['none']) },
        // Another table keeps its `none`.
        { id: 't-i-entries', kind: 'TABLE', tableKey: 'treasury-entries', config: budgetView(['none'], ['none']) },
      ],
      {
        tasks: { columnOrder: ['title', 'due'], hiddenColumns: [] },
        'shopping-products': { columnOrder: ['name', 'label'], hiddenColumns: ['name'] },
        contacts: { columnOrder: ['name'], hiddenColumns: [] },
      },
    );
    expect(after.views).toEqual([
      // The value of a filter is a value, not a column.
      { id: 't-a-tasks', config: view('label') },
      { id: 't-b-invoice', config: view('label') },
      { id: 't-c-lists', config: view('label') },
      { id: 't-d-old-kind', config: view('label') },
      { id: 't-e-people', config: view('name') },
      { id: 't-f-tasks-name', config: view('name') },
      { id: 't-g-budgets', config: budgetView(['me', 'm1'], 'me') },
      // Each value once.
      { id: 't-h-report', config: budgetView(['me'], ['me']) },
      { id: 't-i-entries', config: budgetView(['none'], ['none']) },
    ]);
    expect(after.tableColumns).toEqual({
      tasks: { columnOrder: ['label', 'due'], hiddenColumns: [] },
      // Kept once, at its first place.
      'shopping-products': { columnOrder: ['label'], hiddenColumns: ['label'] },
      contacts: { columnOrder: ['name'], hiddenColumns: [] },
    });
  });

  it('keeps a width already under `label`, and leaves current rows and empty defaults as they are', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const current = { ...view('label'), columnOrder: ['due', 'due', 'label'] };
    const after = await migrated(
      workspaceId,
      [
        { id: 't-a-both', kind: 'TABLE', tableKey: 'routines', config: { columnSizing: { title: 100, label: 300 }, footer: { title: 'count' } } },
        { id: 't-b-current', kind: 'TABLE', tableKey: 'tasks', config: current },
        { id: 't-c-empty', kind: 'TABLE', tableKey: 'tasks', config: {} },
      ],
      null,
    );
    expect(after.views).toEqual([
      { id: 't-a-both', config: { columnSizing: { label: 300 }, footer: { label: 'count' } } },
      // An array without the old id keeps its values as they are.
      { id: 't-b-current', config: current },
      { id: 't-c-empty', config: {} },
    ]);
    expect(after.tableColumns).toBeNull();
  });
});
