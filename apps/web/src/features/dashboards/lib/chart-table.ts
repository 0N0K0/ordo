import { type ChartConfig, isTimeDimension, PERCENT_MEASURES, round2, sumOf } from '@ordo/shared';
import { DIMENSION_LABELS, MONEY_MEASURES, type ChartData } from './aggregate';
import { downloadCsv } from '../../../lib/download';
import type { PdfTable } from '../../../lib/pdf-table';
import * as fmt from '../../../lib/format';

/** Data of a chart as a table: one row per value of the axis, one column per series. */
export interface ChartTable {
  columns: string[];
  /** Raw values: the axis label, then numbers (null: none). */
  rows: (string | number | null)[][];
  /** Columns in percent (ratios). */
  percent: boolean[];
  /** Total row (sums), when they make sense. */
  total: (number | null)[] | null;
  /** Amounts in euros. */
  money: boolean;
}

/**
 * Table of the data of a chart: the axis then each series (data sets and comparisons), or the slices of a
 * donut; a total row when sums mean something (not running totals, balances nor percents).
 * @param {ChartData} data Chart data.
 * @param {ChartConfig} config Configuration.
 * @returns {ChartTable} Table.
 */
export function chartTable(data: ChartData, config: ChartConfig): ChartTable {
  const axis = config.type === 'burndown' ? 'Jour' : isTimeDimension(config.dimension) ? 'Période' : DIMENSION_LABELS[config.dimension];
  const money = !data.mixed && MONEY_MEASURES.includes(config.measure);
  // A share of a single chart (the budget used) is a percent: no total.
  const share = !data.mixed && PERCENT_MEASURES.includes(config.measure);
  const summable = config.type !== 'burndown' && !config.cumulative && config.measure !== 'balance' && !share;
  if (config.type === 'donut') {
    const rows = data.slices.map((slice) => [slice.name, slice.value]);
    return { columns: [axis, 'Valeur'], rows, percent: [false, false], total: summable ? [null, sumOf(data.slices, (slice) => slice.value)] : null, money };
  }
  const percent = [false, ...data.series.map((serie) => share || serie.yAxisId === 'right')];
  const rows = data.rows.map((row) => [String(row.x), ...data.series.map((serie) => (typeof row[serie.name] === 'number' ? (row[serie.name] as number) : null))]);
  const total = summable ? [null, ...data.series.map((_, index) => (percent[index + 1] ? null : round2(sumOf(rows, (row) => (row[index + 1] as number | null) ?? 0))))] : null;
  return { columns: [axis, ...data.series.map((serie) => serie.name)], rows, percent, total, money };
}

/**
 * Downloads the data of a chart as CSV, for spreadsheets set in French: semicolons, decimal commas, UTF-8 with
 * BOM, raw numbers (no currency nor percent sign).
 * @param {ChartTable} table Table.
 * @param {string} title File title.
 * @returns {void}
 */
export function downloadChartCsv(table: ChartTable, title: string): void {
  // Raw numbers: the unit of the percents is in their header.
  const lines: (string | number | null)[][] = [table.columns.map((column, index) => (table.percent[index] ? `${column} (%)` : column)), ...table.rows];
  if (table.total) lines.push(['Total', ...table.total.slice(1)]);
  downloadCsv(lines, title);
}

/**
 * Data of a chart as a PDF table (built by the API): amounts in euros, ratios in percent.
 * @param {ChartTable} table Table.
 * @param {string} title Title.
 * @param {string} subtitle Subtitle (what the chart shows).
 * @returns {PdfTable} Table of the PDF.
 */
export function chartPdfTable(table: ChartTable, title: string, subtitle: string): PdfTable {
  const format = (value: string | number | null, index: number) =>
    value === null ? '' : typeof value === 'string' ? value : table.percent[index] ? `${fmt.number(value, 2)} %` : table.money ? fmt.money(value) : fmt.number(value);
  const rows = table.rows.map((row) => ({ kind: 'row' as const, depth: 0, cells: row.map(format) }));
  if (table.total) rows.push({ kind: 'row', depth: 0, cells: ['Total', ...table.total.slice(1).map((value, index) => format(value, index + 1))] });
  return { title, subtitle, columns: table.columns, rows, align: table.columns.map((_, index) => (index === 0 ? 'left' : 'right')) };
}
