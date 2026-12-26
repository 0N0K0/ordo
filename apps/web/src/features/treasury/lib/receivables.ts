import { addDays, calendarEnd, calendarStart, sumOf, type CalendarScale } from '@ordo/shared';
import type { ProjectionItem } from '../api';

/** What is still to cash in among the expected movements of the treasury projection. */
export interface Receivables {
  /** Validated invoices not paid yet (of Ordo and imported): their amount still due. */
  receivable: number;
  /** Expected money in whose due date is passed (a forecast and the debit of a card left out). */
  late: ProjectionItem[];
  /** Sum of the late ones. */
  lateTotal: number;
}

/**
 * Money to cash in among the expected movements: invoices validated and not paid (« À encaisser »), and the late
 * ones, invoices or recurring invoices whose due date is passed (« En retard »).
 * @param {readonly ProjectionItem[]} items Expected movements of the projection.
 * @returns {Receivables} Amounts.
 */
export function receivablesOf(items: readonly ProjectionItem[]): Receivables {
  const late = items.filter((item) => item.overdue && item.amount > 0 && item.kind !== 'FORECAST' && item.kind !== 'CARD_DEBIT');
  return {
    receivable: sumOf(
      items.filter((item) => item.amount > 0 && (item.kind === 'INVOICE' || item.kind === 'IMPORTED')),
      (item) => item.amount,
    ),
    late,
    lateTotal: sumOf(late, (item) => item.amount),
  };
}

/**
 * Period the treasury projection is asked over for a period shown (a month, quarter or calendar year): from its first
 * day, until its last day or a year ahead, whichever is later (the expected movements always reach a year ahead).
 * @param {CalendarScale} scale Length of the period.
 * @param {string} first First day of the period.
 * @param {string} today Today in Paris.
 * @returns {{ from: string, last: string, until: string }} First day, last day shown, last day asked.
 */
export function projectionPeriod(scale: CalendarScale, first: string, today: string): { from: string; last: string; until: string } {
  const last = calendarEnd(scale, first);
  const yearAhead = addDays(today, 365);
  return { from: first, last, until: last > yearAhead ? last : yearAhead };
}

/**
 * Period of the projection by default: the current month (the treasury page as it opens).
 * @param {string} today Today in Paris.
 * @returns {{ from: string, last: string, until: string }} Period.
 */
export const defaultProjectionPeriod = (today: string) => projectionPeriod('month', calendarStart('month', today), today);
