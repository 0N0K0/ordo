import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { createDocument, defaultFields, finalizeDocument } from '../src/services/accounting/accounting-documents';
import { updateClientDetails } from '../src/services/projects/clients';
import { invoiceCategories, updateCompanyProfile } from '../src/services/accounting/company';
import { recordPayment } from '../src/services/accounting/document-tracking';
import { createClient } from '../src/services/projects/clients';
import { createAccount, realizeForecast, updateEntry } from '../src/services/treasury/treasury';
import { budgetReport, createBudget } from '../src/services/treasury/treasury-budgets';
import { setInvoiceCategories } from '../src/services/treasury/treasury-settings';
import { createCategory, deleteCategory } from '../src/services/categories/categories';
import { saveContext } from '../src/services/treasury/treasury-team';
import { assertKindContextsKept } from '../src/services/treasury/treasury-contexts';
import { deleteScheduleType } from '../src/services/calendar/work-schedules';
import { ARCHIVED_MESSAGE } from '../src/services/core/archive';
import { setArchived } from '../src/services/workspaces/archive';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { DEMO_COMPANY_PROFILE, legalIds } from '../prisma/fixtures/accounting';
import { createEntry, EMPTY_ENTRY, parisAt, treasuryCategoryIds, workspaceOf } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Categories of the treasury as sets (`docs/business-rules/finances/treasury.md`): an entry, a line, a budget and the
// invoicing settings have several categories, of one tree for money in and out alike; a budget counts the movements
// having all its categories; deleting a category leaves the other ones, and deletes the budgets having it.

let workspace: WorkspaceScope;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

/**
 * Ids of the categories of an entry, sorted.
 * @param {string} id Entry.
 * @returns {Promise<string[]>} Category ids.
 */
const categoriesOf = async (id: string) => (await prisma.treasuryEntry.findUniqueOrThrow({ where: { id }, select: { categories: { select: { categoryId: true } } } })).categories.map((link) => link.categoryId).sort();

/**
 * An account and three categories of the workspace (one under another).
 * @returns {Promise<{ accountId: string, equipment: string, computing: string, home: string }>} Ids.
 */
async function treasury() {
  const accountId = (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;
  const equipment = (await createCategory({ label: 'Équipement', parentId: null, forTreasury: true })).id;
  const computing = (await createCategory({ label: 'Informatique', parentId: null, forTreasury: true })).id;
  // Of money in and out alike: a category may sit under any other.
  const home = (await createCategory({ label: 'Maison', parentId: equipment, forTreasury: true })).id;
  return { accountId, equipment, computing, home };
}

describe('catégories d’un mouvement', () => {
  it('keeps a set on the entry and on its lines, whatever their direction; a forecast realized keeps them', async () => {
    await runInWorkspace(workspace, async () => {
      const { accountId, equipment, computing, home } = await treasury();
      const entry = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-10-20', label: 'Écran', amount: -300, categoryIds: [computing, equipment, computing], methodId: null });
      expect(await categoriesOf(entry.id)).toEqual([computing, equipment].sort());
      // A refund in the same categories: no direction refused.
      const refund = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-10-21', label: 'Remboursement', amount: 50, categoryIds: [equipment], methodId: null });
      expect(await categoriesOf(refund.id)).toEqual([equipment]);
      // Only the set is written.
      await updateEntry(entry.id, { categoryIds: [home] });
      expect(await categoriesOf(entry.id)).toEqual([home]);
      const forecast = await createEntry({
        ...EMPTY_ENTRY,
        accountId,
        status: 'FORECAST',
        date: '2026-11-10',
        label: 'Box',
        amount: -40,
        categoryIds: [],
        methodId: null,
        lines: [{ label: null, mode: 'AMOUNT', value: -40, memberId: null, categoryIds: [computing, home], contextId: null }],
      });
      // Its only part (its line): an entry of that line's fields.
      const actual = await realizeForecast(forecast.id, '2026-11-10', { date: '2026-11-09', amount: -40 });
      expect(await categoriesOf(actual.id)).toEqual([computing, home].sort());
    });
  });

  it('a category deleted: taken off the entries and the budgets, a budget it was the only category of deleted', async () => {
    await runInWorkspace(workspace, async () => {
      const { accountId, equipment, computing } = await treasury();
      const entry = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-10-20', label: 'Écran', amount: -300, categoryIds: [computing, equipment], methodId: null });
      const both = await createBudget({ month: '2026-10', memberId: null, contextId: null, categoryIds: [equipment, computing], amount: -500, repeatEvery: null, repeatUntil: null });
      await createBudget({ month: '2026-10', memberId: null, contextId: null, categoryIds: [computing], amount: -100, repeatEvery: null, repeatUntil: null });
      await deleteCategory(computing);
      expect(await categoriesOf(entry.id)).toEqual([equipment]);
      const budgets = await prisma.treasuryBudget.findMany({ select: { id: true, categories: { select: { categoryId: true } } } });
      expect(budgets).toEqual([{ id: both.id, categories: [{ categoryId: equipment }] }]);
    });
  });
});

describe('catégories d’un autre espace', () => {
  it('refuses them on an entry, a line, a budget and the invoicing settings', async () => {
    const { id: otherId, kind } = await workspaceOf('PERSO', 'Maison');
    const elsewhere = await runInWorkspace({ id: otherId, kind }, async () => (await treasuryCategoryIds())('Ailleurs')[0] ?? (await createCategory({ label: 'Ailleurs', parentId: null, forTreasury: true })).id);
    await runInWorkspace(workspace, async () => {
      const { accountId } = await treasury();
      const entry = { ...EMPTY_ENTRY, accountId, status: 'ACTUAL' as const, date: '2026-10-20', label: 'Écran', amount: -300, methodId: null };
      await expect(createEntry({ ...entry, categoryIds: [elsewhere] })).rejects.toThrow('Catégorie introuvable.');
      await expect(createEntry({ ...entry, categoryIds: [], lines: [{ label: null, mode: 'AMOUNT', value: -300, memberId: null, categoryIds: [elsewhere], contextId: null }] })).rejects.toThrow('Catégorie introuvable.');
      await expect(createBudget({ month: '2026-10', memberId: null, contextId: null, categoryIds: [elsewhere], amount: -100, repeatEvery: null, repeatUntil: null })).rejects.toThrow('Catégorie introuvable.');
      await updateCompanyProfile(DEMO_COMPANY_PROFILE);
      await expect(setInvoiceCategories({ invoiceCategoryIds: [elsewhere] })).rejects.toThrow('Catégorie introuvable.');
      expect(await prisma.treasuryEntry.count()).toBe(0);
    });
  });
});

describe('contexte d’un mouvement', () => {
  it('keeps the context of an entry, refuses one of another workspace, moves to the lines when split', async () => {
    const { id: otherId, kind } = await workspaceOf('PERSO', 'Maison');
    const elsewhere = await runInWorkspace({ id: otherId, kind }, async () => (await saveContext(null, { label: 'Ailleurs', color: '#228be6' })).id);
    await runInWorkspace(workspace, async () => {
      const { accountId } = await treasury();
      const holidays = (await saveContext(null, { label: 'Vacances', color: '#fab005' })).id;
      const entry = { ...EMPTY_ENTRY, accountId, status: 'ACTUAL' as const, date: '2026-10-20', label: 'Glaces', amount: -12, categoryIds: [], methodId: null };
      await expect(createEntry({ ...entry, contextId: elsewhere })).rejects.toThrow('Contexte introuvable.');
      const created = await createEntry({ ...entry, contextId: holidays });
      expect((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: created.id } })).contextId).toBe(holidays);
      // Split, it has its contexts on its lines only.
      await expect(updateEntry(created.id, { lines: [{ label: null, mode: 'AMOUNT', value: -12, memberId: null, categoryIds: [], contextId: holidays }] })).rejects.toMatchObject({
        extensions: { fields: { contextId: 'Décomposé : à préciser sur les lignes.' } },
      });
      await updateEntry(created.id, { contextId: null, lines: [{ label: null, mode: 'AMOUNT', value: -12, memberId: null, categoryIds: [], contextId: holidays }] });
      expect((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: created.id } })).contextId).toBeNull();
    });
  });

  it('an archived context: refused when newly given, kept when already there', async () => {
    await runInWorkspace(workspace, async () => {
      const { accountId } = await treasury();
      const holidays = await saveContext(null, { label: 'Vacances', color: '#fab005' });
      const kept = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-10-20', label: 'Glaces', amount: -12, categoryIds: [], contextId: holidays.id, methodId: null });
      const other = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-10-21', label: 'Badge', amount: -8, categoryIds: [], methodId: null });
      await setArchived('SCHEDULE_TYPE', [holidays.scheduleTypeId], true);
      await expect(updateEntry(other.id, { contextId: holidays.id })).rejects.toThrow(ARCHIVED_MESSAGE);
      // Kept: another field of the entry saved, and its context given again as it is.
      await updateEntry(kept.id, { label: 'Glaces à la plage' });
      await updateEntry(kept.id, { contextId: holidays.id });
      expect((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: kept.id } })).contextId).toBe(holidays.id);
    });
  });

  it('its kind deleted: the entry loses its context; its kind no longer a context: refused while an entry has it', async () => {
    await runInWorkspace(workspace, async () => {
      const { accountId } = await treasury();
      const holidays = await saveContext(null, { label: 'Vacances', color: '#fab005' });
      const entry = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-10-20', label: 'Glaces', amount: -12, categoryIds: [], contextId: holidays.id, methodId: null });
      await expect(assertKindContextsKept(holidays.scheduleTypeId, { budgetContext: false, sharedContext: false })).rejects.toThrow('Ce contexte a 1 mouvement');
      await deleteScheduleType(holidays.scheduleTypeId);
      expect((await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: entry.id } })).contextId).toBeNull();
    });
  });

  it('a forecast realized: the actual entry has its context', async () => {
    await runInWorkspace(workspace, async () => {
      const { accountId } = await treasury();
      const holidays = await saveContext(null, { label: 'Vacances', color: '#fab005' });
      const forecast = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'FORECAST', date: '2026-11-10', label: 'Gîte', amount: -400, categoryIds: [], contextId: holidays.id, methodId: null });
      const actual = await realizeForecast(forecast.id, '2026-11-10', { date: '2026-11-09', amount: -400 });
      expect(actual.contextId).toBe(holidays.id);
    });
  });
});

describe('budgets', () => {
  it('count the movements having all their categories, net', async () => {
    const rows = await runInWorkspace(workspace, async () => {
      const { accountId, equipment, computing } = await treasury();
      await createBudget({ month: '2026-10', memberId: null, contextId: null, categoryIds: [equipment, computing], amount: -500, repeatEvery: null, repeatUntil: null });
      await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-10-20', label: 'Écran', amount: -300, categoryIds: [computing, equipment], methodId: null });
      await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-10-22', label: 'Retour', amount: 100, categoryIds: [computing, equipment], methodId: null });
      await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-10-23', label: 'Câble', amount: -20, categoryIds: [computing], methodId: null });
      return budgetReport('2026-10', '2026-10', null, '2026-11-02');
    });
    expect(rows.filter((row) => row.budgeted)).toEqual([expect.objectContaining({ budget: -50000, actual: -20000 })]);
    expect(rows.filter((row) => !row.budgeted)).toEqual([expect.objectContaining({ actual: -2000 })]);
  });
});

describe('catégories des factures', () => {
  it('a payment recorded from an invoice takes every category set for the invoices', async () => {
    const { entryCategories, expected } = await runInWorkspace(workspace, async () => {
      await updateCompanyProfile(DEMO_COMPANY_PROFILE);
      const { accountId, equipment, computing } = await treasury();
      await setInvoiceCategories({ invoiceCategoryIds: [equipment, computing] });
      // Only the set given is written: the other one stays empty.
      expect((await invoiceCategories()).creditNoteCategoryIds).toEqual([]);
      const client = await createClient({ name: 'Boulangerie Martin', color: '#fab005', icon: null });
      await updateClientDetails(client.id, {
        kind: 'COMPANY',
        firstName: null,
        lastName: null,
        address: { lines: ['3 rue de la Paix'], postalCode: '69001', city: 'Lyon', region: '', country: 'FR' },
        email: 'contact@exemple.fr',
        phones: [],
        website: null,
        ...legalIds('84123456'),
        vatNumber: null,
        activityCode: null,
      });
      const invoice = await createDocument('INVOICE', {
        ...(await defaultFields('INVOICE', client.id, '2026-11-02')),
        label: 'Maquettes',
        lines: [{ kind: 'ITEM', label: 'Maquettes', description: null, quantity: 1, unit: 'UNIT', unitPrice: 800, vatRate: 20, discountType: null, discountValue: null }],
      });
      await finalizeDocument(invoice.id);
      await recordPayment(invoice.id, { accountId, date: '2026-11-02', amount: 960, methodId: null });
      const entry = await prisma.treasuryEntry.findFirstOrThrow({ where: { allocations: { some: { documentId: invoice.id } } }, select: { id: true } });
      return { entryCategories: await categoriesOf(entry.id), expected: [equipment, computing].sort() };
    });
    expect(entryCategories).toEqual(expected);
  });
});
