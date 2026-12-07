import { beforeEach, describe, expect, it } from 'vitest';
import { CLIENT_SIREN_REQUIRED, createDocument, defaultFields, finalizeDocument } from '../src/services/accounting/accounting-documents';
import { updateClientDetails } from '../src/services/accounting/client-parties';
import { DEMO_COMPANY_PROFILE, legalIds } from '../prisma/fixtures/accounting';
import { updateCompanyProfile } from '../src/services/accounting/company';
import { CLIENT_WITH_DOCUMENTS, createClient, deleteClient } from '../src/services/projects/clients';
import { prisma } from '../src/db';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Validation of a document and the clients (`docs/business-rules/finances/accounting.md`): a company client's SIREN or
// SIRET is a mention every final document prints, refused without either; a client with documents is not deleted.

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
});
