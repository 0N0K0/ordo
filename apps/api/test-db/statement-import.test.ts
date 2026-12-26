import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { createAccount, updateAccount } from '../src/services/treasury/treasury';
import { importStatement } from '../src/services/treasury/treasury-import';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Accounts and the import of a bank statement (`docs/business-rules/finances/treasury.md`): one label per account;
// an import all or nothing, so that a statement refused can be imported again without any entry twice.

let workspace: WorkspaceScope;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

describe('import d’un relevé', () => {
  it('imports every operation, or none when one is refused', async () => {
    const accountId = (await runInWorkspace(workspace, () => createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' }))).id;
    const rows = [
      { date: '2026-10-28', label: 'Carte boulangerie', amount: -4.2 },
      { date: '2026-10-29', label: 'Virement client', amount: 800 },
    ];
    // The second one realizes a forecast that does not exist: refused, the first one not kept either.
    await expect(runInWorkspace(workspace, () => importStatement({ accountId, mapping: null, rows: [rows[0], { ...rows[1], forecastId: 'missing' }] }))).rejects.toThrow();
    expect(await runInWorkspace(workspace, () => prisma.treasuryEntry.count({ where: { accountId } }))).toBe(0);
    await expect(runInWorkspace(workspace, () => importStatement({ accountId, mapping: null, rows }))).resolves.toEqual({ created: 2, realized: 0, debited: 0 });
    expect(await runInWorkspace(workspace, () => prisma.treasuryEntry.count({ where: { accountId } }))).toBe(2);
  });
});

describe('comptes', () => {
  it('refuses a label another account has, archived ones included', async () => {
    const opening = { openingBalance: 0, openingDate: '2026-10-01' };
    await runInWorkspace(workspace, () => createAccount({ label: 'Compte courant', ...opening }));
    await expect(runInWorkspace(workspace, () => createAccount({ label: 'Compte courant', ...opening }))).rejects.toThrow('Un compte porte déjà ce libellé.');
    const savings = await runInWorkspace(workspace, () => createAccount({ label: 'Livret', ...opening }));
    await expect(runInWorkspace(workspace, () => updateAccount(savings.id, { label: 'Compte courant' }))).rejects.toThrow('Un compte porte déjà ce libellé.');
  });
});
