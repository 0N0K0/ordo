import { describe, expect, it, vi } from 'vitest';
import { shownColumns, type DataColumn } from '../src/components/data-table/table/data-table';
import { bodyLayout, dragItemsOf, foldedAfter, GROUP_PREFIX, groupTreeOf, itemIds, treeOf, viewItems, type GroupItem, type GroupTree, type Item, type ShownRow } from '../src/components/data-table/table/table-rows';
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

  it('a loop through a row left out: the row kept at the top, no ancestor added, nothing lost', () => {
    const loop = [line('x', 'y'), line('y', 'x')];
    expect(written(treeOf([loop[0]], keyOf, parentOf, 0, '', new Map([['y', loop[1]]])))).toEqual(['x']);
  });

  it('a loop among rows kept: each at the top, none lost (a row under one of them stays under it)', () => {
    const rows = [line('x', 'y'), line('y', 'x'), line('z', 'x'), line('s', 's')];
    expect(written(treeOf(rows, keyOf, parentOf, 0, '', new Map()))).toEqual([['x', ['z']], 'y', 's']);
  });

  it('a mixed loop kept › left out › kept: every row shown, those in the loop at the top', () => {
    // a (kept) under b (kept) under o (left out) under a; w (kept) under o.
    const rows = [line('a', 'b'), line('b', 'o'), line('w', 'o')];
    const outside = new Map([['o', line('o', 'a')]]);
    expect(written(treeOf(rows, keyOf, parentOf, 0, '', outside))).toEqual(['a', 'b', ['o*', ['w']]]);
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
      shown: shownColumns([label], { columnOrder: [], hiddenColumns: [], columnSizing: {}, pinnedColumns: [], treeColumn: null }),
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

describe('a parent kept in another group, an archived ancestor hidden', () => {
  const column = { id: 'group', label: 'Groupe' } as DataColumn<Line>;
  // 1.1 kept in group B, its sub-row 1.1.1 kept in group A, 1 left out.
  const parentElsewhere = { ...line('1.1', '1'), group: 'b' };
  const rows = [byKey(['1.1.1'])[0], parentElsewhere];
  const groups = [
    { key: 'a', label: 'A', rows: [rows[0]] },
    { key: 'b', label: 'B', rows: [parentElsewhere] },
  ];
  const all = ALL.map((row) => (row.key === '1.1' ? parentElsewhere : row));
  const items = viewItems({ rows, groups, groupColumn: column }, keyOf, parentOf, undefined, all);

  it('a parent kept in another group is not repeated: the row at the top of its group', () => {
    expect(written(items)).toEqual([
      ['group a (1)', ['1.1.1']],
      ['group b (1)', [['1*', ['1.1']]]],
    ]);
  });

  it('the count and the footer of each group are its rows kept, once', () => {
    expect(items.map((item) => (item.kind === 'group' ? item.group.rows.map(keyOf) : []))).toEqual([['1.1.1'], ['1.1']]);
  });

  it('an ancestor archived and hidden by « Afficher les archivés » off is not among the rows: the row at the top', () => {
    // The rows of the table without the archived ones (`view.all` with the switch off): 1.1 archived.
    const kept = byKey(['1.1.1']);
    const shown = ALL.filter((row) => row.key !== '1.1');
    expect(written(viewItems({ rows: kept, groups: [], groupColumn: null }, keyOf, parentOf, undefined, shown))).toEqual(['1.1.1']);
  });
});

describe('dragItemsOf: an ancestor out of the filter is never dragged, a place nor a parent', () => {
  const kept = byKey(['1', '1.1.1', '2.1']);
  const items = viewItems({ rows: kept, groups: [], groupColumn: null }, keyOf, parentOf, undefined, ALL);
  /**
   * Rows shown as the row model gives them (depth first, unfolded), with their parent row.
   * @param {Item<Line>[]} list Items.
   * @param {string} [parentId] Parent row. Optional.
   * @returns {{ id: string, parentId?: string, original: Item<Line> }[]} Rows.
   */
  const shown = (list: Item<Line>[], parentId?: string): { id: string; parentId?: string; original: Item<Line> }[] =>
    list.flatMap((item) => [{ id: item.id, parentId, original: item }, ...shown(item.children, item.id)]);

  it('the rows kept only; a row under an ancestor out of the filter at the top (it keeps its parent when dropped)', () => {
    expect(dragItemsOf(shown(items))).toEqual([
      { id: '1', depth: 0, parentId: null },
      { id: '1.1.1', depth: 0, parentId: null },
      { id: '2.1', depth: 0, parentId: null },
    ]);
  });

  it('a row under a row kept keeps its level', () => {
    const tree = viewItems({ rows: byKey(['1', '1.1']), groups: [], groupColumn: null }, keyOf, parentOf, undefined, ALL);
    expect(dragItemsOf(shown(tree))).toEqual([
      { id: '1', depth: 0, parentId: null },
      { id: '1.1', depth: 1, parentId: '1' },
    ]);
  });
});

describe('foldedAfter: the rows folded by hand', () => {
  const kept = byKey(['1.1.1']);
  const items = viewItems({ rows: kept, groups: [], groupColumn: null }, keyOf, parentOf, undefined, ALL);
  const keys = new Set(ALL.map(keyOf));

  it('everything unfolded at the start; a row folded, then unfolded', () => {
    const folded = foldedAfter(new Set(), items, { '1': true, '1.1': false, '1.1.1': true }, keys);
    expect([...folded]).toEqual(['1.1']);
    expect([...foldedAfter(folded, items, true, keys)]).toEqual([]);
  });

  it('a row folded then hidden by a filter stays folded while it is in the table; gone from it, it is dropped', () => {
    const others = viewItems({ rows: byKey(['2.1']), groups: [], groupColumn: null }, keyOf, parentOf, undefined, ALL);
    // 1.1 folded, then the filter shows 2.1 only and 2 is folded: 1.1 stays folded.
    const folded = foldedAfter(new Set(['1.1']), others, { '2': false, '2.1': true }, keys);
    expect([...folded].sort()).toEqual(['1.1', '2']);
    // 1.1 deleted from the table: dropped at the next fold.
    expect([...foldedAfter(folded, others, { '2': false, '2.1': true }, new Set(['2', '2.1']))]).toEqual(['2']);
  });
});
