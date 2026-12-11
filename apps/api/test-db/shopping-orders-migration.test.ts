import { describe, expect, it } from 'vitest';
import { createAccount } from '../src/services/treasury/treasury';
import { runInWorkspace } from '../src/workspace-context';
import { createEntry, EMPTY_ENTRY } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';
import { LIST_ID_RENAME_MIGRATION, migratedRows, renamesUndone } from './migration-run';

// The migration that makes orders of the remote orders of the shopping lists (a list paid in a store keeping its link to
// the treasury, an order taking the link of its list): run
// over rows written as they were before it, in one transaction rolled back (the tables and columns of before made
// again for the test only, from the rows of after; nothing stays).

/** The tables and columns of before the migration, made again from those of after (the rows of every workspace kept). */
const BEFORE = [
  ...renamesUndone(LIST_ID_RENAME_MIGRATION),
  'ALTER TABLE "ShoppingList" ADD COLUMN "remote" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "deliveryAddress" TEXT, ADD COLUMN "deliveryLat" DOUBLE PRECISION, ADD COLUMN "deliveryLon" DOUBLE PRECISION',
  'UPDATE "ShoppingList" l SET "entryId" = o."entryId" FROM "ShoppingOrder" o WHERE o."listId" = l."id" AND o."entryId" IS NOT NULL',
  'ALTER TABLE "ShoppingItem" DROP CONSTRAINT "ShoppingItem_deliveryId_orderId_fkey"',
  'ALTER TABLE "ShoppingItem" DROP CONSTRAINT "ShoppingItem_delivery_order_check"',
  'ALTER TABLE "ShoppingDelivery" ADD COLUMN "listId" TEXT',
  'UPDATE "ShoppingDelivery" d SET "listId" = o."listId" FROM "ShoppingOrder" o WHERE o."id" = d."orderId"',
  'DELETE FROM "ShoppingDelivery" WHERE "listId" IS NULL',
  'ALTER TABLE "ShoppingDelivery" DROP COLUMN "orderId", ALTER COLUMN "listId" SET NOT NULL',
  'ALTER TABLE "ShoppingDelivery" ALTER COLUMN "windowFrom" SET DATA TYPE DATE USING "windowFrom"::date, ALTER COLUMN "windowTo" SET DATA TYPE DATE USING "windowTo"::date',
  'CREATE INDEX "ShoppingDelivery_listId_idx" ON "ShoppingDelivery"("listId")',
  'ALTER TABLE "ShoppingDelivery" ADD CONSTRAINT "ShoppingDelivery_listId_fkey" FOREIGN KEY ("listId") REFERENCES "ShoppingList"("id") ON DELETE CASCADE ON UPDATE CASCADE',
  'DELETE FROM "ShoppingItem" WHERE "listId" IS NULL',
  'ALTER TABLE "ShoppingItem" DROP CONSTRAINT "ShoppingItem_holder_check"',
  'ALTER TABLE "ShoppingItem" DROP COLUMN "orderId", DROP COLUMN "holderId", ALTER COLUMN "listId" SET NOT NULL',
  'DROP TABLE "ShoppingOrder"',
];

/** Rows read after the migration. */
interface After {
  orders: { id: string; listId: string; holderId: string; date: string; entryId: string | null; storeId: string | null; number: string | null }[];
  items: { id: string; listId: string; orderId: string | null; holderId: string; deliveryId: string | null }[];
  deliveries: { id: string; orderId: string; address: string | null; lat: number | null; windowFrom: string | null; windowTo: string | null }[];
  lists: { id: string; entryId: string | null }[];
  listColumns: string[];
}

describe('migration des commandes', () => {
  it('makes an order of each list ordered remotely or with deliveries, nothing lost; a list paid in a store keeps its entry', async () => {
    const workspace = await freshWorkspace();
    const entryId = await runInWorkspace(workspace, async () => {
      const { id: accountId } = await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' });
      return (await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-11-03', label: 'Marché', amount: -12, categoryIds: [], methodId: null })).id;
    });
    const after = await migratedRows<After>(
      '20261211090000_shopping_orders',
      BEFORE,
      async (tx) => {
        /**
         * Runs a statement in the workspace of the test.
         * @param {string} sql Statement.
         * @param {...string} values Its other values ($2…). Optional.
         * @returns {Promise<number>} Rows written.
         */
        const run = (sql: string, ...values: string[]) => tx.$executeRawUnsafe(sql, workspace.id, ...values);
        await run(
          `INSERT INTO "ShoppingList" ("id", "label", "remote", "deliveryAddress", "deliveryLat", "deliveryLon", "entryId", "createdAt", "updatedAt", "workspaceId") VALUES
           ('t-drive', 'Drive', true, '1 rue des Lilas', 48.8, 2.3, NULL, '2026-11-30T23:30:00Z', now(), $1),
           ('t-remote-empty', 'Colis', true, '2 rue des Roses', NULL, NULL, NULL, '2026-11-20T10:00:00Z', now(), $1),
           ('t-market', 'Marché', false, NULL, NULL, NULL, $2, '2026-11-01T10:00:00Z', now(), $1),
           ('t-plain', 'Courses', false, NULL, NULL, NULL, NULL, '2026-11-01T10:00:00Z', now(), $1),
           ('t-summer', 'Été', true, NULL, NULL, NULL, NULL, '2026-07-14T22:30:00Z', now(), $1),
           ('t-paid-drive', 'Drive payé', true, NULL, NULL, NULL, $2, '2026-11-02T10:00:00Z', now(), $1),
           ('t-paid-relay', 'Relais payé', false, NULL, NULL, NULL, $2, '2026-11-02T10:00:00Z', now(), $1)`,
          entryId,
        );
        await run(
          `INSERT INTO "ShoppingDelivery" ("id", "listId", "pickup", "windowFrom", "windowTo", "address", "lat", "lon", "position", "workspaceId") VALUES
           ('t-parcel', 't-drive', false, '2026-12-10', '2026-12-12', NULL, NULL, NULL, 0, $1),
           ('t-relay', 't-drive', true, NULL, NULL, 'Relais du marché', 48.9, 2.4, 1, $1),
           ('t-july', 't-summer', false, '2026-07-20', NULL, NULL, NULL, NULL, 0, $1),
           ('t-locker', 't-paid-relay', true, NULL, NULL, 'Consigne', NULL, NULL, 0, $1)`,
        );
        await run(
          `INSERT INTO "ShoppingItem" ("id", "listId", "label", "deliveryId", "position", "workspaceId") VALUES
           ('t-milk', 't-drive', 'Lait', 't-parcel', 0, $1), ('t-bread', 't-drive', 'Pain', NULL, 1, $1),
           ('t-leeks', 't-market', 'Poireaux', NULL, 0, $1), ('t-rice', 't-plain', 'Riz', NULL, 0, $1),
           ('t-coffee', 't-paid-drive', 'Café', NULL, 0, $1),
           ('t-eggs', 't-paid-relay', 'Œufs', 't-locker', 0, $1)`,
        );
      },
      async (tx) => {
        /**
         * Rows of the test read by a query.
         * @param {string} sql Query.
         * @returns {Promise<T[]>} Rows.
         */
        const read = <T,>(sql: string) => tx.$queryRawUnsafe<T[]>(sql, workspace.id);
        return {
          orders: await read(`SELECT "id", "listId", "holderId", to_char("date", 'YYYY-MM-DD') AS "date", "entryId", "storeId", "number" FROM "ShoppingOrder" WHERE "workspaceId" = $1 ORDER BY "id"`),
          lists: await read(`SELECT "id", "entryId" FROM "ShoppingList" WHERE "workspaceId" = $1 ORDER BY "id"`),
          items: await read(`SELECT "id", "listId", "orderId", "holderId", "deliveryId" FROM "ShoppingItem" WHERE "workspaceId" = $1 ORDER BY "id"`),
          deliveries: await read(
            `SELECT "id", "orderId", "address", "lat", to_char("windowFrom", 'YYYY-MM-DD"T"HH24:MI') AS "windowFrom", to_char("windowTo", 'YYYY-MM-DD"T"HH24:MI') AS "windowTo" FROM "ShoppingDelivery" WHERE "workspaceId" = $1 ORDER BY "id"`,
          ),
          listColumns: (await tx.$queryRawUnsafe<{ column_name: string }[]>(`SELECT column_name FROM information_schema.columns WHERE table_name = 'ShoppingList' ORDER BY column_name`)).map((row) => row.column_name),
        };
      },
    );
    // The drive, made on the 1st of December in Paris (UTC+1); the summer one, on the 15th of July (UTC+2); the paid
    // drive, on the day of its entry, which it takes from its list; the market (paid in a store) and the plain list, no
    // order. The holder of each, its list.
    expect(after.orders).toEqual([
      { id: 'ot-drive', listId: 't-drive', holderId: 't-drive', date: '2026-12-01', entryId: null, storeId: null, number: null },
      { id: 'ot-paid-drive', listId: 't-paid-drive', holderId: 't-paid-drive', date: '2026-11-03', entryId, storeId: null, number: null },
      { id: 'ot-paid-relay', listId: 't-paid-relay', holderId: 't-paid-relay', date: '2026-11-03', entryId, storeId: null, number: null },
      { id: 'ot-remote-empty', listId: 't-remote-empty', holderId: 't-remote-empty', date: '2026-11-20', entryId: null, storeId: null, number: null },
      { id: 'ot-summer', listId: 't-summer', holderId: 't-summer', date: '2026-07-15', entryId: null, storeId: null, number: null },
    ]);
    // The market keeps its entry; the paid drive and the paid relay (not remote, with a delivery) leave it to their order:
    // the entry pays their items once.
    expect(after.lists.filter((list) => list.entryId !== null)).toEqual([{ id: 't-market', entryId }]);
    // Every item of a list made an order is in it, its delivery kept; those of the market and the plain list in none;
    // the holder of each, its list.
    expect(after.items).toEqual([
      { id: 't-bread', listId: 't-drive', orderId: 'ot-drive', holderId: 't-drive', deliveryId: null },
      { id: 't-coffee', listId: 't-paid-drive', orderId: 'ot-paid-drive', holderId: 't-paid-drive', deliveryId: null },
      { id: 't-eggs', listId: 't-paid-relay', orderId: 'ot-paid-relay', holderId: 't-paid-relay', deliveryId: 't-locker' },
      { id: 't-leeks', listId: 't-market', orderId: null, holderId: 't-market', deliveryId: null },
      { id: 't-milk', listId: 't-drive', orderId: 'ot-drive', holderId: 't-drive', deliveryId: 't-parcel' },
      { id: 't-rice', listId: 't-plain', orderId: null, holderId: 't-plain', deliveryId: null },
    ]);
    // The parcel takes the place of its list and its days in Paris (UTC: an hour earlier in December, two in July, a
    // start alone kept alone); the relay keeps its place; the remote list without delivery gets one at its place.
    expect(after.deliveries).toEqual([
      { id: 'dt-remote-empty', orderId: 'ot-remote-empty', address: '2 rue des Roses', lat: null, windowFrom: null, windowTo: null },
      { id: 't-july', orderId: 'ot-summer', address: null, lat: null, windowFrom: '2026-07-19T22:00', windowTo: null },
      { id: 't-locker', orderId: 'ot-paid-relay', address: 'Consigne', lat: null, windowFrom: null, windowTo: null },
      { id: 't-parcel', orderId: 'ot-drive', address: '1 rue des Lilas', lat: 48.8, windowFrom: '2026-12-09T23:00', windowTo: '2026-12-12T22:59' },
      { id: 't-relay', orderId: 'ot-drive', address: 'Relais du marché', lat: 48.9, windowFrom: null, windowTo: null },
    ]);
    expect(after.listColumns.filter((column) => ['remote', 'deliveryAddress', 'deliveryLat', 'deliveryLon', 'entryId'].includes(column))).toEqual(['entryId']);
  });
});
