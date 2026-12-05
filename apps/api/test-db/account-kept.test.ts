import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { unscopedPrisma } from '../src/db';
import { appAccount } from '../prisma/fixtures/factories';
import { demoIssues } from './demo-coherence';

// The account that administers the app (made by `npm run user:create`) never changes: the seed (its purge, then the
// loading of the demo data) empties and fills the workspaces only, never its row (username, email, password). The demo
// data it loads hold together, read back from the database (`demo-coherence.ts`).

/** Folder of the API, where the seed runs from (its `.env`). */
const API = fileURLToPath(new URL('..', import.meta.url));

/**
 * The whole row of the account, as compared before and after.
 * @param {string} id Account.
 * @returns {Promise<object>} Its row.
 */
const accountRow = (id: string) => unscopedPrisma.user.findUniqueOrThrow({ where: { id } });

describe('compte administrateur', () => {
  it('stays the same through the seed: its purge and the loading of the demo data', { timeout: 600_000 }, async () => {
    const account = await appAccount();
    const before = await accountRow(account.id);
    const count = await unscopedPrisma.user.count();

    // The seed itself, as `npm run db:seed -- --force` runs it.
    const seed = spawnSync('npx', ['--no-install', 'prisma', 'db', 'seed', '--', '--force'], { cwd: API, stdio: 'inherit' });
    expect(seed.status).toBe(0);

    expect(await accountRow(account.id)).toEqual(before);
    expect(await unscopedPrisma.user.count()).toBe(count);
  });
});

describe('données de démo', () => {
  it('hold together as the seed wrote them: workspaces, projects, people, time, ticks, exceptions, invoices', { timeout: 120_000 }, async () => {
    expect(await demoIssues()).toEqual([]);
  });
});
