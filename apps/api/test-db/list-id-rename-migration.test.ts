import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows } from './migration-run';

// The migration that leaves `listId` to the lists: the items of a checklist point to it by `checklistId`, the items
// and orders of a shopping list by `shoppingListId`. Its own SQL (read from the migration file, never copied here) run
// over rows written as they were before it, on the database as it was right before it, all in one transaction rolled back afterwards
// (`migratedRows`; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261211130000_checklist_and_shopping_list_ids';

/** A saved view of the table of all the orders holding the column of the shopping list wherever a column id is kept. */
const ORDERS_VIEW = (column: string) => ({
  columnOrder: ['label', column],
  hiddenColumns: [column],
  columnSizing: { [column]: 200 },
  sorting: [{ id: column, desc: true }],
  groupBy: column,
  footer: { [column]: 'count' },
  filter: { op: 'and', children: [{ field: column, operator: 'contains', value: 'list' }] },
});

/** What the test reads once the migration has run. */
interface After {
  checklistItems: { id: string; checklistId: string }[];
  shoppingItems: { id: string; shoppingListId: string | null; orderId: string | null; holderId: string }[];
  orders: { id: string; shoppingListId: string | null; holderId: string }[];
  views: { id: string; tableKey: string | null; config: unknown }[];
  tableColumns: Record<string, unknown> | null;
  oldNames: string[];
}

/**
 * Rows of a query of the workspace of the test.
 * @param {Prisma.TransactionClient} tx Transaction.
 * @param {string} sql Query, the workspace as `$1`.
 * @param {string} workspaceId Workspace.
 * @returns {Promise<T[]>} Rows.
 */
const rowsOf = <T,>(tx: Prisma.TransactionClient, sql: string, workspaceId: string): Promise<T[]> => tx.$queryRawUnsafe(sql, workspaceId) as Promise<T[]>;

/**
 * Runs the migration over the rows of a workspace written as before it (on the database as it was before it), and reads them.
 * @param {string} workspaceId Workspace of the rows.
 * @param {(tx: Prisma.TransactionClient) => Promise<void>} write Rows of before.
 * @returns {Promise<After>} Rows after.
 */
function migrated(workspaceId: string, write: (tx: Prisma.TransactionClient) => Promise<void>): Promise<After> {
  return migratedRows(MIGRATION, write, async (tx) => ({
    checklistItems: await rowsOf(tx, `SELECT "id", "checklistId" FROM "ChecklistItem" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId),
    shoppingItems: await rowsOf(tx, `SELECT "id", "shoppingListId", "orderId", "holderId" FROM "ShoppingItem" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId),
    orders: await rowsOf(tx, `SELECT "id", "shoppingListId", "holderId" FROM "ShoppingOrder" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId),
    views: await rowsOf(tx, `SELECT "id", "tableKey", "config" FROM "TaskView" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId),
    tableColumns: (await rowsOf<{ tableColumns: Record<string, unknown> | null }>(tx, `SELECT "tableColumns" FROM "Workspace" WHERE "id" = $1`, workspaceId))[0]?.tableColumns ?? null,
    // Columns, constraints and indexes of the three tables still named after `listId`.
    oldNames: (
      (await tx.$queryRawUnsafe(
        `SELECT column_name AS name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name IN ('ChecklistItem', 'ShoppingItem', 'ShoppingOrder') AND column_name = 'listId'
         UNION ALL SELECT conname FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname IN ('ChecklistItem_listId_fkey', 'ShoppingItem_listId_fkey', 'ShoppingOrder_listId_fkey')
         UNION ALL SELECT indexname FROM pg_indexes WHERE schemaname = current_schema() AND indexname IN ('ChecklistItem_listId_idx', 'ShoppingItem_listId_idx', 'ShoppingOrder_listId_idx')`,
      )) as { name: string }[]
    ).map((row) => row.name),
  }));
}

describe('migration de listId', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('renames the columns of the checklists and of the shopping lists keeping every row, and the column of the shopping list in the views of all the orders', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const after = await migrated(workspaceId, async (tx) => {
      /**
       * Runs a statement in the workspace of the test.
       * @param {string} sql Statement, the workspace as `$1`.
       * @param {unknown[]} values Other values (`$2`…).
       * @returns {Promise<number>} Rows written.
       */
      const run = (sql: string, ...values: unknown[]) => tx.$executeRawUnsafe(sql, workspaceId, ...values);
      await run(`INSERT INTO "Task" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-task', 'Partir', now(), $1)`);
      await run(`INSERT INTO "Checklist" ("id", "taskId", "workspaceId") VALUES ('t-checklist', 't-task', $1)`);
      await run(`INSERT INTO "ChecklistItem" ("id", "listId", "label", "workspaceId") VALUES ('t-socks', 't-checklist', 'Chaussettes', $1)`);
      await run(`INSERT INTO "ShoppingList" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-list', 'Courses', now(), $1)`);
      // An order of the list, and an order of its own items.
      await run(
        `INSERT INTO "ShoppingOrder" ("id", "listId", "holderId", "date", "updatedAt", "workspaceId") VALUES
         ('t-order', 't-list', 't-list', '2026-12-10', now(), $1), ('t-own', NULL, 't-own', '2026-12-11', now(), $1)`,
      );
      await run(
        `INSERT INTO "ShoppingItem" ("id", "listId", "orderId", "holderId", "label", "workspaceId") VALUES
         ('t-bread', 't-list', NULL, 't-list', 'Pain', $1), ('t-milk', 't-list', 't-order', 't-list', 'Lait', $1), ('t-paper', NULL, 't-own', 't-own', 'Papier', $1)`,
      );
      await run(
        `INSERT INTO "TaskView" ("id", "label", "kind", "tableKey", "config", "updatedAt", "workspaceId") VALUES
         ('t-view-orders', 'Commandes', 'TABLE', 'shopping-orders', $2::jsonb, now(), $1),
         ('t-view-tasks', 'Tâches', 'TABLE', 'tasks', $2::jsonb, now(), $1)`,
        JSON.stringify(ORDERS_VIEW('list')),
      );
      await run(
        `UPDATE "Workspace" SET "tableColumns" = $2::jsonb WHERE "id" = $1`,
        JSON.stringify({ 'shopping-orders': { columnOrder: ['label', 'list'], hiddenColumns: ['list'] }, tasks: { columnOrder: ['list'], hiddenColumns: [] } }),
      );
    });
    expect(after.oldNames).toEqual([]);
    expect(after.checklistItems).toEqual([{ id: 't-socks', checklistId: 't-checklist' }]);
    expect(after.shoppingItems).toEqual([
      { id: 't-bread', shoppingListId: 't-list', orderId: null, holderId: 't-list' },
      { id: 't-milk', shoppingListId: 't-list', orderId: 't-order', holderId: 't-list' },
      { id: 't-paper', shoppingListId: null, orderId: 't-own', holderId: 't-own' },
    ]);
    expect(after.orders).toEqual([
      { id: 't-order', shoppingListId: 't-list', holderId: 't-list' },
      { id: 't-own', shoppingListId: null, holderId: 't-own' },
    ]);
    expect(after.views).toEqual([
      // The column renamed wherever its id is kept; a filter value is a value, not a column.
      { id: 't-view-orders', tableKey: 'shopping-orders', config: ORDERS_VIEW('shoppingList') },
      // Another table keeps its ids.
      { id: 't-view-tasks', tableKey: 'tasks', config: ORDERS_VIEW('list') },
    ]);
    expect(after.tableColumns).toEqual({ 'shopping-orders': { columnOrder: ['label', 'shoppingList'], hiddenColumns: ['shoppingList'] }, tasks: { columnOrder: ['list'], hiddenColumns: [] } });
  });

  it('keeps the checks of the holders on the renamed columns', async () => {
    const { id: workspaceId } = await freshWorkspace();
    /**
     * Runs a statement in the workspace of the test.
     * @param {Prisma.TransactionClient} tx Transaction.
     * @param {string} sql Statement, the workspace as `$1`.
     * @returns {Promise<number>} Rows written.
     */
    const run = (tx: Prisma.TransactionClient, sql: string) => tx.$executeRawUnsafe(sql, workspaceId);
    const refused = migratedRows(
      MIGRATION,
      async (tx) => {
        await run(tx, `INSERT INTO "ShoppingList" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-list', 'Courses', now(), $1)`);
      },
      // Its list given, its holder another one.
      (tx) => run(tx, `INSERT INTO "ShoppingItem" ("id", "shoppingListId", "holderId", "label", "workspaceId") VALUES ('t-bread', 't-list', 't-other', 'Pain', $1)`),
    );
    await expect(refused).rejects.toThrow(/ShoppingItem_holder_check/);
  });
});
