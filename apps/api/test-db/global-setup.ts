import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { assertLocalDatabase } from '../prisma/fixtures/local-database';

declare module 'vitest' {
  interface ProvidedContext {
    /** Schema the migration tests of this run keep (`BASE_SCHEMA`), named by `global-setup.ts`. */
    migrationBase: string;
  }
}

/**
 * Prefix of the schemas of the migration tests: `migration_test_<second the run started>_<random>`, the schema kept
 * for the run, and the same followed by `_<migration>` for a test that has a schema of its own. Two runs on the same
 * database each have their own.
 */
const SCHEMA_PREFIX = 'migration_test_';

/** Schemas of the migration tests named as `SCHEMA_PREFIX` says, the second their run started caught. */
const RUN_SCHEMA = /^migration_test_(\d{10})_[0-9a-f]{6}(_\d+)?$/;

/** Age (seconds) past which the schemas of another run are taken as left by a run stopped half way, and dropped. */
const STALE_AFTER = 6 * 60 * 60;

/** Folder of the API: its `.env`. */
const API_DIR = fileURLToPath(new URL('..', import.meta.url));

/**
 * Runs queries on the database of the tests (the `.env` of the API wins over the variables, as in `src/env.ts`);
 * nothing without database.
 * @param {(connection: pg.Client) => Promise<void>} run Queries.
 * @returns {Promise<void>} Once run.
 */
async function onDatabase(run: (connection: pg.Client) => Promise<void>): Promise<void> {
  config({ path: `${API_DIR}.env`, override: true, quiet: true });
  const url = process.env.DATABASE_URL;
  if (!url) return;
  assertLocalDatabase(url);
  const connection = new pg.Client({ connectionString: url });
  await connection.connect();
  try {
    await run(connection);
  } finally {
    await connection.end();
  }
}

/**
 * Drops the schemas of the migration tests that match a test: those of this run, or those left by old runs.
 * @param {pg.Client} connection Connection.
 * @param {(name: string, started: number) => boolean} dropped Whether a schema goes (its name, its run's start).
 * @returns {Promise<void>} Once dropped.
 */
async function schemasDropped(connection: pg.Client, dropped: (name: string, started: number) => boolean): Promise<void> {
  const { rows } = await connection.query<{ name: string }>(`SELECT nspname AS name FROM pg_namespace WHERE nspname LIKE 'migration\\_test\\_%'`);
  for (const { name } of rows) {
    const started = RUN_SCHEMA.exec(name)?.[1];
    if (started && dropped(name, Number(started))) await connection.query(`DROP SCHEMA IF EXISTS "${name}" CASCADE`);
  }
}

/**
 * Before the integration tests: names the schema the migration tests of this run keep (given to them by `inject`) and
 * drops the schemas left by runs stopped long ago; after them, drops the schemas of this run.
 * @param {TestProject} project Project of the tests.
 * @returns {Promise<() => Promise<void>>} What runs after the tests.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const now = Math.floor(Date.now() / 1000);
  const base = `${SCHEMA_PREFIX}${now}_${randomBytes(3).toString('hex')}`;
  project.provide('migrationBase', base);
  await onDatabase((connection) => schemasDropped(connection, (_name, started) => started < now - STALE_AFTER));
  return () => onDatabase((connection) => schemasDropped(connection, (name) => name === base || name.startsWith(`${base}_`)));
}
