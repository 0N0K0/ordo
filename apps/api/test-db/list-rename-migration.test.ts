import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { freshWorkspace } from './database';
import { LIST_ID_RENAME_MIGRATION, LIST_RENAME_MIGRATION, migratedRows, renamesUndone } from './migration-run';

// The migration that gives the lists (« sheets » before) their names in the database: its own SQL (read from the
// migration file, never copied here) run over lists, their items, links and shares, and the values stored that name
// them, written as they were before it, in one transaction rolled back (the names of before given back for the test
// only; nothing stays).

/**
 * The names of before the migration given back: the join table of the saved timers first (its columns the other way
 * round), then every rename undone.
 */
const BEFORE = [
  `CREATE TABLE "_SheetSavedCountdowns" ("A" TEXT NOT NULL, "B" TEXT NOT NULL, CONSTRAINT "_SheetSavedCountdowns_AB_pkey" PRIMARY KEY ("A", "B"))`,
  'INSERT INTO "_SheetSavedCountdowns" ("A", "B") SELECT "B", "A" FROM "_ListSavedCountdowns"',
  'DROP TABLE "_ListSavedCountdowns"',
  'CREATE INDEX "_SheetSavedCountdowns_B_index" ON "_SheetSavedCountdowns"("B")',
  'ALTER TABLE "_SheetSavedCountdowns" ADD CONSTRAINT "_SheetSavedCountdowns_A_fkey" FOREIGN KEY ("A") REFERENCES "SavedCountdown"("id") ON DELETE CASCADE ON UPDATE CASCADE',
  'ALTER TABLE "_SheetSavedCountdowns" ADD CONSTRAINT "_SheetSavedCountdowns_B_fkey" FOREIGN KEY ("B") REFERENCES "List"("id") ON DELETE CASCADE ON UPDATE CASCADE',
  ...renamesUndone(LIST_ID_RENAME_MIGRATION, LIST_RENAME_MIGRATION),
];

/** A saved view of the items of a shopping list holding the column of the lists wherever a column id is kept. */
const ITEMS_VIEW = (column: string) => ({
  columnOrder: ['label', column],
  hiddenColumns: [column],
  columnSizing: { [column]: 180 },
  sorting: [{ id: column, desc: false }],
  groupBy: column,
  filter: { op: 'and', children: [{ field: column, operator: 'contains', value: 'sheets' }] },
});

/** What the test reads once the migration has run. */
interface After {
  lists: { id: string; label: string; portions: number | null }[];
  items: { id: string; listId: string; label: string | null; childListId: string | null }[];
  links: { listId: string; taskId: string | null }[];
  categories: { A: string; B: string }[];
  savedTimers: { A: string; B: string }[];
  shares: { itemId: string; listId: string | null; label: string }[];
  checklistShares: { itemId: string; listId: string | null; label: string }[];
  members: { A: string; B: string }[];
  relations: { A: string; B: string }[];
  comments: { listItemId: string | null }[];
  movements: { listId: string | null }[];
  timers: { listId: string | null; path: string | null }[];
  rings: { path: string | null }[];
  views: { id: string; tableKey: string | null; config: unknown }[];
  tableColumns: Record<string, unknown> | null;
  oldTables: number;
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
 * Runs the migration over the rows of a workspace written as before it (in a transaction rolled back), and reads them.
 * @param {string} workspaceId Workspace of the rows.
 * @param {(tx: Prisma.TransactionClient) => Promise<void>} write Rows of before.
 * @returns {Promise<After>} Rows after.
 */
function migrated(workspaceId: string, write: (tx: Prisma.TransactionClient) => Promise<void>): Promise<After> {
  return migratedRows(LIST_RENAME_MIGRATION, BEFORE, write, async (tx) => ({
    lists: await rowsOf(tx, `SELECT "id", "label", "portions" FROM "List" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId),
    items: await rowsOf(tx, `SELECT "id", "listId", "label", "childListId" FROM "ListItem" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId),
    links: await rowsOf(tx, `SELECT "listId", "taskId" FROM "ListLink" WHERE "workspaceId" = $1`, workspaceId),
    categories: await rowsOf(tx, `SELECT c."A", c."B" FROM "_ListCategories" c JOIN "List" l ON l."id" = c."A" WHERE l."workspaceId" = $1`, workspaceId),
    savedTimers: await rowsOf(tx, `SELECT c."A", c."B" FROM "_ListSavedCountdowns" c JOIN "List" l ON l."id" = c."A" WHERE l."workspaceId" = $1`, workspaceId),
    shares: await rowsOf(tx, `SELECT "itemId", "listId", "label" FROM "ShoppingItemSource" WHERE "workspaceId" = $1`, workspaceId),
    checklistShares: await rowsOf(tx, `SELECT "itemId", "listId", "label" FROM "ChecklistItemSource" WHERE "workspaceId" = $1`, workspaceId),
    members: await rowsOf(tx, `SELECT m."A", m."B" FROM "_ListItemMembers" m JOIN "ListItem" i ON i."id" = m."B" WHERE i."workspaceId" = $1`, workspaceId),
    relations: await rowsOf(tx, `SELECT r."A", r."B" FROM "_ListItemRelations" r JOIN "ListItem" i ON i."id" = r."A" WHERE i."workspaceId" = $1`, workspaceId),
    comments: await rowsOf(tx, `SELECT "listItemId" FROM "Comment" WHERE "workspaceId" = $1`, workspaceId),
    movements: await rowsOf(tx, `SELECT "listId" FROM "StockMovement" WHERE "workspaceId" = $1`, workspaceId),
    timers: await rowsOf(tx, `SELECT "listId", "path" FROM "Countdown" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId),
    rings: await rowsOf(tx, `SELECT "path" FROM "AlarmRing" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId),
    views: await rowsOf(tx, `SELECT "id", "tableKey", "config" FROM "TaskView" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId),
    tableColumns: (await rowsOf<{ tableColumns: Record<string, unknown> | null }>(tx, `SELECT "tableColumns" FROM "Workspace" WHERE "id" = $1`, workspaceId))[0]?.tableColumns ?? null,
    oldTables: Number(
      ((await tx.$queryRawUnsafe(`SELECT count(*) AS n FROM information_schema.tables WHERE table_name IN ('Sheet', 'SheetItem', 'SheetLink', 'SheetCategory', '_SheetSavedCountdowns')`)) as { n: unknown }[])[0].n,
    ),
  }));
}

describe('migration des noms des listes', () => {
  it('renames the tables and columns of the lists keeping every row, turns the join table of their saved timers round, and moves the values stored to the new names', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const after = await migrated(workspaceId, async (tx) => {
      /**
       * Runs a statement in the workspace of the test.
       * @param {string} sql Statement, the workspace as `$1`.
       * @param {unknown[]} values Other values (`$2`…).
       * @returns {Promise<number>} Rows written.
       */
      const run = (sql: string, ...values: unknown[]) => tx.$executeRawUnsafe(sql, workspaceId, ...values);
      await run(`INSERT INTO "Sheet" ("id", "label", "portions", "updatedAt", "workspaceId") VALUES ('t-crepes', 'Crêpes', 4, now(), $1), ('t-picnic', 'Pique-nique', NULL, now(), $1)`);
      await run(
        `INSERT INTO "SheetItem" ("id", "sheetId", "label", "childSheetId", "multiplier", "workspaceId") VALUES ('t-flour', 't-crepes', 'Farine', NULL, NULL, $1), ('t-in', 't-picnic', NULL, 't-crepes', 2, $1)`,
      );
      await run(`INSERT INTO "SheetCategory" ("id", "label", "color", "workspaceId") VALUES ('t-recipes', 'Recettes', '#fa5252', $1)`);
      await run(`INSERT INTO "_SheetCategories" ("A", "B") VALUES ('t-crepes', 't-recipes')`);
      await run(`INSERT INTO "SavedCountdown" ("id", "label", "color", "minutes", "workspaceId") VALUES ('t-oven', 'Four', '#228be6', 20, $1)`);
      await run(`INSERT INTO "_SheetSavedCountdowns" ("A", "B") VALUES ('t-oven', 't-crepes')`);
      await run(`INSERT INTO "Task" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-task', 'Goûter', now(), $1)`);
      // Whom an item is for: a member and a relation.
      await run(`INSERT INTO "Contributor" ("id", "name", "handle", "workspaceId") VALUES ('t-tom', 'Tom', 't-tom', $1)`);
      await run(`INSERT INTO "TreasuryRelation" ("id", "name", "workspaceId") VALUES ('t-grandma', 'Mamie', $1)`);
      await run(`INSERT INTO "_SheetItemMembers" ("A", "B") VALUES ('t-tom', 't-flour')`);
      await run(`INSERT INTO "_SheetItemRelations" ("A", "B") VALUES ('t-flour', 't-grandma')`);
      // A checklist of the task made of a list.
      await run(`INSERT INTO "Checklist" ("id", "taskId", "workspaceId") VALUES ('t-checklist', 't-task', $1)`);
      await run(`INSERT INTO "ChecklistItem" ("id", "listId", "label", "workspaceId") VALUES ('t-check-flour', 't-checklist', 'Farine', $1)`);
      await run(`INSERT INTO "ChecklistItemSource" ("id", "itemId", "sheetId", "label", "workspaceId") VALUES ('t-check-share', 't-check-flour', 't-crepes', 'Crêpes', $1)`);
      await run(`INSERT INTO "SheetLink" ("id", "sheetId", "taskId", "workspaceId") VALUES ('t-link', 't-picnic', 't-task', $1)`);
      await run(`INSERT INTO "ShoppingList" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-list', 'Courses', now(), $1)`);
      await run(`INSERT INTO "ShoppingItem" ("id", "listId", "holderId", "label", "workspaceId") VALUES ('t-milk', 't-list', 't-list', 'Lait', $1)`);
      await run(`INSERT INTO "ShoppingItemSource" ("id", "itemId", "sheetId", "label", "workspaceId") VALUES ('t-share', 't-milk', 't-crepes', 'Crêpes', $1)`);
      await run(`INSERT INTO "Comment" ("id", "body", "sheetItemId", "updatedAt", "workspaceId") VALUES ('t-comment', 'Bio', 't-flour', now(), $1)`);
      await run(`INSERT INTO "ShoppingProduct" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-flour-p', 'Farine', now(), $1)`);
      await run(`INSERT INTO "StockMovement" ("id", "productId", "kind", "quantity", "sheetId", "workspaceId") VALUES ('t-move', 't-flour-p', 'CONSUMPTION', -1, 't-crepes', $1)`);
      await run(`INSERT INTO "User" ("id", "username", "email", "passwordHash", "updatedAt") VALUES ('t-user', 't-list-rename', 't-list-rename@example.org', '-', now())`);
      await run(
        `INSERT INTO "Countdown" ("id", "userId", "durationSeconds", "sheetId", "path", "updatedAt", "workspaceId") VALUES
         ('t-timer', 't-user', 1200, 't-crepes', '/sheets/t-crepes', now(), $1), ('t-timer-task', 't-user', 600, NULL, '/tasks/t-task', now(), $1)`,
      );
      await run(`INSERT INTO "AlarmRing" ("id", "userId", "key", "title", "path", "dueAt", "updatedAt", "workspaceId") VALUES ('t-ring', 't-user', 'countdown:t-timer', 'Four', '/sheets/t-crepes', now(), now(), $1)`);
      // Views of the tables of the lists and of the items of a shopping list or an order, and their column defaults, as they were stored.
      await run(
        `INSERT INTO "TaskView" ("id", "label", "kind", "tableKey", "config", "updatedAt", "workspaceId") VALUES
         ('t-view-items', 'Une liste', 'TABLE', 'sheet-items', '{"groupBy": "label"}', now(), $1),
         ('t-view-lists', 'Listes', 'TABLE', 'sheets', '{"groupBy": "categories"}', now(), $1),
         ('t-view-order', 'Commande', 'TABLE', 'shopping-order', $2::jsonb, now(), $1),
         ('t-view-shopping', 'Courses', 'TABLE', 'shopping-list', $2::jsonb, now(), $1),
         ('t-view-tasks', 'Tâches', 'TABLE', 'tasks', $2::jsonb, now(), $1)`,
        JSON.stringify(ITEMS_VIEW('sheets')),
      );
      await run(
        `UPDATE "Workspace" SET "tableColumns" = $2::jsonb WHERE "id" = $1`,
        JSON.stringify({
          sheets: { columnOrder: ['label'], hiddenColumns: [] },
          'sheet-items': { columnOrder: ['product'], hiddenColumns: [] },
          'shopping-list': { columnOrder: ['label', 'sheets'], hiddenColumns: ['sheets'] },
          'shopping-order': { columnOrder: ['sheets'], hiddenColumns: [] },
        }),
      );
    });
    expect(after.oldTables).toBe(0);
    expect(after.lists).toEqual([
      { id: 't-crepes', label: 'Crêpes', portions: 4 },
      { id: 't-picnic', label: 'Pique-nique', portions: null },
    ]);
    expect(after.items).toEqual([
      { id: 't-flour', listId: 't-crepes', label: 'Farine', childListId: null },
      { id: 't-in', listId: 't-picnic', label: null, childListId: 't-crepes' },
    ]);
    expect(after.links).toEqual([{ listId: 't-picnic', taskId: 't-task' }]);
    expect(after.categories).toEqual([{ A: 't-crepes', B: 't-recipes' }]);
    // The list is `A` now, the saved timer `B`.
    expect(after.savedTimers).toEqual([{ A: 't-crepes', B: 't-oven' }]);
    expect(after.shares).toEqual([{ itemId: 't-milk', listId: 't-crepes', label: 'Crêpes' }]);
    expect(after.checklistShares).toEqual([{ itemId: 't-check-flour', listId: 't-crepes', label: 'Crêpes' }]);
    expect(after.members).toEqual([{ A: 't-tom', B: 't-flour' }]);
    expect(after.relations).toEqual([{ A: 't-flour', B: 't-grandma' }]);
    expect(after.comments).toEqual([{ listItemId: 't-flour' }]);
    expect(after.movements).toEqual([{ listId: 't-crepes' }]);
    expect(after.timers).toEqual([
      { listId: 't-crepes', path: '/lists/t-crepes' },
      { listId: null, path: '/tasks/t-task' },
    ]);
    expect(after.rings).toEqual([{ path: '/lists/t-crepes' }]);
    expect(after.views).toEqual([
      { id: 't-view-items', tableKey: 'list-items', config: { groupBy: 'label' } },
      { id: 't-view-lists', tableKey: 'lists', config: { groupBy: 'categories' } },
      // The column renamed wherever its id is kept; a filter value is a value, not a column.
      { id: 't-view-order', tableKey: 'shopping-order', config: ITEMS_VIEW('lists') },
      { id: 't-view-shopping', tableKey: 'shopping-list', config: ITEMS_VIEW('lists') },
      // Another table keeps its ids.
      { id: 't-view-tasks', tableKey: 'tasks', config: ITEMS_VIEW('sheets') },
    ]);
    expect(after.tableColumns).toEqual({
      lists: { columnOrder: ['label'], hiddenColumns: [] },
      'list-items': { columnOrder: ['product'], hiddenColumns: [] },
      'shopping-list': { columnOrder: ['label', 'lists'], hiddenColumns: ['lists'] },
      'shopping-order': { columnOrder: ['lists'], hiddenColumns: [] },
    });
  });

  it('keeps the checks of the lists under their new names', async () => {
    const { id: workspaceId } = await freshWorkspace();
    /**
     * Runs a statement in the workspace of the test.
     * @param {Prisma.TransactionClient} tx Transaction.
     * @param {string} sql Statement, the workspace as `$1`.
     * @returns {Promise<number>} Rows written.
     */
    const run = (tx: Prisma.TransactionClient, sql: string) => tx.$executeRawUnsafe(sql, workspaceId);
    const refused = migratedRows(
      LIST_RENAME_MIGRATION,
      BEFORE,
      async (tx) => {
        await run(tx, `INSERT INTO "Sheet" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-suitcase', 'Valise', now(), $1)`);
      },
      (tx) => run(tx, `INSERT INTO "ListItem" ("id", "listId", "childListId", "multiplier", "workspaceId") VALUES ('t-line', 't-suitcase', 't-suitcase', 1, $1)`),
    );
    await expect(refused).rejects.toThrow(/ListItem_not_itself_check/);
  });
});
