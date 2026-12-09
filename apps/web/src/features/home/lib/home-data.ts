import { monthOfDay, yearOfDay } from '../../../lib/dates';
import { addDays } from '@ordo/shared';
import type { AccountingDocumentSummary, ImportedDocument } from '../../accounting/api/documents';
import * as fmt from '../../../lib/format';
import type { ViewRows } from '../../../components/data-table/table/table-engine';

/**
 * A day relative to today: « Aujourd’hui », « Demain », « Hier » or « lun. 9 nov. ».
 * @param {string} date YYYY-MM-DD.
 * @param {string} today Today.
 * @returns {string} Label.
 */
export function dayLabel(date: string, today: string): string {
  if (date === today) return 'Aujourd’hui';
  if (date === addDays(today, 1)) return 'Demain';
  if (date === addDays(today, -1)) return 'Hier';
  return fmt.weekday(date);
}

/** Name of the balance of the projection 30 days from today (`balanceIn30Days`). */
// eslint-disable-next-line no-restricted-syntax -- the name itself.
export const IN_30_DAYS = 'Dans 30 jours';

/**
 * Point of the treasury projection 30 days from today (the last one by then), shown on the home page.
 * @param {readonly T[]} series Projected balances, by day, from today.
 * @param {string} today Today.
 * @returns {T | undefined} Point, none without a projection by then.
 */
export function balanceIn30Days<T extends { date: string }>(series: readonly T[], today: string): T | undefined {
  const in30 = addDays(today, 30);
  return [...series].reverse().find((point) => point.date <= in30);
}

export interface BillingSummary {
  /** Still due on the final invoices. */
  receivable: number;
  /** Of which past the due date. */
  overdue: number;
  overdueCount: number;
  /** Net revenue (credit notes deducted) of the month and of the year, imported documents included. */
  monthNet: number;
  yearNet: number;
  /** Quotes sent and waiting for an answer. */
  pendingQuotes: AccountingDocumentSummary[];
  pendingQuotesNet: number;
  drafts: number;
}

/**
 * Invoicing at a glance, from the Ordo documents; the revenue counts the imported invoices and credit notes too.
 * Archived documents are left out.
 * @param {AccountingDocumentSummary[]} documents Documents.
 * @param {string} today Today.
 * @param {ImportedDocument[]} [imported] Imported documents. Optional.
 * @returns {BillingSummary} Summary.
 */
export function billingSummary(documents: AccountingDocumentSummary[], today: string, imported: ImportedDocument[] = []): BillingSummary {
  const summary: BillingSummary = { receivable: 0, overdue: 0, overdueCount: 0, monthNet: 0, yearNet: 0, pendingQuotes: [], pendingQuotesNet: 0, drafts: 0 };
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
    if (sign > 0 && (document.balance ?? 0) > 0) {
      summary.receivable += document.balance ?? 0;
      if (document.overdue) {
        summary.overdue += document.balance ?? 0;
        summary.overdueCount += 1;
      }
    }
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

/**
 * Note of a card showing the default view of a page: its name, or that the page has none yet (the card then shows what
 * it shows without it).
 * @param {{ label: string } | null} view Default view of the page.
 * @param {string} page Name of the page.
 * @param {string} fallback What the card shows without view.
 * @returns {string} Note.
 */
export const viewNote = (view: { label: string } | null, page: string, fallback: string): string =>
  view ? `Vue « ${view.label} » de la page « ${page} ».` : `Aucune vue enregistrée sur la page « ${page} » : ${fallback}.`;

/** Row of a table shown in a home card, with its group. */
export interface ViewItem<T> {
  /** Key of the row in its group (a row of several groups is in each). */
  key: string;
  /** Key of its group ('' when not grouped). */
  group: string;
  row: T;
}

/**
 * Rows of a view of a table as the items of a home list, under the titles of their groups when the view groups them.
 * @param {ViewRows<T>} view Rows of the view (`useViewRows`).
 * @param {(row: T) => string} keyOf Key of a row.
 * @returns {{ items: ViewItem<T>[], group?: { key: Function, title: Function } }} Props of `HomeList` (its items and groups).
 */
export function viewList<T>({ groups, groupColumn }: ViewRows<T>, keyOf: (row: T) => string): { items: ViewItem<T>[]; group?: { key: (item: ViewItem<T>) => string; title: (key: string) => string } } {
  const labels = new Map(groups.map((group) => [group.key, group.label]));
  const items = groups.flatMap((group) => group.rows.map((row) => ({ key: `${group.key}/${keyOf(row)}`, group: group.key, row })));
  return { items, group: groupColumn ? { key: (item) => item.group, title: (key) => labels.get(key) ?? key } : undefined };
}
