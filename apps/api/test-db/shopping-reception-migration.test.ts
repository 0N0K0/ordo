import { describe, expect, it } from 'vitest';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows } from './migration-run';

// The migration that adds the reception item by item and the returns to the items of the shopping: run over rows
// written as they were before it, on the database as it was right before it, all in one transaction rolled back afterwards
// (`migratedRows`; nothing stays).

/** Rows read after the migration. */
interface After {
  items: { id: string; purchasedAt: string | null; quantity: string | null; missingFromDelivery: boolean; replacementId: string | null; returnedAt: string | null; returnedQuantity: string | null; refundEntryId: string | null }[];
}

describe('migration de la réception élément par élément', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('keeps every item as it was: those of a delivery received are received as planned, none missing, replaced nor returned', async () => {
    const workspace = await freshWorkspace();
    const after = await migratedRows<After>(
      '20261211100100_shopping_item_reception',
      async (tx) => {
        /**
         * Runs a statement in the workspace of the test.
         * @param {string} sql Statement.
         * @returns {Promise<number>} Rows written.
         */
        const run = (sql: string) => tx.$executeRawUnsafe(sql, workspace.id);
        await run(`INSERT INTO "ShoppingList" ("id", "label", "createdAt", "updatedAt", "workspaceId") VALUES ('t-drive', 'Drive', now(), now(), $1)`);
        await run(`INSERT INTO "ShoppingOrder" ("id", "listId", "holderId", "date", "createdAt", "updatedAt", "workspaceId") VALUES ('t-order', 't-drive', 't-drive', '2026-12-10', now(), now(), $1)`);
        await run(
          `INSERT INTO "ShoppingDelivery" ("id", "orderId", "pickup", "receivedAt", "position", "workspaceId") VALUES
           ('t-received', 't-order', false, '2026-12-11T09:00:00Z', 0, $1), ('t-coming', 't-order', false, NULL, 1, $1)`,
        );
        await run(
          `INSERT INTO "ShoppingItem" ("id", "listId", "orderId", "holderId", "deliveryId", "label", "quantity", "purchasedAt", "position", "workspaceId") VALUES
           ('t-milk', 't-drive', 't-order', 't-drive', 't-received', 'Lait', 2, '2026-12-11T09:00:00Z', 0, $1),
           ('t-rice', 't-drive', 't-order', 't-drive', 't-received', 'Riz', NULL, NULL, 1, $1),
           ('t-bread', 't-drive', 't-order', 't-drive', 't-coming', 'Pain', NULL, NULL, 2, $1)`,
        );
      },
      async (tx) => ({
        items: await tx.$queryRawUnsafe<After['items']>(
          `SELECT "id", to_char("purchasedAt", 'YYYY-MM-DD"T"HH24:MI') AS "purchasedAt", "quantity"::text AS "quantity", "missingFromDelivery", "replacementId",
                  "returnedAt"::text AS "returnedAt", "returnedQuantity"::text AS "returnedQuantity", "refundEntryId"
           FROM "ShoppingItem" WHERE "workspaceId" = $1 ORDER BY "id"`,
          workspace.id,
        ),
      }),
    );
    /** What an item gets that it had not before. */
    const fresh = { missingFromDelivery: false, replacementId: null, returnedAt: null, returnedQuantity: null, refundEntryId: null };
    // The milk received keeps its purchase; the rice of the same delivery (covered by the stock then) stays not bought,
    // not missing; the bread of a delivery to come, untouched.
    expect(after.items).toEqual([
      { id: 't-bread', purchasedAt: null, quantity: null, ...fresh },
      { id: 't-milk', purchasedAt: '2026-12-11T09:00', quantity: '2.000', ...fresh },
      { id: 't-rice', purchasedAt: null, quantity: null, ...fresh },
    ]);
  });
});
