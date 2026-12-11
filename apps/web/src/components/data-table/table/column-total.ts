import { aggregateValues, type TableAggregate } from '@ordo/shared';
import * as fmt from '../../../lib/format';
import type { DataColumn } from './data-table';

/** Total of a column without value to total. */
export const NO_TOTAL = '—';

/** Currency of the app, written first among several. */
const EURO = 'EUR';

/**
 * Values of a column as its cells show them: its sort values, else its texts (what a count counts).
 * @param {DataColumn<R>} column Column.
 * @param {readonly R[]} rows Rows.
 * @returns {(number | string | null)[]} Values.
 */
function shownValues<R>(column: DataColumn<R>, rows: readonly R[]): (number | string | null)[] {
  return rows.map((row) => column.sortValue?.(row) ?? column.text?.(row) ?? null);
}

/**
 * Values a column adds to its sum, average and median: its total values, else the values its cells show.
 * @param {DataColumn<R>} column Column.
 * @param {readonly R[]} rows Rows.
 * @returns {(number | string | null)[]} Values.
 */
function totalValues<R>(column: DataColumn<R>, rows: readonly R[]): (number | string | null)[] {
  const { totalValue } = column;
  return totalValue ? rows.map((row) => totalValue(row)) : shownValues(column, rows);
}

/**
 * Totals of an amount column currency by currency, each written in its own: euros first, then the others by their
 * code; a currency without number left out.
 * @param {DataColumn<R>} column Column (with its `currency`).
 * @param {readonly R[]} rows Rows.
 * @param {readonly (number | string | null)[]} values Their values.
 * @param {Exclude<TableAggregate, 'count'>} chosen Total chosen.
 * @returns {string[]} « 1 200,00 € », « 300,00 $ », none without number.
 */
function currencyTotals<R>(column: DataColumn<R> & { currency: (row: R) => string }, rows: readonly R[], values: readonly (number | string | null)[], chosen: Exclude<TableAggregate, 'count'>): string[] {
  const byCurrency = new Map<string, (number | string | null)[]>();
  rows.forEach((row, index) => {
    const currency = column.currency(row);
    byCurrency.set(currency, [...(byCurrency.get(currency) ?? []), values[index]]);
  });
  return [...byCurrency]
    .sort(([a], [b]) => (a === EURO ? -1 : b === EURO ? 1 : a.localeCompare(b)))
    .flatMap(([currency, own]) => {
      const total = aggregateValues(chosen, own);
      return total === null ? [] : [fmt.money(total, currency)];
    });
}

/** Total of a column: whether it has numbers, its parts (shown one under the other), and them on one line. */
export interface ColumnTotal {
  numeric: boolean;
  /** Parts of the total (one per currency, money in and money out…), in their order; « — » alone for none. */
  parts: readonly string[];
  /** The parts on one line, separated by « · ». */
  text: string;
}

/**
 * Total of a column from its parts: « — » alone without any.
 * @param {boolean} numeric The column has numbers.
 * @param {readonly string[]} parts Parts.
 * @returns {ColumnTotal} Total.
 */
const totalOf = (numeric: boolean, parts: readonly string[]): ColumnTotal => {
  const kept = parts.length ? parts : [NO_TOTAL];
  return { numeric, parts: kept, text: kept.join(' · ') };
};

/**
 * Total of a column over rows, as its cells write their values: a count (of the values its cells show) without decimals;
 * a sum, an average, a median of its total values (`totalValue`, else the values shown), « — » without number; a sum
 * written by the column itself in parts (`sumParts`: money in and money out apart); an amount column with a `currency`,
 * one total per currency (each in its own); else its `formatTotal`, else an amount in euros when its cells show euros,
 * else a number with 2 decimals. The one total of the footers of the tables and of their groups.
 * @param {DataColumn<R>} column Column.
 * @param {readonly R[]} rows Rows.
 * @param {TableAggregate | undefined} chosen Total chosen.
 * @returns {ColumnTotal} Whether the column has numbers, and the total written (« — » for none).
 */
export function columnTotal<R>(column: DataColumn<R>, rows: readonly R[], chosen: TableAggregate | undefined): ColumnTotal {
  const shown = shownValues(column, rows);
  // Numbers as the cells show them: « Somme » stays offered on rows its total values leave out (quotes).
  const numeric = shown.some((value) => typeof value === 'number');
  if (!chosen) return totalOf(numeric, []);
  if (chosen === 'count') return totalOf(numeric, [fmt.number(aggregateValues('count', shown) ?? 0, 0)]);
  if (chosen === 'sum' && column.sumParts) return totalOf(numeric, column.sumParts(rows));
  const values = totalValues(column, rows);
  const { currency } = column;
  if (currency) return totalOf(numeric, currencyTotals({ ...column, currency }, rows, values, chosen));
  const total = aggregateValues(chosen, values);
  if (total === null) return totalOf(numeric, []);
  if (column.formatTotal) return totalOf(numeric, [column.formatTotal(total)]);
  // Amounts (their cells show euros) as money, by default.
  const money = rows.some((row) => column.text?.(row).includes('€'));
  return totalOf(numeric, [money ? fmt.money(total) : fmt.number(total, 2)]);
}
