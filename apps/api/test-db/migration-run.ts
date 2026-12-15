import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../src/generated/prisma/client';
import { env } from '../src/env';
import { inject } from 'vitest';
import './global-setup';

// A migration tested on its own SQL (read from its file, never copied in a test) on the database as it was right
// before it: a schema made by the migrations before it (read from their files, run in their order as `prisma migrate
// deploy` runs them). The accounts and workspaces are copied there, the rows of before written, the migration run
// (then, when asked, every later one: the database as it is today) and the rows after it read, all in one transaction
// rolled back at the end: the schema is back as the migrations before it made it, for the next test. That schema
// (`BASE_SCHEMA`, named for the run: two runs on one database never share it) is kept for the whole run and only moves
// forward (the migrations between two tests run once); `test-db/global-setup.ts` drops it after the run, and those
// left by runs stopped long ago, and `vitest.db.config.ts` runs the files of the
// migration tests first, in the order of their migrations. A migration that adds a value to an enum cannot run in a
// transaction on PostgreSQL 9.6: a test that runs one gets a schema of its own, made by every migration before, then
// dropped. Nothing stays.

/**
 * Time a test of a migration may take (its `describe`, `{ timeout }`): the first one of a run makes the schema of
 * before (every migration before it, about 25 s on an idle server, several times that when other runs share the
 * server), as does a test that runs a migration adding a value to an enum.
 */
export const MIGRATION_TEST_TIMEOUT = 120_000;

/** Schema kept for the run (named by `test-db/global-setup.ts`, its own to each run): the database before the migration of the test. */
const BASE_SCHEMA = inject('migrationBase');
if (!BASE_SCHEMA) throw new Error('Schéma des tests de migration non nommé : lancez-les par `vitest.db.config.ts` (`test-db/global-setup.ts`).');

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
 * End of a piece of SQL that a semicolon does not split, from its start: a comment, a quoted text or name, a
 * dollar-quoted body (`$$` or `$tag$`); -1 when none starts there.
 * @param {string} sql SQL.
 * @param {number} start Index.
 * @returns {number} Index right after the piece, or -1.
 */
function unsplitEnd(sql: string, start: number): number {
  /**
   * Index right after a closing text, from a position.
   * @param {string} closing Closing text.
   * @param {number} from Index the search starts at.
   * @returns {number} Index right after it (the end of the SQL when missing).
   */
  const after = (closing: string, from: number) => {
    const found = sql.indexOf(closing, from);
    return found < 0 ? sql.length : found + closing.length;
  };
  if (sql.startsWith('--', start)) return after('\n', start);
  if (sql.startsWith('/*', start)) return after('*/', start + 2);
  const quote = sql[start];
  if (quote === "'" || quote === '"') {
    // A quote doubled inside stays inside.
    let index = start + 1;
    for (;;) {
      index = after(quote, index);
      if (sql[index] !== quote) return index;
      index += 1;
    }
  }
  const tag = /^\$[A-Za-z_]*\$/.exec(sql.slice(start, start + 64))?.[0];
  return tag ? after(tag, start + tag.length) : -1;
}

/**
 * Statements of a SQL text, in their order: split on the semicolons outside comments, quoted texts and names, and
 * dollar-quoted bodies.
 * @param {string} sql SQL.
 * @returns {string[]} Statements, without the transaction they are in.
 */
export function statementsOf(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let index = 0;
  while (index < sql.length) {
    const end = unsplitEnd(sql, index);
    if (end >= 0) {
      // A comment is left out; the rest is kept as written.
      if (!sql.startsWith('--', index) && !sql.startsWith('/*', index)) current += sql.slice(index, end);
      else current += ' ';
      index = end;
      continue;
    }
    if (sql[index] === ';') {
      statements.push(current.trim());
      current = '';
    } else current += sql[index];
    index += 1;
  }
  statements.push(current.trim());
  return statements.filter((statement) => statement && !/^(BEGIN|COMMIT)$/i.test(statement));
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

/** The lines of a migration that open or close its own transaction: left out when it runs in the test's one. */
const OWN_TRANSACTION = /^\s*(BEGIN|COMMIT)\s*;\s*$/gim;

/** What `read` gave, thrown to roll the transaction of the test back. */
class RolledBack<A> {
  /**
   * Keeps what `read` gave.
   * @param {A} value What `read` gave.
   */
  constructor(readonly value: A) {}
}

/**
 * Brings the schema kept for the run to the database as it was right before a migration: made again (every migration
 * before it) when missing or past it, otherwise moved forward by the migrations between. Its comment holds the number
 * of migrations run there, emptied while they run (a run stopped half way makes it again).
 * @param {pg.Client} connection Connection, on that schema.
 * @param {readonly string[]} folders Folders of every migration, in their order.
 * @param {number} index Rank of the migration tested.
 * @returns {Promise<void>} Once there.
 */
async function baseBefore(connection: pg.Client, folders: readonly string[], index: number): Promise<void> {
  const { rows } = await connection.query<{ made: string | null }>(`SELECT obj_description(oid, 'pg_namespace') AS made FROM pg_namespace WHERE nspname = $1`, [BASE_SCHEMA]);
  let made = rows.length && rows[0].made !== null ? Number(rows[0].made) : -1;
  if (!(made >= 0 && made <= index)) {
    await connection.query(`DROP SCHEMA IF EXISTS "${BASE_SCHEMA}" CASCADE`);
    await connection.query(`CREATE SCHEMA "${BASE_SCHEMA}"`);
    made = 0;
  }
  if (made === index) return;
  await connection.query(`COMMENT ON SCHEMA "${BASE_SCHEMA}" IS NULL`);
  await migrationsRun(connection, folders.slice(made, index));
  await connection.query(`COMMENT ON SCHEMA "${BASE_SCHEMA}" IS '${index}'`);
}

/**
 * Runs a migration over rows written as before it, on the database as it was right before it, and reads the rows
 * after it. `write` and `read` get a client of that schema, in one transaction: their raw queries (unqualified) and
 * their models reach its tables; a statement expected to fail runs through `undoneOnError`, the transaction going on.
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
  const tested = options.later ? folders.slice(index) : [folder];
  if (tested.some((item) => ENUM_VALUE_ADDED.test(migrationSql(item)))) return migratedApart(folders, index, tested, write, read);
  const searchPath = `-c search_path="${BASE_SCHEMA}"`;
  const connection = new pg.Client({ connectionString: env.DATABASE_URL, options: searchPath });
  await connection.connect();
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL, options: searchPath }, { schema: BASE_SCHEMA }) });
  try {
    await baseBefore(connection, folders, index);
    await client.$transaction(
      async (tx) => {
        // A constraint checked at the commit (never reached) checked at once, as the commit would.
        await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
        await sharedRowsCopied(tx, BASE_SCHEMA);
        await write(tx);
        for (const item of tested) await migrationRunIn(tx, item);
        throw new RolledBack(await read(tx));
      },
      { maxWait: MIGRATION_TEST_TIMEOUT, timeout: MIGRATION_TEST_TIMEOUT },
    );
    throw new Error('Transaction du test de migration non annulée.');
  } catch (error) {
    if (error instanceof RolledBack) return error.value as A;
    throw error;
  } finally {
    await client.$disconnect();
    await connection.end();
  }
}

/**
 * `migratedRows` for migrations among which one adds a value to an enum (refused in a transaction by PostgreSQL 9.6):
 * on a schema of its own, made by every migration before, the migrations run on their own, then dropped whatever
 * happened. `write` and `read` each get their own transaction.
 * @param {readonly string[]} folders Folders of every migration, in their order.
 * @param {number} index Rank of the migration tested.
 * @param {readonly string[]} tested Migrations run after `write`.
 * @param {(client: Prisma.TransactionClient) => Promise<void>} write Rows of before.
 * @param {(client: Prisma.TransactionClient) => Promise<A>} read Rows after.
 * @returns {Promise<A>} What `read` gave.
 */
async function migratedApart<A>(
  folders: readonly string[],
  index: number,
  tested: readonly string[],
  write: (client: Prisma.TransactionClient) => Promise<void>,
  read: (client: Prisma.TransactionClient) => Promise<A>,
): Promise<A> {
  const schema = `${BASE_SCHEMA}_${folders[index].split('_')[0]}`;
  const searchPath = `-c search_path="${schema}"`;
  const connection = new pg.Client({ connectionString: env.DATABASE_URL, options: searchPath });
  await connection.connect();
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL, options: searchPath }, { schema }) });
  const inTransaction = { maxWait: MIGRATION_TEST_TIMEOUT, timeout: MIGRATION_TEST_TIMEOUT };
  try {
    // A schema left by an interrupted run dropped first.
    await connection.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await connection.query(`CREATE SCHEMA "${schema}"`);
    await migrationsRun(connection, folders.slice(0, index));
    await sharedRowsCopied(client, schema);
    await client.$transaction(write, inTransaction);
    await migrationsRun(connection, tested);
    return await client.$transaction(read, inTransaction);
  } finally {
    await client.$disconnect();
    await connection.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await connection.end();
  }
}

/**
 * Runs a migration in the transaction of a test (`migratedRows`), without the lines that open or close its own: run
 * again by a test that checks it changes nothing the second time.
 * @param {Prisma.TransactionClient} tx Client given by `migratedRows`.
 * @param {string} folder Folder of the migration.
 * @returns {Promise<void>} Once run.
 */
export async function migrationRunIn(tx: Prisma.TransactionClient, folder: string): Promise<void> {
  await tx.$executeRawUnsafe(migrationSql(folder).replace(OWN_TRANSACTION, '')).catch((error: Error) => {
    throw new Error(`Migration ${folder} : ${error.message}`, { cause: error });
  });
}

/**
 * Runs a statement of `read` (or `write`) expected to fail without ending its transaction: undone alone (a savepoint)
 * when it fails, its error thrown.
 * @param {Prisma.TransactionClient} tx Client given by `migratedRows`.
 * @param {() => Promise<A>} run Statement.
 * @returns {Promise<A>} What it gave.
 */
export async function undoneOnError<A>(tx: Prisma.TransactionClient, run: () => Promise<A>): Promise<A> {
  await tx.$executeRawUnsafe('SAVEPOINT migration_test_step');
  try {
    const value = await run();
    await tx.$executeRawUnsafe('RELEASE SAVEPOINT migration_test_step');
    return value;
  } catch (error) {
    await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT migration_test_step');
    throw error;
  }
}
