import { formatDay, formatOptionalDay, type ImportedDocumentInput, importedDocumentSchema as importSchema, parseDay, parseOptionalDay } from '@ordo/shared';
import { prisma } from '../../db';
import { type ImportedDocument } from '../../generated/prisma/client';
import { fieldError, parseInput, rethrowUnique } from '../../graphql/errors';
import { deleteAttachment, storeAttachment } from '../core/attachments';
import { scopedStatus } from './document-statuses';
import { sendingData, sentStatus } from './document-tracking';
import { requirePro } from '../workspaces/current-workspace';
import { findOrNotFound } from '../core/lookup';
import { assertNotArchived, assertActive, findActive } from '../core/archive';
import { fromDecimal, toDecimal } from '../core/decimal';
import { checkedPatch, givenColumns, patchGives } from '../core/patch';
import { accountWithRole } from '../treasury/treasury-account-roles';
import { QUOTE_NOT_COLLECTED } from './accounting-documents';

export type { ImportedDocumentInput } from '@ordo/shared';

/**
 * Prisma data of validated fields.
 * @param {ReturnType<typeof importSchema.parse>} input Fields.
 * @returns {object} Data.
 */
function importData(input: ReturnType<typeof importSchema.parse>) {
  return {
    ...input,
    issueDate: parseDay(input.issueDate),
    dueDate: parseOptionalDay(input.dueDate),
    totalNet: toDecimal(input.totalNet),
    totalVat: toDecimal(input.totalVat),
    totalGross: toDecimal(input.totalGross),
  };
}

/** Client and project of an imported document. */
type DocumentRefs = { clientId: string | null; projectId: string | null };

/**
 * Checks the client and project of an imported document (an archived one is refused, unless the document already has it).
 * @param {DocumentRefs} refs References.
 * @param {DocumentRefs | null} [kept] Client and project already there. Optional. Default = none.
 * @returns {Promise<void>}
 */
async function assertRefs({ clientId, projectId }: DocumentRefs, kept: DocumentRefs | null = null): Promise<void> {
  await assertActive(prisma.client, clientId, 'Client', { keep: kept?.clientId, field: 'clientId' });
  await assertActive(prisma.project, projectId, 'Projet', { keep: kept?.projectId, field: 'projectId' });
}

/** Refusal of an imported document numbered as a document of Ordo. */
export const NUMBER_GIVEN_BY_ORDO = 'Ce numéro est déjà celui d’un document d’Ordo.';

/**
 * An imported document never takes the number of a document of Ordo (numbers follow each other without double).
 * @param {string} number Number.
 * @returns {Promise<void>}
 */
async function assertNumberFree(number: string): Promise<void> {
  if (await prisma.accountingDocument.count({ where: { number } })) throw fieldError('number', NUMBER_GIVEN_BY_ORDO);
}

/**
 * Stores a PDF (or any file) for an imported document.
 * @param {File} file File.
 * @returns {Promise<string>} Attachment id.
 */
async function storeFile(file: File): Promise<string> {
  return (await storeAttachment(file)).id;
}

/**
 * Imports a quote or an invoice issued before Ordo: main information and file.
 * @param {ImportedDocumentInput} input Fields.
 * @param {File | null} file Document (PDF). Optional.
 * @returns {Promise<ImportedDocument>} Imported document.
 */
export async function importDocument(input: ImportedDocumentInput, file: File | null): Promise<ImportedDocument> {
  requirePro('facturation');
  const data = parseInput(importSchema, input);
  await assertRefs(data);
  await assertNumberFree(data.number);
  const attachmentId = file ? await storeFile(file) : null;
  try {
    // A quote is not collected; an invoice or a credit note takes the account of collection by default.
    const collectionAccountId = data.type === 'QUOTE' ? null : await accountWithRole('defaultCollection');
    return await prisma.importedDocument.create({ data: { ...importData(data), attachmentId, collectionAccountId } });
  } catch (error) {
    await deleteAttachment(attachmentId, true);
    return rethrowUnique(error, 'Un document importé de ce type porte déjà ce numéro.', 'number');
  }
}

/**
 * Account of collection of an imported document whose type changes: a quote has none; a quote becoming an invoice or a
 * credit note takes the account of collection by default; otherwise unchanged (undefined).
 * @param {{ type: string, collectionAccountId: string | null }} current Document as stored.
 * @param {string} type Its type now.
 * @returns {Promise<string | null | undefined>} Account to write, or undefined when it stays.
 */
export async function collectionAfterType(current: { type: string; collectionAccountId: string | null }, type: string): Promise<string | null | undefined> {
  if (type === current.type) return undefined;
  if (type === 'QUOTE') return current.collectionAccountId === null ? undefined : null;
  return current.type === 'QUOTE' && current.collectionAccountId === null ? accountWithRole('defaultCollection') : undefined;
}

/**
 * Changes some fields of an imported document (`undefined`: unchanged; and replaces its file when one is given),
 * checked as the whole document; its client and project checked only when given; only the columns of the fields given
 * written.
 * @param {string} id Imported document.
 * @param {Partial<ImportedDocumentInput>} changes Fields given.
 * @param {File | null} file New file. Optional.
 * @returns {Promise<ImportedDocument>} Imported document.
 */
export async function updateImportedDocument(id: string, changes: Partial<ImportedDocumentInput>, file: File | null): Promise<ImportedDocument> {
  const current = await findActive(prisma.importedDocument, id, 'Document importé');
  const stored: ImportedDocumentInput = {
    type: current.type,
    number: current.number,
    issueDate: formatDay(current.issueDate),
    dueDate: formatOptionalDay(current.dueDate),
    clientId: current.clientId,
    clientName: current.clientName,
    projectId: current.projectId,
    label: current.label,
    totalNet: fromDecimal(current.totalNet),
    totalVat: fromDecimal(current.totalVat),
    totalGross: fromDecimal(current.totalGross),
    currency: current.currency,
    note: current.note,
    settled: current.settled,
  };
  const { values } = checkedPatch(importSchema, stored, changes);
  if (patchGives(changes, ['clientId', 'projectId'])) await assertRefs(values, current);
  if (patchGives(changes, ['number'])) await assertNumberFree(values.number);
  const collectionAccountId = await collectionAfterType(current, values.type);
  const attachmentId = file ? await storeFile(file) : undefined;
  let updated: ImportedDocument;
  try {
    updated = await prisma.importedDocument.update({ where: { id }, data: { ...givenColumns(importData(values), changes), attachmentId, ...(collectionAccountId !== undefined && { collectionAccountId }) } });
  } catch (error) {
    if (attachmentId) await deleteAttachment(attachmentId, true);
    return rethrowUnique(error, 'Un document importé de ce type porte déjà ce numéro.', 'number');
  }
  // The new file is in place: the old one left over, its failure never takes the new one with it.
  if (attachmentId) await deleteAttachment(current.attachmentId, true);
  return updated;
}

/**
 * Moves an imported document to a project, or out of any.
 * @param {string} id Document id.
 * @param {string | null} projectId Project, null for none.
 * @returns {Promise<ImportedDocument>} Document.
 */
export async function setImportedProject(id: string, projectId: string | null): Promise<ImportedDocument> {
  const current = await findActive(prisma.importedDocument, id, 'Document importé');
  await assertActive(prisma.project, projectId, 'Projet', { keep: current.projectId });
  return prisma.importedDocument.update({ where: { id }, data: { projectId } });
}

/**
 * Chooses the account an imported invoice or credit note is collected on (« Compte d'encaissement »), or none; refused
 * on a quote and on an archived document; an archived account is refused unless the document already has it.
 * @param {string} id Imported document.
 * @param {string | null} accountId Account, null for none.
 * @returns {Promise<ImportedDocument>} Document.
 */
export async function setImportedCollectionAccount(id: string, accountId: string | null): Promise<ImportedDocument> {
  const current = await findActive(prisma.importedDocument, id, 'Document importé');
  if (current.type === 'QUOTE') throw fieldError('accountId', QUOTE_NOT_COLLECTED);
  await assertActive(prisma.treasuryAccount, accountId, 'Compte', { keep: current.collectionAccountId, field: 'accountId', missingField: 'accountId' });
  return prisma.importedDocument.update({ where: { id }, data: { collectionAccountId: accountId } });
}

/**
 * Deletes an imported document and its file.
 * @param {string} id Imported document.
 * @returns {Promise<void>}
 */
export async function deleteImportedDocument(id: string): Promise<void> {
  const document = await findOrNotFound(prisma.importedDocument, id, 'Document importé');
  await prisma.importedDocument.delete({ where: { id } });
  await deleteAttachment(document.attachmentId, true);
}

/**
 * Sets the tracking status of an imported document by hand (accepted, sent, credit note to make…), or clears it.
 * @param {string} id Imported document.
 * @param {string | null} statusId Status of the scope of the document, or null.
 * @returns {Promise<ImportedDocument>} Document.
 */
export async function setImportedTrackingStatus(id: string, statusId: string | null): Promise<ImportedDocument> {
  requirePro('facturation');
  const document = await findActive(prisma.importedDocument, id, 'Document importé');
  if (statusId) {
    await scopedStatus(statusId, document.type);
    // An archived status stays the one of its documents, but is not given any more.
    await assertNotArchived('DOCUMENT_STATUS', statusId, { keep: document.trackingStatusId, field: 'statusId' });
  }
  return prisma.importedDocument.update({ where: { id }, data: { trackingStatusId: statusId } });
}

/**
 * Notes that an imported document was sent (deposited on Chorus Pro, posted…), on a day and how, with the "sent"
 * status chosen.
 * @param {string} id Imported document.
 * @param {{ date?: string | null, via?: string | null, statusId: string }} options Day (none: now), way and status.
 * @returns {Promise<ImportedDocument>} Document.
 */
export async function markImportedSent(id: string, options: { date?: string | null; via?: string | null; statusId: string }): Promise<ImportedDocument> {
  requirePro('facturation');
  const document = await findActive(prisma.importedDocument, id, 'Document importé');
  const status = await sentStatus(options.statusId, document.type);
  await assertNotArchived('DOCUMENT_STATUS', status.id, { keep: document.trackingStatusId, field: 'statusId' });
  return prisma.importedDocument.update({ where: { id }, data: { ...sendingData(options), trackingStatusId: status.id } });
}

/**
 * Detaches every imported document of the current workspace from the account it is collected on, so that the accounts
 * can be deleted before them: the deletion of the workspace, inside its transaction, before the cascade takes the rest.
 * @returns {Promise<void>}
 */
export async function releaseAllCollectionAccounts(): Promise<void> {
  await prisma.importedDocument.updateMany({ data: { collectionAccountId: null } });
}
