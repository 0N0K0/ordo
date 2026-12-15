import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { env } from '../src/env';
import type { Prisma } from '../src/generated/prisma/client';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows } from './migration-run';

// The migration that leaves only the current ids and values in the stored table views and column defaults: the old id
// of the label column (`title` / `name`) renamed `label`, the old value `none` of the « who » and « context » filters
// of the budget tables renamed `me`. Its own SQL (read from the migration file, never copied here) run over rows
// written as they were before it, on the database as it was right before it, a schema of its own dropped afterwards
// (`migratedRows`; nothing stays), then run a second time on the rows it wrote.

/** Folder of the migration tested. */
const MIGRATION = '20261215100000_label_column_and_budget_filter_values';

/** Its SQL, as the database runs it, for its second run. */
const MIGRATION_SQL = readFileSync(fileURLToPath(new URL(`../prisma/migrations/${MIGRATION}/migration.sql`, import.meta.url)), 'utf8');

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
  filter: {
    type: 'group',
    id: 'g',
    combinator: 'and',
    children: [
      { type: 'condition', id: 'c', field: column, operator: 'contains', value: 'title' },
      // Two groups deep.
      { type: 'group', id: 'h', combinator: 'or', children: [{ type: 'group', id: 'i', combinator: 'and', children: [{ type: 'condition', id: 'd', field: column, operator: 'empty' }] }] },
    ],
  },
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

/** Rows the test reads. */
interface Rows {
  views: { id: string; config: unknown }[];
  tableColumns: Record<string, unknown> | null;
}

/** What the test reads once the migration has run, and once it has run a second time. */
interface After extends Rows {
  replayed: Rows;
}

/**
 * Views and column defaults of a workspace.
 * @param {Prisma.TransactionClient} tx Client of the schema of the test.
 * @param {string} workspaceId Workspace.
 * @returns {Promise<Rows>} Rows.
 */
async function rowsOf(tx: Prisma.TransactionClient, workspaceId: string): Promise<Rows> {
  return {
    views: (await tx.$queryRawUnsafe(`SELECT "id", "config" FROM "TaskView" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId)) as Rows['views'],
    tableColumns:
      ((await tx.$queryRawUnsafe(`SELECT "tableColumns" FROM "Workspace" WHERE "id" = $1`, workspaceId)) as { tableColumns: Record<string, unknown> | null }[])[0]?.tableColumns ?? null,
  };
}

/**
 * Runs the migration a second time on the schema of the test (its own connection: the file holds its transaction).
 * @param {Prisma.TransactionClient} tx Client of the schema of the test.
 * @returns {Promise<void>} Once run.
 */
async function replayed(tx: Prisma.TransactionClient): Promise<void> {
  const [{ schema }] = (await tx.$queryRawUnsafe(`SELECT current_schema() AS schema`)) as { schema: string }[];
  const connection = new pg.Client({ connectionString: env.DATABASE_URL, options: `-c search_path="${schema}"` });
  await connection.connect();
  try {
    await connection.query(MIGRATION_SQL);
  } finally {
    await connection.end();
  }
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
    async (tx) => {
      const once = await rowsOf(tx, workspaceId);
      await replayed(tx);
      return { ...once, replayed: await rowsOf(tx, workspaceId) };
    },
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
        { id: 't-d-old-tasks', kind: 'TASKS', tableKey: null, config: view('title') },
        { id: 't-d-old-routines', kind: 'ROUTINES', tableKey: null, config: view('title') },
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
      { id: 't-d-old-routines', config: view('label') },
      { id: 't-d-old-tasks', config: view('label') },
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
    // A second run changes nothing.
    expect(after.replayed).toEqual({ views: after.views, tableColumns: after.tableColumns });
  });

  it('keeps a width and a footer already under `label`, keeps each column once in the label tables, and leaves the rest as it is', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const twice = { ...view('label'), columnOrder: ['due', 'due', 'label'], hiddenColumns: ['due', 'due'] };
    const after = await migrated(
      workspaceId,
      [
        { id: 't-a-both', kind: 'TABLE', tableKey: 'routines', config: { columnSizing: { title: 100, label: 300 }, footer: { title: 'count', label: 'sum' } } },
        { id: 't-b-twice', kind: 'TABLE', tableKey: 'tasks', config: twice },
        { id: 't-c-empty', kind: 'TABLE', tableKey: 'tasks', config: {} },
        // Another table keeps its columns as they are.
        { id: 't-d-other', kind: 'TABLE', tableKey: 'contacts', config: twice },
      ],
      { tasks: { columnOrder: ['due', 'label', 'due'], hiddenColumns: [] }, contacts: { columnOrder: ['due', 'due'], hiddenColumns: [] } },
    );
    expect(after.views).toEqual([
      { id: 't-a-both', config: { columnSizing: { label: 300 }, footer: { label: 'sum' } } },
      { id: 't-b-twice', config: { ...twice, columnOrder: ['due', 'label'], hiddenColumns: ['due'] } },
      { id: 't-c-empty', config: {} },
      { id: 't-d-other', config: twice },
    ]);
    expect(after.tableColumns).toEqual({ tasks: { columnOrder: ['due', 'label'], hiddenColumns: [] }, contacts: { columnOrder: ['due', 'due'], hiddenColumns: [] } });
    expect(after.replayed).toEqual({ views: after.views, tableColumns: after.tableColumns });
  });

  it('leaves empty column defaults as they are', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const after = await migrated(workspaceId, [], null);
    expect(after.tableColumns).toBeNull();
  });
});
