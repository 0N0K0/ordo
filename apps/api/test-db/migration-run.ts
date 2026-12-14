import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../src/generated/prisma/client';
import { env } from '../src/env';

// A migration tested on its own SQL (read from its file, never copied in a test) on the database as it was right
// before it: a schema of its own, made by the migrations before it (read from their files, run in their order as
// `prisma migrate deploy` runs them). The accounts and workspaces are copied there, the rows of before written, the
// migration run (then, when asked, every later one: the database as it is today) and the rows after it read; the
// schema is dropped at the end, whatever happened. Nothing stays.

/**
 * Time a test of a migration may take (its `describe`, `{ timeout }`): it runs every migration before it on a schema of
 * its own, tens of seconds.
 */
export const MIGRATION_TEST_TIMEOUT = 120_000;

/** Folder of the migrations. */
const MIGRATIONS = new URL('../prisma/migrations/', import.meta.url);

/** Tables shared by the whole app copied into the schema of before (their columns there): what the rows point to. */
const SHARED_TABLES = ['User', 'Workspace'] as const;

/**
 * SQL of a migration, read from its file.
 * @param {string} folder Folder of the migration (`prisma/migrations/<folder>/migration.sql`).
 * @returns {string} SQL.
 */
const migrationSql = (folder: string): string => readFileSync(fileURLToPath(new URL(`${folder}/migration.sql`, MIGRATIONS)), 'utf8');

/**
 * Folders of every migration, in their order.
 * @returns {string[]} Folders.
 */
const migrationFolders = (): string[] =>
  readdirSync(MIGRATIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

/** A statement that adds a value to an enum: PostgreSQL before 12 runs it only as a command of its own. */
const ENUM_VALUE_ADDED = /ALTER TYPE\s+\S+\s+ADD VALUE/i;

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
  statements.push(current.trim());
  return statements.filter((statement) => statement && statement !== 'BEGIN' && statement !== 'COMMIT');
}

/**
 * Runs migrations on a connection, each whole file at once (as `prisma migrate deploy` does: its own transaction);
 * a file that adds a value to an enum is run statement by statement, each in its own transaction, as PostgreSQL 9.6
 * (the version in production) refuses that statement among others.
 * @param {pg.Client} connection Connection, on the schema of the test.
 * @param {readonly string[]} folders Folders of the migrations, in their order.
 * @returns {Promise<void>} Once run.
 */
async function migrationsRun(connection: pg.Client, folders: readonly string[]): Promise<void> {
  for (const folder of folders) {
    const sql = migrationSql(folder);
    const commands = ENUM_VALUE_ADDED.test(sql) ? statementsOf(sql) : [sql];
    for (const command of commands) {
      await connection.query(command).catch(async (error: Error) => {
        // A migration stopped inside its own transaction leaves it open: closed before the connection is used again.
        await connection.query('ROLLBACK');
        throw new Error(`Migration ${folder} : ${error.message}`, { cause: error });
      });
    }
  }
}

/**
 * Copies the accounts and workspaces into the schema of before: the columns they have there, each value through its
 * text to the type of that schema (its enums are its own); the rows the migrations made there stay.
 * @param {Prisma.TransactionClient} client Client of the schema of before.
 * @param {string} schema Schema of before.
 * @returns {Promise<void>} Once copied.
 */
async function sharedRowsCopied(client: Prisma.TransactionClient, schema: string): Promise<void> {
  for (const table of SHARED_TABLES) {
    const columns = await client.$queryRawUnsafe<{ name: string; type: string }[]>(
      `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type FROM pg_attribute a
       WHERE a.attrelid = format('%I.%I', $1::text, $2::text)::regclass AND a.attnum > 0 AND NOT a.attisdropped
       AND a.attname IN (SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $2)`,
      schema,
      table,
    );
    const names = columns.map(({ name }) => `"${name}"`).join(', ');
    const values = columns.map(({ name, type }) => `"${name}"::text::${type}`).join(', ');
    await client.$executeRawUnsafe(`INSERT INTO "${schema}"."${table}" (${names}) SELECT ${values} FROM public."${table}" ON CONFLICT DO NOTHING`);
  }
}

/** How a migration is tested. */
interface MigratedOptions {
  /** Every later migration run after it too (the database as it is today), for `read` to call today's services. */
  later?: boolean;
}

/**
 * Runs a migration over rows written as before it, on the database as it was right before it (a schema of its own,
 * dropped at the end), and reads the rows after it. `write` and `read` get a client of that schema: their raw queries
 * (unqualified) and their models reach its tables.
 * @param {string} folder Folder of the migration (`prisma/migrations/<folder>/migration.sql`).
 * @param {(client: Prisma.TransactionClient) => Promise<void>} write Rows of before.
 * @param {(client: Prisma.TransactionClient) => Promise<A>} read Rows after.
 * @param {MigratedOptions} [options] Every later migration run too. Optional. Default = the migration alone.
 * @returns {Promise<A>} What `read` gave.
 */
export async function migratedRows<A>(
  folder: string,
  write: (client: Prisma.TransactionClient) => Promise<void>,
  read: (client: Prisma.TransactionClient) => Promise<A>,
  options: MigratedOptions = {},
): Promise<A> {
  const folders = migrationFolders();
  const index = folders.indexOf(folder);
  if (index < 0) throw new Error(`Migration inconnue : ${folder}.`);
  const schema = `migration_test_${folder.split('_')[0]}`;
  const searchPath = `-c search_path="${schema}"`;
  const connection = new pg.Client({ connectionString: env.DATABASE_URL, options: searchPath });
  await connection.connect();
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL, options: searchPath }, { schema }) });
  try {
    // A schema left by an interrupted run dropped first.
    await connection.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await connection.query(`CREATE SCHEMA "${schema}"`);
    await migrationsRun(connection, folders.slice(0, index));
    await sharedRowsCopied(client, schema);
    await write(client);
    await migrationsRun(connection, options.later ? folders.slice(index) : [folder]);
    return await read(client);
  } finally {
    await client.$disconnect();
    await connection.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await connection.end();
  }
}
