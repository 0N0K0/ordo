import { DEFAULT_LABEL_COLOR } from '@ordo/shared';
import { idsOfKind, peopleKeys, personKey, personKeyOptions } from '../../../components/people/people-keys';
import { personName, usePeopleOptions } from '../../../components/people/people-options';
import { mapById, lineageOf } from '@ordo/shared';
import { categoryTree } from '../../../components/tree/category-tree';
import { useTreasurySettings } from '../../treasury/api';
import { type TaskContext, taskNumbered, useTaskContext } from '../../tasks/hooks/use-task-context';
import type { ShoppingItemInput } from '@ordo/shared';
import type { ShoppingCategory, ShoppingStore } from '../api';
import * as fmt from '../../../lib/format';
import { unarchived } from '../../../lib/archive';

/**
 * Units of quantity offered (those of the shopping settings, archived ones apart), with the current one even when
 * archived.
 * @param {readonly { id: string, label: string, archived: boolean }[]} units Units of the settings, in their order.
 * @param {string | null | undefined} [current] Unit of the product or item (its id). Optional.
 * @returns {{ value: string, label: string }[]} Options.
 */
export const unitOptions = (units: readonly { id: string; label: string; archived: boolean }[], current?: string | null) =>
  unarchived(units, current).map((unit) => ({ value: unit.id, label: unit.label }));

/** Fields shared by a product of a base list and an item of a list, as shown in a table. */
export interface ShoppingFields {
  id: string;
  label: string;
  categoryId?: string | null;
  storeId?: string | null;
  url?: string | null;
  note?: string | null;
  quantity?: number | null;
  unitId?: string | null;
  unit?: string | null;
  unitPrice?: number | null;
  memberIds: string[];
  relationIds: string[];
  perishable: boolean;
  storageId?: string | null;
  /** "Best before" date, YYYY-MM-DD. */
  expiresAt?: string | null;
}

/**
 * Products offered to add to a list or a sheet, or to choose for an item: neither archived nor of an archived
 * reference, but the one already chosen.
 * @param {{ shoppingProducts: readonly T[], shoppingBaseLists: readonly { id: string, archived: boolean }[] } | undefined} data Shopping data.
 * @param {string | null} [keep] Product already chosen, kept. Optional. Default = none.
 * @returns {T[]} Products.
 */
export function offeredProducts<T extends { id: string; baseListId: string; archived: boolean }>(
  data: { shoppingProducts: readonly T[]; shoppingBaseLists: readonly { id: string; archived: boolean }[] } | undefined,
  keep: string | null = null,
): T[] {
  const offered = new Set(unarchived(data?.shoppingBaseLists ?? []).map((baseList) => baseList.id));
  return unarchived(data?.shoppingProducts ?? [], keep).filter((product) => product.id === keep || offered.has(product.baseListId));
}

/**
 * Items of a list still to buy: not bought, and not optional (bought if possible).
 * @param {readonly T[]} items Items.
 * @returns {T[]} Items.
 */
export const leftToBuy = <T extends { purchasedAt?: unknown; optional?: boolean | null }>(items: readonly T[]): T[] => items.filter((item) => !item.purchasedAt && !item.optional);

/**
 * Progress of a list: its required items bought, out of all of them (the optional ones apart).
 * @param {readonly { purchasedAt?: unknown, optional?: boolean | null }[]} items Items.
 * @returns {{ bought: number, total: number }} Counts.
 */
export function shoppingProgress(items: readonly { purchasedAt?: unknown; optional?: boolean | null }[]): { bought: number; total: number } {
  const required = items.filter((item) => !item.optional);
  return { bought: required.filter((item) => item.purchasedAt).length, total: required.length };
}

/**
 * Input of a new product or item with only a label, in a category (or store).
 * @param {string} label Label.
 * @param {{ categoryId: string | null, storeId: string | null }} place Category and store.
 * @returns {ShoppingItemInput} Input.
 */
export const blankInput = (label: string, place: Partial<Omit<ShoppingItemInput, 'label'>>): ShoppingItemInput => ({
  label,
  categoryId: null,
  storeId: null,
  url: null,
  note: null,
  quantity: null,
  unitId: null,
  unitPrice: null,
  memberIds: [],
  relationIds: [],
  perishable: false,
  storageId: null,
  expiresAt: null,
  ...place,
});

/**
 * Categories offered in a base list: those attached to it, and those attached to none (a sub-category without any
 * takes those of its parent); the parents of the ones offered stay, to keep the tree.
 * @param {readonly ShoppingCategory[]} categories All categories.
 * @param {string} baseListId Base list.
 * @returns {ShoppingCategory[]} Categories offered.
 */
export function categoriesForBaseList(categories: readonly ShoppingCategory[], baseListId: string): ShoppingCategory[] {
  const byId = mapById(categories);
  /**
   * Base lists a category is offered in, its own or those of the closest parent with some (none: all).
   * @param {ShoppingCategory} category Category.
   * @returns {string[]} Base lists.
   */
  const listsOf = (category: ShoppingCategory): string[] => lineageOf(byId, category.id).find((current) => current.baseListIds.length)?.baseListIds ?? [];

  const kept = new Set<string>();
  for (const category of categories) {
    const lists = listsOf(category);
    if (lists.length && !lists.includes(baseListId)) continue;
    for (const current of lineageOf(byId, category.id)) kept.add(current.id);
  }
  return categories.filter((category) => kept.has(category.id));
}

/** Way products and items are grouped: category, store, way of keeping, or the people they are for. */
export type ShoppingGrouping = 'category' | 'store' | 'storage' | 'people';

/** Column of a shopping table each grouping is made by (the view groups by it, as any table). */
const GROUPING_COLUMNS: Record<ShoppingGrouping, string> = { category: 'category', store: 'store', storage: 'conservation', people: 'people' };

/**
 * Grouping of a shopping table grouped by a column: its category, store, way of keeping or people; null for another
 * column or none (a row dropped or added in a group then changes nothing of its place).
 * @param {string | null | undefined} columnId Column the view groups by.
 * @returns {ShoppingGrouping | null} Grouping.
 */
export function groupingOfColumn(columnId: string | null | undefined): ShoppingGrouping | null {
  return (Object.keys(GROUPING_COLUMNS) as ShoppingGrouping[]).find((grouping) => GROUPING_COLUMNS[grouping] === columnId) ?? null;
}

/** Name of the group of the rows without one, by grouping. */
export const NO_GROUP_NAME: Record<ShoppingGrouping, string> = {
  category: 'Sans catégorie',
  store: 'Sans magasin',
  storage: 'Non périssable ou sans mode',
  people: 'Personne en particulier',
};

/**
 * Keys of the people a row is for: members and relations.
 * @param {{ memberIds: string[], relationIds: string[] }} row Product or item.
 * @returns {string[]} Keys.
 */
export const rowPeopleKeys = (row: { memberIds: string[]; relationIds: string[] }) => peopleKeys({ member: row.memberIds, relation: row.relationIds });

/**
 * Members and relations of people keys.
 * @param {readonly string[]} keys Keys.
 * @returns {{ memberIds: string[], relationIds: string[] }} People of a row.
 */
export const rowPeopleOf = (keys: readonly string[]) => ({ memberIds: idsOfKind(keys, 'member'), relationIds: idsOfKind(keys, 'relation') });

/**
 * Groups a row is in: its category, store or way of keeping, or each of its people (none: the group without).
 * @param {ShoppingFields} row Product or item.
 * @param {ShoppingGrouping} grouping Grouping.
 * @returns {string[]} Group ids.
 */
export function groupsOfRow(row: Pick<ShoppingFields, 'categoryId' | 'storeId' | 'storageId' | 'perishable' | 'memberIds' | 'relationIds'>, grouping: ShoppingGrouping): string[] {
  if (grouping === 'people') return rowPeopleKeys(row);
  const id = grouping === 'category' ? row.categoryId : grouping === 'store' ? row.storeId : row.perishable ? row.storageId : null;
  return id ? [id] : [];
}

/**
 * Fields changed when a row is moved from a group to another (a person replaced by another, or all cleared).
 * @param {ShoppingFields} row Product or item.
 * @param {ShoppingGrouping} grouping Grouping.
 * @param {string | null} from Group it leaves (null: the one without).
 * @param {string | null} to Group it goes to (null: the one without).
 * @returns {Partial<ShoppingItemInput> | null} Changes, null when there is none.
 */
export function moveToGroup(row: ShoppingFields, grouping: ShoppingGrouping, from: string | null, to: string | null): Partial<ShoppingItemInput> | null {
  if (from === to) return null;
  if (grouping === 'category') return { categoryId: to };
  if (grouping === 'store') return { storeId: to };
  if (grouping === 'storage') return to ? { perishable: true, storageId: to } : { storageId: null };
  if (!to) return { memberIds: [], relationIds: [] };
  const keys = rowPeopleKeys(row).filter((key) => key !== from);
  if (keys.includes(to)) return null;
  keys.push(to);
  return rowPeopleOf(keys);
}

/**
 * Fields of a row added in a group.
 * @param {ShoppingGrouping} grouping Grouping.
 * @param {string | null} groupId Group (null: the one without).
 * @returns {Partial<ShoppingItemInput>} Fields.
 */
export function placeInGroup(grouping: ShoppingGrouping, groupId: string | null): Partial<ShoppingItemInput> {
  if (!groupId) return {};
  if (grouping === 'category') return { categoryId: groupId };
  if (grouping === 'store') return { storeId: groupId };
  if (grouping === 'storage') return { perishable: true, storageId: groupId };
  return rowPeopleOf([groupId]);
}

/** What the groups of a shopping table are named from. */
interface ShoppingGroupLabels {
  categories: ShoppingCategory[];
  stores: ShoppingStore[];
  /** Ways of keeping. Optional (needed to group by them). */
  storages?: { id: string; label: string; color?: string | null; position?: number }[];
  /** People by key ("m:id", "r:id"). Optional (needed to group by them). */
  people?: ReadonlyMap<string, string>;
}

/** Row of a shopping table: a category (or store) heading, or a product or an item under it. */
export type ShoppingRow<T> =
  | {
      kind: 'group';
      /** Category or store id, null for the rows without one. */
      id: string | null;
      label: string;
      color: string | null;
      depth: number;
      /** Ids of the categories above it. */
      parents: string[];
      /** Products or items in it and in its sub-categories. */
      items: T[];
    }
  | {
      kind: 'item';
      item: T;
      depth: number;
      /** Category or store it is in (null: none). */
      groupId: string | null;
      /** Ids of the categories above it (its own included). */
      parents: string[];
    };

/** Key of the group without category or store, in the collapsed groups. */
export const NO_GROUP = 'none';

/**
 * Rows of a shopping table: by category, each heading followed by its products or items then by its sub-categories
 * (a tree, as the treasury categories), or by store, way of keeping or person (a row for several people is under each
 * of them); the rows without come last.
 * @param {T[]} items Products or items, in their order.
 * @param {ShoppingGrouping} grouping Grouping.
 * @param {ShoppingGroupLabels} labels Names of the groups.
 * @returns {ShoppingRow<T>[]} Rows.
 */
export function shoppingRows<T extends Pick<ShoppingFields, 'categoryId' | 'storeId' | 'storageId' | 'perishable' | 'memberIds' | 'relationIds'>>(
  items: T[],
  grouping: ShoppingGrouping,
  labels: ShoppingGroupLabels,
): ShoppingRow<T>[] {
  const groups =
    grouping === 'category'
      ? categoryTree(labels.categories).map(({ category, depth, color }) => ({ id: category.id, label: category.label, color, depth, parentId: category.parentId ?? null }))
      : grouping === 'store'
        ? labels.stores.map((store) => ({ id: store.id, label: store.label, color: store.color, depth: 0, parentId: null }))
        : grouping === 'storage'
          ? [...(labels.storages ?? [])]
              .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
              .map((storage) => ({ id: storage.id, label: storage.label, color: storage.color ?? null, depth: 0, parentId: null }))
          : [...(labels.people ?? [])].map(([id, label]) => ({ id, label, color: null, depth: 0, parentId: null }));
  const known = new Set(groups.map((group) => group.id));
  const parentOf = new Map(groups.map((group) => [group.id, group.parentId && known.has(group.parentId) ? group.parentId : null]));
  /**
   * Ids of a group and of the groups above it, the top one first.
   * @param {string} id Group id.
   * @returns {string[]} Ids.
   */
  const chain = (id: string): string[] => {
    const ids: string[] = [];
    for (let current: string | null | undefined = id; current; current = parentOf.get(current)) ids.unshift(current);
    return ids;
  };
  const keysOf = new Map(items.map((item) => [item, groupsOfRow(item, grouping).filter((id) => known.has(id))]));
  const inSubtree = new Map<string, T[]>(groups.map((group) => [group.id, []]));
  for (const item of items) {
    const above = new Set((keysOf.get(item) ?? []).flatMap(chain));
    for (const id of above) inSubtree.get(id)?.push(item);
  }
  const rows: ShoppingRow<T>[] = [];
  for (const group of groups) {
    const subtree = inSubtree.get(group.id) ?? [];
    if (subtree.length === 0) continue;
    const parents = chain(group.id).slice(0, -1);
    rows.push({ kind: 'group', id: group.id, label: group.label, color: group.color, depth: group.depth, parents, items: subtree });
    for (const item of items) if (keysOf.get(item)?.includes(group.id)) rows.push({ kind: 'item', item, depth: group.depth + 1, groupId: group.id, parents: [...parents, group.id] });
  }
  const others = items.filter((item) => !keysOf.get(item)?.length);
  if (others.length) {
    rows.push({ kind: 'group', id: null, label: NO_GROUP_NAME[grouping], color: null, depth: 0, parents: [], items: others });
    for (const item of others) rows.push({ kind: 'item', item, depth: 1, groupId: null, parents: [NO_GROUP] });
  }
  return rows;
}

/**
 * Rows left once the collapsed groups are folded (their headings stay).
 * @param {ShoppingRow<T>[]} rows Rows.
 * @param {ReadonlySet<string>} collapsed Collapsed groups (NO_GROUP for the one without).
 * @returns {ShoppingRow<T>[]} Rows shown.
 */
export const visibleRows = <T>(rows: ShoppingRow<T>[], collapsed: ReadonlySet<string>) => rows.filter((row) => !row.parents.some((id) => collapsed.has(id)));

/**
 * People a product, an item or a sheet item can be for, by id, and their names: beneficiaries, so any contributor and
 * any relation, whatever the project. A relation linked to a contributor is offered once, as the contributor (as
 * `useBeneficiaries`), unless already chosen.
 * @returns {{ members: Map<string, string>, relations: Map<string, string>, byKey: Map<string, string>, options: object[], optionsFor: Function, archived: Set<string> }} Names (also by
 *   people key), select options (`optionsFor(relationIds)`: with the relations already chosen) and the people keys of the archived ones.
 */
export function usePeople() {
  const { data } = useTreasurySettings();
  const { context } = useTaskContext();
  const buildOptions = usePeopleOptions();
  const members = new Map((context?.contributors ?? []).map((contributor) => [contributor.id, personName(contributor)]));
  const relations = new Map((data?.treasuryRelations ?? []).map((relation) => [relation.id, relation.name]));
  const memberOptions = personKeyOptions('member', members);
  const relationOptions = personKeyOptions('relation', relations);
  const linked = new Set((data?.treasuryRelations ?? []).filter((relation) => relation.contributorId).map((relation) => personKey('relation', relation.id)));
  /**
   * Select options: every contributor, the relations not linked to one (or already chosen).
   * @param {readonly string[]} [chosenRelationIds] Relations already chosen. Optional. Default = none.
   * @returns {object[]} Groups of options.
   */
  const optionsFor = (chosenRelationIds: readonly string[] = []) => {
    const chosen = new Set(chosenRelationIds.map((id) => personKey('relation', id)));
    return buildOptions(
      memberOptions,
      relationOptions.filter((option) => !linked.has(option.value) || chosen.has(option.value)),
    );
  };
  const options = optionsFor();
  const byKey = new Map([...memberOptions, ...relationOptions].map((option) => [option.value, option.label]));
  const archived = new Set([
    ...(context?.contributors ?? []).filter((contributor) => contributor.archived).map((contributor) => personKey('member', contributor.id)),
    ...(data?.treasuryRelations ?? []).filter((relation) => relation.archived).map((relation) => personKey('relation', relation.id)),
  ]);
  return { members, relations, byKey, options, optionsFor, archived };
}

/**
 * Open tasks a list can be attached to, with their place.
 * @param {TaskContext | null} context Task context.
 * @returns {object} Tasks and their label.
 */
export function taskChoices(context: TaskContext | null) {
  const tasks = unarchived(context?.tasks ?? []).filter((task) => !task.closed);
  const labelOf = (task: (typeof tasks)[number]) => context?.taskLabel(task) ?? taskNumbered(task);
  return { tasks, labelOf };
}

/**
 * Options of a multi-select of the tasks of a list: the open tasks, and those already chosen (even closed).
 * @param {TaskContext | null} context Task context.
 * @param {string[]} chosen Tasks of the list.
 * @returns {{ value: string, label: string }[]} Options.
 */
export function taskOptions(context: TaskContext | null, chosen: string[]) {
  const { tasks, labelOf } = taskChoices(context);
  const extra = chosen.flatMap((id) => {
    const task = context?.taskById.get(id);
    return task && !tasks.includes(task) ? [task] : [];
  });
  return [...extra, ...tasks].map((task) => ({ value: task.id, label: labelOf(task) }));
}

/**
 * Tasks of a list known to the task context.
 * @param {{ taskIds: string[] }} list List.
 * @param {TaskContext | null} context Task context.
 * @returns {TaskContext['tasks']} Tasks.
 */
export function listTasks(list: { taskIds: string[] }, context: TaskContext | null) {
  return list.taskIds.flatMap((id) => {
    const task = context?.taskById.get(id);
    return task ? [task] : [];
  });
}

/**
 * Whether a list is closed: by hand, or along with its tasks (all of them closed). The task context gives the state
 * of the tasks right away (after a task is closed or reopened).
 * @param {{ closed: boolean, closedAt: string | null, taskIds: string[] }} list List.
 * @param {TaskContext | null} context Task context.
 * @returns {boolean} Closed.
 */
export function listClosed(list: { closed: boolean; closedAt: string | null; taskIds: string[] }, context: TaskContext | null): boolean {
  if (list.closedAt) return true;
  const tasks = listTasks(list, context);
  if (!context || tasks.length < list.taskIds.length) return list.closed;
  return tasks.length > 0 && tasks.every((task) => task.closed);
}

/**
 * Lists whose tasks belong to some projects.
 * @param {T[]} lists Lists.
 * @param {TaskContext | null} context Task context.
 * @param {ReadonlySet<string>} projectIds Projects.
 * @returns {T[]} Lists of the projects.
 */
export function listsOfProjects<T extends { taskIds: string[] }>(lists: T[], context: TaskContext | null, projectIds: ReadonlySet<string>): T[] {
  return lists.filter((list) => listTasks(list, context).some((task) => task.projectId !== null && projectIds.has(task.projectId)));
}

/** Color of the units (they show none: the color rule asks for one). */
export const UNIT_COLOR = DEFAULT_LABEL_COLOR;

/**
 * « Gâteau · 1,5 »: a sheet an item of a list comes from, with its share (none: its label alone).
 * @param {{ label: string, quantity: number | null }} source Sheet and share.
 * @returns {string} Text.
 */
export const sheetSourceText = (source: { label: string; quantity: number | null }) => (source.quantity !== null ? `${source.label} · ${fmt.quantity({ quantity: source.quantity })}` : source.label);

/**
 * Shopping lists of a task, the archived ones hidden (its « Achats », the count of its « Ressources »).
 * @param {readonly T[]} lists Every list.
 * @param {string} taskId Task id.
 * @returns {T[]} Its lists.
 * @template T
 */
export function taskShoppingLists<T extends { taskIds: readonly string[]; archived?: boolean | null }>(lists: readonly T[], taskId: string): T[] {
  return unarchived(lists).filter((list) => list.taskIds.includes(taskId));
}
