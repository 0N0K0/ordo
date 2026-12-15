import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import pg from 'pg';
import { assertLocalDatabase } from '../prisma/fixtures/local-database';

/**
 * Schema the migration tests keep for the run (`migratedRows` of `test-db/migration-run.ts`): the database as it was
 * before the migration of the test.
 */
export const BASE_SCHEMA = 'migration_test_base';

/** Folder of the API: its `.env`. */
const API_DIR = fileURLToPath(new URL('..', import.meta.url));

/**
 * Drops the schema the migration tests keep for the run: one left by an
 * earlier run may hold migrations changed since.
 * @returns {Promise<void>} Once dropped.
 */
async function baseDropped(): Promise<void> {
  // The database of the tests: the `.env` of the API wins over the variables, as in `src/env.ts`.
  config({ path: `${API_DIR}.env`, override: true, quiet: true });
  const url = process.env.DATABASE_URL;
  if (!url) return;
  assertLocalDatabase(url);
  const connection = new pg.Client({ connectionString: url });
  await connection.connect();
  try {
    await connection.query(`DROP SCHEMA IF EXISTS "${BASE_SCHEMA}" CASCADE`);
  } finally {
    await connection.end();
  }
}

/**
 * Before the integration tests: the schema of the migration tests dropped; after them too.
 * @returns {Promise<() => Promise<void>>} What runs after the tests.
 */
export default async function setup(): Promise<() => Promise<void>> {
  await baseDropped();
  return baseDropped;
}
