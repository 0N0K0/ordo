import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Prisma } from '../src/generated/prisma/client';
import { unscopedPrisma } from '../src/db';

// A migration tested on its own SQL (read from its file, never copied in a test) run over rows written as they were
// before it, in one transaction rolled back once the rows after it are read: nothing stays.

/**
 * Statements of a SQL text, in their order: split on the semicolons outside comments and dollar-quoted bodies.
 * @param {string} sql SQL.
 * @returns {string[]} Statements, without the transaction they are in.
 */
export function statementsOf(sql: string): string[] {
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

/**
 * SQL of a migration, read from its file.
 * @param {string} folder Folder of the migration (`prisma/migrations/<folder>/migration.sql`).
 * @returns {string} SQL.
 */
const migrationSql = (folder: string): string => readFileSync(fileURLToPath(new URL(`../prisma/migrations/${folder}/migration.sql`, import.meta.url)), 'utf8');

/** A rename statement and the statement that undoes it. */
const RENAMES: readonly [RegExp, string][] = [
  [/^ALTER TABLE "(\w+)" RENAME TO "(\w+)"$/, 'ALTER TABLE "$2" RENAME TO "$1"'],
  [/^ALTER TABLE "(\w+)" RENAME (COLUMN|CONSTRAINT) "(\w+)" TO "(\w+)"$/, 'ALTER TABLE "$1" RENAME $2 "$4" TO "$3"'],
  [/^ALTER INDEX "(\w+)" RENAME TO "(\w+)"$/, 'ALTER INDEX "$2" RENAME TO "$1"'],
];

/** Folder of the migration that gave the lists their names (« sheets » before): tables, columns, keys, indexes, checks. */
export const LIST_RENAME_MIGRATION = '20261211120000_sheet_renamed_list';

/**
 * Folder of the migration that left `listId` to the lists only: `checklistId` of the items of a checklist,
 * `shoppingListId` of the items and orders of a shopping list (columns, keys, indexes).
 */
export const LIST_ID_RENAME_MIGRATION = '20261211130000_checklist_and_shopping_list_ids';

/**
 * The renames of later migrations undone, the latest migration first and the last rename of each first: their tables,
 * columns, constraints and indexes take their names of before them again (their other statements left out), for the
 * test of an older migration whose SQL uses those names.
 * @param {...string} folders Folders of the later migrations, the latest first.
 * @returns {string[]} Statements, to run first among those of before the migration tested.
 */
export function renamesUndone(...folders: string[]): string[] {
  return folders.flatMap((folder) =>
    statementsOf(migrationSql(folder))
      .flatMap((statement) => {
        const rename = RENAMES.find(([pattern]) => pattern.test(statement));
        return rename ? [statement.replace(rename[0], rename[1])] : [];
      })
      .reverse(),
  );
}

/** Folder of the migration that left the stock without inventories and the products without quantity nor date. */
export const STOCK_WITHOUT_COUNTS_MIGRATION = '20261213100000_stock_without_counts';

/**
 * The tables, columns, kind and check of before the migration that left the stock without inventories, made again
 * (inventories `StockCount`, `countId` of the movements, the kind `COUNT`, the quantity and the date of a product, the
 * check of « Manque » by hand, not validated on the rows already there), for its test and those of older migrations
 * whose SQL uses them: to run first among the statements of before them.
 */
export const STOCK_COUNTS_UNDONE: readonly string[] = [
  `CREATE TABLE "StockCount" ("id" TEXT PRIMARY KEY, "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "locationId" TEXT, "note" TEXT, "workspaceId" TEXT NOT NULL)`,
  'ALTER TABLE "StockMovement" ADD COLUMN "countId" TEXT, ADD CONSTRAINT "StockMovement_countId_fkey" FOREIGN KEY ("countId") REFERENCES "StockCount"("id") ON DELETE SET NULL ON UPDATE CASCADE',
  'CREATE INDEX "StockMovement_countId_idx" ON "StockMovement"("countId")',
  'ALTER TABLE "StockMovement" DROP CONSTRAINT "StockMovement_one_origin_check"',
  'ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_one_origin_check" CHECK (num_nonnulls("shoppingItemId", "listId", "checklistItemId", "countId") <= 1)',
  `CREATE TYPE "StockMovementKind_old" AS ENUM ('PURCHASE', 'CONSUMPTION', 'COUNT', 'LOSS', 'CORRECTION', 'RETURN')`,
  'ALTER TABLE "StockMovement" ALTER COLUMN "kind" TYPE "StockMovementKind_old" USING ("kind"::text::"StockMovementKind_old")',
  'DROP TYPE "StockMovementKind"',
  'ALTER TYPE "StockMovementKind_old" RENAME TO "StockMovementKind"',
  'ALTER TABLE "ShoppingProduct" ADD COLUMN "quantity" DECIMAL(12,3), ADD COLUMN "expiresAt" DATE',
  `ALTER TABLE "ShoppingProduct" ADD CONSTRAINT "ShoppingProduct_manual_missing_check" CHECK (NOT "missing" OR ("renewal" = 'REGULAR' AND NOT "stockTracked")) NOT VALID`,
];

/** Thrown to roll the transaction back once the rows are read. */
class RolledBack extends Error {}

/**
 * Runs a migration over rows written as before it, in a transaction rolled back, and reads the rows after it.
 * @param {string} folder Folder of the migration (`prisma/migrations/<folder>/migration.sql`).
 * @param {readonly string[]} before Statements making the tables and columns of before the migration again.
 * @param {(tx: Prisma.TransactionClient) => Promise<void>} write Rows of before.
 * @param {(tx: Prisma.TransactionClient) => Promise<A>} read Rows after.
 * @returns {Promise<A>} What `read` gave.
 */
export async function migratedRows<A>(
  folder: string,
  before: readonly string[],
  write: (tx: Prisma.TransactionClient) => Promise<void>,
  read: (tx: Prisma.TransactionClient) => Promise<A>,
): Promise<A> {
  const migration = migrationSql(folder);
  let after: { rows: A } | null = null;
  await unscopedPrisma
    .$transaction(
      async (tx) => {
        for (const statement of before) await tx.$executeRawUnsafe(statement);
        await write(tx);
        for (const statement of statementsOf(migration)) await tx.$executeRawUnsafe(statement);
        after = { rows: await read(tx) };
        throw new RolledBack();
      },
      { timeout: 60_000 },
    )
    .catch((error: unknown) => {
      if (!(error instanceof RolledBack)) throw error;
    });
  if (!after) throw new Error('Migration non lue.');
  return (after as { rows: A }).rows;
}
