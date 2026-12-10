import {
  formatOptionalDay,
  mapById,
  type NewStockItemInput,
  newStockItemSchema,
  parseOptionalDay,
  productKey,
  type ProductStockInput,
  productStockSchema,
  roundQuantity,
  newSheetMultiplierSchema,
  type ShoppingDeliveryInput,
  shoppingDeliverySchema,
  type ShoppingOrderInput,
  shoppingOrderSchema,
  type StockCountInput,
  stockCountSchema,
  type StockItemInput,
  stockItemSchema,
  type StockLocationInput,
  stockLocationSchema,
  type StockMoveInput,
  stockMoveSchema,
  type StockPurchaseInput,
  stockPurchaseSchema,
  subtreeOf,
  sumOf,
} from '@ordo/shared';
import { treeListService, type TreeListRows } from '../core/trees';
import { prisma } from '../../db';
import { Prisma, type ShoppingDelivery, type StockCount, type StockItem, type StockLocation, type StockMovementKind } from '../../generated/prisma/client';
import { peopleData, peopleIds, assertPeople, withPeople } from './people';
import { clientError, fieldError, notFound, orNotFound, parseInput } from '../../graphql/errors';
import { BY_POSITION, nextPositionIn } from '../core/ordering';
import { assertExists, deleteOrNotFound, findOrNotFound } from '../core/lookup';
import { assertNoneArchived, assertNotArchived, assertActive, findActive, refuseArchived } from '../core/archive';
import { assertActiveRefs } from './refs';
import { connectIds } from '../core/relations';
import { fromDecimal, toDecimal } from '../core/decimal';
import { checkedPatch, givenColumns, patchGives } from '../core/patch';

type Tx = Prisma.TransactionClient;

/**
 * Quantity of an item: the sum of its lots.
 * @param {{ quantity: Prisma.Decimal }[]} lots Lots of the item.
 * @returns {number} Quantity, rounded to the thousandth.
 */
export function lotsQuantity(lots: { quantity: Prisma.Decimal }[]): number {
  return roundQuantity(sumOf(lots, (lot) => fromDecimal(lot.quantity)));
}

// Places ---------------------------------------------------------------------------------------------------------

/** Writes of the places of the stock. */
export const STOCK_LOCATION_ROWS: TreeListRows<StockLocation> = {
  insertOne: (data) => prisma.stockLocation.create({ data: data as Prisma.StockLocationUncheckedCreateInput }),
  writeOne: (id, data) => prisma.stockLocation.update({ where: { id }, data }),
  liftChildren: (id, parentId) => prisma.stockLocation.updateMany({ where: { parentId: id }, data: { parentId } }),
  removeOne: (id) => prisma.stockLocation.delete({ where: { id } }),
};

/** Places of the stock, in a tree; a deleted one's sub-places go up a level, its items are left without place. */
const locations = treeListService<StockLocation, StockLocationInput>(
  'stockLocation',
  STOCK_LOCATION_ROWS,
  { notFound: 'Emplacement', missingParent: 'Emplacement parent' },
  {
    parse: (input) => parseInput(stockLocationSchema, input),
    moveInput: (place, parentId) => ({ label: place.label, color: place.color, parentId }),
  },
);

/**
 * Creates a place, last among its siblings.
 * @param {StockLocationInput} input Place.
 * @returns {Promise<StockLocation>} Place.
 */
export function createLocation(input: StockLocationInput): Promise<StockLocation> {
  return locations.create(input);
}

/**
 * Changes some fields of a place (`undefined`: unchanged), checked as the whole place: its name, color or parent
 * (under another parent, it goes last).
 * @param {string} id Place.
 * @param {Partial<StockLocationInput>} changes Fields given.
 * @returns {Promise<StockLocation>} Place.
 */
export function updateLocation(id: string, changes: Partial<StockLocationInput>): Promise<StockLocation> {
  return locations.update(id, changes);
}

/**
 * Moves a place under another (or to the top) and among its siblings.
 * @param {string} id Place.
 * @param {string | null} parentId New parent.
 * @param {number | null} [index] Index among its siblings; last when omitted. Optional.
 * @returns {Promise<void>}
 */
export function moveLocation(id: string, parentId: string | null, index?: number | null): Promise<void> {
  return locations.move(id, parentId, index);
}

/**
 * Deletes a place: its sub-places go up a level, its items are left without place.
 * @param {string} id Place.
 * @returns {Promise<void>}
 */
export function deleteLocation(id: string): Promise<void> {
  return locations.remove(id);
}

// Items ----------------------------------------------------------------------------------------------------------

/**
 * Checks what an item refers to: its reference, category, place and people.
 * @param {StockItemInput} data Item.
 * @param {StockItem | null} [current] Item changed (its archived settings items stay valid). Optional. Default = a new one.
 * @returns {Promise<void>}
 */
async function assertItemRefs(data: StockItemInput, current?: StockItem | null): Promise<void> {
  await assertExists(prisma.shoppingProduct, data.productId, 'Produit');
  await assertExists(prisma.shoppingCategory, data.categoryId, 'Catégorie');
  await assertExists(prisma.stockLocation, data.locationId, 'Emplacement');
  await assertActiveRefs({ productId: data.productId, categoryId: data.categoryId, locationId: data.locationId, unitId: data.unitId || null }, current);
  await assertPeople(data);
}

/**
 * Row fields of an item (people apart).
 * @param {StockItemInput} data Item.
 * @returns {object} Fields.
 */
const itemFields = (data: StockItemInput) => ({
  productId: data.productId,
  label: data.label,
  categoryId: data.categoryId,
  unitId: data.unitId || null,
  locationId: data.locationId,
  note: data.note?.trim() || null,
  perishable: data.perishable,
});

/**
 * Loads an item that can be changed: NOT_FOUND, or BAD_USER_INPUT when it is archived (read only).
 * @param {string} id Item.
 * @returns {Promise<StockItem>} Item.
 */
function findOpenItem(id: string): Promise<StockItem> {
  return findActive(prisma.stockItem, id, 'Article');
}

/**
 * Creates an item of the stock, with what it starts with (counted).
 * @param {NewStockItemInput} input Item.
 * @returns {Promise<StockItem>} Item.
 */
export async function createStockItem(input: NewStockItemInput): Promise<StockItem> {
  const data = parseInput(newStockItemSchema, input);
  await assertItemRefs(data);
  const position = await nextPositionIn('stockItem');
  return prisma.$transaction(async (tx) => {
    const item = await tx.stockItem.create({ data: { ...itemFields(data), position, ...peopleData(data, 'connect') } });
    if (data.quantity) await addIn(tx, item, data.quantity, data.perishable ? data.expiresAt : null, null, { kind: 'COUNT', note: 'Quantité de départ' });
    return item;
  });
}

/**
 * Changes some fields of an item of the stock (`undefined`: unchanged; its quantities stay as they are), checked as the
 * whole item; only what the fields given refer to is checked again (its reference, category, place, unit, people), and
 * only those fields are written.
 * @param {string} id Item.
 * @param {Partial<StockItemInput>} changes Fields given.
 * @returns {Promise<StockItem>} Item.
 */
export async function updateStockItem(id: string, changes: Partial<StockItemInput>): Promise<StockItem> {
  const current = await orNotFound(prisma.stockItem.findUnique({ where: { id }, include: withPeople }), 'Article');
  refuseArchived(current);
  const stored = {
    productId: current.productId,
    label: current.label,
    categoryId: current.categoryId,
    unitId: current.unitId,
    locationId: current.locationId,
    note: current.note,
    perishable: current.perishable,
    ...peopleIds(current),
  };
  const { values } = checkedPatch(stockItemSchema, stored, changes);
  /**
   * Value of a field when the patch gives it (else null: nothing to check).
   * @param {keyof StockItemInput} field Field.
   * @param {string | null} value Value once patched.
   * @returns {string | null} Value to check.
   */
  const given = (field: keyof StockItemInput, value: string | null) => (patchGives(changes, [field]) ? value : null);
  const refs = { productId: given('productId', values.productId), categoryId: given('categoryId', values.categoryId), locationId: given('locationId', values.locationId) };
  await assertExists(prisma.shoppingProduct, refs.productId, 'Produit');
  await assertExists(prisma.shoppingCategory, refs.categoryId, 'Catégorie');
  await assertExists(prisma.stockLocation, refs.locationId, 'Emplacement');
  await assertActiveRefs({ ...refs, unitId: given('unitId', values.unitId || null) }, current);
  if (patchGives(changes, ['memberIds', 'relationIds'])) await assertPeople(values);
  return prisma.stockItem.update({
    where: { id },
    data: { ...givenColumns(itemFields(values), changes), ...(patchGives(changes, ['memberIds', 'relationIds']) && peopleData(values, 'set')) },
  });
}

/**
 * Deletes an item of the stock, its lots and its history.
 * @param {string} id Item.
 * @returns {Promise<void>}
 */
export async function deleteStockItem(id: string): Promise<void> {
  await deleteOrNotFound(prisma.stockItem.deleteMany({ where: { id } }), 'Article');
}

// Quantities -------------------------------------------------------------------------------------------------------

/** Where a movement comes from. */
interface MoveSource {
  kind: StockMovementKind;
  note?: string | null;
  shoppingItemId?: string | null;
  /** Added by hand from an item of a shopping list (kept when it is unticked). */
  manual?: boolean;
  sheetId?: string | null;
  checklistItemId?: string | null;
  countId?: string | null;
}

/**
 * Puts a quantity in an item: into a lot given, else into the lot of the same date (a perishable item), else into its
 * single lot (one that is not), else a new lot.
 * @param {Tx} tx Transaction.
 * @param {StockItem} item Item.
 * @param {number} quantity Positive.
 * @param {string | null} expiresAt Date of the lot (perishable).
 * @param {string | null} lotId Lot given.
 * @param {MoveSource | null} source Movement; none written when null (a take-back).
 * @returns {Promise<void>}
 */
async function addIn(tx: Tx, item: StockItem, quantity: number, expiresAt: string | null, lotId: string | null, source: MoveSource | null): Promise<void> {
  const date = item.perishable ? parseOptionalDay(expiresAt) : null;
  const lot = lotId
    ? await orNotFound(tx.stockLot.findFirst({ where: { id: lotId, itemId: item.id } }), 'Lot')
    : await tx.stockLot.findFirst({ where: { itemId: item.id, ...(item.perishable ? { expiresAt: date } : {}) }, orderBy: { createdAt: 'asc' } });
  const target = lot
    ? await tx.stockLot.update({ where: { id: lot.id }, data: { quantity: toDecimal(roundQuantity(fromDecimal(lot.quantity) + quantity)) } })
    : await tx.stockLot.create({ data: { itemId: item.id, quantity: toDecimal(roundQuantity(quantity)), expiresAt: date } });
  if (source) await tx.stockMovement.create({ data: { ...source, itemId: item.id, lotId: target.id, lotExpiresAt: target.expiresAt, quantity: toDecimal(roundQuantity(quantity)) } });
}

/**
 * Takes a quantity out of an item: from a lot given, else from the lots that expire first (those without date last);
 * empty lots are removed. Takes what there is.
 * @param {Tx} tx Transaction.
 * @param {string} itemId Item.
 * @param {number} quantity Positive.
 * @param {string | null} lotId Lot given.
 * @param {MoveSource | null} source Movement; none written when null (a take-back).
 * @returns {Promise<number>} Quantity taken.
 */
async function takeOut(tx: Tx, itemId: string, quantity: number, lotId: string | null, source: MoveSource | null): Promise<number> {
  const lots = await tx.stockLot.findMany({ where: { itemId, ...(lotId ? { id: lotId } : {}) }, orderBy: [{ expiresAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }] });
  if (lotId && !lots.length) throw notFound('Lot');
  let left = quantity;
  for (const lot of lots) {
    if (left <= 0) break;
    const available = fromDecimal(lot.quantity);
    const taken = roundQuantity(Math.min(available, left));
    if (taken <= 0) continue;
    left = roundQuantity(left - taken);
    if (roundQuantity(available - taken) <= 0) await tx.stockLot.delete({ where: { id: lot.id } });
    else await tx.stockLot.update({ where: { id: lot.id }, data: { quantity: toDecimal(roundQuantity(available - taken)) } });
    if (source) await tx.stockMovement.create({ data: { ...source, itemId, lotId: roundQuantity(available - taken) <= 0 ? null : lot.id, lotExpiresAt: lot.expiresAt, quantity: toDecimal(-taken) } });
  }
  return roundQuantity(quantity - left);
}

/**
 * Quantity in or out of an item by hand: bought, used up, lost, corrected.
 * @param {StockMoveInput} input Movement.
 * @returns {Promise<number>} Quantity moved (signed).
 */
export async function moveStock(input: StockMoveInput): Promise<number> {
  const data = parseInput(stockMoveSchema, input);
  const item = await findOpenItem(data.itemId);
  const source: MoveSource = { kind: data.kind, note: data.note };
  return prisma.$transaction(async (tx) => {
    if (data.quantity > 0 && (data.kind === 'PURCHASE' || data.kind === 'CORRECTION')) {
      await addIn(tx, item, data.quantity, data.expiresAt, data.lotId, source);
      return data.quantity;
    }
    const taken = await takeOut(tx, item.id, Math.abs(data.quantity), data.lotId, source);
    if (!taken) throw clientError('BAD_USER_INPUT', 'Il n’y en a plus en stock.');
    return -taken;
  });
}

/**
 * Changes the date of a lot.
 * @param {string} id Lot.
 * @param {string | null} expiresAt Date.
 * @returns {Promise<void>}
 */
export async function setLotExpiry(id: string, expiresAt: string | null): Promise<void> {
  const lot = await orNotFound(prisma.stockLot.findUnique({ where: { id }, select: { itemId: true } }), 'Lot');
  await assertNotArchived('STOCK_ITEM', lot.itemId);
  const date = parseOptionalDay(expiresAt);
  // Its movements keep its date: once it is gone, what they took goes back to a lot of this date.
  await prisma.$transaction([prisma.stockLot.update({ where: { id }, data: { expiresAt: date } }), prisma.stockMovement.updateMany({ where: { lotId: id }, data: { lotExpiresAt: date } })]);
}

/** Message of the error refusing an inventory that counts an item out of the place counted. */
const COUNT_OUT_OF_PLACE = 'Un article compté n’est pas dans cet emplacement (ni dans l’un de ses sous-emplacements).';

/**
 * Records an inventory: each item counted is set to its count (the difference in, or out of the lots that expire
 * first), noted as counted. Of a place, every item counted must be in it or in one of its sub-places.
 * @param {StockCountInput} input Counts.
 * @returns {Promise<StockCount>} Inventory.
 */
export async function recordCount(input: StockCountInput): Promise<StockCount> {
  const data = parseInput(stockCountSchema, input);
  await assertActive(prisma.stockLocation, data.locationId, 'Emplacement', { field: 'locationId' });
  const items = await prisma.stockItem.findMany({ where: { id: { in: data.lines.map((line) => line.itemId) } }, include: { lots: true } });
  if (items.length !== new Set(data.lines.map((line) => line.itemId)).size) throw notFound('Article');
  await assertNoneArchived(
    'STOCK_ITEM',
    items.map((item) => item.id),
  );
  // A place counted: its items only, those of its sub-places included.
  if (data.locationId) {
    const places = subtreeOf(await prisma.stockLocation.findMany({ select: { id: true, parentId: true } }), data.locationId);
    if (items.some((item) => !item.locationId || !places.has(item.locationId))) throw fieldError('lines', COUNT_OUT_OF_PLACE);
  }
  const byId = mapById(items);
  return prisma.$transaction(async (tx) => {
    const count = await tx.stockCount.create({ data: { locationId: data.locationId, note: data.note } });
    for (const line of data.lines) {
      const item = byId.get(line.itemId)!;
      const current = lotsQuantity(item.lots);
      const difference = roundQuantity(line.counted - current);
      const source: MoveSource = { kind: 'COUNT', countId: count.id };
      // More than expected: into the latest lot (a new one without date when there is none).
      if (difference > 0) {
        const latest = [...item.lots].sort((a, b) => (b.expiresAt?.getTime() ?? Infinity) - (a.expiresAt?.getTime() ?? Infinity))[0];
        await addIn(tx, item, difference, formatOptionalDay(latest?.expiresAt ?? null), latest?.id ?? null, source);
      } else if (difference < 0) await takeOut(tx, item.id, -difference, null, source);
    }
    return count;
  });
}

// References -------------------------------------------------------------------------------------------------------

/**
 * Changes some stock settings of a reference (`undefined`: unchanged), checked as all of them: followed in stock, used
 * up, added by itself once bought (never when it is not followed), and where; only the settings given are written
 * (« added by itself » with « followed »), its place checked only when given.
 * @param {string} id Reference.
 * @param {Partial<ProductStockInput>} changes Settings given.
 * @returns {Promise<void>}
 */
export async function setProductStock(id: string, changes: Partial<ProductStockInput>): Promise<void> {
  const product = await orNotFound(
    prisma.shoppingProduct.findUnique({
      where: { id },
      select: { id: true, stockTracked: true, consumable: true, autoStock: true, stockLocationId: true, archivedAt: true, baseList: { select: { archivedAt: true } } },
    }),
    'Produit',
  );
  refuseArchived(product);
  // A product of an archived base list is read only with it.
  refuseArchived(product.baseList);
  const stored = { stockTracked: product.stockTracked, consumable: product.consumable, autoStock: product.autoStock, stockLocationId: product.stockLocationId };
  const { values } = checkedPatch(productStockSchema, stored, changes);
  if (patchGives(changes, ['stockLocationId'])) await assertActive(prisma.stockLocation, values.stockLocationId, 'Emplacement', { keep: product.stockLocationId, field: 'stockLocationId' });
  await prisma.shoppingProduct.update({ where: { id }, data: givenColumns({ ...values, autoStock: values.stockTracked && values.autoStock }, changes, [['stockTracked', 'autoStock']]) });
}

/**
 * Item of the stock a reference (or a label and unit) goes to: the one at the place asked, else the first one, else a
 * new one made of it (the archived ones are left as they are).
 * @param {Tx} tx Transaction.
 * @param {{ productId: string | null, label: string, unitId: string | null, categoryId: string | null, perishable: boolean, memberIds: string[], relationIds: string[] }} source What is stored.
 * @param {string | null} locationId Place asked.
 * @returns {Promise<StockItem>} Item.
 */
async function itemFor(
  tx: Tx,
  source: { productId: string | null; label: string; unitId: string | null; categoryId: string | null; perishable: boolean; memberIds: string[]; relationIds: string[] },
  locationId: string | null,
): Promise<StockItem> {
  const same = source.productId
    ? await tx.stockItem.findMany({ where: { productId: source.productId, archivedAt: null }, orderBy: BY_POSITION })
    : (await tx.stockItem.findMany({ where: { productId: null, archivedAt: null }, orderBy: BY_POSITION })).filter((item) => productKey(item) === productKey(source));
  const found = same.find((item) => item.locationId === locationId) ?? (locationId ? undefined : same[0]);
  if (found) return found;
  return tx.stockItem.create({
    data: {
      productId: source.productId,
      label: source.label,
      unitId: source.unitId,
      categoryId: source.categoryId,
      locationId,
      perishable: source.perishable,
      position: await nextPositionIn('stockItem', {}, tx),
      members: { connect: connectIds(source.memberIds) },
      relations: { connect: connectIds(source.relationIds) },
    },
  });
}

/**
 * Adds what was bought (an item of a shopping list) to the stock: its quantity, at a place, until a date. Refused for
 * an item of an archived list (read only).
 * @param {StockPurchaseInput} input Purchase.
 * @returns {Promise<void>}
 */
export async function addPurchase(input: StockPurchaseInput): Promise<void> {
  const data = parseInput(stockPurchaseSchema, input);
  const bought = await orNotFound(prisma.shoppingItem.findUnique({ where: { id: data.shoppingItemId }, select: { list: { select: { archivedAt: true } } } }), 'Élément');
  refuseArchived(bought.list);
  await assertActive(prisma.stockLocation, data.locationId, 'Emplacement', { field: 'locationId' });
  await prisma.$transaction((tx) => storePurchase(tx, data.shoppingItemId, data.quantity, data.locationId, data.expiresAt, true));
}

/**
 * Puts an item of a shopping list in the stock.
 * @param {Tx} tx Transaction.
 * @param {string} shoppingItemId Item of the list.
 * @param {number} quantity Quantity.
 * @param {string | null} locationId Place.
 * @param {string | null} expiresAt Date.
 * @param {boolean} manual Added by hand (« Ajouter au stock »): kept when the item is unticked.
 * @returns {Promise<void>}
 */
async function storePurchase(tx: Tx, shoppingItemId: string, quantity: number, locationId: string | null, expiresAt: string | null, manual: boolean): Promise<void> {
  const bought = await orNotFound(tx.shoppingItem.findUnique({ where: { id: shoppingItemId }, include: { members: { select: { id: true } }, relations: { select: { id: true } } } }), 'Élément');
  const item = await itemFor(
    tx,
    {
      productId: bought.productId,
      label: bought.label,
      unitId: bought.unitId,
      categoryId: bought.categoryId,
      perishable: bought.perishable,
      ...peopleIds(bought),
    },
    locationId,
  );
  await addIn(tx, item, quantity, expiresAt ?? formatOptionalDay(bought.expiresAt), null, { kind: 'PURCHASE', shoppingItemId, manual });
}

/**
 * Once an item of a shopping list is ticked as bought: a reference followed in stock that goes there by itself is
 * added (its quantity, at its place, until its date); unticked, what it put in the stock is taken back.
 * @param {Tx} tx Transaction.
 * @param {string} shoppingItemId Item of the list.
 * @param {boolean} purchased Ticked or not.
 * @returns {Promise<void>}
 */
export async function syncPurchaseStock(tx: Tx, shoppingItemId: string, purchased: boolean): Promise<void> {
  if (!purchased) {
    await takeBack(tx, { shoppingItemId, manual: false });
    return;
  }
  const bought = await tx.shoppingItem.findUnique({ where: { id: shoppingItemId }, include: { product: true } });
  if (!bought?.product?.stockTracked || !bought.product.autoStock) return;
  if (await tx.stockMovement.count({ where: { shoppingItemId } })) return;
  await storePurchase(tx, shoppingItemId, (fromDecimal(bought.quantity) ?? 0) || 1, bought.product.stockLocationId, null, false);
}

/**
 * Sets the date of a product to the one of its last purchase: the latest date among its items bought on the list of
 * its last purchase (the same product may be there several times, with other dates).
 * @param {Prisma.TransactionClient} tx Transaction.
 * @param {string} productId Product.
 * @returns {Promise<void>}
 */
export async function syncExpiry(tx: Prisma.TransactionClient, productId: string): Promise<void> {
  const last = await tx.shoppingItem.findFirst({ where: { productId, purchasedAt: { not: null } }, orderBy: { purchasedAt: 'desc' }, select: { listId: true } });
  const { _max } = last ? await tx.shoppingItem.aggregate({ where: { productId, listId: last.listId, purchasedAt: { not: null } }, _max: { expiresAt: true } }) : { _max: { expiresAt: null } };
  await tx.shoppingProduct.update({ where: { id: productId }, data: { expiresAt: _max.expiresAt } });
}

/**
 * What buying an item does (ticked on its list, or its delivery received), the same everywhere: a reference followed
 * in stock that goes there by itself is added (taken back when unticked); its product is no longer missing and keeps
 * the date and the price (missing again when unticked), its date that of its last purchase.
 * @param {Tx} tx Transaction.
 * @param {{ id: string, productId: string | null, unitPrice: Prisma.Decimal | null }} item Item of a shopping list.
 * @param {boolean} purchased Bought or not.
 * @param {Date} now Moment of the purchase.
 * @returns {Promise<void>}
 */
export async function purchaseEffects(tx: Tx, item: { id: string; productId: string | null; unitPrice: Prisma.Decimal | null }, purchased: boolean, now: Date): Promise<void> {
  await syncPurchaseStock(tx, item.id, purchased);
  if (!item.productId) return;
  await tx.shoppingProduct.update({
    where: { id: item.productId },
    data: purchased ? { missing: false, lastPurchasedAt: now, ...(item.unitPrice !== null ? { lastPrice: item.unitPrice } : {}) } : { missing: true },
  });
  await syncExpiry(tx, item.productId);
}

/**
 * Takes back what movements of a source did (an item unticked): their quantities given back (or taken back) to their
 * own lots, or to a lot of the same date once theirs is gone, the movements removed, no correction written (what was never done leaves no trace; a correction typed by hand
 * stays). Those added by hand from a purchase are left out by the caller (`manual: false`).
 * @param {Tx} tx Transaction.
 * @param {{ shoppingItemId?: string, checklistItemId?: string, manual?: boolean }} where Source.
 * @returns {Promise<void>}
 */
async function takeBack(tx: Tx, where: { shoppingItemId?: string; checklistItemId?: string; manual?: boolean }): Promise<void> {
  const movements = await tx.stockMovement.findMany({ where, include: { item: true, lot: { select: { id: true } } } });
  for (const movement of movements) {
    const quantity = fromDecimal(movement.quantity);
    // Its own lot while it is there; gone (emptied, removed), a lot of its date.
    const lotId = movement.lot?.id ?? null;
    if (quantity > 0) {
      // What its lot no longer holds (used since) comes from the lots that expire first.
      const taken = await takeOut(tx, movement.itemId, quantity, lotId, null);
      if (lotId && taken < quantity) await takeOut(tx, movement.itemId, roundQuantity(quantity - taken), null, null);
    } else await addIn(tx, movement.item, -quantity, formatOptionalDay(movement.lotExpiresAt), lotId, null);
  }
  await tx.stockMovement.deleteMany({ where: { id: { in: movements.map((movement) => movement.id) }, ...where } });
}

/**
 * Quantities in stock of the references, for the shopping lists.
 * @returns {Promise<{ productId: string, quantity: number }[]>} Quantities.
 */
export async function stockByProduct(): Promise<{ productId: string; quantity: number }[]> {
  const lots = await prisma.stockLot.findMany({ where: { item: { productId: { not: null } } }, select: { quantity: true, item: { select: { productId: true } } } });
  const sums = new Map<string, number>();
  for (const lot of lots) sums.set(lot.item.productId!, roundQuantity((sums.get(lot.item.productId!) ?? 0) + fromDecimal(lot.quantity)));
  return [...sums].map(([productId, quantity]) => ({ productId, quantity }));
}

// Sheets and checklists ------------------------------------------------------------------------------------------

/**
 * Takes a quantity of a reference out of the stock, from all its items not archived (the lots that expire first first).
 * @param {Tx} tx Transaction.
 * @param {string} productId Reference.
 * @param {number} quantity Quantity.
 * @param {MoveSource} source Movement.
 * @returns {Promise<number>} Quantity taken.
 */
async function consumeProduct(tx: Tx, productId: string, quantity: number, source: MoveSource): Promise<number> {
  const items = await tx.stockItem.findMany({ where: { productId, archivedAt: null }, include: { lots: { select: { expiresAt: true } } }, orderBy: BY_POSITION });
  // The items whose lots expire first first.
  const first = (item: (typeof items)[number]) => Math.min(...item.lots.map((lot) => lot.expiresAt?.getTime() ?? Infinity), Infinity);
  let left = quantity;
  for (const item of [...items].sort((a, b) => first(a) - first(b))) {
    if (left <= 0) break;
    left = roundQuantity(left - (await takeOut(tx, item.id, left, null, source)));
  }
  return roundQuantity(quantity - left);
}

/**
 * Uses a sheet (times a multiplier): its items used up that are references take their quantities out of the stock.
 * @param {string} sheetId Sheet.
 * @param {number} multiplier Times.
 * @returns {Promise<{ taken: number, short: string[] }>} Items taken, and those short of stock.
 */
export async function useSheet(sheetId: string, multiplier: number): Promise<{ taken: number; short: string[] }> {
  const times = parseInput(newSheetMultiplierSchema, multiplier);
  const sheet = await orNotFound(prisma.sheet.findUnique({ where: { id: sheetId }, include: { items: { orderBy: BY_POSITION } } }), 'Fiche');
  refuseArchived(sheet);
  return prisma.$transaction(async (tx) => {
    let taken = 0;
    const short: string[] = [];
    for (const item of sheet.items) {
      if (!item.consumable || !item.productId || item.quantity === null) continue;
      const wanted = roundQuantity((fromDecimal(item.quantity) ?? 0) * times);
      const done = await consumeProduct(tx, item.productId, wanted, { kind: 'CONSUMPTION', sheetId });
      if (done > 0) taken += 1;
      if (done < wanted) short.push(item.label);
    }
    return { taken, short };
  });
}

/**
 * Once items of a checklist are ticked: those used up that are references take their quantities out of the stock;
 * unticked, it is given back.
 * @param {Tx} tx Transaction.
 * @param {string[]} ids Items of checklists.
 * @param {boolean} checked Ticked or not.
 * @returns {Promise<void>}
 */
export async function syncChecklistStock(tx: Tx, ids: string[], checked: boolean): Promise<void> {
  if (!checked) return releaseChecklistStock(tx, ids);
  const items = await tx.checklistItem.findMany({ where: { id: { in: ids }, consumable: true, productId: { not: null }, quantity: { not: null } } });
  for (const item of items)
    if (!(await tx.stockMovement.count({ where: { checklistItemId: item.id } })))
      await consumeProduct(tx, item.productId!, fromDecimal(item.quantity) ?? 0, { kind: 'CONSUMPTION', checklistItemId: item.id });
}

/**
 * Gives back to the stock what items of checklists took out of it (unticked, removed, made again, changed while ticked),
 * whatever they are now.
 * @param {Tx} tx Transaction.
 * @param {string[]} ids Items of checklists.
 * @returns {Promise<void>}
 */
export async function releaseChecklistStock(tx: Tx, ids: string[]): Promise<void> {
  const taken = await tx.stockMovement.findMany({ where: { checklistItemId: { in: ids } }, distinct: ['checklistItemId'], select: { checklistItemId: true } });
  for (const { checklistItemId } of taken) await takeBack(tx, { checklistItemId: checklistItemId! });
}

// Remote orders ----------------------------------------------------------------------------------------------------

/**
 * Makes a shopping list a remote order (or not), delivered at a place.
 * @param {string} listId List.
 * @param {ShoppingOrderInput} input Order.
 * @returns {Promise<void>}
 */
export async function setShoppingOrder(listId: string, input: ShoppingOrderInput): Promise<void> {
  const data = parseInput(shoppingOrderSchema, input);
  await assertActive(prisma.shoppingList, listId, 'Liste');
  await prisma.shoppingList.update({ where: { id: listId }, data: { ...data, deliveryAddress: data.deliveryAddress || null } });
}

/**
 * Fields of a delivery.
 * @param {ShoppingDeliveryInput} data Delivery.
 * @returns {object} Fields.
 */
const deliveryFields = (data: ShoppingDeliveryInput) => ({
  label: data.label || null,
  trackingUrl: data.trackingUrl || null,
  pickup: data.pickup,
  windowFrom: parseOptionalDay(data.windowFrom),
  windowTo: parseOptionalDay(data.windowTo),
  address: data.address || null,
  lat: data.address ? data.lat : null,
  lon: data.address ? data.lon : null,
});

/**
 * Items of a list a delivery brings (those of other lists refused).
 * @param {Tx} tx Transaction.
 * @param {string} listId List.
 * @param {string} deliveryId Delivery.
 * @param {string[]} itemIds Items.
 * @returns {Promise<void>}
 */
async function assignItems(tx: Tx, listId: string, deliveryId: string, itemIds: string[]): Promise<void> {
  const ids = [...new Set(itemIds)];
  if (ids.length && (await tx.shoppingItem.count({ where: { id: { in: ids }, listId } })) !== ids.length) throw notFound('Élément');
  await tx.shoppingItem.updateMany({ where: { deliveryId, id: { notIn: ids } }, data: { deliveryId: null } });
  await tx.shoppingItem.updateMany({ where: { id: { in: ids } }, data: { deliveryId } });
}

/**
 * Adds a delivery to a remote order, with the items it brings.
 * @param {string} listId List.
 * @param {ShoppingDeliveryInput} input Delivery.
 * @returns {Promise<ShoppingDelivery>} Delivery.
 */
export async function createDelivery(listId: string, input: ShoppingDeliveryInput): Promise<ShoppingDelivery> {
  const data = parseInput(shoppingDeliverySchema, input);
  await assertActive(prisma.shoppingList, listId, 'Liste');
  const position = await nextPositionIn('shoppingDelivery', { listId });
  return prisma.$transaction(async (tx) => {
    const delivery = await tx.shoppingDelivery.create({ data: { ...deliveryFields(data), listId, position } });
    await assignItems(tx, listId, delivery.id, data.itemIds);
    return delivery;
  });
}

/**
 * Changes some fields of a delivery (`undefined`: unchanged; null empties an optional one), checked as the whole
 * delivery; only the columns of the fields given written (its place with its address), the items it brings when given.
 * @param {string} id Delivery.
 * @param {Partial<ShoppingDeliveryInput>} changes Fields given.
 * @returns {Promise<ShoppingDelivery>} Delivery.
 */
export async function updateDelivery(id: string, changes: Partial<ShoppingDeliveryInput>): Promise<ShoppingDelivery> {
  const delivery = await findOrNotFound(prisma.shoppingDelivery, id, 'Livraison');
  await assertNotArchived('SHOPPING_LIST', delivery.listId);
  const stored = {
    label: delivery.label,
    trackingUrl: delivery.trackingUrl,
    pickup: delivery.pickup,
    windowFrom: formatOptionalDay(delivery.windowFrom),
    windowTo: formatOptionalDay(delivery.windowTo),
    address: delivery.address,
    lat: delivery.lat,
    lon: delivery.lon,
    // Its items are read and written only when given (no rule ties them to its other fields).
    itemIds: [],
  };
  const { values } = checkedPatch(shoppingDeliverySchema, stored, changes);
  return prisma.$transaction(async (tx) => {
    if (patchGives(changes, ['itemIds'])) await assignItems(tx, delivery.listId, id, values.itemIds);
    return tx.shoppingDelivery.update({ where: { id }, data: givenColumns(deliveryFields(values), changes, [['address', 'lat', 'lon']]) });
  });
}

/**
 * Deletes a delivery (its items stay on the list).
 * @param {string} id Delivery.
 * @returns {Promise<void>}
 */
export async function deleteDelivery(id: string): Promise<void> {
  const delivery = await prisma.shoppingDelivery.findUnique({ where: { id }, select: { listId: true } });
  await assertNotArchived('SHOPPING_LIST', delivery?.listId);
  await deleteOrNotFound(prisma.shoppingDelivery.deleteMany({ where: { id } }), 'Livraison');
}

/**
 * Marks a delivery received (or not): received, its items are ticked as bought.
 * @param {string} id Delivery.
 * @param {boolean} received Received or not.
 * @returns {Promise<string[]>} Items ticked now (to propose adding them to the stock).
 */
export async function setDeliveryReceived(id: string, received: boolean): Promise<string[]> {
  const delivery = await orNotFound(prisma.shoppingDelivery.findUnique({ where: { id }, include: { items: { where: { purchasedAt: null }, select: { id: true } } } }), 'Livraison');
  await assertNotArchived('SHOPPING_LIST', delivery.listId);
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    await tx.shoppingDelivery.update({ where: { id }, data: { receivedAt: received ? (delivery.receivedAt ?? now) : null } });
    if (!received) return [];
    const ids = delivery.items.map((item) => item.id);
    // Each item bought, as when it is ticked.
    for (const itemId of ids) await purchaseEffects(tx, await tx.shoppingItem.update({ where: { id: itemId }, data: { purchasedAt: now } }), true, now);
    return ids;
  });
}
