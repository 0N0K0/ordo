import { describe, expect, it, vi } from 'vitest';
import { columnTotal, NO_TOTAL } from '../src/components/data-table/table/column-total';
import type { DataColumn } from '../src/components/data-table/table/data-table';
import { bodyLayout, GROUP_PREFIX, groupTreeOf, treeOf, type BodyOptions, type GroupItem, type GroupTree, type Item, type RowItem, type ShownRow } from '../src/components/data-table/table/table-rows';
import { signedText } from '../src/components/money/signed-text';
import type { EntryEnv } from '../src/features/treasury/hooks/use-entry-env';
import type { ForecastEntry, ProjectionItem, TreasuryEntry } from '../src/features/treasury/api';
import { entryColumns, forecastColumns, lineColumns, type ForecastRow, type LineRow } from '../src/features/treasury/lib/treasury-columns';
import * as fmt from '../src/lib/format';

vi.mock('../src/features/workspaces/api', () => ({ useActiveWorkspace: () => ({}) }));

/** A row of data of the tests: its key, its groups (in a tree of groups), its parent. */
type Line = { key: string; groups: string[]; parent?: string };

/**
 * Rows shown of items, as the row model of the table gives them: depth first, the children of an unfolded item after it.
 * @param {Item<Line>[]} items Items.
 * @param {Set<string>} [folded] Ids of the items folded. Optional.
 * @param {number} [depth] Depth of the items. Optional. Default = 0.
 * @returns {ShownRow<Line>[]} Rows shown.
 */
function shownRows(items: Item<Line>[], folded = new Set<string>(), depth = 0): ShownRow<Line>[] {
  return items.flatMap((item) => {
    const expanded = !folded.has(item.id);
    const row: ShownRow<Line> = { id: item.id, depth, original: item, getIsExpanded: () => expanded };
    return [row, ...(expanded ? shownRows(item.children, folded, depth + 1) : [])];
  });
}

/**
 * The body as `DataTable` lays it out (`bodyLayout`), each row written « kind name ».
 * @param {ShownRow<Line>[]} rows Rows shown.
 * @param {Partial<BodyOptions<Line, string>>} [options] Options. Optional. Default = add rows, details of « 1 », footers.
 * @returns {string[]} Rows of the body.
 */
function layout(rows: ShownRow<Line>[], options: Partial<BodyOptions<Line, string>> = {}): string[] {
  const slots = bodyLayout<Line, ShownRow<Line>, string>(rows, {
    skip: () => false,
    details: (line) => (line.key === '1' ? 'details' : null),
    add: (group) => (group ? `add ${group.label}` : 'add table'),
    footer: true,
    endAdd: false,
    ...options,
  });
  return slots.map((slot) => {
    if (slot.kind === 'group') return `group ${slot.item.group.label} (${slot.item.group.rows.length})`;
    if (slot.kind === 'row') return `row ${slot.item.key}`;
    if (slot.kind === 'details') return `details ${(slot.row.original as RowItem<Line>).key}`;
    if (slot.kind === 'add') return slot.content;
    return `footer ${slot.item.group.label} (${slot.item.group.rows.length})`;
  });
}

const LINES: Line[] = [{ key: '1', groups: ['a1'] }, { key: '2', groups: ['a1', 'a2'] }, { key: '3', groups: ['a'] }, { key: '4', groups: ['b'] }, { key: '1.1', groups: ['a1'], parent: '1' }];
/** Tree of groups: A with A1 and A2, then B. */
const TREE: GroupTree<Line> = {
  groups: [
    { key: 'a', label: 'A', parentKey: null },
    { key: 'a1', label: 'A1', parentKey: 'a' },
    { key: 'a2', label: 'A2', parentKey: 'a' },
    { key: 'b', label: 'B', parentKey: null },
  ],
  groupOf: (line) => line.groups,
  noneLabel: 'Sans groupe',
};
const keyOf = (line: Line) => line.key;
const parentOf = (line: Line) => line.parent ?? null;
/**
 * Groups by their first group, one level, as a view grouped by a column.
 * @param {Line[]} lines Lines.
 * @returns {Item<Line>[]} Items.
 */
const flatGroups = (lines: Line[]): Item<Line>[] =>
  [...new Set(lines.map((line) => line.groups[0]))].map((key) => {
    const rows = lines.filter((line) => line.groups[0] === key);
    return { kind: 'group', id: `${GROUP_PREFIX}${key}`, level: 0, color: null, group: { key, label: key.toUpperCase(), rows }, children: treeOf(rows, keyOf, undefined, 1) };
  });

describe('bodyLayout: a footer under each group, the deepest first', () => {
  it('one level: each group ends with its add row then its footer; the details of a row follow it', () => {
    expect(layout(shownRows(flatGroups(LINES.slice(0, 4))))).toEqual([
      'group A1 (2)',
      'row 1',
      'details 1',
      'row 2',
      'add A1',
      'footer A1 (2)',
      'group A (1)',
      'row 3',
      'add A',
      'footer A (1)',
      'group B (1)',
      'row 4',
      'add B',
      'footer B (1)',
    ]);
  });

  it('a tree of groups: the sub-groups end first, their parent after them, as the subtotals of a report', () => {
    expect(layout(shownRows(groupTreeOf(LINES.slice(0, 4), TREE, keyOf, undefined)), { add: () => null })).toEqual([
      'group A (3)',
      'row 3',
      'group A1 (2)',
      'row 1',
      'details 1',
      'row 2',
      'footer A1 (2)',
      'group A2 (1)',
      'row 2',
      'footer A2 (1)',
      'footer A (3)',
      'group B (1)',
      'row 4',
      'footer B (1)',
    ]);
  });

  it('a row in two sub-groups counts once in their parent (its count and its footer)', () => {
    const [a] = groupTreeOf(LINES.slice(0, 4), TREE, keyOf, undefined) as GroupItem<Line>[];
    expect(a.group.rows.map(keyOf)).toEqual(['3', '1', '2']);
  });

  it('a folded group: neither its rows, nor its add row, nor its footer; no total chosen: no footer at all', () => {
    const items = flatGroups(LINES.slice(0, 4));
    expect(layout(shownRows(items, new Set(['g:a1'])), { add: () => null })).toEqual(['group A1 (2)', 'group A (1)', 'row 3', 'footer A (1)', 'group B (1)', 'row 4', 'footer B (1)']);
    expect(layout(shownRows(items), { add: () => null, footer: false, details: () => null })).toEqual(['group A1 (2)', 'row 1', 'row 2', 'group A (1)', 'row 3', 'group B (1)', 'row 4']);
  });

  it('sub-rows do not close their group; a row skipped (moving with a dragged row) has no details; the add row of the table last', () => {
    const items = groupTreeOf(LINES, { ...TREE, groups: TREE.groups.filter((group) => group.key === 'a1') }, keyOf, parentOf);
    expect(layout(shownRows(items), { add: () => null, endAdd: true })).toEqual(['group A1 (3)', 'row 1', 'details 1', 'row 1.1', 'row 2', 'footer A1 (3)', 'group Sans groupe (2)', 'row 3', 'row 4', 'footer Sans groupe (2)']);
    expect(layout(shownRows(items), { endAdd: true, skip: (id) => id.endsWith('1'), footer: false })).toEqual(['group A1 (3)', 'row 2', 'add A1', 'group Sans groupe (2)', 'row 3', 'row 4', 'add Sans groupe', 'add table']);
  });

  it('an empty table keeps the add row of the table, even grouped; none when it has no add row', () => {
    expect(layout([])).toEqual(['add table']);
    expect(layout([], { endAdd: true })).toEqual(['add table']);
    expect(layout([], { add: () => null })).toEqual([]);
    // Rows shown, grouped: only the add rows of the groups, as before.
    expect(layout(shownRows(flatGroups(LINES.slice(3, 4))), { footer: false })).toEqual(['group B (1)', 'row 4', 'add B']);
  });
});

/** A row: an amount (null: none), a quantity, a rate, a currency. */
type Row = { amount: number | null; quantity: number; rate: number | null; currency: string };

const AMOUNT: DataColumn<Row> = { id: 'amount', label: 'Montant', size: 120, numeric: true, sortValue: (row) => row.amount, text: (row) => (row.amount === null ? '' : fmt.money(row.amount)) };
const QUANTITY: DataColumn<Row> = { id: 'quantity', label: 'Quantité', size: 100, numeric: true, sortValue: (row) => row.quantity, text: (row) => String(row.quantity) };
const RATE: DataColumn<Row> = {
  id: 'rate',
  label: 'Taux',
  size: 100,
  numeric: true,
  sortValue: (row) => row.rate,
  text: (row) => (row.rate === null ? '' : `${row.rate} %`),
  formatTotal: (total) => `${fmt.number(total, 1)} %`,
};
const PRICED: DataColumn<Row> = { ...AMOUNT, id: 'priced', currency: (row) => row.currency };

const GROUP: Row[] = [
  { amount: 100, quantity: 1.5, rate: 10, currency: 'EUR' },
  { amount: null, quantity: 2, rate: null, currency: 'USD' },
  { amount: 50.25, quantity: 0.25, rate: 20, currency: 'EUR' },
];

describe('totals of a group footer: the footer of the table over the rows of the group', () => {
  it('a sum of money, a sum of quantities, an average of percentages; a row without value counts for nothing', () => {
    expect(columnTotal(AMOUNT, GROUP, 'sum').text).toBe(fmt.money(150.25));
    expect(columnTotal(QUANTITY, GROUP, 'sum').text).toBe(fmt.number(3.75, 2));
    expect(columnTotal(RATE, GROUP, 'avg').text).toBe(`${fmt.number(15, 1)} %`);
    expect(columnTotal(AMOUNT, GROUP, 'count').text).toBe('2');
  });

  it('a group of rows without value: « — » for a sum, 0 for a count', () => {
    const empty = [{ amount: null, quantity: 0, rate: null, currency: 'EUR' }];
    expect(columnTotal(AMOUNT, empty, 'sum').parts).toEqual([NO_TOTAL]);
    expect(columnTotal(RATE, empty, 'median').text).toBe(NO_TOTAL);
    expect(columnTotal(AMOUNT, [], 'count').text).toBe('0');
    expect(columnTotal(AMOUNT, [], 'sum').text).toBe(NO_TOTAL);
  });

  it('several currencies: one part each, the euro first', () => {
    const rows = [...GROUP, { amount: 30, quantity: 1, rate: null, currency: 'USD' }];
    expect(columnTotal(PRICED, rows, 'sum').parts).toEqual([fmt.money(150.25), fmt.money(30, 'USD')]);
    expect(columnTotal(PRICED, rows, 'sum').values.map(({ value, label }) => ({ value, label }))).toEqual([
      { value: 150.25, label: 'EUR' },
      { value: 30, label: 'USD' },
    ]);
  });

  it('a column writing its sum in parts (money in, money out): its parts for « Somme », its own total otherwise', () => {
    const values = (rows: readonly Row[]) => [
      { value: rows.length, text: `in ${rows.length}`, label: 'in' },
      { value: -1, text: 'out', label: 'out' },
    ];
    const signed: DataColumn<Row> = { ...AMOUNT, sumParts: values, formatTotal: (total) => signedText(total) };
    // Its cells show money: every part is money (exported to the cent).
    expect(columnTotal(signed, GROUP, 'sum')).toEqual({ numeric: true, values: values(GROUP).map((part) => ({ ...part, money: true })), parts: ['in 3', 'out'], text: 'in 3 · out' });
    expect(columnTotal(signed, GROUP, 'avg').text).toBe(signedText(75.125));
    expect(columnTotal({ ...AMOUNT, sumParts: () => [] }, GROUP, 'sum').text).toBe(NO_TOTAL);
  });
});

/** Names of the treasury tables: none needed by their amounts. */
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

/**
 * An entry, with the entries linked to it.
 * @param {string} id Id.
 * @param {number} amount Signed amount (€).
 * @param {string[]} [linked] Entries linked to it. Optional.
 * @returns {TreasuryEntry} Entry.
 */
const entry = (id: string, amount: number, linked: string[] = []) =>
  ({ id, date: '2026-12-10', amount, lines: [], linkedEntries: linked.map((other) => ({ id: other })), linkedByLines: [] }) as unknown as TreasuryEntry;

/**
 * The amount column of some columns.
 * @param {DataColumn<R>[]} columns Columns.
 * @returns {DataColumn<R>} Its amount column.
 */
const amountOf = <R,>(columns: DataColumn<R>[]) => columns.find((column) => column.id === 'amount')!;

describe('treasury: money in, money out and their balance in the footers, no longer in the group headings', () => {
  it('the entries: money in over money out over their balance, linked ones offset', () => {
    const amount = amountOf(entryColumns(ENV));
    const rows = [entry('expense', -100, ['refund']), entry('refund', 100, ['expense']), entry('salary', 2000), entry('rent', -800)];
    expect(columnTotal(amount, rows, 'sum').parts).toEqual([signedText(2000), signedText(-800), signedText(1200)]);
    // Without its linked entry in the group, nothing is offset.
    expect(columnTotal(amount, rows.slice(0, 1), 'sum').parts).toEqual([fmt.money(0), signedText(-100), signedText(-100)]);
    // Its average stays one signed amount.
    expect(columnTotal(amount, rows, 'avg').text).toBe(signedText(300));
  });

  it('the forecast: money in over money out over their balance, as the forecast totals count them', () => {
    const entries = new Map([['expense', { ...entry('expense', -100, ['refund']) } as unknown as ForecastEntry], ['refund', entry('refund', 100, ['expense']) as unknown as ForecastEntry]]);
    const row = (amount: number, entryId: string | null, index: number): ForecastRow => ({
      item: { amount, entryId, date: '2026-12-10', kind: entryId ? 'FORECAST' : 'INVOICE', parts: [{ amount, contextId: null }] } as unknown as ProjectionItem,
      index,
    });
    const amount = amountOf(forecastColumns((forecast) => (forecast.item.entryId ? entries.get(forecast.item.entryId) : undefined), ENV));
    expect(columnTotal(amount, [row(-100, 'expense', 0), row(100, 'refund', 1), row(250, null, 2)], 'sum').parts).toEqual([signedText(250), fmt.money(0), signedText(250)]);
  });

  it('the forecast: a draft counts in none of the three lines, nor in its average', () => {
    const amount = amountOf(forecastColumns(() => undefined, ENV));
    const row = (amount: number, draft: boolean, index: number): ForecastRow => ({
      item: { amount, entryId: `e${index}`, draft, date: '2026-12-10', kind: 'FORECAST', parts: [{ amount, contextId: null }] } as unknown as ProjectionItem,
      index,
    });
    const rows = [row(300, false, 0), row(-100, false, 1), row(-500, true, 2), row(900, true, 3)];
    expect(columnTotal(amount, rows, 'sum').parts).toEqual([signedText(300), signedText(-100), signedText(200)]);
    expect(columnTotal(amount, rows, 'avg').text).toBe(signedText(100));
  });

  it('the lines of a split: money in over money out over their balance', () => {
    const amount = amountOf(lineColumns(ENV));
    const rows = [{ amount: 60 }, { amount: -100 }, { amount: -5 }] as LineRow[];
    expect(columnTotal(amount, rows, 'sum').parts).toEqual([signedText(60), signedText(-105), signedText(-45)]);
  });
});
