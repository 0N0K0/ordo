import { beforeEach, describe, expect, it } from 'vitest';
import type { Request, Response } from 'express';
import { CLIENT_WITH_DOCUMENTS } from '@ordo/shared';
import { CLIENT_SIREN_REQUIRED, createDocument, DEDUCTED_TOO_MUCH, defaultFields, documentTotals, duplicateDocument, finalizeDocument, findDocument } from '../src/services/accounting/accounting-documents';
import { updateClientDetails } from '../src/services/projects/clients';
import { DEMO_COMPANY_PROFILE, legalIds } from '../prisma/fixtures/accounting';
import { setCompanyLogo, updateCompanyProfile } from '../src/services/accounting/company';
import { createRecurringInvoice } from '../src/services/accounting/recurring-invoices';
import { createClient, deleteClient } from '../src/services/projects/clients';
import { prisma } from '../src/db';
import { schema } from '../src/graphql/schema';
import type { Context } from '../src/graphql/context';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, rule } from '../prisma/fixtures/factories';
import { execute, parse } from '../test/schema-graphql';
import { freezeAt, freshWorkspace } from './database';

// Validation of a document and the clients (`docs/business-rules/finances/accounting.md`): a company client's SIREN or
// SIRET is a mention every final document prints, refused without either; a client with documents is not deleted; a
// deposit is deducted once; a final document keeps its logo.

let workspace: WorkspaceScope;

/** Details of a company client, without its identifiers unless given. */
const COMPANY = {
  kind: 'COMPANY' as const,
  firstName: null,
  lastName: null,
  address: { lines: ['3 rue de la Paix'], postalCode: '69001', city: 'Lyon', region: '', country: 'FR' },
  email: 'contact@exemple.fr',
  phones: [],
  website: null,
  siren: '',
  siret: '',
  vatNumber: null,
  activityCode: null,
};

/**
 * Draft invoice of a client, one line.
 * @param {string} clientId Client.
 * @returns {Promise<string>} Draft id.
 */
const draft = async (clientId: string) =>
  (
    await createDocument('INVOICE', {
      ...(await defaultFields('INVOICE', clientId, '2026-11-02')),
      label: 'Maquettes',
      lines: [{ kind: 'ITEM', label: 'Maquettes', description: null, quantity: 1, unit: 'UNIT', unitPrice: 800, vatRate: 20, discountType: null, discountValue: null }],
    })
  ).id;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
  await runInWorkspace(workspace, () => updateCompanyProfile(DEMO_COMPANY_PROFILE));
});

describe('validation d’un document', () => {
  it('refuses a company client without SIREN nor SIRET, validates it once given', async () => {
    const id = await runInWorkspace(workspace, async () => {
      const client = await createClient({ name: 'Boulangerie Martin', color: '#fab005', icon: null });
      await updateClientDetails(client.id, COMPANY);
      const invoice = await draft(client.id);
      await expect(finalizeDocument(invoice)).rejects.toThrow(CLIENT_SIREN_REQUIRED);
      await updateClientDetails(client.id, { ...COMPANY, ...legalIds('84123456'), vatNumber: null });
      return invoice;
    });
    await expect(runInWorkspace(workspace, () => finalizeDocument(id))).resolves.toMatchObject({ status: 'FINAL' });
  });
});

describe('suppression d’un client', () => {
  it('refuses a client with documents, nothing changed', async () => {
    const clientId = await runInWorkspace(workspace, async () => {
      const client = await createClient({ name: 'Boulangerie Martin', color: '#fab005', icon: null });
      await updateClientDetails(client.id, COMPANY);
      await draft(client.id);
      return client.id;
    });
    await expect(runInWorkspace(workspace, () => deleteClient(clientId, false))).rejects.toThrow(CLIENT_WITH_DOCUMENTS);
    expect(await runInWorkspace(workspace, () => prisma.client.count({ where: { id: clientId } }))).toBe(1);
  });

  it('counts its documents for the deletion dialog (`documentCount`): one draft, one', async () => {
    const clientId = await runInWorkspace(workspace, async () => {
      const client = await createClient({ name: 'Boulangerie Martin', color: '#fab005', icon: null });
      await updateClientDetails(client.id, COMPANY);
      await draft(client.id);
      return client.id;
    });
    // A signed-in request of the workspace (the session is only checked to be there).
    const context = { req: {} as Request, res: {} as Response, session: {} as Context['session'], enteredWorkspace: null } satisfies Context;
    const result = await runInWorkspace(workspace, async () =>
      execute({ schema, document: parse('query ($id: ID!) { client(id: $id) { documentCount } }'), variableValues: { id: clientId }, contextValue: context }),
    );
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ client: { documentCount: 1 } });
    await expect(runInWorkspace(workspace, () => deleteClient(clientId, false))).rejects.toThrow(CLIENT_WITH_DOCUMENTS);
  });
});

/**
 * Draft of a type for a client, its lines given.
 * @param {'INVOICE' | 'DEPOSIT_INVOICE'} type Type.
 * @param {string} clientId Client.
 * @param {object[]} lines Lines.
 * @returns {Promise<string>} Draft id.
 */
const draftWith = async (type: 'INVOICE' | 'DEPOSIT_INVOICE', clientId: string, lines: Parameters<typeof createDocument>[1]['lines']) =>
  (await createDocument(type, { ...(await defaultFields(type, clientId, '2026-11-02')), label: 'Site', lines })).id;

/**
 * Line deducting a deposit invoice.
 * @param {string} depositId Deposit invoice.
 * @param {number} amount Amount excluding VAT.
 * @returns {object} Line.
 */
const deduction = (depositId: string, amount: number) => ({
  kind: 'DEDUCTION' as const,
  label: 'Acompte',
  description: null,
  quantity: 1,
  unit: 'FLAT' as const,
  unitPrice: amount,
  vatRate: 20,
  discountType: null,
  discountValue: null,
  deductedDocumentId: depositId,
});

describe('acompte déduit', () => {
  it('deducts a deposit once: a second invoice is refused at validation, a copy deducts nothing', async () => {
    await runInWorkspace(workspace, async () => {
      const client = await createClient({ name: 'Atelier Durand', color: '#fab005', icon: null });
      await updateClientDetails(client.id, { ...COMPANY, ...legalIds('84123456'), vatNumber: null });
      const deposit = await draftWith('DEPOSIT_INVOICE', client.id, [{ kind: 'ITEM', label: 'Acompte', description: null, quantity: 1, unit: 'DEPOSIT', unitPrice: 300, vatRate: 20, discountType: null, discountValue: null }]);
      const { number } = await finalizeDocument(deposit);
      const site = { kind: 'ITEM' as const, label: 'Site', description: null, quantity: 1, unit: 'UNIT' as const, unitPrice: 1000, vatRate: 20, discountType: null, discountValue: null };
      // Two drafts deduct it: the first validated, the second refused (another draft does not block the first).
      const first = await draftWith('INVOICE', client.id, [site, deduction(deposit, 200)]);
      const second = await draftWith('INVOICE', client.id, [site, deduction(deposit, 200)]);
      await finalizeDocument(first);
      await expect(finalizeDocument(second)).rejects.toThrow(DEDUCTED_TOO_MUCH(number ?? '', 10_000));
      const copy = await duplicateDocument(first, '2026-11-02');
      expect(await prisma.accountingLine.count({ where: { documentId: copy.id, kind: 'DEDUCTION' } })).toBe(0);
      // The model of a recurring invoice made of it deducts nothing either.
      const recurring = await createRecurringInvoice(first, { label: 'Maintenance', recurrence: rule({ frequency: 'MONTHLY', monthlyMode: 'DAY' }), startDate: '2026-12-01', active: true });
      expect(await prisma.accountingLine.count({ where: { documentId: recurring.templateId, kind: 'DEDUCTION' } })).toBe(0);
    });
  });
});

describe('logo d’un document définitif', () => {
  it('keeps the logo a final document prints when the company changes its logo', async () => {
    await runInWorkspace(workspace, async () => {
      const png = (name: string) => new File([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], name, { type: 'image/png' });
      const { logoId } = await setCompanyLogo(png('logo.png'));
      const client = await createClient({ name: 'Atelier Durand', color: '#fab005', icon: null });
      await updateClientDetails(client.id, { ...COMPANY, ...legalIds('84123456'), vatNumber: null });
      const invoice = await finalizeDocument(await draft(client.id));
      expect(invoice.logoId).toBe(logoId);
      await setCompanyLogo(png('nouveau.png'));
      expect(await prisma.attachment.count({ where: { id: logoId! } })).toBe(1);
      // A logo no final document prints is deleted when replaced.
      const { logoId: unused } = await prisma.companyProfile.findFirstOrThrow();
      await setCompanyLogo(null);
      expect(await prisma.attachment.count({ where: { id: unused! } })).toBe(0);
    });
  });
});

describe('totaux figés d’un document définitif', () => {
  it('stores its totals and its line amounts at validation, then reads them, whatever its lines say', async () => {
    const totals = await runInWorkspace(workspace, async () => {
      const client = await createClient({ name: 'Boulangerie Martin', color: '#fab005', icon: null });
      await updateClientDetails(client.id, { ...COMPANY, ...legalIds('84123456'), vatNumber: null });
      const document = await createDocument('INVOICE', {
        ...(await defaultFields('INVOICE', client.id, '2026-11-02')),
        label: 'Maquettes',
        globalDiscountType: 'PERCENT',
        globalDiscountValue: 10,
        lines: [
          { kind: 'ITEM', label: 'Maquettes', description: null, quantity: 3, unit: 'UNIT', unitPrice: 0.725, vatRate: 20, discountType: 'PERCENT', discountValue: 10 },
          { kind: 'ITEM', label: 'Livres', description: null, quantity: 2, unit: 'UNIT', unitPrice: 15, vatRate: 5.5, discountType: null, discountValue: null },
          { kind: 'DISBURSEMENT', label: 'Timbres', description: null, quantity: 1, unit: 'UNIT', unitPrice: 4.5, vatRate: 0, discountType: null, discountValue: null },
        ],
      });
      const computed = documentTotals(await findDocument(document.id));
      const draftRow = await prisma.accountingDocument.findUniqueOrThrow({ where: { id: document.id }, include: { lines: true } });
      await finalizeDocument(document.id);
      const final = await findDocument(document.id);
      // A later change of the lines (as a change of the computation would do) changes nothing of what was issued.
      await prisma.accountingLine.updateMany({ where: { documentId: document.id }, data: { unitPrice: 1000 } });
      return { computed, draftRow, final, read: documentTotals(await findDocument(document.id)) };
    });
    expect(totals.draftRow).toMatchObject({ itemsNet: null, vatTotals: null });
    expect(totals.draftRow.lines.every((line) => line.gross === null)).toBe(true);
    expect(totals.final.vatTotals).toEqual(totals.computed.vat);
    expect(totals.read).toEqual(totals.computed);
  });
});
