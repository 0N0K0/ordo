import { describe, expect, it } from 'vitest';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows } from './migration-run';

// The migration that leaves the stock without inventories and the products without quantity nor date: its own SQL
// (read from the migration file, never copied here) run over inventories, movements, lots, products and saved views
// written as they were before it, on the database as it was right before it (`migratedRows`: all in one transaction rolled back afterwards; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261213100000_stock_without_counts';

/** Rows read after the migration. */
interface After {
  movements: { id: string; kind: string; quantity: string; lotId: string | null; note: string | null }[];
  lots: { id: string; quantity: string; expiresAt: string | null }[];
  products: { id: string; missing: boolean; renewal: string }[];
  countsTable: number;
  productColumns: string[];
  kinds: string[];
}

describe('migration du stock sans comptages', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('makes the movements of the inventories corrections, keeps the lots, drops the inventories and the quantity and date of the products', async () => {
    const workspace = await freshWorkspace();
    const after = await migratedRows<After>(
      MIGRATION,
      async (tx) => {
        /**
         * Runs a statement in the workspace of the test.
         * @param {string} sql Statement.
         * @returns {Promise<number>} Rows written.
         */
        const run = (sql: string) => tx.$executeRawUnsafe(sql, workspace.id);
        await run(
          `INSERT INTO "ShoppingProduct" ("id", "label", "quantity", "expiresAt", "missing", "renewal", "stockTracked", "updatedAt", "workspaceId") VALUES
           ('t-milk', 'Lait', 6, '2026-12-20', false, 'REGULAR', true, now(), $1),
           ('t-salt', 'Sel', NULL, NULL, true, 'REGULAR', false, now(), $1)`,
        );
        await run(`INSERT INTO "StockLot" ("id", "productId", "quantity", "expiresAt", "workspaceId") VALUES ('t-lot', 't-milk', 2, '2026-12-25', $1)`);
        await run(`INSERT INTO "StockCount" ("id", "note", "workspaceId") VALUES ('t-fridge', 'Inventaire du frigo.', $1), ('t-bare', '  ', $1)`);
        await run(
          `INSERT INTO "StockMovement" ("id", "productId", "lotId", "kind", "quantity", "note", "countId", "workspaceId") VALUES
           ('t-counted', 't-milk', 't-lot', 'COUNT', -1, NULL, 't-fridge', $1),
           ('t-bare-count', 't-milk', 't-lot', 'COUNT', 1, NULL, 't-bare', $1),
           ('t-start', 't-milk', 't-lot', 'COUNT', 2, 'Quantité de départ', NULL, $1),
           ('t-lost', 't-milk', NULL, 'COUNT', -0.5, NULL, NULL, $1),
           ('t-bought', 't-milk', 't-lot', 'PURCHASE', 6, 'Marché', NULL, $1)`,
        );
      },
      async (tx) => ({
        movements: await tx.$queryRawUnsafe<After['movements']>(
          `SELECT "id", "kind"::text AS "kind", "quantity"::text AS "quantity", "lotId", "note" FROM "StockMovement" WHERE "workspaceId" = $1 ORDER BY "id"`,
          workspace.id,
        ),
        lots: await tx.$queryRawUnsafe<After['lots']>(`SELECT "id", "quantity"::text AS "quantity", "expiresAt"::text AS "expiresAt" FROM "StockLot" WHERE "workspaceId" = $1`, workspace.id),
        products: await tx.$queryRawUnsafe<After['products']>(`SELECT "id", "missing", "renewal"::text AS "renewal" FROM "ShoppingProduct" WHERE "workspaceId" = $1 ORDER BY "id"`, workspace.id),
        countsTable: Number((await tx.$queryRawUnsafe<{ count: bigint }[]>(`SELECT count(*) AS "count" FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'StockCount'`))[0]?.count ?? 0),
        productColumns: (
          await tx.$queryRawUnsafe<{ column_name: string }[]>(
            `SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'ShoppingProduct' AND column_name IN ('quantity', 'expiresAt') ORDER BY column_name`,
          )
        ).map((row) => row.column_name),
        kinds: (
          await tx.$queryRawUnsafe<{ enumlabel: string }[]>(
            `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace
             WHERE t.typname = 'StockMovementKind' AND n.nspname = current_schema() ORDER BY e.enumsortorder`,
          )
        ).map((row) => row.enumlabel),
      }),
    );
    // Every movement of an inventory becomes a correction, its quantity and lot kept, the inventory in its note.
    expect(after.movements).toEqual([
      { id: 't-bare-count', kind: 'CORRECTION', quantity: '1.000', lotId: 't-lot', note: 'Comptage' },
      { id: 't-bought', kind: 'PURCHASE', quantity: '6.000', lotId: 't-lot', note: 'Marché' },
      { id: 't-counted', kind: 'CORRECTION', quantity: '-1.000', lotId: 't-lot', note: 'Comptage : Inventaire du frigo.' },
      { id: 't-lost', kind: 'CORRECTION', quantity: '-0.500', lotId: null, note: 'Comptage' },
      { id: 't-start', kind: 'CORRECTION', quantity: '2.000', lotId: 't-lot', note: 'Quantité de départ' },
    ]);
    // The quantities in stock do not change.
    expect(after.lots).toEqual([{ id: 't-lot', quantity: '2.000', expiresAt: '2026-12-25' }]);
    expect(after.products).toEqual([
      { id: 't-milk', missing: false, renewal: 'REGULAR' },
      { id: 't-salt', missing: true, renewal: 'REGULAR' },
    ]);
    expect(after.countsTable).toBe(0);
    expect(after.productColumns).toEqual([]);
    expect(after.kinds).toEqual(['PURCHASE', 'CONSUMPTION', 'LOSS', 'CORRECTION', 'RETURN']);
  });

  it('follows the columns of the stock and of the products in the saved views and the column defaults, the views of the tables gone deleted', async () => {
    const workspace = await freshWorkspace();
    /** A saved view of the stock: its date of expiry (`expiry`), its lots and its unit everywhere a column is kept. */
    const stock = {
      columnOrder: ['label', 'lots', 'expiry', 'unit', 'quantity'],
      hiddenColumns: ['lots', 'note'],
      columnSizing: { expiry: 160, unit: 90, label: 220 },
      footer: { lots: 'count', value: 'sum' },
      sorting: [{ id: 'expiry', desc: false }, { id: 'unit', desc: true }],
      groupBy: 'unit',
      filter: { kind: 'group', mode: 'and', children: [{ field: 'expiry', op: 'isNotEmpty' }, { field: 'lots', op: 'gt', value: 1 }] },
    };
    /** A saved view of the products: its quantity and its date. */
    const products = { columnOrder: ['label', 'quantity', 'expiresAt', 'unit'], hiddenColumns: ['expiresAt'], groupBy: 'category', filter: { field: 'quantity', op: 'gt', value: 1 } };
    const after = await migratedRows<{ views: { tableKey: string; config: Record<string, unknown> }[]; columns: Record<string, unknown> }>(
      MIGRATION,
      async (tx) => {
        for (const [tableKey, config] of [
          ['stock', stock],
          ['shopping-products', products],
          ['stock-lots', { columnOrder: ['quantity'] }],
          ['stock-counts', {}],
          ['stock-count', {}],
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
          JSON.stringify({ stock: { columnOrder: ['expiry', 'unit'], hiddenColumns: ['lots'] }, 'shopping-products': { columnOrder: ['quantity', 'label'] }, 'stock-lots': { columnOrder: [] }, tasks: { columnOrder: ['label'] } }),
          workspace.id,
        );
      },
      async (tx) => ({
        views: await tx.$queryRawUnsafe<{ tableKey: string; config: Record<string, unknown> }[]>(`SELECT "tableKey", "config" FROM "TaskView" WHERE "workspaceId" = $1 ORDER BY "tableKey"`, workspace.id),
        columns: (await tx.$queryRawUnsafe<{ tableColumns: Record<string, unknown> }[]>(`SELECT "tableColumns" FROM "Workspace" WHERE "id" = $1`, workspace.id))[0]!.tableColumns,
      }),
    );
    expect(after.views).toEqual([
      { tableKey: 'shopping-products', config: { columnOrder: ['label', 'unit'], hiddenColumns: [], groupBy: 'category' } },
      {
        tableKey: 'stock',
        config: {
          columnOrder: ['label', 'expiresAt', 'quantity'],
          hiddenColumns: ['note'],
          columnSizing: { expiresAt: 160, label: 220 },
          footer: { value: 'sum' },
          sorting: [{ id: 'expiresAt', desc: false }],
          groupBy: null,
          filter: { kind: 'group', mode: 'and', children: [{ field: 'expiresAt', op: 'isNotEmpty' }] },
        },
      },
    ]);
    expect(after.columns).toEqual({ stock: { columnOrder: ['expiresAt'], hiddenColumns: [] }, 'shopping-products': { columnOrder: ['label'] }, tasks: { columnOrder: ['label'] } });
  });
});
