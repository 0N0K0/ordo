import type { DataColumn, TreeGroup } from './data-table';
import { columnFilter, LAST_RANK, NO_VALUE_LABEL, type RowGroup } from './table-engine';

/** A heading of a group of the table, with its rows and its sub-groups. */
export type GroupItem<R> = { kind: 'group'; id: string; level: number; color: string | null; group: RowGroup<R>; children: Item<R>[] };
/**
 * A row of data of the table, with its sub-rows. `outside`: an ancestor the view leaves out (search, filter), shown
 * above the rows it keeps, toned down: neither counted, totalled, exported, checked nor edited in place.
 */
export type RowItem<R> = { kind: 'row'; id: string; key: string; level: number; row: R; children: Item<R>[]; outside?: boolean };
/** A row of the table: a heading of a group, or a row of data (with its sub-rows). */
export type Item<R> = GroupItem<R> | RowItem<R>;

/** Tree of groups the rows are put in when the view groups them by a column with a `groupTree`. */
export interface GroupTree<R> {
  groups: readonly TreeGroup[];
  /** Groups of a row (several: shown in each; none: the group without, last). */
  groupOf: (row: R) => readonly string[];
  /** Name of the group without. */
  noneLabel: string;
}

/** Key of the group without. */
export const NO_GROUP = '';
/** Between the group and the key of a row in the id of its row (a row may be in several groups). */
const ROW_SEPARATOR = '\u0000';
/** Prefix of the ids of the group rows. */
export const GROUP_PREFIX = 'g:';

/**
 * Whether a row of data, in its groups, has sub-rows (a group heading alone does not count).
 * @param {Item<R>[]} items Items.
 * @returns {boolean} A row has sub-rows.
 */
export const hasSubRows = <R>(items: Item<R>[]): boolean => items.some((item) => (item.kind === 'row' && item.children.length > 0) || (item.kind === 'group' && hasSubRows(item.children)));

/**
 * Rows as a tree: each under its parent when its parent is shown, at the top otherwise; their order kept. With the rows
 * the view leaves out (`outside`), a row whose parent is left out is shown under it, and its ancestors above as long as
 * they are left out too (`outside` items, at the place of their first row kept); a parent kept elsewhere (another group)
 * is not repeated: the row goes to the top. A row in a loop of parents goes to the top: none is lost.
 * @param {R[]} rows Rows, in order.
 * @param {(row: R) => string} getKey Key of a row.
 * @param {((row: R) => string | null) | undefined} parentKey Parent of a row (none: flat).
 * @param {number} [level] Groups it is in. Optional. Default = 0.
 * @param {string} [prefix] Start of the ids of its rows (a row in several groups has an id in each). Optional. Default = ''.
 * @param {ReadonlyMap<string, R>} [outside] Rows of the table the view leaves out, by key. Optional. Default = none.
 * @returns {Item<R>[]} Items.
 */
export function treeOf<R>(rows: R[], getKey: (row: R) => string, parentKey: ((row: R) => string | null) | undefined, level = 0, prefix = '', outside?: ReadonlyMap<string, R>): Item<R>[] {
  const items = rows.map((row): RowItem<R> => ({ kind: 'row', id: `${prefix}${getKey(row)}`, key: getKey(row), level, row, children: [] }));
  if (!parentKey) return items;
  const byKey = new Map(items.map((item) => [item.key, item]));
  // Ancestors left out by the view, added once.
  const added = new Map<string, RowItem<R>>();
  const roots: Item<R>[] = [];
  /**
   * Whether a row is its own ancestor, through the rows kept and those left out (a loop in the data): it goes to the
   * top, so that no row of the loop is lost.
   * @param {string} key Its key.
   * @param {R} row Row.
   * @returns {boolean} In a loop.
   */
  const inLoop = (key: string, row: R): boolean => {
    const seen = new Set<string>();
    for (let parent = parentKey(row); parent !== null; ) {
      if (parent === key) return true;
      if (seen.has(parent)) return false;
      seen.add(parent);
      const next = byKey.get(parent)?.row ?? outside?.get(parent);
      if (next === undefined) return false;
      parent = parentKey(next);
    }
    return false;
  };
  /**
   * Puts an item under its parent (kept, or added as an ancestor left out), else at the top.
   * @param {RowItem<R>} item Item.
   * @returns {void}
   */
  const place = (item: RowItem<R>) => {
    const parent = parentKey(item.row);
    if (parent === null || inLoop(item.key, item.row)) {
      roots.push(item);
      return;
    }
    const holder = byKey.get(parent) ?? added.get(parent);
    if (holder) {
      holder.children.push(item);
      return;
    }
    const row = outside?.get(parent);
    if (row === undefined) {
      roots.push(item);
      return;
    }
    const ancestor: RowItem<R> = { kind: 'row', id: `${prefix}${parent}`, key: parent, level, row, children: [item], outside: true };
    added.set(parent, ancestor);
    place(ancestor);
  };
  for (const item of items) place(item);
  return roots;
}

/**
 * Ids of the items of a tree, those of their children too.
 * @param {readonly Item<R>[]} items Items.
 * @returns {string[]} Ids.
 */
export const itemIds = <R>(items: readonly Item<R>[]): string[] => items.flatMap((item) => [item.id, ...itemIds(item.children)]);

/**
 * Key of the data of an id of a row (its group taken off), or the id of a group heading.
 * @param {string} id Id of a row.
 * @returns {string} Key.
 */
export const keyOfItemId = (id: string): string => (id.startsWith(GROUP_PREFIX) ? id : id.slice(id.lastIndexOf(ROW_SEPARATOR) + 1));

/**
 * Rows folded by hand after a fold or an unfold: those shown and folded now, and those folded before and not shown now
 * (hidden by a filter, they come back folded) as long as their row is still in the table (or their group a group).
 * @param {ReadonlySet<string>} current Ids folded before.
 * @param {readonly Item<R>[]} items Items shown.
 * @param {true | Readonly<Record<string, boolean>>} expanded Unfolded now (true: every row).
 * @param {ReadonlySet<string>} keys Keys of the rows of the table (those left out by the view too).
 * @returns {Set<string>} Ids folded.
 */
export function foldedAfter<R>(current: ReadonlySet<string>, items: readonly Item<R>[], expanded: true | Readonly<Record<string, boolean>>, keys: ReadonlySet<string>): Set<string> {
  if (expanded === true) return new Set();
  const shown = itemIds(items);
  const visible = new Set(shown);
  const hidden = [...current].filter((id) => !visible.has(id) && (id.startsWith(GROUP_PREFIX) || keys.has(keyOfItemId(id))));
  return new Set([...shown.filter((id) => !expanded[id]), ...hidden]);
}

/** A row during a drag: its id, its level and its parent row among the rows dragged. */
export interface DragItem {
  id: string;
  depth: number;
  parentId: string | null;
}

/**
 * Rows a drag moves among, in their order: the rows kept by the view only (an ancestor out of the filter is neither
 * dragged, nor a place, nor a parent): a row whose parent is out of the filter is at the top, as it is saved (its level
 * unchanged, it keeps its parent).
 * @param {readonly { id: string, parentId?: string, original: Item<R> }[]} rows Rows of data shown, in order.
 * @returns {DragItem[]} Rows dragged.
 */
export function dragItemsOf<R>(rows: readonly { id: string; parentId?: string; original: Item<R> }[]): DragItem[] {
  const depths = new Map<string, number>();
  const kept = rows.filter((row) => row.original.kind === 'row' && !row.original.outside);
  return kept.map((row) => {
    const parentId = row.parentId !== undefined && depths.has(row.parentId) ? row.parentId : null;
    const depth = parentId === null ? 0 : depths.get(parentId)! + 1;
    depths.set(row.id, depth);
    return { id: row.id, depth, parentId };
  });
}

/**
 * Rows in a tree of groups: each group with its own rows (as a tree) then its sub-groups, the group without last; the
 * groups without rows always left out (also while a row is dragged: a row is dropped on a group that has some). The
 * rows of a group (its count, its footer) are its own and those of its sub-groups, each once (a row in two of its
 * sub-groups counts once in it).
 * @param {R[]} rows Rows, in order.
 * @param {GroupTree<R>} tree Groups.
 * @param {(row: R) => string} getKey Key of a row.
 * @param {((row: R) => string | null) | undefined} parentKey Parent of a row (none: flat).
 * @param {ReadonlyMap<string, R>} [outside] Rows left out by the view, by key: the ancestors of a row are shown in its group (`treeOf`). Optional.
 * @returns {Item<R>[]} Items.
 */
export function groupTreeOf<R>(rows: R[], tree: GroupTree<R>, getKey: (row: R) => string, parentKey: ((row: R) => string | null) | undefined, outside?: ReadonlyMap<string, R>): Item<R>[] {
  const known = new Set(tree.groups.map((group) => group.key));
  const byGroup = new Map<string, R[]>();
  for (const row of rows) {
    const keys = tree.groupOf(row).filter((key) => known.has(key));
    for (const at of keys.length ? keys : [NO_GROUP]) byGroup.set(at, [...(byGroup.get(at) ?? []), row]);
  }
  const children = new Map<string | null, TreeGroup[]>();
  for (const group of tree.groups) {
    const parent = group.parentKey !== null && known.has(group.parentKey) ? group.parentKey : null;
    children.set(parent, [...(children.get(parent) ?? []), group]);
  }
  /**
   * Item of a group, with its rows and sub-groups; null when empty (and not shown).
   * @param {TreeGroup} group Group.
   * @param {number} level Its depth.
   * @returns {Item<R> | null} Item.
   */
  const make = (group: TreeGroup, level: number): Item<R> | null => {
    const own = byGroup.get(group.key) ?? [];
    const subs = (children.get(group.key) ?? []).flatMap((child) => make(child, level + 1) ?? []);
    const all = [...new Map([...own, ...subs.flatMap((sub) => (sub.kind === 'group' ? sub.group.rows : []))].map((row) => [getKey(row), row])).values()];
    if (!all.length) return null;
    return {
      kind: 'group',
      id: `${GROUP_PREFIX}${group.key}`,
      level,
      color: group.color ?? null,
      group: { key: group.key, label: group.label, rows: all },
      children: [...treeOf(own, getKey, parentKey, level + 1, `${group.key}${ROW_SEPARATOR}`, outside), ...subs],
    };
  };
  const roots = (children.get(null) ?? []).flatMap((group) => make(group, 0) ?? []);
  const none = byGroup.get(NO_GROUP) ?? [];
  if (none.length) {
    roots.push({
      kind: 'group',
      id: `${GROUP_PREFIX}${NO_GROUP}`,
      level: 0,
      color: null,
      group: { key: NO_GROUP, label: tree.noneLabel, rows: none },
      children: treeOf(none, getKey, parentKey, 1, `${NO_GROUP}${ROW_SEPARATOR}`, outside),
    });
  }
  return roots;
}

/**
 * Groups of a row in the tree of groups of a column: its `groupValue`, else the values of its choice filter.
 * @param {DataColumn<R>} column Column grouped by (with a `groupTree`).
 * @returns {(row: R) => readonly string[]} Groups of a row (none: the group without).
 */
function treeGroupsOf<R>(column: DataColumn<R>): (row: R) => readonly string[] {
  const filter = columnFilter(column);
  const { groupValue } = column;
  return (row) => {
    if (groupValue) return groupValue(row);
    if (filter?.kind === 'choices') return filter.value(row);
    if (filter?.kind === 'choice') {
      const value = filter.value(row);
      return value ? [value] : [];
    }
    return [];
  };
}

/**
 * Rows in the order chosen by hand (the keys of a view, by rank), those without rank after in their order; as they are
 * without any rank.
 * @param {readonly R[]} rows Rows.
 * @param {ReadonlyMap<string, number>} rank Rank of the keys placed by hand.
 * @param {(row: R) => string} getKey Key of a row.
 * @returns {R[]} Rows.
 */
export function manualOrdered<R>(rows: readonly R[], rank: ReadonlyMap<string, number>, getKey: (row: R) => string): R[] {
  if (!rank.size) return [...rows];
  return rows
    .map((row, index) => ({ row, index, at: rank.get(getKey(row)) ?? LAST_RANK }))
    .sort((a, b) => a.at - b.at || a.index - b.index)
    .map((item) => item.row);
}

/** Rows of a view in their groups: those kept, their groups, the column grouped by. */
export interface ViewGroups<R> {
  rows: readonly R[];
  groups: readonly RowGroup<R>[];
  groupColumn: DataColumn<R> | null;
}

/**
 * Items of a view, as the table shows them and as it is exported: grouped by a column with a `groupTree`, its tree of
 * groups (`groupTreeOf`); grouped by another column, its groups side by side; else its rows; the rows of each as a
 * tree under their parent (`treeOf`). On screen (`all` given), a row whose parent is left out by the search or the filter
 * has its ancestors left out above it, in its group (`outside` items); the export has none.
 * @param {ViewGroups<R>} view Rows, groups, column grouped by.
 * @param {(row: R) => string} getKey Key of a row.
 * @param {((row: R) => string | null) | undefined} parentKey Parent of a row (none: flat).
 * @param {(rows: readonly R[]) => R[]} [order] Order of the rows of a group (the manual order…). Optional. Default = theirs.
 * @param {readonly R[]} [all] Every row of the table, those left out by the view too. Optional. Default = no ancestor added.
 * @returns {Item<R>[]} Items.
 */
export function viewItems<R>(view: ViewGroups<R>, getKey: (row: R) => string, parentKey: ((row: R) => string | null) | undefined, order: (rows: readonly R[]) => R[] = (rows) => [...rows], all?: readonly R[]): Item<R>[] {
  const column = view.groupColumn;
  const kept = new Set(all && parentKey ? view.rows.map(getKey) : []);
  const outside = all && parentKey ? new Map(all.filter((row) => !kept.has(getKey(row))).map((row) => [getKey(row), row])) : undefined;
  if (column?.groupTree) return groupTreeOf(order(view.rows), { groups: column.groupTree, groupOf: treeGroupsOf(column), noneLabel: column.groupNoneLabel ?? NO_VALUE_LABEL }, getKey, parentKey, outside);
  if (column) {
    return view.groups.map((group) => ({
      kind: 'group',
      id: `${GROUP_PREFIX}${group.key}`,
      level: 0,
      color: null,
      group,
      // Ids of their group: an ancestor of rows of two groups is in each.
      children: treeOf(order(group.rows), getKey, parentKey, 1, `${group.key}${ROW_SEPARATOR}`, outside),
    }));
  }
  return treeOf(order(view.rows), getKey, parentKey, 0, '', outside);
}

/** A row shown by the table (a row of its row model): its id, its depth, its item, whether it is unfolded. */
export interface ShownRow<R> {
  id: string;
  depth: number;
  original: Item<R>;
  getIsExpanded: () => boolean;
}

/** A row of the body, in its order: a heading, a row of data, its details, an add row, the footer of a group. */
export type BodySlot<R, T extends ShownRow<R>, C> =
  | { kind: 'group'; row: T; item: GroupItem<R> }
  | { kind: 'row'; row: T; item: RowItem<R> }
  | { kind: 'details'; row: T; content: C }
  | { kind: 'add'; group: RowGroup<R> | null; content: C }
  | { kind: 'footer'; item: GroupItem<R> };

/** What the body of a table holds besides its rows. */
export interface BodyOptions<R, C> {
  /** Rows left out (the sub-rows moving with a dragged row): neither drawn nor their details. */
  skip: (id: string) => boolean;
  /** Content unfolded under a row of data (none: nothing). */
  details: (row: R) => C | null | undefined | false;
  /** Content of the add row of a group (null: the table); none: no add row. */
  add: (group: RowGroup<R> | null) => C | null | undefined | false;
  /** Each group unfolded ends with its footer (a total is chosen in the footer of the table). */
  footer: boolean;
  /** The end of the table has an add row without group (always when no row is shown: an empty table). */
  endAdd: boolean;
}

/**
 * Rows of the body of a table, in their order: each group heading, then (unfolded) its rows, each followed by its
 * details, then its add row and its footer once its last row is passed — the deepest group first, as the subtotals of
 * a report (a group of a tree of groups ends after its sub-groups); a folded group has neither. The add row of the table
 * last (with no row shown, it is the only one, even grouped: the empty table still offers it).
 * @param {readonly T[]} rows Rows shown (the row model), in order.
 * @param {BodyOptions<R, C>} options What goes with them.
 * @returns {BodySlot<R, T, C>[]} Rows of the body.
 */
export function bodyLayout<R, T extends ShownRow<R>, C>(rows: readonly T[], options: BodyOptions<R, C>): BodySlot<R, T, C>[] {
  const slots: BodySlot<R, T, C>[] = [];
  /**
   * Puts the add row of a group (null: the table), when it has one.
   * @param {RowGroup<R> | null} group Group.
   * @returns {void}
   */
  const addOf = (group: RowGroup<R> | null) => {
    const content = options.add(group);
    if (content) slots.push({ kind: 'add', group, content });
  };
  // Groups unfolded, the innermost last.
  const open: { item: GroupItem<R>; depth: number }[] = [];
  /**
   * Closes the groups open at a depth or deeper, the deepest first: their add row, their footer.
   * @param {number} depth Depth of the next row (0: the end of the table).
   * @returns {void}
   */
  const closeTo = (depth: number) => {
    while (open.length && open[open.length - 1].depth >= depth) {
      const { item } = open.pop()!;
      addOf(item.group);
      if (options.footer) slots.push({ kind: 'footer', item });
    }
  };
  for (const row of rows) {
    const item = row.original;
    closeTo(row.depth);
    if (item.kind === 'group') {
      slots.push({ kind: 'group', row, item });
      if (row.getIsExpanded()) open.push({ item, depth: row.depth });
      continue;
    }
    if (options.skip(row.id)) continue;
    slots.push({ kind: 'row', row, item });
    const content = options.details(item.row);
    if (content) slots.push({ kind: 'details', row, content });
  }
  closeTo(0);
  if (options.endAdd || rows.length === 0) addOf(null);
  return slots;
}
