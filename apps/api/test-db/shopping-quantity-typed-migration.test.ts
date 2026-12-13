import { describe, expect, it } from 'vitest';
import { itemsToBuy } from '../src/services/shopping/list-stock';
import { freshWorkspace } from './database';
import { migratedRows } from './migration-run';

// The migration that makes the quantity typed by hand of an item replace its computed quantity: its own SQL (read from
// the migration file, never copied here) run over items, stock and saved views written as they were before it, on the
// database as it was right before it (`migratedRows`: a schema of its own, dropped at the end; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261213120000_shopping_quantity_typed';

describe('migration de la quantité tapée à la main d’un élément', () => {
  it('gives each item not bought yet with a quantity typed by hand what it is to buy today; the others keep theirs', async () => {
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
        await run(`INSERT INTO "ShoppingProduct" ("id", "label", "stockTracked", "updatedAt", "workspaceId") VALUES ('t-flour', 'Farine', true, now(), $1), ('t-salt', 'Sel', false, now(), $1)`);
        // 5 of flour in stock, 2 of them claimed by the purchase that entered them.
        await run(`INSERT INTO "StockLot" ("id", "productId", "quantity", "workspaceId") VALUES ('t-lot', 't-flour', 5, $1)`);
        await run(`INSERT INTO "ShoppingList" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-list', 'Courses', now(), $1)`);
        await run(
          `INSERT INTO "ShoppingItem" ("id", "shoppingListId", "holderId", "productId", "label", "quantity", "wanted", "purchasedAt", "position", "workspaceId") VALUES
           ('t-bought', 't-list', 't-list', 't-flour', 'Farine', 2, 2, now(), 0, $1),
           ('t-typed', 't-list', 't-list', 't-flour', 'Farine', NULL, 3, NULL, 1, $1),
           ('t-computed', 't-list', 't-list', 't-flour', 'Farine', NULL, NULL, NULL, 2, $1),
           ('t-last', 't-list', 't-list', 't-flour', 'Farine', NULL, 1, NULL, 3, $1),
           ('t-salt', 't-list', 't-list', 't-salt', 'Sel', NULL, 1, NULL, 4, $1)`,
        );
        await run(
          `INSERT INTO "ShoppingItemSource" ("id", "itemId", "label", "needed", "position", "workspaceId") VALUES
           ('t-s1', 't-typed', 'Crêpes', 2, 0, $1), ('t-s2', 't-computed', 'Gaufres', 2, 0, $1), ('t-s3', 't-salt', 'Pain', 2, 0, $1)`,
        );
        await run(`INSERT INTO "StockMovement" ("id", "productId", "kind", "quantity", "shoppingItemId", "workspaceId") VALUES ('t-move', 't-flour', 'PURCHASE', 2, 't-bought', $1)`);
      },
      async (tx) => {
        const toBuy = await itemsToBuy(['t-list'], tx);
        const items = await tx.$queryRawUnsafe<{ id: string; wanted: string | null }[]>(`SELECT "id", "wanted"::text AS "wanted" FROM "ShoppingItem" WHERE "workspaceId" = $1 ORDER BY "position"`, workspace.id);
        return items.map((item) => [item.id, item.wanted, toBuy.get(item.id)?.quantity ?? null]);
      },
    );
    // Before: 3 free (5 less the 2 claimed); 3 typed + 2 asked: 2 to buy; then 2 asked: 2; then 1 typed: 1; salt (not
    // counted against a stock): 1 typed + 2 asked: 3. Those typed keep it, typed. The bought one keeps what it had typed
    // (its claim). The computed one: the item before it now takes only what its list asks for (2 of the 3 free): 1.
    expect(after).toEqual([
      ['t-bought', '2.000', null],
      ['t-typed', '2.000', 2],
      ['t-computed', null, 1],
      ['t-last', '1.000', 1],
      ['t-salt', '3.000', 3],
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
