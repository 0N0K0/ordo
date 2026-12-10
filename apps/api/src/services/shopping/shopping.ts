import {
  DEFAULT_SHOPPING_UNITS,
  formatOptionalDay,
  fromCents,
  lineageOf,
  mapById,
  parseOptionalDay,
  shoppingBaseListLabelSchema,
  type ShoppingCategoryInput,
  shoppingCategorySchema,
  type ShoppingItemInput,
  shoppingItemSchema,
  shoppingListLabelSchema,
  type ShoppingProductInput,
  shoppingProductSchema,
  shoppingShares,
  type ShoppingUnitInput,
  shoppingUnitSchema,
  SPLIT_OVER_AMOUNT,
  splitOverrun,
  sumOf,
  TREASURY_LINES_MAX,
} from '@ordo/shared';
import { treeListService, type TreeListRows } from '../core/trees';
import { createLabelService, type LabelRows } from '../core/labels';
import { inTransaction, prisma } from '../../db';
import type { SettingsListRows } from '../core/settings-lists';
import { purchaseEffects, syncExpiry } from './stock';
import { peopleData, peopleIds, withPeople, type WithPeople, assertPeople } from './people';
import {
  type Prisma,
  type ShoppingBaseList,
  type ShoppingCategory,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingProduct,
  type ShoppingStorage,
  type ShoppingStore,
  type ShoppingUnit,
} from '../../generated/prisma/client';
import { clientError, orNotFound, parseInput } from '../../graphql/errors';
import { BY_POSITION, nextPositionIn } from '../core/ordering';
import { assertExists, deleteOrNotFound, findOrNotFound } from '../core/lookup';
import { type ActiveOptions, assertActive, assertNotArchived, assertParentsActive, refuseArchived, activeIds, findActive, archivedRows, type ArchiveWrites } from '../core/archive';
import { activeProducts, assertActiveRefs, type ShoppingRefs } from './refs';
import { connectIds } from '../core/relations';
import { decimalCents, fromDecimal, toDecimal } from '../core/decimal';
import { checkedPatch, givenColumns, patchGives } from '../core/patch';
import { fullyRealizedDays, REALIZATIONS, splitPastOccurrences } from '../treasury/treasury';
import { lockEntries } from '../treasury/treasury-locks';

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

type Parsed = Omit<ReturnType<typeof shoppingItemSchema.parse>, 'optional'>;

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
  quantity: toDecimal(input.quantity),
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
  quantity: fromDecimal(row.quantity),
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

/** Category of products as its service reads it: with its base lists. */
type CategoryWithLists = ShoppingCategory & { baseLists: { id: string }[] };

/** Category of products as validated. */
type ParsedCategory = ReturnType<typeof shoppingCategorySchema.parse>;

/** Writes of the categories of products (given back as written, without their base lists). */
export const SHOPPING_CATEGORY_ROWS: TreeListRows<ShoppingCategory> = {
  insertOne: (data) => prisma.shoppingCategory.create({ data: data as Prisma.ShoppingCategoryCreateInput }),
  writeOne: (id, data) => prisma.shoppingCategory.update({ where: { id }, data }),
  liftChildren: (id, parentId) => prisma.shoppingCategory.updateMany({ where: { parentId: id }, data: { parentId } }),
  removeOne: (id) => prisma.shoppingCategory.delete({ where: { id } }),
};

/**
 * Categories of products, in a tree, each with the base lists it belongs to; a deleted one's sub-categories go up a
 * level, its products and items are left without one.
 */
const categories = treeListService<CategoryWithLists, ParsedCategory, ShoppingCategoryInput, ShoppingCategory>(
  'shoppingCategory',
  SHOPPING_CATEGORY_ROWS,
  { notFound: 'Catégorie', missingParent: 'Catégorie parente' },
  {
    include: { baseLists: { select: { id: true } } },
    async parse(input, current) {
      const data = parseInput(shoppingCategorySchema, input);
      // Archived base lists: no longer chosen, those already there stay.
      data.baseListIds = await activeIds(prisma.shoppingBaseList, data.baseListIds, 'Référence', { keep: current?.baseLists.map((baseList) => baseList.id), field: 'baseListIds' });
      return data;
    },
    moveInput: (category, parentId) => ({ label: category.label, color: category.color, parentId, baseListIds: category.baseLists.map((baseList) => baseList.id) }),
    createData: ({ baseListIds, ...data }) => ({ ...data, baseLists: { connect: connectIds(baseListIds) } }),
    updateData: ({ baseListIds, ...data }) => ({ ...data, baseLists: { set: connectIds(baseListIds) } }),
  },
);

/**
 * A category: created last among its siblings, updated (under another parent, it goes last), moved under another one
 * (or to the top level) keeping its name, color and base lists, deleted (its sub-categories go up a level, its products
 * and items are left without one).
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

// Base lists -----------------------------------------------------------------------------------------------------

/**
 * Checks that a base list exists and is not archived.
 * @param {string} id Base list id.
 * @param {ActiveOptions} [options] Base list kept and field of the error. Optional.
 * @returns {Promise<void>}
 */
async function assertBaseList(id: string, options: ActiveOptions = {}): Promise<void> {
  await assertActive(prisma.shoppingBaseList, id, 'Référence', options);
}

/**
 * Creates a base list, after the others.
 * @param {string} label Label.
 * @returns {Promise<ShoppingBaseList>} Base list.
 */
export async function createBaseList(label: string): Promise<ShoppingBaseList> {
  const data = { label: parseInput(shoppingBaseListLabelSchema, label) };
  const position = await nextPositionIn('shoppingBaseList');
  return prisma.shoppingBaseList.create({ data: { ...data, position } });
}

/**
 * Renames a base list.
 * @param {string} id Base list id.
 * @param {string} label Label.
 * @returns {Promise<ShoppingBaseList>} Base list.
 */
export async function renameBaseList(id: string, label: string): Promise<ShoppingBaseList> {
  await assertBaseList(id);
  return prisma.shoppingBaseList.update({ where: { id }, data: { label: parseInput(shoppingBaseListLabelSchema, label) } });
}

/**
 * Deletes a base list with its products (the items of the lists made from them stay).
 * @param {string} id Base list id.
 * @returns {Promise<void>}
 */
export async function deleteBaseList(id: string): Promise<void> {
  await deleteOrNotFound(prisma.shoppingBaseList.deleteMany({ where: { id } }), 'Référence');
}

// Products -------------------------------------------------------------------------------------------------------

/**
 * Adds a product to a base list.
 * @param {ShoppingProductInput} input Product.
 * @returns {Promise<ShoppingProduct>} Product.
 */
export async function createProduct(input: ShoppingProductInput): Promise<ShoppingProduct> {
  const data = await parseShopping(shoppingProductSchema, input);
  await assertBaseList(data.baseListId);
  return prisma.shoppingProduct.create({ data: { ...fields(data), baseListId: data.baseListId, missing: data.missing, ...peopleData(data, 'connect') } });
}

/**
 * Changes some fields of a product of the base list (`undefined`: unchanged; null empties a field that may be empty),
 * checked as the whole product; what the fields given refer to checked, and only their columns written (the lists
 * already made keep their copy).
 * @param {string} id Product id.
 * @param {Partial<ShoppingProductInput>} changes Fields given.
 * @returns {Promise<ShoppingProduct>} Product.
 */
export async function updateProduct(id: string, changes: Partial<ShoppingProductInput>): Promise<ShoppingProduct> {
  const current = await orNotFound(prisma.shoppingProduct.findUnique({ where: { id }, include: withPeople }), 'Produit');
  refuseArchived(current);
  await assertNotArchived('SHOPPING_BASE_LIST', current.baseListId);
  const { values } = checkedPatch(shoppingProductSchema, { ...storedFields(current), baseListId: current.baseListId, missing: current.missing }, changes);
  await assertGivenRefs(values, changes, current);
  if (patchGives(changes, ['baseListId'])) await assertBaseList(values.baseListId, { keep: current.baseListId, field: 'baseListId' });
  return prisma.shoppingProduct.update({
    where: { id },
    data: { ...givenShoppingColumns(values, changes), ...givenColumns({ baseListId: values.baseListId, missing: values.missing }, changes) },
  });
}

/**
 * Marks products as missing or not.
 * @param {string[]} ids Product ids.
 * @param {boolean} missing Missing.
 * @returns {Promise<void>}
 */
export async function setProductsMissing(ids: string[], missing: boolean): Promise<void> {
  await activeProducts(ids);
  await prisma.$transaction([prisma.shoppingProduct.updateMany({ where: { id: { in: ids } }, data: { missing } })]);
}

/**
 * Removes a product from the base list (the items of the lists made from it stay); refused when the base list is
 * archived.
 * @param {string} id Product id.
 * @returns {Promise<void>}
 */
export async function deleteProduct(id: string): Promise<void> {
  // A product of an archived base list is read only with it (deleting it changes the list).
  await assertParentsActive(prisma.shoppingProduct, [id], 'baseList');
  await deleteOrNotFound(prisma.shoppingProduct.deleteMany({ where: { id } }), 'Produit');
}

/**
 * Moves products to another base list, after its own (in their order). A product keeps its category when the target
 * list offers it (attached to it, or to no list, or through its closest parent with lists), loses it otherwise.
 * @param {string[]} ids Product ids.
 * @param {string} baseListId Target base list.
 * @returns {Promise<number>} Products moved (those already in the list stay).
 */
export async function moveProducts(ids: string[], baseListId: string): Promise<number> {
  await assertBaseList(baseListId);
  await activeProducts(ids);
  const products = await prisma.shoppingProduct.findMany({
    where: { id: { in: ids } },
    orderBy: BY_POSITION,
    select: { id: true, baseListId: true, categoryId: true },
  });
  const moved = products.filter((product) => product.baseListId !== baseListId);
  if (moved.length === 0) return 0;
  const categories = await prisma.shoppingCategory.findMany({ select: { id: true, parentId: true, baseLists: { select: { id: true } } } });
  const byId = mapById(categories);
  /**
   * Whether a category is offered in the target list: the lists of the closest category with some (none: all).
   * @param {string} categoryId Category.
   * @returns {boolean} Offered.
   */
  const offered = (categoryId: string) => {
    // The base lists of the category, or of its closest parent with some (none: every list).
    const owner = lineageOf(byId, categoryId).find((current) => current.baseLists.length);
    return owner ? owner.baseLists.some((list) => list.id === baseListId) : true;
  };
  const position = await nextPositionIn('shoppingProduct', { baseListId });
  const start = position;
  await prisma.$transaction(
    moved.map((product, index) =>
      prisma.shoppingProduct.update({
        where: { id: product.id },
        data: { baseListId, position: start + index, ...(product.categoryId && !offered(product.categoryId) && { categoryId: null }) },
      }),
    ),
  );
  return moved.length;
}

// Units ----------------------------------------------------------------------------------------------------------

/** Writes of the units of quantity. */
export const SHOPPING_UNIT_ROWS: LabelRows<ShoppingUnit> = {
  insertOne: (data) => prisma.shoppingUnit.create({ data: data as Prisma.ShoppingUnitUncheckedCreateInput }),
  writeOne: (id, data) => prisma.shoppingUnit.update({ where: { id }, data }),
  removeById: (id) => prisma.shoppingUnit.deleteMany({ where: { id } }),
};

/**
 * Units of quantity: products, items of shopping lists, of the stock, of sheets and of checklists point to them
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
 * Rows in each unit: products, items of shopping lists, of the stock, of sheets and of checklists (archived ones
 * included).
 * @returns {Promise<ShoppingUsage[]>} Count of each unit.
 */
export async function unitUsage(): Promise<ShoppingUsage[]> {
  return usageOf(await prisma.shoppingUnit.findMany({ select: { id: true, _count: { select: { products: true, shoppingItems: true, stockItems: true, sheetItems: true, checklistItems: true } } } }));
}

/**
 * Rows in each category, everywhere a category is given: products, items of shopping lists, of the stock, of sheets
 * and of checklists (archived ones included).
 * @returns {Promise<ShoppingUsage[]>} Count of each category.
 */
export async function categoryUsage(): Promise<ShoppingUsage[]> {
  return usageOf(await prisma.shoppingCategory.findMany({ select: { id: true, _count: { select: { products: true, items: true, stockItems: true, sheetItems: true, checklistItems: true } } } }));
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
 * Item data copied from a product of a base list (or from another item).
 * @param {ShoppingProduct | ShoppingItem} source Product or item, with its people.
 * @param {string | null} productId Product the item comes from.
 * @param {number} position Position in the list.
 * @returns {object} Nested item creation.
 */
export const copyOf = (source: (ShoppingProduct | ShoppingItem) & WithPeople, productId: string | null, position: number) => ({
  productId,
  label: source.label,
  categoryId: source.categoryId,
  storeId: source.storeId,
  url: source.url,
  note: source.note,
  quantity: source.quantity,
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
 * Loads a list or throws NOT_FOUND.
 * @param {string} id List id.
 * @returns {Promise<ShoppingList>} List.
 */
export function findList(id: string): Promise<ShoppingList> {
  return findOrNotFound(prisma.shoppingList, id, 'Liste');
}

/**
 * Loads a list that can be changed: NOT_FOUND, or BAD_USER_INPUT when it is archived (read only).
 * @param {string} id List id.
 * @returns {Promise<ShoppingList>} List.
 */
export function findOpenList(id: string): Promise<ShoppingList> {
  return findActive(prisma.shoppingList, id, 'Liste');
}

/** Message of the error refusing a change of the items of a closed list. */
export const CLOSED_LIST_MESSAGE = 'Liste clôturée : rouvrez-la, ou rouvrez l’une de ses tâches, pour changer ses éléments.';

/**
 * Tasks of a list, with whether each is closed.
 * @param {string} id List id.
 * @returns {Promise<{ closedAt: Date | null }[]>} Tasks.
 */
const listTasks = (id: string): Promise<{ closedAt: Date | null }[]> => prisma.task.findMany({ where: { shoppingLists: { some: { id } } }, select: { closedAt: true } });

/**
 * Loads a list whose items can be changed (added, changed, duplicated, put in a base list, removed, a sheet added or
 * taken out): NOT_FOUND, BAD_USER_INPUT « Élément archivé… » when it is archived, or « Liste clôturée… » when it is
 * closed (by hand, or with its tasks all closed). Ticking its items stays allowed on a closed list (the store mode).
 * @param {string} id List id.
 * @returns {Promise<ShoppingList>} List.
 */
export async function findEditableList(id: string): Promise<ShoppingList> {
  const list = await findOpenList(id);
  if (list.closedAt || tasksClosed(await listTasks(id))) throw clientError('BAD_USER_INPUT', CLOSED_LIST_MESSAGE);
  return list;
}

/**
 * Refuses a change of an item whose list is archived or closed.
 * @param {{ listId: string }} item Item.
 * @returns {Promise<void>}
 */
const assertItemEditable = async (item: { listId: string }): Promise<void> => {
  await findEditableList(item.listId);
};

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
 * Creates a list: empty, or with the missing products of some base lists.
 * @param {{ label: string, taskIds: string[], baseListIds: string[] }} input List.
 * @returns {Promise<ShoppingList>} List.
 */
export async function createList({ label, taskIds, baseListIds }: { label: string; taskIds: string[]; baseListIds: string[] }): Promise<ShoppingList> {
  const tasks = connectIds(await assertTasks(taskIds));
  const data = { label: parseInput(shoppingListLabelSchema, label), tasks: { connect: tasks } };
  const ids = await activeIds(prisma.shoppingBaseList, baseListIds, 'Référence', { field: 'baseListIds' });
  // The archived products are not offered anymore.
  const products = ids.length ? await prisma.shoppingProduct.findMany({ where: { missing: true, archivedAt: null, baseListId: { in: ids } }, include: withPeople, orderBy: { label: 'asc' } }) : [];
  return prisma.shoppingList.create({ data: { ...data, items: { create: products.map((product, position) => copyOf(product, product.id, position)) } } });
}

/**
 * Renames a list and / or attaches it to some tasks (or to none): each given alone (`undefined`: unchanged), the tasks
 * checked when given.
 * @param {string} id List id.
 * @param {{ label?: string, taskIds?: string[] }} changes Label and / or tasks.
 * @returns {Promise<ShoppingList>} List.
 */
export async function updateList(id: string, { label, taskIds }: { label?: string; taskIds?: string[] }): Promise<ShoppingList> {
  await findOpenList(id);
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
export async function setListClosed(id: string, closed: boolean): Promise<ShoppingList> {
  const list = await findOpenList(id);
  const tasks = await listTasks(id);
  if (!closed && tasksClosed(tasks)) {
    throw clientError('BAD_USER_INPUT', tasks.length > 1 ? 'Les tâches de cette liste sont fermées : rouvrez-en une.' : 'La tâche de cette liste est fermée : rouvrez la tâche.');
  }
  return prisma.shoppingList.update({ where: { id }, data: { closedAt: closed ? (list.closedAt ?? new Date()) : null } });
}

/**
 * Copies a list, open, with its items not bought yet, attached to no task and no treasury entry.
 * @param {string} id List id.
 * @returns {Promise<ShoppingList>} Copy.
 */
export async function duplicateList(id: string): Promise<ShoppingList> {
  const list = await orNotFound(prisma.shoppingList.findUnique({ where: { id }, include: { items: { include: withPeople, orderBy: BY_POSITION } } }), 'Liste');
  refuseArchived(list);
  return prisma.shoppingList.create({
    data: {
      label: list.label,
      items: { create: list.items.map((item, position) => copyOf(item, item.productId, position)) },
    },
  });
}

/**
 * Deletes a list with its items (the treasury split it added stays).
 * @param {string} id List id.
 * @returns {Promise<void>}
 */
export async function deleteList(id: string): Promise<void> {
  await deleteOrNotFound(prisma.shoppingList.deleteMany({ where: { id } }), 'Liste');
}

/**
 * Attaches a list to the treasury entry paying it, or detaches it. Attaching adds to the entry one line of split
 * by person the items are for (an item for several people split evenly): in amounts, or in percentages of the
 * entry when the list costs more than it; refused when the new lines would take its split past the amount of the entry
 * (or the other amount of an occurrence « modifiée » of a repeated forecast still to come), or further past it when it
 * was already. Detaching leaves the lines.
 * @param {string} id List id.
 * @param {string | null} entryId Entry, or null to detach.
 * @returns {Promise<ShoppingList>} List.
 */
export async function attachListEntry(id: string, entryId: string | null): Promise<ShoppingList> {
  if (entryId === null) {
    refuseArchived(await findOrNotFound(prisma.shoppingList, id, 'Liste'));
    return prisma.shoppingList.update({ where: { id }, data: { entryId: null } });
  }
  return inTransaction(() => attachLocked(id, entryId));
}

/**
 * Attaches a list to an entry (`attachListEntry`), in its transaction, the entry locked first (`lockEntries`: a save of
 * its split at the same time waits, its lines read as saved), then the list and its items read and checked.
 * @param {string} id List id.
 * @param {string} entryId Entry.
 * @returns {Promise<ShoppingList>} List.
 */
async function attachLocked(id: string, entryId: string): Promise<ShoppingList> {
  await lockEntries([entryId]);
  const list = await orNotFound(prisma.shoppingList.findUnique({ where: { id }, include: { items: { include: withPeople } } }), 'Liste');
  refuseArchived(list);
  if (list.entryId === entryId) throw clientError('BAD_USER_INPUT', 'La liste est déjà rattachée à ce mouvement.');
  await assertNotArchived('TREASURY_ENTRY', entryId);
  const entry = await orNotFound(
    prisma.treasuryEntry.findUnique({
      where: { id: entryId },
      select: {
        date: true,
        amount: true,
        status: true,
        recurrence: true,
        exceptions: true,
        lines: { select: { id: true, position: true, mode: true, value: true } },
        ...REALIZATIONS,
      },
    }),
    'Mouvement',
  );
  const { members, relations, total } = shoppingShares(
    list.items.map((item) => ({
      quantity: fromDecimal(item.quantity),
      unitPrice: fromDecimal(item.unitPrice),
      ...peopleIds(item),
    })),
  );
  const shares = [...[...members].map(([memberId, cents]) => ({ memberId, relationId: null, cents })), ...[...relations].map(([relationId, cents]) => ({ memberId: null, relationId, cents }))];
  if (entry.lines.length + shares.length > TREASURY_LINES_MAX) throw clientError('BAD_USER_INPUT', `Le mouvement aurait plus de ${TREASURY_LINES_MAX} lignes de répartition.`);
  const amount = decimalCents(entry.amount);
  const percent = total > Math.abs(amount);
  const start = Math.max(-1, ...entry.lines.map((line) => line.position)) + 1;
  const lines = shares.map((share) => ({
    mode: percent ? ('PERCENT' as const) : ('AMOUNT' as const),
    value: percent ? Math.round((share.cents / total) * 1_000_000) / 10_000 : (Math.sign(amount) || -1) * fromCents(share.cents),
  }));
  // Only what comes in is checked: a split stored past its amount takes lines that do not take it further.
  const stored = entry.lines.map((line) => ({ mode: line.mode, value: fromDecimal(line.value) }));
  const realized = fullyRealizedDays(entry);
  if (splitOverrun(fromDecimal(entry.amount), [...stored, ...lines]) > splitOverrun(fromDecimal(entry.amount), stored) || splitPastOccurrences([...stored, ...lines], entry, { realized, before: stored })) {
    throw clientError('BAD_USER_INPUT', SPLIT_OVER_AMOUNT);
  }
  await prisma.$transaction([
    ...shares.map((share, index) =>
      prisma.treasuryEntryLine.create({
        data: {
          entryId,
          position: start + index,
          label: list.label,
          mode: lines[index].mode,
          value: toDecimal(lines[index].value),
          memberId: share.memberId,
          relationId: share.relationId,
        },
      }),
    ),
    prisma.shoppingList.update({ where: { id }, data: { entryId } }),
  ]);
  return findList(id);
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
 * Adds an item of this list only (not from a base list).
 * @param {string} listId List.
 * @param {ShoppingItemInput} input Item.
 * @returns {Promise<ShoppingItem>} Item.
 */
export async function addItem(listId: string, input: ShoppingItemInput): Promise<ShoppingItem> {
  await findEditableList(listId);
  const data = await parseShopping(shoppingItemSchema, input);
  return prisma.shoppingItem.create({ data: { ...fields(data), optional: data.optional, listId, position: await nextPositionIn('shoppingItem', { listId }), ...peopleData(data, 'connect') } });
}

/**
 * Adds products of base lists to a list (copied); those already in it are left out.
 * @param {string} listId List.
 * @param {string[]} productIds Products.
 * @returns {Promise<number>} Number of items added.
 */
export async function addProducts(listId: string, productIds: string[]): Promise<number> {
  await findEditableList(listId);
  const ids = [...new Set(productIds)];
  if (ids.length > 500) throw clientError('BAD_USER_INPUT', '500 produits au plus à la fois.');
  await activeProducts(ids);
  const products = await prisma.shoppingProduct.findMany({ where: { id: { in: ids } }, include: withPeople, orderBy: { label: 'asc' } });
  const present = new Set((await prisma.shoppingItem.findMany({ where: { listId, productId: { in: ids } }, select: { productId: true } })).map((item) => item.productId));
  const added = products.filter((product) => !present.has(product.id));
  const start = await nextPositionIn('shoppingItem', { listId });
  await prisma.shoppingList.update({ where: { id: listId }, data: { items: { create: added.map((product, index) => copyOf(product, product.id, start + index)) } } });
  return added.length;
}

/**
 * Changes some fields of an item (`undefined`: unchanged; null empties a field that may be empty), checked as the
 * whole item; what the fields given refer to checked, and only their columns written. Its product in the base list
 * stays as it is, but its date, which follows the items bought (when the item is, and its date or whether it perishes
 * changes).
 * @param {string} id Item id.
 * @param {Partial<ShoppingItemInput>} changes Fields given.
 * @returns {Promise<ShoppingItem>} Item.
 */
export async function updateItem(id: string, changes: Partial<ShoppingItemInput>): Promise<ShoppingItem> {
  const current = await orNotFound(prisma.shoppingItem.findUnique({ where: { id }, include: withPeople }), 'Élément');
  await assertItemEditable(current);
  const { values } = checkedPatch(shoppingItemSchema, { ...storedFields(current), optional: current.optional }, changes);
  await assertGivenRefs(values, changes, current);
  return prisma.$transaction(async (tx) => {
    const item = await tx.shoppingItem.update({ where: { id }, data: { ...givenShoppingColumns(values, changes), ...givenColumns({ optional: values.optional }, changes) } });
    if (item.productId && item.purchasedAt && patchGives(changes, ['perishable', 'expiresAt'])) await syncExpiry(tx, item.productId);
    return item;
  });
}

/**
 * Ticks an item as bought, or unticks it. Its product in the base list follows: bought, it is no longer missing
 * and keeps the date and the price; unticked, it is missing again.
 * @param {string} id Item id.
 * @param {boolean} purchased Bought.
 * @returns {Promise<ShoppingItem>} Item.
 */
export async function setItemPurchased(id: string, purchased: boolean): Promise<ShoppingItem> {
  const item = await findItem(id);
  // Allowed on a closed list (the store mode), not on an archived one.
  await assertNotArchived('SHOPPING_LIST', item.listId);
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const updated = await tx.shoppingItem.update({ where: { id }, data: { purchasedAt: purchased ? (item.purchasedAt ?? now) : null } });
    await purchaseEffects(tx, item, purchased, now);
    return updated;
  });
}

/**
 * Adds the same item again to its list, not bought, without date (the same product bought with another date).
 * @param {string} id Item id.
 * @returns {Promise<ShoppingItem>} New item.
 */
export async function duplicateItem(id: string): Promise<ShoppingItem> {
  const item = await orNotFound(prisma.shoppingItem.findUnique({ where: { id }, include: withPeople }), 'Élément');
  await assertItemEditable(item);
  return prisma.shoppingItem.create({ data: { ...copyOf(item, item.productId, await nextPositionIn('shoppingItem', { listId: item.listId })), listId: item.listId } });
}

/**
 * Adds an item of a list to a base list, and links it to the new product.
 * @param {string} id Item id.
 * @param {string} baseListId Base list.
 * @returns {Promise<ShoppingProduct>} Product.
 */
export async function saveItemToBase(id: string, baseListId: string): Promise<ShoppingProduct> {
  const item = await orNotFound(prisma.shoppingItem.findUnique({ where: { id }, include: withPeople }), 'Élément');
  if (item.productId) throw clientError('BAD_USER_INPUT', 'Cet élément est déjà dans une référence.');
  await assertItemEditable(item);
  await assertBaseList(baseListId);
  return prisma.$transaction(async (tx) => {
    const product = await tx.shoppingProduct.create({
      data: {
        baseListId,
        label: item.label,
        categoryId: item.categoryId,
        storeId: item.storeId,
        url: item.url,
        note: item.note,
        quantity: item.quantity,
        unitId: item.unitId,
        unitPrice: item.unitPrice,
        perishable: item.perishable,
        storageId: item.storageId,
        expiresAt: item.purchasedAt ? item.expiresAt : null,
        missing: item.purchasedAt === null,
        ...(item.purchasedAt ? { lastPurchasedAt: item.purchasedAt, lastPrice: item.unitPrice } : {}),
        members: { connect: item.members },
        relations: { connect: item.relations },
      },
    });
    await tx.shoppingItem.update({ where: { id }, data: { productId: product.id } });
    return product;
  });
}

/**
 * Removes an item from its list.
 * @param {string} id Item id.
 * @returns {Promise<void>}
 */
export async function deleteItem(id: string): Promise<void> {
  await assertItemEditable(await findItem(id));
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

/** Writes of the archive of the elements of the shopping (lists, products, stock, sheets and their settings) archived through the generic mutation (`setArchived`). */
export const SHOPPING_ARCHIVE_WRITES = {
  SHOPPING_LIST: (ids, archivedAt) => prisma.shoppingList.updateMany(archivedRows(ids, archivedAt)),
  SHOPPING_PRODUCT: (ids, archivedAt) => prisma.shoppingProduct.updateMany(archivedRows(ids, archivedAt)),
  STOCK_ITEM: (ids, archivedAt) => prisma.stockItem.updateMany(archivedRows(ids, archivedAt)),
  SHEET: (ids, archivedAt) => prisma.sheet.updateMany(archivedRows(ids, archivedAt)),
  SHEET_CATEGORY: (ids, archivedAt) => prisma.sheetCategory.updateMany(archivedRows(ids, archivedAt)),
  SHOPPING_STORE: (ids, archivedAt) => prisma.shoppingStore.updateMany(archivedRows(ids, archivedAt)),
  SHOPPING_UNIT: (ids, archivedAt) => prisma.shoppingUnit.updateMany(archivedRows(ids, archivedAt)),
  SHOPPING_STORAGE: (ids, archivedAt) => prisma.shoppingStorage.updateMany(archivedRows(ids, archivedAt)),
  SHOPPING_BASE_LIST: (ids, archivedAt) => prisma.shoppingBaseList.updateMany(archivedRows(ids, archivedAt)),
  SHOPPING_CATEGORY: (ids, archivedAt) => prisma.shoppingCategory.updateMany(archivedRows(ids, archivedAt)),
  STOCK_LOCATION: (ids, archivedAt) => prisma.stockLocation.updateMany(archivedRows(ids, archivedAt)),
} satisfies Partial<ArchiveWrites>;

/** Writes of the base lists as a settings list (their look and order). */
export const SHOPPING_BASE_LIST_ROWS: SettingsListRows = {
  writeOne: (id, data) => prisma.shoppingBaseList.update({ where: { id }, data }),
};
