import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows } from './migration-run';

// The migration that makes the stock that of the products: its own SQL (read from the migration file, never copied
// here) run over items of the stock (« articles »), their lots, movements and comments written as they were before it,
// on the database as it was right before it, all in one transaction rolled back afterwards (`migratedRows`; nothing stays).

/** Folder of the migration tested. */
const MIGRATION = '20261210140000_stock_by_product';

/** A product as the test reads it. */
interface ProductAfter {
  id: string;
  label: string;
  note: string | null;
  renewal: string;
  tracked: boolean;
  missing: boolean;
  location: string | null;
  archived: boolean;
  members: string[];
}

/** What the test reads once the migration has run. */
interface After {
  products: ProductAfter[];
  lots: { id: string; productId: string; locationId: string | null; quantity: number }[];
  movements: { id: string; productId: string; locationId: string | null }[];
  comments: { id: string; productId: string | null }[];
  itemTable: string | null;
}

/**
 * Runs the migration over the rows of a workspace written as before it (on the database as it was before it), and reads them.
 * @param {string} workspaceId Workspace of the rows.
 * @param {(tx: Prisma.TransactionClient) => Promise<void>} write Rows of before.
 * @returns {Promise<After>} Rows after.
 */
async function migrated(workspaceId: string, write: (tx: Prisma.TransactionClient) => Promise<void>): Promise<After> {
  return migratedRows(MIGRATION, write, async (tx) => ({
    products: await tx.$queryRawUnsafe(
      `SELECT p."id", p."label", p."note", p."renewal"::text AS renewal, p."stockTracked" AS tracked, p."missing", p."stockLocationId" AS location, p."archivedAt" IS NOT NULL AS archived,
              coalesce((SELECT array_agg(m."A" ORDER BY m."A") FROM "_ShoppingProductMembers" m WHERE m."B" = p."id"), '{}') AS members
       FROM "ShoppingProduct" p WHERE p."workspaceId" = $1 ORDER BY p."id"`,
      workspaceId,
    ),
    lots: (
      (await tx.$queryRawUnsafe(`SELECT "id", "productId", "locationId", "quantity" FROM "StockLot" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId)) as {
        id: string;
        productId: string;
        locationId: string | null;
        quantity: unknown;
      }[]
    ).map((lot) => ({ ...lot, quantity: Number(lot.quantity) })),
    movements: await tx.$queryRawUnsafe(`SELECT "id", "productId", "locationId" FROM "StockMovement" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId),
    comments: await tx.$queryRawUnsafe(`SELECT "id", "shoppingProductId" AS "productId" FROM "Comment" WHERE "workspaceId" = $1 ORDER BY "id"`, workspaceId),
    itemTable: ((await tx.$queryRawUnsafe(`SELECT to_regclass('"StockItem"')::text AS name`)) as { name: string | null }[])[0]?.name ?? null,
  }));
}

describe('migration du stock par produit', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('puts every lot, movement and comment of an item on its product (made for the items without one), at the place of the item', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const after = await migrated(workspaceId, async (tx) => {
      const run = (sql: string) => tx.$executeRawUnsafe(sql, workspaceId);
      await run(`INSERT INTO "Contributor" ("id", "name", "handle", "workspaceId") VALUES ('t-ann', 'Ann', 'ann', $1)`);
      await run(`INSERT INTO "StockLocation" ("id", "label", "workspaceId") VALUES ('t-fridge', 'Frigo', $1), ('t-cellar', 'Cave', $1)`);
      // Milk: not followed, marked missing, without description nor people. Pasta: followed, with its description.
      await run(
        `INSERT INTO "ShoppingProduct" ("id", "label", "note", "missing", "stockTracked", "position", "updatedAt", "workspaceId")
         VALUES ('t-milk', 'Lait', NULL, true, false, 0, now(), $1), ('t-pasta', 'Pâtes', 'Complètes', false, true, 1, now(), $1)`,
      );
      await run(
        `INSERT INTO "StockItem" ("id", "productId", "label", "locationId", "note", "position", "archivedAt", "updatedAt", "workspaceId") VALUES
         ('t-milk-fridge', 't-milk', 'Lait', 't-fridge', 'Entier', 0, NULL, now(), $1),
         ('t-milk-cellar', 't-milk', 'Lait', 't-cellar', NULL, 1, NULL, now(), $1),
         ('t-pasta-fridge', 't-pasta', 'Pâtes', 't-fridge', 'Ouvert', 2, NULL, now(), $1),
         ('t-rice', NULL, 'Riz', 't-cellar', 'Basmati', 3, NULL, now(), $1),
         ('t-rice-again', NULL, ' riz ', NULL, 'Thaï', 4, NULL, now(), $1),
         ('t-peas', NULL, 'Petits pois', NULL, NULL, 5, '2026-11-01', now(), $1)`,
      );
      await tx.$executeRawUnsafe(`INSERT INTO "_StockItemMembers" ("A", "B") VALUES ('t-ann', 't-milk-fridge'), ('t-ann', 't-rice')`);
      await run(
        `INSERT INTO "StockLot" ("id", "itemId", "quantity", "workspaceId") VALUES
         ('t-lot-1', 't-milk-fridge', 2, $1), ('t-lot-2', 't-milk-cellar', 6, $1), ('t-lot-3', 't-pasta-fridge', 1, $1),
         ('t-lot-4', 't-rice', 1.5, $1), ('t-lot-5', 't-rice-again', 0.5, $1), ('t-lot-6', 't-peas', 2, $1)`,
      );
      await run(`INSERT INTO "StockMovement" ("id", "itemId", "lotId", "kind", "quantity", "workspaceId") VALUES ('t-move-1', 't-milk-cellar', 't-lot-2', 'PURCHASE', 6, $1), ('t-move-2', 't-rice-again', NULL, 'COUNT', 0.5, $1)`);
      await run(`INSERT INTO "Comment" ("id", "body", "stockItemId", "updatedAt", "workspaceId") VALUES ('t-comment', 'À finir', 't-rice', now(), $1)`);
    });
    expect(after.itemTable).toBeNull();
    // Milk takes the description and the people of its item (it had none), followed in stock from now on (its first
    // place by default), its mark « Manque » given up; the pasta keeps its own description; the rice (both items of the
    // same name) and the peas (archived along) are made occasional, followed in stock.
    expect(after.products).toEqual([
      { id: 't-milk', label: 'Lait', note: 'Entier', renewal: 'REGULAR', tracked: true, missing: false, location: 't-fridge', archived: false, members: ['t-ann'] },
      { id: 't-pasta', label: 'Pâtes', note: 'Complètes', renewal: 'REGULAR', tracked: true, missing: false, location: null, archived: false, members: [] },
      { id: 't-peas', label: 'Petits pois', note: null, renewal: 'OCCASIONAL', tracked: true, missing: false, location: null, archived: true, members: [] },
      { id: 't-rice', label: 'Riz', note: 'Basmati\n\nThaï', renewal: 'OCCASIONAL', tracked: true, missing: false, location: 't-cellar', archived: false, members: ['t-ann'] },
    ]);
    expect(after.lots).toEqual([
      { id: 't-lot-1', productId: 't-milk', locationId: 't-fridge', quantity: 2 },
      { id: 't-lot-2', productId: 't-milk', locationId: 't-cellar', quantity: 6 },
      { id: 't-lot-3', productId: 't-pasta', locationId: 't-fridge', quantity: 1 },
      { id: 't-lot-4', productId: 't-rice', locationId: 't-cellar', quantity: 1.5 },
      { id: 't-lot-5', productId: 't-rice', locationId: null, quantity: 0.5 },
      { id: 't-lot-6', productId: 't-peas', locationId: null, quantity: 2 },
    ]);
    expect(after.movements).toEqual([
      { id: 't-move-1', productId: 't-milk', locationId: 't-cellar' },
      { id: 't-move-2', productId: 't-rice', locationId: null },
    ]);
    expect(after.comments).toEqual([{ id: 't-comment', productId: 't-rice' }]);
  });
});
