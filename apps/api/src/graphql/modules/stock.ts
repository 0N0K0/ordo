import { parisToday } from '../../today';
import { done } from '../errors';
import { shoppingOrderLabel, STOCK_MOVEMENT_KINDS } from '@ordo/shared';
import { prisma } from '../../db';
import * as stock from '../../services/shopping/stock';
import { builder } from '../builder';
import { fromDecimal } from '../../services/core/decimal';
import { TreeItemPatch, treeItemObject } from '../label-inputs';
import { patchOf } from '../patch-input';
import { reloaded } from '../reload';
import { BY_POSITION } from '../../services/core/ordering';

const StockMovementKindEnum = builder.enumType('StockMovementKind', { values: STOCK_MOVEMENT_KINDS, description: 'Why a quantity of the stock changed.' });

treeItemObject('StockLocation', { description: 'Place things are kept (Frigo, Congélateur…), in a tree.' });

const StockLotRef = builder.prismaObject('StockLot', {
  description: 'Lot of a product in the stock, at a place: a quantity and its date.',
  fields: (t) => ({
    id: t.exposeID('id'),
    productId: t.exposeID('productId'),
    locationId: t.exposeID('locationId', { nullable: true }),
    quantity: t.float({ resolve: (lot) => fromDecimal(lot.quantity) }),
    expiresAt: t.expose('expiresAt', { type: 'Date', nullable: true }),
    createdAt: t.expose('createdAt', { type: 'DateTime' }),
    product: t.relation('product', { description: 'Its product.' }),
  }),
});

/** Line of the stock: a product at a place, with its lots there. */
const StockLineRef = builder.objectRef<stock.StockLine>('StockLine').implement({
  description: 'Stock of a product at a place (none: without place): its lots there (none: a product followed in stock, at its default place, that has none left); its quantity is that of its lots.',
  fields: (t) => ({
    id: t.id({ description: 'Its product and its place.', resolve: (line) => stock.stockLineKey(line) }),
    productId: t.exposeID('productId'),
    locationId: t.exposeID('locationId', { nullable: true }),
    quantity: t.float({ description: 'Quantity of its lots.', resolve: (line) => stock.lotsQuantity(line.lots) }),
    lots: t.field({ type: [StockLotRef], description: 'Its lots, those that expire first first.', resolve: (line) => line.lots }),
  }),
});

builder.prismaObject('StockMovement', {
  description: 'Change of a quantity of the stock, signed, with where it comes from.',
  fields: (t) => ({
    id: t.exposeID('id'),
    productId: t.exposeID('productId'),
    productLabel: t.string({ select: { product: { select: { label: true } } }, resolve: (movement) => movement.product.label }),
    unit: t.string({ nullable: true, description: 'Label of the unit of its product (none: no unit).', select: { product: { select: { unit: { select: { label: true } } } } }, resolve: (movement) => movement.product.unit?.label ?? null }),
    locationId: t.exposeID('locationId', { nullable: true, description: 'Place it was made at.' }),
    lotId: t.exposeID('lotId', { nullable: true }),
    kind: t.expose('kind', { type: StockMovementKindEnum }),
    quantity: t.float({ resolve: (movement) => fromDecimal(movement.quantity) }),
    date: t.expose('date', { type: 'DateTime' }),
    note: t.exposeString('note', { nullable: true }),
    source: t.string({
      nullable: true,
      description: 'What it comes from: the shopping list (or the order without list), the list, the checklist.',
      select: {
        shoppingItem: { select: { shoppingList: { select: { label: true } }, order: { select: { number: true, date: true, store: { select: { label: true } } } } } },
        list: { select: { label: true } },
        checklistItem: { select: { label: true } },
      },
      resolve: (movement) =>
        movement.shoppingItem
          ? movement.shoppingItem.shoppingList
            ? `Liste d’achats « ${movement.shoppingItem.shoppingList.label} »`
            : shoppingOrderLabel({ store: movement.shoppingItem.order?.store?.label, number: movement.shoppingItem.order?.number, date: movement.shoppingItem.order?.date })
          : movement.list
            ? `Liste « ${movement.list.label} »`
            : movement.checklistItem
              ? 'Liste à cocher'
              : null,
    }),
    shoppingListId: t.id({ nullable: true, select: { shoppingItem: { select: { shoppingListId: true } } }, resolve: (movement) => movement.shoppingItem?.shoppingListId ?? null }),
    listId: t.exposeID('listId', { nullable: true }),
  }),
});

/** Quantity in stock of a product. */
const ProductStockRef = builder.objectRef<{ productId: string; quantity: number; history: boolean }>('ProductStock').implement({
  description: 'Stock of a product that has some: its quantity (its lots at every place), and whether it has a history.',
  fields: (t) => ({ productId: t.exposeID('productId'), quantity: t.exposeFloat('quantity'), history: t.exposeBoolean('history', { description: 'Has movements of stock (lost with it).' }) }),
});

const LocationInput = builder.inputType('StockLocationInput', { fields: (t) => ({ label: t.string({ required: true }), color: t.string(), parentId: t.id() }) });
const AddInput = builder.inputType('StockAddInput', {
  fields: (t) => ({
    productId: t.id({ required: true }),
    locationId: t.id(),
    quantity: t.float({ description: 'Quantity of the lot (none: the product only followed in stock).' }),
    expiresAt: t.field({ type: 'Date', description: 'Date of the lot.' }),
  }),
});
const MoveInput = builder.inputType('StockMoveInput', {
  fields: (t) => ({
    productId: t.id({ required: true }),
    locationId: t.id({ description: 'Place of its stock (none: without place).' }),
    kind: t.field({ type: StockMovementKindEnum, required: true }),
    quantity: t.float({ required: true }),
    lotId: t.id(),
    expiresAt: t.field({ type: 'Date' }),
    note: t.string(),
  }),
});
const LotPatch = builder.inputType('StockLotPatch', {
  description: 'Changes of a lot (omitted fields unchanged; a null place: without place; a null date: none).',
  fields: (t) => ({ locationId: t.id(), expiresAt: t.field({ type: 'Date' }) }),
});
export const ProductStockPatch = builder.inputType('ProductStockPatch', {
  description: 'Changes of the stock settings of a product (omitted fields unchanged; a null place: none).',
  fields: (t) => ({ stockTracked: t.boolean(), consumable: t.boolean(), autoStock: t.boolean(), stockLocationId: t.id() }),
});

/**
 * Stock settings given by a patch as the service reads them: omitted unchanged, a null place none.
 * @param {typeof ProductStockPatch.$inferInput} input Patch.
 * @returns {Partial<import('@ordo/shared').ProductStockInput>} Settings given.
 */
export const productStockPatch = (input: typeof ProductStockPatch.$inferInput) => {
  const changes = patchOf(input, ['stockLocationId']);
  return { ...changes, ...(changes.stockLocationId !== undefined && { stockLocationId: changes.stockLocationId || null }) };
};
const PurchaseInput = builder.inputType('StockPurchaseInput', {
  fields: (t) => ({ shoppingItemId: t.id({ required: true }), quantity: t.float({ required: true }), locationId: t.id(), expiresAt: t.field({ type: 'Date' }) }),
});
builder.queryFields((t) => ({
  stockLocations: t.prismaField({
    type: ['StockLocation'],
    resolve: (query) => prisma.stockLocation.findMany({ ...query, orderBy: BY_POSITION }),
  }),
  expiringLots: t.prismaField({
    type: [StockLotRef],
    description: `Lots expired or expiring within some days (today in Paris included, up to ${stock.EXPIRING_DAYS_MAX}): with a date and a quantity, of a product not archived; by date, then the oldest.`,
    args: { days: t.arg.int({ required: true }) },
    resolve: (query, _root, { days }) => prisma.stockLot.findMany({ ...query, where: stock.expiringLotsWhere(days, parisToday()), orderBy: stock.LOTS_ORDER }),
  }),
  stockLines: t.field({
    type: [StockLineRef],
    description: 'Lines of the stock: each product at each place it has lots at, and each product followed in stock without lots at its default place; in the order of the products.',
    resolve: () => stock.stockLines(),
  }),
  stockMovements: t.prismaField({
    type: ['StockMovement'],
    description: 'Movements of the stock, latest first: all, or those of a product (at every place).',
    args: { productId: t.arg.id() },
    resolve: (query, _root, { productId }) => prisma.stockMovement.findMany({ ...query, where: productId ? { productId } : {}, orderBy: { date: 'desc' }, take: 2000 }),
  }),
  productStock: t.field({
    type: [ProductStockRef],
    description: 'Stock of the products that have some: quantities (for the shopping lists) and history.',
    resolve: () => stock.stockByProduct(),
  }),
}));

builder.mutationFields((t) => ({
  createStockLocation: t.prismaField({
    type: 'StockLocation',
    description: 'Creates a place of the stock; gives it back as saved.',
    args: { input: t.arg({ type: LocationInput, required: true }) },
    resolve: (query, _root, { input }) => reloaded(prisma.stockLocation, query, stock.createLocation({ label: input.label, color: input.color ?? null, parentId: input.parentId || null })),
  }),
  updateStockLocation: t.prismaField({
    type: 'StockLocation',
    description: 'Changes some fields of a place, checked as the whole place; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: TreeItemPatch, required: true }) },
    resolve: (query, _root, { id, input }) => {
      const changes = patchOf(input, ['color', 'parentId']);
      return reloaded(prisma.stockLocation, query, stock.updateLocation(id, { ...changes, ...(changes.parentId !== undefined && { parentId: changes.parentId || null }) }));
    },
  }),
  moveStockLocation: t.boolean({
    args: { id: t.arg.id({ required: true }), parentId: t.arg.id(), index: t.arg.int() },
    resolve: (_root, { id, parentId, index }) => done(stock.moveLocation(id, parentId || null, index)),
  }),
  deleteStockLocation: t.boolean({ args: { id: t.arg.id({ required: true }) }, resolve: (_root, { id }) => done(stock.deleteLocation(id)) }),
  addToStock: t.prismaField({
    type: 'StockLot',
    nullable: true,
    description:
      'Puts a lot in the stock: a product at a place (followed in stock from now on), with its quantity and its date; gives the lot the quantity went into as saved (none without quantity or at 0: the product only followed).',
    args: { input: t.arg({ type: AddInput, required: true }) },
    resolve: async (query, _root, { input }) => {
      const lot = await stock.addToStock({ productId: input.productId, locationId: input.locationId || null, quantity: input.quantity ?? null, expiresAt: input.expiresAt ?? null });
      return lot && reloaded(prisma.stockLot, query, lot);
    },
  }),
  updateStockLot: t.prismaField({
    type: 'StockLot',
    description: 'Changes some fields of a lot (its place, its date), checked as the whole lot; gives it back as saved.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: LotPatch, required: true }) },
    resolve: (query, _root, { id, input }) => {
      const changes = patchOf(input, ['locationId', 'expiresAt']);
      return reloaded(prisma.stockLot, query, stock.updateLot(id, { ...changes, ...(changes.locationId !== undefined && { locationId: changes.locationId || null }) }));
    },
  }),
  setStockLotQuantity: t.float({
    description: 'Sets the quantity of a lot (corrected by hand): the difference with its quantity now is written as a correction; returns it (signed).',
    args: { id: t.arg.id({ required: true }), quantity: t.arg.float({ required: true }) },
    resolve: (_root, { id, quantity }) => stock.setLotQuantity(id, quantity),
  }),
  deleteStockLot: t.boolean({
    description: 'Takes a lot out of the stock: deleted with its history (the product stays followed in stock).',
    args: { id: t.arg.id({ required: true }) },
    resolve: (_root, { id }) => done(stock.deleteLot(id)),
  }),
  moveStock: t.prismaField({
    type: 'ShoppingProduct',
    description: 'Quantity in or out of the stock of a product at a place by hand; gives the product back as saved (its stock).',
    args: { input: t.arg({ type: MoveInput, required: true }) },
    resolve: async (query, _root, { input }) => {
      await stock.moveStock({
        productId: input.productId,
        locationId: input.locationId || null,
        kind: input.kind as 'PURCHASE' | 'CONSUMPTION' | 'LOSS' | 'CORRECTION',
        quantity: input.quantity,
        lotId: input.lotId || null,
        expiresAt: input.expiresAt ?? null,
        note: input.note ?? null,
      });
      return reloaded(prisma.shoppingProduct, query, { id: input.productId });
    },
  }),
  setProductStock: t.boolean({
    description: 'Changes some stock settings of a product, checked as all of them.',
    args: { id: t.arg.id({ required: true }), input: t.arg({ type: ProductStockPatch, required: true }) },
    resolve: (_root, { id, input }) => done(stock.setProductStock(id, productStockPatch(input))),
  }),
  addStockPurchase: t.prismaField({
    type: 'StockLot',
    description: 'Adds an item bought on a shopping list to the stock; gives the lot it went into as saved.',
    args: { input: t.arg({ type: PurchaseInput, required: true }) },
    resolve: (query, _root, { input }) =>
      reloaded(prisma.stockLot, query, stock.addPurchase({ shoppingItemId: input.shoppingItemId, quantity: input.quantity, locationId: input.locationId || null, expiresAt: input.expiresAt ?? null })),
  }),
}));
