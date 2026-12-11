import { describe, expect, it } from 'vitest';
import { itemsToBuy } from '../src/services/shopping/list-stock';
import { freshWorkspace } from './database';
import { LIST_ID_RENAME_MIGRATION, migratedRows, renamesUndone } from './migration-run';

// The migration that gives each share of a list in a shopping item what the list asks for (its quantity dropped),
// each item its quantity wanted by hand, and empties the quantity of the items not bought yet (read from what they
// want, the stock left given to the first of each product): run over rows written as they were before it, in one
// transaction rolled back (the columns of before made again for the test only; nothing stays).

/** The columns of before the migration, made again. */
const BEFORE = [
  ...renamesUndone(LIST_ID_RENAME_MIGRATION),
  'ALTER TABLE "ShoppingItemSource" DROP COLUMN "needed"',
  'ALTER TABLE "ShoppingItemSource" ADD COLUMN "quantity" DECIMAL(12,3)',
  'ALTER TABLE "ShoppingItem" DROP COLUMN "wanted"',
];

/**
 * A number read from the database, none kept as none.
 * @param {unknown} value Value.
 * @returns {number | null} Number.
 */
const numberOf = (value: unknown): number | null => (value === null ? null : Number(value));

/** Items not bought yet of the test and the quantity they had to buy before the migration. */
const TO_BUY_BEFORE: Record<string, number | null> = {
  // Flour (followed in stock, no unit; 5 in stock, 2 of them from a purchase): came from a list only, first.
  't-list-only': 2,
  // 4, 1 of them from a list.
  't-hand': 4,
  // In kilograms, not the unit of the flour: not counted against its stock.
  't-other-unit': 5,
  // Salt, not followed in stock.
  't-salt': 7,
  // Lowered by hand under its list (3 asked).
  't-lowered': 1,
  // Emptied by hand, its list asking for 2.
  't-emptied': null,
};

describe('migration du besoin des parts des listes et de la quantité voulue', () => {
  it('keeps what every item not bought yet is to buy, as it is read from then on', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const after = await migratedRows(
      '20261210180000_shopping_source_needed',
      BEFORE,
      async (tx) => {
        /**
         * Runs a statement in the workspace of the test.
         * @param {string} sql Statement.
         * @returns {Promise<number>} Rows written.
         */
        const run = (sql: string) => tx.$executeRawUnsafe(sql, workspaceId);
        await run(`INSERT INTO "ShoppingUnit" ("id", "label", "workspaceId") VALUES ('t-kg', 'kg', $1)`);
        await run(`INSERT INTO "ShoppingProduct" ("id", "label", "stockTracked", "updatedAt", "workspaceId") VALUES ('t-flour', 'Farine', true, now(), $1), ('t-salt-p', 'Sel', false, now(), $1)`);
        await run(`INSERT INTO "StockLot" ("id", "productId", "quantity", "workspaceId") VALUES ('t-lot', 't-flour', 3, $1), ('t-lot-bought', 't-flour', 2, $1)`);
        await run(`INSERT INTO "ShoppingList" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-list', 'Courses', now(), $1)`);
        await run(
          `INSERT INTO "ShoppingItem" ("id", "listId", "holderId", "productId", "label", "quantity", "unitId", "purchasedAt", "position", "workspaceId") VALUES
           ('t-list-only', 't-list', 't-list', 't-flour', 'Farine', 2, NULL, NULL, 0, $1),
           ('t-hand', 't-list', 't-list', 't-flour', 'Farine', 4, NULL, NULL, 1, $1),
           ('t-bought-in', 't-list', 't-list', 't-flour', 'Farine', 2, NULL, now(), 2, $1),
           ('t-bought-out', 't-list', 't-list', 't-flour', 'Farine', 1, NULL, now(), 3, $1),
           ('t-other-unit', 't-list', 't-list', 't-flour', 'Farine', 5, 't-kg', NULL, 4, $1),
           ('t-salt', 't-list', 't-list', 't-salt-p', 'Sel', 7, NULL, NULL, 5, $1),
           ('t-lowered', 't-list', 't-list', 't-flour', 'Farine', 1, NULL, NULL, 6, $1),
           ('t-emptied', 't-list', 't-list', 't-flour', 'Farine', NULL, NULL, NULL, 7, $1)`,
        );
        await run(
          `INSERT INTO "ShoppingItemSource" ("id", "itemId", "label", "quantity", "position", "workspaceId") VALUES
           ('t-a', 't-list-only', 'Crêpes', 2, 0, $1), ('t-b', 't-hand', 'Crêpes', 1, 0, $1), ('t-c', 't-lowered', 'Gâteau', 3, 0, $1), ('t-d', 't-emptied', 'Gâteau', 2, 0, $1)`,
        );
        // The first purchase entered the stock (2), the other did not.
        await run(`INSERT INTO "StockMovement" ("id", "productId", "kind", "quantity", "shoppingItemId", "workspaceId") VALUES ('t-move', 't-flour', 'PURCHASE', 2, 't-bought-in', $1)`);
      },
      async (tx) => {
        const toBuy = await itemsToBuy(['t-list'], tx);
        return {
          toBuy: Object.fromEntries(Object.keys(TO_BUY_BEFORE).map((id) => [id, toBuy.get(id)?.quantity ?? null])),
          items: ((await tx.$queryRawUnsafe(`SELECT "id", "wanted", "quantity" FROM "ShoppingItem" WHERE "workspaceId" = $1 ORDER BY "position"`, workspaceId)) as { id: string; wanted: unknown; quantity: unknown }[]).map((row) => [
            row.id,
            numberOf(row.wanted),
            numberOf(row.quantity),
          ]),
          needs: ((await tx.$queryRawUnsafe(`SELECT "id", "needed" FROM "ShoppingItemSource" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId)) as { id: string; needed: unknown }[]).map((row) => [row.id, numberOf(row.needed)]),
          shareQuantity: Number(
            ((await tx.$queryRawUnsafe(`SELECT count(*) AS n FROM information_schema.columns WHERE table_name = 'ShoppingItemSource' AND column_name = 'quantity'`)) as { n: unknown }[])[0]!.n,
          ),
        };
      },
    );
    // Every item not bought yet is to buy what it was.
    expect(after.toBuy).toEqual(TO_BUY_BEFORE);
    // The 3 of stock left (5, less the 2 the purchase in stock claims) go to the first item that wants flour; the items
    // bought keep what was bought; those not bought yet keep no quantity.
    expect(after.items).toEqual([
      ['t-list-only', 3, null],
      ['t-hand', 3, null],
      ['t-bought-in', 2, 2],
      ['t-bought-out', 1, 1],
      ['t-other-unit', 5, null],
      ['t-salt', 7, null],
      ['t-lowered', null, null],
      ['t-emptied', null, null],
    ]);
    // A list of an item lowered under it asks for what is left of it; of an item emptied, nothing.
    expect(after.needs).toEqual([
      ['t-a', 2],
      ['t-b', 1],
      ['t-c', 1],
      ['t-d', null],
    ]);
    expect(after.shareQuantity).toBe(0);
  });

  it('keeps what is to buy in a group traced by hand, an item at 0 first, two lists, a negative stock, more entered than bought', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const after = await migratedRows(
      '20261210180000_shopping_source_needed',
      BEFORE,
      async (tx) => {
        /**
         * Runs a statement in the workspace of the test.
         * @param {string} sql Statement.
         * @returns {Promise<number>} Rows written.
         */
        const run = (sql: string) => tx.$executeRawUnsafe(sql, workspaceId);
        await run(`INSERT INTO "ShoppingUnit" ("id", "label", "workspaceId") VALUES ('t-kg', 'kg', $1)`);
        await run(
          `INSERT INTO "ShoppingProduct" ("id", "label", "stockTracked", "unitId", "updatedAt", "workspaceId") VALUES
           ('t-rice', 'Riz', true, 't-kg', now(), $1), ('t-oil', 'Huile', true, NULL, now(), $1), ('t-gone', 'Sucre', true, NULL, now(), $1), ('t-milk', 'Lait', true, NULL, now(), $1)`,
        );
        // Rice: 4 and −1 (3 in all); oil: 5; sugar: −2 (a negative stock); milk: 5, all of it from one purchase.
        await run(
          `INSERT INTO "StockLot" ("id", "productId", "quantity", "workspaceId") VALUES
           ('t-l1', 't-rice', 4, $1), ('t-l2', 't-rice', -1, $1), ('t-l3', 't-oil', 5, $1), ('t-l4', 't-gone', -2, $1), ('t-l5', 't-milk', 5, $1)`,
        );
        await run(`INSERT INTO "ShoppingList" ("id", "label", "updatedAt", "workspaceId") VALUES ('t-one', 'Courses', now(), $1), ('t-two', 'Autres courses', now(), $1)`);
        await run(
          `INSERT INTO "ShoppingItem" ("id", "listId", "holderId", "productId", "label", "quantity", "unitId", "purchasedAt", "position", "workspaceId") VALUES
           ('t-a', 't-one', 't-one', 't-rice', 'Riz', 5, NULL, NULL, 0, $1),
           ('t-b', 't-one', 't-one', 't-rice', 'Riz', 1, 't-kg', NULL, 1, $1),
           ('t-c', 't-one', 't-one', 't-rice', 'Riz', 6, 't-kg', NULL, 1, $1),
           ('t-d', 't-one', 't-one', 't-rice', 'Riz', 4, 't-kg', now(), 2, $1),
           ('t-e', 't-one', 't-one', 't-oil', 'Huile', 0, NULL, NULL, 3, $1),
           ('t-f', 't-one', 't-one', 't-oil', 'Huile', 2, NULL, NULL, 4, $1),
           ('t-g', 't-two', 't-two', 't-oil', 'Huile', 3, NULL, NULL, 0, $1),
           ('t-h', 't-one', 't-one', 't-gone', 'Sucre', 4, NULL, NULL, 5, $1),
           ('t-i', 't-one', 't-one', 't-milk', 'Lait', 2, NULL, now(), 6, $1),
           ('t-j', 't-one', 't-one', 't-milk', 'Lait', 4, NULL, NULL, 7, $1)`,
        );
        await run(
          `INSERT INTO "ShoppingItemSource" ("id", "itemId", "label", "quantity", "position", "workspaceId") VALUES
           ('t-s1', 't-b', 'Risotto', 2, 2, $1), ('t-s2', 't-b', 'Paëlla', 3, 2, $1), ('t-s3', 't-c', 'Risotto', 6, 0, $1), ('t-s4', 't-d', 'Paëlla', 5, 0, $1)`,
        );
        // The rice bought entered the stock (4); 5 of milk entered for 2 bought.
        await run(
          `INSERT INTO "StockMovement" ("id", "productId", "kind", "quantity", "shoppingItemId", "workspaceId") VALUES
           ('t-m1', 't-rice', 'PURCHASE', 4, 't-d', $1), ('t-m2', 't-milk', 'PURCHASE', 5, 't-i', $1)`,
        );
      },
      async (tx) => {
        const toBuy = await itemsToBuy(['t-one', 't-two'], tx);
        const wanted = ((await tx.$queryRawUnsafe(`SELECT "id", "wanted" FROM "ShoppingItem" WHERE "workspaceId" = $1`, workspaceId)) as { id: string; wanted: unknown }[]).map((row) => [row.id, numberOf(row.wanted)]);
        return { toBuy: Object.fromEntries([...toBuy].map(([id, item]) => [id, [item.quantity, item.covered]])), wanted: Object.fromEntries(wanted) };
      },
    );
    expect(after.toBuy).toEqual({
      // Rice: the purchase still claims 5 of the 3 in stock: nothing left; A, in another unit, apart.
      't-a': [5, false],
      't-b': [1, false],
      't-c': [6, false],
      // Oil: the item at 0 first is not made covered; the stock goes to F; the other list counts the whole stock too.
      't-e': [0, false],
      't-f': [2, false],
      't-g': [3, false],
      // Sugar: a negative stock gives nothing.
      't-h': [4, false],
      // Milk: the purchase claims what it wants (2), the 3 more that entered go to J.
      't-j': [4, false],
    });
    expect(after.wanted).toMatchObject({ 't-b': null, 't-c': null, 't-e': 0, 't-f': 7, 't-g': 8, 't-h': 4, 't-j': 7 });
  });
});
