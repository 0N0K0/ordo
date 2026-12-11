import {
  DEFAULT_SHOPPING_UNITS,
  formatOptionalDay,
  canBeMissing,
  type ProductStockInput,
  productStockSchema,
  parseOptionalDay,
  QUANTITY_MAX,
  roundQuantity,
  type ShoppingCategoryInput,
  shoppingCategorySchema,
  type ItemTarget,
  type ShoppingItemInput,
  shoppingItemSchema,
  shoppingListLabelSchema,
  type ShoppingProductInput,
  type ShoppingRenewal,
  shoppingProductSchema,
  type ShoppingUnitInput,
  shoppingUnitSchema,
  stockedProductId,
  sumOf,
} from '@ordo/shared';
import { CATEGORY_TREE_MESSAGES, colorTreeHooks, treeListService, type TreeListRows } from '../core/trees';
import { createLabelService, type LabelRows } from '../core/labels';
import { inTransaction, prisma } from '../../db';
import { MANUAL_MISSING, productsMissing, productStockColumns, syncExpiry, withoutEmptyCounts } from './stock';
import { REPLACEMENT_UNIT_MESSAGE, writePurchased } from './purchases';
import { productOfItem } from './item-products';
import { COVERED_MESSAGE, SOURCES_ORDER } from './list-parts';
import { assertItemBuyable, holderItems, lockHolderItems } from './holders';
import { itemToBuy, wantedInAll } from './list-stock';
import { quantitiesInStock } from './stock-quantities';
import { peopleData, peopleIds, withPeople, type WithPeople, assertPeople } from './people';
import {
  type Prisma,
  type ShoppingCategory,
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
import { activeProducts, assertActiveRefs, type ShoppingRefs } from './refs';
import { connectIds } from '../core/relations';
import { fromDecimal, toDecimal } from '../core/decimal';
import { checkedPatch, givenColumns, patchGives } from '../core/patch';

/**
 * Checks the category and the store of a product or an item.
 * @param {{ categoryId: string | null, storeId: string | null }} input Product or item.
 * @returns {Promise<void>}
 */
async function assertPlaces({ categoryId, storeId }: { categoryId: string | null; storeId: string | null }): Promise<void> {
  await assertExists(prisma.shoppingCategory, categoryId, 'Catégorie');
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

/** Fields of a product or an item as validated (the quantity of a product, the quantity wanted and « optional » of an item apart). */
type Parsed = Omit<ReturnType<typeof shoppingItemSchema.parse>, 'optional' | 'wanted'>;

/**
 * Row fields of a product or an item (people apart).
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
  // Storage mode and date only for what is perishable.
  storageId: input.perishable ? input.storageId : null,
  expiresAt: input.perishable ? parseOptionalDay(input.expiresAt) : null,
});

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
 * Fields of a product or an item as stored, in the shape of its input (the base of a patch).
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
  expiresAt: formatOptionalDay(row.expiresAt),
  ...peopleIds(row),
});

/** Fields of a product or an item written together: whether it perishes, its storage mode and its date (none when it does not). */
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
 * Columns of a product or an item saved from a patch: those of the fields given (its storage mode and date with
 * whether it perishes), its people when one of them is given.
 * @param {Parsed} values Product or item once patched.
 * @param {Partial<ShoppingItemInput>} changes Fields given.
 * @returns {object} Prisma data.
 */
const givenShoppingColumns = (values: Parsed, changes: Partial<ShoppingItemInput>) => ({
  ...givenColumns(fields(values), changes, PERISHABLE_COLUMNS),
  ...(patchGives(changes, ['memberIds', 'relationIds']) && peopleData(values, 'set')),
});

// Categories ------------------------------------------------------------------------------------------------------

/** Category of products as validated. */
type ParsedCategory = ReturnType<typeof shoppingCategorySchema.parse>;

/** Writes of the categories of products. */
export const SHOPPING_CATEGORY_ROWS: TreeListRows<ShoppingCategory> = {
  insertOne: (data) => prisma.shoppingCategory.create({ data: data as Prisma.ShoppingCategoryCreateInput }),
  writeOne: (id, data) => prisma.shoppingCategory.update({ where: { id }, data }),
  liftChildren: (id, parentId) => prisma.shoppingCategory.updateMany({ where: { parentId: id }, data: { parentId } }),
  removeOne: (id) => prisma.shoppingCategory.delete({ where: { id } }),
};

/** Categories of products, in a tree: they file the products; a deleted one's sub-categories go up a level, its products and items are left without one. */
const categories = treeListService<ShoppingCategory, ParsedCategory, ShoppingCategoryInput>(
  'shoppingCategory',
  SHOPPING_CATEGORY_ROWS,
  CATEGORY_TREE_MESSAGES,
  colorTreeHooks(shoppingCategorySchema),
);

/**
 * A category: created last among its siblings, updated (under another parent, it goes last), moved under another one
 * (or to the top level) keeping its name and color, deleted (its sub-categories go up a level, its products and items
 * are left without one).
 */
export const { create: createCategory, update: updateCategory, move: moveCategory, remove: deleteCategory } = categories;

// Stores and storage modes --------------------------------------------------------------------------------------

/** Writes of the stores. */
export const SHOPPING_STORE_ROWS: LabelRows<ShoppingStore> = {
  insertOne: (data) => prisma.shoppingStore.create({ data: data as Prisma.ShoppingStoreUncheckedCreateInput }),
  writeOne: (id, data) => prisma.shoppingStore.update({ where: { id }, data }),
  removeById: (id) => prisma.shoppingStore.deleteMany({ where: { id } }),
};

/** Writes of the storage modes. */
export const SHOPPING_STORAGE_ROWS: LabelRows<ShoppingStorage> = {
  insertOne: (data) => prisma.shoppingStorage.create({ data: data as Prisma.ShoppingStorageUncheckedCreateInput }),
  writeOne: (id, data) => prisma.shoppingStorage.update({ where: { id }, data }),
  removeById: (id) => prisma.shoppingStorage.deleteMany({ where: { id } }),
};

/** Stores (or suppliers) the products are bought at; products and items of a deleted one are left without one. */
export const shoppingStores = createLabelService<ShoppingStore>('shoppingStore', SHOPPING_STORE_ROWS, { notFound: 'Magasin', conflict: 'Un magasin porte déjà ce libellé.' });

/** Storage modes of the perishable products; products and items of a deleted one are left without one. */
export const shoppingStorages = createLabelService<ShoppingStorage>('shoppingStorage', SHOPPING_STORAGE_ROWS, { notFound: 'Mode de conservation', conflict: 'Un mode de conservation porte déjà ce libellé.' });

// Products -------------------------------------------------------------------------------------------------------

/**
 * Columns of how a product is renewed and of whether it is marked missing by hand: an occasional product is never
 * missing, one followed in stock is missing by its stock (both saved not marked, whatever is sent).
 * @param {{ renewal: ShoppingRenewal, missing: boolean, stockThreshold: number | null }} values Product as validated.
 * @param {boolean} stockTracked Whether it is followed in stock.
 * @returns {{ renewal: ShoppingRenewal, missing: boolean, stockThreshold: Prisma.Decimal | null }} Columns.
 */
const renewalColumns = (values: { renewal: ShoppingRenewal; missing: boolean; stockThreshold: number | null }, stockTracked: boolean) => ({
  renewal: values.renewal,
  missing: canBeMissing({ renewal: values.renewal, stockTracked }) && values.missing,
  stockThreshold: toDecimal(values.stockThreshold),
});

/** Columns of a product written together: how it is renewed and whether it is marked missing (none when occasional). */
const RENEWAL_COLUMNS = [['renewal', 'missing']] as const;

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
    data: { ...fields(data), quantity: toDecimal(data.quantity), ...renewalColumns(data, settings.stockTracked), ...productStockColumns(settings, settings), ...peopleData(data, 'connect') },
  });
}

/**
 * Changes some fields of a product (`undefined`: unchanged; null empties a field that may be empty),
 * checked as the whole product; what the fields given refer to checked, and only their columns written (whether it is
 * missing with how it is renewed: made occasional, it is no longer missing). The lists already made keep their copy.
 * @param {string} id Product id.
 * @param {Partial<ShoppingProductInput>} changes Fields given.
 * @returns {Promise<ShoppingProduct>} Product.
 */
export async function updateProduct(id: string, changes: Partial<ShoppingProductInput>): Promise<ShoppingProduct> {
  const current = await orNotFound(prisma.shoppingProduct.findUnique({ where: { id }, include: withPeople }), 'Produit');
  refuseArchived(current);
  const stored = { ...storedFields(current), quantity: fromDecimal(current.quantity), renewal: current.renewal, missing: current.missing, stockThreshold: fromDecimal(current.stockThreshold) };
  const { values } = checkedPatch(shoppingProductSchema, stored, changes);
  await assertGivenRefs(values, changes, current);
  return prisma.shoppingProduct.update({
    where: { id },
    data: { ...givenShoppingColumns(values, changes), ...givenColumns({ quantity: toDecimal(values.quantity) }, changes), ...givenColumns(renewalColumns(values, current.stockTracked), changes, RENEWAL_COLUMNS) },
  });
}

/** Message refusing « Manque » on an occasional product. */
export const OCCASIONAL_MISSING_MESSAGE = 'Un produit occasionnel n’est jamais en manque : rendez-le « À renouveler régulièrement ».';

/** Message refusing « Manque » by hand on a product followed in stock. */
export const TRACKED_MISSING_MESSAGE = 'Un produit suivi en stock manque selon son stock et son seuil : « Manque » ne se coche pas à la main.';

/**
 * Marks products as missing or not by hand, in one transaction: missing, each must be renewed regularly and not
 * followed in stock (an occasional product is never missing, one followed in stock is missing by its stock: refused,
 * nothing changed).
 * @param {string[]} ids Product ids.
 * @param {boolean} missing Missing.
 * @returns {Promise<void>}
 */
export async function setProductsMissing(ids: string[], missing: boolean): Promise<void> {
  const unique = await activeProducts(ids);
  await inTransaction(async () => {
    // Missing: those marked by hand only, in the same write; one left out refuses the whole change.
    const { count } = await prisma.shoppingProduct.updateMany({ where: { id: { in: unique }, ...(missing && MANUAL_MISSING) }, data: { missing } });
    if (count === unique.length) return;
    const occasional = await prisma.shoppingProduct.count({ where: { id: { in: unique }, renewal: 'OCCASIONAL' } });
    throw clientError('BAD_USER_INPUT', occasional ? OCCASIONAL_MISSING_MESSAGE : TRACKED_MISSING_MESSAGE);
  });
}

/**
 * Products missing, not archived (`productMissing`: marked by hand, or by their stock), by label.
 * @returns {Promise<(ShoppingProduct & WithPeople)[]>} Products, with their people.
 */
async function missingProducts(): Promise<(ShoppingProduct & WithPeople)[]> {
  const products = await prisma.shoppingProduct.findMany({
    where: { archivedAt: null, renewal: 'REGULAR', OR: [{ missing: true }, { stockTracked: true }] },
    include: withPeople,
    orderBy: { label: 'asc' },
  });
  const missing = await productsMissing(products);
  return products.filter((_product, index) => missing[index]);
}

/**
 * Removes a product from the products, even archived (the items of the lists made from it stay, without it), in one
 * transaction: its lots and its stock history go with it, and the inventories left without any movement by it.
 * @param {string} id Product id.
 * @returns {Promise<void>}
 */
export async function deleteProduct(id: string): Promise<void> {
  await prisma.$transaction((tx) => withoutEmptyCounts(tx, { productId: id }, () => deleteOrNotFound(tx.shoppingProduct.deleteMany({ where: { id } }), 'Produit')));
}

// Units ----------------------------------------------------------------------------------------------------------

/** Writes of the units of quantity. */
export const SHOPPING_UNIT_ROWS: LabelRows<ShoppingUnit> = {
  insertOne: (data) => prisma.shoppingUnit.create({ data: data as Prisma.ShoppingUnitUncheckedCreateInput }),
  writeOne: (id, data) => prisma.shoppingUnit.update({ where: { id }, data }),
  removeById: (id) => prisma.shoppingUnit.deleteMany({ where: { id } }),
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
  return usageOf(await prisma.shoppingCategory.findMany({ select: { id: true, _count: { select: { products: true, items: true, listItems: true, checklistItems: true } } } }));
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
  await deleteOrNotFound(prisma.shoppingUnit.deleteMany({ where: { id } }), 'Unité');
}

// Lists ----------------------------------------------------------------------------------------------------------

/**
 * Item data copied from a product (or from another item), not bought: it wants the quantity of the product (or the one
 * given); what it is to buy is read from it (`itemsToBuy`).
 * @param {ShoppingProduct | ShoppingItem} source Product or item, with its people.
 * @param {string | null} productId Product the item comes from.
 * @param {number} position Position in the list.
 * @param {Prisma.Decimal | null} [wanted] Quantity wanted. Optional. Default = the quantity of the source.
 * @returns {object} Nested item creation.
 */
export const copyOf = (source: (ShoppingProduct | ShoppingItem) & WithPeople, productId: string | null, position: number, wanted: Prisma.Decimal | null = source.quantity) => ({
  productId,
  label: source.label,
  categoryId: source.categoryId,
  storeId: source.storeId,
  url: source.url,
  note: source.note,
  quantity: null,
  wanted,
  unitId: source.unitId,
  unitPrice: source.unitPrice,
  perishable: source.perishable,
  storageId: source.storageId,
  position,
  members: { connect: source.members },
  relations: { connect: source.relations },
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
const shoppingListTasks = (id: string): Promise<{ closedAt: Date | null }[]> => prisma.task.findMany({ where: { shoppingLists: { some: { id } } }, select: { closedAt: true } });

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
 * Creates items in a place (a list, an order), in their order, each with its holder and its people.
 * @param {ItemPlace} place List, order and holder.
 * @param {ReturnType<typeof copyOf>[]} rows Items.
 * @returns {Promise<void>}
 */
async function createItems(place: ItemPlace, rows: ReturnType<typeof copyOf>[]): Promise<void> {
  for (const row of rows) await prisma.shoppingItem.create({ data: { ...row, ...place } });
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
 * Creates a list: empty, or with the missing products (not archived), by label, each to buy for the quantity of the
 * product (none: no quantity): it wants that quantity plus its stock (a product followed in stock), the stock read once
 * (`quantitiesInStock`), so that what it is to buy (`itemsToBuy`) is the quantity of the product; never more than
 * `QUANTITY_MAX` (a stock that large: less to buy).
 * @param {{ label: string, taskIds: string[], missing: boolean }} input List, and whether it takes the missing products.
 * @returns {Promise<ShoppingList>} List.
 */
export async function createShoppingList({ label, taskIds, missing }: { label: string; taskIds: string[]; missing: boolean }): Promise<ShoppingList> {
  const tasks = connectIds(await assertTasks(taskIds));
  const data = { label: parseInput(shoppingListLabelSchema, label), tasks: { connect: tasks } };
  // The archived products are not offered anymore.
  const products = missing ? await missingProducts() : [];
  const inStock = await quantitiesInStock(products.filter((product) => product.stockTracked).map((product) => product.id));
  /**
   * What a missing product wants on the list: its quantity, plus its stock when it is followed in stock.
   * @param {ShoppingProduct} product Product.
   * @returns {Prisma.Decimal | null} Quantity wanted.
   */
  const wanted = (product: ShoppingProduct): Prisma.Decimal | null =>
    // Never beyond the largest quantity (its quantity to buy is then less, the stock being so large).
    product.quantity === null ? null : toDecimal(Math.min(QUANTITY_MAX, roundQuantity(Number(product.quantity) + (product.stockTracked ? Math.max(0, inStock.get(product.id) ?? 0) : 0))));
  return inTransaction(async () => {
    const list = await prisma.shoppingList.create({ data });
    await createItems(shoppingListPlace(list.id), products.map((product, position) => copyOf(product, product.id, position, wanted(product))));
    return list;
  });
}

/**
 * Renames a list and / or attaches it to some tasks (or to none): each given alone (`undefined`: unchanged), the tasks
 * checked when given.
 * @param {string} id List id.
 * @param {{ label?: string, taskIds?: string[] }} changes Label and / or tasks.
 * @returns {Promise<ShoppingList>} List.
 */
export async function updateShoppingList(id: string, { label, taskIds }: { label?: string; taskIds?: string[] }): Promise<ShoppingList> {
  await findOpenShoppingList(id);
  const current = taskIds === undefined ? [] : await prisma.task.findMany({ where: { shoppingLists: { some: { id } } }, select: { id: true } });
  const tasks =
    taskIds === undefined
      ? null
      : connectIds(
          await assertTasks(
            taskIds,
            current.map((task) => task.id),
          ),
        );
  return prisma.shoppingList.update({ where: { id }, data: { ...(label !== undefined && { label: parseInput(shoppingListLabelSchema, label) }), ...(tasks && { tasks: { set: tasks } }) } });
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
 * Copies a list, open, with its items not bought yet, attached to no task, without its orders.
 * @param {string} id List id.
 * @returns {Promise<ShoppingList>} Copy.
 */
export async function duplicateShoppingList(id: string): Promise<ShoppingList> {
  const list = await orNotFound(prisma.shoppingList.findUnique({ where: { id }, include: { items: { include: { ...withPeople, sources: SOURCES_ORDER }, orderBy: BY_POSITION } } }), 'Liste d’achats');
  refuseArchived(list);
  return inTransaction(async () => {
    const copy = await prisma.shoppingList.create({ data: { label: list.label } });
    // Each wants what the original wanted in all (by hand and by its lists), without its lists.
    await createItems(
      shoppingListPlace(copy.id),
      list.items.map((item, position) => copyOf(item, item.productId, position, toDecimal(wantedInAll(item)))),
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
  await deleteOrNotFound(prisma.shoppingList.deleteMany({ where: { id } }), 'Liste d’achats');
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
    data: { ...fields(data), wanted: toDecimal(data.wanted), optional: data.optional, ...place, position: await nextPositionIn('shoppingItem', holderItems(place.holderId)), ...peopleData(data, 'connect') },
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
 * @returns {Promise<number>} Number of products added or put in the order.
 */
export async function addProducts(target: ItemTarget, productIds: string[]): Promise<number> {
  const place = await editablePlace(target);
  const ids = [...new Set(productIds)];
  if (ids.length > 500) throw clientError('BAD_USER_INPUT', '500 produits au plus à la fois.');
  await activeProducts(ids);
  const products = await prisma.shoppingProduct.findMany({ where: { id: { in: ids } }, include: withPeople, orderBy: { label: 'asc' } });
  return inTransaction(async () => {
    // Those already in it read under the lock: two adds at once add a product once.
    await lockHolderItems(prisma, place.holderId);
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
    await createItems(
      place,
      added.map((product, index) => copyOf(product, product.id, start + index)),
    );
    return added.length + movedProducts.size;
  });
}

/**
 * Changes some fields of an item (`undefined`: unchanged; null empties a field that may be empty), checked as the
 * whole item; what the fields given refer to checked, and only their columns written. Its product
 * stays as it is, but its date, which follows the items bought (when the item is, and its date or whether it perishes
 * changes). Its quantity wanted changed, a bought item keeps what was bought (a purchase is a fact). The unit of an
 * item replaced by another product does not change (`REPLACEMENT_UNIT_MESSAGE`). Read and written under the lock of
 * its list.
 * @param {string} id Item id.
 * @param {Partial<ShoppingItemInput>} changes Fields given.
 * @returns {Promise<ShoppingItem>} Item.
 */
export async function updateItem(id: string, changes: Partial<ShoppingItemInput>): Promise<ShoppingItem> {
  const found = await findItem(id);
  return inTransaction(async () => {
    // Read under the lock: bought or not, as it is now.
    await lockHolderItems(prisma, found.holderId);
    const current = await orNotFound(prisma.shoppingItem.findUnique({ where: { id }, include: withPeople }), 'Élément');
    await assertItemEditable(current);
    const { values } = checkedPatch(shoppingItemSchema, { ...storedFields(current), wanted: fromDecimal(current.wanted), optional: current.optional }, changes);
    await assertGivenRefs(values, changes, current);
    // Replaced by another product: its unit stays that of the product received (the stock is counted in it).
    if (current.replacementId && patchGives(changes, ['unitId']) && values.unitId !== current.unitId) throw fieldError('unitId', REPLACEMENT_UNIT_MESSAGE);
    // Its quantity wanted only: what was bought stays (a purchase is a fact).
    const item = await prisma.shoppingItem.update({
      where: { id },
      data: { ...givenShoppingColumns(values, changes), ...givenColumns({ wanted: toDecimal(values.wanted) }, changes), ...givenColumns({ optional: values.optional }, changes) },
    });
    // The product that received its purchase (its own, or the one received instead).
    const stocked = stockedProductId(item);
    if (stocked && item.purchasedAt && patchGives(changes, ['perishable', 'expiresAt'])) await syncExpiry(prisma, stocked);
    return item;
  });
}

/**
 * Ticks an item as bought, or unticks it. Its product follows: bought, it is no longer missing
 * and keeps the date and the price; unticked, it is missing again (renewed regularly only). An item covered by the
 * stock (`itemsToBuy`: nothing to buy) is refused (« Déjà en stock : rien à acheter. », CONFLICT). Bought, it keeps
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
    await lockHolderItems(prisma, item.holderId);
    // Read again under the lock: bought, it keeps what it is to buy now; unticked, nothing (read from what it wants).
    const current = await findItem(id);
    if (purchased && current.purchasedAt) return current;
    if (!purchased && !current.purchasedAt) return current;
    const toBuy = purchased ? await itemToBuy(current) : undefined;
    if (toBuy?.covered) throw clientError('CONFLICT', COVERED_MESSAGE);
    return writePurchased(current, purchased ? { quantity: toBuy?.quantity ?? null } : null, now);
  });
}

/**
 * Adds the same item again to its list (and its order), not bought, without date (the same product bought with another
 * date).
 * @param {string} id Item id.
 * @returns {Promise<ShoppingItem>} New item.
 */
export async function duplicateItem(id: string): Promise<ShoppingItem> {
  const item = await orNotFound(prisma.shoppingItem.findUnique({ where: { id }, include: { ...withPeople, sources: SOURCES_ORDER } }), 'Élément');
  await assertItemEditable(item);
  // It wants what the item wants in all (by hand and by its lists), without its lists.
  return prisma.shoppingItem.create({
    data: { ...copyOf(item, item.productId, await nextPositionIn('shoppingItem', holderItems(item.holderId)), toDecimal(wantedInAll(item))), shoppingListId: item.shoppingListId, orderId: item.orderId, holderId: item.holderId },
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

/** Writes of the archive of the elements of the shopping (lists, orders without list, products, stock, lists and their settings) archived through the generic mutation (`setArchived`). */
export const SHOPPING_ARCHIVE_WRITES = {
  SHOPPING_LIST: (ids, archivedAt) => prisma.shoppingList.updateMany(archivedRows(ids, archivedAt)),
  // An order without list only: one of a list follows its list (`assertOrdersArchivable`).
  SHOPPING_ORDER: (ids, archivedAt) => prisma.shoppingOrder.updateMany(archivedRows(ids, archivedAt)),
  SHOPPING_PRODUCT: (ids, archivedAt) => prisma.shoppingProduct.updateMany(archivedRows(ids, archivedAt)),
  LIST: (ids, archivedAt) => prisma.list.updateMany(archivedRows(ids, archivedAt)),
  LIST_CATEGORY: (ids, archivedAt) => prisma.listCategory.updateMany(archivedRows(ids, archivedAt)),
  SHOPPING_STORE: (ids, archivedAt) => prisma.shoppingStore.updateMany(archivedRows(ids, archivedAt)),
  SHOPPING_UNIT: (ids, archivedAt) => prisma.shoppingUnit.updateMany(archivedRows(ids, archivedAt)),
  SHOPPING_STORAGE: (ids, archivedAt) => prisma.shoppingStorage.updateMany(archivedRows(ids, archivedAt)),
  SHOPPING_CATEGORY: (ids, archivedAt) => prisma.shoppingCategory.updateMany(archivedRows(ids, archivedAt)),
  STOCK_LOCATION: (ids, archivedAt) => prisma.stockLocation.updateMany(archivedRows(ids, archivedAt)),
} satisfies Partial<ArchiveWrites>;
