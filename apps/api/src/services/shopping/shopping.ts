import { deletingFilterValues, forgetFilterValues } from '../workspaces/saved-filters';
import {
  DEFAULT_SHOPPING_UNITS,
  formatOptionalDay,
  type ProductStockInput,
  productStockSchema,
  parseOptionalDay,
  type ItemTarget,
  type RoutineOccurrenceLink,
  type ShoppingItemInput,
  shoppingItemSchema,
  shoppingListFormSchema,
  shoppingListLabelSchema,
  type ShoppingProductInput,
  shoppingProductSchema,
  type ShoppingUnitInput,
  shoppingUnitSchema,
  sumOf,
  SHOPPING_LIST_BOUGHT_DRAFT_MESSAGE,
} from '@ordo/shared';
import { createLabelService, type LabelRows } from '../core/labels';
import { inTransaction, prisma } from '../../db';
import { productsMissing, productStockColumns } from './stock';
import { BOUGHT_QUANTITY_MESSAGE, REPLACEMENT_UNIT_MESSAGE, writePurchased } from './purchases';
import { productOfItem } from './item-products';
import { copiedSourceRows, COVERED_MESSAGE, NOTHING_TO_BUY_MESSAGE, SOURCES_ORDER, typedZero } from './list-parts';
import { assertItemBuyable, holderItems, lockedUnderHolder, lockHolderItems, lockPlace } from './holders';
import { itemsToBuy, itemToBuy, type ItemToBuy } from './list-stock';
import { peopleData, peopleIds, withPeople, type WithPeople, assertPeople } from './people';
import {
  type Prisma,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingProduct,
  type ShoppingStorage,
  type ShoppingStore,
  type ShoppingUnit,
} from '../../generated/prisma/client';
import { clientError, fieldError, orNotFound, parseInput } from '../../graphql/errors';
import { BY_POSITION, nextPositionIn } from '../core/ordering';
import { assertExists, deleteOrNotFound, findOrNotFound } from '../core/lookup';
import { assertActive, assertNotArchived, refuseArchived, activeIds, findActive, archivedRows, type ArchiveWrites } from '../core/archive';
import { draftedRows, type DraftWrites } from '../core/drafts';
import { activeProducts, assertActiveRefs, type ShoppingRefs } from './refs';
import { linkRows, relinkRows } from '../core/relations';
import { fromDecimal, toDecimal } from '../core/decimal';
import { checkedPatch, givenColumns, patchGives } from '../core/patch';
import { assertRoutineOccurrences, shoppingListOccurrences, writeRoutineOccurrences } from './list-routines';
import { lockRowsForShare } from '../core/locks';

/**
 * Checks the category and the store of a product or an item.
 * @param {{ categoryId: string | null, storeId: string | null }} input Product or item.
 * @returns {Promise<void>}
 */
async function assertPlaces({ categoryId, storeId }: { categoryId: string | null; storeId: string | null }): Promise<void> {
  await assertExists(prisma.category, categoryId, 'Catégorie');
  await assertExists(prisma.shoppingStore, storeId, 'Magasin');
}

/**
 * Checks the storage mode of a product or an item.
 * @param {string | null} storageId Storage mode.
 * @returns {Promise<void>}
 */
async function assertStorage(storageId: string | null): Promise<void> {
  await assertExists(prisma.shoppingStorage, storageId, 'Mode de conservation');
}

/** Fields of a product or an item as validated (the date, the quantity typed by hand and « optional » of an item apart). */
type Parsed = Omit<ReturnType<typeof shoppingItemSchema.parse>, 'optional' | 'typedQuantity' | 'expiresAt'>;

/**
 * Row fields of a product or an item (people apart; the date of an item: `itemFields`).
 * @param {Parsed} input Validated input.
 * @returns {object} Fields.
 */
const fields = (input: Parsed) => ({
  label: input.label,
  categoryId: input.categoryId,
  storeId: input.storeId,
  url: input.url,
  note: input.note,
  unitId: input.unitId,
  unitPrice: toDecimal(input.unitPrice),
  perishable: input.perishable,
  // Storage mode only for what is perishable.
  storageId: input.perishable ? input.storageId : null,
});

/**
 * Row fields of an item (people apart): those of a product, and its date (only for what is perishable).
 * @param {Parsed & { expiresAt: string | null }} input Validated input.
 * @returns {object} Fields.
 */
const itemFields = (input: Parsed & { expiresAt: string | null }) => ({ ...fields(input), expiresAt: input.perishable ? parseOptionalDay(input.expiresAt) : null });

/**
 * Validates a product or an item and checks what it refers to.
 * @param {T} schema Schema.
 * @param {unknown} input Input.
 * @param {ShoppingRefs | null} [current] Settings items it has now (still valid when archived). Optional. Default = a new one.
 * @returns {Promise<z.output<T>>} Validated input.
 */
async function parseShopping<T extends typeof shoppingItemSchema | typeof shoppingProductSchema>(schema: T, input: unknown, current?: ShoppingRefs | null) {
  const parsed = parseInput(schema, input) as ReturnType<T['parse']>;
  await assertPlaces(parsed);
  await assertStorage(parsed.perishable ? parsed.storageId : null);
  await assertActiveRefs({ categoryId: parsed.categoryId, storeId: parsed.storeId, storageId: parsed.perishable ? parsed.storageId : null, unitId: parsed.unitId }, current);
  await assertPeople(parsed);
  return parsed;
}

/** A product or an item as stored, read with its people. */
type StoredShopping = (ShoppingProduct | ShoppingItem) & WithPeople;

/**
 * Fields of a product or an item as stored, in the shape of its input (the base of a patch; the date of an item
 * apart).
 * @param {StoredShopping} row Product or item, with its people.
 * @returns {object} Fields.
 */
const storedFields = (row: StoredShopping) => ({
  label: row.label,
  categoryId: row.categoryId,
  storeId: row.storeId,
  url: row.url,
  note: row.note,
  unitId: row.unitId,
  unitPrice: fromDecimal(row.unitPrice),
  perishable: row.perishable,
  storageId: row.storageId,
  ...peopleIds(row),
});

/** Fields of a product or an item written together: whether it perishes, its storage mode and the date of an item (none when it does not). */
const PERISHABLE_COLUMNS = [['perishable', 'storageId', 'expiresAt']] as const;

/**
 * Checks what the fields given of a product or an item refer to, as for a whole one (`parseShopping`): its category,
 * store and storage mode exist and are not newly archived, its unit is not archived, its people are beneficiaries.
 * The fields left as stored are not read again (those it has stay valid).
 * @param {Parsed} values Product or item once patched.
 * @param {Partial<ShoppingItemInput>} changes Fields given.
 * @param {ShoppingRefs} current Settings items it has now.
 * @returns {Promise<void>}
 */
async function assertGivenRefs(values: Parsed, changes: Partial<ShoppingItemInput>, current: ShoppingRefs): Promise<void> {
  /**
   * Value of a field when the patch gives it (else null: nothing to check).
   * @param {keyof ShoppingItemInput} field Field.
   * @param {string | null} value Value once patched.
   * @returns {string | null} Value to check.
   */
  const given = (field: keyof ShoppingItemInput, value: string | null) => (patchGives(changes, [field]) ? value : null);
  const storageId = patchGives(changes, ['perishable', 'storageId']) && values.perishable ? values.storageId : null;
  const refs = { categoryId: given('categoryId', values.categoryId), storeId: given('storeId', values.storeId) };
  await assertPlaces(refs);
  await assertStorage(storageId);
  await assertActiveRefs({ ...refs, storageId, unitId: given('unitId', values.unitId) }, current);
  if (patchGives(changes, ['memberIds', 'relationIds'])) await assertPeople(values);
}

/**
 * Columns of a product or an item saved from a patch: those of the fields given (its storage mode, and the date of an
 * item, with whether it perishes), its people when one of them is given.
 * @param {ReturnType<typeof fields>} data Row fields once patched (`fields`, or `itemFields`).
 * @param {Parsed} values Product or item once patched.
 * @param {Partial<ShoppingItemInput>} changes Fields given.
 * @returns {object} Prisma data.
 */
const givenShoppingColumns = (data: ReturnType<typeof fields>, values: Parsed, changes: Partial<ShoppingItemInput>) => ({
  ...givenColumns(data, changes, PERISHABLE_COLUMNS),
  ...(patchGives(changes, ['memberIds', 'relationIds']) && peopleData(values, 'set')),
});

// Stores and storage modes --------------------------------------------------------------------------------------

/** Writes of the stores. */
export const SHOPPING_STORE_ROWS: LabelRows<ShoppingStore> = {
  insertOne: (data) => prisma.shoppingStore.create({ data: data as Prisma.ShoppingStoreUncheckedCreateInput }),
  writeOne: (id, data) => prisma.shoppingStore.update({ where: { id }, data }),
  removeById: (id) => prisma.shoppingStore.deleteMany({ where: { id } }),
  forget: (ids) => forgetFilterValues(ids),
};

/** Writes of the storage modes. */
export const SHOPPING_STORAGE_ROWS: LabelRows<ShoppingStorage> = {
  insertOne: (data) => prisma.shoppingStorage.create({ data: data as Prisma.ShoppingStorageUncheckedCreateInput }),
  writeOne: (id, data) => prisma.shoppingStorage.update({ where: { id }, data }),
  removeById: (id) => prisma.shoppingStorage.deleteMany({ where: { id } }),
  forget: (ids) => forgetFilterValues(ids),
};

/** Stores (or suppliers) the products are bought at; products and items of a deleted one are left without one. */
export const shoppingStores = createLabelService<ShoppingStore>('shoppingStore', SHOPPING_STORE_ROWS, { notFound: 'Magasin', conflict: 'Un magasin porte déjà ce libellé.' });

/** Storage modes of the perishable products; products and items of a deleted one are left without one. */
export const shoppingStorages = createLabelService<ShoppingStorage>('shoppingStorage', SHOPPING_STORAGE_ROWS, { notFound: 'Mode de conservation', conflict: 'Un mode de conservation porte déjà ce libellé.' });

// Products -------------------------------------------------------------------------------------------------------

/**
 * Columns of a product of its own (the fields it shares with an item apart): how it is renewed, whether it is marked
 * missing by hand (any product), its threshold in stock.
 * @param {ReturnType<typeof shoppingProductSchema.parse>} values Product as validated.
 * @returns {object} Columns.
 */
const productColumns = (values: ReturnType<typeof shoppingProductSchema.parse>) => ({ renewal: values.renewal, missing: values.missing, stockThreshold: toDecimal(values.stockThreshold) });

/** Stock settings of a new product given none: not followed, used up, not added by itself, no place. */
const NO_STOCK: ProductStockInput = { stockTracked: false, consumable: true, autoStock: false, stockLocationId: null };

/**
 * Adds a product to the products, with its stock settings (those not given: not followed in stock, used up, not added
 * by itself, no place; its place existing and not archived).
 * @param {ShoppingProductInput} input Product.
 * @param {Partial<ProductStockInput>} [stock] Stock settings given. Optional. Default = none.
 * @returns {Promise<ShoppingProduct>} Product.
 */
export async function createProduct(input: ShoppingProductInput, stock: Partial<ProductStockInput> = {}): Promise<ShoppingProduct> {
  const data = await parseShopping(shoppingProductSchema, input);
  const settings = parseInput(productStockSchema, { ...NO_STOCK, ...stock });
  await assertActive(prisma.stockLocation, settings.stockLocationId, 'Emplacement', { field: 'stockLocationId' });
  return prisma.shoppingProduct.create({
    data: { ...fields(data), ...productColumns(data), ...productStockColumns(settings, settings), ...peopleData(data, 'connect') },
  });
}

/**
 * Changes some fields of a product (`undefined`: unchanged; null empties a field that may be empty),
 * checked as the whole product; what the fields given refer to checked, and only their columns written. The lists
 * already made keep their copy.
 * @param {string} id Product id.
 * @param {Partial<ShoppingProductInput>} changes Fields given.
 * @returns {Promise<ShoppingProduct>} Product.
 */
export async function updateProduct(id: string, changes: Partial<ShoppingProductInput>): Promise<ShoppingProduct> {
  const current = await orNotFound(prisma.shoppingProduct.findUnique({ where: { id }, include: withPeople }), 'Produit');
  refuseArchived(current);
  const stored = { ...storedFields(current), renewal: current.renewal, missing: current.missing, stockThreshold: fromDecimal(current.stockThreshold) };
  const { values } = checkedPatch(shoppingProductSchema, stored, changes);
  await assertGivenRefs(values, changes, current);
  return prisma.shoppingProduct.update({
    where: { id },
    data: { ...givenShoppingColumns(fields(values), values, changes), ...givenColumns(productColumns(values), changes) },
  });
}

/**
 * Marks products as missing or not by hand, in one transaction: any product (renewed regularly or occasional, followed
 * in stock or not: one followed in stock is also missing by its stock).
 * @param {string[]} ids Product ids.
 * @param {boolean} missing Missing.
 * @returns {Promise<void>}
 */
export async function setProductsMissing(ids: string[], missing: boolean): Promise<void> {
  const unique = await activeProducts(ids);
  await prisma.shoppingProduct.updateMany({ where: { id: { in: unique } }, data: { missing } });
}

/**
 * Products missing, not archived (`productMissing`: marked by hand, or by their stock), by label.
 * @returns {Promise<(ShoppingProduct & WithPeople)[]>} Products, with their people.
 */
async function missingProducts(): Promise<(ShoppingProduct & WithPeople)[]> {
  const products = await prisma.shoppingProduct.findMany({
    // Marked by hand, or renewed regularly and followed in stock (missing by its stock).
    where: { archivedAt: null, OR: [{ missing: true }, { renewal: 'REGULAR', stockTracked: true }] },
    include: withPeople,
    orderBy: { label: 'asc' },
  });
  const missing = await productsMissing(products);
  return products.filter((_product, index) => missing[index]);
}

/**
 * Removes a product from the products, even archived (the items of the lists made from it stay, without it): its lots
 * and its stock history go with it.
 * @param {string} id Product id.
 * @returns {Promise<void>}
 */
export async function deleteProduct(id: string): Promise<void> {
  await deletingFilterValues([id], () => deleteOrNotFound(prisma.shoppingProduct.deleteMany({ where: { id } }), 'Produit'));
}

// Units ----------------------------------------------------------------------------------------------------------

/** Writes of the units of quantity. */
export const SHOPPING_UNIT_ROWS: LabelRows<ShoppingUnit> = {
  insertOne: (data) => prisma.shoppingUnit.create({ data: data as Prisma.ShoppingUnitUncheckedCreateInput }),
  writeOne: (id, data) => prisma.shoppingUnit.update({ where: { id }, data }),
  removeById: (id) => prisma.shoppingUnit.deleteMany({ where: { id } }),
  forget: (ids) => forgetFilterValues(ids),
};

/**
 * Units of quantity: products, items of shopping lists, of lists and of checklists point to them
 * (`unitId`): renamed, they show the new label; deleted, they are left without unit (`onDelete: SetNull`).
 */
const shoppingUnits = createLabelService<ShoppingUnit>('shoppingUnit', SHOPPING_UNIT_ROWS, { notFound: 'Unité', conflict: 'Une unité porte déjà ce libellé.' }, { schema: shoppingUnitSchema });

/** Rows in a setting of the articles (a unit, a category): how many of each kind are in it. */
export interface ShoppingUsage {
  id: string;
  count: number;
}

/**
 * Rows in each setting, their counts by kind added up.
 * @param {{ id: string, _count: Record<string, number> }[]} rows Settings with their counts.
 * @returns {ShoppingUsage[]} Count of each.
 */
const usageOf = (rows: { id: string; _count: Record<string, number> }[]): ShoppingUsage[] => rows.map(({ id, _count }) => ({ id, count: sumOf(Object.values(_count), (count) => count) }));

/**
 * Rows in each unit: products, items of shopping lists, of lists and of checklists (archived ones included).
 * @returns {Promise<ShoppingUsage[]>} Count of each unit.
 */
export async function unitUsage(): Promise<ShoppingUsage[]> {
  return usageOf(await prisma.shoppingUnit.findMany({ select: { id: true, _count: { select: { products: true, shoppingItems: true, listItems: true, checklistItems: true } } } }));
}

/**
 * Rows in each category, everywhere a category is given: products, items of shopping lists, of lists and of
 * checklists (archived ones included).
 * @returns {Promise<ShoppingUsage[]>} Count of each category.
 */
export async function categoryUsage(): Promise<ShoppingUsage[]> {
  return usageOf(await prisma.category.findMany({ select: { id: true, _count: { select: { products: true, shoppingItems: true, listItems: true, checklistItems: true } } } }));
}

/**
 * Creates a unit of quantity, after the others.
 * @param {ShoppingUnitInput} input Label.
 * @returns {Promise<ShoppingUnit>} Unit.
 */
export function createUnit(input: ShoppingUnitInput): Promise<ShoppingUnit> {
  return shoppingUnits.create(input);
}

/**
 * Renames a unit: the rows in it show its new label.
 * @param {string} id Unit id.
 * @param {Partial<ShoppingUnitInput>} input Changes.
 * @returns {Promise<ShoppingUnit>} Unit.
 */
export function updateUnit(id: string, input: Partial<ShoppingUnitInput>): Promise<ShoppingUnit> {
  return shoppingUnits.update(id, input);
}

/**
 * Deletes a unit: the rows in it are left without one (their quantity stays; `onDelete: SetNull`).
 * @param {string} id Unit id.
 * @returns {Promise<void>}
 */
export async function deleteUnit(id: string): Promise<void> {
  await deletingFilterValues([id], () => deleteOrNotFound(prisma.shoppingUnit.deleteMany({ where: { id } }), 'Unité'));
}

// Lists ----------------------------------------------------------------------------------------------------------

/**
 * Item data copied from a product (or from another item), not bought: the quantity given as typed by hand (none: the
 * quantity computed from its lists, `itemsToBuy`).
 * @param {ShoppingProduct | ShoppingItem} source Product or item, with its people.
 * @param {string | null} productId Product the item comes from.
 * @param {number} position Position in the list.
 * @param {Prisma.Decimal | null} [typedQuantity] Quantity typed by hand. Optional. Default = none.
 * @returns {object} Nested item creation.
 */
export const copyOf = (source: (ShoppingProduct | ShoppingItem) & WithPeople, productId: string | null, position: number, typedQuantity: Prisma.Decimal | null = null) => ({
  productId,
  label: source.label,
  categoryId: source.categoryId,
  storeId: source.storeId,
  url: source.url,
  note: source.note,
  quantity: null,
  typedQuantity,
  unitId: source.unitId,
  unitPrice: source.unitPrice,
  perishable: source.perishable,
  storageId: source.storageId,
  position,
  ...peopleData(peopleIds(source), 'connect'),
});

/**
 * Whether the tasks of a list close it: it has some, all closed.
 * @param {{ closedAt: Date | null }[]} tasks Tasks of the list.
 * @returns {boolean} Closed along with its tasks.
 */
export const tasksClosed = (tasks: { closedAt: Date | null }[]): boolean => tasks.length > 0 && tasks.every((task) => task.closedAt !== null);

/**
 * Loads a list that can be changed: NOT_FOUND, or BAD_USER_INPUT when it is archived (read only).
 * @param {string} id List id.
 * @returns {Promise<ShoppingList>} List.
 */
export function findOpenShoppingList(id: string): Promise<ShoppingList> {
  return findActive(prisma.shoppingList, id, 'Liste d’achats');
}

/** Message of the error refusing a change of the items of a closed list. */
export const CLOSED_LIST_MESSAGE = 'Liste d’achats clôturée : rouvrez-la, ou rouvrez l’une de ses tâches, pour changer ses éléments.';

/**
 * Tasks of a list, with whether each is closed.
 * @param {string} id List id.
 * @returns {Promise<{ closedAt: Date | null }[]>} Tasks.
 */
const shoppingListTasks = (id: string): Promise<{ closedAt: Date | null }[]> => prisma.task.findMany({ where: { shoppingLists: { some: { shoppingListId: id } } }, select: { closedAt: true } });

/**
 * Loads a list whose items can be changed (added, changed, duplicated, made a product, removed, a list added or
 * taken out): NOT_FOUND, BAD_USER_INPUT « Élément archivé… » when it is archived, or « Liste clôturée… » when it is
 * closed (by hand, or with its tasks all closed). Ticking its items stays allowed on a closed list (the store mode).
 * @param {string} id List id.
 * @returns {Promise<ShoppingList>} List.
 */
export async function findEditableShoppingList(id: string): Promise<ShoppingList> {
  const list = await findOpenShoppingList(id);
  if (list.closedAt || tasksClosed(await shoppingListTasks(id))) throw clientError('BAD_USER_INPUT', CLOSED_LIST_MESSAGE);
  return list;
}

/**
 * Refuses a change of an item whose list is archived or closed; an item of an order without list, when its order is
 * archived.
 * @param {{ shoppingListId: string | null, orderId: string | null }} item Item.
 * @returns {Promise<void>}
 */
const assertItemEditable = async (item: { shoppingListId: string | null; orderId: string | null }): Promise<void> => {
  if (item.shoppingListId) await findEditableShoppingList(item.shoppingListId);
  else await assertNotArchived('SHOPPING_ORDER', item.orderId);
};

/** Shopping list, order and holder of items (`holderId`: the shopping list, else the order). */
export interface ItemPlace {
  shoppingListId: string | null;
  orderId: string | null;
  holderId: string;
}

/**
 * Place of the items of a list in no order: the list holds them.
 * @param {string} shoppingListId Shopping list.
 * @returns {ItemPlace} List, no order, the list as holder.
 */
export const shoppingListPlace = (shoppingListId: string): ItemPlace => ({ shoppingListId, orderId: null, holderId: shoppingListId });

/**
 * List, order and holder of the items added to a target, checked: a list whose items can be changed
 * (`findEditableShoppingList`); an order (« Commande introuvable. »), whose list's items can be changed when it has one, not
 * archived when it has none.
 * @param {ItemTarget} target List or order.
 * @returns {Promise<ItemPlace>} List, order and holder of the items.
 */
export async function editablePlace(target: ItemTarget): Promise<ItemPlace> {
  if (target.shoppingListId !== undefined) {
    await findEditableShoppingList(target.shoppingListId);
    return shoppingListPlace(target.shoppingListId);
  }
  const order = await findOrNotFound(prisma.shoppingOrder, target.orderId, 'Commande');
  if (order.shoppingListId) await findEditableShoppingList(order.shoppingListId);
  else refuseArchived(order);
  return { shoppingListId: order.shoppingListId, orderId: order.id, holderId: order.holderId };
}

/**
 * Creates items in a place (a list, an order), in their order, each with its holder, its people and its sources (a
 * copy of an item of a shopping list).
 * @param {ItemPlace} place List, order and holder.
 * @param {(ReturnType<typeof copyOf> & { sources?: { create: ReturnType<typeof copiedSourceRows> } })[]} rows Items.
 * @returns {Promise<string[]>} Items created, in their order.
 */
async function createItems(place: ItemPlace, rows: (ReturnType<typeof copyOf> & { sources?: { create: ReturnType<typeof copiedSourceRows> } })[]): Promise<string[]> {
  const created: string[] = [];
  for (const row of rows) created.push((await prisma.shoppingItem.create({ data: { ...row, ...place }, select: { id: true } })).id);
  return created;
}

/**
 * Checks the tasks a list is attached to.
 * @param {string[]} taskIds Tasks.
 * @param {string[]} [current] Tasks it is attached to now (still valid when archived). Optional. Default = none.
 * @returns {Promise<string[]>} Tasks, without duplicates.
 */
async function assertTasks(taskIds: string[], current: string[] = []): Promise<string[]> {
  return activeIds(prisma.task, taskIds, 'Tâche', { keep: current, field: 'taskIds' });
}

/**
 * Checks the project given to a shopping list or an order: one of the workspace (« Projet introuvable. »), not newly
 * archived (« Élément archivé… », under `projectId`). In the transaction of the caller, the project locked first
 * (`lockRowsForShare`): archived meanwhile, its archiving waits for the write, or the write sees it archived.
 * @param {string | null} projectId Project chosen (none: none).
 * @param {string | null} [current] Project it has now (still valid when archived). Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function assertShoppingProject(projectId: string | null, current: string | null = null): Promise<void> {
  await lockRowsForShare(prisma, 'Project', [projectId]);
  await assertActive(prisma.project, projectId, 'Projet', { keep: current, field: 'projectId', missingField: 'projectId' });
}

/**
 * Creates a list: empty, or with the missing products (not archived), by label, each without quantity (to fill in on
 * the list); in a project of its own when given (`assertShoppingProject`).
 * @param {{ label: string, taskIds: string[], missing: boolean, projectId?: string | null, draft?: boolean }} input List, whether it takes the missing products, and whether it is a draft (checked the same; default = active).
 * @returns {Promise<ShoppingList>} List.
 */
export async function createShoppingList({ label, taskIds, missing, projectId = null, draft = false }: { label: string; taskIds: string[]; missing: boolean; projectId?: string | null; draft?: boolean }): Promise<ShoppingList> {
  const data = { label: parseInput(shoppingListLabelSchema, label), projectId, draft, tasks: linkRows('taskId', await assertTasks(taskIds)) };
  // The archived products are not offered anymore.
  const products = missing ? await missingProducts() : [];
  return inTransaction(async () => {
    await assertShoppingProject(projectId);
    const list = await prisma.shoppingList.create({ data });
    await createItems(shoppingListPlace(list.id), products.map((product, position) => copyOf(product, product.id, position)));
    return list;
  });
}

/** Changes of a shopping list: each given alone (`undefined`: unchanged). */
export interface ShoppingListChanges {
  label?: string;
  taskIds?: string[];
  /** Its own project (null: none). */
  projectId?: string | null;
  /** Occurrences of routines it is for (replaced). */
  routineOccurrences?: RoutineOccurrenceLink[];
}

/**
 * Renames a list, attaches it to some tasks (or to none), puts it in a project of its own (or in none) and / or makes
 * it for some occurrences of routines: each given alone (`undefined`: unchanged), checked when given (a task, a
 * project or a routine it has already stays valid, archived).
 * @param {string} id List id.
 * @param {ShoppingListChanges} changes Fields given.
 * @returns {Promise<ShoppingList>} List.
 */
export async function updateShoppingList(id: string, { label, taskIds, projectId, routineOccurrences }: ShoppingListChanges): Promise<ShoppingList> {
  const occurrences = routineOccurrences === undefined ? null : parseInput(shoppingListFormSchema.shape.routineOccurrences, routineOccurrences);
  // Checked and written in one transaction: the project and the routines chosen locked, what the list has read after them.
  return inTransaction(async () => {
    const list = await findOpenShoppingList(id);
    if (projectId !== undefined) await assertShoppingProject(projectId, list.projectId);
    const links = occurrences && (await assertRoutineOccurrences(occurrences, await shoppingListOccurrences(id)));
    const current = taskIds === undefined ? [] : await prisma.task.findMany({ where: { shoppingLists: { some: { shoppingListId: id } } }, select: { id: true } });
  const tasks =
    taskIds === undefined
      ? null
      : await assertTasks(
          taskIds,
          current.map((task) => task.id),
        );
    const data = { ...(label !== undefined && { label: parseInput(shoppingListLabelSchema, label) }), ...(projectId !== undefined && { projectId }), ...(tasks && { tasks: relinkRows('taskId', tasks) }) };
    if (links) await writeRoutineOccurrences(id, links);
    return prisma.shoppingList.update({ where: { id }, data });
  });
}

/**
 * Closes (archives) or reopens a list. A list whose tasks are all closed stays closed: one of them is reopened instead.
 * @param {string} id List id.
 * @param {boolean} closed Target state.
 * @returns {Promise<ShoppingList>} List.
 */
export async function setShoppingListClosed(id: string, closed: boolean): Promise<ShoppingList> {
  const list = await findOpenShoppingList(id);
  const tasks = await shoppingListTasks(id);
  if (!closed && tasksClosed(tasks)) {
    throw clientError('BAD_USER_INPUT', tasks.length > 1 ? 'Les tâches de cette liste d’achats sont fermées : rouvrez-en une.' : 'La tâche de cette liste d’achats est fermée : rouvrez la tâche.');
  }
  return prisma.shoppingList.update({ where: { id }, data: { closedAt: closed ? (list.closedAt ?? new Date()) : null } });
}

/**
 * The quantity an item shows: bought, what was bought; else what it is to buy (typed by hand, else computed). What a
 * copy of it on the same list is to buy, typed by hand (its lists are not copied: they would ask twice there).
 * @param {{ id: string, purchasedAt: Date | null, quantity: Prisma.Decimal | null }} item Item.
 * @param {Map<string, ItemToBuy>} toBuy What the items of its holder are to buy (`itemsToBuy`).
 * @returns {number | null} Quantity.
 */
const shownQuantity = (item: { id: string; purchasedAt: Date | null; quantity: Prisma.Decimal | null }, toBuy: Map<string, ItemToBuy>): number | null =>
  item.purchasedAt ? fromDecimal(item.quantity) : (toBuy.get(item.id)?.quantity ?? null);

/**
 * Copies a list, open, in its project (its own field), attached to no task nor occurrence, without its orders: all its items, none bought on the copy; each copy keeps
 * the quantity typed by hand of its original (none: none) and the shares of its lists (`copiedSourceRows`): the copy
 * holds the same lists added with the same needs, its quantities computed from them against the stock of today, as a
 * new list where nothing is bought yet (the purchases of the original claim nothing there). Refused when archived.
 * @param {string} id List id.
 * @returns {Promise<ShoppingList>} Copy.
 */
export async function duplicateShoppingList(id: string): Promise<ShoppingList> {
  return inTransaction(async () => {
    // The list, its items and their sources read under the lock of its items: as they are now.
    await lockHolderItems(prisma, id);
    const list = await orNotFound(prisma.shoppingList.findUnique({ where: { id }, include: { items: { include: { ...withPeople, sources: SOURCES_ORDER }, orderBy: BY_POSITION } } }), 'Liste d’achats');
    refuseArchived(list);
    const copy = await prisma.shoppingList.create({ data: { label: list.label, projectId: list.projectId } });
    await createItems(
      shoppingListPlace(copy.id),
      list.items.map((item, position) => ({ ...copyOf(item, item.productId, position, item.typedQuantity), sources: { create: copiedSourceRows(item.sources) } })),
    );
    return copy;
  });
}

/**
 * Deletes a list with its items and its orders (the treasury split they added stays).
 * @param {string} id List id.
 * @returns {Promise<void>}
 */
export async function deleteShoppingList(id: string): Promise<void> {
  await deletingFilterValues([id], () => deleteOrNotFound(prisma.shoppingList.deleteMany({ where: { id } }), 'Liste d’achats'));
}

// Items ----------------------------------------------------------------------------------------------------------

/**
 * Loads an item or throws NOT_FOUND.
 * @param {string} id Item id.
 * @returns {Promise<ShoppingItem>} Item.
 */
function findItem(id: string): Promise<ShoppingItem> {
  return findOrNotFound(prisma.shoppingItem, id, 'Élément');
}

/**
 * Adds an item of its own (not a product) to a list or an order (an order of a list: on its list too).
 * @param {ItemTarget} target List or order.
 * @param {ShoppingItemInput} input Item.
 * @returns {Promise<ShoppingItem>} Item.
 */
export async function addItem(target: ItemTarget, input: ShoppingItemInput): Promise<ShoppingItem> {
  const place = await editablePlace(target);
  const data = await parseShopping(shoppingItemSchema, input);
  return prisma.shoppingItem.create({
    data: { ...itemFields(data), typedQuantity: toDecimal(data.typedQuantity), optional: data.optional, ...place, position: await nextPositionIn('shoppingItem', holderItems(place.holderId)), ...peopleData(data, 'connect') },
  });
}

/**
 * Adds products to a list or an order (copied; an order of a list: on its list too); a product reuses the item of it
 * not bought yet at that place instead of a new one: one of the list (in an order or not) for a list, one of the order
 * for an order. Added to an order of a list, a product without such an item there takes the list's item of it not
 * bought yet in no order (put in the order), else a new item is made in the order; an item of another order is never
 * touched. A product may thus have several items at one place (another date, after a purchase, back from an order,
 * the same product ordered from two stores).
 * @param {ItemTarget} target List or order.
 * @param {string[]} productIds Products.
 * @returns {Promise<string[]>} Items added, or put in the order (those first).
 */
export async function addProducts(target: ItemTarget, productIds: string[]): Promise<string[]> {
  const place = await editablePlace(target);
  const ids = [...new Set(productIds)];
  if (ids.length > 500) throw clientError('BAD_USER_INPUT', '500 produits au plus à la fois.');
  await activeProducts(ids);
  const products = await prisma.shoppingProduct.findMany({ where: { id: { in: ids } }, include: withPeople, orderBy: { label: 'asc' } });
  return inTransaction(async () => {
    // Those already in it read under the lock: two adds at once add a product once.
    await lockPlace(place);
    // Not bought yet: an item bought is never reused (one paid with its list among them).
    const there = await prisma.shoppingItem.findMany({ where: { ...holderItems(place.holderId), productId: { in: ids }, purchasedAt: null }, select: { id: true, productId: true, orderId: true } });
    // Already there: in the order (an order of a list), else anywhere among the items of the list (or of the order).
    const present = new Set(there.filter((item) => !place.shoppingListId || !place.orderId || item.orderId === place.orderId).map((item) => item.productId));
    // On the list in no order: put in the order.
    const free = place.orderId && place.shoppingListId ? there.filter((item) => item.orderId === null && !present.has(item.productId)) : [];
    const moved = [...new Map(free.map((item) => [item.productId, item])).values()];
    if (moved.length) await prisma.shoppingItem.updateMany({ where: { id: { in: moved.map((item) => item.id) } }, data: { orderId: place.orderId } });
    const movedProducts = new Set(moved.map((item) => item.productId));
    const added = products.filter((product) => !present.has(product.id) && !movedProducts.has(product.id));
    const start = await nextPositionIn('shoppingItem', holderItems(place.holderId));
    const created = await createItems(
      place,
      added.map((product, index) => copyOf(product, product.id, start + index)),
    );
    return [...moved.map((item) => item.id), ...created];
  });
}

/**
 * Changes some fields of an item (`undefined`: unchanged; null empties a field that may be empty), checked as the
 * whole item; what the fields given refer to checked, and only their columns written. Its product stays as it is. The
 * quantity typed by hand of a bought item does not change (`BOUGHT_QUANTITY_MESSAGE`): what it keeps of the stock
 * follows it, and a purchase is a fact. The unit of an item replaced by another product does not change
 * (`REPLACEMENT_UNIT_MESSAGE`). Read and written under the lock of its list.
 * @param {string} id Item id.
 * @param {Partial<ShoppingItemInput>} changes Fields given.
 * @returns {Promise<ShoppingItem>} Item.
 */
export async function updateItem(id: string, changes: Partial<ShoppingItemInput>): Promise<ShoppingItem> {
  const found = await findItem(id);
  return inTransaction(async () => {
    // Read under the lock: bought or not, as it is now.
    const current = await lockedUnderHolder(found.holderId, () => orNotFound(prisma.shoppingItem.findUnique({ where: { id }, include: withPeople }), 'Élément'));
    await assertItemEditable(current);
    const { values } = checkedPatch(shoppingItemSchema, { ...storedFields(current), expiresAt: formatOptionalDay(current.expiresAt), typedQuantity: fromDecimal(current.typedQuantity), optional: current.optional }, changes);
    await assertGivenRefs(values, changes, current);
    // Replaced by another product: its unit stays that of the product received (the stock is counted in it).
    if (current.replacementId && patchGives(changes, ['unitId']) && values.unitId !== current.unitId) throw fieldError('unitId', REPLACEMENT_UNIT_MESSAGE);
    // Bought: its quantity typed by hand stays, as what it keeps of the stock follows it (a purchase is a fact).
    if (current.purchasedAt && patchGives(changes, ['typedQuantity']) && values.typedQuantity !== fromDecimal(current.typedQuantity)) throw fieldError('typedQuantity', BOUGHT_QUANTITY_MESSAGE);
    const item = await prisma.shoppingItem.update({
      where: { id },
      data: { ...givenShoppingColumns(itemFields(values), values, changes), ...givenColumns({ typedQuantity: toDecimal(values.typedQuantity) }, changes), ...givenColumns({ optional: values.optional }, changes) },
    });
    return item;
  });
}

/**
 * Ticks an item as bought, or unticks it. Its product follows: bought, it is no longer missing
 * and keeps the date and the price; unticked, it is missing again (renewed regularly only). An item covered by the
 * stock (`itemsToBuy`: nothing to buy) is refused (« Déjà en stock : rien à acheter. », CONFLICT), one with 0 typed by
 * hand too (« Quantité à 0 : rien à acheter. », CONFLICT). Bought, it keeps
 * what it is to buy at that moment (its quantity) and is no longer missing from its delivery; unticked, it has no
 * quantity nor replacement (`writePurchased`; refused once sent back). Under the lock of the items of its list.
 * @param {string} id Item id.
 * @param {boolean} purchased Bought.
 * @returns {Promise<ShoppingItem>} Item.
 */
export async function setItemPurchased(id: string, purchased: boolean): Promise<ShoppingItem> {
  const item = await findItem(id);
  // Allowed on a closed list (the store mode), not on an archived one.
  await assertItemBuyable(item);
  const now = new Date();
  return inTransaction(async () => {
    // Read again under the lock: bought, it keeps what it is to buy now; unticked, nothing (read from what it wants).
    const current = await lockedUnderHolder(item.holderId, () => findItem(id));
    if (purchased && current.purchasedAt) return current;
    if (!purchased && !current.purchasedAt) return current;
    const toBuy = purchased ? await itemToBuy(current) : undefined;
    if (toBuy?.covered) throw clientError('CONFLICT', COVERED_MESSAGE);
    if (purchased && typedZero(current)) throw clientError('CONFLICT', NOTHING_TO_BUY_MESSAGE);
    return writePurchased(current, purchased ? { quantity: toBuy?.quantity ?? null, stockTaken: toBuy?.taken ?? null } : null, now);
  });
}

/**
 * Adds the same item again to its list (and its order), not bought, without date (the same product bought with another
 * date), to buy, typed by hand, the quantity the item shows (`shownQuantity`).
 * @param {string} id Item id.
 * @returns {Promise<ShoppingItem>} New item.
 */
export async function duplicateItem(id: string): Promise<ShoppingItem> {
  const found = await findOrNotFound(prisma.shoppingItem, id, 'Élément');
  await assertItemEditable(found);
  return inTransaction(async () => {
    // The item and what it is to buy read under the lock of its holder: as they are now.
    const item = await lockedUnderHolder(found.holderId, () => orNotFound(prisma.shoppingItem.findUnique({ where: { id }, include: { ...withPeople, sources: SOURCES_ORDER } }), 'Élément'));
    // It is to buy, typed by hand, the quantity the item shows (`shownQuantity`), without its lists.
    const toBuy = await itemsToBuy([item.holderId]);
    return prisma.shoppingItem.create({
      data: { ...copyOf(item, item.productId, await nextPositionIn('shoppingItem', holderItems(item.holderId)), toDecimal(shownQuantity(item, toBuy))), shoppingListId: item.shoppingListId, orderId: item.orderId, holderId: item.holderId },
    });
  });
}

/**
 * Adds an item of a list to the products (renewed regularly), and links it to the new product: bought, with its date,
 * its last purchase and not missing; not bought yet, missing.
 * @param {string} id Item id.
 * @returns {Promise<ShoppingProduct>} Product.
 */
export async function saveItemAsProduct(id: string): Promise<ShoppingProduct> {
  const item = await orNotFound(prisma.shoppingItem.findUnique({ where: { id }, include: withPeople }), 'Élément');
  if (item.productId) throw clientError('BAD_USER_INPUT', 'Cet élément est déjà un produit.');
  await assertItemEditable(item);
  return prisma.$transaction((tx) => productOfItem(tx, item));
}

/**
 * Removes an item from its list.
 * @param {string} id Item id.
 * @returns {Promise<void>}
 */
export async function deleteItem(id: string): Promise<void> {
  const item = await findItem(id);
  await assertItemEditable(item);
  await prisma.shoppingItem.delete({ where: { id } });
}

/**
 * Gives the current workspace the usual units of quantity of the shopping products when it has none (a new
 * workspace).
 * @returns {Promise<void>}
 */
export async function ensureDefaultShoppingUnits(): Promise<void> {
  if (!(await prisma.shoppingUnit.count())) await prisma.shoppingUnit.createMany({ data: DEFAULT_SHOPPING_UNITS.map((label, position) => ({ label, position })) });
}

/**
 * Refuses to make drafts of shopping lists already bought, ordered or paid, even in part (BAD_USER_INPUT
 * `SHOPPING_LIST_BOUGHT_DRAFT_MESSAGE`): an item bought, an order made of it, a treasury entry paying it. Made active,
 * nothing to check.
 * @param {readonly string[]} ids Shopping lists whose state changes.
 * @param {boolean} draft Made drafts (else active).
 * @returns {Promise<void>}
 */
export async function assertShoppingListsDraftable(ids: readonly string[], draft: boolean): Promise<void> {
  if (!draft) return;
  const bought = await prisma.shoppingList.count({ where: { id: { in: [...ids] }, OR: [{ entryId: { not: null } }, { orders: { some: {} } }, { items: { some: { purchasedAt: { not: null } } } }] } });
  if (bought) throw clientError('BAD_USER_INPUT', SHOPPING_LIST_BOUGHT_DRAFT_MESSAGE);
}

/** Writes of the draft state of the shopping lists and the lists. */
export const SHOPPING_DRAFT_WRITES = {
  SHOPPING_LIST: (ids, draft) => prisma.shoppingList.updateMany(draftedRows(ids, draft)),
  LIST: (ids, draft) => prisma.list.updateMany(draftedRows(ids, draft)),
} satisfies Partial<DraftWrites>;

/** Writes of the archive of the elements of the shopping (lists, orders without list, products, stock, lists and their settings) archived through the generic mutation (`setArchived`). */
export const SHOPPING_ARCHIVE_WRITES = {
  SHOPPING_LIST: (ids, archivedAt) => prisma.shoppingList.updateMany(archivedRows(ids, archivedAt)),
  // An order without list only: one of a list follows its list (`assertOrdersArchivable`).
  SHOPPING_ORDER: (ids, archivedAt) => prisma.shoppingOrder.updateMany(archivedRows(ids, archivedAt)),
  SHOPPING_PRODUCT: (ids, archivedAt) => prisma.shoppingProduct.updateMany(archivedRows(ids, archivedAt)),
  LIST: (ids, archivedAt) => prisma.list.updateMany(archivedRows(ids, archivedAt)),
  SHOPPING_STORE: (ids, archivedAt) => prisma.shoppingStore.updateMany(archivedRows(ids, archivedAt)),
  SHOPPING_UNIT: (ids, archivedAt) => prisma.shoppingUnit.updateMany(archivedRows(ids, archivedAt)),
  SHOPPING_STORAGE: (ids, archivedAt) => prisma.shoppingStorage.updateMany(archivedRows(ids, archivedAt)),
  STOCK_LOCATION: (ids, archivedAt) => prisma.stockLocation.updateMany(archivedRows(ids, archivedAt)),
} satisfies Partial<ArchiveWrites>;

/**
 * Gives the products, the items of shopping lists, of lists and of checklists having a category another one instead (a
 * category merged into another, `mergeCategories`), in the transaction of its caller; a product keeps its time of last
 * change (merging a category does not change it).
 * @param {string} fromId Category replaced.
 * @param {string} intoId Category given instead.
 * @returns {Promise<void>}
 */
export async function replaceCategoryInShopping(fromId: string, intoId: string): Promise<void> {
  const products = await prisma.shoppingProduct.findMany({ where: { categoryId: fromId }, select: { id: true, updatedAt: true } });
  for (const product of products) await prisma.shoppingProduct.update({ where: { id: product.id }, data: { categoryId: intoId, updatedAt: product.updatedAt } });
  const moved = { where: { categoryId: fromId }, data: { categoryId: intoId } };
  await prisma.shoppingItem.updateMany(moved);
  await prisma.listItem.updateMany(moved);
  await prisma.checklistItem.updateMany(moved);
}
