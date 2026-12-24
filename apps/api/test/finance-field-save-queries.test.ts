import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateClientContact } from '../src/services/accounting/client-parties';
import { updateClientDetails } from '../src/services/projects/clients';
import { updateCatalogItem } from '../src/services/accounting/catalog';
import { updateCompanyProfile } from '../src/services/accounting/company';
import { updateDocument } from '../src/services/accounting/accounting-documents';
import { updateImportedDocument } from '../src/services/accounting/imported-documents';
import { updateAccount, updateEntry } from '../src/services/treasury/treasury';
import { updateBudget } from '../src/services/treasury/treasury-budgets';
import { updatePaymentMethod } from '../src/services/treasury/treasury-settings';
import { deleteCategory, updateCategory } from '../src/services/categories/categories';
import { saveRelation } from '../src/services/treasury/treasury-team';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer } from './query-counter';

/**
 * A decimal as Prisma reads it (only its number is used).
 * @param {number} value Value.
 * @returns {{ toNumber: () => number }} Decimal.
 */
const decimal = (value: number) => ({ toNumber: () => value });

/** A line of an invoice as stored. */
const LINE = { kind: 'ITEM', label: 'Journée', description: null, quantity: decimal(1), unit: 'DAY', unitPrice: decimal(500), vatRate: decimal(20), discountType: null, discountValue: null, deductedDocumentId: null, position: 0 };

const ROWS: Record<string, Record<string, unknown> | Record<string, unknown>[]> = {
  treasuryEntry: {
    id: 'entry',
    accountId: 'account',
    status: 'ACTUAL',
    date: new Date('2026-11-02T00:00:00Z'),
    valueDate: new Date('2026-11-02T00:00:00Z'),
    label: 'Règlement',
    amount: decimal(120),
    categories: [],
    contextId: null,
    methodId: null,
    clientId: null,
    counterpartyId: null,
    projectId: null,
    note: null,
    url: null,
    recurrence: null,
    exceptions: [],
    archivedAt: null,
    libraryDocuments: [],
    projectResources: [],
    links: [],
    linkedBy: [],
    allocations: [{ documentId: 'paid', importedDocumentId: null, amount: decimal(120) }],
    lines: [],
    pointedOccurrences: [],
    realizations: [],
    lineRealizations: [],
  },
  category: { id: 'category', label: 'Ventes', color: null, parentId: null, archivedAt: null, position: 0, forTreasury: true },
  treasuryContext: { id: 'context', scheduleType: { archivedAt: null } },
  treasuryAccount: { id: 'account', label: 'Courant', openingBalance: decimal(0), openingDate: new Date('2026-01-01T00:00:00Z'), archivedAt: null },
  treasuryPaymentMethod: { id: 'method', label: 'Virement', incoming: true, outgoing: true, archivedAt: null },
  treasuryBudget: {
    id: 'budget',
    month: new Date('2026-11-01T00:00:00Z'),
    memberId: null,
    relationId: null,
    contextId: null,
    categories: [{ categoryId: 'category' }],
    amount: decimal(-300),
    repeatEvery: 1,
    repeatUntil: null,
    archivedAt: null,
  },
  treasuryRelation: { id: 'relation', name: 'Mamie', note: null, birthDate: null, contributorId: null, archivedAt: null },
  accountingDocument: [
    { id: 'paid', type: 'INVOICE', status: 'FINAL' },
    {
    id: 'invoice',
    type: 'INVOICE',
    status: 'DRAFT',
    issueDate: new Date('2026-11-02T00:00:00Z'),
    dueDate: null,
    serviceStart: null,
    serviceEnd: null,
    clientId: 'client',
    serviceId: null,
    contactId: null,
    projectId: null,
    label: null,
    introduction: null,
    referenceLabel: null,
    referenceValue: null,
    conclusion: null,
    paymentTerms: null,
    paymentMethods: null,
    depositType: null,
    depositValue: null,
    lateInterest: null,
    billingSchedule: null,
    otherMentions: null,
    showBankDetails: true,
    vatApplicable: true,
    globalDiscountType: null,
    globalDiscountValue: null,
    archivedAt: null,
    lines: [LINE],
    },
  ],
  importedDocument: {
    id: 'imported',
    type: 'INVOICE',
    number: 'F-2025-001',
    issueDate: new Date('2025-12-01T00:00:00Z'),
    dueDate: null,
    clientId: null,
    clientName: 'Ancien client',
    projectId: null,
    label: null,
    totalNet: decimal(100),
    totalVat: decimal(20),
    totalGross: decimal(120),
    currency: 'EUR',
    note: null,
    settled: true,
    attachmentId: null,
    archivedAt: null,
  },
  catalogItem: { id: 'item', kind: 'ITEM', label: 'Journée', description: null, unit: 'DAY', unitPrice: decimal(500), vatRate: decimal(20), archivedAt: null },
  client: {
    id: 'client',
    kind: 'COMPANY',
    firstName: null,
    lastName: null,
    address: null,
    email: null,
    phones: [],
    website: null,
    vatNumber: 'FR00123456789',
    siren: null,
    siret: null,
    activityCode: null,
    archivedAt: null,
  },
  clientContact: { id: 'contact', clientId: 'client', serviceId: null, firstName: 'Léa', lastName: 'Martin', email: null, jobTitle: null, phones: [], archivedAt: null },
  companyProfile: {
    id: 'company',
    workspaceId: 'workspace',
    name: 'Atelier',
    contact: null,
    legalForm: null,
    capital: null,
    registration: null,
    siren: null,
    siret: null,
    activityCode: null,
    vatNumber: null,
    vatApplicable: true,
    vatExemptionText: 'TVA non applicable, art. 293 B du CGI',
    address: null,
    email: null,
    phone: null,
    website: null,
    logoId: null,
    bankName: null,
    accountHolder: null,
    iban: null,
    bic: null,
    paymentTerms: 'À 30 jours',
    paymentDays: 30,
    paymentMethods: 'Virement bancaire',
    lateInterest: 'Trois fois le taux d’intérêt légal',
    otherMentions: '',
    referenceLabel: 'Référence dossier',
    quoteValidityDays: 30,
    updatedAt: new Date('2026-11-01T00:00:00Z'),
  },
};

// The client of the services, read on each use: the fake one of the test, set below.
const fake = vi.hoisted(() => ({ client: {} as object }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: (work: () => Promise<unknown>) => work(),
  inOpenTransaction: () => true,
  afterCommit: (job: () => void) => job(),
}));

// The payment status of the documents settled, followed by the saves of an entry: told, not computed here.
const syncPaymentStatus = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('../src/services/accounting/document-tracking', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/accounting/document-tracking')>()),
  syncPaymentStatus,
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

const counter = countingClient(rowsAnswer(ROWS));
fake.client = counter.client;

/**
 * Queries a save sends in a professional workspace, as « model.operation », and the fields its write of the item sets.
 * @param {string} model Model of the item saved.
 * @param {() => Promise<unknown>} save Save.
 * @returns {Promise<{ queries: string[], written: string[] }>} Queries and fields written.
 */
async function saveOf(model: string, save: () => Promise<unknown>): Promise<{ queries: string[]; written: string[] }> {
  counter.reset();
  await runInWorkspace({ id: 'workspace', kind: 'PRO' }, save);
  const write = counter.queries.find((query) => query.model === model && query.operation === 'update');
  const data = ((write?.args as { data?: Record<string, unknown> } | undefined)?.data ?? {}) as Record<string, unknown>;
  return { queries: counter.queries.map((query) => `${query.model}.${query.operation}`), written: Object.keys(data).filter((field) => data[field] !== undefined) };
}

describe('save of one field of a finance item: the queries it sends, the fields it writes', () => {
  beforeEach(() => {
    counter.reset();
    syncPaymentStatus.mockClear();
  });

  it('an entry label: nothing else checked, its documents settled neither rewritten nor their payment status', async () => {
    const { queries, written } = await saveOf('treasuryEntry', () => updateEntry('entry', { label: 'Règlement F-001' }));
    // The entry locked first (`FOR UPDATE`), then read.
    expect(queries).toEqual(['$raw.$queryRaw', 'treasuryEntry.findUnique', 'treasuryEntry.update']);
    expect(written).toEqual(['label']);
    expect(syncPaymentStatus).not.toHaveBeenCalled();
  });

  it('an entry amount: its sign checked against what follows it (split, documents settled), the amount only written', async () => {
    const { queries, written } = await saveOf('treasuryEntry', () => updateEntry('entry', { amount: 150 }));
    expect(queries).toContain('accountingDocument.findUnique');
    expect(queries.filter((query) => /^treasuryEntryLine\.(create|update|delete)/.test(query))).toEqual([]);
    expect(written).toEqual(['amount']);
  });

  it('the categories of an entry: checked in one query (whatever its direction), the set only written', async () => {
    const { queries, written } = await saveOf('treasuryEntry', () => updateEntry('entry', { categoryIds: ['category'] }));
    expect(queries.filter((query) => query.startsWith('category.'))).toEqual(['category.findMany']);
    expect(written).toEqual(['categories']);
  });

  it('the documents an entry settles: rewritten, their payment status follows', async () => {
    const { written } = await saveOf('treasuryEntry', () => updateEntry('entry', { allocations: [{ documentId: 'paid', importedDocumentId: null, amount: 100 }] }));
    expect(written).toEqual(['allocations']);
    expect(syncPaymentStatus).toHaveBeenCalledWith(['paid', 'paid']);
  });

  it('an archived category newly given to an entry: refused; one it had already: kept', async () => {
    const category = ROWS.category;
    const entry = ROWS.treasuryEntry;
    ROWS.category = { ...(category as Record<string, unknown>), archivedAt: new Date('2026-11-01T00:00:00Z') };
    try {
      await expect(runInWorkspace({ id: 'workspace', kind: 'PRO' }, () => updateEntry('entry', { categoryIds: ['category'] }))).rejects.toThrow('Élément archivé');
      ROWS.treasuryEntry = { ...(entry as Record<string, unknown>), categories: [{ categoryId: 'category' }] };
      expect((await saveOf('treasuryEntry', () => updateEntry('entry', { categoryIds: ['category'] }))).written).toEqual(['categories']);
    } finally {
      ROWS.category = category;
      ROWS.treasuryEntry = entry;
    }
  });

  it('the context of an entry: checked (this workspace, not archived), the context only written', async () => {
    const { queries, written } = await saveOf('treasuryEntry', () => updateEntry('entry', { contextId: 'context' }));
    expect(queries).toContain('treasuryContext.findMany');
    expect(written).toEqual(['contextId']);
    await expect(runInWorkspace({ id: 'workspace', kind: 'PRO' }, () => updateEntry('entry', { contextId: 'unknown' }))).rejects.toThrow('Contexte introuvable.');
  });

  it('a category missing: refused under the field', async () => {
    await expect(runInWorkspace({ id: 'workspace', kind: 'PRO' }, () => updateEntry('entry', { categoryIds: ['unknown'] }))).rejects.toThrow('introuvable');
  });

  it('an invoice label: its lines kept, its totals not computed again', async () => {
    const { queries, written } = await saveOf('accountingDocument', () => updateDocument('invoice', { label: 'Formation' }));
    expect(queries).not.toContain('accountingLine.deleteMany');
    expect(written).toEqual(['label']);
  });

  it('the lines of an invoice: replaced, its totals computed again', async () => {
    const line = { kind: 'ITEM' as const, label: 'Journée', description: null, quantity: 2, unit: 'DAY' as const, unitPrice: 500, vatRate: 20, discountType: null, discountValue: null, deductedDocumentId: null };
    const { queries, written } = await saveOf('accountingDocument', () => updateDocument('invoice', { lines: [line] }));
    expect(queries).toContain('accountingLine.deleteMany');
    expect(written).toEqual(expect.arrayContaining(['totalNet', 'totalVat', 'totalGross', 'lines']));
  });

  it('the discount of an invoice: its totals computed again, its lines kept', async () => {
    const { queries, written } = await saveOf('accountingDocument', () => updateDocument('invoice', { globalDiscountType: 'PERCENT', globalDiscountValue: 10 }));
    expect(queries).not.toContain('accountingLine.deleteMany');
    expect(written.sort()).toEqual(['globalDiscountType', 'globalDiscountValue', 'totalGross', 'totalNet', 'totalVat']);
  });

  it('the deposit of a quote: its value and its type together, its totals not computed again', async () => {
    const { written } = await saveOf('accountingDocument', () => updateDocument('invoice', { depositValue: 30 }));
    expect(written.sort()).toEqual(['depositType', 'depositValue']);
  });

  it('an imported document label: its client and project not checked', async () => {
    const { queries, written } = await saveOf('importedDocument', () => updateImportedDocument('imported', { label: 'Site' }, null));
    expect(queries).toEqual(['importedDocument.findUnique', 'importedDocument.update']);
    expect(written).toEqual(['label']);
  });

  it('a catalogue item made a disbursement: its kind and its rate (none) written together', async () => {
    const { written } = await saveOf('catalogItem', () => updateCatalogItem('item', { kind: 'DISBURSEMENT' }));
    expect(written.sort()).toEqual(['kind', 'vatRate']);
  });

  it('a client email; a client made an individual: its company identifiers taken away with it', async () => {
    expect((await saveOf('client', () => updateClientDetails('client', { email: 'compta@atelier.fr' }))).written).toEqual(['email']);
    expect((await saveOf('client', () => updateClientDetails('client', { kind: 'INDIVIDUAL' }))).written.sort()).toEqual(['activityCode', 'kind', 'siren', 'siret', 'vatNumber']);
  });

  it('a contact job title: its service not checked', async () => {
    const { queries, written } = await saveOf('clientContact', () => updateClientContact('contact', { jobTitle: 'Comptable' }));
    expect(queries).not.toContain('clientService.findUnique');
    expect(written).toEqual(['jobTitle']);
  });

  it('a field of the company: that field only', async () => {
    expect((await saveOf('companyProfile', () => updateCompanyProfile({ email: 'contact@atelier.fr' }))).written).toEqual(['email']);
  });

  it('a budget amount: its category, member and context not checked', async () => {
    const { queries, written } = await saveOf('treasuryBudget', () => updateBudget('budget', { amount: 350 }));
    expect(queries).toEqual(['treasuryBudget.findUnique', 'treasuryBudget.update']);
    expect(written).toEqual(['amount']);
  });

  it('the categories of a budget: checked, the set only written; none: refused', async () => {
    const { written } = await saveOf('treasuryBudget', () => updateBudget('budget', { categoryIds: ['category'] }));
    expect(written).toEqual(['categories']);
    await expect(runInWorkspace({ id: 'workspace', kind: 'PRO' }, () => updateBudget('budget', { categoryIds: [] }))).rejects.toThrow('Certains champs sont invalides.');
  });

  it('a category deleted: the budgets it was the only category of deleted first, the others keep theirs', async () => {
    counter.reset();
    await runInWorkspace({ id: 'workspace', kind: 'PRO' }, () => deleteCategory('category'));
    const budgets = counter.queries.find((query) => query.model === 'treasuryBudget' && query.operation === 'deleteMany');
    expect(budgets?.args).toEqual({ where: { categories: { some: { categoryId: 'category' }, every: { categoryId: 'category' } } } });
    const operations = counter.queries.map((query) => `${query.model}.${query.operation}`);
    expect(operations.indexOf('treasuryBudget.deleteMany')).toBeLessThan(operations.indexOf('category.delete'));
  });

  it('a budget made of a single month: its end written with its repetition', async () => {
    expect((await saveOf('treasuryBudget', () => updateBudget('budget', { repeatEvery: null }))).written.sort()).toEqual(['repeatEvery', 'repeatUntil']);
  });

  it('a relation note: its birthday not asked of the routines, the note only written', async () => {
    const settle = vi.fn(async () => async () => undefined);
    const { written } = await saveOf('treasuryRelation', () => saveRelation('relation', { note: 'Garde les enfants.' }, settle));
    expect(settle).not.toHaveBeenCalled();
    expect(written).toEqual(['note']);
  });

  it('an account label, a payment method label (its entries not counted), a category label (its color and parent kept)', async () => {
    expect((await saveOf('treasuryAccount', () => updateAccount('account', { label: 'Pro' }))).written).toEqual(['label']);
    const method = await saveOf('treasuryPaymentMethod', () => updatePaymentMethod('method', { label: 'Carte' }));
    expect(method.queries).not.toContain('treasuryEntry.count');
    expect(method.written).toEqual(['label']);
    const category = await saveOf('category', () => updateCategory('category', { label: 'Prestations' }));
    expect(category.written).toContain('label');
    expect(category.written).not.toContain('direction');
  });
});
