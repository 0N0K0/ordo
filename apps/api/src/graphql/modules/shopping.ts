import { done } from '../errors';
import { prisma } from '../../db';
import * as shopping from '../../services/shopping/shopping';
import { SHOPPING_LIST_PAYMENTS, SHOPPING_RENEWALS, shoppingListProjectIds } from '@ordo/shared';
import { MISSING_SELECT, productsMissing } from '../../services/shopping/stock';
import { ProductStockPatch, productStockPatch } from './stock';
import { createShoppingListFrom, type ListsAdded } from '../../services/shopping/lists';
import { BY_POSITION } from '../../services/core/ordering';
import { builder, type BuilderTypes, type InputFields } from '../builder';
import { relationIds } from '../relation-fields';
import { LABEL_INPUTS, labelMutations, labelObject, NEW_DRAFT_DESCRIPTION } from '../label-inputs';
import { ListsAddedRef, ListSourceRef } from './lists';
import { readSources, SOURCES_ORDER } from '../../services/shopping/list-parts';
import { itemsToBuy, type ItemToBuy } from '../../services/shopping/list-stock';
import { batchedBy } from '../batch';
import { fromDecimal } from '../../services/core/decimal';
import { PRODUCT_EMPTIED, productIdsPatch, productInput, productInputFields, purchaseInput, purchaseInputFields } from '../product-inputs';
import { patchOf } from '../patch-input';
import { reloaded, reloadedAll } from '../reload';
import { itemTarget } from '../item-target';
import { attachEntry, ENTRY_SHARED, entryShared, shoppingListPayments } from '../../services/shopping/entry-links';
import { LIST_PROJECTS, listProjectSources } from '../../services/shopping/list-projects';

labelObject('ShoppingStorage', { description: 'Storage mode of perishable products (fresh, frozen…).' });

labelObject('ShoppingUnit', { description: 'Unit of quantity of the products and items (shopping, stock, lists, checklists) (« kg », « boîte »…); they keep it as text.', withColor: false });

const UsageRef = builder.objectRef<shopping.ShoppingUsage>('ShoppingUsage').implement({
  description: 'Rows in a unit or a category: products, items of shopping lists, of the stock, of lists and of checklists.',
  fields: (t) => ({ id: t.exposeID('id', { description: 'The unit or the category.' }), count: t.exposeInt('count') }),
});

labelObject('ShoppingStore', { description: 'Store (or supplier) a product is bought at.' });

const RenewalEnum = builder.enumType('ShoppingRenewal', {
  values: SHOPPING_RENEWALS,
  description: 'How often a product is bought: renewed regularly (milk), or occasional (puff pastry, bought when a list asks for it).',
});

/** What a product and an item of a shopping list have in common. */
interface BoughtShape {
  categoryId: string | null;
  storeId: string | null;
  url: string | null;
  note: string | null;
  unitPrice: Parameters<typeof fromDecimal>[0];
  perishable: boolean;
  storageId: string | null;
}

/**
 * Fields of what is bought, among the products or on a shopping list: its category, store, link, note, price and how
 * it is kept (the quantity of an item apart).
 * @param {PothosSchemaTypes.FieldBuilder<BuilderTypes, BoughtShape, 'PrismaObject'>} t Field builder.
 * @returns {object} Fields.
 */
const boughtFields = (t: PothosSchemaTypes.FieldBuilder<BuilderTypes, BoughtShape, 'PrismaObject'>) => ({
  categoryId: t.exposeID('categoryId', { nullable: true }),
  storeId: t.exposeID('storeId', { nullable: true }),
  url: t.exposeString('url', { nullable: true }),
  note: t.exposeString('note', { nullable: true }),
  unitPrice: t.float({ nullable: true, resolve: (item) => fromDecimal(item.unitPrice) }),
  perishable: t.exposeBoolean('perishable'),
  storageId: t.exposeID('storageId', { nullable: true }),
});

/** Whether the products of a request are missing, their stock read at once (`productsMissing`). */
const missingOf = batchedBy(productsMissing);

builder.prismaObject('ShoppingProduct', {
  description: 'Product of the workspace (filed by the shopping categories): what is bought, marked when missing.',
  fields: (t) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label'),
    stockTracked: t.exposeBoolean('stockTracked', { description: 'Followed in the stock.' }),
    consumable: t.exposeBoolean('consumable', { description: 'Used up (taken from the stock by lists and checklists).' }),
    autoStock: t.exposeBoolean('autoStock', { description: 'Added to the stock by itself once bought (else proposed).' }),
    stockLocationId: t.exposeID('stockLocationId', { nullable: true, description: 'Place it goes to in the stock.' }),
    ...boughtFields(t as unknown as Parameters<typeof boughtFields>[0]),
    unitId: t.exposeID('unitId', { nullable: true }),
    unit: t.string({ nullable: true, description: 'Label of its unit (none: no unit).', select: { unit: { select: { label: true } } }, resolve: (item) => item.unit?.label ?? null }),
    renewal: t.field({ type: RenewalEnum, resolve: (product) => product.renewal }),
    missing: t.boolean({
      description:
        'Missing, put on the next list made of the missing products (renewed regularly or occasional): marked by hand, or under its threshold in stock (followed in stock, all places together).',
      select: MISSING_SELECT,
      resolve: (product, _args, ctx) => missingOf(ctx, product),
    }),
    stockThreshold: t.float({ nullable: true, description: 'Quantity in stock under which it is missing, all places together (none: 0).', resolve: (product) => fromDecimal(product.stockThreshold) }),
    lastPurchasedAt: t.expose('lastPurchasedAt', { type: 'DateTime', nullable: true }),
    lastPrice: t.float({ nullable: true, resolve: (product) => fromDecimal(product.lastPrice) }),
    memberIds: t.idList(relationIds('members', { key: 'contributorId' })),
    relationIds: t.idList(relationIds('relations', { key: 'relationId' })),
    updatedAt: t.expose('updatedAt', { type: 'DateTime' }),
  }),
});

/** Payment of a shopping list (`shoppingListPayment`): « Payée » (`PAID`), « Partiellement payée » (`PARTIAL`); none: to pay. */
const PaymentEnum = builder.enumType('ShoppingListPayment', {
  values: SHOPPING_LIST_PAYMENTS,
  description: 'How much of a list is paid: all of it (« Payée »), part of it (« Partiellement payée »).',
});

/** How much of the lists of a request is paid, read for all of them at once. */
const paymentOf = batchedBy(async (lists: { id: string }[]) => {
  const payments = await shoppingListPayments(lists.map((list) => list.id));
  return lists.map((list) => payments.get(list.id) ?? null);
});

/** What the items not bought yet of a request are to buy, read for all their lists (and orders without list) at once. */
const toBuyOf = batchedBy(async (items: { id: string; holderId: string }[]): Promise<(ItemToBuy | undefined)[]> => {
  const toBuy = await itemsToBuy(items.map((item) => item.holderId));
  return items.map((item) => toBuy.get(item.id));
});

builder.prismaObject('ShoppingItem', {
  description: 'Item of a shopping list and / or of an order: a copy of a product, or an item of its own.',
  fields: (t) => ({
    id: t.exposeID('id'),
    shoppingListId: t.exposeID('shoppingListId', { nullable: true, description: 'Shopping list it is on (none: an item of an order only).' }),
    orderId: t.exposeID('orderId', { nullable: true, description: 'Order it is ordered in.' }),
    productId: t.exposeID('productId', { nullable: true }),
    label: t.exposeString('label'),
    ...boughtFields(t as unknown as Parameters<typeof boughtFields>[0]),
    quantity: t.float({
      nullable: true,
      description: 'To buy: the quantity typed by hand (`typedQuantity`), else the computed one (`computedQuantity`), read now (`itemsToBuy`); once bought, what was bought. Never given.',
      select: { holderId: true, purchasedAt: true, quantity: true },
      resolve: async (item, _args, ctx) => (item.purchasedAt ? fromDecimal(item.quantity) : ((await toBuyOf(ctx, item))?.quantity ?? null)),
    }),
    computedQuantity: t.float({
      nullable: true,
      description: 'Computed to buy: what its lists ask for less the stock of a product followed in stock, read now (`itemsToBuy`), the quantity typed by hand apart; none once bought.',
      select: { holderId: true, purchasedAt: true },
      resolve: async (item, _args, ctx) => (item.purchasedAt ? null : ((await toBuyOf(ctx, item))?.computed ?? null)),
    }),
    unitId: t.exposeID('unitId', { nullable: true }),
    unit: t.string({ nullable: true, description: 'Label of its unit (none: no unit).', select: { unit: { select: { label: true } } }, resolve: (item) => item.unit?.label ?? null }),
    typedQuantity: t.float({
      nullable: true,
      description: 'Quantity typed by hand: to buy in place of the computed one (none: the computed one; `typedQuantity` of its input).',
      resolve: (item) => fromDecimal(item.typedQuantity),
    }),
    expiresAt: t.expose('expiresAt', { type: 'Date', nullable: true }),
    purchasedAt: t.expose('purchasedAt', { type: 'DateTime', nullable: true }),
    optional: t.exposeBoolean('optional', { description: 'Not needed: bought if possible (the list is done without it).' }),
    position: t.exposeInt('position'),
    memberIds: t.idList(relationIds('members', { key: 'contributorId' })),
    relationIds: t.idList(relationIds('relations', { key: 'relationId' })),
    deliveryId: t.exposeID('deliveryId', { nullable: true, description: 'Delivery of its order it comes with.' }),
    missingFromDelivery: t.exposeBoolean('missingFromDelivery', { description: '« Manquant »: its delivery did not bring it; not bought, to buy again.' }),
    replacementId: t.exposeID('replacementId', { nullable: true, description: '« Remplacé par… »: the product received instead of its own (its stock received the purchase).' }),
    returnedAt: t.expose('returnedAt', { type: 'DateTime', nullable: true, description: 'Sent back to the store on that day (none: not sent back).' }),
    returnedQuantity: t.float({ nullable: true, description: 'Quantity sent back (none: all of it, when sent back).', resolve: (item) => fromDecimal(item.returnedQuantity) }),
    refundEntryId: t.exposeID('refundEntryId', { nullable: true, description: 'Treasury entry of its refund.' }),
    refundEntry: t.relation('refundEntry', { nullable: true, description: 'Treasury entry of its refund.' }),
    listSources: t.field({
      type: [ListSourceRef],
      description: 'Lists it comes from, each with what it asks for (`needed`); none: added by hand.',
      select: { sources: SOURCES_ORDER },
      resolve: (item) => readSources(item.sources),
    }),
    covered: t.boolean({
      description: 'Covered by the stock: not bought, without a quantity typed by hand (never covered, even 0), nothing to buy while one of its lists asks for something, read now.',
      select: { holderId: true, purchasedAt: true },
      resolve: async (item, _args, ctx) => !item.purchasedAt && Boolean((await toBuyOf(ctx, item))?.covered),
    }),
  }),
});

/** Occurrence of a routine a shopping list is for: the routine and the day that identifies the occurrence. */
const RoutineOccurrenceLinkRef = builder.objectRef<{ routineId: string; date: Date }>('ShoppingListRoutineOccurrence').implement({
  description: 'Occurrence of a routine a shopping list is for.',
  fields: (t) => ({
    routineId: t.exposeID('routineId'),
    date: t.expose('date', { type: 'Date', description: 'Day that identifies the occurrence (its ticks, comments, links).' }),
  }),
});

const RoutineOccurrenceLinkInput = builder.inputType('ShoppingListRoutineOccurrenceInput', {
  description: 'Occurrence of a routine a shopping list is for: the routine, and the day that identifies the occurrence.',
  fields: (t) => ({ routineId: t.id({ required: true }), date: t.field({ type: 'Date', required: true }) }),
});

export const ShoppingListRef = builder.prismaObject('ShoppingList', {
  description: 'Shopping list, possibly attached to some tasks and to the treasury entry paying its items in no order; some of its items ordered (`shoppingOrders`).',
  fields: (t) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label'),
    taskIds: t.idList(relationIds('tasks', { key: 'taskId' })),
    projectId: t.exposeID('projectId', { nullable: true, description: 'Project it is put in by hand (its own field).' }),
    projectIds: t.idList({
      description: 'Projects it is in: its own, those of its tasks and those of the routines of the occurrences it is for, each once (`shoppingListProjectIds`).',
      select: LIST_PROJECTS,
      resolve: (list) => shoppingListProjectIds(listProjectSources(list)),
    }),
    routineOccurrences: t.field({
      type: [RoutineOccurrenceLinkRef],
      description: 'Occurrences of routines it is for, by day.',
      select: { routineOccurrences: { select: { routineId: true, date: true }, orderBy: [{ date: 'asc' }, { routineId: 'asc' }] } },
      resolve: (list) => list.routineOccurrences,
    }),
    entryId: t.exposeID('entryId', { nullable: true }),
    entry: t.relation('entry', { nullable: true, description: 'Treasury entry paying its items in no order (bought in a store): its amount is the amount of the list when it pays it alone (`entryShared`).' }),
    entryShared: t.boolean({
      description: 'Its treasury entry pays another list or order too: its amount is not the amount of the list, never counted as it. False without entry.',
      select: ENTRY_SHARED,
      resolve: entryShared,
    }),
    payment: t.field({
      type: PaymentEnum,
      nullable: true,
      description: 'How much of it is paid (`shoppingListPayment`): each item that counts has a payer (bought in no order with the list attached to an entry, or in an order attached to one), some have, none (null).',
      select: { id: true },
      resolve: (list, _args, ctx) => paymentOf(ctx, list),
    }),
    closedAt: t.expose('closedAt', { type: 'DateTime', nullable: true }),
    closed: t.boolean({
      description: 'Closed by hand, or along with its tasks (all of them closed).',
      select: { closedAt: true, tasks: { select: { task: { select: { closedAt: true } } } } },
      resolve: (list) => list.closedAt !== null || shopping.tasksClosed(list.tasks.map((link) => link.task)),
    }),
    createdAt: t.expose('createdAt', { type: 'DateTime' }),
    items: t.relation('items', { query: { orderBy: BY_POSITION } }),
  }),
});

/**
 * Fields of a shopping product and of a shopping item: its label and people required for a new one (`required`), or
 * every field optional for a change of some of them (omitted: unchanged).
 * @param {InputFields} t Field builder.
 * @param {R} required Whether the label and the people are required.
 * @returns {object} Fields.
 */
const shoppingFields = <R extends boolean>(t: InputFields, required: R) => {
  // No quantity: a product has none (those of its lots), an item has its quantity typed by hand.
  const { quantity: _quantity, ...product } = productInputFields(t, { people: required, perishable: false });
  return { label: t.string({ required }), ...product, ...purchaseInputFields(t), unitPrice: t.float() };
};

const ProductInput = builder.inputType('ShoppingProductInput', {
  fields: (t) => ({ ...shoppingFields(t, true), renewal: t.field({ type: RenewalEnum }), missing: t.boolean({ required: true }), stockThreshold: t.float() }),
});

/**
 * Fields of a shopping item: those of a product, its date, its quantity typed by hand (its quantity to buy is read, never
 * given) and whether it is optional.
 * @param {InputFields} t Field builder.
 * @param {R} required Whether the label and the people are required.
 * @returns {object} Fields.
 */
const shoppingItemFields = <R extends boolean>(t: InputFields, required: R) => ({
  ...shoppingFields(t, required),
  expiresAt: t.field({ type: 'Date' }),
  typedQuantity: t.float({ description: 'Quantity typed by hand: to buy in place of the one computed from its lists and the stock (null: the computed one).' }),
  optional: t.boolean({ description: 'Not needed: bought if possible.' }),
});

const ItemInput = builder.inputType('ShoppingItemInput', { fields: (t) => shoppingItemFields(t, true) });

const ProductPatch = builder.inputType('ShoppingProductPatch', {
  description: 'Changes of a product (omitted fields unchanged; a null optional field: none).',
  fields: (t) => ({ ...shoppingFields(t, false), renewal: t.field({ type: RenewalEnum }), missing: t.boolean(), stockThreshold: t.float() }),
});

const ItemPatch = builder.inputType('ShoppingItemPatch', {
  description: 'Changes of an item (omitted fields unchanged; a null optional field: none).',
  fields: (t) => shoppingItemFields(t, false),
});

/**
 * Fields of a product or an item input with omitted optional fields as null (an empty id too, as in the lists and the
 * stock).
 * @param {I} input GraphQL input.
 * @returns {object} Service fields.
 */
const shoppingInput = <I extends typeof ProductInput.$inferInput | typeof ItemInput.$inferInput>(input: I) => {
  const { quantity: _quantity, ...product } = productInput(input);
  return { ...input, ...product, ...purchaseInput(input), unitPrice: input.unitPrice ?? null };
};

/**
 * Item input with omitted optional fields as null: its date, its quantity typed by hand.
 * @param {typeof ItemInput.$inferInput} input GraphQL input.
 * @returns {object} Service input.
 */
const itemInput = (input: typeof ItemInput.$inferInput) => ({ ...shoppingInput(input), expiresAt: input.expiresAt ?? null, typedQuantity: input.typedQuantity ?? null, optional: input.optional ?? false });

/** Fields of an item a null empties (the others: unchanged): those of a product, its date and its quantity typed by hand. */
const ITEM_EMPTIED = [...PRODUCT_EMPTIED, 'expiresAt', 'typedQuantity'] as const;

builder.queryFields((t) => ({
  shoppingStores: t.prismaField({
    type: ['ShoppingStore'],
    resolve: (query) => prisma.shoppingStore.findMany({ ...query, orderBy: BY_POSITION }),
  }),
  shoppingUnits: t.prismaField({
    type: ['ShoppingUnit'],
    description: 'Units of quantity, in their order.',
    resolve: (query) => prisma.shoppingUnit.findMany({ ...query, orderBy: BY_POSITION }),
  }),
  shoppingUnitUsage: t.field({
    type: [UsageRef],
    description: 'Rows in each unit (products, items of shopping lists, of the stock, of lists and of checklists, archived ones included).',
    resolve: () => shopping.unitUsage(),
  }),
  shoppingCategoryUsage: t.field({
    type: [UsageRef],
    description: 'Rows in each category (products, items of shopping lists, of the stock, of lists and of checklists, archived ones included).',
    resolve: () => shopping.categoryUsage(),
  }),
  shoppingStorages: t.prismaField({
    type: ['ShoppingStorage'],
    description: 'Storage modes of the perishable products.',
    resolve: (query) => prisma.shoppingStorage.findMany({ ...query, orderBy: BY_POSITION }),
  }),
  shoppingProducts: t.prismaField({
    type: ['ShoppingProduct'],
    description: 'Products of the workspace, by label.',
    resolve: (query) => prisma.shoppingProduct.findMany({ ...query, orderBy: { label: 'asc' } }),
  }),
  shoppingLists: t.prismaField({
    type: ['ShoppingList'],
    description: 'Shopping lists, latest first: all, or those of a task.',
    args: { taskId: t.arg.id() },
    resolve: (query, _root, { taskId }) => prisma.shoppingList.findMany({ ...query, where: taskId ? { tasks: { some: { taskId } } } : {}, orderBy: { createdAt: 'desc' } }),
  }),
}));

/** A list just created: its id, and what its lists added. */
const NewShoppingListRef = builder.objectRef<{ id: string; lists: ListsAdded }>('NewShoppingList').implement({
  description: 'A shopping list created, with what its lists added.',
  fields: (t) => ({
    shoppingList: t.prismaField({ type: 'ShoppingList', description: 'The list, as saved.', resolve: (query, created) => reloaded(prisma.shoppingList, query, created) }),
    lists: t.field({ type: ListsAddedRef, description: 'What its lists added, and what the stock covers.', resolve: (created) => created.lists }),
  }),
});

builder.mutationFields((t) => ({
  createShoppingProduct: t.prismaField({
    type: 'ShoppingProduct',
    description: 'Adds a product, with its stock settings (omitted: not followed in stock, used up, not added by itself, no place); gives it back as saved.',
    args: { input: t.arg({ type: ProductInput, required: true }), stock: t.arg({ type: ProductStockPatch }) },
    resolve: (query, _root, { input, stock }) =>
      reloaded(prisma.shoppingProduct, query, shopping.createProduct({ ...shoppingInput(input), renewal: input.renewal ?? 'REGULAR', missing: input.missing, stockThreshold: input.stockThreshold ?? null }, stock ? productStockPatch(stock) : {})),
  }),
  updateShoppingProduct: t.prismaField({
    type: 'ShoppingProduct',
    description: 'Changes some fields of a product, checked as the whole product; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: ProductPatch, required: true }) },
    resolve: (query, _root, { id, input }) => reloaded(prisma.shoppingProduct, query, shopping.updateProduct(id, productIdsPatch(patchOf(input, [...PRODUCT_EMPTIED, 'stockThreshold'])))),
  }),
  setShoppingProductsMissing: t.boolean({
    description: 'Marks products missing or not by hand (any product; one followed in stock is also missing by its stock).',
    args: { ids: t.arg.idList({ required: true }), missing: t.arg.boolean({ required: true }) },
    resolve: (_root, { ids, missing }) => done(shopping.setProductsMissing(ids, missing)),
  }),
  deleteShoppingProduct: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(shopping.deleteProduct(id)),
  }),
  createShoppingList: t.field({
    type: NewShoppingListRef,
    description: 'Creates a shopping list: empty, with the missing products (missing; without quantity, to fill in) and / or with lists (each once, summed as when added; a product followed in stock brings only what the stock lacks).',
    args: {
      label: t.arg.string({ required: true }),
      taskIds: t.arg.idList({ required: true }),
      missing: t.arg.boolean({ required: true }),
      listIds: t.arg.idList(),
      projectId: t.arg.id({ description: 'Project it is put in (none: none).' }),
      draft: t.arg.boolean({ description: NEW_DRAFT_DESCRIPTION }),
    },
    resolve: async (_root, { label, taskIds, missing, listIds, projectId, draft }) => {
      const { shoppingList, ...added } = await createShoppingListFrom({ label, taskIds, missing, listIds: listIds ?? [], projectId: projectId || null, draft: draft ?? false });
      return { id: shoppingList.id, lists: added };
    },
  }),
  updateShoppingList: t.prismaField({
    type: 'ShoppingList',
    description: 'Renames a list, changes its tasks, its project (null: none) and / or the occurrences of routines it is for (omitted: unchanged); gives it back as saved.',
    args: {
      id: t.arg.id({ required: true }),
      label: t.arg.string(),
      taskIds: t.arg.idList(),
      projectId: t.arg.id(),
      routineOccurrences: t.arg({ type: [RoutineOccurrenceLinkInput] }),
    },
    resolve: (query, _root, { id, label, taskIds, projectId, routineOccurrences }) =>
      reloaded(
        prisma.shoppingList,
        query,
        shopping.updateShoppingList(id, {
          label: label ?? undefined,
          taskIds: taskIds ?? undefined,
          projectId: projectId === undefined ? undefined : projectId || null,
          routineOccurrences: routineOccurrences ?? undefined,
        }),
      ),
  }),
  setShoppingListClosed: t.boolean({
    args: { id: t.arg.id({ required: true }), closed: t.arg.boolean({ required: true }) },
    resolve: (_root, { id, closed }) => done(shopping.setShoppingListClosed(id, closed)),
  }),
  duplicateShoppingList: t.prismaField({
    type: 'ShoppingList',
    description: 'Copies a shopping list; gives the copy back as saved.',
    args: { id: t.arg.id({ required: true }) },
    resolve: (query, _root, { id }) => reloaded(prisma.shoppingList, query, shopping.duplicateShoppingList(id)),
  }),
  attachShoppingListEntry: t.prismaField({
    type: 'ShoppingList',
    description: 'Attaches a list to the treasury entry paying its items in no order (adding their split by person), or detaches it (entryId null); gives the list back as saved.',
    args: { id: t.arg.id({ required: true }), entryId: t.arg.id() },
    resolve: async (query, _root, { id, entryId }) => {
      await attachEntry({ shoppingListId: id }, entryId || null);
      return reloaded(prisma.shoppingList, query, { id });
    },
  }),
  deleteShoppingList: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(shopping.deleteShoppingList(id)),
  }),
  addShoppingItem: t.prismaField({
    type: 'ShoppingItem',
    description: 'Adds an item of its own (not a product) to a list or to an order (one of them; an order of a list: on its list too); gives it back as saved.',
    args: { shoppingListId: t.arg.id(), orderId: t.arg.id(), input: t.arg({ type: ItemInput, required: true }) },
    resolve: (query, _root, { shoppingListId, orderId, input }) => reloaded(prisma.shoppingItem, query, shopping.addItem(itemTarget(shoppingListId, orderId), itemInput(input))),
  }),
  addShoppingProducts: t.prismaField({
    type: ['ShoppingItem'],
    description:
      'Adds products to a list or to an order (one of them): a product with an item not bought yet there is left out (one bought is never reused: a new item is added); for an order of a list, its item of the list not bought yet in no order is put in the order, else a new item is made in it, another order never touched; gives the items added or put in it, as saved.',
    args: { shoppingListId: t.arg.id(), orderId: t.arg.id(), productIds: t.arg.idList({ required: true }) },
    resolve: (query, _root, { shoppingListId, orderId, productIds }) => reloadedAll(prisma.shoppingItem, query, shopping.addProducts(itemTarget(shoppingListId, orderId), productIds)),
  }),
  updateShoppingItem: t.prismaField({
    type: 'ShoppingItem',
    description: 'Changes some fields of an item, checked as the whole item; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: ItemPatch, required: true }) },
    resolve: (query, _root, { id, input }) => reloaded(prisma.shoppingItem, query, shopping.updateItem(id, productIdsPatch(patchOf(input, ITEM_EMPTIED)))),
  }),
  duplicateShoppingItem: t.prismaField({
    type: 'ShoppingItem',
    description: 'Adds the same item again to its list, not bought, without date (the same product bought with another date); gives it back as saved.',
    args: { id: t.arg.id({ required: true }) },
    resolve: (query, _root, { id }) => reloaded(prisma.shoppingItem, query, shopping.duplicateItem(id)),
  }),
  setShoppingItemPurchased: t.boolean({
    args: { id: t.arg.id({ required: true }), purchased: t.arg.boolean({ required: true }) },
    resolve: (_root, { id, purchased }) => done(shopping.setItemPurchased(id, purchased)),
  }),
  saveShoppingItemAsProduct: t.prismaField({
    type: 'ShoppingProduct',
    description: 'Adds an item of a list to the products of the workspace, linked to the new product; gives the product back as saved.',
    args: { id: t.arg.id({ required: true }) },
    resolve: (query, _root, { id }) => reloaded(prisma.shoppingProduct, query, shopping.saveItemAsProduct(id)),
  }),
  deleteShoppingItem: t.boolean({
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(shopping.deleteItem(id)),
  }),
}));

labelMutations('ShoppingStore', shopping.shoppingStores);
labelMutations('ShoppingStorage', shopping.shoppingStorages);
labelMutations('ShoppingUnit', { create: shopping.createUnit, update: shopping.updateUnit, remove: shopping.deleteUnit }, LABEL_INPUTS, {
  update: 'Renames a unit; the lines in it show its new label.',
  delete: 'Deletes a unit; the lines in it are left without one (their quantity kept).',
});
