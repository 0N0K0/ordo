import { defineConfig } from 'vitest/config';
import { TEST_ENV } from './vitest.config';

// The database is the one of `DATABASE_URL`: the `.env` of the API (loaded by `src/env.ts`, over these values), the
// variable of the CI otherwise. `test-db/setup.ts` refuses any database not on this machine.
const { DATABASE_URL: _unused, ...environment } = TEST_ENV;

/**
 * Integration tests of the API on a real PostgreSQL database (`npm run test:db`): the services and their SQL, with the
 * constraints and triggers of the migrations. One file at a time: they share the database.
 */
export default defineConfig({
  test: {
    include: ['test-db/**/*.test.ts'],
    setupFiles: ['test-db/setup.ts'],
    env: environment,
    fileParallelism: false,
    // A test of a migration runs every migration before it on a schema of its own: tens of seconds.
    testTimeout: 120_000,
    hookTimeout: 60_000,
  },
});
