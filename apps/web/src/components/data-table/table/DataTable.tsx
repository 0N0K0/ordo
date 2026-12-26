import { fittedLayout, movedColumnOrder } from './column-fit';
import { dropProjection, withoutDescendants } from '../../tree/tree-dnd';
import { TableSkeleton } from '../../feedback/Skeletons';
import { Group, Paper, Stack, Table, VisuallyHidden, type TableProps, type TableTrProps } from '@mantine/core';
import { closestCenter, DndContext, pointerWithin, type CollisionDetection, type DragEndEvent, type DragMoveEvent, type DragOverEvent, type DragStartEvent, useDroppable } from '@dnd-kit/core';
import { arrayMove, horizontalListSortingStrategy, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

import {
  columnPinningFeature,
  columnResizingFeature,
  columnSizingFeature,
  createColumnHelper,
  createExpandedRowModel,
  rowExpandingFeature,
  tableFeatures,
  useTable,
  type ColumnPinningState,
  type ColumnSizingState,
  type ExpandedState,
  type Updater,
} from '@tanstack/react-table';
import { memo, useCallback, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { sumOf } from '@ordo/shared';

import { ColumnHeaderMenu, type ColumnMove } from '../toolbar/ColumnHeaderMenu';
import { alignAttribute, clampWidth, columnAlign, columnCell, columnOrder, MAX_WIDTH, MIN_WIDTH, toggleSort, withOrder, withVisibility, type ColumnAlign, type ShownColumn } from './data-table';
import { DataViewBar, type DataViewBarProps } from '../toolbar/DataViewBar';
import { GroupHeaderRow } from './GroupHeaderRow';
import { NoMatch } from './NoMatch';
import { bodyLayout, dragItemsOf, foldedAfter, GROUP_PREFIX, hasSubRows, itemIds, manualOrdered, NO_GROUP, viewItems, type DragItem, type GroupItem, type Item, type RowItem } from './table-rows';
import { ROW_ACTIONS_WIDTH } from '../cells/RowActions';
import { GroupFooter, TableFooter } from './TableFooter';
import { hasChosenTotal } from './column-total';
import classes from './DataTable.module.css';
import { AllRowsCheck, ROW_CHECK_WIDTH, RowCheck } from './RowCheck';
import { SelectionBar, type SelectionAction } from '../selection/SelectionBar';
import { selectedLabel } from '../selection/selection-label';
import { useTableHeight } from './table-height';
import { TABLE_SCROLLER_ATTRIBUTE, useStickyHead } from './sticky-head';
import { BulkTableContext } from '../selection/bulk-edit';
import type { RowGroup } from './table-engine';
import type { DataView } from '../views/use-data-view';
import { suppressClickAfterDrop, useDragSensors } from '../../dnd/drag';
import { DragHandle } from '../../dnd/DragHandle';
import { FoldButton } from '../../actions/FoldButton';
import { taggedKey } from '../../../lib/tagged-key';
import { useIsPhone } from '../../../hooks/use-is-phone';
import { ACTIONS_COLUMN, isPinned, pinnedFirst, pinSide, tablePinning, treeColumnId, withPinned, withPinStyle, type CellPin } from './column-pinning';

/** Cell before the columns (selection…): its header, its cell in each row, its width. */
interface LeadingCell<R> {
  header: ReactNode;
  cell: (row: R) => ReactNode;
  width: number;
  /** Its id in the bulk selection: its cells selected and edited together (a toggle). Optional. */
  id?: string;
}

/** Where a dragged row goes: before a row (null: last), under a parent (tree tables, when its level changed). */
export interface RowMove {
  key: string;
  beforeKey: string | null;
  /** New parent (null: top level); undefined: unchanged. */
  parentKey?: string | null;
  /** Group it was dropped in (the key of its value, '' the one without), when it changed; undefined: the same. */
  groupKey?: string;
  /** Group it was dragged from, when it changed group. */
  fromGroupKey?: string;
}

interface DataTableProps<R> extends Omit<TableProps, 'children'> {
  /** Saved views of the table, the current one applied to its rows (useDataView). */
  view: DataView<R>;
  getKey: (row: R) => string;
  /** Content of the cells of a row, by column id. */
  cells: (row: R) => Record<string, ReactNode>;
  /** Actions at the end of a row. Optional. */
  actions?: (row: R) => ReactNode;
  /** Width of the actions column. Optional. Default = ROW_ACTIONS_WIDTH. */
  actionsWidth?: number;
  /** Cell before the columns. Optional. */
  leading?: LeadingCell<R>;
  /** Props of a row (click, style…). Optional. */
  rowProps?: (row: R) => TableTrProps;
  /**
   * What a group heading tells of the state of its rows, after its count (the purchases done of a list), never a total:
   * the totals of a group are in its footer, under its rows. Optional.
   */
  groupSummary?: (rows: R[]) => ReactNode;
  /** Tabs and toolbar of the views (search, filters, sorts, options), minus the view. Optional. */
  bar?: Omit<DataViewBarProps<R>, 'view'>;
  /** Table in a bordered paper (under its toolbar). Optional. Default = false. */
  framed?: boolean;
  /** Shown under the toolbar when the table has no row at all: instead of the table, or above its add row when it has one. Optional. */
  empty?: ReactNode;
  /** Content unfolded under a row, across the table (its details); nothing for none. Optional. */
  details?: (row: R) => ReactNode;
  /** Actions on the rows checked that the columns cannot do (archive, delete…), in a bar under the table. Optional. */
  selectionActions?: (rows: R[], clear: () => void) => SelectionAction[];
  /** Rows checked, told ("3 listes sélectionnées"). Optional. Default = lignes. */
  selectionLabel?: (count: number) => string;
  /**
   * Parent of a row: the rows show as a tree under their parent; a row whose parent is left out by the search or the
   * filter has its ancestors shown above it, toned down (« Hors filtre »), read only, neither counted, totalled, exported
   * nor checked. Optional.
   */
  parentKey?: (row: R) => string | null;
  /**
   * Saves a row dragged by hand (its place, its level in a tree). Optional: without, the order is that of the view
   * (its manual order).
   */
  onMoveRow?: (move: RowMove) => void;
  /**
   * With `onMoveRow`, the place chosen by hand is still kept in the view (its manual order, as without it):
   * `onMoveRow` is only told of a change of group. Optional. Default = false.
   */
  orderInView?: boolean;
  /** Row adding one, at the end of the table (group null) and of each group. Optional. */
  addRow?: (group: RowGroup<R> | null) => ReactNode;
  /** The row is open in the side panel (highlighted). Optional. */
  isActive?: (row: R) => boolean;
  /** The row is archived (dimmed). Optional. */
  isArchived?: (row: R) => boolean;
  /** The row is done, closed or left out (dimmed, as an archived one). Optional. */
  isDone?: (row: R) => boolean;
  /** The row is struck through (its label: a done routine, a cancelled task). Optional. */
  isStruck?: (row: R) => boolean;
  /** The row is read only (shown among the others: no drag, no check, no cell selection). Optional. */
  readOnly?: (row: R) => boolean;
  /** Rows still loading: a skeleton in place of the table. Optional. Default = false. */
  loading?: boolean;
  /** Tabs of the views and toolbar shown (none in a form: a list to tick…). Optional. Default = true. */
  toolbar?: boolean;
  /** Height of its scrolling area at most, in place of the room of the page (a table in a form). Optional. */
  maxHeight?: number | string;
}

/** Props given to each row of the body: its index and its measure (the rows shown are those in view). */
interface RowAttrs {
  'data-index': number;
  ref: (element: HTMLTableRowElement | null) => void;
}

/** A row of the body, rendered with its measure. */
interface Entry {
  key: string;
  render: (attrs: RowAttrs) => ReactNode;
}

/**
 * Rows from which only those in view (and many around) are rendered: below, every row is drawn once and scrolling does
 * nothing (rows full of editors drawn while scrolling would make it jerky). Not lower: a virtual table still draws the
 * rows in view and 40 on each side, about 110 rows.
 */
const VIRTUAL_FROM = 150;
/** Height of a row before it is measured. */
const ROW_ESTIMATE = 37;

const features = tableFeatures({ columnSizingFeature, columnResizingFeature, columnPinningFeature, rowExpandingFeature, expandedRowModel: createExpandedRowModel() });

/** Column of the cells before the columns (drag handle, check box, leading cell) and of the row actions. */
const LEAD_COLUMN = '__lead';
/** Column of the cell of its own a table puts before its columns. */
const LEADING_COLUMN = '__leading';
/** Drag ids of the columns (the rows have theirs). */
const COLUMN_PREFIX = 'col:';
/** Width of the drag handle (and of its room when there is none). */
const HANDLE_WIDTH = 26;

/**
 * Applies a TanStack updater (value or function) to the current value.
 * @param {Updater<T>} updater Updater.
 * @param {T} current Current value.
 * @returns {T} Next value.
 */
function apply<T>(updater: Updater<T>, current: T): T {
  return typeof updater === 'function' ? (updater as (old: T) => T)(current) : updater;
}

// Columns only meet columns (the header under the pointer: widths vary a lot), rows only meet rows.
const collisionDetection: CollisionDetection = (args) => {
  const draggingColumn = String(args.active.id).startsWith(COLUMN_PREFIX);
  const droppableContainers = args.droppableContainers.filter((container) => String(container.id).startsWith(COLUMN_PREFIX) === draggingColumn);
  return draggingColumn ? pointerWithin({ ...args, droppableContainers }) : closestCenter({ ...args, droppableContainers });
};

/**
 * Where a dragged row would land, as in the sidebar tree: the place from the hovered row, the level from the
 * horizontal offset (at most one level below the row above, at least the level of the row below).
 * @param {DragItem[]} items Rows during the drag.
 * @param {string} activeId Dragged row.
 * @param {string} overId Hovered row.
 * @param {number} offsetX Horizontal drag offset in px.
 * @param {boolean} tree Levels can change.
 * @returns {{ depth: number, parentId: string | null } | null} Level and parent row, or null when invalid.
 */
function getProjection(items: DragItem[], activeId: string, overId: string, offsetX: number, tree: boolean) {
  if (!tree) {
    const active = items.find((item) => item.id === activeId);
    return active && items.some((item) => item.id === overId) ? { depth: active.depth, parentId: active.parentId } : null;
  }
  return dropProjection(items, activeId, overId, offsetX, (_, previous, next) => {
    const max = previous ? previous.depth + 1 : 0;
    return { min: Math.min(next?.depth ?? 0, max), max };
  });
}

/**
 * Data table of Ordo, the same for every table: saved views (tabs) with their search, filters, sorts, groups and
 * columns — moved by drag and drop (or their menu), resized by their right edge (double click: fitted to their
 * content), sorted by a click on their header (Shift + click: one more sort), hidden —, exported as CSV or PDF; rows
 * as a tree (sub-rows folded or unfolded), put in order by hand by drag and drop (horizontally: their level), checked
 * for actions on several, their cells selected to edit them together; a row adding one at the end and in each group;
 * totals in its footer. It scrolls both ways in its own area, its header sticking to its top, as tall as the page
 * allows; while the page scrolls, its bar (views, toolbar and their actions, « Nouveau… ») sticks at the top of the
 * page, its header just under it (`useStickyHead`).
 * @param {DataTableProps<R>} props Component props.
 * @returns {JSX.Element} Table.
 */
export function DataTable<R>({
  view,
  getKey,
  cells,
  actions,
  actionsWidth = ROW_ACTIONS_WIDTH,
  leading,
  rowProps,
  groupSummary,
  bar,
  framed = false,
  empty,
  details,
  selectionActions,
  selectionLabel = (count) => selectedLabel(count),
  parentKey,
  onMoveRow,
  orderInView = false,
  addRow,
  isActive,
  isArchived,
  isDone,
  isStruck,
  readOnly,
  loading = false,
  toolbar = true,
  maxHeight: ownHeight,
  className,
  style,
  ...tableProps
}: DataTableProps<R>) {
  const tableRef = useRef<HTMLTableElement>(null);
  const [heightRef, maxHeight] = useTableHeight();
  // The scrolling area as state, not only as a ref: the body's virtualizer looks for it in a layout effect, which runs
  // before React sets the ref of this parent element; set again from the callback ref, the element reaches the body on
  // the next render (before paint), and its virtualizer then observes it. With the ref alone, a long table mounted at
  // once (data arriving after the skeleton) showed no row until something drew it again (a resize).
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const scrollerRef = useCallback(
    /**
     * Keeps the scrolling area: for the height of the table (its ref) and for the virtualizer of the body.
     * @param {HTMLDivElement | null} node Scrolling area, or null when it leaves.
     * @returns {void}
     */
    (node: HTMLDivElement | null) => {
      heightRef.current = node;
      setScroller(node);
    },
    [heightRef],
  );
  // Its bar sticks at the top of the page while it scrolls, its header just under it.
  useStickyHead(scroller);
  // Rows folded by hand: every other row is unfolded (those coming with a filter keystroke too); a row hidden by a filter
  // comes back folded while the table is shown; remembered nowhere.
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const [drag, setDrag] = useState<{ activeId: string; overId: string | null; offsetX: number } | null>(null);
  // Width each column was fitted to: a second double click, the column unchanged, gives back its default width.
  const fitted = useRef(new Map<string, number>());
  const { layout } = view;
  // Columns in the order of the screen: those pinned first.
  const shown = useMemo(() => pinnedFirst(view.shown, layout), [view.shown, layout]);
  // Below the tablet width, only the cells before the columns and the actions stay pinned.
  const narrow = useIsPhone();
  // Without sort, the rows go in the order chosen by hand; dragged when not grouped.
  const manual = view.config !== null && view.sorting.length === 0;
  const draggable = manual && !view.groupColumn;
  // A tree unless shown flat (an option of the view).
  const tree = Boolean(parentKey) && !view.config?.flat;
  const treeKey = tree ? parentKey : undefined;
  // Column carrying the chevron and the indentation of the tree: the one chosen in the view, else the label.
  const treeColumn = tree ? treeColumnId(shown, layout) : null;
  // The place chosen by hand is saved in the view (no own saving, or only of the group).
  const viewOrder = !onMoveRow || orderInView;
  const rank = useMemo(() => new Map((view.config?.manualOrder ?? []).map((key, index) => [key, index])), [view.config?.manualOrder]);
  /**
   * Rows in the order chosen by hand (without sort and without own saving), else as they are.
   * @param {readonly R[]} rows Rows.
   * @returns {R[]} Rows.
   */
  const inOrder = (rows: readonly R[]): R[] => (manual && viewOrder ? manualOrdered(rows, rank, getKey) : [...rows]);
  // Check boxes of the rows, to act on several (a table without its own leading cell).
  const checks = view.rowSelection;
  const bulkTable = useMemo(() => ({ selection: view.selection, keyOf: getKey as (row: unknown) => string, rows: view.rows as readonly unknown[] }), [view.selection, getKey, view.rows]);
  const rowDrag = onMoveRow ? manual || Boolean(view.groupColumn) : draggable;
  const leadWidth = (rowDrag || tree ? HANDLE_WIDTH : 0) + (checks ? ROW_CHECK_WIDTH : 0);
  const hasLead = leadWidth > 0;
  const before = (hasLead ? 1 : 0) + (leading ? 1 : 0);
  const span = shown.length + 1 + before;
  const sensors = useDragSensors('sortable');

  const items = useMemo(
    (): Item<R>[] => viewItems(view, getKey, treeKey, inOrder, view.all),
    // inOrder reads the manual order (rank) and the sort: both in its deps through them.
    [view.rows, view.all, view.groups, view.groupColumn, getKey, treeKey, rank, manual, onMoveRow], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Keys of every row of the table: a row folded and hidden by a filter stays folded only while it is in the table.
  const allKeys = useMemo(() => new Set(view.all.map(getKey)), [view.all, getKey]);
  const expanded = useMemo((): ExpandedState => (folded.size ? Object.fromEntries(itemIds(items).flatMap((id) => (folded.has(id) ? [] : [[id, true]]))) : true), [folded, items]);

  const columns = useMemo(() => {
    const helper = createColumnHelper<typeof features, Item<R>>();
    return helper.columns([
      ...(hasLead ? [helper.display({ id: LEAD_COLUMN, size: leadWidth, enableResizing: false, header: () => null, cell: () => null })] : []),
      ...(leading ? [helper.display({ id: LEADING_COLUMN, size: leading.width, enableResizing: false, header: () => null, cell: () => null })] : []),
      ...shown.map((column) => helper.display({ id: column.id, header: column.label, size: column.width, minSize: MIN_WIDTH, maxSize: MAX_WIDTH, cell: () => null })),
      helper.display({ id: ACTIONS_COLUMN, size: actionsWidth, enableResizing: false, header: () => null, cell: () => null }),
    ]);
  }, [hasLead, leadWidth, leading, shown, actionsWidth]);
  const columnSizing = useMemo(() => Object.fromEntries(shown.map((column) => [column.id, column.width])), [shown]);
  const columnPinning = useMemo(
    (): ColumnPinningState =>
      tablePinning({
        lead: [...(hasLead ? [LEAD_COLUMN] : []), ...(leading ? [LEADING_COLUMN] : [])],
        columns: shown.filter((column) => isPinned(layout, column.id)).map((column) => column.id),
        end: [ACTIONS_COLUMN],
        narrow,
      }),
    [hasLead, leading, shown, layout, narrow],
  );

  const table = useTable({
    features,
    columns,
    data: items,
    getRowId: (item) => item.id,
    getSubRows: (item) => item.children,
    // Rows change with every filter keystroke: keep what was folded.
    autoResetExpanded: false,
    columnResizeMode: 'onChange',
    state: { columnSizing, columnPinning, expanded },
    onColumnSizingChange: (updater) => {
      const sizing = apply(updater, columnSizing as ColumnSizingState);
      view.setLayout({ ...layout, columnSizing: { ...layout.columnSizing, ...Object.fromEntries(Object.entries(sizing).map(([id, size]) => [id, clampWidth(size)])) } });
    },
    onExpandedChange: (updater) => {
      const next = apply(updater, expanded);
      setFolded((current) => foldedAfter(current, items, next, allKeys));
    },
  });

  // A row of the table has sub-rows: the cell of the tree of the others keeps the place of the chevron.
  const foldable = tree && hasSubRows(items);

  const lastStart = columnPinning.start.at(-1);
  const leadIds = columnPinning.start.filter((id) => id === LEAD_COLUMN || id === LEADING_COLUMN);
  // Width of the cells pinned before the columns: the content of a row across the columns stays after them.
  const beforeWidth = sumOf(leadIds, (id) => table.getColumn(id)?.getSize() ?? 0);
  /**
   * Attributes of the cells of a column pinned while the table scrolls sideways (the cells before the columns, the
   * columns pinned, the actions), none for the others: its side, its offset (TanStack), and the line separating the last
   * one of each side from the columns scrolling.
   * @param {string} id Column.
   * @returns {CellPin} Attributes.
   */
  const pinOf = (id: string): CellPin => {
    const column = table.getColumn(id);
    const side = column?.getIsPinned();
    if (!column || !side) return {};
    const edge = side === 'start' ? id === lastStart : Boolean(actions);
    return {
      'data-pinned': side,
      ...(edge && { 'data-pin-edge': true as const }),
      style: side === 'start' ? { insetInlineStart: column.getStart('start') } : { insetInlineEnd: column.getAfter('end') },
    };
  };
  /**
   * Attributes of a cell spanning the cells before the columns (a footer, an add row): pinned at the start as they are.
   * @returns {CellPin} Attributes.
   */
  const leadPin = (): CellPin => {
    const pins = leadIds.map(pinOf);
    return pins.length ? { 'data-pinned': 'start', ...(pins.some((pin) => pin['data-pin-edge']) && { 'data-pin-edge': true as const }), style: { insetInlineStart: 0 } } : {};
  };

  const order = columnOrder(view.columns, layout);
  const visibleRows = table.getRowModel().rows;
  const dataRows = visibleRows.filter((row) => row.original.kind === 'row');
  // While a row is dragged, its unfolded sub-rows are hidden: they move with it.
  /**
   * Groups a row is in (its level), to indent it by its own level only.
   * @param {{ original: Item<R> }} row Row.
   * @returns {number} Level.
   */
  const levelOf = (row: { original: Item<R> }) => (row.original.kind === 'row' ? row.original.level : 0);
  // The rows kept only: an ancestor out of the filter is neither dragged, nor a place, nor a parent.
  const allDragItems: DragItem[] = dragItemsOf(dataRows);
  // Key of the data of each row shown (a row in several groups has a row in each).
  const keyOfId = new Map(dataRows.map((row) => [row.id, (row.original as RowItem<R>).key]));
  /**
   * Key of the data of a row shown.
   * @param {string} id Row id.
   * @returns {string} Key.
   */
  const keyOf = (id: string) => keyOfId.get(id) ?? id;
  const dragItems = drag ? withoutDescendants(allDragItems, drag.activeId) : allDragItems;
  const draggedAlong = new Set(drag ? allDragItems.filter((item) => !dragItems.includes(item)).map((item) => item.id) : []);
  const projection = drag?.overId ? getProjection(dragItems, drag.activeId, drag.overId, drag.offsetX, tree && Boolean(onMoveRow)) : null;

  /**
   * Moves a column to the start, the end, or by one shown column.
   * @param {string} id Column.
   * @param {ColumnMove} where Where.
   * @returns {void}
   */
  const moveColumn = (id: string, where: ColumnMove) => view.setLayout(withOrder(view.columns, layout, movedColumnOrder(order, pinSide(shown, layout, id), id, where)));

  /**
   * Fits a column to its content, or gives it back its default width when it already is.
   * @param {ShownColumn<R>} column Column.
   * @param {number} index Index among the shown columns.
   * @returns {void}
   */
  const fitColumn = (column: ShownColumn<R>, index: number) => tableRef.current && view.setLayout(fittedLayout(tableRef.current, layout, column, before + index, fitted.current));

  // Group of each row shown, and the first row of each group (a row dropped on its heading goes there).
  const groupOfRow = new Map<string, string>();
  const firstOfGroup = new Map<string, string>();
  {
    const path: { key: string; depth: number }[] = [];
    for (const row of visibleRows) {
      while (path.length && path[path.length - 1].depth >= row.depth) path.pop();
      if (row.original.kind === 'group') path.push({ key: row.original.group.key, depth: row.depth });
      else if (path.length) {
        const current = path[path.length - 1].key;
        groupOfRow.set(row.id, current);
        // A row dropped on the heading goes before its first row kept (not an ancestor out of the filter).
        if (!firstOfGroup.has(current) && !row.original.outside) firstOfGroup.set(current, row.id);
      }
    }
  }

  /**
   * Moves a dragged column, or a dragged row with its sub-rows: vertically to choose its place, horizontally its level
   * (in a tree).
   * @param {DragEndEvent} event Drop.
   * @returns {void}
   */
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setDrag(null);
    suppressClickAfterDrop();
    if (!over) return;
    const activeId = String(active.id);
    if (activeId.startsWith(COLUMN_PREFIX)) {
      if (active.id === over.id) return;
      const from = activeId.slice(COLUMN_PREFIX.length);
      const to = String(over.id).slice(COLUMN_PREFIX.length);
      // A column moves among those of its side only (pinned or not), as from its menu.
      if (isPinned(layout, from) !== isPinned(layout, to)) return;
      view.setLayout(withOrder(view.columns, layout, arrayMove(order, order.indexOf(from), order.indexOf(to))));
      return;
    }
    const overId = String(over.id);
    // Dropped on the heading of a group: first in it.
    if (overId.startsWith(GROUP_PREFIX)) {
      const groupKey = overId.slice(GROUP_PREFIX.length);
      const fromGroupKey = groupOfRow.get(activeId);
      const first = firstOfGroup.get(groupKey);
      if (groupKey !== fromGroupKey) onMoveRow?.({ key: keyOf(activeId), beforeKey: first ? keyOf(first) : null, groupKey, ...(fromGroupKey !== undefined && { fromGroupKey }) });
      return;
    }
    if (!projection) return;
    const original = dragItems.find((item) => item.id === activeId)!;
    const moved = arrayMove(
      dragItems,
      dragItems.findIndex((item) => item.id === activeId),
      dragItems.findIndex((item) => item.id === over.id),
    );
    const reparented = projection.parentId !== original.parentId;
    if (!reparented && over.id === activeId) return;
    const index = moved.findIndex((item) => item.id === activeId);
    const next = moved[index + 1];
    const groupKey = groupOfRow.get(overId);
    const changedGroup = groupKey !== undefined && groupKey !== groupOfRow.get(activeId);
    if (viewOrder) {
      // Saved in the view (when shown without sort): the rows hidden by the filters keep their place after.
      if (manual) {
        const keys = [...new Set(moved.map((item) => keyOf(item.id)))];
        const others = (view.config?.manualOrder ?? []).filter((key) => !keys.includes(key));
        view.change((current) => ({ ...current, manualOrder: [...keys, ...others] }));
      }
      // Its own saving only told of the new group.
      if (onMoveRow && changedGroup) onMoveRow({ key: keyOf(activeId), beforeKey: next ? keyOf(next.id) : null, groupKey, fromGroupKey: groupOfRow.get(activeId) });
      return;
    }
    if (!onMoveRow) return;
    // Placed before the row now following it; the parent only changes when the level changed (a sub-row shown alone
    // by a filter keeps its hidden parent).
    onMoveRow({
      key: keyOf(activeId),
      beforeKey: next ? keyOf(next.id) : null,
      ...(reparented && { parentKey: projection.parentId ? keyOf(projection.parentId) : null }),
      ...(changedGroup && { groupKey, fromGroupKey: groupOfRow.get(activeId) }),
    });
    // The new parent opens to show its new sub-row.
    if (projection.parentId) {
      const parentRowId = projection.parentId;
      setFolded((current) => new Set([...current].filter((id) => id !== parentRowId)));
    }
  };

  /**
   * Row adding one, across the table: its content stays after the cells pinned before it while the table scrolls sideways.
   * @param {RowGroup<R> | null} group Group it adds to (null: the table).
   * @param {ReactNode} content Its content.
   * @returns {Entry} Row.
   */
  const addRowOf = (group: RowGroup<R> | null, content: ReactNode): Entry => {
    const key = taggedKey('add', group?.key ?? '');
    return {
      key,
      render: (attrs) => (
        <Table.Tr key={key} {...attrs} className={classes.addRow}>
          {before > 0 && <Table.Td colSpan={before} {...leadPin()} />}
          <Table.Td colSpan={shown.length + 1} className={classes.acrossCell}>
            <div className={classes.stuckStart} style={{ '--stuck-start': `${beforeWidth}px` } as CSSProperties}>
              {content}
            </div>
          </Table.Td>
        </Table.Tr>
      ),
    };
  };

  const footer = view.config?.footer ?? null;
  const slots = bodyLayout<R, (typeof visibleRows)[number], ReactNode>(visibleRows, {
    skip: (id) => draggedAlong.has(id),
    details: (data) => details?.(data),
    add: (group) => addRow?.(group),
    // A footer under each group once a total is chosen in the footer of the table.
    footer: hasChosenTotal(shown, footer),
    // The end of the table adds one without group: not grouped, or grouped as a tree without the group without shown.
    endAdd: !view.groupColumn || Boolean(view.groupColumn.groupTree && !visibleRows.some((row) => row.id === `${GROUP_PREFIX}${NO_GROUP}`)),
  });
  /**
   * Heading of a group.
   * @param {(typeof visibleRows)[number]} row Its row.
   * @param {GroupItem<R>} item Its group.
   * @returns {Entry} Row.
   */
  const groupEntry = (row: (typeof visibleRows)[number], item: GroupItem<R>): Entry => ({
    key: row.id,
    render: (attrs) => (
      <GroupHeading
        key={row.id}
        id={row.id}
        droppable={rowDrag && Boolean(onMoveRow)}
        attrs={attrs}
        label={item.group.label}
        color={item.color}
        depth={item.level}
        count={item.group.rows.length}
        summary={groupSummary?.(item.group.rows)}
        span={span}
        collapsed={!row.getIsExpanded()}
        onToggle={row.getToggleExpandedHandler()}
      />
    ),
  });
  /**
   * Footer of a group: the totals chosen, over every row of the group (those of its sub-groups too).
   * @param {GroupItem<R>} item Its group.
   * @returns {Entry} Row.
   */
  const footerEntry = (item: GroupItem<R>): Entry => {
    const key = taggedKey('footer', item.id);
    return {
      key,
      render: (attrs) => (
        <GroupFooter key={key} trProps={{ ...attrs }} shown={shown} rows={item.group.rows} totals={footer ?? {}} label={item.group.label} before={before} after={1} pinOf={pinOf} leadPin={leadPin()} uncounted={view.uncounted} />
      ),
    };
  };
  /**
   * Details unfolded under a row, across the table: they stay at the start of the visible area while it scrolls sideways.
   * @param {(typeof visibleRows)[number]} row Its row.
   * @param {ReactNode} content Its details.
   * @returns {Entry} Row.
   */
  const detailsEntry = (row: (typeof visibleRows)[number], content: ReactNode): Entry => {
    const detailsKey = taggedKey('details', row.id);
    return {
      key: detailsKey,
      render: (attrs) => (
        <Table.Tr key={detailsKey} {...attrs} className={classes.details}>
          <Table.Td colSpan={span} className={`${classes.acrossCell} ${classes.detailsCell}`}>
            <div className={classes.stuckStart}>{content}</div>
          </Table.Td>
        </Table.Tr>
      ),
    };
  };
  /**
   * Row of data.
   * @param {(typeof visibleRows)[number]} row Its row.
   * @param {RowItem<R>} item Its data.
   * @returns {Entry} Row.
   */
  const rowEntry = (row: (typeof visibleRows)[number], item: RowItem<R>): Entry => {
    const data = item.row;
    const key = item.key;
    // An ancestor left out by the view: shown for its place only, read only.
    const outside = item.outside ?? false;
    const locked = outside || (readOnly?.(data) ?? false);
    const depth = row.id === drag?.activeId && projection ? projection.depth : row.depth - levelOf(row);
    return {
      key: row.id,
      render: (attrs) => {
        // An ancestor out of the filter: the read-only cells of its columns (`columnCell`), never the editors of the table.
        const content = outside ? {} : cells(data);
        /**
         * Content of a cell: from the table's `cells`, else the column's own (a shared column).
         * @param {ShownColumn<R>} column Column.
         * @returns {ReactNode} Content.
         */
        const cellOf = (column: ShownColumn<R>) => (column.id in content ? content[column.id] : columnCell(column, data));
        return (
          <DataRow
            key={row.id}
            id={row.id}
            attrs={attrs}
            draggable={rowDrag && !locked}
            dropTarget={projection?.parentId === row.id}
            active={isActive?.(data) ?? false}
            archived={isArchived?.(data) ?? false}
            done={isDone?.(data) ?? false}
            struck={isStruck?.(data) ?? false}
            outside={outside}
            checked={checks?.isChecked(key) ?? false}
            rowProps={rowProps?.(data) ?? {}}
          >
            {(handle) => (
              <>
                {hasLead && (
                  <Table.Td px={4} {...pinOf(LEAD_COLUMN)} onClick={(event) => event.stopPropagation()}>
                    <Group gap={2} wrap="nowrap">
                      {(rowDrag || tree) && handle}
                      {checks && (locked ? <span style={{ width: ROW_CHECK_WIDTH - 8, flex: 'none' }} /> : <RowCheck selection={checks} rowKey={key} name={view.shown[0]?.text?.(data) || undefined} />)}
                    </Group>
                  </Table.Td>
                )}
                {leading && (
                  <Table.Td px={4} {...pinOf(LEADING_COLUMN)} {...(leading.id && !locked ? view.cellProps(leading.id, key) : {})}>
                    {!outside && leading.cell(data)}
                  </Table.Td>
                )}
                {shown.map((column) => {
                  const first = column.id === treeColumn;
                  const pin = pinOf(column.id);
                  return (
                    <Table.Td
                      key={column.id}
                      className={first ? `${classes.cell} ${classes.titleCell}` : classes.cell}
                      {...withPinStyle(pin, first ? ({ '--row-depth': depth } as CSSProperties) : undefined)}
                      {...alignAttribute(first ? 'start' : columnAlign(column))}
                      ff={column.numeric ? 'monospace' : undefined}
                      {...(locked ? {} : view.cellProps(column.id, key))}
                    >
                      {first ? (
                        <Group gap={4} wrap="nowrap" style={{ minWidth: 0, width: '100%' }}>
                          {row.getCanExpand() ? (
                            <FoldButton expanded={row.getIsExpanded()} about="les sous-éléments" inRow onToggle={() => row.toggleExpanded()} />
                          ) : (
                            // Aligned on its folding siblings: only when some row of the table folds.
                            foldable && <span className={classes.chevronSpacer} />
                          )}
                          <div style={{ minWidth: 0, flex: 1 }}>
                            {cellOf(column)}
                            {outside && <VisuallyHidden> (hors filtre)</VisuallyHidden>}
                          </div>
                        </Group>
                      ) : (
                        cellOf(column)
                      )}
                    </Table.Td>
                  );
                })}
                <Table.Td {...pinOf(ACTIONS_COLUMN)} onClick={(event) => event.stopPropagation()}>
                  {actions?.(data)}
                </Table.Td>
              </>
            )}
          </DataRow>
        );
      },
    };
  };
  const entries: Entry[] = slots.map((slot) => {
    if (slot.kind === 'group') return groupEntry(slot.row, slot.item);
    if (slot.kind === 'row') return rowEntry(slot.row, slot.item);
    if (slot.kind === 'details') return detailsEntry(slot.row, slot.content);
    if (slot.kind === 'add') return addRowOf(slot.group, slot.content);
    return footerEntry(slot.item);
  });

  const headers = table.getHeaderGroups()[0]?.headers ?? [];
  const tableElement = (
    // Scrolling both ways inside its own area, its header sticking to the top of it.
    <div ref={scrollerRef} className={classes.scroller} style={{ maxHeight: ownHeight ?? maxHeight }} {...{ [TABLE_SCROLLER_ATTRIBUTE]: true }}>
      {/* The drag context renders accessibility nodes: it wraps the table, not sits inside it. */}
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={({ active }: DragStartEvent) => {
          const id = String(active.id);
          if (!id.startsWith(COLUMN_PREFIX)) setDrag({ activeId: id, overId: id, offsetX: 0 });
        }}
        onDragMove={({ delta }: DragMoveEvent) => setDrag((current) => current && { ...current, offsetX: delta.x })}
        onDragOver={({ over }: DragOverEvent) => setDrag((current) => current && { ...current, overId: over ? String(over.id) : null })}
        onDragEnd={handleDragEnd}
        onDragCancel={() => {
          setDrag(null);
          suppressClickAfterDrop();
        }}
      >
        <Table
          ref={tableRef}
          stickyHeader
          highlightOnHover
          {...tableProps}
          className={[classes.table, className].filter(Boolean).join(' ')}
          data-checking={(checks && checks.keys.some((key) => checks.isChecked(key))) || undefined}
          style={{ width: table.getTotalSize(), ...(typeof style === 'object' ? style : {}) }}
        >
          <Table.Thead className={classes.head}>
            <SortableContext items={shown.map((column) => `${COLUMN_PREFIX}${column.id}`)} strategy={horizontalListSortingStrategy}>
              <Table.Tr>
                {headers.map((header) => {
                  const id = header.column.id;
                  if (id === LEAD_COLUMN) {
                    return (
                      <Table.Th key={header.id} px={4} {...withPinStyle(pinOf(id), { width: header.column.getSize() })} data-reveal-host>
                        <Group gap={2} wrap="nowrap">
                          {(rowDrag || tree) && <span className={classes.handleSpacer} />}
                          {checks && <AllRowsCheck selection={checks} />}
                        </Group>
                      </Table.Th>
                    );
                  }
                  if (id === LEADING_COLUMN) {
                    return (
                      <Table.Th key={header.id} px={4} {...withPinStyle(pinOf(id), { width: header.column.getSize() })}>
                        {leading?.header}
                      </Table.Th>
                    );
                  }
                  if (id === ACTIONS_COLUMN) return <Table.Th key={header.id} {...withPinStyle(pinOf(id), { width: header.column.getSize() })} />;
                  const index = shown.findIndex((column) => column.id === id);
                  const column = shown[index];
                  // A column moves among those of its side (pinned or not).
                  const side = pinSide(shown, layout, id);
                  const pinned = isPinned(layout, id);
                  const sort = view.sorting.find((item) => item.id === id);
                  const sortable = Boolean(column.sortValue);
                  return (
                    <HeaderCell key={header.id} id={id} width={header.column.getSize()} align={id === treeColumn ? 'start' : columnAlign(column)} sort={sort} pin={pinOf(id)}>
                      <Group gap={2} wrap="nowrap" className={classes.headerContent}>
                        {sortable ? (
                          <button type="button" className={classes.sortButton} onClick={(event) => view.setSorting(toggleSort(view.sorting, id, event.shiftKey))}>
                            <span className={classes.label}>{column.label}</span>
                            {sort && (
                              <span className={classes.sortMark}>
                                {sort.desc ? '↓' : '↑'}
                                {view.sorting.length > 1 && <sub>{view.sorting.findIndex((item) => item.id === id) + 1}</sub>}
                              </span>
                            )}
                          </button>
                        ) : (
                          <span className={classes.label}>{column.label}</span>
                        )}
                        <span className={classes.headerMenu} data-reveal>
                          <ColumnHeaderMenu
                            label={column.label}
                            sort={sortable ? (sort ?? null) : undefined}
                            onSortBy={(desc) => view.setSorting(desc === null ? view.sorting.filter((item) => item.id !== id) : [{ id, desc }])}
                            {...view.columnExtras(id)}
                            onHide={column.locked ? undefined : () => view.setLayout(withVisibility(view.columns, layout, id, false))}
                            index={side.findIndex((item) => item.id === id)}
                            count={side.length}
                            onMove={(where) => moveColumn(id, where)}
                            pinned={pinned}
                            onPin={() => view.setLayout(withPinned(layout, id, !pinned))}
                          />
                        </span>
                      </Group>
                      <div
                        role="separator"
                        aria-orientation="vertical"
                        aria-label={`Redimensionner la colonne « ${column.label} »`}
                        className={classes.resizer}
                        data-resizing={header.column.getIsResizing() || undefined}
                        onPointerDown={(event) => event.stopPropagation()}
                        onMouseDown={header.getResizeHandler()}
                        onTouchStart={header.getResizeHandler()}
                        onDoubleClick={() => fitColumn(column, index)}
                      />
                    </HeaderCell>
                  );
                })}
              </Table.Tr>
            </SortableContext>
          </Table.Thead>
          <SortableContext items={rowDrag ? dragItems.map((item) => item.id) : []} strategy={verticalListSortingStrategy}>
            <Table.Tbody>
              <TableBody entries={entries} scrollElement={scroller} span={span} />
            </Table.Tbody>
          </SortableContext>
          {view.config?.footer && (
            <TableFooter
              shown={shown}
              rows={view.rows}
              totals={view.config.footer}
              onChange={(totals) => view.change((current) => ({ ...current, footer: totals }))}
              before={before}
              after={1}
              pinOf={pinOf}
              leadPin={leadPin()}
              uncounted={view.uncounted}
            />
          )}
        </Table>
      </DndContext>
    </div>
  );

  /**
   * Content under the toolbar: loading, empty (with the add row of the table, when it has one), nothing kept, or the table.
   * @returns {ReactNode} Content.
   */
  const content = () => {
    if (!view.config || loading) return <TableSkeleton />;
    const table = framed ? (
      <Paper withBorder radius="md" style={{ overflow: 'hidden' }}>
        {tableElement}
      </Paper>
    ) : (
      tableElement
    );
    if (view.total === 0) {
      const none = empty ?? <NoMatch view={view} />;
      // No row at all: its add row stays offered, under the empty state, as when it has rows.
      return slots.some((slot) => slot.kind === 'add') ? (
        <Stack gap="sm">
          {none}
          {table}
        </Stack>
      ) : (
        none
      );
    }
    if (view.rows.length === 0) return <NoMatch view={view} />;
    return table;
  };

  // Rows checked, for the actions of the bar.
  const checked = checks ? view.rows.filter((row) => checks.isChecked(getKey(row))) : [];
  /**
   * Unchecks every row.
   * @returns {void}
   */
  const clear = () => checks?.check(checks.keys, false);
  return (
    // Its cells save their edits on its selection (useBulkTable).
    <BulkTableContext.Provider value={bulkTable}>
      <Stack gap="sm">
        {toolbar && <DataViewBar view={view} tree={Boolean(parentKey)} exportRows={{ getKey, parentKey: treeKey, viewOrder }} {...bar} />}
        {content()}
        {selectionActions && checked.length > 0 && <SelectionBar label={selectionLabel(checked.length)} actions={selectionActions(checked, clear)} onClear={clear} selectionKey={checked.map(getKey).sort().join(' ')} />}
      </Stack>
    </BulkTableContext.Provider>
  );
}

interface HeaderCellProps {
  id: string;
  width: number;
  /** Attributes of the cell when its column is pinned. */
  pin: CellPin;
  /** Alignment of its column. */
  align: ColumnAlign;
  sort: { desc: boolean } | undefined;
  children: ReactNode;
}

/**
 * Header of a column, dragged to move the column.
 * @param {HeaderCellProps} props Component props.
 * @returns {JSX.Element} Header cell.
 */
function HeaderCell({ id, width, pin, align, sort, children }: HeaderCellProps) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: `${COLUMN_PREFIX}${id}` });
  return (
    <Table.Th
      ref={setNodeRef}
      {...withPinStyle(pin, { width, transform: CSS.Translate.toString(transform), transition })}
      className={classes.header}
      data-reveal-host
      data-dragging={isDragging || undefined}
      {...alignAttribute(align)}
      aria-sort={sort ? (sort.desc ? 'descending' : 'ascending') : undefined}
      title="Glisser pour déplacer la colonne"
      {...listeners}
    >
      {children}
    </Table.Th>
  );
}

interface DataRowProps {
  id: string;
  /** Its index and measure in the body. */
  attrs: RowAttrs;
  draggable: boolean;
  /** Future parent of the dragged row. */
  dropTarget: boolean;
  active: boolean;
  archived: boolean;
  done: boolean;
  /** Its label struck through. */
  struck: boolean;
  /** An ancestor left out by the view (toned down, « Hors filtre »). */
  outside: boolean;
  checked: boolean;
  rowProps: TableTrProps;
  /** Cells, receiving the drag handle to place in the first cell. */
  children: (handle: ReactNode) => ReactNode;
}

/**
 * Row of data, dragged by its handle when put in order by hand (with its sub-rows, to another place or level;
 * keyboard too).
 * @param {DataRowProps} props Component props.
 * @returns {JSX.Element} Row.
 */
function DataRow({ id, attrs, draggable, dropTarget, active, archived, done, struck, outside, checked, rowProps, children }: DataRowProps) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id, disabled: !draggable });
  const { className, style, ...props } = rowProps;
  const handle = draggable ? (
    <DragHandle
      hint="Déplacer (horizontalement : son niveau)"
      size="sm"
      className={classes.handle}
      reveal
      activator={setActivatorNodeRef}
      attributes={attributes}
      listeners={listeners}
      dragging={isDragging}
    />
  ) : (
    <span className={classes.handleSpacer} />
  );
  return (
    <Table.Tr
      {...props}
      data-index={attrs['data-index']}
      ref={(element: HTMLTableRowElement | null) => {
        setNodeRef(element);
        attrs.ref(element);
      }}
      className={[classes.row, className].filter(Boolean).join(' ')}
      data-reveal-host
      // Vertical only: the level being chosen shows through the indentation.
      style={{ ...(typeof style === 'object' ? style : {}), transform: CSS.Translate.toString(transform && { ...transform, x: 0 }), transition }}
      data-active={active || undefined}
      data-archived={archived || undefined}
      data-done={done || undefined}
      data-struck={struck || undefined}
      data-outside={outside || undefined}
      title={outside ? 'Hors filtre' : props.title}
      data-selected={checked || undefined}
      data-dragging={isDragging || undefined}
      data-drop-target={dropTarget || undefined}
    >
      {children(handle)}
    </Table.Tr>
  );
}

interface GroupHeadingProps {
  id: string;
  /** Rows can be dropped on it (into its group). */
  droppable: boolean;
  attrs: RowAttrs;
  label: string;
  color: string | null;
  /** Its depth in a tree of groups. */
  depth: number;
  count: number;
  summary?: ReactNode;
  span: number;
  collapsed: boolean;
  onToggle: () => void;
}

/**
 * Heading of a group, on which a dragged row can be dropped to go into the group.
 * @param {GroupHeadingProps} props Component props.
 * @returns {JSX.Element} Row.
 */
function GroupHeading({ id, droppable, attrs, ...heading }: GroupHeadingProps) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: !droppable });
  return (
    <GroupHeaderRow
      {...heading}
      trProps={{
        'data-index': attrs['data-index'],
        'data-drop-target': (droppable && isOver) || undefined,
        ref: (element: HTMLTableRowElement | null) => {
          setNodeRef(element);
          attrs.ref(element);
        },
      }}
    />
  );
}

/** Measure of a row of a table that is not virtual (nothing measured). */
const NO_MEASURE = () => undefined;

/**
 * A row of the body, drawn again only when it changes (not while the table scrolls).
 * @param {{ entry: Entry, index: number, measure: (element: HTMLTableRowElement | null) => void }} props Row, its index, its measure.
 * @returns {ReactNode} Row.
 */
const EntryRow = memo(function EntryRow({ entry, index, measure }: { entry: Entry; index: number; measure: (element: HTMLTableRowElement | null) => void }) {
  return entry.render({ 'data-index': index, ref: measure });
});

/**
 * Body of a table: its rows, only those in view for a long table (measured as they show, the others standing as their
 * height). Its own component: scrolling draws it again, not the table, and only the rows that come into view.
 * @param {{ entries: Entry[], scrollElement: HTMLDivElement | null, span: number }} props Rows, scrolling area (null until it is
 * set: the body is drawn again then), cells of a row.
 * @returns {JSX.Element} Rows.
 */
function TableBody({ entries, scrollElement, span }: { entries: Entry[]; scrollElement: HTMLDivElement | null; span: number }) {
  const virtual = entries.length > VIRTUAL_FROM;
  const virtualizer = useVirtualizer({
    count: virtual ? entries.length : 0,
    getScrollElement: () => scrollElement,
    estimateSize: () => ROW_ESTIMATE,
    overscan: 40,
    getItemKey: (index) => entries[index]?.key ?? index,
  });
  if (!virtual) return entries.map((entry, index) => <EntryRow key={entry.key} entry={entry} index={index} measure={NO_MEASURE} />);
  const virtualRows = virtualizer.getVirtualItems();
  const paddingTop = virtualRows.length ? virtualRows[0].start : 0;
  const paddingBottom = virtualRows.length ? virtualizer.getTotalSize() - virtualRows[virtualRows.length - 1].end : 0;
  return (
    <>
      {paddingTop > 0 && (
        <tr aria-hidden style={{ height: paddingTop }}>
          <td colSpan={span} style={{ padding: 0, border: 0 }} />
        </tr>
      )}
      {virtualRows.map((virtualRow) => {
        const entry = entries[virtualRow.index];
        return <EntryRow key={entry.key} entry={entry} index={virtualRow.index} measure={virtualizer.measureElement} />;
      })}
      {paddingBottom > 0 && (
        <tr aria-hidden style={{ height: paddingBottom }}>
          <td colSpan={span} style={{ padding: 0, border: 0 }} />
        </tr>
      )}
    </>
  );
}
