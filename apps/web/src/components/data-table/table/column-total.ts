import { aggregateValues, type TableAggregate } from '@ordo/shared';
import * as fmt from '../../../lib/format';
import type { DataColumn, ShownColumn, TotalPart } from './data-table';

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
 * Totals of an amount column currency by currency, each written in its own and named by its code: euros first, then
 * the others by their code; a currency without number left out.
 * @param {DataColumn<R>} column Column (with its `currency`).
 * @param {readonly R[]} rows Rows.
 * @param {readonly (number | string | null)[]} values Their values.
 * @param {Exclude<TableAggregate, 'count'>} chosen Total chosen.
 * @returns {TotalPart[]} « 1 200,00 € » (EUR), « 300,00 $ » (USD), none without number.
 */
function currencyTotals<R>(column: DataColumn<R> & { currency: (row: R) => string }, rows: readonly R[], values: readonly (number | string | null)[], chosen: Exclude<TableAggregate, 'count'>): TotalPart[] {
  const byCurrency = new Map<string, (number | string | null)[]>();
  rows.forEach((row, index) => {
    const currency = column.currency(row);
    byCurrency.set(currency, [...(byCurrency.get(currency) ?? []), values[index]]);
  });
  return [...byCurrency]
    .sort(([a], [b]) => (a === EURO ? -1 : b === EURO ? 1 : a.localeCompare(b)))
    .flatMap(([currency, own]) => {
      const total = aggregateValues(chosen, own);
      return total === null ? [] : [{ value: total, text: fmt.money(total, currency), label: currency }];
    });
}

/** Total of a column: whether it has numbers, its parts (shown one under the other), and them on one line. */
export interface ColumnTotal {
  numeric: boolean;
  /** Parts of the total (one per currency, money in and money out…), in their order; none without value. */
  values: readonly TotalPart[];
  /** Their texts, in their order; « — » alone for none. */
  parts: readonly string[];
  /** The parts on one line, separated by « · ». */
  text: string;
}

/**
 * Total of a column from its parts: « — » alone without any.
 * @param {boolean} numeric The column has numbers.
 * @param {readonly TotalPart[]} values Parts.
 * @returns {ColumnTotal} Total.
 */
const totalOf = (numeric: boolean, values: readonly TotalPart[]): ColumnTotal => {
  const parts = values.length ? values.map((part) => part.text) : [NO_TOTAL];
  return { numeric, values, parts, text: parts.join(' · ') };
};

/**
 * Total of a column over rows, as its cells write their values: a count (of the values its cells show) without decimals;
 * a sum, an average, a median of its total values (`totalValue`, else the values shown), « — » without number; a sum
 * written by the column itself in parts (`sumParts`: money in and money out apart); an amount column with a `currency`,
 * one total per currency (each in its own); else its `formatTotal`, else an amount in euros when its cells show euros,
 * else a number with up to 5 decimals. Each part keeps its number (the total, or its `exportTotal`: what an export
 * writes), marked `money` when its cells show money (exported to the cent; any other number to 5 decimals). The one
 * total of the footers of the tables and of their groups, shown and exported.
 * @param {DataColumn<R>} column Column.
 * @param {readonly R[]} rows Rows.
 * @param {TableAggregate | undefined} chosen Total chosen.
 * @returns {ColumnTotal} Whether the column has numbers, and the total: its parts (none for none), written (« — » for none).
 */
export function columnTotal<R>(column: DataColumn<R>, rows: readonly R[], chosen: TableAggregate | undefined): ColumnTotal {
  const shown = shownValues(column, rows);
  // Numbers as the cells show them: « Somme » stays offered on rows its total values leave out (quotes).
  const numeric = shown.some((value) => typeof value === 'number');
  if (!chosen) return totalOf(numeric, []);
  // Amounts (their cells show money) stay to the cent; other numbers keep up to 5 decimals.
  const money = Boolean(column.currency) || rows.some((row) => column.text?.(row).includes('€'));
  /**
   * Total of the column from its parts, each marked as money or not (what its export rounds to).
   * @param {readonly TotalPart[]} parts Parts.
   * @returns {ColumnTotal} Total.
   */
  const marked = (parts: readonly TotalPart[]): ColumnTotal => totalOf(numeric, money ? parts.map((part) => ({ ...part, money })) : parts);
  if (chosen === 'count') {
    const count = aggregateValues('count', shown) ?? 0;
    return totalOf(numeric, [{ value: count, text: fmt.number(count, 0) }]);
  }
  if (chosen === 'sum' && column.sumParts) return marked(column.sumParts(rows));
  const values = totalValues(column, rows);
  const { currency } = column;
  if (currency) return marked(currencyTotals({ ...column, currency }, rows, values, chosen));
  const total = aggregateValues(chosen, values);
  if (total === null) return totalOf(numeric, []);
  const value = column.exportTotal ? column.exportTotal.number(total) : total;
  if (column.formatTotal) return marked([{ value, text: column.formatTotal(total) }]);
  // Amounts as money, by default; other numbers with up to 5 decimals, as their cells.
  return marked([{ value, text: money ? fmt.money(total) : fmt.number(total) }]);
}

/** Names of the totals offered under a column. */
export const TOTAL_LABELS: Record<TableAggregate, string> = { count: 'Compte', sum: 'Somme', avg: 'Moyenne', median: 'Médiane' };

/** Total under a column: its column, the total chosen, and the total over the rows (null: nothing under it). */
export interface FooterTotal<R> {
  column: ShownColumn<R>;
  chosen: TableAggregate | undefined;
  total: ColumnTotal | null;
}

/**
 * Totals under the columns of a footer, each computed once: none under a column without values (selection,
 * handles…) or whose values do not add up (`noTotal`). Those of the footers of a table and of its groups, shown and
 * exported.
 * @param {readonly ShownColumn<R>[]} shown Columns.
 * @param {readonly R[]} rows Rows of the footer.
 * @param {Record<string, TableAggregate>} totals Totals chosen.
 * @param {(row: R) => boolean} [uncounted] A row counting in no total (a draft): left out. Optional. Default = every row counts.
 * @returns {FooterTotal<R>[]} Totals, in the order of the columns.
 */
export function footerTotals<R>(shown: readonly ShownColumn<R>[], all: readonly R[], totals: Record<string, TableAggregate>, uncounted?: (row: R) => boolean): FooterTotal<R>[] {
  const rows = uncounted ? all.filter((row) => !uncounted(row)) : all;
  return shown.map((column) => {
    const chosen = totals[column.id];
    return { column, chosen, total: (!column.sortValue && !column.text) || column.noTotal ? null : columnTotal(column, rows, chosen) };
  });
}

/**
 * Whether a footer has a total chosen under one of these columns (one that adds up): what gives each group its footer.
 * @param {readonly ShownColumn<R>[]} shown Columns.
 * @param {Record<string, TableAggregate> | null} footer Totals chosen in the footer, null for no footer.
 * @returns {boolean} A total is chosen.
 */
export const hasChosenTotal = <R>(shown: readonly ShownColumn<R>[], footer: Record<string, TableAggregate> | null): boolean =>
  footer !== null && shown.some((column) => footer[column.id] && !column.noTotal);
