import {
  formatOptionalDay,
  mapById,
  parseOptionalDay,
  productMissing,
  type ProductStockInput,
  productStockSchema,
  roundQuantity,
  newSheetMultiplierSchema,
  type ShoppingDeliveryInput,
  shoppingDeliverySchema,
  type ShoppingOrderInput,
  shoppingOrderSchema,
  type ShoppingRenewal,
  type StockAddInput,
  stockAddSchema,
  type StockCountInput,
  stockCountSchema,
  type StockLocationInput,
  stockLocationSchema,
  type StockMoveInput,
  stockMoveSchema,
  type StockPurchaseInput,
  stockPurchaseSchema,
  type StockRelocateInput,
  stockRelocateSchema,
  subtreeOf,
  sumOf,
} from '@ordo/shared';
import { colorTreeHooks, treeListService, type TreeListRows } from '../core/trees';
import { lockListItems, partsOf, type SheetPart } from './sheet-parts';
import { itemsToBuy } from './list-stock';
import { quantitiesInStock } from './stock-quantities';
import { inTransaction, prisma } from '../../db';
import { Prisma, type ShoppingDelivery, type StockCount, type StockLocation, type StockLot, type StockMovementKind } from '../../generated/prisma/client';
import { withPeople } from './people';
import { productOfItem } from './item-products';
import { clientError, fieldError, notFound, orNotFound, parseInput } from '../../graphql/errors';
import { BY_POSITION, nextPositionIn } from '../core/ordering';
import { deleteOrNotFound, findOrNotFound } from '../core/lookup';
import { assertNoneArchived, assertNotArchived, assertActive, findActive, refuseArchived } from '../core/archive';
import { fromDecimal, toDecimal } from '../core/decimal';
import { checkedPatch, givenColumns, patchGives } from '../core/patch';

type Tx = Prisma.TransactionClient;

/**
 * Quantity of some lots read (those of a product at a place: a line of the stock, a count): their sum. The stock of a
 * product, all places together, is read by `quantitiesInStock`.
 * @param {{ quantity: Prisma.Decimal }[]} lots Lots.
 * @returns {number} Quantity, rounded to the thousandth.
 */
export function lotsQuantity(lots: { quantity: Prisma.Decimal }[]): number {
  return roundQuantity(sumOf(lots, (lot) => fromDecimal(lot.quantity)));
}

/** Products whose mark « Manque » is set by hand: renewed regularly, not followed in stock (as `canBeMissing`). */
export const MANUAL_MISSING = { renewal: 'REGULAR', stockTracked: false } as const satisfies Prisma.ShoppingProductWhereInput;

// Places ---------------------------------------------------------------------------------------------------------

/** Writes of the places of the stock. */
export const STOCK_LOCATION_ROWS: TreeListRows<StockLocation> = {
  insertOne: (data) => prisma.stockLocation.create({ data: data as Prisma.StockLocationUncheckedCreateInput }),
  writeOne: (id, data) => prisma.stockLocation.update({ where: { id }, data }),
  liftChildren: (id, parentId) => prisma.stockLocation.updateMany({ where: { parentId: id }, data: { parentId } }),
  removeOne: (id) => prisma.stockLocation.delete({ where: { id } }),
};

/** Places of the stock, in a tree; a deleted one's sub-places go up a level, its lots are left without place. */
const locations = treeListService<StockLocation, StockLocationInput>(
  'stockLocation',
  STOCK_LOCATION_ROWS,
  { notFound: 'Emplacement', missingParent: 'Emplacement parent' },
  colorTreeHooks(stockLocationSchema),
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
 * Deletes a place: its sub-places go up a level, its lots (and the products going there) are left without place.
 * @param {string} id Place.
 * @returns {Promise<void>}
 */
export function deleteLocation(id: string): Promise<void> {
  return locations.remove(id);
}

// Stock of a product at a place ------------------------------------------------------------------------------------

/** A product as its stock reads it: whether its lots are dated. */
type StockProduct = { id: string; perishable: boolean };

/** Where a quantity of the stock is: a product at a place (none: without place). */
interface StockPlace {
  product: StockProduct;
  locationId: string | null;
}

/**
 * Loads a product whose stock can change: NOT_FOUND (« Produit introuvable. »), or BAD_USER_INPUT when it is archived
 * (read only).
 * @param {string} id Product.
 * @returns {Promise<{ id: string, perishable: boolean, archivedAt: Date | null }>} Product.
 */
function findOpenProduct(id: string): Promise<{ id: string; perishable: boolean; archivedAt: Date | null }> {
  return findActive(prisma.shoppingProduct, id, 'Produit');
}

/** Line of the stock: a product at a place (none: without place), with its lots there. */
export interface StockLine {
  productId: string;
  locationId: string | null;
  lots: StockLot[];
}

/**
 * Key of a line of the stock: its product and its place.
 * @param {{ productId: string, locationId: string | null }} line Line.
 * @returns {string} Key.
 */
export const stockLineKey = (line: { productId: string; locationId: string | null }): string => `${line.productId}:${line.locationId ?? ''}`;

/** Order of the lots: those that expire first first (those without date last), then the oldest. */
const LOTS_ORDER: Prisma.StockLotOrderByWithRelationInput[] = [{ expiresAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }];

/**
 * Lines of the stock: each product at each place it has lots at, and each product followed in stock without lots, at
 * its default place (with none), archived ones included; in the order of the products.
 * @returns {Promise<StockLine[]>} Lines.
 */
export async function stockLines(): Promise<StockLine[]> {
  const [lots, products] = await Promise.all([
    prisma.stockLot.findMany({ orderBy: LOTS_ORDER }),
    prisma.shoppingProduct.findMany({ where: { OR: [{ stockTracked: true }, { stockLots: { some: {} } }] }, select: { id: true, stockLocationId: true }, orderBy: BY_POSITION }),
  ]);
  const byProduct = new Map<string, Map<string | null, StockLot[]>>();
  for (const lot of lots) {
    const places = byProduct.get(lot.productId) ?? new Map<string | null, StockLot[]>();
    places.set(lot.locationId, [...(places.get(lot.locationId) ?? []), lot]);
    byProduct.set(lot.productId, places);
  }
  return products.flatMap((product) => {
    const places = byProduct.get(product.id);
    if (!places) return [{ productId: product.id, locationId: product.stockLocationId, lots: [] }];
    return [...places].map(([locationId, lotsThere]) => ({ productId: product.id, locationId, lots: lotsThere }));
  });
}

/**
 * Puts a product in the stock at a place: followed in stock from now on (its place by default when it has none), with
 * what it starts with, if given, counted (« Quantité de départ ») in a lot of its date (a perishable product). Refused
 * for an archived product, or at an archived place.
 * @param {StockAddInput} input Product, place, quantity and date.
 * @returns {Promise<void>}
 */
export async function addToStock(input: StockAddInput): Promise<void> {
  const data = parseInput(stockAddSchema, input);
  const product = await findOpenProduct(data.productId);
  await assertActive(prisma.stockLocation, data.locationId, 'Emplacement', { field: 'locationId' });
  await prisma.$transaction(async (tx) => {
    await trackProduct(tx, product.id, data.locationId);
    if (data.quantity) await addIn(tx, { product, locationId: data.locationId }, data.quantity, data.expiresAt, null, { kind: 'COUNT', note: 'Quantité de départ' });
  });
}

/**
 * Follows a product in stock (no longer marked missing by hand: its stock tells it), its place by default given when it
 * has none.
 * @param {Tx} tx Transaction.
 * @param {string} productId Product.
 * @param {string | null} locationId Place it is put at.
 * @returns {Promise<void>}
 */
async function trackProduct(tx: Tx, productId: string, locationId: string | null): Promise<void> {
  await tx.shoppingProduct.updateMany({ where: { id: productId, stockTracked: false }, data: { stockTracked: true, missing: false } });
  if (locationId) await tx.shoppingProduct.updateMany({ where: { id: productId, stockLocationId: null }, data: { stockLocationId: locationId } });
}

/**
 * Moves the stock of a product from a place to another: all its lots there (merged with none: each keeps its date);
 * its history stays where it was made. Without lots there (the line of a product followed in stock, at its place by
 * default), its place by default becomes the new one. Refused for an archived product, or to an archived place.
 * @param {StockRelocateInput} input Product, place it leaves, place it goes to.
 * @returns {Promise<void>}
 */
export async function relocateStock(input: StockRelocateInput): Promise<void> {
  const data = parseInput(stockRelocateSchema, input);
  await findOpenProduct(data.productId);
  await assertActive(prisma.stockLocation, data.toLocationId, 'Emplacement', { field: 'toLocationId' });
  if (data.fromLocationId === data.toLocationId) return;
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.stockLot.updateMany({ where: { productId: data.productId, locationId: data.fromLocationId }, data: { locationId: data.toLocationId } });
    if (!count) await tx.shoppingProduct.updateMany({ where: { id: data.productId, stockTracked: true, stockLocationId: data.fromLocationId }, data: { stockLocationId: data.toLocationId } });
  });
}

/**
 * Takes a product out of the stock at a place: its lots there are deleted with their history (the movements of these
 * lots, wherever they were made, and those made at this place whose lot is gone); an inventory left without any
 * movement by it is deleted too. With no lot left elsewhere, the product is no longer followed in stock (nor added to
 * it by itself). Possible even archived.
 * @param {string} productId Product.
 * @param {string | null} locationId Place (none: without place).
 * @returns {Promise<void>}
 */
export async function deleteStockLine(productId: string, locationId: string | null): Promise<void> {
  await findOrNotFound(prisma.shoppingProduct, productId, 'Produit');
  await prisma.$transaction(async (tx) => {
    const lots = (await tx.stockLot.findMany({ where: { productId, locationId }, select: { id: true } })).map((lot) => lot.id);
    const history = { productId, OR: [{ lotId: { in: lots } }, { lotId: null, locationId }] };
    await withoutEmptyCounts(tx, history, async () => {
      await tx.stockMovement.deleteMany({ where: history });
      await tx.stockLot.deleteMany({ where: { id: { in: lots } } });
    });
    if (!(await tx.stockLot.count({ where: { productId } }))) await tx.shoppingProduct.update({ where: { id: productId }, data: { stockTracked: false, autoStock: false } });
  });
}

/**
 * Deletes movements of the stock (by `remove`: themselves, or the product they go with), then the inventories they
 * were in that are left without any movement (an inventory already empty, all counts as expected, is kept).
 * @param {Tx} tx Transaction.
 * @param {Prisma.StockMovementWhereInput} movements Movements deleted.
 * @param {() => Promise<unknown>} remove Deletion of the movements.
 * @returns {Promise<void>}
 */
export async function withoutEmptyCounts(tx: Tx, movements: Prisma.StockMovementWhereInput, remove: () => Promise<unknown>): Promise<void> {
  const counts = (await tx.stockMovement.findMany({ where: { ...movements, countId: { not: null } }, distinct: ['countId'], select: { countId: true } })).map((movement) => movement.countId!);
  await remove();
  if (counts.length) await tx.stockCount.deleteMany({ where: { id: { in: counts }, movements: { none: {} } } });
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
 * Puts a quantity in the stock of a product at a place: into a lot given (one of its lots there), else into its lot
 * there of the same date (a perishable product), else into its single lot there (one that is not), else a new lot.
 * @param {Tx} tx Transaction.
 * @param {StockPlace} place Product and place.
 * @param {number} quantity Positive.
 * @param {string | null} expiresAt Date of the lot (perishable).
 * @param {string | null} lotId Lot given.
 * @param {MoveSource | null} source Movement; none written when null (a take-back).
 * @returns {Promise<void>}
 */
async function addIn(tx: Tx, { product, locationId }: StockPlace, quantity: number, expiresAt: string | null, lotId: string | null, source: MoveSource | null): Promise<void> {
  const date = product.perishable ? parseOptionalDay(expiresAt) : null;
  const there = { productId: product.id, locationId };
  const lot = lotId
    ? await orNotFound(tx.stockLot.findFirst({ where: { id: lotId, ...there } }), 'Lot')
    : await tx.stockLot.findFirst({ where: { ...there, ...(product.perishable ? { expiresAt: date } : {}) }, orderBy: { createdAt: 'asc' } });
  const target = lot
    ? await tx.stockLot.update({ where: { id: lot.id }, data: { quantity: toDecimal(roundQuantity(fromDecimal(lot.quantity) + quantity)) } })
    : await tx.stockLot.create({ data: { ...there, quantity: toDecimal(roundQuantity(quantity)), expiresAt: date } });
  if (source) await tx.stockMovement.create({ data: { ...source, ...there, lotId: target.id, lotExpiresAt: target.expiresAt, quantity: toDecimal(roundQuantity(quantity)) } });
}

/**
 * Takes a quantity out of the stock of a product (at a place, or at every place): from a lot given, else from the lots
 * that expire first (those without date last); empty lots are removed. Takes what there is; each movement is made at
 * the place of its lot.
 * @param {Tx} tx Transaction.
 * @param {{ productId: string, locationId?: string | null }} where Product, and its place (omitted: every place).
 * @param {number} quantity Positive.
 * @param {string | null} lotId Lot given.
 * @param {MoveSource | null} source Movement; none written when null (a take-back).
 * @returns {Promise<number>} Quantity taken.
 */
async function takeOut(tx: Tx, where: { productId: string; locationId?: string | null }, quantity: number, lotId: string | null, source: MoveSource | null): Promise<number> {
  const lots = await tx.stockLot.findMany({ where: { ...where, ...(lotId ? { id: lotId } : {}) }, orderBy: LOTS_ORDER });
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
    if (source)
      await tx.stockMovement.create({
        data: { ...source, productId: lot.productId, locationId: lot.locationId, lotId: roundQuantity(available - taken) <= 0 ? null : lot.id, lotExpiresAt: lot.expiresAt, quantity: toDecimal(-taken) },
      });
  }
  return roundQuantity(quantity - left);
}

/**
 * Quantity in or out of the stock of a product at a place by hand: bought, used up, lost, corrected.
 * @param {StockMoveInput} input Movement.
 * @returns {Promise<number>} Quantity moved (signed).
 */
export async function moveStock(input: StockMoveInput): Promise<number> {
  const data = parseInput(stockMoveSchema, input);
  const product = await findOpenProduct(data.productId);
  const source: MoveSource = { kind: data.kind, note: data.note };
  return prisma.$transaction(async (tx) => {
    if (data.quantity > 0 && (data.kind === 'PURCHASE' || data.kind === 'CORRECTION')) {
      await addIn(tx, { product, locationId: data.locationId }, data.quantity, data.expiresAt, data.lotId, source);
      return data.quantity;
    }
    const taken = await takeOut(tx, { productId: product.id, locationId: data.locationId }, Math.abs(data.quantity), data.lotId, source);
    if (!taken) throw clientError('BAD_USER_INPUT', 'Il n’y en a plus en stock.');
    return -taken;
  });
}

/**
 * Changes the date of a lot. Refused when its product is archived.
 * @param {string} id Lot.
 * @param {string | null} expiresAt Date.
 * @returns {Promise<void>}
 */
export async function setLotExpiry(id: string, expiresAt: string | null): Promise<void> {
  const lot = await orNotFound(prisma.stockLot.findUnique({ where: { id }, select: { productId: true } }), 'Lot');
  await assertNotArchived('SHOPPING_PRODUCT', lot.productId);
  const date = parseOptionalDay(expiresAt);
  // Its movements keep its date: once it is gone, what they took goes back to a lot of this date.
  await prisma.$transaction([prisma.stockLot.update({ where: { id }, data: { expiresAt: date } }), prisma.stockMovement.updateMany({ where: { lotId: id }, data: { lotExpiresAt: date } })]);
}

/** Message of the error refusing an inventory that counts a product out of the place counted. */
const COUNT_OUT_OF_PLACE = 'Un produit compté n’est pas dans cet emplacement (ni dans l’un de ses sous-emplacements).';

/**
 * Records an inventory: the stock of each product counted at its place is set to its count (the difference in, or out
 * of the lots that expire first), noted as counted. Of a place, every line counted must be in it or in one of its
 * sub-places.
 * @param {StockCountInput} input Counts.
 * @returns {Promise<StockCount>} Inventory.
 */
export async function recordCount(input: StockCountInput): Promise<StockCount> {
  const data = parseInput(stockCountSchema, input);
  await assertActive(prisma.stockLocation, data.locationId, 'Emplacement', { field: 'locationId' });
  const ids = [...new Set(data.lines.map((line) => line.productId))];
  const products = await prisma.shoppingProduct.findMany({ where: { id: { in: ids } }, select: { id: true, perishable: true } });
  if (products.length !== ids.length) throw notFound('Produit');
  await assertNoneArchived('SHOPPING_PRODUCT', ids);
  // A place counted: its lines only, those of its sub-places included.
  if (data.locationId) {
    const places = subtreeOf(await prisma.stockLocation.findMany({ select: { id: true, parentId: true } }), data.locationId);
    if (data.lines.some((line) => !line.locationId || !places.has(line.locationId))) throw fieldError('lines', COUNT_OUT_OF_PLACE);
  }
  const byId = mapById(products);
  return prisma.$transaction(async (tx) => {
    const count = await tx.stockCount.create({ data: { locationId: data.locationId, note: data.note } });
    for (const line of data.lines) {
      const place: StockPlace = { product: byId.get(line.productId)!, locationId: line.locationId };
      const lots = await tx.stockLot.findMany({ where: { productId: line.productId, locationId: line.locationId } });
      const difference = roundQuantity(line.counted - lotsQuantity(lots));
      const source: MoveSource = { kind: 'COUNT', countId: count.id };
      // More than expected: into the latest lot (a new one without date when there is none).
      if (difference > 0) {
        const latest = [...lots].sort((a, b) => (b.expiresAt?.getTime() ?? Infinity) - (a.expiresAt?.getTime() ?? Infinity))[0];
        await addIn(tx, place, difference, formatOptionalDay(latest?.expiresAt ?? null), latest?.id ?? null, source);
      } else if (difference < 0) await takeOut(tx, { productId: line.productId, locationId: line.locationId }, -difference, null, source);
    }
    return count;
  });
}

// Products ---------------------------------------------------------------------------------------------------------

/**
 * Columns of the stock settings of a product written from a patch: those of the settings given (« added by itself »
 * with « followed », never added by itself when not followed).
 * @param {ProductStockInput} values Settings once patched.
 * @param {Partial<ProductStockInput>} changes Settings given.
 * @returns {object} Prisma data.
 */
export const productStockColumns = (values: ProductStockInput, changes: Partial<ProductStockInput>) =>
  givenColumns({ ...values, autoStock: values.stockTracked && values.autoStock }, changes, [['stockTracked', 'autoStock']]);

/**
 * Changes some stock settings of a product (`undefined`: unchanged), checked as all of them: followed in stock, used
 * up, added by itself once bought (never when it is not followed), and where; only the settings given are written
 * (« added by itself » with « followed »; followed, it is no longer marked missing by hand), its place checked only
 * when given.
 * @param {string} id Product.
 * @param {Partial<ProductStockInput>} changes Settings given.
 * @returns {Promise<void>}
 */
export async function setProductStock(id: string, changes: Partial<ProductStockInput>): Promise<void> {
  const product = await orNotFound(
    prisma.shoppingProduct.findUnique({
      where: { id },
      select: { id: true, stockTracked: true, consumable: true, autoStock: true, stockLocationId: true, archivedAt: true },
    }),
    'Produit',
  );
  refuseArchived(product);
  const stored = { stockTracked: product.stockTracked, consumable: product.consumable, autoStock: product.autoStock, stockLocationId: product.stockLocationId };
  const { values } = checkedPatch(productStockSchema, stored, changes);
  if (patchGives(changes, ['stockLocationId'])) await assertActive(prisma.stockLocation, values.stockLocationId, 'Emplacement', { keep: product.stockLocationId, field: 'stockLocationId' });
  await prisma.shoppingProduct.update({ where: { id }, data: { ...productStockColumns(values, changes), ...(values.stockTracked && patchGives(changes, ['stockTracked']) && { missing: false }) } });
}

/**
 * Adds what was bought (an item of a shopping list) to the stock: its quantity, at a place, until a date; an item
 * without product is first added to the products (followed in stock). Refused for an item of an archived list (read
 * only).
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
 * Puts an item of a shopping list in the stock of its product at a place (an item without product: a product made of
 * it, followed in stock; an archived product: refused).
 * @param {Tx} tx Transaction.
 * @param {string} shoppingItemId Item of the list.
 * @param {number} quantity Quantity.
 * @param {string | null} locationId Place.
 * @param {string | null} expiresAt Date.
 * @param {boolean} manual Added by hand (« Ajouter au stock »): kept when the item is unticked.
 * @returns {Promise<void>}
 */
async function storePurchase(tx: Tx, shoppingItemId: string, quantity: number, locationId: string | null, expiresAt: string | null, manual: boolean): Promise<void> {
  const bought = await orNotFound(tx.shoppingItem.findUnique({ where: { id: shoppingItemId }, include: withPeople }), 'Élément');
  const product = bought.productId
    ? await orNotFound(tx.shoppingProduct.findUnique({ where: { id: bought.productId }, select: { id: true, perishable: true, archivedAt: true } }), 'Produit')
    : await productOfItem(tx, bought, { stockTracked: true });
  refuseArchived(product, 'shoppingItemId');
  await trackProduct(tx, product.id, locationId);
  await addIn(tx, { product, locationId }, quantity, expiresAt ?? formatOptionalDay(bought.expiresAt), null, { kind: 'PURCHASE', shoppingItemId, manual });
}

/**
 * Once an item of a shopping list is ticked as bought: a product followed in stock that goes there by itself is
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
  if (!bought?.product?.stockTracked || !bought.product.autoStock || bought.product.archivedAt) return;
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
 * What buying an item does (ticked on its list, or its delivery received), the same everywhere: a product followed
 * in stock that goes there by itself is added (taken back when unticked); its product keeps the date and the price,
 * and is no longer marked missing by hand (marked again when unticked, renewed regularly and not followed in stock
 * only: one followed in stock is missing by its stock), its date that of its last purchase.
 * @param {Tx} tx Transaction.
 * @param {{ id: string, productId: string | null, unitPrice: Prisma.Decimal | null }} item Item of a shopping list.
 * @param {boolean} purchased Bought or not.
 * @param {Date} now Moment of the purchase.
 * @returns {Promise<void>}
 */
export async function purchaseEffects(tx: Tx, item: { id: string; productId: string | null; unitPrice: Prisma.Decimal | null }, purchased: boolean, now: Date): Promise<void> {
  await syncPurchaseStock(tx, item.id, purchased);
  if (!item.productId) return;
  if (purchased) await tx.shoppingProduct.update({ where: { id: item.productId }, data: { missing: false, lastPurchasedAt: now, ...(item.unitPrice !== null ? { lastPrice: item.unitPrice } : {}) } });
  // Unticked: marked missing again, when it is marked by hand (renewed regularly, not followed in stock).
  else await tx.shoppingProduct.updateMany({ where: { id: item.productId, ...MANUAL_MISSING }, data: { missing: true } });
  await syncExpiry(tx, item.productId);
}

/**
 * Takes back what movements of a source did (an item unticked): their quantities given back (or taken back) to their
 * own lots, or to a lot of the same date at their place once theirs is gone (taken back: from the lots of their place
 * first, then elsewhere), the movements removed, no correction
 * written (what was never done leaves no trace; a correction typed by hand stays). Those added by hand from a purchase
 * are left out by the caller (`manual: false`).
 * @param {Tx} tx Transaction.
 * @param {{ shoppingItemId?: string, checklistItemId?: string, manual?: boolean }} where Source.
 * @returns {Promise<void>}
 */
async function takeBack(tx: Tx, where: { shoppingItemId?: string; checklistItemId?: string; manual?: boolean }): Promise<void> {
  const movements = await tx.stockMovement.findMany({ where, include: { product: { select: { id: true, perishable: true } }, lot: { select: { id: true, locationId: true } } } });
  for (const movement of movements) {
    const quantity = fromDecimal(movement.quantity);
    // Its own lot while it is there (wherever it was moved to); gone (emptied, removed), a lot of its date at its place.
    const lotId = movement.lot?.id ?? null;
    if (quantity > 0) {
      // What its lot no longer holds (used since) comes from the lots that expire first at its place, then elsewhere.
      let left = lotId ? roundQuantity(quantity - (await takeOut(tx, { productId: movement.productId }, quantity, lotId, null))) : quantity;
      if (left > 0) left = roundQuantity(left - (await takeOut(tx, { productId: movement.productId, locationId: movement.locationId }, left, null, null)));
      if (left > 0) await takeOut(tx, { productId: movement.productId }, left, null, null);
    } else await addIn(tx, { product: movement.product, locationId: movement.lot?.locationId ?? movement.locationId }, -quantity, formatOptionalDay(movement.lotExpiresAt), lotId, null);
  }
  await tx.stockMovement.deleteMany({ where: { id: { in: movements.map((movement) => movement.id) }, ...where } });
}

/**
 * Stock of the products that have some (lots, or a history): their quantity in stock (their lots at every place),
 * and whether they have movements (a history, lost with them).
 * @returns {Promise<{ productId: string, quantity: number, history: boolean }[]>} Stock of each product.
 */
export async function stockByProduct(): Promise<{ productId: string; quantity: number; history: boolean }[]> {
  const [quantities, moved] = await Promise.all([quantitiesInStock(), prisma.stockMovement.groupBy({ by: ['productId'] })]);
  const history = new Set(moved.map((row) => row.productId));
  return [...new Set([...quantities.keys(), ...history])].map((productId) => ({ productId, quantity: quantities.get(productId) ?? 0, history: history.has(productId) }));
}

/** What a product is read with to tell whether it is missing (`productMissing`), its stock apart (`quantitiesInStock`). */
export const MISSING_SELECT = { id: true, renewal: true, stockTracked: true, missing: true, stockThreshold: true } as const;

/**
 * Whether a product read with `MISSING_SELECT` is missing (`productMissing`): its mark by hand, or its stock.
 * @param {{ renewal: ShoppingRenewal, stockTracked: boolean, missing: boolean, stockThreshold: Prisma.Decimal | null }} product Product.
 * @param {number} inStock Its quantity in stock, all places together (`quantitiesInStock`).
 * @returns {boolean} Missing.
 */
export function isMissing(product: { renewal: ShoppingRenewal; stockTracked: boolean; missing: boolean; stockThreshold: Prisma.Decimal | null }, inStock: number): boolean {
  return productMissing({ ...product, stockThreshold: fromDecimal(product.stockThreshold) }, inStock);
}

/**
 * Which of some products are missing (`isMissing`), their stock read at once (`quantitiesInStock`).
 * @param {readonly P[]} products Products read with `MISSING_SELECT`.
 * @returns {Promise<boolean[]>} Missing, in their order.
 */
export async function productsMissing<P extends { id: string; renewal: ShoppingRenewal; stockTracked: boolean; missing: boolean; stockThreshold: Prisma.Decimal | null }>(products: readonly P[]): Promise<boolean[]> {
  const inStock = await quantitiesInStock(products.filter((product) => product.stockTracked).map((product) => product.id));
  return products.map((product) => isMissing(product, inStock.get(product.id) ?? 0));
}

// Sheets and checklists ------------------------------------------------------------------------------------------

/**
 * Takes a quantity of a product out of the stock, at every place (the lots that expire first first); nothing from an
 * archived product.
 * @param {Tx} tx Transaction.
 * @param {string} productId Product.
 * @param {number} quantity Quantity.
 * @param {MoveSource} source Movement.
 * @returns {Promise<number>} Quantity taken.
 */
async function consumeProduct(tx: Tx, productId: string, quantity: number, source: MoveSource): Promise<number> {
  if (!(await tx.shoppingProduct.count({ where: { id: productId, archivedAt: null } }))) return 0;
  return takeOut(tx, { productId }, quantity, null, source);
}

/**
 * Uses a sheet (times a multiplier): its items used up that are products, the sheets it contains unfolded (their
 * multipliers multiplied down the tree) and the quantities of a product added, take their quantities out of the stock.
 * @param {string} sheetId Sheet.
 * @param {number} multiplier Times.
 * @returns {Promise<{ taken: number, short: string[] }>} Products taken, and those short of stock (by the label of their first item).
 */
export async function useSheet(sheetId: string, multiplier: number): Promise<{ taken: number; short: string[] }> {
  const times = parseInput(newSheetMultiplierSchema, multiplier);
  refuseArchived(await orNotFound(prisma.sheet.findUnique({ where: { id: sheetId }, select: { archivedAt: true } }), 'Fiche'));
  const wanted = usedProducts(await partsOf([{ sheetId, multiplier: times }]));
  return prisma.$transaction(async (tx) => {
    let taken = 0;
    const short: string[] = [];
    for (const [productId, { label, quantity }] of wanted) {
      const done = await consumeProduct(tx, productId, quantity, { kind: 'CONSUMPTION', sheetId });
      if (done > 0) taken += 1;
      if (done < quantity) short.push(label);
    }
    return { taken, short };
  });
}

/**
 * What using unfolded items of sheets takes from the stock: the items used up that are products with a quantity, the
 * quantities of a product added, in the order of their first item.
 * @param {readonly SheetPart[]} parts Items of the sheets, unfolded and multiplied.
 * @returns {Map<string, { label: string, quantity: number }>} Quantity of each product, with the label of its first item.
 */
export function usedProducts(parts: readonly SheetPart[]): Map<string, { label: string; quantity: number }> {
  const wanted = new Map<string, { label: string; quantity: number }>();
  for (const part of parts) {
    if (!part.consumable || !part.productId || part.quantity === null) continue;
    const sum = wanted.get(part.productId);
    if (sum) sum.quantity = roundQuantity(sum.quantity + part.quantity);
    else wanted.set(part.productId, { label: part.label, quantity: part.quantity });
  }
  return wanted;
}

/**
 * Once items of a checklist are ticked: those used up that are products take their quantities out of the stock;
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
 * Marks a delivery received (or not): received, its items are ticked as bought, but those covered by the stock
 * (`itemCovered`: nothing to buy), as the items ticked at once on the list. Under the lock of the items of the list.
 * @param {string} id Delivery.
 * @param {boolean} received Received or not.
 * @returns {Promise<string[]>} Items ticked now (to propose adding them to the stock).
 */
export async function setDeliveryReceived(id: string, received: boolean): Promise<string[]> {
  const found = await findOrNotFound(prisma.shoppingDelivery, id, 'Livraison');
  await assertNotArchived('SHOPPING_LIST', found.listId);
  const now = new Date();
  const { listId } = found;
  return inTransaction(async () => {
    await lockListItems(prisma, listId);
    // Read under the lock: received once only.
    const delivery = await findOrNotFound(prisma.shoppingDelivery, id, 'Livraison');
    await prisma.shoppingDelivery.update({ where: { id }, data: { receivedAt: received ? (delivery.receivedAt ?? now) : null } });
    if (!received) return [];
    // Read again under the lock: those bought since left out, those covered by the stock too; each keeps what it is to buy.
    const items = await prisma.shoppingItem.findMany({ where: { deliveryId: id, purchasedAt: null }, select: { id: true } });
    const toBuy = await itemsToBuy([delivery.listId]);
    const ids = items.filter((item) => !toBuy.get(item.id)?.covered).map((item) => item.id);
    // Each item bought, as when it is ticked.
    for (const itemId of ids) await purchaseEffects(prisma, await prisma.shoppingItem.update({ where: { id: itemId }, data: { purchasedAt: now, quantity: toDecimal(toBuy.get(itemId)?.quantity ?? null) } }), true, now);
    return ids;
  });
}
