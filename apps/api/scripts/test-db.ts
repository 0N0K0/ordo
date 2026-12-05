import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import { assertLocalDatabase } from '../prisma/fixtures/local-database';

/** Folder of the API, wherever the script is launched from: its `.env`, its configs. */
const API_DIR = fileURLToPath(new URL('..', import.meta.url));

// Integration tests of the API on its database (`npm run test:db`), then the demo data loaded again (`prisma db seed
// -- --force`), whether the tests passed or not: the demo comes back (not the data typed by hand). Exits with the status
// of the tests. Refused, before any command, on a database not on this machine. `TEST_DB_NO_SEED=1` skips the reload
// (the CI: its database is thrown away after the run).

// The database the API reaches: its `.env` wins over the variables, as in `src/env.ts`.
config({ path: `${API_DIR}.env`, override: true, quiet: true });
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL manquante : rien n’est lancé.');
  process.exit(1);
}
try {
  assertLocalDatabase(url);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}

/**
 * Runs a command of the API (in `apps/api`), its output shown.
 * @param {string[]} args Arguments of `npx`.
 * @returns {number | null} Exit status; null when it could not start.
 */
const run = (args: string[]): number | null => spawnSync('npx', ['--no-install', ...args], { stdio: 'inherit', cwd: API_DIR }).status;

const status = run(['vitest', 'run', '--config', 'vitest.db.config.ts']);
// The tests started on the database of this machine: the demo loaded again.
if (status !== null && process.env.TEST_DB_NO_SEED !== '1') {
  console.log('\nRechargement des données de démo (prisma db seed -- --force)…');
  if (run(['prisma', 'db', 'seed', '--', '--force']) !== 0) console.warn('Données de démo non rechargées : relancez `npm run db:seed`.');
}
process.exit(status ?? 1);
