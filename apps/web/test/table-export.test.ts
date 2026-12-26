import { ACCOUNTING_DOCUMENT_TYPES, type TableAggregate } from '@ordo/shared';
import { describe, expect, it, vi } from 'vitest';
import { shownColumns, type DataColumn, type ShownColumn } from '../src/components/data-table/table/data-table';
import { csvTotalLines, exportLines, tableCsv, tablePdfRows, viewExport, type TableExport } from '../src/components/data-table/table/table-export';
import type { DataView } from '../src/components/data-table/views/use-data-view';
import { groupRows } from '../src/components/data-table/table/table-engine';
import { viewItems } from '../src/components/data-table/table/table-rows';
import { startViewConfig, type FooterColumn, type StartFooter } from '../src/components/data-table/views/start-footers';
import { inOutSum } from '../src/components/money/money-totals';
import { relationWords } from '../src/components/people/people-options';
import { BILLING_COLUMNS, OVERDUE_COLUMNS, RECURRING_COLUMNS } from '../src/features/accounting/components/accounting-columns';
import { documentColumns } from '../src/features/accounting/hooks/use-document-columns';
import { documentsTableKey } from '../src/features/accounting/lib/labels';
import { DOCUMENTS_START_FOOTER, OVERDUE_INVOICES_START_FOOTER, RECURRING_INVOICES_START_FOOTER, TIME_BILLING_START_FOOTER } from '../src/features/accounting/lib/start-footers';
import { orderColumns } from '../src/features/shopping/hooks/use-order-columns';
import { listColumns } from '../src/features/shopping/hooks/use-shopping-columns';
import { ORDERS_START_FOOTER, SHOPPING_LISTS_START_FOOTER } from '../src/features/shopping/lib/start-footers';
import { stockColumns, type StockColumnsEnv } from '../src/features/stock/hooks/use-stock-columns';
import { STOCK_START_FOOTER } from '../src/features/stock/lib/start-footers';
import { timeColumns } from '../src/features/time/hooks/use-time-columns';
import { TIME_LOG_START_FOOTER } from '../src/features/time/lib/start-footers';
import { budgetColumns } from '../src/features/treasury/hooks/use-budget-columns';
import type { EntryEnv } from '../src/features/treasury/hooks/use-entry-env';
import { AMOUNT_START_FOOTER, BUDGET_OUTSIDE_START_FOOTER, BUDGET_REPORT_START_FOOTER, LOANS_START_FOOTER } from '../src/features/treasury/lib/start-footers';
import { entryColumns, forecastColumns, lineColumns, loanColumns } from '../src/features/treasury/lib/treasury-columns';
import * as fmt from '../src/lib/format';

vi.mock('../src/features/workspaces/api', () => ({ useActiveWorkspace: () => ({}) }));

/** What the treasury columns read: nothing needed by their ids. */
const ENV: EntryEnv = {
  settings: undefined,
  accounts: [],
  paths: new Map(),
  payers: [],
  payerNames: new Map(),
  projects: [],
  projectLabels: new Map(),
  documents: [],
  names: new Map(),
  archived: new Set(),
};

/** What the stock columns read: nothing needed by their ids. */
const STOCK_ENV = { locations: [], categories: [], units: [], people: { members: new Map(), relations: new Map(), options: [], archived: new Set() }, today: '2026-12-11', comments: new Map() } as unknown as StockColumnsEnv;

const DOCUMENT_COLUMNS = documentColumns({ rows: [], projectLabels: new Map(), projects: [] });
const BUDGETS = budgetColumns(undefined, new Map());

describe('start footers: the « Somme » new views of each table start with, under the columns they show', () => {
  // Each table: its start footer, its columns (built as the table builds them), the footer of its first view.
  it.each([
    ...ACCOUNTING_DOCUMENT_TYPES.map((type) => [documentsTableKey(type), DOCUMENTS_START_FOOTER, DOCUMENT_COLUMNS, { net: 'sum', gross: 'sum' }] as const),
    ['documents-to-send', DOCUMENTS_START_FOOTER, DOCUMENT_COLUMNS, { net: 'sum', gross: 'sum' }],
    ['project-documents', DOCUMENTS_START_FOOTER, DOCUMENT_COLUMNS, { net: 'sum', gross: 'sum' }],
    ['overdue-invoices', OVERDUE_INVOICES_START_FOOTER, OVERDUE_COLUMNS, { balance: 'sum' }],
    ['recurring-invoices', RECURRING_INVOICES_START_FOOTER, RECURRING_COLUMNS, { amount: 'sum' }],
    ['time-billing', TIME_BILLING_START_FOOTER, BILLING_COLUMNS, { duration: 'sum' }],
    ['shopping-orders', ORDERS_START_FOOTER, orderColumns({ stores: [], lists: [], withList: true, now: 0 }), { amount: 'sum' }],
    ['shopping-list-orders', ORDERS_START_FOOTER, orderColumns({ stores: [], lists: [], withList: false, now: 0 }), { amount: 'sum' }],
    ['shopping-lists', SHOPPING_LISTS_START_FOOTER, listColumns({ context: null, categories: [], stores: [] }), { total: 'sum' }],
    ['stock', STOCK_START_FOOTER, stockColumns(STOCK_ENV), null],
    ['treasury-entries', AMOUNT_START_FOOTER, entryColumns(ENV), { amount: 'sum' }],
    ['treasury-forecast', AMOUNT_START_FOOTER, forecastColumns(() => undefined, ENV), { amount: 'sum' }],
    ['treasury-entry-lines', AMOUNT_START_FOOTER, lineColumns(ENV), { amount: 'sum' }],
    ['treasury-budget-report', BUDGET_REPORT_START_FOOTER, BUDGETS.reportColumns, { budget: 'sum', actual: 'sum', forecast: 'sum', left: 'sum' }],
    ['treasury-budget-outside', BUDGET_OUTSIDE_START_FOOTER, BUDGETS.outsideColumns, { actual: 'sum', forecast: 'sum' }],
    ['treasury-budgets', AMOUNT_START_FOOTER, BUDGETS.definedColumns, { amount: 'sum' }],
    ['treasury-loans', LOANS_START_FOOTER, loanColumns(relationWords(false)), { balance: 'sum', forecastBalance: 'sum', totalBalance: 'sum', out: 'sum', in: 'sum' }],
    ['time-log', TIME_LOG_START_FOOTER, timeColumns(null, new Map(), [], []), { duration: 'sum' }],
  ] as const)('%s', (_tableKey, footer: StartFooter, columns: readonly FooterColumn[], expected) => {
    // Every column named is in the table and adds up.
    for (const id of Object.keys(footer)) expect(columns.find((column) => column.id === id && !column.noTotal), id).toBeDefined();
    // A first view and a blank one: the totals under the columns they show only (none: no footer).
    expect(startViewConfig(columns, undefined, footer).footer).toEqual(expected);
    // Its columns shown in the workspace: their totals too.
    expect(startViewConfig(columns, { columnOrder: Object.keys(footer), hiddenColumns: [], pinnedColumns: [], treeColumn: null }, footer).footer).toEqual(footer);
    // A first view writing its footer keeps its own.
    expect(startViewConfig(columns, undefined, footer, { footer: { label: 'count' } }).footer).toEqual({ label: 'count' });
  });

  it('a table without start footer: no footer; each view its own copy', () => {
    expect(startViewConfig(RECURRING_COLUMNS, undefined, undefined).footer).toBeNull();
    startViewConfig(RECURRING_COLUMNS, undefined, RECURRING_INVOICES_START_FOOTER).footer!.amount = 'avg';
    expect(RECURRING_INVOICES_START_FOOTER).toEqual({ amount: 'sum' });
  });
});

type Row = { key: string; label: string; amount: number | null; currency: string; category: string | null; secret: string };

const LABEL: DataColumn<Row> = { id: 'label', label: 'Libellé', size: 200, locked: true, sortValue: (row) => row.label, text: (row) => row.label };
const AMOUNT: DataColumn<Row> = {
  id: 'amount',
  label: 'Montant',
  size: 120,
  numeric: true,
  sortValue: (row) => row.amount,
  text: (row) => (row.amount === null ? '' : fmt.money(row.amount, row.currency)),
  currency: (row) => row.currency,
};
/** Money in and out apart. */
const SIGNED: DataColumn<Row> = { ...AMOUNT, id: 'signed', label: 'Signé', currency: undefined, sumParts: inOutSum((row: Row) => row.amount ?? 0, { incoming: 'in', outgoing: 'out', net: 'net' }) };
const CATEGORY: DataColumn<Row> = {
  id: 'category',
  label: 'Catégorie',
  size: 150,
  sortValue: (row) => row.category,
  text: (row) => row.category ?? '',
  filter: { kind: 'choice', value: (row) => row.category, options: [] },
  groupTree: [
    { key: 'home', label: 'Maison', parentKey: null },
    { key: 'food', label: 'Courses', parentKey: 'home' },
    { key: 'rent', label: 'Loyer', parentKey: 'home' },
  ],
};
/** Hidden in the view: never exported. */
const SECRET: DataColumn<Row> = { id: 'secret', label: 'Secret', size: 100, hiddenByDefault: true, sortValue: (row) => row.secret, text: (row) => row.secret };
const COLUMNS = [LABEL, AMOUNT, CATEGORY, SECRET];

const ROWS: Row[] = [
  { key: '1', label: 'Pain', amount: 2.5, currency: 'EUR', category: 'food', secret: 's' },
  { key: '2', label: 'Lait', amount: 1.25, currency: 'EUR', category: 'food', secret: 's' },
  { key: '3', label: 'Loyer', amount: 800, currency: 'EUR', category: 'rent', secret: 's' },
  { key: '4', label: 'Cadeau', amount: null, currency: 'EUR', category: null, secret: 's' },
];

/**
 * Export of rows grouped by the category, as a tree, with the totals chosen.
 * @param {Record<string, TableAggregate> | null} footer Totals chosen.
 * @param {DataColumn<Row>[]} [columns] Columns. Optional. Default = COLUMNS.
 * @param {Row[]} [rows] Rows. Optional. Default = ROWS.
 * @returns {TableExport<Row>} Export.
 */
function treeExport(footer: Record<string, TableAggregate> | null, columns: DataColumn<Row>[] = COLUMNS, rows: Row[] = ROWS): TableExport<Row> {
  const shown: ShownColumn<Row>[] = shownColumns(columns, { columnOrder: [], hiddenColumns: [], columnSizing: {}, pinnedColumns: [], treeColumn: null });
  return {
    title: 'Achats',
    subtitle: 'Toutes',
    columns: shown,
    items: viewItems({ rows, groups: [], groupColumn: CATEGORY }, (row) => row.key, undefined),
    rows,
    grouped: true,
    footer,
  };
}

describe('exports: the totals of the groups and of the table, as on screen', () => {
  it('nested groups: each group, its rows, its sub-groups, then its total (the deepest first), named by its path; the table last', () => {
    const lines = exportLines(treeExport({ amount: 'sum' }));
    expect(lines.map((line) => (line.kind === 'row' ? [line.row.label, line.depth, line.group] : [line.kind, line.kind === 'group' ? line.label : (line.group ?? 'table')]))).toEqual([
      ['group', 'Maison'],
      ['group', 'Courses'],
      ['Pain', 2, 'Maison › Courses'],
      ['Lait', 2, 'Maison › Courses'],
      ['total', 'Maison › Courses'],
      ['group', 'Loyer'],
      ['Loyer', 2, 'Maison › Loyer'],
      ['total', 'Maison › Loyer'],
      ['total', 'Maison'],
      ['group', 'Sans valeur'],
      ['Cadeau', 1, 'Sans valeur'],
      ['total', 'Sans valeur'],
      ['total', 'table'],
    ]);
  });

  it('CSV: totals as numbers, named in the « Groupe » column; hidden columns and columns without text left out', () => {
    const csv = tableCsv(treeExport({ amount: 'sum' }));
    expect(csv[0]).toEqual(['Groupe', 'Libellé', 'Montant', 'Catégorie']);
    expect(csv).toContainEqual(['Maison › Courses', 'Pain', fmt.money(2.5), 'food']);
    expect(csv).toContainEqual(['Total — Maison › Courses (EUR)', null, 3.75, null]);
    expect(csv).toContainEqual(['Total — Maison (EUR)', null, 803.75, null]);
    // A group whose rows have no amount: an empty cell, not « — ».
    expect(csv).toContainEqual(['Total — Sans valeur', null, null, null]);
    expect(csv[csv.length - 1]).toEqual(['Total (EUR)', null, 803.75, null]);
    expect(csv.flat()).not.toContain('s');
  });

  it('CSV: a calculation other than a sum, a unit other than that of the cells, named in the line', () => {
    const csv = tableCsv(treeExport({ amount: 'avg', label: 'count' }));
    expect(csv[csv.length - 1]).toEqual(['Total (EUR ; Compte : Libellé ; Moyenne : Montant)', 4, 267.92, null]);
    const duration: DataColumn<Row> = { ...LABEL, id: 'duration', label: 'Durée', exportTotal: { number: (value) => value / 3600, unit: 'h' }, sortValue: () => 5400, text: () => '1 h 30' };
    const timed = tableCsv(treeExport({ duration: 'sum' }, [LABEL, duration, CATEGORY]));
    expect(timed[timed.length - 1]).toEqual(['Total (Durée en h)', null, 6, null]);
  });

  it('CSV: without total chosen, no total line; not grouped, the total named in a first « Total » column', () => {
    expect(tableCsv(treeExport(null)).some((line) => String(line[0]).startsWith('Total'))).toBe(false);
    expect(tableCsv(treeExport({})).some((line) => String(line[0]).startsWith('Total'))).toBe(false);
    const flat: TableExport<Row> = { ...treeExport({ amount: 'sum' }), items: viewItems({ rows: ROWS, groups: [], groupColumn: null }, (row) => row.key, undefined), grouped: false };
    const csv = tableCsv(flat);
    expect(csv[0]).toEqual(['Total', 'Libellé', 'Montant', 'Catégorie']);
    expect(csv[1]).toEqual(['', 'Pain', fmt.money(2.5), 'food']);
    expect(csv[csv.length - 1]).toEqual(['Total (EUR)', null, 803.75, null]);
  });

  it('CSV: several currencies, money in and out: one line per part, named after it', () => {
    const rows = [...ROWS.slice(0, 3), { key: '5', label: 'Livre', amount: -30, currency: 'USD', category: 'food', secret: 's' }];
    const csv = tableCsv(treeExport({ amount: 'sum', signed: 'sum' }, [LABEL, AMOUNT, SIGNED, CATEGORY], rows));
    expect(csv[0]).toEqual(['Groupe', 'Libellé', 'Montant', 'Signé', 'Catégorie']);
    const courses = csv.filter((line) => String(line[0]).startsWith('Total — Maison › Courses'));
    expect(courses).toEqual([
      ['Total — Maison › Courses (EUR)', null, 3.75, null, null],
      ['Total — Maison › Courses (USD)', null, -30, null, null],
      ['Total — Maison › Courses (in)', null, null, 3.75, null],
      ['Total — Maison › Courses (out)', null, null, -30, null],
      ['Total — Maison › Courses (net)', null, null, -26.25, null],
    ]);
  });

  it('CSV: a total of one part keeps one line, money rounded to the cent, any other number to 5 decimals', () => {
    expect(csvTotalLines('Total', [{ column: { ...AMOUNT, width: 1 }, chosen: 'avg', total: { numeric: true, values: [{ value: 1 / 3, text: '0,33 €', label: 'EUR', money: true }], parts: ['0,33 €'], text: '0,33 €' } }])).toEqual([
      ['Total (EUR ; Moyenne : Montant)', 0.33],
    ]);
    expect(csvTotalLines('Total', [{ column: { ...AMOUNT, width: 1 }, chosen: 'avg', total: { numeric: true, values: [{ value: 1 / 3, text: '0,33333' }], parts: ['0,33333'], text: '0,33333' } }])).toEqual([
      ['Total (Moyenne : Montant)', 0.33333],
    ]);
  });

  it('PDF: the total lines as the footers show them, always named in their first cell; groups and rows indented by depth', () => {
    const rows = tablePdfRows(treeExport({ amount: 'sum' }));
    expect(rows[0]).toEqual({ kind: 'group', depth: 0, cells: ['Maison (3)'] });
    expect(rows[1]).toEqual({ kind: 'group', depth: 1, cells: ['Courses (2)'] });
    expect(rows[2]).toEqual({ kind: 'row', depth: 2, cells: ['Pain', fmt.money(2.5), 'food'] });
    expect(rows[4]).toEqual({ kind: 'total', depth: 1, cells: ['Total — Maison › Courses', `Somme ${fmt.money(3.75)}`, ''] });
    expect(rows[rows.length - 2]).toEqual({ kind: 'total', depth: 0, cells: ['Total — Sans valeur', 'Somme —', ''] });
    expect(rows[rows.length - 1]).toEqual({ kind: 'total', depth: 0, cells: ['Total', `Somme ${fmt.money(803.75)}`, ''] });
    // Parts one under the other; a total in the first column after the name of the line.
    const mixed = tablePdfRows(treeExport({ amount: 'sum', label: 'count' }, COLUMNS, [...ROWS, { key: '5', label: 'Livre', amount: 30, currency: 'USD', category: null, secret: 's' }]));
    expect(mixed[mixed.length - 1].cells.slice(0, 2)).toEqual(['Total\nCompte 5', `Somme ${fmt.money(803.75)}\n${fmt.money(30, 'USD')}`]);
  });

  it('groups side by side (not a tree): the same totals under each group', () => {
    const shown = shownColumns([LABEL, AMOUNT], { columnOrder: [], hiddenColumns: [], columnSizing: {}, pinnedColumns: [], treeColumn: null });
    const groups = groupRows(ROWS, CATEGORY, [], 'MONTH');
    const table: TableExport<Row> = { title: 'T', subtitle: '', columns: shown, items: viewItems({ rows: ROWS, groups, groupColumn: { ...CATEGORY, groupTree: undefined } }, (row) => row.key, undefined), rows: ROWS, grouped: true, footer: { amount: 'sum' } };
    const totals = tableCsv(table).filter((line) => String(line[0]).startsWith('Total'));
    expect(groups.map((group) => group.label)).toEqual(['food', 'rent', 'Sans valeur']);
    expect(totals).toEqual([
      ['Total — food (EUR)', null, 3.75],
      ['Total — rent (EUR)', null, 800],
      ['Total — Sans valeur', null, null],
      ['Total (EUR)', null, 803.75],
    ]);
  });

  it('viewExport: the rows in the order chosen by hand without sort, under their parent as the table shows them', () => {
    const rows: Row[] = [...ROWS.slice(0, 3), { key: '1.1', label: 'Baguette', amount: 1, currency: 'EUR', category: null, secret: 's' }];
    const view = {
      title: 'T',
      views: { current: { label: 'Toutes' } },
      shown: shownColumns([LABEL, AMOUNT], { columnOrder: [], hiddenColumns: [], columnSizing: {}, pinnedColumns: [], treeColumn: null }),
      rows,
      groups: [{ key: '', label: '', rows }],
      groupColumn: null,
      sorting: [],
      keyOf: null,
      config: { manualOrder: ['3', '1'] },
    } as unknown as DataView<Row>;
    const parentKey = (row: Row) => (row.key === '1.1' ? '1' : null);
    const lines = exportLines(viewExport(view, undefined, { getKey: (row) => row.key, parentKey }));
    expect(lines.map((line) => (line.kind === 'row' ? [line.row.label, line.depth] : line.kind))).toEqual([
      ['Loyer', 0],
      ['Pain', 0],
      ['Baguette', 1],
      ['Lait', 0],
    ]);
    // Sorted: the order of the view.
    const sorted = exportLines(viewExport({ ...view, sorting: [{ id: 'label', desc: false }] } as DataView<Row>, undefined, { getKey: (row) => row.key }));
    expect(sorted.map((line) => (line.kind === 'row' ? line.row.label : line.kind))).toEqual(['Pain', 'Lait', 'Loyer', 'Baguette']);
  });

  it('CSV: a total of one part in another currency named by it', () => {
    const rows: Row[] = [{ key: '9', label: 'Livre', amount: 30, currency: 'USD', category: 'food', secret: 's' }];
    const csv = tableCsv(treeExport({ amount: 'sum' }, COLUMNS, rows));
    expect(csv[csv.length - 1]).toEqual(['Total (USD)', null, 30, null]);
    // A total without currency: its name alone.
    expect(csvTotalLines('Total', [{ column: { ...LABEL, width: 1 }, chosen: 'count', total: { numeric: false, values: [{ value: 2, text: '2' }], parts: ['2'], text: '2' } }])).toEqual([['Total (Compte : Libellé)', 2]]);
  });

  it('viewExport: the feature ordering its rows itself (`viewOrder` false), the order of the view', () => {
    const view = {
      title: 'T',
      views: { current: null },
      shown: shownColumns([LABEL], { columnOrder: [], hiddenColumns: [], columnSizing: {}, pinnedColumns: [], treeColumn: null }),
      rows: ROWS,
      groups: [{ key: '', label: '', rows: ROWS }],
      groupColumn: null,
      sorting: [],
      keyOf: null,
      config: { manualOrder: ['4', '3'] },
    } as unknown as DataView<Row>;
    const labels = (viewOrder: boolean) => exportLines(viewExport(view, undefined, { getKey: (row) => row.key, viewOrder })).map((line) => (line.kind === 'row' ? line.row.label : line.kind));
    expect(labels(true)).toEqual(['Cadeau', 'Loyer', 'Pain', 'Lait']);
    expect(labels(false)).toEqual(['Pain', 'Lait', 'Loyer', 'Cadeau']);
  });
});
