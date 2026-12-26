import type { ColumnLayout } from '@ordo/shared';
import type { ColumnPinningState } from '@tanstack/react-table';
import type { CSSProperties } from 'react';
import { toggledInList } from '../../../lib/sets';

/** Column of the row actions of a data table, after its columns: always pinned on the right. */
export const ACTIONS_COLUMN = '__actions';

/** Attributes of a pinned cell: its side, its offset, whether it is the last on its side (its separating line). */
export interface CellPin {
  'data-pinned'?: 'start' | 'end';
  'data-pin-edge'?: true;
  style?: CSSProperties;
}

/** What pins a column, or no longer: its header menu and the list of the columns. */
export const PIN_LABELS = { pin: 'Figer la colonne', unpin: 'Défiger la colonne' } as const;

/**
 * Attributes of a pinned cell with a style of its own (its width…).
 * @param {CellPin} pin Attributes of the pinned cell (none for a cell not pinned).
 * @param {CSSProperties} [style] Its own style. Optional.
 * @returns {CellPin} Attributes.
 */
export const withPinStyle = (pin: CellPin, style?: CSSProperties): CellPin => ({ ...pin, style: { ...pin.style, ...style } });

/** Id of the label column of every table: the column of a tree unless another is chosen. */
export const LABEL_COLUMN = 'label';

/**
 * Whether a column is pinned on the left in a layout.
 * @param {ColumnLayout} layout Layout.
 * @param {string} id Column.
 * @returns {boolean} Pinned.
 */
export const isPinned = (layout: ColumnLayout, id: string): boolean => layout.pinnedColumns.includes(id);

/**
 * Layout with a column pinned on the left, or no longer.
 * @param {ColumnLayout} layout Layout.
 * @param {string} id Column.
 * @param {boolean} pinned Pinned.
 * @returns {ColumnLayout} Layout.
 */
export function withPinned(layout: ColumnLayout, id: string, pinned: boolean): ColumnLayout {
  return { ...layout, pinnedColumns: toggledInList(layout.pinnedColumns, id, pinned) };
}

/**
 * Columns shown in the order of the screen: those pinned first (in their order among the columns), then the others.
 * @param {readonly C[]} shown Columns shown, in their order.
 * @param {ColumnLayout} layout Layout.
 * @returns {C[]} Columns, the pinned ones first.
 */
export function pinnedFirst<C extends { id: string }>(shown: readonly C[], layout: ColumnLayout): C[] {
  return [...shown.filter((column) => isPinned(layout, column.id)), ...shown.filter((column) => !isPinned(layout, column.id))];
}

/**
 * Columns among which a column moves from its menu (« Au début », « À gauche »…): those pinned as it is, or not, in the
 * order of the screen; a column never moves out of its side.
 * @param {readonly C[]} shown Columns shown, in their order.
 * @param {ColumnLayout} layout Layout.
 * @param {string} id Column moved.
 * @returns {C[]} Columns of its side.
 */
export function pinSide<C extends { id: string }>(shown: readonly C[], layout: ColumnLayout, id: string): C[] {
  const pinned = isPinned(layout, id);
  return shown.filter((column) => isPinned(layout, column.id) === pinned);
}

/**
 * Column carrying the tree of a table (the chevron folding a row, the indentation of its sub-rows): the one chosen in the
 * layout when it is shown, else the label (a hidden column chosen falls back on it), else the first column shown.
 * @param {readonly { id: string, locked?: boolean }[]} shown Columns shown.
 * @param {ColumnLayout} layout Layout.
 * @returns {string | null} Column id, null without columns.
 */
export function treeColumnId(shown: readonly { id: string; locked?: boolean }[], layout: ColumnLayout): string | null {
  const ids = shown.map((column) => column.id);
  if (layout.treeColumn && ids.includes(layout.treeColumn)) return layout.treeColumn;
  if (ids.includes(LABEL_COLUMN)) return LABEL_COLUMN;
  return shown.find((column) => column.locked)?.id ?? ids[0] ?? null;
}

/** What a table pins: the cells before its columns (handle, check box, its leading cell), its pinned columns, its actions. */
interface PinnedParts {
  /** Columns before the data columns, always pinned on the left. */
  lead: readonly string[];
  /** Data columns pinned on the left, in the order of the screen. */
  columns: readonly string[];
  /** Columns after the data columns, always pinned on the right (the actions). */
  end: readonly string[];
  /** The window is narrower than a tablet: only the cells before the columns and the actions stay pinned. */
  narrow: boolean;
}

/**
 * Pinning of the columns of a table, as TanStack Table reads it: on the left, the cells before the columns, then the
 * columns pinned (not on a window narrower than a tablet, where they scroll as the others); on the right, the actions.
 * @param {PinnedParts} parts What is pinned.
 * @returns {ColumnPinningState} Pinning.
 */
export function tablePinning({ lead, columns, end, narrow }: PinnedParts): ColumnPinningState {
  return { start: [...lead, ...(narrow ? [] : columns)], end: [...end] };
}
