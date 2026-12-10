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
  const migration = readFileSync(fileURLToPath(new URL(`../prisma/migrations/${folder}/migration.sql`, import.meta.url)), 'utf8');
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
