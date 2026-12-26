import { round2, roundNumber, type TableAggregate } from '@ordo/shared';
import { downloadCsv } from '../../../lib/download';
import { postTablePdf } from '../../../api/exports';
import type { PdfTableRow } from '../../../lib/pdf-table';
import { footerTotals, hasChosenTotal, TOTAL_LABELS, type FooterTotal } from './column-total';
import type { ShownColumn, TotalPart } from './data-table';
import { manualOrdered, viewItems, type Item, type ViewGroups } from './table-rows';
import type { DataView } from '../views/use-data-view';

/** Rows of a table as exported: its rows in their groups (a tree of groups as on screen), and the totals of its footer. */
export interface TableExport<R> {
  title: string;
  /** What is exported (view, date…). */
  subtitle: string;
  /** Columns shown, in their order; those without text are left out. */
  columns: readonly ShownColumn<R>[];
  /** Rows in their groups, in their order. */
  items: readonly Item<R>[];
  /** Every row exported: what the total of the table counts. */
  rows: readonly R[];
  /** Grouped by a column (else every row, without heading). */
  grouped: boolean;
  /** Totals chosen in the footer of the table, null for no footer: a total under each group and at the end. */
  footer: Record<string, TableAggregate> | null;
  /** A row counting in no total (a draft). Optional. Default = every row counts. */
  uncounted?: (row: R) => boolean;
}

/** A line of an export: a heading of a group, a row of data (with its group), or the totals of a group or of the table. */
export type ExportLine<R> =
  | { kind: 'group'; depth: number; label: string; count: number }
  | { kind: 'row'; depth: number; group: string | null; row: R }
  | { kind: 'total'; depth: number; group: string | null; totals: FooterTotal<R>[] };

/** Name of the total of the table, and of a group before its name (« Total — Courses »). */
const TOTAL_LABEL = 'Total';

/** Between a group and its sub-group in the name of a group of a tree (« Maison › Courses »). */
const PATH_SEPARATOR = ' › ';

/**
 * Exported columns: the shown ones with a text.
 * @param {TableExport<R>} table Table.
 * @returns {ShownColumn<R>[]} Columns.
 */
const exportedColumns = <R>(table: TableExport<R>) => table.columns.filter((column) => column.text);

/** How the table shows its rows, given by `DataTable` to the exports of its bar: their keys, their tree. */
export interface ExportRows<R> {
  getKey: (row: R) => string;
  /** Parent of a row, when the rows show as a tree. Optional. Default = flat. */
  parentKey?: (row: R) => string | null;
  /**
   * The order chosen by hand is the view's (`manualOrder`, without sort), as the table applies it: false when the
   * feature saves and gives the order of its rows itself (`onMoveRow` without `orderInView`). Optional. Default = true.
   */
  viewOrder?: boolean;
}

/**
 * What a table of saved views exports: its current view as on screen — rows kept, in the order chosen by hand without
 * sort (`manualOrder`, when the table orders its rows by it: `viewOrder`), in their groups (a tree of groups too), under their parent when the table shows a tree —,
 * columns shown, and the totals chosen in its footer.
 * @param {DataView<R>} view View.
 * @param {string} [subtitle] What is exported. Optional. Default = the name of the view.
 * @param {ExportRows<R>} [shownRows] Keys and tree of the rows, as the table shows them. Optional. Default = the keys of the view, flat.
 * @returns {TableExport<R>} Table.
 */
export function viewExport<R>(view: DataView<R>, subtitle?: string, shownRows?: ExportRows<R>): TableExport<R> {
  const places = new Map(view.rows.map((row, index) => [row, String(index)]));
  /**
   * Key of a row: the table's, else the view's, else its place among the rows (a row is once in them).
   * @param {R} row Row.
   * @returns {string} Key.
   */
  const keyOf = shownRows?.getKey ?? view.keyOf ?? ((row: R) => places.get(row) ?? '');
  const manual = view.sorting.length === 0 && (shownRows?.viewOrder ?? true);
  const rank = new Map((manual ? (view.config?.manualOrder ?? []) : []).map((key, index) => [key, index]));
  const groups: ViewGroups<R> = { rows: view.rows, groups: view.groups, groupColumn: view.groupColumn };
  return {
    title: view.title,
    subtitle: subtitle ?? view.views.current?.label ?? '',
    columns: view.shown,
    items: viewItems(groups, keyOf, shownRows?.parentKey, (rows) => manualOrdered(rows, rank, keyOf)),
    rows: view.rows,
    grouped: Boolean(view.groupColumn),
    footer: view.config?.footer ?? null,
    uncounted: view.uncounted,
  };
}

/**
 * Lines of an export, as the table shows them: each group heading, its rows (under their parent, by depth), its
 * sub-groups, then its totals (the deepest first, as the footers of the groups), once a total is chosen in the footer;
 * the totals of the table last. A group of a tree of groups is named by its path (« Maison › Courses »).
 * @param {TableExport<R>} table Table.
 * @returns {ExportLine<R>[]} Lines.
 */
export function exportLines<R>(table: TableExport<R>): ExportLine<R>[] {
  const columns = exportedColumns(table);
  const footer = table.footer ?? {};
  const totalled = hasChosenTotal(columns, table.footer);
  const lines: ExportLine<R>[] = [];
  /**
   * Puts the lines of items of a group (null: the table).
   * @param {readonly Item<R>[]} items Items.
   * @param {string | null} group Name of their group (its path).
   * @param {number} depth Their depth (groups above, parents above).
   * @returns {void}
   */
  const put = (items: readonly Item<R>[], group: string | null, depth: number) => {
    for (const item of items) {
      if (item.kind === 'row') {
        lines.push({ kind: 'row', depth, group, row: item.row });
        put(item.children, group, depth + 1);
        continue;
      }
      const path = group === null ? item.group.label : `${group}${PATH_SEPARATOR}${item.group.label}`;
      lines.push({ kind: 'group', depth, label: item.group.label, count: item.group.rows.length });
      put(item.children, path, depth + 1);
      if (totalled) lines.push({ kind: 'total', depth, group: path, totals: footerTotals(columns, item.group.rows, footer, table.uncounted) });
    }
  };
  put(table.items, null, 0);
  if (totalled) lines.push({ kind: 'total', depth: 0, group: null, totals: footerTotals(columns, table.rows, footer, table.uncounted) });
  return lines;
}

/**
 * Name of the line of totals of a group, or of the table.
 * @param {string | null} group Group (its path), null for the table.
 * @returns {string} « Total — Courses », « Total ».
 */
const totalName = (group: string | null): string => (group === null ? TOTAL_LABEL : `${TOTAL_LABEL} — ${group}`);

/**
 * What a line of a CSV must say of the total of a column for its number to be read: the calculation when it is not a
 * sum (« Moyenne : Durée »), the unit when it is not that of the cells (« Durée en h »); nothing for a plain sum.
 * @param {FooterTotal<R>} total Total under the column.
 * @returns {string | null} Note, null for none.
 */
function totalNote<R>({ column, chosen }: FooterTotal<R>): string | null {
  if (!chosen) return null;
  const unit = chosen !== 'count' ? column.exportTotal?.unit : undefined;
  if (chosen === 'sum' && !unit) return null;
  return `${chosen === 'sum' ? '' : `${TOTAL_LABELS[chosen]} : `}${column.label}${unit ? ` en ${unit}` : ''}`;
}

/**
 * Lines of the totals of a group (or of the table) in a CSV: one line when every total has one part (named by the names
 * of its parts, a currency: « Total (USD) »); else one line per
 * kind of part (a currency, money in, money out), named after it, those of one part on a line of their own, first.
 * Each cell a number (`exportTotal` of its column; money rounded to the cent, any other number to 5 decimals), empty without total; the name of a line
 * says the calculations other than a sum and the units other than those of the cells of the totals it holds
 * (« Total — Courses (Moyenne : Durée en h) »).
 * @param {string} label Name of the lines (« Total — Courses »).
 * @param {readonly FooterTotal<R>[]} totals Totals under the columns.
 * @returns {(string | number | null)[][]} Lines, their name first.
 */
export function csvTotalLines<R>(label: string, totals: readonly FooterTotal<R>[]): (string | number | null)[][] {
  const parts = totals.map(({ chosen, total }) => (chosen && total ? total.values : []));
  /**
   * Number of a cell: money rounded to the cent, any other number to 5 decimals; null for none.
   * @param {TotalPart | undefined} part Part of a total.
   * @returns {number | null} Number.
   */
  const number = (part: TotalPart | undefined) => (part === undefined ? null : part.money ? round2(part.value) : roundNumber(part.value));
  /**
   * A line: its name (the part it holds, the notes of its totals), then its numbers.
   * @param {string | null} part Name of the part it holds, null for none.
   * @param {(number | null)[]} cells Numbers.
   * @returns {(string | number | null)[]} Line.
   */
  const line = (part: string | null, cells: (number | null)[]): (string | number | null)[] => {
    const notes = [part, ...totals.map((total, index) => (cells[index] === null ? null : totalNote(total)))].filter((note): note is string => note !== null);
    return [notes.length ? `${label} (${notes.join(' ; ')})` : label, ...cells];
  };
  if (parts.every((own) => own.length <= 1)) {
    // A total of one part keeps its name (its currency): « Total (USD) ».
    const names = [...new Set(parts.flatMap((own) => (own[0]?.label === undefined ? [] : [own[0].label])))];
    return [line(names.length ? names.join(' ; ') : null, parts.map((own) => number(own[0])))];
  }
  const single = parts.some((own) => own.length === 1 && own[0].label === undefined);
  const named = [...new Set(parts.flatMap((own) => own.flatMap((part) => (part.label === undefined ? [] : [part.label]))))];
  return [
    ...(single ? [line(null, parts.map((own) => number(own.length === 1 && own[0].label === undefined ? own[0] : undefined)))] : []),
    ...named.map((name) => line(name, parts.map((own) => number(own.find((part) => part.label === name))))),
  ];
}

/**
 * Downloads a table as CSV, for spreadsheets set in French: semicolons, UTF-8 with BOM, one line per row (with its
 * group when grouped), and with a footer the totals under each group (« Total — Courses ») and of the table
 * (« Total »), as numbers, named in the first column (« Groupe » when grouped, else « Total »).
 * @param {TableExport<R>} table Table.
 * @returns {void}
 */
export function downloadTableCsv<R>(table: TableExport<R>): void {
  downloadCsv(tableCsv(table), table.title);
}

/**
 * Lines of the CSV of a table (see `downloadTableCsv`), the header first.
 * @param {TableExport<R>} table Table.
 * @returns {(string | number | null)[][]} Lines.
 */
export function tableCsv<R>(table: TableExport<R>): (string | number | null)[][] {
  const columns = exportedColumns(table);
  const lines = exportLines(table);
  const totalled = lines.some((line) => line.kind === 'total');
  const lead = table.grouped ? 'Groupe' : totalled ? TOTAL_LABEL : null;
  const header = [...(lead ? [lead] : []), ...columns.map((column) => column.label)];
  return [
    header,
    ...lines.flatMap((line): (string | number | null)[][] => {
      if (line.kind === 'group') return [];
      if (line.kind === 'row') return [[...(lead ? [line.group ?? ''] : []), ...columns.map((column) => column.text!(line.row))]];
      return csvTotalLines(totalName(line.group), line.totals);
    }),
  ];
}

/**
 * Cells of a line of totals in the PDF, as the footer shows them (« Somme 1 200,00 € », its parts one under the other),
 * the first one starting with the name of the line (« Total — Courses »).
 * @param {string | null} group Group (its path), null for the table.
 * @param {readonly FooterTotal<R>[]} totals Totals under the columns.
 * @returns {string[]} Cells.
 */
function pdfTotalCells<R>(group: string | null, totals: readonly FooterTotal<R>[]): string[] {
  const cells = totals.map(({ chosen, total }) => (chosen && total ? `${TOTAL_LABELS[chosen]} ${total.parts.join('\n')}` : ''));
  if (cells.length) cells[0] = cells[0] ? `${totalName(group)}\n${cells[0]}` : totalName(group);
  return cells;
}

/**
 * Rows of the PDF of a table: its group headings (with their number of rows), its rows and its totals, each indented
 * by its depth, the totals as on screen.
 * @param {TableExport<R>} table Table.
 * @returns {PdfTableRow[]} Rows.
 */
export function tablePdfRows<R>(table: TableExport<R>): PdfTableRow[] {
  const columns = exportedColumns(table);
  return exportLines(table).map((line): PdfTableRow => {
    if (line.kind === 'group') return { kind: 'group', depth: line.depth, cells: [`${line.label} (${line.count})`] };
    if (line.kind === 'row') return { kind: 'row', depth: line.depth, cells: columns.map((column) => column.text!(line.row)) };
    return { kind: 'total', depth: line.depth, cells: pdfTotalCells(line.group, line.totals) };
  });
}

/**
 * Downloads a table as PDF (built by the API): its group headings, its rows, its totals, the amounts aligned to the right.
 * @param {TableExport<R>} table Table.
 * @returns {Promise<void>}
 */
export async function downloadTablePdf<R>(table: TableExport<R>): Promise<void> {
  const columns = exportedColumns(table);
  await postTablePdf({ title: table.title, subtitle: table.subtitle, columns: columns.map((column) => column.label), rows: tablePdfRows(table), align: columns.map((column) => (column.numeric ? 'right' : 'left')) });
}
