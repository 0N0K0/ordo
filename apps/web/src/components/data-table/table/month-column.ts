import { periodName } from '../../../lib/periods';
import { parisDay, monthOfDay } from '../../../lib/dates';
import { collator } from '../../../lib/text';
import type { ColumnChoice, DataColumn } from './data-table';

/**
 * Month (YYYY-MM) of a day or an instant: an instant in Paris time (not UTC: the 1st at midnight stays in its month).
 * @param {string | null | undefined} value Day (YYYY-MM-DD) or instant (ISO date-time).
 * @returns {string | null} Month, or null without a value.
 */
function monthOfValue(value: string | null | undefined): string | null {
  if (!value) return null;
  return monthOfDay(parisDay(value));
}

/**
 * Name of a month in a table (its cells, the choices of its filter): « Novembre 2026 ».
 * @param {string} month YYYY-MM.
 * @returns {string} Name.
 */
export const monthText = (month: string): string => periodName('month', month);

/**
 * « Mois » column of a table, hidden by default: sorted and grouped by month, shown « Novembre 2026 » (its own cell, in
 * every table), centred;
 * filtered by month (`month` filter: the current, previous, next month, those past or to come, or some months of the
 * rows chosen, `withMonthChoices`).
 * @param {string} id Column id.
 * @param {string} label Column label (« Mois », « Mois d’échéance »…).
 * @param {(row: R) => string | null | undefined} date Day or instant of a row.
 * @param {number} [size] Width. Optional. Default = 150.
 * @returns {DataColumn<R>} Column.
 */
export function monthColumn<R>(id: string, label: string, date: (row: R) => string | null | undefined, size = 150): DataColumn<R> {
  /**
   * Name of the month of a row, empty without date.
   * @param {R} row Row.
   * @returns {string} « Novembre 2026 », or ''.
   */
  const text = (row: R) => {
    const month = monthOfValue(date(row));
    return month ? monthText(month) : '';
  };
  return {
    id,
    label,
    size,
    hiddenByDefault: true,
    // A date: centred.
    // eslint-disable-next-line no-restricted-syntax -- the kind of the month columns.
    align: 'center',
    sortValue: (row) => monthOfValue(date(row)),
    text,
    // Its cell in every table: its text.
    cell: text,
    filter: { kind: 'month', value: (row) => monthOfValue(date(row)) },
    groupable: true,
  };
}

/**
 * Choices of months of a filter, in date order: the months given (those of the rows, those already in the filter).
 * @param {Iterable<string | null>} months Months (YYYY-MM), repeated or empty ones left out.
 * @returns {ColumnChoice[]} Choices, « Novembre 2026 ».
 */
export function monthChoices(months: Iterable<string | null>): ColumnChoice[] {
  const distinct = [...new Set([...months].filter((month): month is string => Boolean(month)))];
  return distinct.sort(collator.compare).map((month) => ({ value: month, label: monthText(month) }));
}

/**
 * Columns of a table whose month filters offer the months of its rows (a filter on a month chooses among them).
 * @param {readonly DataColumn<R>[]} columns Columns.
 * @param {readonly R[]} rows Rows of the table (all of them, before its search and filter).
 * @returns {DataColumn<R>[]} Columns (the same ones when none is filtered by month).
 */
export function withMonthChoices<R>(columns: readonly DataColumn<R>[], rows: readonly R[]): DataColumn<R>[] {
  return columns.map((column) => {
    const filter = column.filter;
    if (!filter || filter.kind !== 'month') return column;
    return { ...column, filter: { ...filter, options: monthChoices(rows.map(filter.value)) } };
  });
}
