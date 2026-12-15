import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import { TEST_ENV } from './vitest.config';

// The database is the one of `DATABASE_URL`: the `.env` of the API (loaded by `src/env.ts`, over these values), the
// variable of the CI otherwise. `test-db/setup.ts` refuses any database not on this machine.
const { DATABASE_URL: _unused, ...environment } = TEST_ENV;

/** First call of `migratedRows` in a file (type arguments allowed), its first argument caught: a folder, or a name. */
const MIGRATED_CALL = /\bmigratedRows\s*(?:<[\s\S]*?>)?\(\s*(?:'(\d{14})_[^']*'|([A-Za-z_$][\w$]*))/;

/**
 * Migration a test file tests: the timestamp of the folder given to its first `migratedRows`, written there or in the
 * constant it names; null when it uses no `migratedRows` (or names a folder some other way).
 * @param {TestSpecification} file Test file.
 * @returns {string | null} Timestamp of the migration.
 */
function migrationOf(file: TestSpecification): string | null {
  const code = readFileSync(file.moduleId, 'utf8');
  const call = MIGRATED_CALL.exec(code);
  if (!call) return null;
  if (call[1]) return call[1];
  return new RegExp(`\\bconst\\s+${call[2].replace(/\$/g, '\\$')}\\s*=\\s*'(\\d{14})_`).exec(code)?.[1] ?? null;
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
