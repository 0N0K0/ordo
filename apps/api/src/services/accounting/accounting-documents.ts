import { type AccountingDocumentInput, accountingDocumentInputSchema, documentName, type AccountingDocumentType, type AccountingLineInput, type DocumentTotals, addDays, byPosition, computeTotals, documentNumber, dueDateForTerms, formatDay, formatMoney, formatOptionalDay, formatPercent, fromCents, parseDay, parseOptionalDay, percentOf, percentSplit, VAT_RATES, printedDay, sumOf, lineGross, INVOICE_TYPES, isInvoice, withoutBlankLines, CARD } from '@ordo/shared';
import { z } from 'zod';
import { prisma } from '../../db';
import { currentWorkspaceId } from '../../workspace-context';
import { Prisma, type AccountingDocument, type AccountingLine, type CompanyProfile } from '../../generated/prisma/client';
import { clientError, fieldError, notFound, orNotFound, parseInput, WRITE_CONFLICT_MESSAGE } from '../../graphql/errors';
import { deleteAttachment, storeAttachment } from '../core/attachments';
import { getCompanyProfile, usedCounter } from './company';
import { scopeOf, statusOf } from './document-statuses';
import { syncPaymentStatus } from './document-tracking';
import { requirePro } from '../workspaces/current-workspace';
import { assertActive, assertNotArchived, refuseArchived, archivedOnTheirOwn, archivedRows, type ArchiveWrites } from '../core/archive';
import { draftedRows, type DraftWrites } from '../core/drafts';
import { accountWithRole, copiedCollectionAccount } from '../treasury/treasury-account-roles';
import { findOrNotFound } from '../core/lookup';
import { decimalCents, fromDecimal, toDecimal } from '../core/decimal';
import { BY_POSITION } from '../core/ordering';
import { toJson } from '../core/json';
import { assertService } from './client-parties';
import { givenColumns, patchGives } from '../core/patch';
import { setBilledTime } from '../tasks/time-entries';

export type DocumentWithLines = AccountingDocument & { lines: AccountingLine[] };

/**
 * Fields of a document without the lines that deduct a deposit invoice (a copy, the model of a recurring invoice: a
 * deposit is deducted once).
 * @param {AccountingDocumentInput} fields Fields.
 * @returns {AccountingDocumentInput} Fields.
 */
export const withoutDeductions = (fields: AccountingDocumentInput): AccountingDocumentInput => ({ ...fields, lines: fields.lines.filter((line) => line.kind !== 'DEDUCTION') });

/** Refusal of a deduction in the model of a recurring invoice. */
export const TEMPLATE_DEDUCTION = 'Une facture récurrente ne déduit pas d’acompte : il ne se déduit qu’une fois.';

/**
 * Refusal of a draft that deducts more than what is left of a deposit invoice.
 * @param {string} number Number of the deposit invoice.
 * @param {number} left What is left to deduct (cents, excluding VAT).
 * @param {number | null} [rate] VAT rate named (a deposit left at several rates). Optional. Default = none.
 * @returns {string} Message.
 */
export const DEDUCTED_TOO_MUCH = (number: string, left: number, rate: number | null = null): string =>
  left > 0
    ? `L’acompte ${number} n’a plus que ${formatMoney(left)} HT à déduire${rate === null ? '' : ` au taux de ${formatPercent(rate)} de TVA`}.`
    : `L’acompte ${number} est déjà déduit en entier.`;

/**
 * Refusal of a draft that deducts a deposit invoice at a VAT rate it has nothing left at (something left at another).
 * @param {string} number Number of the deposit invoice.
 * @param {number} rate VAT rate of the deduction.
 * @returns {string} Message.
 */
export const DEDUCTED_RATE_ABSENT = (number: string, rate: number): string => `L’acompte ${number} n’a rien à déduire au taux de ${formatPercent(rate)} de TVA.`;

/**
 * Line fields of a stored line (decimals as numbers).
 * @param {AccountingLine} line Stored line.
 * @returns {AccountingLineInput} Line.
 */
export function lineInput(line: AccountingLine): AccountingLineInput {
  return {
    kind: line.kind,
    label: line.label,
    description: line.description,
    quantity: fromDecimal(line.quantity),
    unit: line.unit,
    unitPrice: fromDecimal(line.unitPrice),
    vatRate: fromDecimal(line.vatRate),
    discountType: line.discountType,
    discountValue: fromDecimal(line.discountValue),
    deductedDocumentId: line.deductedDocumentId,
  };
}

/** What the totals of a stored document are read from: its fields, its frozen totals (final) and its lines. */
export type TotalsSource = Pick<
  AccountingDocument,
  'status' | 'globalDiscountType' | 'globalDiscountValue' | 'vatApplicable' | 'totalNet' | 'totalVat' | 'totalGross' | 'itemsNet' | 'globalDiscount' | 'deductions' | 'disbursements' | 'vatTotals'
> & { lines: AccountingLine[] };

/** VAT per rate frozen on a final document (`vatTotals`), in cents. */
const vatTotalsSchema = z.array(z.object({ rate: z.number(), base: z.number().int(), vat: z.number().int() }));

/**
 * Cents of an amount frozen at validation, which a final document always has (`AccountingDocument_frozen_totals_check`,
 * its lines written in the same transaction).
 * @param {Prisma.Decimal | null} value Stored amount.
 * @returns {number} Cents.
 */
function frozenCents(value: Prisma.Decimal | null): number {
  if (value === null) throw new Error('Frozen amount missing on a final accounting document.');
  return decimalCents(value);
}

/**
 * Totals of a stored document, in cents: those frozen at its validation for a final document (a later change of the
 * computation never changes an issued document), computed from its lines otherwise (a draft, a model).
 * @param {TotalsSource} document Document.
 * @returns {DocumentTotals} Totals.
 */
export function documentTotals(document: TotalsSource): DocumentTotals {
  const lines = [...document.lines].sort(byPosition);
  if (document.status !== 'FINAL') {
    return computeTotals({
      lines: lines.map(lineInput),
      globalDiscountType: document.globalDiscountType,
      globalDiscountValue: fromDecimal(document.globalDiscountValue),
      vatApplicable: document.vatApplicable,
    });
  }
  return {
    lines: lines.map((line) => ({ gross: frozenCents(line.gross), discount: frozenCents(line.discount), net: frozenCents(line.net) })),
    itemsNet: frozenCents(document.itemsNet),
    globalDiscount: frozenCents(document.globalDiscount),
    deductions: frozenCents(document.deductions),
    totalNet: decimalCents(document.totalNet),
    vat: vatTotalsSchema.parse(document.vatTotals),
    totalVat: decimalCents(document.totalVat),
    disbursements: frozenCents(document.disbursements),
    totalGross: decimalCents(document.totalGross),
  };
}

/**
 * Columns freezing the totals of a document at its validation: those of the document, and the amounts of each line.
 * @param {DocumentWithLines} document Draft validated.
 * @returns {{ document: object, lines: { id: string, data: object }[] }} Prisma data.
 */
function frozenTotalsData(document: DocumentWithLines) {
  const lines = [...document.lines].sort(byPosition);
  const totals = documentTotals(document);
  const amount = (cents: number) => toDecimal(fromCents(cents));
  return {
    document: {
      totalNet: amount(totals.totalNet),
      totalVat: amount(totals.totalVat),
      totalGross: amount(totals.totalGross),
      itemsNet: amount(totals.itemsNet),
      globalDiscount: amount(totals.globalDiscount),
      deductions: amount(totals.deductions),
      disbursements: amount(totals.disbursements),
      vatTotals: toJson(totals.vat),
    },
    lines: lines.map((line, index) => ({ id: line.id, data: { gross: amount(totals.lines[index].gross), discount: amount(totals.lines[index].discount), net: amount(totals.lines[index].net) } })),
  };
}

/**
 * Loads a document with its lines or throws NOT_FOUND.
 * @param {string} id Document id.
 * @returns {Promise<DocumentWithLines>} Document.
 */
export function findDocument(id: string): Promise<DocumentWithLines> {
  return orNotFound(prisma.accountingDocument.findUnique({ where: { id }, include: { lines: { orderBy: BY_POSITION } } }), 'Document');
}

/**
 * Checks that a document can still be edited (drafts and recurring models).
 * @param {AccountingDocument} document Document.
 * @returns {void}
 */
function assertEditable(document: AccountingDocument): void {
  if (document.status === 'FINAL') {
    throw clientError('BAD_USER_INPUT', 'Un document définitif ne peut plus être modifié : corrigez-le par un avoir.');
  }
}

/** Client, contact and project a document already has (or copies from its source): kept even if archived. */
type KeptParties = { clientId: string | null; contactId: string | null; projectId: string | null } | null;

/**
 * Checks the client of a document and the service, contact and project chosen with it (an archived client, contact
 * or project is refused, unless the document already has it).
 * @param {object} refs References.
 * @param {string} refs.clientId Client.
 * @param {string | null} refs.serviceId Service.
 * @param {string | null} refs.contactId Contact.
 * @param {string | null} refs.projectId Project.
 * @param {KeptParties} [kept] Client, contact and project already there. Optional. Default = none.
 * @returns {Promise<void>}
 */
async function assertParties(
  { clientId, serviceId, contactId, projectId }: { clientId: string; serviceId: string | null; contactId: string | null; projectId: string | null },
  kept: KeptParties = null,
) {
  await assertActive(prisma.client, clientId, 'Client', { keep: kept?.clientId, field: 'clientId' });
  await assertService(serviceId, clientId);
  if (contactId && (await prisma.clientContact.findUnique({ where: { id: contactId } }))?.clientId !== clientId) {
    throw fieldError('contactId', 'Ce contact n’appartient pas au client.');
  }
  await assertNotArchived('clientContact', contactId, { keep: kept?.contactId, field: 'contactId' });
  await assertActive(prisma.project, projectId, 'Projet', { keep: kept?.projectId, field: 'projectId' });
}

type Client = Prisma.TransactionClient | typeof prisma;

/** A document of each type, to tell it in messages. */
const TYPE_NAMES: Record<AccountingDocumentType, string> = {
  QUOTE: 'le dernier devis',
  INVOICE: 'la dernière facture',
  DEPOSIT_INVOICE: 'la dernière facture d’acompte',
  CREDIT_NOTE: 'le dernier avoir',
};

/**
 * Date of the latest document of a type: final in Ordo (another one than a document), or imported.
 * @param {AccountingDocumentType} type Type.
 * @param {string | null} exceptId Document left out (the one being dated).
 * @param {Client} [client] Prisma client or transaction. Optional.
 * @returns {Promise<string | null>} YYYY-MM-DD, none without documents.
 */
export async function latestIssueDate(type: AccountingDocumentType, exceptId: string | null, client: Client = prisma): Promise<string | null> {
  const [own, imported] = await Promise.all([
    client.accountingDocument.aggregate({ where: { type, status: 'FINAL', ...(exceptId ? { id: { not: exceptId } } : {}) }, _max: { issueDate: true } }),
    client.importedDocument.aggregate({ where: { type }, _max: { issueDate: true } }),
  ]);
  const dates = [own._max.issueDate, imported._max.issueDate].filter((date): date is Date => date !== null).map(formatDay);
  return dates.length ? dates.sort().at(-1)! : null;
}

/**
 * Checks that a document is not dated before the latest one of its type: documents follow each other in time as
 * their numbers do.
 * @param {AccountingDocumentType} type Type.
 * @param {string} issueDate Date of the document.
 * @param {string | null} id Document (null when created).
 * @param {Client} [client] Prisma client or transaction. Optional.
 * @returns {Promise<void>}
 */
async function assertChronology(type: AccountingDocumentType, issueDate: string, id: string | null, client: Client = prisma): Promise<void> {
  const latest = await latestIssueDate(type, id, client);
  if (latest && issueDate < latest) {
    const message = `La date ne peut pas précéder celle de ${TYPE_NAMES[type]} (${printedDay(latest)}).`;
    throw fieldError('issueDate', message);
  }
}

/**
 * Checks that the deposits deducted by lines are final deposit invoices of the client of the document.
 * @param {AccountingLineInput[]} lines Lines.
 * @param {string} clientId Client of the document.
 * @returns {Promise<void>}
 */
async function assertDeductions(lines: AccountingLineInput[], clientId: string): Promise<void> {
  const ids = [...new Set(lines.flatMap((line) => (line.kind === 'DEDUCTION' && line.deductedDocumentId ? [line.deductedDocumentId] : [])))];
  if (!ids.length) return;
  const deposits = await prisma.accountingDocument.findMany({ where: { id: { in: ids } }, select: { id: true, type: true, status: true, clientId: true } });
  for (const id of ids) {
    const deposit = deposits.find((item) => item.id === id);
    if (!deposit) throw notFound('Facture d’acompte');
    if (deposit.type !== 'DEPOSIT_INVOICE' || deposit.status !== 'FINAL') throw clientError('BAD_USER_INPUT', 'Seule une facture d’acompte validée peut être déduite.');
    if (deposit.clientId !== clientId) throw clientError('BAD_USER_INPUT', 'Cette facture d’acompte est celle d’un autre client.');
  }
}

/**
 * Checks that tracked time can be billed on a document: invoices only, finished time, not billed elsewhere.
 * @param {AccountingDocumentType} type Type of the document.
 * @param {string | null} documentId Document (null when created).
 * @param {string[]} ids Time entries.
 * @returns {Promise<void>}
 */
async function assertBillableTime(type: AccountingDocumentType, documentId: string | null, ids: string[]): Promise<void> {
  if (!ids.length) return;
  if (type !== 'INVOICE') throw clientError('BAD_USER_INPUT', 'Seule une facture peut facturer du temps.');
  const entries = await prisma.timeEntry.findMany({
    where: { id: { in: ids } },
    select: { duration: true, documentId: true, document: { select: { number: true } } },
  });
  if (entries.length !== new Set(ids).size) throw notFound('Temps');
  if (entries.some((entry) => entry.duration === null)) throw clientError('BAD_USER_INPUT', 'Arrêtez le chrono avant de facturer son temps.');
  const billed = entries.find((entry) => entry.documentId && entry.documentId !== documentId);
  if (billed) throw clientError('BAD_USER_INPUT', `Une partie de ce temps est déjà facturée (« ${documentName(billed.document?.number)} »).`);
}

/**
 * Prisma data of the lines of a document.
 * @param {AccountingLineInput[]} lines Lines.
 * @returns {Prisma.AccountingLineCreateWithoutDocumentInput[]} Lines data.
 */
function linesData(lines: AccountingLineInput[]): Prisma.AccountingLineUncheckedCreateWithoutDocumentInput[] {
  return lines.map((line, position) => ({
    ...line,
    // Only a deduction takes off a deposit.
    deductedDocumentId: line.kind === 'DEDUCTION' ? (line.deductedDocumentId ?? null) : null,
    position,
    quantity: toDecimal(line.quantity),
    unitPrice: toDecimal(line.unitPrice),
    vatRate: toDecimal(line.vatRate),
    discountValue: toDecimal(line.discountValue),
  }));
}

/**
 * Fields of a document checked, its blank lines dropped (`withoutBlankLines`: a line left as added is not saved).
 * @param {AccountingDocumentInput} input Fields.
 * @returns {ReturnType<typeof accountingDocumentInputSchema.parse>} Fields.
 */
function parseDocumentInput(input: AccountingDocumentInput) {
  const fields = parseInput(accountingDocumentInputSchema, input);
  return { ...fields, lines: withoutBlankLines(fields.lines) };
}

/**
 * Scalar data of validated document fields, with their totals.
 * @param {ReturnType<typeof accountingDocumentInputSchema.parse>} input Fields.
 * @returns {object} Prisma data.
 */
function documentData(input: ReturnType<typeof accountingDocumentInputSchema.parse>) {
  const { lines, issueDate, dueDate, serviceStart, serviceEnd, globalDiscountValue, depositValue, timeEntryIds: _timeEntryIds, ...rest } = input;
  const totals = computeTotals({ lines, globalDiscountType: input.globalDiscountType, globalDiscountValue, vatApplicable: input.vatApplicable });
  return {
    ...rest,
    issueDate: parseDay(issueDate),
    dueDate: parseOptionalDay(dueDate),
    serviceStart: parseOptionalDay(serviceStart),
    serviceEnd: parseOptionalDay(serviceEnd),
    globalDiscountValue: toDecimal(globalDiscountValue),
    depositType: depositValue ? input.depositType : null,
    depositValue: depositValue && input.depositType ? toDecimal(depositValue) : null,
    totalNet: toDecimal(fromCents(totals.totalNet)),
    totalVat: toDecimal(fromCents(totals.totalVat)),
    totalGross: toDecimal(fromCents(totals.totalGross)),
  };
}

/**
 * Default fields of a new document of a client: the company's terms and mentions, dates from today.
 * @param {AccountingDocumentType} type Type.
 * @param {string} clientId Client.
 * @param {string} issueDate Date of the document.
 * @returns {Promise<AccountingDocumentInput>} Fields.
 */
export async function defaultFields(type: AccountingDocumentType, clientId: string, issueDate: string): Promise<AccountingDocumentInput> {
  const company = await getCompanyProfile();
  const isQuote = type === 'QUOTE';
  const isCreditNote = type === 'CREDIT_NOTE';
  return {
    clientId,
    serviceId: null,
    contactId: null,
    projectId: null,
    issueDate,
    dueDate: isCreditNote ? null : isQuote ? addDays(issueDate, company.quoteValidityDays) : (dueDateForTerms(company.paymentTerms, issueDate) ?? addDays(issueDate, company.paymentDays)),
    serviceStart: null,
    serviceEnd: null,
    label: null,
    introduction: null,
    referenceLabel: company.referenceLabel,
    referenceValue: null,
    conclusion: null,
    paymentTerms: isCreditNote ? null : company.paymentTerms,
    paymentMethods: company.paymentMethods,
    depositType: null,
    depositValue: null,
    lateInterest: isCreditNote ? null : company.lateInterest,
    billingSchedule: null,
    otherMentions: company.otherMentions,
    showBankDetails: !isQuote,
    vatApplicable: company.vatApplicable,
    globalDiscountType: null,
    globalDiscountValue: null,
    lines: [],
  };
}

/**
 * Creates a draft.
 * @param {AccountingDocumentType} type Type.
 * @param {AccountingDocumentInput} input Fields.
 * @param {object} [extra] Source document, recurring origin or status, whether the client and project are copied from a source (then kept even if archived), and the account of collection copied (default: the account of collection by default; a quote has none). Optional.
 * @returns {Promise<AccountingDocument>} Draft.
 */
export async function createDocument(
  type: AccountingDocumentType,
  input: AccountingDocumentInput,
  extra: { sourceId?: string | null; importedSourceId?: string | null; recurringId?: string | null; status?: 'DRAFT' | 'TEMPLATE'; inherited?: boolean; collectionAccountId?: string | null } = {},
): Promise<AccountingDocument> {
  requirePro('facturation');
  const fields = parseDocumentInput(input);
  await assertParties(fields, extra.inherited ? fields : null);
  await assertDeductions(fields.lines, fields.clientId);
  // A model of recurring invoices is dated when its invoices are made.
  if (extra.status !== 'TEMPLATE') await assertChronology(type, fields.issueDate, null);
  const company = await getCompanyProfile();
  if (fields.timeEntryIds?.length && extra.status === 'TEMPLATE') throw clientError('BAD_USER_INPUT', 'Un modèle de facture récurrente ne facture pas de temps.');
  if (fields.timeEntryIds?.length) await assertBillableTime(type, null, fields.timeEntryIds);
  const created = await prisma.accountingDocument.create({
    data: {
      ...documentData(fields),
      type,
      status: extra.status ?? 'DRAFT',
      sourceId: extra.sourceId ?? null,
      importedSourceId: extra.importedSourceId ?? null,
      recurringId: extra.recurringId ?? null,
      collectionAccountId: type === 'QUOTE' ? null : extra.collectionAccountId === undefined ? await accountWithRole('defaultCollection') : extra.collectionAccountId,
      vatExemptionText: company.vatExemptionText,
      lines: { create: linesData(fields.lines) },
    },
  });
  if (fields.timeEntryIds?.length) await setBilledTime(created.id, fields.timeEntryIds);
  return created;
}

/** Fields of a document its totals are computed from: they are computed again (and written) only when one is given. */
const TOTALS_FIELDS = ['lines', 'globalDiscountType', 'globalDiscountValue', 'vatApplicable'] as const;

/** Fields of a document written together: its deposit (a value without a type is none). */
const DEPOSIT_FIELDS = ['depositType', 'depositValue'] as const;

/**
 * Changes some fields of a draft (or of a recurring model; `undefined`: unchanged, its lines are one field), checked
 * as the whole document; what the database tells of a field is read only when it is given (its client, service,
 * contact and project; the deposits its lines deduct; its date among those of its type; the time it bills). Only the
 * columns of the fields given are written: its lines replaced when given, its totals computed again only when its lines,
 * its discount or whether VAT applies change.
 * @param {string} id Document id.
 * @param {Partial<AccountingDocumentInput>} changes Fields given.
 * @returns {Promise<AccountingDocument>} Document.
 */
export async function updateDocument(id: string, changes: Partial<AccountingDocumentInput>): Promise<AccountingDocument> {
  const document = await findDocument(id);
  assertEditable(document);
  refuseArchived(document);
  // The model of a recurring invoice is read only with it.
  if (document.status === 'TEMPLATE') await assertNotArchived('RECURRING_INVOICE', (await prisma.recurringInvoice.findFirst({ where: { templateId: id }, select: { id: true } }))?.id);
  const given = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)) as Partial<AccountingDocumentInput>;
  const touches = (...fields: (keyof AccountingDocumentInput)[]) => patchGives(given, fields);
  const fields = parseDocumentInput({ ...(await editableFields(document)), ...given });
  if (touches('clientId', 'serviceId', 'contactId', 'projectId')) await assertParties(fields, document);
  if (document.status === 'TEMPLATE' && touches('lines') && fields.lines.some((line) => line.kind === 'DEDUCTION')) throw fieldError('lines', TEMPLATE_DEDUCTION);
  if (touches('lines', 'clientId')) await assertDeductions(fields.lines, fields.clientId);
  if (document.status === 'DRAFT' && touches('issueDate')) await assertChronology(document.type, fields.issueDate, id);
  const timeEntryIds = fields.timeEntryIds;
  if (timeEntryIds?.length && document.status !== 'DRAFT') throw clientError('BAD_USER_INPUT', 'Un modèle de facture récurrente ne facture pas de temps.');
  if (timeEntryIds) await assertBillableTime(document.type, id, timeEntryIds);
  const { totalNet, totalVat, totalGross, ...columns } = documentData(fields);
  return prisma.$transaction(async (tx) => {
    // Under the lock a validation takes: a document validated meanwhile is not changed.
    assertEditable(await lockedDocument(id, tx));
    if (timeEntryIds) await setBilledTime(id, timeEntryIds, tx);
    if (touches('lines')) await tx.accountingLine.deleteMany({ where: { documentId: id } });
    return tx.accountingDocument.update({
      where: { id },
      data: {
        ...givenColumns(columns, given, [DEPOSIT_FIELDS]),
        ...(touches(...TOTALS_FIELDS) && { totalNet, totalVat, totalGross }),
        ...(touches('lines') && { lines: { create: linesData(fields.lines) } }),
      },
    });
  });
}

/**
 * Deletes a draft (final documents are kept: they are corrected by a credit note).
 * @param {string} id Document id.
 * @returns {Promise<void>}
 */
export async function deleteDocument(id: string): Promise<void> {
  const document = await findDocument(id);
  if (document.status !== 'DRAFT') throw clientError('BAD_USER_INPUT', 'Seuls les brouillons peuvent être supprimés.');
  if (await prisma.accountingDocument.count({ where: { sourceId: id } })) {
    throw clientError('BAD_USER_INPUT', 'D’autres documents ont été créés à partir de ce brouillon.');
  }
  await prisma.accountingDocument.delete({ where: { id } });
}

/** Seller as printed: the company profile without its links to other rows (its logo is the document's `logoId`). */
export type Seller = Omit<CompanyProfile, 'id' | 'workspaceId' | 'updatedAt' | 'logoId'>;
export type Buyer = Awaited<ReturnType<typeof buyerSnapshot>>;

/**
 * Seller as printed: the company profile at the time the document becomes final.
 * @returns {Promise<Seller>} Seller.
 */
export async function sellerSnapshot(): Promise<Seller> {
  const company = await getCompanyProfile();
  // Treasury settings are no part of the documents; the logo is kept by the document itself (`logoId`).
  const { id: _id, workspaceId: _workspace, updatedAt: _updatedAt, logoId: _logo, ...fields } = company;
  return fields;
}

/**
 * Buyer as printed: client details, service and contact at the time the document becomes final.
 * @param {AccountingDocument} document Document.
 * @returns {Promise<object>} Buyer (address of the service if it has one).
 */
export async function buyerSnapshot(document: AccountingDocument) {
  const client = await prisma.client.findUniqueOrThrow({ where: { id: document.clientId } });
  const service = document.serviceId ? await prisma.clientService.findUnique({ where: { id: document.serviceId } }) : null;
  const contact = document.contactId ? await prisma.clientContact.findUnique({ where: { id: document.contactId } }) : null;
  return {
    name: client.name,
    kind: client.kind,
    firstName: client.firstName,
    lastName: client.lastName,
    address: service?.address ?? client.address,
    email: client.email,
    phones: client.phones,
    vatNumber: client.vatNumber,
    siren: client.siren,
    siret: client.siret,
    activityCode: client.activityCode,
    service: service ? { label: service.label, email: service.email, phones: service.phones } : null,
    contact: contact ? { firstName: contact.firstName, lastName: contact.lastName, email: contact.email, jobTitle: contact.jobTitle } : null,
  };
}

/**
 * A draft validated deducts at most what is left of each deposit invoice, per VAT rate (as the documents count it: none
 * without VAT), once the deductions of the final documents are counted (another draft does not block it); a credit note
 * gives deductions back, it is not checked. Read in the transaction of the validation, under its lock: two invoices
 * validated at the same time never deduct the same deposit twice.
 * @param {DocumentWithLines} document Draft.
 * @param {Prisma.TransactionClient} db Transaction.
 * @returns {Promise<void>}
 */
async function assertDeductedLeft(document: DocumentWithLines, db: Prisma.TransactionClient): Promise<void> {
  if (!isInvoice(document.type) || !document.clientId) return;
  const deducted = new Map<string, Map<number, number>>();
  for (const line of document.lines) {
    if (line.kind !== 'DEDUCTION' || !line.deductedDocumentId) continue;
    const rates = deducted.get(line.deductedDocumentId) ?? new Map<number, number>();
    const rate = document.vatApplicable ? fromDecimal(line.vatRate) : 0;
    rates.set(rate, (rates.get(rate) ?? 0) + lineGross(fromDecimal(line.quantity), fromDecimal(line.unitPrice)));
    deducted.set(line.deductedDocumentId, rates);
  }
  if (!deducted.size) return;
  // The deposits deducted are locked until the end of the validation: two documents validated at the same time (of any
  // type or year) never deduct the same deposit twice.
  await db.$queryRaw`SELECT "id" FROM "AccountingDocument" WHERE "id" = ANY(${[...deducted.keys()]}) FOR UPDATE`;
  const left = new Map((await deductibleDeposits(document.clientId, document.id, true, db)).map((deposit) => [deposit.id, deposit] as const));
  for (const [depositId, rates] of deducted) {
    const deposit = left.get(depositId);
    const leftOf = (rate: number) => deposit?.remaining.find((item) => item.rate === rate)?.base ?? 0;
    for (const [rate, amount] of rates) {
      if (amount <= leftOf(rate)) continue;
      const number = deposit?.number ?? (await db.accountingDocument.findUnique({ where: { id: depositId }, select: { number: true } }))?.number ?? '';
      // Something left at another rate only: the rate is the matter, not the amount.
      if (!leftOf(rate) && deposit?.remaining.length) throw clientError('BAD_USER_INPUT', DEDUCTED_RATE_ABSENT(number, rate));
      // Left at several rates: the one of the deduction named.
      throw clientError('BAD_USER_INPUT', DEDUCTED_TOO_MUCH(number, leftOf(rate), (deposit?.remaining.length ?? 0) > 1 ? rate : null));
    }
  }
}

/** Refusal of a final document for a company client without its SIREN nor its SIRET (a mention it must print). */
export const CLIENT_SIREN_REQUIRED = `Ajoutez le SIREN ou le SIRET du client (sa ${CARD}) avant de valider.`;

/**
 * Refuses a document whose total is negative (a credit note corrects an invoice instead).
 * @param {DocumentWithLines} document Draft.
 * @returns {void}
 */
function assertNotNegative(document: DocumentWithLines): void {
  if (documentTotals(document).totalGross < 0) throw clientError('BAD_USER_INPUT', 'Le total ne peut pas être négatif : établissez plutôt un avoir.');
}

/**
 * Reads a document with its lines in a transaction, its row locked until the end of it (`FOR UPDATE`): a validation and
 * a save of the same document follow each other.
 * @param {string} id Document id.
 * @param {Prisma.TransactionClient} tx Transaction.
 * @returns {Promise<DocumentWithLines>} Document.
 */
async function lockedDocument(id: string, tx: Prisma.TransactionClient): Promise<DocumentWithLines> {
  await tx.$queryRaw`SELECT "id" FROM "AccountingDocument" WHERE "id" = ${id} FOR UPDATE`;
  return orNotFound(tx.accountingDocument.findUnique({ where: { id }, include: { lines: { orderBy: BY_POSITION } } }), 'Document');
}

/**
 * Makes a draft final: the next number of its type and year is given (numbers follow each other without
 * gap), and the seller, its logo (`logoId`) and the buyer are frozen as printed. A final document cannot be changed any
 * more. Refused for a company client without SIREN nor SIRET (`CLIENT_SIREN_REQUIRED`), and for a draft that deducts
 * more than what is left of a deposit invoice (`DEDUCTED_TOO_MUCH`, `DEDUCTED_RATE_ABSENT`).
 * @param {string} id Draft id.
 * @returns {Promise<AccountingDocument>} Final document.
 */
export async function finalizeDocument(id: string): Promise<AccountingDocument> {
  const document = await findDocument(id);
  if (document.status !== 'DRAFT') throw clientError('BAD_USER_INPUT', 'Seul un brouillon peut être validé.');
  refuseArchived(document);
  const company = await getCompanyProfile();
  if (!company.name.trim()) throw clientError('BAD_USER_INPUT', 'Renseignez le nom de votre société (Paramètres › Société) avant de valider.');
  if (!document.lines.some((line) => line.kind !== 'TEXT')) throw clientError('BAD_USER_INPUT', 'Le document n’a aucune ligne chiffrée.');
  assertNotNegative(document);
  const year = document.issueDate.getUTCFullYear();
  const seller = await sellerSnapshot();
  const buyer = await buyerSnapshot(document);
  // A mention every document of a company client must print: its SIREN, or its SIRET.
  if (buyer.kind === 'COMPANY' && !buyer.siren && !buyer.siret) throw clientError('BAD_USER_INPUT', CLIENT_SIREN_REQUIRED);
  const toSend = await statusOf(scopeOf(document.type), 'TO_SEND');

  const final = await prisma.$transaction(async (tx) => {
    // The draft read again under its lock, its totals frozen from it: a save meanwhile comes either after, refused
    // (`updateDocument` reads its status under the same lock), or before, and the validation is refused (its date,
    // number and buyer were read before it).
    const locked = await lockedDocument(id, tx);
    if (locked.status !== 'DRAFT') throw clientError('BAD_USER_INPUT', 'Seul un brouillon peut être validé.');
    if (locked.updatedAt.getTime() !== document.updatedAt.getTime()) throw clientError('CONFLICT', WRITE_CONFLICT_MESSAGE);
    assertNotNegative(locked);
    // The sequence row is locked until the end of the transaction: two validations never get the same number.
    await tx.$executeRaw`INSERT INTO "DocumentSequence" ("workspaceId", "type", "year", "nextNumber") VALUES (${currentWorkspaceId()}, ${document.type}::"AccountingDocumentType", ${year}, 1) ON CONFLICT DO NOTHING`;
    const [sequence] = await tx.$queryRaw<{ nextNumber: number }[]>`
      SELECT "nextNumber" FROM "DocumentSequence" WHERE "workspaceId" = ${currentWorkspaceId()} AND "type" = ${document.type}::"AccountingDocumentType" AND "year" = ${year} FOR UPDATE`;
    // Checked again under the lock: another document of the type may have been validated meanwhile.
    await assertChronology(document.type, formatDay(document.issueDate), id, tx);
    await assertDeductedLeft(locked, tx);
    const counter = Math.max(sequence.nextNumber, (await usedCounter(document.type, year)) + 1);
    if (counter > 99_999) throw clientError('BAD_USER_INPUT', 'Numérotation épuisée pour cette année.');
    await tx.documentSequence.update({ where: { workspaceId_type_year: { workspaceId: currentWorkspaceId(), type: document.type, year } }, data: { nextNumber: counter + 1 } });
    const frozen = frozenTotalsData(locked);
    for (const line of frozen.lines) await tx.accountingLine.update({ where: { id: line.id }, data: line.data });
    return tx.accountingDocument.update({
      where: { id },
      data: {
        status: 'FINAL',
        year,
        counter,
        number: documentNumber(document.type, year, counter),
        seller: toJson(seller),
        logoId: company.logoId,
        buyer: toJson(buyer),
        finalizedAt: new Date(),
        trackingStatusId: toSend.id,
        ...frozen.document,
      },
    });
  });
  // A credit note settles its invoice (and is itself settled when it only lowers what was due).
  if (document.type === 'CREDIT_NOTE') await syncPaymentStatus([id, document.sourceId]);
  return final;
}

/**
 * Amounts excluding VAT per VAT rate already invoiced on a quote: its final invoices and deposit invoices,
 * minus the final credit notes on them.
 * @param {string} quoteId Quote.
 * @returns {Promise<{ number: string, rates: Map<number, number> }[]>} Invoiced bases (cents) per document.
 */
async function invoicedOnQuote(quoteId: string) {
  return (await invoicedOnQuotes([quoteId])).get(quoteId) ?? [];
}

/**
 * What was invoiced on several quotes (see `invoicedOnQuote`), in one query.
 * @param {string[]} quoteIds Quotes.
 * @returns {Promise<Map<string, { id: string, type: AccountingDocumentType, number: string, rates: Map<number, number> }[]>>} Invoices of each quote that has some.
 */
async function invoicedOnQuotes(quoteIds: string[]) {
  const invoices = await prisma.accountingDocument.findMany({
    where: { sourceId: { in: quoteIds }, status: 'FINAL', type: { in: [...INVOICE_TYPES] } },
    include: { lines: true, derived: { where: { status: 'FINAL', type: 'CREDIT_NOTE' }, include: { lines: true } } },
    orderBy: { issueDate: 'asc' },
  });
  const byQuote = new Map<string, { id: string; type: AccountingDocumentType; number: string; rates: Map<number, number> }[]>();
  for (const invoice of invoices) {
    if (!invoice.sourceId) continue;
    const rates = new Map<number, number>();
    for (const item of documentTotals(invoice).vat) rates.set(item.rate, item.base);
    for (const credit of invoice.derived) {
      for (const item of documentTotals(credit).vat) rates.set(item.rate, (rates.get(item.rate) ?? 0) - item.base);
    }
    const items = byQuote.get(invoice.sourceId) ?? [];
    items.push({ id: invoice.id, type: invoice.type, number: invoice.number ?? '', rates });
    byQuote.set(invoice.sourceId, items);
  }
  return byQuote;
}

/**
 * Amount excluding VAT already invoiced on each of several quotes, in cents, in one query.
 * @param {string[]} quoteIds Quotes.
 * @returns {Promise<number[]>} Amounts, in the order of the quotes.
 */
export async function invoicedAmounts(quoteIds: string[]): Promise<number[]> {
  const invoiced = await invoicedOnQuotes(quoteIds);
  return quoteIds.map((id) => sumOf(invoiced.get(id) ?? [], (item) => sumOf([...item.rates.values()], (base) => base)));
}

/**
 * Creates a draft from a final document: an invoice from a quote (its lines, minus what was already invoiced
 * on it), a deposit invoice from a quote (see createDepositInvoice), or a credit note from an invoice.
 * @param {string} sourceId Source document.
 * @param {AccountingDocumentType} type Type to create.
 * @param {object} [options] Options. Optional.
 * @param {number} [options.depositPercent] Deposit percentage. Optional.
 * @param {string} [options.issueDate] Date of the new document. Optional.
 * @returns {Promise<AccountingDocument>} Draft.
 */
export async function createFromDocument(sourceId: string, type: AccountingDocumentType, options: { depositPercent?: number | null; issueDate: string }): Promise<AccountingDocument> {
  requirePro('facturation');
  const source = await findDocument(sourceId);
  if (source.status !== 'FINAL') throw clientError('BAD_USER_INPUT', 'Validez d’abord le document d’origine.');
  refuseArchived(source);
  const allowed = (source.type === 'QUOTE' && isInvoice(type)) || (isInvoice(source.type) && type === 'CREDIT_NOTE');
  if (!allowed) throw clientError('BAD_USER_INPUT', 'Ce document ne peut pas être créé à partir de celui-ci.');
  if (type === 'DEPOSIT_INVOICE') return createDepositInvoice({ quoteId: source.id, percent: options.depositPercent ?? 30, issueDate: options.issueDate });

  const defaults = await defaultFields(type, source.clientId, options.issueDate);
  const sourceLines = source.lines.map(lineInput);
  let lines: AccountingLineInput[];
  let label = source.label;

  if (type === 'INVOICE') {
    const deductions: AccountingLineInput[] = (await invoicedOnQuote(source.id)).flatMap(({ id, type: invoicedType, number, rates }) =>
      [...rates.entries()]
        .filter(([, base]) => base !== 0)
        .map(([rate, base]) => ({
          kind: 'DEDUCTION' as const,
          label: `Déjà facturé : ${number}`,
          description: null,
          quantity: 1,
          unit: 'FLAT' as const,
          unitPrice: fromCents(base),
          vatRate: rate,
          discountType: null,
          discountValue: null,
          // A deposit is deducted explicitly, linked to its invoice.
          deductedDocumentId: invoicedType === 'DEPOSIT_INVOICE' ? id : null,
        })),
    );
    lines = [...sourceLines.filter((line) => line.kind !== 'DEDUCTION'), ...deductions];
  } else {
    lines = sourceLines;
    label = `Avoir sur la facture ${source.number}`;
  }

  // An invoice keeps the terms agreed on its quote.
  const fromQuote = source.type === 'QUOTE';
  const paymentTerms = fromQuote ? (source.paymentTerms ?? defaults.paymentTerms) : defaults.paymentTerms;
  return createDocument(
    type,
    {
      ...defaults,
      ...(fromQuote && {
        paymentTerms,
        paymentMethods: source.paymentMethods ?? defaults.paymentMethods,
        lateInterest: source.lateInterest ?? defaults.lateInterest,
        dueDate: dueDateForTerms(paymentTerms ?? null, options.issueDate) ?? defaults.dueDate,
      }),
      serviceId: source.serviceId,
      contactId: source.contactId,
      projectId: source.projectId,
      serviceStart: formatOptionalDay(source.serviceStart),
      serviceEnd: formatOptionalDay(source.serviceEnd),
      label,
      referenceLabel: source.referenceLabel,
      referenceValue: source.referenceValue,
      vatApplicable: source.vatApplicable,
      globalDiscountType: source.globalDiscountType,
      globalDiscountValue: fromDecimal(source.globalDiscountValue),
      lines,
    },
    // A credit note is refunded from the account its invoice is collected on (archived or not, as its other fields); an
    // invoice of a quote takes the default one.
    { sourceId: source.id, inherited: true, ...(type === 'CREDIT_NOTE' && { collectionAccountId: source.collectionAccountId }) },
  );
}

/**
 * Line of a deposit invoice: « Acompte de 30 % pour le devis D2600004 de 5 100,00 € HT du 12/10/2026 ».
 * @param {number} percent Percentage of the quote.
 * @param {{ number: string | null, totalNet: number, currency: string, issueDate: Date }} quote Quote (total in cents).
 * @param {number} amount Amount excluding VAT, in cents.
 * @param {number} vatRate VAT rate.
 * @returns {AccountingLineInput} Line.
 */
function depositLine(percent: number, quote: { number: string | null; totalNet: number; currency: string; issueDate: Date }, amount: number, vatRate: number): AccountingLineInput {
  const day = printedDay(quote.issueDate);
  return {
    kind: 'ITEM',
    label: `Acompte de ${formatPercent(percent)} pour le devis ${quote.number ?? ''} de ${formatMoney(quote.totalNet, quote.currency)} HT du ${day}`,
    description: null,
    quantity: 1,
    unit: 'DEPOSIT',
    unitPrice: fromCents(amount),
    vatRate,
    discountType: null,
    discountValue: null,
  };
}

/**
 * Creates the draft of a deposit invoice from a quote, final in Ordo or imported: a percentage of the quote's
 * total excluding VAT, as one line « Acompte de N % pour le devis … de … HT du … ». A quote of Ordo with
 * several VAT rates gets one such line per rate (the VAT of a deposit follows that of the quote).
 * @param {object} input Deposit.
 * @param {string} [input.quoteId] Quote of Ordo. Optional.
 * @param {string} [input.importedQuoteId] Imported quote. Optional.
 * @param {number} input.percent Percentage of the quote (above 0, up to 100).
 * @param {string} input.issueDate Date of the deposit invoice.
 * @returns {Promise<AccountingDocument>} Draft.
 */
export async function createDepositInvoice(input: { quoteId?: string | null; importedQuoteId?: string | null; percent: number; issueDate: string }): Promise<AccountingDocument> {
  requirePro('facturation');
  const { percent, issueDate } = input;
  if (!(percent > 0 && percent <= 100)) throw clientError('BAD_USER_INPUT', 'Pourcentage d’acompte invalide (plus de 0 et jusqu’à 100 %).');

  if (input.quoteId) {
    const quote = await findDocument(input.quoteId);
    if (quote.type !== 'QUOTE' || quote.status !== 'FINAL') throw clientError('BAD_USER_INPUT', 'Une facture d’acompte s’établit à partir d’un devis validé.');
    refuseArchived(quote);
    const totals = documentTotals(quote);
    const reference = { number: quote.number, totalNet: totals.totalNet, currency: quote.currency, issueDate: quote.issueDate };
    const bases = totals.vat.filter((item) => item.base > 0);
    const lines =
      bases.length <= 1
        ? [depositLine(percent, reference, percentOf(totals.totalNet, percent), bases[0]?.rate ?? 0)]
        : percentSplit(sumOf(bases, (item) => item.base), bases, percent).map((item) => ({ ...depositLine(percent, reference, item.amount, item.rate), description: `Part soumise à la TVA à ${formatPercent(item.rate)}` }));
    const defaults = await defaultFields('DEPOSIT_INVOICE', quote.clientId, issueDate);
    // A deposit keeps the terms agreed on its quote.
    const paymentTerms = quote.paymentTerms ?? defaults.paymentTerms;
    return createDocument(
      'DEPOSIT_INVOICE',
      {
        ...defaults,
        paymentTerms,
        paymentMethods: quote.paymentMethods ?? defaults.paymentMethods,
        lateInterest: quote.lateInterest ?? defaults.lateInterest,
        dueDate: dueDateForTerms(paymentTerms ?? null, issueDate) ?? defaults.dueDate,
        serviceId: quote.serviceId,
        contactId: quote.contactId,
        projectId: quote.projectId,
        label: quote.label ?? `Acompte — devis ${quote.number}`,
        referenceLabel: quote.referenceLabel,
        referenceValue: quote.referenceValue,
        vatApplicable: quote.vatApplicable,
        lines,
      },
      { sourceId: quote.id, inherited: true },
    );
  }

  const imported = input.importedQuoteId ? await findOrNotFound(prisma.importedDocument, input.importedQuoteId, 'Document importé') : null;
  if (imported?.type !== 'QUOTE') throw clientError('BAD_USER_INPUT', 'Une facture d’acompte s’établit à partir d’un devis.');
  if (!imported.clientId) throw clientError('BAD_USER_INPUT', 'Rattachez d’abord le devis importé à un client.');
  refuseArchived(imported);
  const totalNet = decimalCents(imported.totalNet);
  const totalVat = decimalCents(imported.totalVat);
  // The rate of the quote, from its totals, matched to the nearest usual rate (`VAT_RATES`, those the editor offers).
  const rate = totalNet > 0 ? (totalVat / totalNet) * 100 : 0;
  const vatRate = VAT_RATES.reduce((best, item) => (Math.abs(item - rate) < Math.abs(best - rate) ? item : best), VAT_RATES[0]);
  const defaults = await defaultFields('DEPOSIT_INVOICE', imported.clientId, issueDate);
  return createDocument(
    'DEPOSIT_INVOICE',
    {
      ...defaults,
      projectId: imported.projectId,
      label: imported.label ?? `Acompte — devis ${imported.number}`,
      vatApplicable: totalVat > 0,
      lines: [depositLine(percent, { number: imported.number, totalNet, currency: imported.currency, issueDate: imported.issueDate }, percentOf(totalNet, percent), totalVat > 0 ? vatRate : 0)],
    },
    { importedSourceId: imported.id, inherited: true },
  );
}

/**
 * Copies a document as a new draft of the same type, dated today.
 * @param {string} id Document id.
 * @param {string} issueDate Date of the copy.
 * @returns {Promise<AccountingDocument>} Draft.
 */
export async function duplicateDocument(id: string, issueDate: string): Promise<AccountingDocument> {
  const source = await findDocument(id);
  refuseArchived(source);
  // A deposit invoice stays tied to its quote; a deposit is deducted once: the copy deducts none.
  const deposit = source.type === 'DEPOSIT_INVOICE';
  return createDocument(
    source.type,
    withoutDeductions({ ...(await editableFields(source)), issueDate, dueDate: null }),
    { sourceId: deposit ? source.sourceId : null, importedSourceId: deposit ? source.importedSourceId : null, collectionAccountId: await copiedCollectionAccount(source.collectionAccountId) },
  );
}

/**
 * Editable fields of a stored document.
 * @param {DocumentWithLines} document Document.
 * @returns {Promise<AccountingDocumentInput>} Fields.
 */
export async function editableFields(document: DocumentWithLines): Promise<AccountingDocumentInput> {
  return {
    clientId: document.clientId,
    serviceId: document.serviceId,
    contactId: document.contactId,
    projectId: document.projectId,
    issueDate: formatDay(document.issueDate),
    dueDate: formatOptionalDay(document.dueDate),
    serviceStart: formatOptionalDay(document.serviceStart),
    serviceEnd: formatOptionalDay(document.serviceEnd),
    label: document.label,
    introduction: document.introduction,
    referenceLabel: document.referenceLabel,
    referenceValue: document.referenceValue,
    conclusion: document.conclusion,
    paymentTerms: document.paymentTerms,
    paymentMethods: document.paymentMethods,
    depositType: document.depositType,
    depositValue: fromDecimal(document.depositValue),
    lateInterest: document.lateInterest,
    billingSchedule: document.billingSchedule,
    otherMentions: document.otherMentions,
    showBankDetails: document.showBankDetails,
    vatApplicable: document.vatApplicable,
    globalDiscountType: document.globalDiscountType,
    globalDiscountValue: fromDecimal(document.globalDiscountValue),
    lines: document.lines.map(lineInput),
  };
}

/**
 * Attaches files to a document (drafts and final documents alike: they are not part of it).
 * @param {string} id Document id.
 * @param {File[]} files Files.
 * @returns {Promise<{ id: string }[]>} Attachments created, in their order.
 */
export async function addDocumentAttachments(id: string, files: File[]): Promise<{ id: string }[]> {
  refuseArchived(await findDocument(id));
  const created: { id: string }[] = [];
  // Its id kept, not its bytes.
  for (const file of files) created.push({ id: (await storeAttachment(file, { accountingDocumentId: id })).id });
  return created;
}

/**
 * Moves a document to a project, or out of any: drafts and final documents alike (the project is not printed on it).
 * @param {string} id Document id.
 * @param {string | null} projectId Project, null for none.
 * @returns {Promise<void>}
 */
export async function setDocumentProject(id: string, projectId: string | null): Promise<void> {
  const document = await findDocument(id);
  refuseArchived(document);
  await assertActive(prisma.project, projectId, 'Projet', { keep: document.projectId });
  await prisma.accountingDocument.update({ where: { id }, data: { projectId } });
}

/** Refusal of an account of collection on a quote (nothing is collected on a quote). */
export const QUOTE_NOT_COLLECTED = 'Un devis n’est pas encaissé : seules les factures et les avoirs ont un compte d’encaissement.';

/**
 * Chooses the account a document is collected on (« Compte d'encaissement »), or none: drafts, models of recurring
 * invoices and final documents alike (it is not printed on it); refused on a quote and on an archived document; an
 * archived account is refused unless the document already has it.
 * @param {string} id Document id.
 * @param {string | null} accountId Account, null for none.
 * @returns {Promise<void>}
 */
export async function setDocumentCollectionAccount(id: string, accountId: string | null): Promise<void> {
  const document = await findDocument(id);
  refuseArchived(document);
  if (document.type === 'QUOTE') throw fieldError('accountId', QUOTE_NOT_COLLECTED);
  await assertActive(prisma.treasuryAccount, accountId, 'Compte', { keep: document.collectionAccountId, field: 'accountId', missingField: 'accountId' });
  await prisma.accountingDocument.update({ where: { id }, data: { collectionAccountId: accountId } });
}

/**
 * Removes a file from a document.
 * @param {string} attachmentId File.
 * @returns {Promise<void>}
 */
export async function removeDocumentAttachment(attachmentId: string): Promise<void> {
  const attachment = await prisma.attachment.findUnique({ where: { id: attachmentId }, select: { accountingDocumentId: true } });
  if (!attachment?.accountingDocumentId) throw notFound('Pièce jointe');
  await assertNotArchived('ACCOUNTING_DOCUMENT', attachment.accountingDocumentId);
  await deleteAttachment(attachmentId);
}

/** Deposit invoice of a client with what is left to deduct from it. */
export interface DeductibleDeposit {
  id: string;
  number: string;
  issueDate: Date;
  /** Total including VAT, in cents. */
  totalGross: number;
  /** Amounts excluding VAT left to deduct, per VAT rate, in cents. */
  remaining: { rate: number; base: number }[];
}

/**
 * Final deposit invoices of a client not deducted in full yet: their amounts excluding VAT per rate, less their
 * credit notes and the deductions of the other documents (drafts included unless `finalOnly`, the document being
 * edited left out; final credit notes giving back those of the invoices they cancel).
 * @param {string} clientId Client.
 * @param {string | null} documentId Document being edited (its own deductions do not count).
 * @param {boolean} [finalOnly] Only the deductions of final documents count (a draft validated). Optional. Default = false.
 * @param {Prisma.TransactionClient} [db] Transaction read in (a validation, under its lock). Optional. Default = prisma.
 * @returns {Promise<DeductibleDeposit[]>} Deposits, oldest first.
 */
export async function deductibleDeposits(clientId: string, documentId: string | null, finalOnly = false, db: Prisma.TransactionClient = prisma): Promise<DeductibleDeposit[]> {
  const deposits = await db.accountingDocument.findMany({
    where: { clientId, type: 'DEPOSIT_INVOICE', status: 'FINAL' },
    include: {
      lines: true,
      derived: { where: { status: 'FINAL', type: 'CREDIT_NOTE' }, include: { lines: true } },
      deductedBy: {
        where: { ...(documentId ? { documentId: { not: documentId } } : {}), ...(finalOnly ? { document: { status: 'FINAL' } } : {}) },
        select: { quantity: true, unitPrice: true, vatRate: true, gross: true, document: { select: { type: true, status: true, vatApplicable: true } } },
      },
    },
    orderBy: [{ issueDate: 'asc' }, { number: 'asc' }],
  });
  return deposits.flatMap((deposit) => {
    const left = new Map<number, number>();
    for (const item of documentTotals(deposit).vat) left.set(item.rate, (left.get(item.rate) ?? 0) + item.base);
    // Its final credit notes counted as frozen at their validation (a credit note of a deposit has its VAT setting).
    for (const credit of deposit.derived) for (const item of documentTotals(credit).vat) left.set(item.rate, (left.get(item.rate) ?? 0) - item.base);
    for (const line of deposit.deductedBy) {
      // A final credit note cancelling an invoice gives its deduction back; a draft one does not count yet.
      const credit = line.document.type === 'CREDIT_NOTE';
      if (credit && line.document.status !== 'FINAL') continue;
      // Its rate as its document counts it (none without VAT), as the deposit's own rates are.
      const rate = line.document.vatApplicable ? fromDecimal(line.vatRate) : 0;
      // A final document's as frozen at its validation.
      const amount = line.document.status === 'FINAL' ? frozenCents(line.gross) : lineGross(fromDecimal(line.quantity), fromDecimal(line.unitPrice));
      left.set(rate, (left.get(rate) ?? 0) + (credit ? amount : -amount));
    }
    const remaining = [...left.entries()].filter(([, base]) => base > 0).map(([rate, base]) => ({ rate, base }));
    return remaining.length ? [{ id: deposit.id, number: deposit.number ?? '', issueDate: deposit.issueDate, totalGross: documentTotals(deposit).totalGross, remaining }] : [];
  });
}

/**
 * Deletes every accounting document of the current workspace, the links between them (a document made from another)
 * first: the deletion of the workspace, inside its transaction, before the cascade takes the rest.
 * @returns {Promise<void>}
 */
export async function deleteAllAccountingDocuments(): Promise<void> {
  await prisma.accountingDocument.updateMany({ data: { sourceId: null } });
  await prisma.accountingDocument.deleteMany();
}

/** Writes of the draft state of the recurring invoices. */
export const ACCOUNTING_DRAFT_WRITES = {
  RECURRING_INVOICE: (ids, draft) => prisma.recurringInvoice.updateMany(draftedRows(ids, draft)),
} satisfies Partial<DraftWrites>;

/** Writes of the archive of the elements of the accounting archived through the generic mutation (`setArchived`). */
export const ACCOUNTING_ARCHIVE_WRITES = {
  ACCOUNTING_DOCUMENT: (ids, archivedAt) => prisma.accountingDocument.updateMany(archivedRows(ids, archivedAt)),
  RECURRING_INVOICE: (ids, archivedAt) => prisma.recurringInvoice.updateMany(archivedRows(ids, archivedAt)),
  IMPORTED_DOCUMENT: (ids, archivedAt) => prisma.importedDocument.updateMany(archivedRows(ids, archivedAt)),
  CLIENT_CONTACT: (ids, archivedAt) => prisma.clientContact.updateMany(archivedOnTheirOwn(ids, archivedAt)),
  CATALOG_ITEM: (ids, archivedAt) => prisma.catalogItem.updateMany(archivedRows(ids, archivedAt)),
  DOCUMENT_STATUS: (ids, archivedAt) => prisma.documentStatus.updateMany(archivedRows(ids, archivedAt)),
} satisfies Partial<ArchiveWrites>;
