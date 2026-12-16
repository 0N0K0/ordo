import { afterEach, describe, expect, it } from 'vitest';
import { unscopedPrisma } from '../src/db';
import { importDocument } from '../src/services/accounting/imported-documents';
import { createDocument, createFromDocument, defaultFields, duplicateDocument } from '../src/services/accounting/accounting-documents';
import { updateCompanyProfile } from '../src/services/accounting/company';
import { createClient } from '../src/services/projects/clients';
import { DEMO_COMPANY_PROFILE } from '../prisma/fixtures/accounting';
import { createAccount, deleteAccount } from '../src/services/treasury/treasury';
import { accountWithRole, setAccountRole } from '../src/services/treasury/treasury-account-roles';
import { createWorkspace, deleteWorkspace } from '../src/services/workspaces/workspaces';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';

// Roles of a treasury account (`docs/business-rules/finances/treasury.md#comptes`): one account of the badge and one of
// collection by default at most in a workspace (partial unique indexes), an account may hold both; the account of
// collection a document copies (`docs/business-rules/finances/accounting.md`); an account documents are collected on is
// not deleted; a workspace goes with its accounts, their roles and the documents collected on them.

/** Workspaces made by the tests, deleted after each. */
const made: string[] = [];

afterEach(async () => {
  for (const id of made.splice(0)) if (await unscopedPrisma.workspace.findUnique({ where: { id } })) await deleteWorkspace(id);
});

/**
 * A new professional workspace, deleted after the test.
 * @returns {Promise<WorkspaceScope>} Workspace.
 */
const newWorkspace = async (): Promise<WorkspaceScope> => {
  const workspace = await createWorkspace({ label: `Rôles ${made.length} ${Date.now()}`, kind: 'PRO' });
  made.push(workspace.id);
  return { id: workspace.id, kind: workspace.kind };
};

/**
 * An imported invoice of 120 €, collected on the account by default.
 * @returns {Promise<string>} Imported document.
 */
const importedInvoice = async () =>
  (
    await importDocument(
      { type: 'INVOICE', number: `F-${Date.now()}`, issueDate: '2026-11-02', dueDate: null, clientId: null, clientName: 'Client', projectId: null, label: null, totalNet: 100, totalVat: 20, totalGross: 120, currency: 'EUR', note: null, settled: false },
      null,
    )
  ).id;

describe('rôles des comptes', () => {
  it('keeps one account of each role, takes it from the other one', async () => {
    const workspace = await newWorkspace();
    await runInWorkspace(workspace, async () => {
      const current = await createAccount({ label: 'Courant', openingBalance: 0, openingDate: '2026-01-01' });
      const savings = await createAccount({ label: 'Livret', openingBalance: 0, openingDate: '2026-01-01' });
      await setAccountRole('navBadge', current.id);
      await setAccountRole('navBadge', savings.id);
      expect(await accountWithRole('navBadge')).toBe(savings.id);
      // The database holds one at most.
      await expect(unscopedPrisma.treasuryAccount.update({ where: { id: current.id }, data: { navBadge: true } })).rejects.toThrow();
    });
  });

  it('keeps both roles of an account when the other role goes to another account', async () => {
    const workspace = await newWorkspace();
    await runInWorkspace(workspace, async () => {
      const current = await createAccount({ label: 'Courant', openingBalance: 0, openingDate: '2026-01-01' });
      const savings = await createAccount({ label: 'Livret', openingBalance: 0, openingDate: '2026-01-01' });
      await setAccountRole('navBadge', current.id);
      await setAccountRole('defaultCollection', current.id);
      await setAccountRole('navBadge', savings.id);
      expect(await accountWithRole('defaultCollection')).toBe(current.id);
      expect(await accountWithRole('navBadge')).toBe(savings.id);
      await setAccountRole('navBadge', null);
      expect(await accountWithRole('defaultCollection')).toBe(current.id);
    });
  });

  it('copies an open account of collection, takes the default one for an archived one; a credit note keeps it', async () => {
    const workspace = await newWorkspace();
    await runInWorkspace(workspace, async () => {
      await updateCompanyProfile(DEMO_COMPANY_PROFILE);
      const current = await createAccount({ label: 'Courant', openingBalance: 0, openingDate: '2026-01-01' });
      const old = await createAccount({ label: 'Ancien', openingBalance: 0, openingDate: '2026-01-01' });
      await setAccountRole('defaultCollection', current.id);
      const client = await createClient({ name: 'Atelier Durand', color: '#fab005', icon: null });
      const invoice = await createDocument('INVOICE', { ...(await defaultFields('INVOICE', client.id, '2026-11-02')), label: 'Site', lines: [] }, { collectionAccountId: old.id });
      await unscopedPrisma.treasuryAccount.update({ where: { id: old.id }, data: { archivedAt: new Date() } });
      expect((await duplicateDocument(invoice.id, '2026-11-02')).collectionAccountId).toBe(current.id);
      await unscopedPrisma.accountingDocument.update({ where: { id: invoice.id }, data: { status: 'FINAL', number: `F-${Date.now()}`, itemsNet: 0, globalDiscount: 0, deductions: 0, disbursements: 0, vatTotals: [] } });
      expect((await createFromDocument(invoice.id, 'CREDIT_NOTE', { issueDate: '2026-11-02' })).collectionAccountId).toBe(old.id);
    });
  });

  it('refuses to delete an account documents are collected on', async () => {
    const workspace = await newWorkspace();
    await runInWorkspace(workspace, async () => {
      const account = await createAccount({ label: 'Courant', openingBalance: 0, openingDate: '2026-01-01' });
      await setAccountRole('defaultCollection', account.id);
      const id = await importedInvoice();
      expect((await unscopedPrisma.importedDocument.findUniqueOrThrow({ where: { id } })).collectionAccountId).toBe(account.id);
      await expect(deleteAccount(account.id)).rejects.toThrow('Des documents ont ce compte d’encaissement');
    });
  });

  it('deletes a workspace with its account of the badge, of collection, and the documents collected on it', async () => {
    const workspace = await newWorkspace();
    const accountId = await runInWorkspace(workspace, async () => {
      const account = await createAccount({ label: 'Courant', openingBalance: 0, openingDate: '2026-01-01' });
      await setAccountRole('navBadge', account.id);
      await setAccountRole('defaultCollection', account.id);
      await importedInvoice();
      return account.id;
    });
    await deleteWorkspace(workspace.id);
    expect(await unscopedPrisma.treasuryAccount.findUnique({ where: { id: accountId } })).toBeNull();
    expect(await unscopedPrisma.importedDocument.count({ where: { workspaceId: workspace.id } })).toBe(0);
  });
});
