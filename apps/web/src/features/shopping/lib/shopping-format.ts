import { idsOfKind, peopleKeys } from '../../../components/people/people-keys';
import { categoryTree } from '../../../components/tree/category-tree';
import { type TaskContext, taskNumbered } from '../../tasks/hooks/use-task-context';
import type { ShoppingItemInput } from '@ordo/shared';
import type { ShoppingCategory, ShoppingStore } from '../api';
import * as fmt from '../../../lib/format';
import { countOf, plural } from '../../../lib/text';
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

/** Fields shared by a product and an item of a list, as shown in a table. */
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
 * Products offered to add to a list or a list, or to choose for an item: those not archived, and the
 * one already chosen.
 * @param {{ shoppingProducts: readonly T[] } | undefined} data Shopping data.
 * @param {string | null} [keep] Product already chosen, kept. Optional. Default = none.
 * @returns {T[]} Products.
 */
export function offeredProducts<T extends { id: string; archived: boolean }>(data: { shoppingProducts: readonly T[] } | undefined, keep: string | null = null): T[] {
  return unarchived(data?.shoppingProducts ?? [], keep);
}

/** What tells an item of a list covered by the stock (`covered`, told by the API; a query may leave it out), or with 0 typed by hand (`typedQuantity`). */
type CoverFields = { purchasedAt?: unknown; covered?: boolean | null; typedQuantity?: number | null };

/**
 * Whether an item of a list is covered by the stock (`covered`, read by the API, `itemsToBuy`): not bought, without a
 * quantity typed by hand, nothing to buy while one of its lists asks for something. Shown greyed with « déjà en
 * stock », its « Acheté » disabled, left out of what is to buy.
 * @param {CoverFields} item Item.
 * @returns {boolean} Covered by the stock.
 */
export const stockCovered = (item: CoverFields): boolean => !item.purchasedAt && Boolean(item.covered);

/** Words of a quantity of an item typed by hand, in place of the computed one: on its mark, in its form. */
export const TYPED_QUANTITY = 'Quantité modifiée à la main';

/**
 * What the mark of a quantity typed by hand says: « Quantité modifiée à la main (calculée : 2 kg) », « (calculée :
 * aucune) » when its lists give none.
 * @param {{ computedQuantity?: number | null, unit?: string | null }} item Item.
 * @returns {string} Text.
 */
export const typedQuantityText = (item: { computedQuantity?: number | null; unit?: string | null }): string =>
  `${TYPED_QUANTITY} (calculée : ${item.computedQuantity == null ? 'aucune' : fmt.quantity({ quantity: item.computedQuantity, unit: item.unit })})`;

/**
 * Placeholder and description of the « Quantité » field of an item in its form: bought, what was bought; else the
 * computed quantity as placeholder (empty: it applies), and whether a quantity is typed by hand in its place.
 * @param {{ purchasedAt?: unknown, typedQuantity?: number | null, computedQuantity?: number | null, unit?: string | null }} [item] Item (none: a new one).
 * @returns {{ placeholder?: string, description: string }} Words.
 */
export function quantityFieldWords(item?: { purchasedAt?: unknown; typedQuantity?: number | null; computedQuantity?: number | null; unit?: string | null }): { placeholder?: string; description: string } {
  if (item?.purchasedAt) return { description: 'Achetée : elle se change dans le tableau de sa liste (la quantité reçue).' };
  const computed = item?.computedQuantity == null ? undefined : fmt.quantity({ quantity: item.computedQuantity, unit: item.unit });
  if (item && item.typedQuantity != null) return { placeholder: computed, description: `${typedQuantityText(item)} : videz-la pour revenir à la quantité calculée.` };
  return { placeholder: computed, description: 'Vide : la quantité calculée (ce que demandent ses listes, moins le stock). Une quantité tapée la remplace.' };
}

/**
 * Whether an item of a list has nothing to buy, not bought: covered by the stock, or 0 typed by hand. Its « Acheté »
 * disabled, left out of what is to buy and of the progress (the API refuses to tick it).
 * @param {CoverFields} item Item.
 * @returns {boolean} Nothing to buy.
 */
export const nothingToBuy = (item: CoverFields): boolean => stockCovered(item) || (!item.purchasedAt && item.typedQuantity === 0);

/** Why « Acheté » of an item with nothing to buy is disabled: « Déjà en stock », « Quantité à 0 »; none otherwise. */
export const nothingToBuyHint = (item: CoverFields): string | null => (stockCovered(item) ? 'Déjà en stock' : nothingToBuy(item) ? 'Quantité à 0' : null);

/**
 * Items of a list still to buy: not bought, not optional (bought if possible), with something to buy (`nothingToBuy`).
 * @param {readonly T[]} items Items.
 * @returns {T[]} Items.
 */
export const leftToBuy = <T extends { optional?: boolean | null } & CoverFields>(items: readonly T[]): T[] => items.filter((item) => !item.purchasedAt && !item.optional && !nothingToBuy(item));

/** What the progress of a list reads of an item: bought, optional, covered by the stock. */
export type ProgressItem = { optional?: boolean | null } & CoverFields;

/**
 * Progress of a list: its required items bought, out of all of them (the optional ones and those with nothing to buy apart).
 * @param {readonly ProgressItem[]} items Items.
 * @returns {{ bought: number, total: number }} Counts.
 */
export function shoppingProgress(items: readonly ProgressItem[]): { bought: number; total: number } {
  const required = items.filter((item) => !item.optional && !nothingToBuy(item));
  return { bought: required.filter((item) => item.purchasedAt).length, total: required.length };
}

/** Fields of a product or an item changed in a shared table or form: those they share, an item's date, quantity typed by hand and « optional ». */
export type ShoppingRowPatch = Partial<ShoppingItemInput>;

/**
 * Input of a new product or item with only a label, in a category (or store): the fields they share (an item's date
 * and quantity typed by hand left empty: the computed one).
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
  unitId: null,
  unitPrice: null,
  memberIds: [],
  relationIds: [],
  perishable: false,
  storageId: null,
  ...place,
});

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
export function shoppingListTasks(list: { taskIds: string[] }, context: TaskContext | null) {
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
export function shoppingListClosed(list: { closed: boolean; closedAt: string | null; taskIds: string[] }, context: TaskContext | null): boolean {
  if (list.closedAt) return true;
  const tasks = shoppingListTasks(list, context);
  if (!context || tasks.length < list.taskIds.length) return list.closed;
  return tasks.length > 0 && tasks.every((task) => task.closed);
}

/**
 * Shopping lists and orders in some projects (a project and its sub-projects): a list by any of its projects (its own,
 * those of its tasks, those of the routines of its occurrences: `projectIds`), an order by its own project.
 * @param {T[]} rows Shopping lists (`projectIds`) or orders (`projectId`).
 * @param {ReadonlySet<string>} projectIds Projects.
 * @returns {T[]} Those of the projects.
 */
export function shoppingOfProjects<T extends { projectIds: readonly string[] } | { projectId?: string | null }>(rows: T[], projectIds: ReadonlySet<string>): T[] {
  return rows.filter((row) => ('projectIds' in row ? row.projectIds : row.projectId ? [row.projectId] : []).some((id) => projectIds.has(id)));
}

/**
 * « Crêpes · 2 kg » : a list an item comes from and what it asks for (on a shopping list, before the stock; else its share).
 * @param {{ label: string, quantity: number | null, needed?: number | null }} source Source.
 * @param {string | null} [unit] Unit of the item. Optional. Default = none.
 * @returns {string} Text.
 */
export function listSourceText(source: { label: string; quantity: number | null; needed?: number | null }, unit: string | null = null): string {
  const asked = source.needed ?? source.quantity;
  return asked !== null ? `${source.label} · ${fmt.quantity({ quantity: asked, unit })}` : source.label;
}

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

/**
 * Shopping lists for an occurrence of a routine (by the day that identifies it), the archived ones left out.
 * @param {readonly T[]} lists Shopping lists.
 * @param {{ routineId: string, date: string }} occurrence Routine and day of the occurrence.
 * @returns {T[]} Its lists.
 */
export function occurrenceShoppingLists<T extends { routineOccurrences: readonly { routineId: string; date: string }[]; archived?: boolean | null }>(
  lists: readonly T[],
  occurrence: { routineId: string; date: string },
): T[] {
  return unarchived(lists).filter((list) => list.routineOccurrences.some((link) => link.routineId === occurrence.routineId && link.date === occurrence.date));
}

/** What `stockLossText` reads of a product: whether it is followed in stock, and its unit. */
type StockLossProduct = { id: string; stockTracked: boolean; unit?: string | null };

/**
 * What deleting products takes from the stock, told in their confirmation: the lots of each one in stock (with its
 * quantity, one product) and the history of their stock; nothing for those neither followed, nor in stock, nor with a
 * stock history.
 * @param {readonly StockLossProduct[]} products Products deleted.
 * @param {{ quantities: ReadonlyMap<string, number>, history: ReadonlySet<string> }} stock Quantity in stock of each product, and those with a stock history.
 * @returns {string} Words, starting with a space (empty when nothing is lost).
 */
export function stockLossText(products: readonly StockLossProduct[], { quantities, history }: { quantities: ReadonlyMap<string, number>; history: ReadonlySet<string> }): string {
  const stocked = products.filter((product) => product.stockTracked || quantities.has(product.id) || history.has(product.id));
  if (!stocked.length) return '';
  if (products.length === 1) {
    const [product] = stocked;
    return ` Ses lots (${fmt.quantity({ quantity: quantities.get(product.id) ?? 0, unit: product.unit })} en stock) et l’historique de son stock seront supprimés.`;
  }
  return ` ${countOf(stocked.length, 'produit')} ${plural(stocked.length, 'a', 'ont')} du stock ou un historique de stock : ${plural(stocked.length, 'ses', 'leurs')} lots et l’historique de ${plural(stocked.length, 'son', 'leur')} stock seront supprimés.`;
}

/** What the stock changes to the lists added to a shopping list, said where they are chosen. */
export const STOCK_LACK_NOTE = 'Un produit suivi en stock n’ajoute que ce qui manque au stock.';

/**
 * Toast once lists are added to a shopping list or an order: what was done, then, when the stock covered some of
 * their items, how many were added and how many are already in stock (« Liste ajoutée : 2 éléments ajoutés, 3 déjà en
 * stock. »).
 * @param {string} done What was done, without its full stop (« Liste ajoutée »).
 * @param {{ added: number, covered: number }} result Items of the lists added, and those the stock covers.
 * @returns {string} Message.
 */
export function listsAddedMessage(done: string, { added, covered }: { added: number; covered: number }): string {
  return covered ? `${done} : ${countOf(added, 'élément')} ${plural(added, 'ajouté')}, ${covered} déjà en stock.` : `${done}.`;
}
