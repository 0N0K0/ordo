import { formatDay } from '@ordo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/db';
import { createDocument, defaultFields, finalizeDocument, updateDocument } from '../src/services/accounting/accounting-documents';
import { invoiceCategories, updateCompanyProfile } from '../src/services/accounting/company';
import { recordPayment } from '../src/services/accounting/document-tracking';
import { createClient, updateClientDetails } from '../src/services/projects/clients';
import { createAccount } from '../src/services/treasury/treasury';
import { moveEntriesIntoSplit } from '../src/services/treasury/treasury-moves';
import { setInvoiceCategories } from '../src/services/treasury/treasury-settings';
import { createCategory } from '../src/services/categories/categories';
import { addComment } from '../src/services/core/comments';
import { fromDecimal } from '../src/services/core/decimal';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { DEMO_COMPANY_PROFILE, legalIds } from '../prisma/fixtures/accounting';
import { createEntry, EMPTY_ENTRY, parisAt, projectFactory, timeEntryFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// What the invoicing and the treasury write of each other's notions, through the services of the domain of the notion:
// the time an invoice bills (services/tasks), the entry paying an invoice (services/treasury), the invoice categories
// of the company profile (services/accounting), the comments of an entry moved into a split (services/core).

// The status read by the payment status of the documents, made to fail on demand (`failing.status`).
const failing = vi.hoisted(() => ({ status: false }));

vi.mock('../src/services/accounting/document-statuses', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/services/accounting/document-statuses')>();
  return {
    ...original,
    statusOf: (...args: Parameters<typeof original.statusOf>) => {
      if (failing.status) throw new Error('Statut illisible.');
      return original.statusOf(...args);
    },
  };
});

let workspace: WorkspaceScope;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

/**
 * A client of a company, with what a final invoice needs.
 * @returns {Promise<string>} Client id.
 */
async function billedClient(): Promise<string> {
  await updateCompanyProfile(DEMO_COMPANY_PROFILE);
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
  return client.id;
}

/**
 * Times billed by a document, sorted.
 * @param {string} documentId Document.
 * @returns {Promise<string[]>} Time ids.
 */
const billedBy = async (documentId: string) => (await prisma.timeEntry.findMany({ where: { documentId }, select: { id: true } })).map((entry) => entry.id).sort();

describe('temps facturé', () => {
  it('an invoice created bills the times given; changed, it bills those given only', async () => {
    await runInWorkspace(workspace, async () => {
      const clientId = await billedClient();
      const project = await projectFactory.create({ label: 'Site', clientId });
      const [first, second, third] = await Promise.all([1, 2, 3].map(() => timeEntryFactory.create({ projectId: project.id })));
      const invoice = await createDocument('INVOICE', { ...(await defaultFields('INVOICE', clientId, '2026-11-02')), label: 'Site', lines: [], timeEntryIds: [first.id, second.id] });
      expect(await billedBy(invoice.id)).toEqual([first.id, second.id].sort());
      await updateDocument(invoice.id, { timeEntryIds: [second.id, third.id] });
      expect(await billedBy(invoice.id)).toEqual([second.id, third.id].sort());
      expect((await prisma.timeEntry.findUniqueOrThrow({ where: { id: first.id } })).documentId).toBeNull();
      await updateDocument(invoice.id, { timeEntryIds: [] });
      expect(await billedBy(invoice.id)).toEqual([]);
    });
  });
});

describe('règlement d’une facture', () => {
  it('records an actual entry of the account, day, client and project of the invoice, settling it', async () => {
    await runInWorkspace(workspace, async () => {
      const clientId = await billedClient();
      const project = await projectFactory.create({ label: 'Site', clientId });
      const accountId = (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;
      const invoice = await createDocument('INVOICE', {
        ...(await defaultFields('INVOICE', clientId, '2026-11-02')),
        label: 'Maquettes',
        projectId: project.id,
        lines: [{ kind: 'ITEM', label: 'Maquettes', description: null, quantity: 1, unit: 'UNIT', unitPrice: 100, vatRate: 20, discountType: null, discountValue: null }],
      });
      const final = await finalizeDocument(invoice.id);
      await recordPayment(invoice.id, { accountId, date: '2026-11-02', amount: 120, methodId: null });
      const entry = await prisma.treasuryEntry.findFirstOrThrow({ where: { allocations: { some: { documentId: invoice.id } } }, include: { allocations: true } });
      expect(entry).toMatchObject({ accountId, status: 'ACTUAL', clientId, projectId: project.id, methodId: null, label: `Règlement ${final.number} — Boulangerie Martin` });
      expect([entry.date, entry.valueDate].map(formatDay)).toEqual(['2026-11-02', '2026-11-02']);
      expect(fromDecimal(entry.amount)).toBe(120);
      expect(entry.allocations.map((allocation) => fromDecimal(allocation.amount))).toEqual([120]);
      // Paid in full: the invoice is « Payée ».
      const tracked = await prisma.accountingDocument.findUniqueOrThrow({ where: { id: invoice.id }, select: { trackingStatus: { select: { category: true } } } });
      expect(tracked.trackingStatus?.category).toBe('PAID');
    });
  });

  it('writes nothing when the payment status of the invoice fails', async () => {
    await runInWorkspace(workspace, async () => {
      const clientId = await billedClient();
      const accountId = (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;
      const invoice = await createDocument('INVOICE', {
        ...(await defaultFields('INVOICE', clientId, '2026-11-02')),
        label: 'Maquettes',
        lines: [{ kind: 'ITEM', label: 'Maquettes', description: null, quantity: 1, unit: 'UNIT', unitPrice: 100, vatRate: 20, discountType: null, discountValue: null }],
      });
      await finalizeDocument(invoice.id);
      failing.status = true;
      try {
        await expect(recordPayment(invoice.id, { accountId, date: '2026-11-02', amount: 120, methodId: null })).rejects.toThrow('Statut illisible.');
      } finally {
        failing.status = false;
      }
      expect(await prisma.treasuryEntry.count({ where: { accountId } })).toBe(0);
      expect(await prisma.treasuryAllocation.count({ where: { documentId: invoice.id } })).toBe(0);
    });
  });
});

describe('catégories des factures', () => {
  it('writes only the set given; an empty set empties it', async () => {
    await runInWorkspace(workspace, async () => {
      const sales = (await createCategory({ label: 'Ventes', parentId: null, forTreasury: true })).id;
      const refunds = (await createCategory({ label: 'Remboursements', parentId: null, forTreasury: true })).id;
      await setInvoiceCategories({ invoiceCategoryIds: [sales] });
      await setInvoiceCategories({ creditNoteCategoryIds: [refunds] });
      expect(await invoiceCategories()).toEqual({ invoiceCategoryIds: [sales], creditNoteCategoryIds: [refunds] });
      await setInvoiceCategories({ invoiceCategoryIds: [] });
      expect(await invoiceCategories()).toEqual({ invoiceCategoryIds: [], creditNoteCategoryIds: [refunds] });
    });
  });
});

describe('commentaires d’un mouvement mis dans une répartition', () => {
  it('go to the target, the comments of the target kept', async () => {
    await runInWorkspace(workspace, async () => {
      const accountId = (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;
      const actual = (label: string, amount: number) => createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-11-03', label, amount, categoryIds: [], methodId: null });
      const card = await actual('Prélèvement carte', -150);
      const book = await actual('Livre', -50);
      const own = await addComment('TREASURY_ENTRY', card.id, 'Relevé de novembre');
      const moved = await addComment('TREASURY_ENTRY', book.id, 'Cadeau');
      await moveEntriesIntoSplit({ entryIds: [book.id], targetId: card.id });
      const comments = await prisma.comment.findMany({ where: { treasuryEntryId: card.id }, select: { id: true, body: true, occurrenceDate: true } });
      expect(comments.sort((a, b) => a.body.localeCompare(b.body))).toEqual([
        { id: moved.id, body: 'Cadeau', occurrenceDate: null },
        { id: own.id, body: 'Relevé de novembre', occurrenceDate: null },
      ]);
    });
  });
});
