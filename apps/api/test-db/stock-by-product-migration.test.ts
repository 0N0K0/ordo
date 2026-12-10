import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { unscopedPrisma } from '../src/db';
import { freshWorkspace } from './database';

// The migration that makes the stock that of the products: its own SQL (read from the migration file, never copied
// here) run over items of the stock (« articles »), their lots, movements and comments written as they were before it,
// in one transaction rolled back (the tables of before made again for the test only, the stock of the other workspaces
// emptied in it; nothing stays).

/** The migration, as the database runs it. */
const MIGRATION = readFileSync(fileURLToPath(new URL('../prisma/migrations/20261210140000_stock_by_product/migration.sql', import.meta.url)), 'utf8');

/**
 * Statements of a SQL text, in their order: split on the semicolons outside comments and dollar-quoted bodies.
 * @param {string} sql SQL.
 * @returns {string[]} Statements, without the transaction they are in.
 */
function statementsOf(sql: string): string[] {
  const code = sql
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');
  const statements: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < code.length; index += 1) {
    if (code.startsWith('$$', index)) {
      quoted = !quoted;
      current += '$$';
      index += 1;
      continue;
    }
    if (code[index] === ';' && !quoted) {
      statements.push(current.trim());
      current = '';
      continue;
    }
    current += code[index];
  }
  return statements.filter((statement) => statement && statement !== 'BEGIN' && statement !== 'COMMIT');
}

/** Targets of a comment before the migration (the item of the stock among them). */
const COMMENT_TARGETS_BEFORE = `"routineId", "eventId", "scheduleId", "timeEntryId", "shoppingListId", "shoppingProductId", "shoppingItemId", "sheetItemId", "stockItemId", "documentId",
  "importedDocumentId", "catalogItemId", "treasuryEntryId", "budgetId", "relationId", "libraryDocumentId", "mailHeaderId", "taskId"`;

/** The tables and columns of before the migration, made again (the stock of every workspace emptied first). */
const BEFORE = [
  'ALTER TABLE "ShoppingProduct" DROP CONSTRAINT "ShoppingProduct_manual_missing_check"',
  `ALTER TABLE "ShoppingProduct" ADD CONSTRAINT "ShoppingProduct_occasional_not_missing_check" CHECK ("renewal" = 'REGULAR' OR NOT "missing")`,
  'DELETE FROM "StockMovement"',
  'DELETE FROM "StockLot"',
  'ALTER TABLE "StockLot" DROP COLUMN "productId", DROP COLUMN "locationId"',
  'ALTER TABLE "StockMovement" DROP COLUMN "productId", DROP COLUMN "locationId"',
  `CREATE TABLE "StockItem" ("id" TEXT PRIMARY KEY, "productId" TEXT REFERENCES "ShoppingProduct"("id"), "label" TEXT NOT NULL, "categoryId" TEXT, "unitId" TEXT,
     "locationId" TEXT REFERENCES "StockLocation"("id"), "note" TEXT, "perishable" BOOLEAN NOT NULL DEFAULT false, "position" INTEGER NOT NULL DEFAULT 0,
     "archivedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
     "workspaceId" TEXT NOT NULL)`,
  'CREATE TABLE "_StockItemMembers" ("A" TEXT NOT NULL, "B" TEXT NOT NULL)',
  'CREATE TABLE "_StockItemRelations" ("A" TEXT NOT NULL, "B" TEXT NOT NULL)',
  'ALTER TABLE "StockLot" ADD COLUMN "itemId" TEXT NOT NULL, ADD CONSTRAINT "StockLot_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "StockItem"("id")',
  'CREATE INDEX "StockLot_itemId_idx" ON "StockLot"("itemId")',
  'ALTER TABLE "StockMovement" ADD COLUMN "itemId" TEXT NOT NULL, ADD CONSTRAINT "StockMovement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "StockItem"("id")',
  'CREATE INDEX "StockMovement_itemId_idx" ON "StockMovement"("itemId")',
  'ALTER TABLE "Comment" ADD COLUMN "stockItemId" TEXT, ADD CONSTRAINT "Comment_stockItemId_fkey" FOREIGN KEY ("stockItemId") REFERENCES "StockItem"("id")',
  'CREATE INDEX "Comment_stockItemId_idx" ON "Comment"("stockItemId")',
  'ALTER TABLE "Comment" DROP CONSTRAINT "Comment_one_target_check"',
  `ALTER TABLE "Comment" ADD CONSTRAINT "Comment_one_target_check" CHECK (num_nonnulls(${COMMENT_TARGETS_BEFORE}) = 1)`,
];

/** Thrown to roll the transaction back once the rows are read. */
class RolledBack extends Error {}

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
 * Runs the migration over the rows of a workspace written as before it (in a transaction rolled back), and reads them.
 * @param {string} workspaceId Workspace of the rows.
 * @param {(tx: Prisma.TransactionClient) => Promise<void>} write Rows of before.
 * @returns {Promise<After>} Rows after.
 */
async function migrated(workspaceId: string, write: (tx: Prisma.TransactionClient) => Promise<void>): Promise<After> {
  let after: After | null = null;
  await unscopedPrisma
    .$transaction(
      async (tx) => {
        for (const statement of BEFORE) await tx.$executeRawUnsafe(statement);
        await write(tx);
        for (const statement of statementsOf(MIGRATION)) await tx.$executeRawUnsafe(statement);
        after = {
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
        };
        throw new RolledBack();
      },
      { timeout: 60_000 },
    )
    .catch((error: unknown) => {
      if (!(error instanceof RolledBack)) throw error;
    });
  if (!after) throw new Error('Migration non lue.');
  return after;
}

describe('migration du stock par produit', () => {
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
        `INSERT INTO "StockItem" ("id", "productId", "label", "locationId", "note", "position", "archivedAt", "workspaceId") VALUES
         ('t-milk-fridge', 't-milk', 'Lait', 't-fridge', 'Entier', 0, NULL, $1),
         ('t-milk-cellar', 't-milk', 'Lait', 't-cellar', NULL, 1, NULL, $1),
         ('t-pasta-fridge', 't-pasta', 'Pâtes', 't-fridge', 'Ouvert', 2, NULL, $1),
         ('t-rice', NULL, 'Riz', 't-cellar', 'Basmati', 3, NULL, $1),
         ('t-rice-again', NULL, ' riz ', NULL, 'Thaï', 4, NULL, $1),
         ('t-peas', NULL, 'Petits pois', NULL, NULL, 5, '2026-11-01', $1)`,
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
