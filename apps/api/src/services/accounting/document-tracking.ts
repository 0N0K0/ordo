import { type DocumentPaymentInput, documentPaymentSchema, countOf, fitName, formatDay, byPayableDay, formatOptionalDay, INVOICE_TYPES, isInvoice, optionalPlainText, parseDay, reminderRefusal, SENDING_CHANNELS, sumOf } from '@ordo/shared';
import { z } from 'zod';
import { inTransaction, prisma } from '../../db';
import { invoiceCategories } from './company';
import { assertMethodFor } from '../treasury/treasury-settings';
import { createPaymentEntry } from '../treasury/payment-entries';
import { type AccountingDocument, type DocumentReminder, type DocumentStatus } from '../../generated/prisma/client';
import { clientError, orNotFound, parseInput } from '../../graphql/errors';
import { deleteAttachment, storeAttachment } from '../core/attachments';
import { assertNotArchived, assertActive, refuseArchived, type ArchiveTargets } from '../core/archive';
import { scopedStatus, scopeOf, statusOf } from './document-statuses';
import { parisToday } from '../../today';
import { deleteOrNotFound, findOrNotFound } from '../core/lookup';
import { decimalCents } from '../core/decimal';
import { idsOf } from '../core/relations';

/** Settlement of a final invoice, deposit invoice or credit note, in cents. */
export interface DocumentBalance {
  /** Paid by the client (invoices) or refunded to them (credit notes). */
  paid: number;
  /** Invoices: deducted by final credit notes. */
  credited: number;
  /** Still due: by the client (invoices), or to the client (credit notes). Negative when overpaid. */
  balance: number;
}

/**
 * Settlement of every final invoice, deposit invoice and credit note. A credit note first lowers what is due
 * on its invoice; what it exceeds (an invoice already paid) is to be refunded.
 * @returns {Promise<Map<string, DocumentBalance>>} Balance per document.
 */
export async function documentBalances(): Promise<Map<string, DocumentBalance>> {
  const documents = await prisma.accountingDocument.findMany({
    where: { status: 'FINAL', type: { not: 'QUOTE' } },
    select: { id: true, type: true, sourceId: true, totalGross: true, allocations: { select: { amount: true } } },
  });
  const gross = (document: (typeof documents)[number]) => decimalCents(document.totalGross);
  const paid = (document: (typeof documents)[number]) => sumOf(document.allocations, (allocation) => decimalCents(allocation.amount));
  const creditNotes = new Map<string, typeof documents>();
  for (const document of documents) {
    if (document.type === 'CREDIT_NOTE' && document.sourceId) creditNotes.set(document.sourceId, [...(creditNotes.get(document.sourceId) ?? []), document]);
  }
  const ids = new Set(documents.map((document) => document.id));
  const result = new Map<string, DocumentBalance>();
  for (const document of documents) {
    if (document.type !== 'CREDIT_NOTE') {
      const credits = creditNotes.get(document.id) ?? [];
      const credited = sumOf(credits, (credit) => decimalCents(credit.totalGross));
      const refunded = sumOf(credits, (credit) => paid(credit));
      result.set(document.id, { paid: paid(document), credited, balance: gross(document) - credited - paid(document) + refunded });
    }
  }
  for (const document of documents) {
    if (document.type !== 'CREDIT_NOTE') continue;
    const refunded = paid(document);
    const source = document.sourceId && ids.has(document.sourceId) ? result.get(document.sourceId) : undefined;
    // On an invoice: only what makes it overpaid is owed to the client.
    const owed = source ? Math.min(gross(document) - refunded, Math.max(0, -source.balance)) : gross(document) - refunded;
    result.set(document.id, { paid: refunded, credited: 0, balance: owed });
  }
  return result;
}

/**
 * Settlement of imported invoices and credit notes (gross minus their allocations); settled ones are 0.
 * @returns {Promise<Map<string, DocumentBalance>>} Balance per imported document.
 */
export async function importedBalances(): Promise<Map<string, DocumentBalance>> {
  const documents = await prisma.importedDocument.findMany({
    where: { type: { not: 'QUOTE' } },
    select: { id: true, settled: true, totalGross: true, allocations: { select: { amount: true } } },
  });
  return new Map(
    documents.map((document) => {
      const paid = sumOf(document.allocations, (allocation) => decimalCents(allocation.amount));
      return [document.id, { paid, credited: 0, balance: document.settled ? 0 : decimalCents(document.totalGross) - paid }];
    }),
  );
}

/** Dates of a document as the database holds them. */
interface StoredDueDates {
  type: string;
  issueDate: Date;
  dueDate: Date | null;
}

/**
 * Dates of a stored document as days (`isInvoiceLate`, `payableOn`).
 * @param {StoredDueDates} document Document.
 * @returns {{ type: string, issueDate: string, dueDate: string | null }} Days.
 */
export const dueDays = (document: StoredDueDates) => ({ type: document.type, issueDate: formatDay(document.issueDate), dueDate: formatOptionalDay(document.dueDate) });

/**
 * Invoices of Ordo to remind (`reminderRefusal`: final invoices and deposit invoices sent, still due, late by more than
 * `REMINDER_DELAY_DAYS`), the first payable first (then by number).
 * @param {string} today Today in Paris.
 * @param {Map<string, DocumentBalance>} [balances] Balances already read (`documentBalances`). Optional.
 * @returns {Promise<string[]>} Their ids.
 */
export async function remindableInvoiceIds(today: string, balances?: Map<string, DocumentBalance>): Promise<string[]> {
  const known = balances ?? (await documentBalances());
  // Only those still due and sent are read.
  const due = [...known].filter(([, balance]) => balance.balance > 0).map(([id]) => id);
  const documents = await prisma.accountingDocument.findMany({
    where: { id: { in: due }, status: 'FINAL', type: { in: [...INVOICE_TYPES] }, sentAt: { not: null } },
    select: { id: true, type: true, number: true, issueDate: true, dueDate: true, sentAt: true },
  });
  return documents
    .map((document) => ({ id: document.id, number: document.number, sentAt: document.sentAt?.toISOString() ?? null, ...dueDays(document) }))
    .filter((document) => reminderRefusal(document, known.get(document.id)?.balance ?? 0, today) === null)
    .sort(byPayableDay)
    .map((document) => document.id);
}

/** Refusal of the archive of an invoice still due: archived, it could no longer take its payment. */
export const UNSETTLED_ARCHIVE_MESSAGE = 'Facture non réglée : elle ne peut pas être archivée.';

/**
 * Refuses to archive invoices and deposit invoices (of Ordo, final, or imported) with an amount still due; a restore is
 * never refused.
 * @param {ArchiveTargets} changing Elements whose archive changes, by kind.
 * @param {boolean} archived Archives (else restores).
 * @returns {Promise<void>}
 */
export async function assertSettledBeforeArchive(changing: ArchiveTargets, archived: boolean): Promise<void> {
  const ordo = changing.ACCOUNTING_DOCUMENT ?? [];
  const imported = changing.IMPORTED_DOCUMENT ?? [];
  if (!archived || (!ordo.length && !imported.length)) return;
  const where = (ids: readonly string[]) => ({ id: { in: [...ids] }, type: { in: [...INVOICE_TYPES] } });
  const [ordoBalances, importedBalancesRead, ordoInvoices, importedInvoices] = await Promise.all([
    ordo.length ? documentBalances() : new Map<string, DocumentBalance>(),
    imported.length ? importedBalances() : new Map<string, DocumentBalance>(),
    ordo.length ? prisma.accountingDocument.findMany({ where: { ...where(ordo), status: 'FINAL' }, select: { id: true, number: true } }) : [],
    imported.length ? prisma.importedDocument.findMany({ where: where(imported), select: { id: true, number: true } }) : [],
  ]);
  const due = [
    ...ordoInvoices.filter((document) => (ordoBalances.get(document.id)?.balance ?? 0) > 0),
    ...importedInvoices.filter((document) => (importedBalancesRead.get(document.id)?.balance ?? 0) > 0),
  ];
  if (!due.length) return;
  const many = `${countOf(due.length, 'facture')} non réglées ne peuvent pas être archivées : ${due.map((document) => document.number ?? '').join(', ')}.`;
  throw clientError('BAD_USER_INPUT', due.length === 1 ? UNSETTLED_ARCHIVE_MESSAGE : many);
}

/**
 * Brings the status of final invoices and credit notes in line with their payments: "paid" once nothing is
 * due, back to "sent" (or "to send") when a payment is removed. Other statuses chosen by hand are kept; "credit
 * note to make" too, paid or not, until a credit note on the invoice is final.
 * @param {(string | null | undefined)[]} ids Documents whose payments or credit notes changed.
 * @returns {Promise<void>}
 */
export async function syncPaymentStatus(ids: (string | null | undefined)[]): Promise<void> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!wanted.length) return;
  // A credit note changes what is due on its invoice, and the other way round.
  const related = await prisma.accountingDocument.findMany({
    where: { OR: [{ id: { in: wanted } }, { sourceId: { in: wanted } }] },
    select: { id: true, sourceId: true },
  });
  const all = new Set([...wanted, ...related.flatMap((item) => [item.id, item.sourceId ?? ''])].filter(Boolean));
  const documents = await prisma.accountingDocument.findMany({
    where: { id: { in: [...all] }, status: 'FINAL', type: { not: 'QUOTE' } },
    select: {
      id: true,
      sentAt: true,
      trackingStatus: { select: { category: true } },
      derived: { where: { type: 'CREDIT_NOTE', status: 'FINAL' }, select: { id: true } },
    },
  });
  if (!documents.length) return;
  const balances = await documentBalances();
  const paidStatus = await statusOf('INVOICE', 'PAID');
  for (const document of documents) {
    const balance = balances.get(document.id)?.balance ?? 0;
    const category = document.trackingStatus?.category;
    if (category === 'CREDIT_DUE') {
      // Waiting for its credit note; once made, the invoice is paid or due again.
      if (!document.derived.length) continue;
      const status = balance <= 0 ? paidStatus : await statusOf('INVOICE', document.sentAt ? 'SENT' : 'TO_SEND');
      await prisma.accountingDocument.update({ where: { id: document.id }, data: { trackingStatusId: status.id } });
    } else if (balance <= 0 && category !== 'PAID') {
      await prisma.accountingDocument.update({ where: { id: document.id }, data: { trackingStatusId: paidStatus.id } });
    } else if (balance > 0 && (category === 'PAID' || !category)) {
      const status = await statusOf('INVOICE', document.sentAt ? 'SENT' : 'TO_SEND');
      await prisma.accountingDocument.update({ where: { id: document.id }, data: { trackingStatusId: status.id } });
    }
  }
}

/**
 * Loads a final document or throws.
 * @param {string} id Document id.
 * @returns {Promise<AccountingDocument>} Document.
 */
async function finalDocument(id: string): Promise<AccountingDocument> {
  const document = await findOrNotFound(prisma.accountingDocument, id, 'Document');
  if (document.status !== 'FINAL') throw clientError('BAD_USER_INPUT', 'Le suivi ne concerne que les documents validés.');
  refuseArchived(document);
  return document;
}

/**
 * Sets the tracking status of a final document by hand.
 * @param {string} id Document id.
 * @param {string} statusId Status (of the scope of the document).
 * @returns {Promise<AccountingDocument>} Document.
 */
export async function setTrackingStatus(id: string, statusId: string): Promise<AccountingDocument> {
  const document = await finalDocument(id);
  const status = await scopedStatus(statusId, document.type);
  // An archived status stays the one of its documents, but is not given any more.
  if (status.id !== document.trackingStatusId) refuseArchived(status, 'statusId');
  return prisma.accountingDocument.update({
    where: { id },
    data: {
      trackingStatusId: status.id,
      // Leaving "accepted" forgets the acceptance date.
      acceptedAt: status.category === 'ACCEPTED' ? (document.acceptedAt ?? parseDay(parisToday())) : null,
    },
  });
}

/**
 * A "sent" status of the scope of a document type, or an error.
 * @param {string} statusId Status.
 * @param {AccountingDocument['type']} type Document type.
 * @returns {Promise<{ id: string }>} Status.
 */
export async function sentStatus(statusId: string, type: AccountingDocument['type']): Promise<DocumentStatus> {
  const status = await scopedStatus(statusId, type);
  if (status.category !== 'SENT') throw clientError('BAD_USER_INPUT', 'Ce statut n’est pas un statut d’envoi.');
  return status;
}

/**
 * Sending day and way of a document entered by hand, checked.
 * @param {{ date?: string | null, via?: string | null }} options Day (none: now) and way.
 * @returns {{ sentAt: Date, sentVia: string | null }} Data.
 */
export function sendingData(options: { date?: string | null; via?: string | null }): { sentAt: Date; sentVia: string | null } {
  const via = options.via ? z.enum(SENDING_CHANNELS).safeParse(options.via) : null;
  if (via && !via.success) throw clientError('BAD_USER_INPUT', 'Moyen d’envoi inconnu.');
  const today = parisToday();
  if (options.date && options.date > today) throw clientError('BAD_USER_INPUT', 'La date d’envoi ne peut pas être dans le futur.');
  // A past day is kept at noon (UTC): the same day in every time zone of France.
  return { sentAt: options.date && options.date !== today ? new Date(`${options.date}T12:00:00Z`) : new Date(), sentVia: via?.data ?? null };
}

/**
 * Notes that a document was sent (by mail from Ordo, or by hand: deposited on Chorus Pro, posted…), now or on a
 * past day, or corrects it: "to send" becomes "sent".
 * @param {string} id Document id.
 * @param {{ date?: string | null, via?: string | null, statusId?: string | null }} [options] Day it was sent (none: now), how, and the
 * "sent" status to give (none: the first one, when it was "to send"). Optional.
 * @returns {Promise<AccountingDocument>} Document.
 */
export async function markSent(id: string, options: { date?: string | null; via?: string | null; statusId?: string | null } = {}): Promise<AccountingDocument> {
  const document = await orNotFound(prisma.accountingDocument.findUnique({ where: { id }, include: { trackingStatus: true } }), 'Document');
  if (document.status !== 'FINAL') throw clientError('BAD_USER_INPUT', 'Seul un document validé peut être envoyé.');
  refuseArchived(document);
  const sending = sendingData(options);
  const chosen = options.statusId ? await sentStatus(options.statusId, document.type) : null;
  if (chosen && chosen.id !== document.trackingStatusId) refuseArchived(chosen, 'statusId');
  const sent = chosen ?? (!document.trackingStatus || document.trackingStatus.category === 'TO_SEND' ? await statusOf(scopeOf(document.type), 'SENT') : null);
  return prisma.accountingDocument.update({
    where: { id },
    data: { ...sending, ...(sent ? { trackingStatusId: sent.id } : {}) },
  });
}

/**
 * Marks a quote accepted on a date, with its signed copy if given (replacing the previous one).
 * @param {string} id Quote id.
 * @param {string} date Acceptance date.
 * @param {File | null} file Signed quote. Optional.
 * @returns {Promise<AccountingDocument>} Quote.
 */
export async function acceptQuote(id: string, date: string, file: File | null): Promise<AccountingDocument> {
  const document = await finalDocument(id);
  if (document.type !== 'QUOTE') throw clientError('BAD_USER_INPUT', 'Seul un devis peut être accepté.');
  const accepted = await statusOf('QUOTE', 'ACCEPTED');
  const signed = file ? await storeAttachment(file) : null;
  const updated = await prisma.accountingDocument.update({
    where: { id },
    data: { trackingStatusId: accepted.id, acceptedAt: parseDay(date), ...(signed ? { signedAttachmentId: signed.id } : {}) },
  });
  if (signed) await deleteAttachment(document.signedAttachmentId, true);
  return updated;
}

/**
 * Removes the signed copy of a quote.
 * @param {string} id Quote id.
 * @returns {Promise<AccountingDocument>} Quote.
 */
export async function removeSignedQuote(id: string): Promise<AccountingDocument> {
  const document = await finalDocument(id);
  const updated = await prisma.accountingDocument.update({ where: { id }, data: { signedAttachmentId: null } });
  await deleteAttachment(document.signedAttachmentId, true);
  return updated;
}

/**
 * Notes a reminder of an invoice (mail sent from Ordo, call…).
 * @param {string} id Document id.
 * @param {string | null} note Note.
 * @returns {Promise<DocumentReminder>} Reminder.
 */
export async function addReminder(id: string, note: string | null): Promise<DocumentReminder> {
  const document = await finalDocument(id);
  if (!isInvoice(document.type)) throw clientError('BAD_USER_INPUT', 'Seule une facture peut être relancée.');
  // Too long: refused (no silent cut).
  const text = parseInput(optionalPlainText(), note ?? '');
  return prisma.documentReminder.create({ data: { documentId: id, note: text } });
}

/**
 * Deletes a reminder.
 * @param {string} id Reminder id.
 * @returns {Promise<void>}
 */
export async function deleteReminder(id: string): Promise<void> {
  await assertNotArchived('ACCOUNTING_DOCUMENT', (await prisma.documentReminder.findUnique({ where: { id }, select: { documentId: true } }))?.documentId);
  await deleteOrNotFound(prisma.documentReminder.deleteMany({ where: { id } }), 'Relance');
}

/**
 * Category of the payments of invoices (« Ventes ») or of the refunds of credit notes (« Remboursements clients ») when
 * none is set: the oldest of that label, else of that label followed by its direction once the two trees of categories
 * were merged (« Ventes (entrée) », « Remboursements clients (sortie) »); labels compared without case, archived ones and
 * those not usable for the treasury left out.
 * @param {boolean} refund The refund of a credit note (else the payment of an invoice).
 * @returns {Promise<string | null>} Category, none when neither exists.
 */
async function usualPaymentCategory(refund: boolean): Promise<string | null> {
  const label = refund ? 'Remboursements clients' : 'Ventes';
  for (const candidate of [label, `${label} ${refund ? '(sortie)' : '(entrée)'}`]) {
    const category = await prisma.category.findFirst({ where: { label: { equals: candidate, mode: 'insensitive' }, archivedAt: null, forTreasury: true }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    if (category) return category.id;
  }
  return null;
}

/**
 * Categories among those given that are not archived and usable for the treasury.
 * @param {string[]} ids Categories.
 * @returns {Promise<string[]>} Those active, in the order given.
 */
async function activeCategories(ids: string[]): Promise<string[]> {
  if (!ids.length) return ids;
  const active = new Set(idsOf(await prisma.category.findMany({ where: { id: { in: ids }, archivedAt: null, forTreasury: true }, select: { id: true } })));
  return ids.filter((id) => active.has(id));
}

/**
 * Records the payment of an invoice (money in) or the refund of a credit note (money out): an actual
 * treasury entry settling the document. Its categories are those of the setting of the invoice categories that are not
 * archived (archived ones are left out, without refusal); its client and project are those of the document, even archived.
 * @param {string} id Document id.
 * @param {DocumentPaymentInput} input Payment.
 * @returns {Promise<void>}
 */
export async function recordPayment(id: string, input: DocumentPaymentInput): Promise<void> {
  const payment = parseInput(documentPaymentSchema, input);
  const document = await orNotFound(prisma.accountingDocument.findUnique({ where: { id }, include: { client: { select: { name: true } } } }), 'Document');
  if (document.status !== 'FINAL' || document.type === 'QUOTE') throw clientError('BAD_USER_INPUT', 'Seul un document validé (facture ou avoir) peut être réglé.');
  refuseArchived(document);
  await assertActive(prisma.treasuryAccount, payment.accountId, 'Compte', { field: 'accountId' });
  await assertNotArchived('TREASURY_PAYMENT_METHOD', payment.methodId, { field: 'methodId' });
  const refund = document.type === 'CREDIT_NOTE';
  await assertMethodFor(payment.methodId, !refund);
  // The categories set for the payments of invoices (refunds of credit notes), else the usual one when it exists.
  const company = await invoiceCategories();
  const chosen = refund ? company.creditNoteCategoryIds : company.invoiceCategoryIds;
  const usual = chosen.length ? null : await usualPaymentCategory(refund);
  // Archived categories of the setting are left out (the payment is not refused for them).
  const categoryIds = usual ? [usual] : await activeCategories(chosen);
  // The entry and the payment status of the document written together: a failure leaves neither.
  await inTransaction(async () => {
    await createPaymentEntry({
      accountId: payment.accountId,
      date: parseDay(payment.date),
      label: fitName(`${refund ? 'Remboursement' : 'Règlement'} ${document.number} — `, document.client.name),
      amount: refund ? -payment.amount : payment.amount,
      categoryIds,
      methodId: payment.methodId,
      clientId: document.clientId,
      projectId: document.projectId,
      documentId: id,
      settled: payment.amount,
    });
    await syncPaymentStatus([id]);
  });
}
