import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Prisma } from '../src/generated/prisma/client';
import { unscopedPrisma } from '../src/db';
import { freshWorkspace } from './database';

// The migration that makes the products those of the workspace and each base list (« référence ») a sheet: its own SQL (read
// from the migration file, never copied here) run over base lists and products written as they were before it, in one
// transaction rolled back (the tables of before made again for the test only; nothing stays).

/** The migration, as the database runs it. */
const MIGRATION = readFileSync(fileURLToPath(new URL('../prisma/migrations/20261210120000_shopping_products/migration.sql', import.meta.url)), 'utf8');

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

/** The tables and columns of before the migration, made again (the products of every workspace in one base list each). */
const BEFORE = [
  // The check of « Manque » by hand of the migrations that follow (the stock by product).
  'ALTER TABLE "ShoppingProduct" DROP CONSTRAINT "ShoppingProduct_manual_missing_check"',
  'ALTER TABLE "ShoppingProduct" DROP CONSTRAINT "ShoppingProduct_stockThreshold_check"',
  'ALTER TABLE "ShoppingProduct" DROP COLUMN "renewal", DROP COLUMN "stockThreshold"',
  'DROP TYPE "ShoppingRenewal"',
  'ALTER TABLE "Sheet" DROP COLUMN "iconId", DROP COLUMN "color"',
  `CREATE TABLE "ShoppingBaseList" ("id" TEXT PRIMARY KEY, "label" TEXT NOT NULL, "iconId" TEXT, "color" TEXT, "position" INTEGER NOT NULL DEFAULT 0,
     "archivedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "workspaceId" TEXT NOT NULL)`,
  'CREATE TABLE "_ShoppingCategoryBaseLists" ("A" TEXT NOT NULL, "B" TEXT NOT NULL)',
  'ALTER TABLE "ShoppingProduct" ADD COLUMN "baseListId" TEXT',
  `INSERT INTO "ShoppingBaseList" ("id", "label", "workspaceId")
   SELECT 'bl' || md5(w."workspaceId"), 'Liste de base', w."workspaceId" FROM (SELECT DISTINCT "workspaceId" FROM "ShoppingProduct") w`,
  `UPDATE "ShoppingProduct" p SET "baseListId" = 'bl' || md5(p."workspaceId")`,
  'ALTER TABLE "ShoppingProduct" ADD CONSTRAINT "ShoppingProduct_baseListId_fkey" FOREIGN KEY ("baseListId") REFERENCES "ShoppingBaseList"("id")',
  'CREATE INDEX "ShoppingProduct_baseListId_idx" ON "ShoppingProduct"("baseListId")',
];

/**
 * A saved view of the stock table naming the column of the product by an id wherever a column id is kept (order,
 * hidden columns, widths, footer, sorts, grouping, conditions of a nested filter group); a condition whose value is
 * « reference » (a text searched, not a column) keeps it.
 * @param {string} id Id of the column of the product.
 * @returns {object} Configuration.
 */
const STOCK_VIEW = (id: string) => ({
  columnOrder: ['label', id],
  hiddenColumns: [id],
  columnSizing: { [id]: 120 },
  footer: { [id]: 'count' },
  sorting: [{ id, desc: false }],
  groupBy: id,
  filter: {
    type: 'group',
    id: 'root',
    combinator: 'and',
    children: [
      { type: 'condition', id: 'c', field: id, operator: 'isTrue' },
      { type: 'group', id: 'g', combinator: 'or', children: [{ type: 'condition', id: 'd', field: id, operator: 'isFalse' }, { type: 'condition', id: 'e', field: 'label', operator: 'contains', value: 'reference' }] },
    ],
  },
});

/** Thrown to roll the transaction back once the rows are read. */
class RolledBack extends Error {}

/** What the test reads once the migration has run. */
interface After {
  sheets: { id: string; label: string; color: string | null; iconId: string | null; position: number; archived: boolean }[];
  items: { sheetId: string; productId: string; label: string; quantity: unknown; consumable: boolean; position: number }[];
  products: { id: string; missing: boolean; renewal: string; archived: boolean }[];
  baseListTable: string | null;
  views: { tableKey: string; config: Record<string, unknown> }[];
  tableColumns: Record<string, unknown> | null;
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
          sheets: await tx.$queryRawUnsafe(`SELECT "id", "label", "color", "iconId", "position", "archivedAt" IS NOT NULL AS archived FROM "Sheet" WHERE "workspaceId" = $1 ORDER BY "position"`, workspaceId),
          items: await tx.$queryRawUnsafe(
            `SELECT i."sheetId", i."productId", i."label", i."quantity", i."consumable", i."position" FROM "SheetItem" i JOIN "Sheet" s ON s."id" = i."sheetId"
             WHERE s."workspaceId" = $1 ORDER BY i."sheetId", i."position"`,
            workspaceId,
          ),
          products: await tx.$queryRawUnsafe(
            `SELECT "id", "missing", "renewal"::text AS renewal, "archivedAt" IS NOT NULL AS archived FROM "ShoppingProduct" WHERE "workspaceId" = $1 ORDER BY "id"`,
            workspaceId,
          ),
          views: await tx.$queryRawUnsafe(`SELECT "tableKey", "config" FROM "TaskView" WHERE "workspaceId" = $1 AND "kind" = 'TABLE' ORDER BY "tableKey"`, workspaceId),
          tableColumns: ((await tx.$queryRawUnsafe(`SELECT "tableColumns" FROM "Workspace" WHERE "id" = $1`, workspaceId)) as { tableColumns: Record<string, unknown> | null }[])[0]?.tableColumns ?? null,
          baseListTable: ((await tx.$queryRawUnsafe(`SELECT to_regclass('"ShoppingBaseList"')::text AS name`)) as { name: string | null }[])[0]?.name ?? null,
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

describe('migration des produits des achats', () => {
  it('makes each base list a sheet of its products (their usual quantity), with its color and image, after the sheets there, and keeps every product', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const after = await migrated(workspaceId, async (tx) => {
      await tx.$executeRawUnsafe(`INSERT INTO "Sheet" ("id", "label", "position", "updatedAt", "workspaceId") VALUES ('t-recipe', 'Crêpes', 0, now(), $1)`, workspaceId);
      await tx.$executeRawUnsafe(`INSERT INTO "Icon" ("id", "mimeType", "data") VALUES ('t-icon', 'image/png', '\\x00'::bytea)`);
      await tx.$executeRawUnsafe(
        `INSERT INTO "ShoppingBaseList" ("id", "label", "color", "iconId", "position", "archivedAt", "workspaceId") VALUES ('t-food', 'Alimentation', '#40c057', 't-icon', 0, NULL, $1), ('t-old', 'Ancienne', NULL, NULL, 1, '2026-11-01', $1)`,
        workspaceId,
      );
      await tx.$executeRawUnsafe(
        `INSERT INTO "ShoppingProduct" ("id", "baseListId", "label", "missing", "consumable", "position", "updatedAt", "workspaceId")
         VALUES ('t-rice', 't-food', 'Riz', false, false, 1, now(), $1), ('t-milk', 't-food', 'Lait', true, true, 0, now(), $1), ('t-soap', 't-old', 'Savon', true, true, 0, now(), $1)`,
        workspaceId,
      );
      await tx.$executeRawUnsafe(`UPDATE "ShoppingProduct" SET "quantity" = 6 WHERE "id" = 't-milk' AND "workspaceId" = $1`,
        workspaceId,
      );
      // Views of the table of the products and of the stock, and their column defaults, as they were stored.
      await tx.$executeRawUnsafe(
        `INSERT INTO "TaskView" ("id", "label", "kind", "tableKey", "config", "updatedAt", "workspaceId") VALUES
         ('t-view-products', 'Tous', 'TABLE', 'shopping-base-list', '{"groupBy": "category"}', now(), $1),
         ('t-view-stock', 'Stock', 'TABLE', 'stock', $2::jsonb, now(), $1)`,
        workspaceId,
        JSON.stringify(STOCK_VIEW('reference')),
      );
      await tx.$executeRawUnsafe(
        `UPDATE "Workspace" SET "tableColumns" = $2::jsonb WHERE "id" = $1`,
        workspaceId,
        JSON.stringify({ 'shopping-base-list': { columnOrder: ['label'], hiddenColumns: [] }, stock: { columnOrder: ['reference'], hiddenColumns: [] } }),
      );
    });
    expect(after.sheets).toEqual([
      { id: 't-recipe', label: 'Crêpes', color: null, iconId: null, position: 0, archived: false },
      { id: 't-food', label: 'Alimentation', color: '#40c057', iconId: 't-icon', position: 1, archived: false },
      { id: 't-old', label: 'Ancienne', color: null, iconId: null, position: 2, archived: true },
    ]);
    expect(after.items.map(({ sheetId, productId, label, quantity, consumable, position }) => ({ sheetId, productId, label, quantity: quantity === null ? null : Number(quantity), consumable, position }))).toEqual([
      { sheetId: 't-food', productId: 't-milk', label: 'Lait', quantity: 6, consumable: true, position: 0 },
      { sheetId: 't-food', productId: 't-rice', label: 'Riz', quantity: null, consumable: false, position: 1 },
      { sheetId: 't-old', productId: 't-soap', label: 'Savon', quantity: null, consumable: true, position: 0 },
    ]);
    // Every product kept, renewed regularly, its « Manque » kept; the one of the archived base list archived along.
    expect(after.products).toEqual([
      { id: 't-milk', missing: true, renewal: 'REGULAR', archived: false },
      { id: 't-rice', missing: false, renewal: 'REGULAR', archived: false },
      { id: 't-soap', missing: true, renewal: 'REGULAR', archived: true },
    ]);
    expect(after.baseListTable).toBeNull();
    // The views of the products under their new key; the column of the product of the stock renamed everywhere.
    expect(after.views).toEqual([
      { tableKey: 'shopping-products', config: { groupBy: 'category' } },
      {
        tableKey: 'stock',
        config: STOCK_VIEW('product'),
      },
    ]);
    expect(after.tableColumns).toEqual({ 'shopping-products': { columnOrder: ['label'], hiddenColumns: [] }, stock: { columnOrder: ['product'], hiddenColumns: [] } });
  });
});
