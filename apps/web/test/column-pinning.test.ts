import { describe, expect, it } from 'vitest';
import { tableViewConfig, viewColumnLayout, type ColumnLayout } from '@ordo/shared';
import { isPinned, pinnedFirst, pinSide, tablePinning, treeColumnId, withPinned } from '../src/components/data-table/table/column-pinning';
import { movedColumnOrder } from '../src/components/data-table/table/column-fit';

/**
 * Layout of a view with some settings.
 * @param {Partial<ColumnLayout>} layout Settings.
 * @returns {ColumnLayout} Layout.
 */
const layoutOf = (layout: Partial<ColumnLayout>): ColumnLayout => viewColumnLayout(tableViewConfig(layout));

const shown = [{ id: 'label', locked: true }, { id: 'due' }, { id: 'state' }, { id: 'amount' }];

describe('pinned columns: kept in the view, shown first', () => {
  it('pins and unpins a column, the others kept', () => {
    const pinned = withPinned(layoutOf({ pinnedColumns: ['state'] }), 'due', true);
    expect(pinned.pinnedColumns).toEqual(['state', 'due']);
    expect(isPinned(pinned, 'due')).toBe(true);
    expect(withPinned(pinned, 'state', false).pinnedColumns).toEqual(['due']);
  });

  it('the pinned columns come first, in their order among the columns, then the others in theirs', () => {
    const layout = layoutOf({ pinnedColumns: ['amount', 'due'] });
    expect(pinnedFirst(shown, layout).map((column) => column.id)).toEqual(['due', 'amount', 'label', 'state']);
  });

  it('a pinned column that is hidden or unknown changes nothing', () => {
    expect(pinnedFirst(shown, layoutOf({ pinnedColumns: ['gone'] })).map((column) => column.id)).toEqual(['label', 'due', 'state', 'amount']);
  });

  it('a column moves from its menu among those of its side only', () => {
    const layout = layoutOf({ pinnedColumns: ['state'] });
    const order = ['label', 'due', 'state', 'amount'];
    const screen = pinnedFirst(shown, layout);
    expect(pinSide(screen, layout, 'label').map((column) => column.id)).toEqual(['label', 'due', 'amount']);
    expect(pinSide(screen, layout, 'state').map((column) => column.id)).toEqual(['state']);
    // « À gauche » of « Montant » goes before « Échéance », its neighbour among the columns not pinned.
    expect(movedColumnOrder(order, pinSide(screen, layout, 'amount'), 'amount', 'left')).toEqual(['label', 'amount', 'due', 'state']);
  });
});

describe('column of the tree: chosen in the view, else the label', () => {
  it('the label by default', () => {
    expect(treeColumnId(shown, layoutOf({}))).toBe('label');
  });

  it('the column chosen when it is shown', () => {
    expect(treeColumnId(shown, layoutOf({ treeColumn: 'state' }))).toBe('state');
  });

  it('a hidden or unknown column chosen falls back on the label', () => {
    expect(treeColumnId(shown, layoutOf({ treeColumn: 'hidden' }))).toBe('label');
  });

  it('without a label, the locked column, else the first one shown', () => {
    expect(treeColumnId([{ id: 'name' }, { id: 'title', locked: true }], layoutOf({}))).toBe('title');
    expect(treeColumnId([{ id: 'name' }, { id: 'due' }], layoutOf({ treeColumn: 'gone' }))).toBe('name');
    expect(treeColumnId([], layoutOf({}))).toBeNull();
  });
});

describe('tablePinning: what TanStack pins', () => {
  const parts = { lead: ['__lead', '__leading'], columns: ['due', 'amount'], end: ['__actions'] };

  it('on the left the check box and the cells before the columns, then the pinned columns; on the right the actions', () => {
    expect(tablePinning({ ...parts, narrow: false })).toEqual({ start: ['__lead', '__leading', 'due', 'amount'], end: ['__actions'] });
  });

  it('below the tablet width, only the check box and the actions stay pinned', () => {
    expect(tablePinning({ ...parts, narrow: true })).toEqual({ start: ['__lead', '__leading'], end: ['__actions'] });
  });
});
