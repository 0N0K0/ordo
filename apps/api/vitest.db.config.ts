import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import { TEST_ENV } from './vitest.config';

// The database is the one of `DATABASE_URL`: the `.env` of the API (loaded by `src/env.ts`, over these values), the
// variable of the CI otherwise. `test-db/setup.ts` refuses any database not on this machine.
const { DATABASE_URL: _unused, ...environment } = TEST_ENV;

/** Migration a test file runs through `migratedRows` (the first folder it names), or null. */
const MIGRATION_FOLDER = /(\d{14})_[a-z0-9_]+/;

/**
 * Migration a test file tests (its folder's timestamp), or null when it uses no `migratedRows`.
 * @param {TestSpecification} file Test file.
 * @returns {string | null} Timestamp of the migration.
 */
function migrationOf(file: TestSpecification): string | null {
  const code = readFileSync(file.moduleId, 'utf8');
  return /\bmigratedRows\s*[<(]/.test(code) ? (MIGRATION_FOLDER.exec(code)?.[1] ?? null) : null;
}

/**
 * Order of the files: the migration tests first, in the order of their migrations (the schema they share only moves
 * forward, `test-db/migration-run.ts`), then the others in the usual order.
 */
class MigrationsFirst extends BaseSequencer {
  /**
   * Sorts the files.
   * @param {TestSpecification[]} files Files.
   * @returns {Promise<TestSpecification[]>} Files in their order.
   */
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const usual = await super.sort(files);
    const migrations = usual.map((file) => ({ file, migration: migrationOf(file) })).filter((item): item is { file: TestSpecification; migration: string } => item.migration !== null);
    migrations.sort((a, b) => a.migration.localeCompare(b.migration));
    const first = new Set(migrations.map(({ file }) => file));
    return [...migrations.map(({ file }) => file), ...usual.filter((file) => !first.has(file))];
  }
}

/**
 * Integration tests of the API on a real PostgreSQL database (`npm run test:db`): the services and their SQL, with the
 * constraints and triggers of the migrations. One file at a time: they share the database.
 */
export default defineConfig({
  test: {
    include: ['test-db/**/*.test.ts'],
    globalSetup: ['test-db/global-setup.ts'],
    setupFiles: ['test-db/setup.ts'],
    env: environment,
    fileParallelism: false,
    sequence: { sequencer: MigrationsFirst },
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
