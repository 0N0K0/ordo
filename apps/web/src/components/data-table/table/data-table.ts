import { formatDuration, mapById, sumOf } from '@ordo/shared';
import type { ColumnLayout, TableSort } from '@ordo/shared';
import { collator } from '../../../lib/text';
import { archivedIds } from '../../../lib/archive';
import { toggledInList } from '../../../lib/sets';
import { createElement, type ReactNode } from 'react';
// eslint-disable-next-line no-restricted-syntax -- the one star of the favourites.
import { StarIcon, type Icon } from '@phosphor-icons/react';
import { StackedLines } from '../cells/StackedValues';
import { patchedById } from '../../../lib/sets';

/** Choice of a column filtered by its values. */
export interface ColumnChoice {
  value: string;
  /** Label (of a tree: its full path). */
  label: string;
  /** Label alone of a choice of a tree, shown indented in its list. Optional. Default = its label. */
  nodeLabel?: string;
  /** Depth in a tree (categories, projects…): the choices are offered as their tree. Optional. */
  depth?: number;
  /** Value of its parent in the tree. Optional. */
  parent?: string | null;
  color?: string | null;
  /** Image shown as its avatar (with its color). Optional. */
  iconUrl?: string | null;
  /** A parent shown greyed out (its children offered, not it). Optional. */
  disabled?: boolean;
  /**
   * Archived value: kept for the labels (groups, saved filters) but not offered in the filter, unless it is in it.
   * Optional.
   */
  archived?: boolean;
}

/**
 * Choices of a column filter flagged archived after their items (settings items, sprints…): they keep their labels,
 * and the filter offers them only while they are in it.
 * @param {readonly ColumnChoice[]} options Choices, valued by item id (or by key).
 * @param {readonly { id: string, archived?: boolean | null }[] | ReadonlySet<string>} items Items of the choices, or the values archived.
 * @returns {ColumnChoice[]} Choices.
 */
export function withArchived(options: readonly ColumnChoice[], items: readonly { id: string; archived?: boolean | null }[] | ReadonlySet<string>): ColumnChoice[] {
  const archived = items instanceof Set ? items : archivedIds(items as readonly { id: string; archived?: boolean | null }[]);
  // eslint-disable-next-line no-restricted-syntax -- withArchived itself.
  return options.map((option) => (archived.has(option.value) ? { ...option, archived: true } : option));
}

/**
 * How a column is filtered: its kind and the value of a row (a text by default: the text of the column).
 * Dates are YYYY-MM-DD, months YYYY-MM; a yes / no may be empty (null: neither, met by no condition); a choice is one value of its options (`none`: the value of its « Aucun » option, empty for
 * « est vide »), several choices a list of them.
 */
export type ColumnFilter<R> =
  | { kind: 'text'; value?: (row: R) => string | null }
  | { kind: 'number'; value: (row: R) => number | null }
  | { kind: 'date'; value: (row: R) => string | null }
  // A month (YYYY-MM): relative to the month of today, or among the months of the rows (`withMonthChoices`).
  | { kind: 'month'; value: (row: R) => string | null; options?: ColumnChoice[] }
  | { kind: 'boolean'; value: (row: R) => boolean | null }
  | { kind: 'choice'; value: (row: R) => string | null; options: ColumnChoice[]; none?: string }
  | { kind: 'choices'; value: (row: R) => string[]; options: ColumnChoice[] };

/** Group of a tree of groups of a table (categories with sub-categories…). */
export interface TreeGroup {
  key: string;
  label: string;
  color?: string | null;
  /** Its parent group (null: at the top). */
  parentKey: string | null;
}

/** Words of a yes / no value: its text (export, search), and its name when its column names none. */
export const YES_LABEL = 'Oui';
export const NO_LABEL = 'Non';

/**
 * Word of a yes / no value in a text (export, search): « Oui » / « Non ».
 * @param {boolean} value Yes or no.
 * @returns {string} Word.
 */
export const yesNoText = (value: boolean) => (value ? YES_LABEL : NO_LABEL);

/** Names of the values of a yes / no column (its groups, the name of its icons, its filter), yes first. */
export interface YesNoLabels {
  yes: string;
  no: string;
}

/**
 * Icon of a yes / no value: a filled square with a check, a red filled square with a cross, an orange warning triangle,
 * or an empty gray outlined square (a state still to reach, « À faire »); rounds instead of squares on a state button.
 */
export type YesNoIconKind = 'check' | 'cross' | 'warning' | 'empty';

/**
 * Colour of an icon of a yes / no value: a feedback colour (success green, information blue, warning orange, error red),
 * the favourite yellow, or neutral gray.
 */
export type YesNoTone = 'success' | 'info' | 'warning' | 'error' | 'favorite' | 'neutral';

/**
 * Icon of its own of a yes / no state (a blue cart for « Manque », a yellow star for « Favori »): its Phosphor icon,
 * filled in its colour unless outlined (an empty state), or white in a square or a round of its colour (`badge`).
 */
export interface YesNoIconSpec {
  icon: Icon;
  tone: YesNoTone;
  /** Outlined, not filled (a state still to reach, not a favourite). Optional. Default = false. */
  outline?: boolean;
  /**
   * Drawn white in a square (a round on a state button) filled with its colour, as the check and the cross (a cart).
   * Optional. Default = false.
   */
  badge?: boolean;
}

/**
 * Icons of the values of a yes / no column: yes a check, no a cross unless set (a value that is a warning: `warning`; a
 * state with an icon of its own: a `YesNoIconSpec`); the check green (`success`) or, for a neutral yes, blue (`info`).
 */
export interface YesNoIcons {
  yes?: YesNoIconKind | YesNoIconSpec;
  no?: YesNoIconKind | YesNoIconSpec;
  /** Colour of the check. Optional. Default = success. */
  check?: 'success' | 'info';
}

/** Icons of a yes that is a warning (late, blocked, advanced): an orange triangle for yes, a green check for no. */
export const WARNING_YES_ICONS: YesNoIcons = { yes: 'warning', no: 'check' };

/** Icons of a yes that is a warning whose no is neutral (perishable): an orange triangle, a blue check. */
export const WARNING_YES_NEUTRAL_NO_ICONS: YesNoIcons = { yes: 'warning', no: 'check', check: 'info' };

/** Icons of a neutral yes whose no is a warning (optional / required): a blue check, an orange triangle. */
export const NEUTRAL_YES_WARNING_NO_ICONS: YesNoIcons = { yes: 'check', no: 'warning', check: 'info' };

/**
 * States of a yes / no changed in place by a state button (`StateButton`), and shown by its read-only column
 * (`booleanColumn({ states })`) with the same icons and names: the names of its two states for one row, yes first
 * (« Faite » / « À faire »), its icons and what a click does to reach each state.
 */
export interface YesNoStates {
  /** Names of the states of one row, yes first: the current one is the button's name. */
  labels: YesNoLabels;
  /** Icons of the states. Optional. Default = a green check for yes, an empty gray square for no (rounds on the button). */
  icons?: YesNoIcons;
  /**
   * What a click does, to reach yes / to reach no (« Marquer comme faite » / « Marquer comme à faire »): its tooltip.
   * Optional. Default = « Passer à « état » ».
   */
  toggleLabels?: YesNoLabels;
}

/**
 * Icons of the states of a yes / no: theirs, a no without icon being the empty gray square (round on the button) (a state still to reach),
 * never the red cross (kept for a no that is bad news, set by the column).
 * @param {YesNoStates} states States.
 * @returns {YesNoIcons} Icons.
 */
export const stateIcons = (states: YesNoStates): YesNoIcons => ({ no: 'empty', ...states.icons });

/**
 * What a click on a state does from a value (« Marquer comme faite » from « À faire »): the tooltip of its state button,
 * the entry of a menu toggling it.
 * @param {YesNoStates} states States.
 * @param {boolean} value Current value.
 * @returns {string} Action.
 */
export const nextStateLabel = (states: YesNoStates, value: boolean): string =>
  value ? (states.toggleLabels?.no ?? `Passer à « ${states.labels.no} »`) : (states.toggleLabels?.yes ?? `Passer à « ${states.labels.yes} »`);

/**
 * States of « Faite » of an activity (a task, a routine or one of its times of the day) on its state buttons: a green
 * check once done, an empty gray round while to do.
 */
export const DONE_STATES = {
  labels: { yes: 'Faite', no: 'À faire' },
  toggleLabels: { yes: 'Marquer comme faite', no: 'Marquer comme à faire' },
} satisfies YesNoStates;

/** States of a favourite (a client, a project): a filled yellow star, an empty outlined star; one click toggles it. */
export const FAVORITE_STATES: YesNoStates = {
  labels: { yes: 'Favori', no: 'Pas favori' },
  icons: { yes: { icon: StarIcon, tone: 'favorite' }, no: { icon: StarIcon, tone: 'neutral', outline: true } },
  // eslint-disable-next-line no-restricted-syntax -- the one place naming the favourite actions.
  toggleLabels: { yes: 'Ajouter aux favoris', no: 'Retirer des favoris' },
};

/** Names of the values of a lateness column (late tasks, late forecasts). */
export const LATE_GROUP_LABELS: YesNoLabels = { yes: 'En retard', no: 'Dans le délai' };

/**
 * One part of a total under a column: its number (what an export writes), its text (what the footer shows) and, among
 * several, what it counts (a currency « EUR », « Entrées », « Sorties »).
 */
export interface TotalPart {
  value: number;
  text: string;
  /** What the part counts among the parts of a total. Optional. Default = none (a total of one part). */
  label?: string;
  /** An amount of money: exported to the cent; any other number to 5 decimals. Optional. Default = false. */
  money?: boolean;
  /** The result of the parts above it (a balance of money in and out): shown under a rule, in bold. Optional. Default = false. */
  net?: boolean;
}

/** Column of a data table. */
export interface DataColumn<R> {
  id: string;
  label: string;
  /** Default width (px). */
  size: number;
  /** Always shown (cannot be hidden). Optional. */
  locked?: boolean;
  /** Hidden until shown. Optional. */
  hiddenByDefault?: boolean;
  /** Value the rows are sorted by; not sortable without. Optional. */
  sortValue?: (row: R) => string | number | null;
  /**
   * A number (an amount, a quantity, a count, a percentage, a duration): in a monospace font, filtered as a number,
   * right-aligned unless its `align` says otherwise. Optional.
   */
  numeric?: boolean;
  /**
   * Alignment of its cells and of its header, by the kind of its data (`columnAlign`): set by the shared column helpers
   * and the kinds `BADGE_COLUMN`, `TIME_COLUMN`, `DURATION_COLUMN`, `STACKED_COLUMN`, never per table. Optional. Default = from its kind.
   */
  align?: ColumnAlign;
  /** Total of the column in the footer, written as its values (an amount, a duration…). Optional. Default = a number. */
  formatTotal?: (value: number) => string;
  /**
   * How its sum, average or median is exported (a duration as hours, « h »). Optional. Default = the total itself, in
   * the unit of its cells.
   */
  exportTotal?: ExportTotal;
  /**
   * Value a row adds to the totals of the column, when it is not its sort value (a credit note counted negative, a quote
   * left out: null). Optional. Default = its sort value.
   */
  totalValue?: (row: R) => number | null;
  /**
   * Currency of the amount of a row (ISO code): its totals are made currency by currency, each written in its own
   * (« 1 200,00 € · 300,00 $ »). Optional. Default = none (`formatTotal`, else euros when its cells show « € »).
   */
  currency?: (row: R) => string;
  /**
   * Its « Somme » over rows, in parts shown one under the other, in place of the sum of its values: money in and money
   * out apart (« +1 200,00 € » over « −300,00 € », `inOutSum`), linked money offset. Empty: « — ». Optional.
   * Default = the sum of its total values.
   */
  sumParts?: (rows: readonly R[]) => readonly TotalPart[];
  /**
   * Its values do not add up (a value counted in several rows): no total under it, in the footer nor in the groups.
   * Optional. Default = a total can be chosen.
   */
  noTotal?: boolean;
  /** Text of the cell: exported, searched, and the name of its group. Optional: without, the column is left out of them. */
  text?: (row: R) => string;
  /** Content of its cells when the `cells` of the table leave the column out (a column shared by several tables). Optional. */
  cell?: (row: R) => ReactNode;
  /**
   * Values of a cell holding several (categories, stores, zones…): without `cell`, shown one under the other
   * (`StackedLines`), never joined on one line (`text` joins them for the export and the search). Optional.
   */
  values?: (row: R) => readonly string[];
  /** How the column is filtered. Optional. Default = by its text (none without text); false: not filtered. */
  filter?: ColumnFilter<R> | false;
  /**
   * Its value is never empty (a label, a status, an amount, a mandatory date…): its filter does not offer « est vide » /
   * « n’est pas vide ». Optional. Default = false.
   */
  required?: boolean;
  /**
   * The rows can be grouped by its values (those of its filter: a date by period, each of several values; else its
   * text). Optional. Default = every column but the label (locked); false: not.
   */
  groupable?: boolean;
  /**
   * Groups of its values as a tree (categories): grouped by it, the rows show under their group, each under its parent.
   * Optional (its values grouped side by side without).
   */
  groupTree?: readonly TreeGroup[];
  /** Values the rows are grouped by, when not those of its filter (a filter keeping sub-projects…). Optional. */
  groupValue?: (row: R) => readonly string[];
  /** Name of the group of the rows without value (« Sans catégorie »…). Optional. Default = « Sans valeur ». */
  groupNoneLabel?: string;
  /**
   * Names of the values of a yes / no column, yes first (« En retard » / « Dans le délai »…): its groups, the name of its
   * icons, the choices of its filter. Optional. Default = « Oui » / « Non ».
   */
  groupLabels?: YesNoLabels;
  /** Icons of the values of a yes / no column. Optional. Default = a green check for yes, a red cross for no. */
  yesNoIcons?: YesNoIcons;
  /**
   * Its cells are edited in bulk: selected (Ctrl / ⌘ + click, Shift + click for a range, or « Sélectionner la colonne »),
   * a change made in one of them applies to all. Optional. Default = false.
   */
  bulk?: boolean;
}

/**
 * Alignment of the cells of a column and of its header: at the start (text, several values in a cell), centred (a
 * single value in a badge, a yes / no, a state button, a date, a time, a duration) or at the end (a number).
 */
export type ColumnAlign = 'start' | 'center' | 'end';

/** Kind of a column whose cells hold one value in a badge (a status, a priority, a type, a state): centred. */
// eslint-disable-next-line no-restricted-syntax -- the kinds of the columns.
export const BADGE_COLUMN = { align: 'center' } as const satisfies Pick<DataColumn<unknown>, 'align'>;

/** Kind of a column whose cells hold one time of day or one time range (« 09:00 – 12:00 »): centred. */
// eslint-disable-next-line no-restricted-syntax -- the kinds of the columns.
export const TIME_COLUMN = { align: 'center' } as const satisfies Pick<DataColumn<unknown>, 'align'>;

/**
 * Kind of a column whose cells stack several lines of one value (a date with its channel and its delay, a date with how
 * long ago): at the start, as several values.
 */
// eslint-disable-next-line no-restricted-syntax -- the kinds of the columns.
export const STACKED_COLUMN = { align: 'start' } as const satisfies Pick<DataColumn<unknown>, 'align'>;

/** Kind of a column of durations (« 1 h 30 »): a number (filtered and totalled as one), centred. */
// eslint-disable-next-line no-restricted-syntax -- the kinds of the columns.
export const DURATION_COLUMN = { numeric: true, align: 'center' } as const satisfies Pick<DataColumn<unknown>, 'numeric' | 'align'>;

/** Seconds in an hour. */
const HOUR_SECONDS = 3600;

/** How the sum, the average or the median of a column is exported: its number, and its unit when the cells show another. */
export interface ExportTotal {
  /** Number exported from the total. */
  number: (value: number) => number;
  /** Unit of that number (« h »), named in the line of the total. */
  unit: string;
}

/**
 * Kind of a column of durations counted in a unit (seconds, minutes): its totals written as a duration (« 1 h 30 », to
 * the second) and exported in hours (1.5, « h »).
 * @param {number} unitSeconds Seconds in the unit of its values.
 * @returns {Pick<DataColumn<unknown>, 'numeric' | 'align' | 'formatTotal' | 'exportTotal'>} Kind.
 */
const durationTotals = (unitSeconds: number) =>
  ({
    ...DURATION_COLUMN,
    // eslint-disable-next-line no-restricted-syntax -- the kinds themselves.
    formatTotal: (value: number) => formatDuration(Math.round(value * unitSeconds)),
    exportTotal: { number: (value: number) => (value * unitSeconds) / HOUR_SECONDS, unit: 'h' },
  }) as const satisfies Pick<DataColumn<unknown>, 'numeric' | 'align' | 'formatTotal' | 'exportTotal'>;

/** Kind of a column of durations in seconds (time spent): totals « 1 h 30 », exported in hours. */
export const SECONDS_COLUMN = durationTotals(1);

/** Kind of a column of durations in minutes (a travel): totals « 1 h 30 », exported in hours. */
export const MINUTES_COLUMN = durationTotals(60);

/**
 * Alignment of a column by the kind of its data: as it sets (its kind: a yes / no of `booleanColumn`, a month of
 * `monthColumn`, `BADGE_COLUMN`…), else at the start for several values, at the end for a number, centred for a date
 * (filtered as one), at the start otherwise (a text).
 * @param {Pick<DataColumn<R>, 'align' | 'numeric' | 'filter' | 'values'>} column Column.
 * @returns {ColumnAlign} Alignment.
 */
export function columnAlign<R>(column: Pick<DataColumn<R>, 'align' | 'numeric' | 'filter' | 'values'>): ColumnAlign {
  if (column.align) return column.align;
  if (column.values) return 'start';
  if (column.numeric) return 'end';
  return column.filter && column.filter.kind === 'date' ? 'center' : 'start';
}

/**
 * Attribute aligning a cell or a header of a column (`data-align`, read by the table styles; none at the start).
 * @param {ColumnAlign} align Alignment.
 * @returns {{ 'data-align'?: ColumnAlign }} Attribute.
 */
export const alignAttribute = (align: ColumnAlign) => (align === 'start' ? {} : { 'data-align': align });

/**
 * `values` and `text` of a column whose cells hold several values: shown one under the other, joined by « , » in its
 * text (export, search). Spread in the column: `...multiValues((row) => names)`.
 * @param {(row: R) => readonly string[]} values Values of a row.
 * @returns {Pick<DataColumn<R>, 'values' | 'text'>} Fields of the column.
 */
export function multiValues<R>(values: (row: R) => readonly string[]): Required<Pick<DataColumn<R>, 'values' | 'text'>> {
  return { values, text: (row) => values(row).join(', ') };
}

/**
 * Cell of a column the `cells` of its table leave out: its own cell, else its values one under the other, else its
 * text (a date, a label, a place shown as they are exported).
 * @param {DataColumn<R>} column Column.
 * @param {R} row Row.
 * @returns {ReactNode} Content (none: undefined).
 */
export function columnCell<R>(column: DataColumn<R>, row: R): ReactNode {
  if (column.cell) return column.cell(row);
  return column.values ? createElement(StackedLines, { lines: column.values(row) }) : column.text?.(row);
}

/**
 * Read-only cells of a row (an archived one): the text of each column, its values one under the other, the cell of a
 * shared column.
 * @param {readonly DataColumn<R>[]} columns Columns.
 * @param {R} row Row.
 * @returns {Record<string, ReactNode>} Cells by column.
 */
export function readOnlyCells<R>(columns: readonly DataColumn<R>[], row: R): Record<string, ReactNode> {
  // eslint-disable-next-line no-restricted-syntax -- readOnlyCells itself.
  return Object.fromEntries(columns.map((column) => [column.id, columnCell(column, row)]));
}

/** Column shown, with its width. */
export interface ShownColumn<R> extends DataColumn<R> {
  width: number;
}

/** Widest and narrowest width of a column (as saved). */
export const MIN_WIDTH = 40;
export const MAX_WIDTH = 1200;

/**
 * Width clamped like the saved widths.
 * @param {number} width Width.
 * @returns {number} Clamped, rounded width.
 */
export const clampWidth = (width: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(width)));

/**
 * Full order of the columns: the saved one, then the columns it misses (added later), in their default order.
 * @param {readonly DataColumn<R>[]} columns Columns.
 * @param {ColumnLayout} layout Layout.
 * @returns {string[]} Column ids.
 */
export function columnOrder<R>(columns: readonly DataColumn<R>[], layout: ColumnLayout): string[] {
  const known = new Set(columns.map((column) => column.id));
  const saved = layout.columnOrder.filter((id) => known.has(id));
  return [...saved, ...columns.map((column) => column.id).filter((id) => !saved.includes(id))];
}

/**
 * Whether a column is hidden: hidden in the layout, or hidden by default until shown (then saved as shown).
 * @param {Pick<DataColumn<R>, 'id' | 'locked' | 'hiddenByDefault'>} column Column.
 * @param {ColumnLayout} layout Layout.
 * @returns {boolean} Hidden.
 */
export function isHidden<R>(column: Pick<DataColumn<R>, 'id' | 'locked' | 'hiddenByDefault'>, layout: ColumnLayout): boolean {
  if (column.locked) return false;
  if (layout.hiddenColumns.includes(column.id)) return true;
  return Boolean(column.hiddenByDefault) && !layout.columnOrder.includes(column.id);
}

/**
 * Columns shown, in their order, with their widths.
 * @param {readonly DataColumn<R>[]} columns Columns.
 * @param {ColumnLayout} layout Layout.
 * @returns {ShownColumn<R>[]} Columns.
 */
export function shownColumns<R>(columns: readonly DataColumn<R>[], layout: ColumnLayout): ShownColumn<R>[] {
  const byId = mapById(columns);
  return columnOrder(columns, layout)
    .map((id) => byId.get(id)!)
    .filter((column) => !isHidden(column, layout))
    .map((column) => ({ ...column, width: layout.columnSizing[column.id] ?? column.size }));
}

/**
 * Layout with a column hidden or shown (a column hidden by default, once shown, is saved in the order).
 * @param {readonly DataColumn<R>[]} columns Columns.
 * @param {ColumnLayout} layout Layout.
 * @param {string} id Column.
 * @param {boolean} visible Shown.
 * @returns {ColumnLayout} Layout.
 */
export function withVisibility<R>(columns: readonly DataColumn<R>[], layout: ColumnLayout, id: string, visible: boolean): ColumnLayout {
  // The order is saved whole: the columns hidden by default, not shown yet, are saved as hidden.
  const hidden = hiddenIds(columns, layout);
  return {
    ...layout,
    columnOrder: columnOrder(columns, layout),
    hiddenColumns: toggledInList(hidden, id, !visible),
  };
}

/**
 * Layout with the columns in a new order (the columns hidden by default, not shown yet, stay hidden).
 * @param {readonly DataColumn<R>[]} columns Columns.
 * @param {ColumnLayout} layout Layout.
 * @param {string[]} order Every column id, in its new order.
 * @returns {ColumnLayout} Layout.
 */
export function withOrder<R>(columns: readonly DataColumn<R>[], layout: ColumnLayout, order: string[]): ColumnLayout {
  return { ...layout, columnOrder: order, hiddenColumns: hiddenIds(columns, layout) };
}

/**
 * Hidden columns of a layout once its order is saved: the columns hidden by default that are not shown yet.
 * @param {readonly DataColumn<R>[]} columns Columns.
 * @param {ColumnLayout} layout Layout.
 * @returns {string[]} Hidden ids.
 */
function hiddenIds<R>(columns: readonly DataColumn<R>[], layout: ColumnLayout): string[] {
  return columns.filter((column) => isHidden(column, layout)).map((column) => column.id);
}

/**
 * Rows sorted by the sorts of a table (in priority order, empty values last), else left in their order.
 * @param {readonly R[]} rows Rows.
 * @param {readonly TableSort[]} sorting Sorts.
 * @param {readonly DataColumn<R>[]} columns Columns (their sort values).
 * @returns {R[]} Sorted copy.
 */
export function sortRows<R>(rows: readonly R[], sorting: readonly TableSort[], columns: readonly DataColumn<R>[]): R[] {
  const valueOf = new Map(columns.flatMap((column) => (column.sortValue ? [[column.id, column.sortValue] as const] : [])));
  const sorts = sorting.filter((sort) => valueOf.has(sort.id));
  if (sorts.length === 0) return [...rows];
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      for (const { id, desc } of sorts) {
        const get = valueOf.get(id)!;
        const [x, y] = [get(a.row), get(b.row)];
        if (x === y) continue;
        if (x === null || x === '') return 1;
        if (y === null || y === '') return -1;
        const order = typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y));
        if (order) return desc ? -order : order;
      }
      return a.index - b.index;
    })
    .map(({ row }) => row);
}

/**
 * Next sorts after a click on a column header: ascending, then descending, then none; with Shift, the column is added
 * to (or changed in) the other sorts instead of replacing them.
 * @param {readonly TableSort[]} sorting Current sorts.
 * @param {string} id Column.
 * @param {boolean} multi Shift held.
 * @returns {TableSort[]} Sorts.
 */
export function toggleSort(sorting: readonly TableSort[], id: string, multi: boolean): TableSort[] {
  const current = sorting.find((sort) => sort.id === id);
  const next: TableSort | null = !current ? { id, desc: false } : !current.desc ? { id, desc: true } : null;
  if (!multi) return next ? [next] : [];
  if (!current) return [...sorting, next!];
  return next ? patchedById(sorting, id, () => next) : sorting.filter((sort) => sort.id !== id);
}

/**
 * Width of a table of fixed columns: its shown columns and the cells around them.
 * @param {readonly ShownColumn<R>[]} shown Shown columns.
 * @param {number} [extra] Width of the other cells (selection, actions…). Optional. Default = 0.
 * @returns {number} Width (px).
 */
export function tableWidth<R>(shown: readonly ShownColumn<R>[], extra = 0): number {
  return extra + sumOf(shown, (column) => column.width);
}
