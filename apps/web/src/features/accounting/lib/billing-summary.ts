import { monthOfDay, yearOfDay } from '../../../lib/dates';
import type { AccountingDocumentSummary, ImportedDocument } from '../api/documents';

/** Invoicing at a glance (`billingSummary`). */
export interface BillingSummary {
  /** Net revenue (credit notes deducted) of the month and of the year, imported documents included. */
  monthNet: number;
  yearNet: number;
  /** Quotes sent and waiting for an answer. */
  pendingQuotes: AccountingDocumentSummary[];
  pendingQuotesNet: number;
  drafts: number;
}

/**
 * Invoicing at a glance, from the Ordo documents (revenue, quotes waiting, drafts); the revenue counts the imported
 * invoices and credit notes too. Archived documents are left out. The money to cash in is the treasury's
 * (`receivablesOf`).
 * @param {AccountingDocumentSummary[]} documents Documents.
 * @param {string} today Today.
 * @param {ImportedDocument[]} [imported] Imported documents. Optional.
 * @returns {BillingSummary} Summary.
 */
export function billingSummary(documents: AccountingDocumentSummary[], today: string, imported: ImportedDocument[] = []): BillingSummary {
  const summary: BillingSummary = { monthNet: 0, yearNet: 0, pendingQuotes: [], pendingQuotesNet: 0, drafts: 0 };
  // Archived documents are left out (hidden from the day-to-day views).
  for (const document of documents) {
    if (document.archived) continue;
    if (document.status === 'DRAFT') {
      summary.drafts += 1;
      continue;
    }
    if (document.type === 'QUOTE') {
      if (document.trackingStatus?.category === 'SENT') {
        summary.pendingQuotes.push(document);
        summary.pendingQuotesNet += document.totalNet;
      }
      continue;
    }
    const sign = document.type === 'CREDIT_NOTE' ? -1 : 1;
    if (yearOfDay(document.issueDate) === yearOfDay(today)) summary.yearNet += sign * document.totalNet;
    if (monthOfDay(document.issueDate) === monthOfDay(today)) summary.monthNet += sign * document.totalNet;
  }
  // Imported invoices and credit notes are revenue of their date too (quotes are not).
  for (const document of imported) {
    if (document.type === 'QUOTE' || document.archived) continue;
    const sign = document.type === 'CREDIT_NOTE' ? -1 : 1;
    const date = document.issueDate;
    if (yearOfDay(date) === yearOfDay(today)) summary.yearNet += sign * document.totalNet;
    if (monthOfDay(date) === monthOfDay(today)) summary.monthNet += sign * document.totalNet;
  }
  // Oldest sent first: those to follow up.
  summary.pendingQuotes.sort((a, b) => (a.sentAt ?? a.issueDate).localeCompare(b.sentAt ?? b.issueDate));
  return summary;
}
