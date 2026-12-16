import { describe, expect, it } from 'vitest';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows } from './migration-run';

// The migration that makes orders of the remote orders of the shopping lists (a list paid in a store keeping its link to
// the treasury, an order taking the link of its list): run over rows written as they were before it, on the database
// as it was right before it, all in one transaction rolled back afterwards (`migratedRows`; nothing stays).

/** Rows read after the migration. */
interface After {
  orders: { id: string; listId: string; holderId: string; date: string; entryId: string | null; storeId: string | null; number: string | null }[];
  items: { id: string; listId: string; orderId: string | null; holderId: string; deliveryId: string | null }[];
  deliveries: { id: string; orderId: string; address: string | null; lat: number | null; windowFrom: string | null; windowTo: string | null }[];
  lists: { id: string; entryId: string | null }[];
  listColumns: string[];
}

describe('migration des commandes', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('makes an order of each list ordered remotely or with deliveries, nothing lost; a list paid in a store keeps its entry', async () => {
    const workspace = await freshWorkspace();
    // The entry that pays a list, on the 3rd of November.
    const entryId = 't-entry';
    const after = await migratedRows<After>(
      '20261211090000_shopping_orders',
      async (tx) => {
        /**
         * Runs a statement in the workspace of the test.
         * @param {string} sql Statement.
         * @param {...string} values Its other values ($2…). Optional.
         * @returns {Promise<number>} Rows written.
         */
        const run = (sql: string, ...values: string[]) => tx.$executeRawUnsafe(sql, workspace.id, ...values);
        await run(`INSERT INTO "TreasuryAccount" ("id", "label", "openingBalance", "openingDate", "workspaceId") VALUES ('t-account', 'Compte courant', 0, '2026-10-01', $1)`);
        await run(
          `INSERT INTO "TreasuryEntry" ("id", "accountId", "status", "date", "valueDate", "label", "amount", "updatedAt", "workspaceId") VALUES
           ($2, 't-account', 'ACTUAL', '2026-11-03', '2026-11-03', 'Marché', -12, now(), $1)`,
          entryId,
        );
        await run(
          `INSERT INTO "ShoppingList" ("id", "label", "remote", "deliveryAddress", "deliveryLat", "deliveryLon", "entryId", "createdAt", "updatedAt", "workspaceId") VALUES
           ('t-drive', 'Drive', true, '1 rue des Lilas', 48.8, 2.3, NULL, '2026-11-30T23:30:00Z', now(), $1),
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
          listColumns: (await tx.$queryRawUnsafe<{ column_name: string }[]>(`SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'ShoppingList' ORDER BY column_name`)).map((row) => row.column_name),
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
    // start alone kept alone); the relay keeps its place.
    expect(after.deliveries).toEqual([
      { id: 't-july', orderId: 'ot-summer', address: null, lat: null, windowFrom: '2026-07-19T22:00', windowTo: null },
      { id: 't-locker', orderId: 'ot-paid-relay', address: 'Consigne', lat: null, windowFrom: null, windowTo: null },
      { id: 't-parcel', orderId: 'ot-drive', address: '1 rue des Lilas', lat: 48.8, windowFrom: '2026-12-09T23:00', windowTo: '2026-12-12T22:59' },
      { id: 't-relay', orderId: 'ot-drive', address: 'Relais du marché', lat: 48.9, windowFrom: null, windowTo: null },
    ]);
    expect(after.listColumns.filter((column) => ['remote', 'deliveryAddress', 'deliveryLat', 'deliveryLon', 'entryId'].includes(column))).toEqual(['entryId']);
  });
});
