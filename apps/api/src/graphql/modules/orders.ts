import { prisma } from '../../db';
import { BY_POSITION, BY_POSITION_ONLY } from '../../services/core/ordering';
import * as orders from '../../services/shopping/orders';
import { attachEntry, ENTRY_SHARED, entryShared } from '../../services/shopping/entry-links';
import * as purchases from '../../services/shopping/purchases';
import { expectedDeliveriesWhere } from '../../services/shopping/expected-deliveries';
import { builder, type InputFields } from '../builder';
import { done } from '../errors';
import { patchOf } from '../patch-input';
import { reloaded } from '../reload';

builder.prismaObject('ShoppingOrder', {
  description: 'Order placed with a store: of some items of a shopping list, or of items of its own; paid by a treasury entry, brought by its deliveries.',
  fields: (t) => ({
    id: t.exposeID('id'),
    shoppingListId: t.exposeID('shoppingListId', { nullable: true, description: 'Shopping list whose items it orders (none: its items are its own).' }),
    storeId: t.exposeID('storeId', { nullable: true }),
    date: t.expose('date', { type: 'Date', description: 'Day it was placed.' }),
    number: t.exposeString('number', { nullable: true, description: 'Number given by the store.' }),
    url: t.exposeString('url', { nullable: true, description: 'Page of the order on the site of the store.' }),
    projectId: t.exposeID('projectId', { nullable: true, description: 'Project it is put in (its own field, never taken from its list).' }),
    label: t.string({
      description: 'Its name: « Commande », its store and its number, else its list, else its day (`shoppingOrderLabel`).',
      select: orders.ORDER_NAME,
      resolve: orders.orderName,
    }),
    entryId: t.exposeID('entryId', { nullable: true }),
    entry: t.relation('entry', { nullable: true, description: 'Treasury entry paying it: its amount is the amount of the order when it pays it alone (`entryShared`).' }),
    entryShared: t.boolean({
      description: 'Its treasury entry pays another order or list too: its amount is not the amount of the order, never counted as it. False without entry.',
      select: ENTRY_SHARED,
      resolve: entryShared,
    }),
    items: t.relation('items', { query: { orderBy: BY_POSITION } }),
    deliveries: t.relation('deliveries', { query: { orderBy: BY_POSITION } }),
    createdAt: t.expose('createdAt', { type: 'DateTime' }),
  }),
});

builder.prismaObject('ShoppingDelivery', {
  description: 'Delivery of an order (a parcel, or a pickup): the items it brings, where, when it is expected, received or not; its state is read from them.',
  fields: (t) => ({
    id: t.exposeID('id'),
    orderId: t.exposeID('orderId'),
    label: t.exposeString('label', { nullable: true }),
    trackingUrl: t.exposeString('trackingUrl', { nullable: true }),
    pickup: t.exposeBoolean('pickup'),
    windowFrom: t.expose('windowFrom', { type: 'DateTime', nullable: true, description: 'Expected from (to pick up: from when).' }),
    windowTo: t.expose('windowTo', { type: 'DateTime', nullable: true, description: 'Expected until (to pick up: until when; past without reception: late).' }),
    address: t.exposeString('address', { nullable: true }),
    lat: t.exposeFloat('lat', { nullable: true }),
    lon: t.exposeFloat('lon', { nullable: true }),
    receivedAt: t.expose('receivedAt', { type: 'DateTime', nullable: true }),
    position: t.exposeInt('position'),
    order: t.relation('order', { description: 'Its order.' }),
    items: t.relation('items', { description: 'Items of its order it brings.', query: { orderBy: BY_POSITION } }),
    archived: t.boolean({
      description: 'Its order is archived, by itself (an order without list) or by its list: read only.',
      select: { order: { select: { archivedAt: true, shoppingList: { select: { archivedAt: true } } } } },
      resolve: ({ order }) => order.archivedAt !== null || Boolean(order.shoppingList?.archivedAt),
    }),
  }),
});

/**
 * Fields of an order: its day required for a new one (`required`), or every field optional for a change of some of
 * them (omitted: unchanged).
 * @param {InputFields} t Field builder.
 * @param {R} required Whether its day and its items are required.
 * @returns {object} Fields.
 */
const orderFields = <R extends boolean>(t: InputFields, required: R) => ({
  storeId: t.id(),
  date: t.field({ type: 'Date', required }),
  number: t.string(),
  url: t.string(),
  projectId: t.id({ description: 'Project it is put in (none: none).' }),
  itemIds: t.idList({ required, description: 'Items of its list it orders (an order without list: none, its items added one by one).' }),
});

const OrderInput = builder.inputType('ShoppingOrderInput', { fields: (t) => orderFields(t, true) });

const OrderPatch = builder.inputType('ShoppingOrderPatch', {
  description: 'Changes of an order (omitted fields unchanged; a null optional field: none).',
  fields: (t) => orderFields(t, false),
});

/**
 * Fields of a delivery: whether it is picked up and its items required for a new one (`required`), or every field
 * optional for a change of some of them (omitted: unchanged).
 * @param {InputFields} t Field builder.
 * @param {R} required Whether `pickup` and `itemIds` are required.
 * @returns {object} Fields.
 */
const deliveryFields = <R extends boolean>(t: InputFields, required: R) => ({
  label: t.string(),
  trackingUrl: t.string(),
  pickup: t.boolean({ required }),
  windowFrom: t.field({ type: 'DateTime' }),
  windowTo: t.field({ type: 'DateTime' }),
  address: t.string(),
  lat: t.float(),
  lon: t.float(),
  itemIds: t.idList({ required }),
});

const DeliveryInput = builder.inputType('ShoppingDeliveryInput', { fields: (t) => deliveryFields(t, true) });

const DeliveryPatch = builder.inputType('ShoppingDeliveryPatch', {
  description: 'Changes of a delivery (omitted fields unchanged; a null optional field: none).',
  fields: (t) => deliveryFields(t, false),
});

/**
 * Instant of an input as the services read it (ISO text), none kept.
 * @param {Date | null | undefined} value Instant.
 * @returns {string | null | undefined} ISO text.
 */
const instant = (value: Date | null | undefined): string | null | undefined => (value ? value.toISOString() : value);

/**
 * Instants of a delivery input or patch as the services read them (ISO texts), omitted ones left out.
 * @param {{ windowFrom?: Date | null, windowTo?: Date | null }} input Input.
 * @returns {object} Instants given.
 */
const windowOf = (input: { windowFrom?: Date | null; windowTo?: Date | null }) => ({
  ...(input.windowFrom !== undefined && { windowFrom: instant(input.windowFrom) }),
  ...(input.windowTo !== undefined && { windowTo: instant(input.windowTo) }),
});

const PurchasePatch = builder.inputType('ShoppingPurchasePatch', {
  description: 'Changes of the purchase of an item bought (omitted fields unchanged; null: none, its own product).',
  fields: (t) => ({ quantity: t.float({ description: 'Quantity bought (received).' }), replacementId: t.id({ description: 'Product received instead of its own.' }) }),
});

const ReturnPatch = builder.inputType('ShoppingReturnPatch', {
  description: 'Return of an item bought, or changes of it (omitted fields unchanged; null: none).',
  fields: (t) => ({ quantity: t.float({ description: 'Quantity sent back (none: all of it).' }), refundEntryId: t.id({ description: 'Treasury entry of its refund.' }) }),
});

/** Position of an item of an order, kept to give it back when a change of its list is undone. */
const ItemPositionRef = builder.objectRef<orders.ItemPosition>('ShoppingItemPosition').implement({
  fields: (t) => ({ id: t.exposeID('id'), position: t.exposeInt('position') }),
});

const ItemPositionInput = builder.inputType('ShoppingItemPositionInput', {
  fields: (t) => ({ id: t.id({ required: true }), position: t.int({ required: true }) }),
});

/** What a change of the list of an order did: the order, and the positions its items had before. */
const OrderListChangeRef = builder.objectRef<{ orderId: string; positions: orders.ItemPosition[] }>('ShoppingOrderListChange').implement({
  fields: (t) => ({
    orderId: t.exposeID('orderId'),
    positions: t.field({ type: [ItemPositionRef], description: 'Positions its items had before (for an undo).', resolve: (change) => change.positions }),
  }),
});

builder.queryFields((t) => ({
  expectedDeliveries: t.prismaField({
    type: ['ShoppingDelivery'],
    description:
      'Deliveries and pickups whose period meets the days (as the agenda draws it: one bound alone lasts 30 minutes), of the orders not archived (by themselves or by their list) unless includeArchived; with receivedInPeriod, those received during the days too. Latest orders first, then in the order of their deliveries.',
    args: {
      from: t.arg({ type: 'Date', required: true }),
      to: t.arg({ type: 'Date', required: true }),
      includeArchived: t.arg.boolean({ defaultValue: false }),
      receivedInPeriod: t.arg.boolean({ defaultValue: false }),
    },
    resolve: (query, _root, { from, to, includeArchived, receivedInPeriod }) =>
      prisma.shoppingDelivery.findMany({
        ...query,
        where: expectedDeliveriesWhere({ from, to, includeArchived: Boolean(includeArchived), receivedInPeriod: Boolean(receivedInPeriod) }),
        orderBy: [{ order: { date: 'desc' } }, { order: { createdAt: 'desc' } }, BY_POSITION_ONLY],
      }),
  }),
  shoppingOrders: t.prismaField({
    type: ['ShoppingOrder'],
    description: 'Orders, latest first: all (the archived ones too: an order without list is archived on its own), or those of a list.',
    args: { shoppingListId: t.arg.id() },
    resolve: (query, _root, { shoppingListId }) => prisma.shoppingOrder.findMany({ ...query, where: shoppingListId ? { shoppingListId } : {}, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] }),
  }),
}));

builder.mutationFields((t) => ({
  createShoppingOrder: t.prismaField({
    type: 'ShoppingOrder',
    description: 'Places an order: of some items of a shopping list (shoppingListId), or of items of its own (none: added afterwards); gives it back as saved.',
    args: { shoppingListId: t.arg.id(), input: t.arg({ type: OrderInput, required: true }) },
    resolve: (query, _root, { shoppingListId, input }) =>
      reloaded(prisma.shoppingOrder, query, orders.createOrder(shoppingListId || null, { storeId: input.storeId || null, date: input.date, number: input.number ?? null, url: input.url ?? null, projectId: input.projectId || null, itemIds: input.itemIds })),
  }),
  updateShoppingOrder: t.prismaField({
    type: 'ShoppingOrder',
    description: 'Changes some fields of an order, checked as the whole order; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: OrderPatch, required: true }) },
    resolve: (query, _root, { id, input }) => {
      const changes = patchOf(input, ['storeId', 'number', 'url', 'projectId']);
      return reloaded(
        prisma.shoppingOrder,
        query,
        orders.updateOrder(id, { ...changes, ...(changes.storeId !== undefined && { storeId: changes.storeId || null }), ...(changes.projectId !== undefined && { projectId: changes.projectId || null }) }),
      );
    },
  }),
  setShoppingOrderList: t.field({
    type: OrderListChangeRef,
    description:
      'Attaches an order to a shopping list, moves it to another one, or detaches it (shoppingListId null): its items follow it (items of the new list, or its own ones), after the items there or at the positions given (an undo); gives the positions they had before.',
    args: { id: t.arg.id({ required: true }), shoppingListId: t.arg.id(), positions: t.arg({ type: [ItemPositionInput], description: 'Positions its items go back to (the undo of a change: the positions it gave).' }) },
    resolve: async (_root, { id, shoppingListId, positions }) => {
      const change = await orders.setOrderList(id, shoppingListId || null, positions ?? []);
      return { orderId: change.order.id, positions: change.positions };
    },
  }),
  deleteShoppingOrder: t.boolean({
    description: 'Deletes an order with its deliveries and its own items (the items of its list stay on it).',
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(orders.deleteOrder(id)),
  }),
  attachShoppingOrderEntry: t.prismaField({
    type: 'ShoppingOrder',
    description: 'Attaches an order to the treasury entry paying it (adding its split by person), or detaches it (entryId null); gives the order back as saved.',
    args: { id: t.arg.id({ required: true }), entryId: t.arg.id() },
    resolve: async (query, _root, { id, entryId }) => {
      await attachEntry({ orderId: id }, entryId || null);
      return reloaded(prisma.shoppingOrder, query, { id });
    },
  }),
  createShoppingDelivery: t.prismaField({
    type: 'ShoppingDelivery',
    description: 'Creates a delivery of an order, with some of its items; gives it back as saved.',
    args: { orderId: t.arg.id({ required: true }), input: t.arg({ type: DeliveryInput, required: true }) },
    resolve: (query, _root, { orderId, input }) =>
      reloaded(prisma.shoppingDelivery, query, orders.createDelivery(orderId, {
          label: input.label ?? null,
          trackingUrl: input.trackingUrl ?? null,
          pickup: input.pickup,
          windowFrom: instant(input.windowFrom) ?? null,
          windowTo: instant(input.windowTo) ?? null,
          address: input.address ?? null,
          lat: input.lat ?? null,
          lon: input.lon ?? null,
          itemIds: input.itemIds,
        })),
  }),
  updateShoppingDelivery: t.prismaField({
    type: 'ShoppingDelivery',
    description: 'Changes some fields of a delivery, checked as the whole delivery; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: DeliveryPatch, required: true }) },
    resolve: (query, _root, { id, input }) => {
      const { windowFrom: _from, windowTo: _to, ...changes } = patchOf(input, ['label', 'trackingUrl', 'windowFrom', 'windowTo', 'address', 'lat', 'lon']);
      return reloaded(prisma.shoppingDelivery, query, orders.updateDelivery(id, { ...changes, ...windowOf(input) }));
    },
  }),
  deleteShoppingDelivery: t.boolean({ args: { id: t.arg.id({ required: true }) }, resolve: (_root, { id }) => done(orders.deleteDelivery(id)) }),
  setShoppingItemMissing: t.boolean({
    description: 'Marks an item of a delivery « Manquant » (not brought: not bought, to buy again) or not; refused once bought (unticked first) or sent back.',
    args: { id: t.arg.id({ required: true }), missing: t.arg.boolean({ required: true }) },
    resolve: (_root, { id, missing }) => done(purchases.setItemMissing(id, missing)),
  }),
  updateShoppingPurchase: t.prismaField({
    type: 'ShoppingItem',
    description: 'Changes the purchase of an item bought: the quantity received, the product received instead of its own; its stock follows; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: PurchasePatch, required: true }) },
    resolve: (query, _root, { id, input }) => reloaded(prisma.shoppingItem, query, purchases.updatePurchase(id, patchOf(input, ['quantity', 'replacementId']))),
  }),
  setShoppingItemReturn: t.boolean({
    description: 'Sends an item bought back to the store (its quantity leaves the stock), or changes its return: the quantity sent back, the treasury entry of its refund.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: ReturnPatch, required: true }) },
    resolve: (_root, { id, input }) => done(purchases.setItemReturn(id, patchOf(input, ['quantity', 'refundEntryId']))),
  }),
  cancelShoppingItemReturn: t.boolean({
    description: 'Cancels the return of an item: what it took out of the stock goes back.',
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(purchases.cancelItemReturn(id)),
  }),
  setShoppingDeliveryReceived: t.idList({
    description: 'Marks a delivery received (its items ticked as bought, received as planned; those missing left out) or not; returns the items ticked now.',
    args: { id: t.arg.id({ required: true }), received: t.arg.boolean({ required: true }) },
    resolve: (_root, { id, received }) => orders.setDeliveryReceived(id, received),
  }),
}));
