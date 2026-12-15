import { describe, expect, it, vi } from 'vitest';
import { shownColumns, type DataColumn } from '../src/components/data-table/table/data-table';
import { bodyLayout, GROUP_PREFIX, groupTreeOf, itemIds, treeOf, viewItems, type GroupItem, type GroupTree, type Item, type ShownRow } from '../src/components/data-table/table/table-rows';
import { exportLines, viewExport } from '../src/components/data-table/table/table-export';
import type { DataView } from '../src/components/data-table/views/use-data-view';

vi.mock('../src/features/workspaces/api', () => ({ useActiveWorkspace: () => ({}) }));

/** A row of the tests: its key, its parent, its group, an amount. */
type Line = { key: string; parent: string | null; group: string; amount: number };

/**
 * A line.
 * @param {string} key Key.
 * @param {string | null} parent Parent.
 * @param {string} [group] Group. Optional. Default = 'a'.
 * @returns {Line} Line.
 */
const line = (key: string, parent: string | null, group = 'a'): Line => ({ key, parent, group, amount: 1 });

const keyOf = (row: Line) => row.key;
const parentOf = (row: Line) => row.parent;

/** 1 › 1.1 › 1.1.1 and 1.1.2, then 2 › 2.1. */
const ALL: Line[] = [line('1', null), line('1.1', '1'), line('1.1.1', '1.1'), line('1.1.2', '1.1'), line('2', null), line('2.1', '2', 'b')];
const byKey = (keys: string[]) => keys.map((key) => ALL.find((row) => row.key === key)!);
/** Rows the view leaves out, by key, for the rows kept. */
const outsideOf = (kept: Line[]) => new Map(ALL.filter((row) => !kept.includes(row)).map((row) => [row.key, row]));

/**
 * Items written « key » (« key* » for an ancestor left out), their children in brackets.
 * @param {Item<Line>[]} items Items.
 * @returns {string[]} Items.
 */
const written = (items: Item<Line>[]): unknown[] =>
  items.map((item) => {
    const name = item.kind === 'group' ? `group ${item.group.key} (${item.group.rows.length})` : `${item.key}${item.outside ? '*' : ''}`;
    return item.children.length ? [name, written(item.children)] : name;
  });

describe('treeOf: the ancestors left out by the view shown above the rows kept', () => {
  it('adds the ancestors left out, flagged, once, at the place of their first row kept', () => {
    const kept = byKey(['1.1.1', '2', '1.1.2']);
    expect(written(treeOf(kept, keyOf, parentOf, 0, '', outsideOf(kept)))).toEqual([['1*', [['1.1*', ['1.1.1', '1.1.2']]]], '2']);
  });

  it('stops at a parent kept: the row goes under it, nothing added', () => {
    const kept = byKey(['1', '1.1.1']);
    expect(written(treeOf(kept, keyOf, parentOf, 0, '', outsideOf(kept)))).toEqual([['1', [['1.1*', ['1.1.1']]]]]);
  });

  it('without the rows left out (the export), a row whose parent is not shown goes to the top', () => {
    expect(written(treeOf(byKey(['1.1.1']), keyOf, parentOf))).toEqual(['1.1.1']);
  });

  it('a loop in the parents goes to the top, without hanging', () => {
    const loop = [line('x', 'y'), line('y', 'x')];
    expect(written(treeOf([loop[0]], keyOf, parentOf, 0, '', new Map([['y', loop[1]]])))).toEqual([['y*', ['x']]]);
  });
});

describe('viewItems: ancestors on screen only, never flat, in the group of their descendant', () => {
  const kept = byKey(['1.1.1', '2.1']);
  const view = { rows: kept, groups: [{ key: '', label: '', rows: kept }], groupColumn: null };

  it('on screen (every row given): the ancestors are added', () => {
    expect(written(viewItems(view, keyOf, parentOf, undefined, ALL))).toEqual([['1*', [['1.1*', ['1.1.1']]]], ['2*', ['2.1']]]);
  });

  it('flat (no parent): nothing added', () => {
    expect(written(viewItems(view, keyOf, undefined, undefined, ALL))).toEqual(['1.1.1', '2.1']);
  });

  it('grouped side by side: the ancestor in the group of its descendant, not counted in it', () => {
    const rows = byKey(['1.1.1', '1.1.2', '2.1']);
    const groups = [
      { key: 'a', label: 'A', rows: byKey(['1.1.1']) },
      { key: 'b', label: 'B', rows: byKey(['1.1.2', '2.1']) },
    ];
    const column = { id: 'group', label: 'Groupe' } as DataColumn<Line>;
    const items = viewItems({ rows, groups, groupColumn: column }, keyOf, parentOf, undefined, ALL);
    expect(written(items)).toEqual([
      ['group a (1)', [['1*', [['1.1*', ['1.1.1']]]]]],
      ['group b (2)', [['1*', [['1.1*', ['1.1.2']]]], ['2*', ['2.1']]]],
    ]);
    // Rows of two groups have their ancestors in each, with an id of its group.
    expect(new Set(itemIds(items)).size).toBe(itemIds(items).length);
  });

  it('a tree of groups: the ancestor in the group of its descendant, its rows (count, footer) without it', () => {
    const tree: GroupTree<Line> = { groups: [{ key: 'b', label: 'B', parentKey: null }], groupOf: (row) => [row.group], noneLabel: 'Sans' };
    const [group] = groupTreeOf(byKey(['2.1']), tree, keyOf, parentOf, outsideOf(byKey(['2.1']))) as GroupItem<Line>[];
    expect(written([group])).toEqual([['group b (1)', [['2*', ['2.1']]]]]);
    expect(group.id).toBe(`${GROUP_PREFIX}b`);
  });
});

describe('totals, footers, count and export leave the ancestors out', () => {
  const kept = byKey(['1.1.1', '1.1.2']);
  const items = viewItems({ rows: kept, groups: [{ key: 'a', label: 'A', rows: kept }], groupColumn: { id: 'group', label: 'Groupe' } as DataColumn<Line> }, keyOf, parentOf, undefined, ALL);

  it('the footer of the group (its totals) and its count read its rows kept only', () => {
    const rows = items.map((item): ShownRow<Line> => ({ id: item.id, depth: 0, original: item, getIsExpanded: () => true }));
    const slots = bodyLayout<Line, ShownRow<Line>, string>(rows, { skip: () => false, details: () => null, add: () => null, footer: true, endAdd: false });
    const footer = slots.find((slot) => slot.kind === 'footer');
    expect(footer?.kind === 'footer' && footer.item.group.rows.map(keyOf)).toEqual(['1.1.1', '1.1.2']);
  });

  it('the export (CSV / PDF) has the rows kept only, at the top', () => {
    const label = { id: 'label', label: 'Libellé', text: (row: Line) => row.key } as DataColumn<Line>;
    const view = {
      title: 'T',
      views: { current: { label: 'Toutes' } },
      shown: shownColumns([label], { columnOrder: [], hiddenColumns: [], columnSizing: {} }),
      rows: kept,
      all: ALL,
      groups: [{ key: '', label: '', rows: kept }],
      groupColumn: null,
      sorting: [],
      keyOf: null,
      config: {},
    } as unknown as DataView<Line>;
    const lines = exportLines(viewExport(view, undefined, { getKey: keyOf, parentKey: parentOf }));
    expect(lines.map((item) => (item.kind === 'row' ? [item.row.key, item.depth] : item.kind))).toEqual([
      ['1.1.1', 0],
      ['1.1.2', 0],
    ]);
  });
});
