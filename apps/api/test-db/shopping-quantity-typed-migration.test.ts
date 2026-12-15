import { describe, expect, it } from 'vitest';
import { itemsToBuy } from '../src/services/shopping/list-stock';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows } from './migration-run';

// The migration that makes the quantity typed by hand of an item replace its computed quantity: its own SQL (read from
// the migration file, never copied here) run over items, stock and saved views written as they were before it, on the
// database as it was right before it; the items then read by today's services, after every later migration
// (`migratedRows`: all in one transaction rolled back afterwards; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261213120000_shopping_quantity_typed';

describe('migration de la quantité tapée à la main d’un élément', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('keeps what every item not bought yet is to buy: typed by hand when it would change, computed otherwise', async () => {
    const workspace = await freshWorkspace();
    const after = await migratedRows(
      MIGRATION,
      async (tx) => {
        /**
         * Runs a statement in the workspace of the test.
         * @param {string} sql Statement.
         * @returns {Promise<number>} Rows written.
         */
        const run = (sql: string) => tx.$executeRawUnsafe(sql, workspace.id);
        await run(
          `INSERT INTO "ShoppingProduct" ("id", "label", "stockTracked", "updatedAt", "workspaceId") VALUES
           ('t-flour', 'Farine', true, now(), $1), ('t-salt', 'Sel', false, now(), $1), ('t-rice', 'Riz', true, now(), $1), ('t-oil', 'Huile', true, now(), $1)`,
        );
        // 5 of flour in stock, 2 of them claimed by the purchase that entered them; 10 of rice; 4 of oil, 2 of them
        // from a purchase typed 2 whose list asks for 1 (it claims 3).
        await run(`INSERT INTO "StockLot" ("id", "productId", "quantity", "workspaceId") VALUES ('t-lot', 't-flour', 5, $1), ('t-rice-lot', 't-rice', 10, $1), ('t-oil-lot', 't-oil', 4, $1)`);
        await run(`INSERT INTO "ShoppingList" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-list', 'Courses', now(), $1)`);
        await run(
          `INSERT INTO "ShoppingItem" ("id", "shoppingListId", "holderId", "productId", "label", "quantity", "wanted", "purchasedAt", "position", "workspaceId") VALUES
           ('t-bought', 't-list', 't-list', 't-flour', 'Farine', 2, 2, now(), 0, $1),
           ('t-typed', 't-list', 't-list', 't-flour', 'Farine', NULL, 3, NULL, 1, $1),
           ('t-computed', 't-list', 't-list', 't-flour', 'Farine', NULL, NULL, NULL, 2, $1),
           ('t-last', 't-list', 't-list', 't-flour', 'Farine', NULL, 1, NULL, 3, $1),
           ('t-salt', 't-list', 't-list', 't-salt', 'Sel', NULL, 1, NULL, 4, $1),
           ('t-rice-asked', 't-list', 't-list', 't-rice', 'Riz', NULL, NULL, NULL, 5, $1),
           ('t-rice-covered', 't-list', 't-list', 't-rice', 'Riz', NULL, 1, NULL, 6, $1),
           ('t-oil-bought', 't-list', 't-list', 't-oil', 'Huile', 2, 2, now(), 7, $1),
           ('t-oil-asked', 't-list', 't-list', 't-oil', 'Huile', NULL, NULL, NULL, 8, $1)`,
        );
        await run(
          `INSERT INTO "ShoppingItemSource" ("id", "itemId", "label", "needed", "position", "workspaceId") VALUES
           ('t-s1', 't-typed', 'Crêpes', 2, 0, $1), ('t-s2', 't-computed', 'Gaufres', 2, 0, $1), ('t-s3', 't-salt', 'Pain', 2, 0, $1),
           ('t-s4', 't-rice-asked', 'Risotto', 2, 0, $1), ('t-s5', 't-rice-covered', 'Paëlla', 1, 0, $1),
           ('t-s6', 't-oil-bought', 'Salade', 1, 0, $1), ('t-s7', 't-oil-asked', 'Frites', 2, 0, $1)`,
        );
        await run(
          `INSERT INTO "StockMovement" ("id", "productId", "kind", "quantity", "shoppingItemId", "workspaceId") VALUES
           ('t-move', 't-flour', 'PURCHASE', 2, 't-bought', $1), ('t-oil-move', 't-oil', 'PURCHASE', 2, 't-oil-bought', $1)`,
        );
      },
      async (tx) => {
        const toBuy = await itemsToBuy(['t-list'], tx);
        const items = await tx.$queryRawUnsafe<{ id: string; typedQuantity: string | null; stockTaken: string | null }[]>(
          `SELECT "id", "typedQuantity"::text AS "typedQuantity", "stockTaken"::text AS "stockTaken" FROM "ShoppingItem" WHERE "workspaceId" = $1 ORDER BY "position"`,
          workspace.id,
        );
        return items.map((item) => [item.id, item.typedQuantity, item.stockTaken, toBuy.get(item.id)?.quantity ?? null]);
      },
      { later: true },
    );
    // What each item not bought yet was to buy before: flour, 3 free (5 less the 2 claimed) for what they want in all
    // in their order: 3 typed + 2 asked: 2; 2 asked: 2; 1 typed: 1; salt (not counted against a stock): 1 typed + 2
    // asked: 3; rice, 10 free: 2 asked: 0, then 1 typed + 1 asked: 0.
    // After: the same. Those typed get it typed; the computed flour would now be 1 (the item before it takes only what
    // its list asks for): typed 2; the computed rice stays 0, computed; the rice typed and covered is typed 0. Oil: the
    // purchase typed 2 with a list asking for 1 took 1 of the stock: it still claims 3, 1 free, the item asking for 2
    // still buys 1, computed. A purchase typed took what its lists ask for (none: 0).
    expect(after).toEqual([
      ['t-bought', '2.00000', '0.00000', null],
      ['t-typed', '2.00000', null, 2],
      ['t-computed', '2.00000', null, 2],
      ['t-last', '1.00000', null, 1],
      ['t-salt', '3.00000', null, 3],
      ['t-rice-asked', null, null, 0],
      ['t-rice-covered', '0.00000', null, 0],
      ['t-oil-bought', '2.00000', '1.00000', null],
      ['t-oil-asked', null, null, 1],
    ]);
  });

  it('merges « Quantité voulue » into « Quantité » in the saved views and the column defaults of the items', async () => {
    const workspace = await freshWorkspace();
    const list = {
      columnOrder: ['label', 'quantity', 'wanted', 'unit'],
      hiddenColumns: ['quantity', 'note'],
      columnSizing: { wanted: 120, label: 220 },
      footer: { wanted: 'sum', quantity: 'count' },
      sorting: [{ id: 'wanted', desc: true }],
      groupBy: 'wanted',
      filter: { kind: 'group', mode: 'and', children: [{ field: 'wanted', op: 'gt', value: 1 }, { field: 'label', op: 'isNotEmpty' }] },
    };
    const order = { columnOrder: ['wanted', 'label'], hiddenColumns: ['wanted', 'quantity'], sorting: [{ id: 'quantity', desc: false }, { id: 'wanted', desc: true }] };
    const after = await migratedRows<{ views: { tableKey: string; config: Record<string, unknown> }[]; columns: Record<string, unknown> }>(
      MIGRATION,
      async (tx) => {
        for (const [tableKey, config] of [
          ['shopping-list', list],
          ['shopping-order', order],
          ['stock', { columnOrder: ['wanted'] }],
        ] as const)
          await tx.$executeRawUnsafe(
            `INSERT INTO "TaskView" ("id", "label", "kind", "tableKey", "config", "updatedAt", "workspaceId") VALUES ($1, 'Vue', 'TABLE', $2, $3::jsonb, now(), $4)`,
            `t-${tableKey}`,
            tableKey,
            JSON.stringify(config),
            workspace.id,
          );
        await tx.$executeRawUnsafe(
          `UPDATE "Workspace" SET "tableColumns" = $1::jsonb WHERE "id" = $2`,
          JSON.stringify({ 'shopping-list': { columnOrder: ['wanted', 'label'], hiddenColumns: ['wanted'] }, tasks: { columnOrder: ['wanted'] } }),
          workspace.id,
        );
      },
      async (tx) => ({
        views: await tx.$queryRawUnsafe<{ tableKey: string; config: Record<string, unknown> }[]>(`SELECT "tableKey", "config" FROM "TaskView" WHERE "workspaceId" = $1 ORDER BY "tableKey"`, workspace.id),
        columns: (await tx.$queryRawUnsafe<{ tableColumns: Record<string, unknown> }[]>(`SELECT "tableColumns" FROM "Workspace" WHERE "id" = $1`, workspace.id))[0]!.tableColumns,
      }),
    );
    expect(after.views).toEqual([
      {
        tableKey: 'shopping-list',
        config: {
          columnOrder: ['label', 'quantity', 'unit'],
          // « Quantité voulue » was shown: « Quantité » is.
          hiddenColumns: ['note'],
          columnSizing: { quantity: 120, label: 220 },
          footer: { quantity: 'count' },
          sorting: [{ id: 'quantity', desc: true }],
          groupBy: 'quantity',
          filter: { kind: 'group', mode: 'and', children: [{ field: 'quantity', op: 'gt', value: 1 }, { field: 'label', op: 'isNotEmpty' }] },
        },
      },
      { tableKey: 'shopping-order', config: { columnOrder: ['quantity', 'label'], hiddenColumns: ['quantity'], sorting: [{ id: 'quantity', desc: false }] } },
      { tableKey: 'stock', config: { columnOrder: ['wanted'] } },
    ]);
    expect(after.columns).toEqual({ 'shopping-list': { columnOrder: ['quantity', 'label'], hiddenColumns: [] }, tasks: { columnOrder: ['wanted'] } });
  });
});
