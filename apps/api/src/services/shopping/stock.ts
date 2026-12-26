import { forgetFilterValues } from '../workspaces/saved-filters';
import {
  addDays,
  formatOptionalDay,
  parseOptionalDay,
  productMissing,
  type ProductStockInput,
  productStockSchema,
  roundNumber,
  newListMultiplierSchema,
  quantitySchema,
  type ShoppingRenewal,
  type StockAddInput,
  stockAddSchema,
  type StockLocationInput,
  type StockLotInput,
  stockLotSchema,
  stockLocationSchema,
  type StockMoveInput,
  stockMoveSchema,
  type StockPurchaseInput,
  stockPurchaseSchema,
  RETURNED_MESSAGE,
  stockedProductId,
  sumOf,
  DRAFT_LIST_USED_MESSAGE,
} from '@ordo/shared';
import { colorTreeHooks, treeListService, type TreeListRows } from '../core/trees';
import { partsOf, type ListPart } from './list-parts';
import { assertItemBuyable } from './holders';
import { quantitiesInStock } from './stock-quantities';
import { prisma } from '../../db';
import { Prisma, type StockLocation, type StockLot, type StockMovementKind } from '../../generated/prisma/client';
import { withPeople } from './people';
import { productOfItem } from './item-products';
import { clientError, fieldError, notFound, orNotFound, parseInput } from '../../graphql/errors';
import { BY_POSITION } from '../core/ordering';
import { findOrNotFound } from '../core/lookup';
import { assertActive, findActive, refuseArchived } from '../core/archive';
import { fromDecimal, toDecimal } from '../core/decimal';
import { checkedPatch, givenColumns, patchGives } from '../core/patch';
import { LOCKS, lockUntilCommit } from '../core/locks';

type Tx = Prisma.TransactionClient;

/**
 * Quantity of some lots read (those of a product at a place: a line of the stock): their sum. The stock of a
 * product, all places together, is read by `quantitiesInStock`.
 * @param {{ quantity: Prisma.Decimal }[]} lots Lots.
 * @returns {number} Quantity, rounded to the thousandth.
 */
export function lotsQuantity(lots: { quantity: Prisma.Decimal }[]): number {
  return roundNumber(sumOf(lots, (lot) => fromDecimal(lot.quantity)));
}

/**
 * Products marked missing again once their item is no longer bought (unticked, another product received instead):
 * those renewed regularly and not followed in stock (one followed in stock is missing by its stock); never an
 * occasional one (missing only when marked by hand).
 */
export const MISSING_AGAIN = { renewal: 'REGULAR', stockTracked: false } as const satisfies Prisma.ShoppingProductWhereInput;

// Places ---------------------------------------------------------------------------------------------------------

/** Writes of the places of the stock. */
export const STOCK_LOCATION_ROWS: TreeListRows<StockLocation> = {
  insertOne: (data) => prisma.stockLocation.create({ data: data as Prisma.StockLocationUncheckedCreateInput }),
  writeOne: (id, data) => prisma.stockLocation.update({ where: { id }, data }),
  liftChildren: (id, parentId) => prisma.stockLocation.updateMany({ where: { parentId: id }, data: { parentId } }),
  removeOne: (id) => prisma.stockLocation.delete({ where: { id } }),
  forget: (ids) => forgetFilterValues(ids),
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
 * Changes some fields of a place (`undefined`: unchanged), checked as the place will be: its name, color or parent
 * (under another parent, it goes last); only the fields that change are written.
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

/** A product as its stock reads it. */
type StockProduct = { id: string };

/** Where a quantity of the stock is: a product at a place (none: without place). */
interface StockPlace {
  product: StockProduct;
  locationId: string | null;
}

/**
 * Loads a product whose stock can change: NOT_FOUND (« Produit introuvable. »), or BAD_USER_INPUT when it is archived
 * (read only).
 * @param {string} id Product.
 * @returns {Promise<{ id: string, archivedAt: Date | null }>} Product.
 */
function findOpenProduct(id: string): Promise<{ id: string; archivedAt: Date | null }> {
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
export const LOTS_ORDER: Prisma.StockLotOrderByWithRelationInput[] = [{ expiresAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }];

/** Most days ahead a reading of the lots soon expired takes (internal bound). */
export const EXPIRING_DAYS_MAX = 365;

/**
 * Filter of the lots expired or expiring within some days, in the database: with a date up to that many days after
 * today in Paris (today included; the past ones: expired), with a quantity, of a product not archived.
 * @param {number} days Days after today (0 to `EXPIRING_DAYS_MAX`, cut to them).
 * @param {string} today Today (YYYY-MM-DD).
 * @returns {Prisma.StockLotWhereInput} Filter.
 */
export function expiringLotsWhere(days: number, today: string): Prisma.StockLotWhereInput {
  const ahead = Math.min(Math.max(Math.trunc(days), 0), EXPIRING_DAYS_MAX);
  return { quantity: { gt: 0 }, expiresAt: { not: null, lte: parseOptionalDay(addDays(today, ahead)) }, product: { archivedAt: null } };
}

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

/** Note of the correction that puts a lot in the stock by hand. */
export const ADDED_NOTE = 'Ajouté au stock';

/**
 * Puts a lot in the stock: a product at a place, followed in stock from now on (its place by default when it has
 * none), with a quantity, if given, entered as a correction (« Ajouté au stock ») into its lot of that date there (a new
 * one when there is none). Refused for an archived product, or at an archived place.
 * @param {StockAddInput} input Product, place, quantity and date.
 * @returns {Promise<{ id: string } | null>} Lot the quantity went into; none without quantity or at 0 (the product only followed).
 */
export async function addToStock(input: StockAddInput): Promise<{ id: string } | null> {
  const data = parseInput(stockAddSchema, input);
  const product = await findOpenProduct(data.productId);
  await assertActive(prisma.stockLocation, data.locationId, 'Emplacement', { field: 'locationId' });
  return prisma.$transaction(async (tx) => {
    await trackProduct(tx, product.id, data.locationId);
    return data.quantity ? addIn(tx, { product, locationId: data.locationId }, data.quantity, data.expiresAt, null, { kind: 'CORRECTION', note: ADDED_NOTE }) : null;
  });
}

/**
 * Follows a product in stock (its mark « Manque » by hand kept), its place by default given when it has none.
 * @param {Tx} tx Transaction.
 * @param {string} productId Product.
 * @param {string | null} locationId Place it is put at.
 * @returns {Promise<void>}
 */
async function trackProduct(tx: Tx, productId: string, locationId: string | null): Promise<void> {
  await tx.shoppingProduct.updateMany({ where: { id: productId, stockTracked: false }, data: { stockTracked: true } });
  if (locationId) await tx.shoppingProduct.updateMany({ where: { id: productId, stockLocationId: null }, data: { stockLocationId: locationId } });
}

/**
 * Locks the lots of a product until the end of the transaction: two writes of its stock at once (an entry, a lot moved
 * or corrected) run one after the other, each reading the lots as the other left them (no lot made twice).
 * @param {Tx} tx Transaction.
 * @param {string} productId Product.
 * @returns {Promise<void>}
 */
const lockProductStock = (tx: Tx, productId: string): Promise<void> => lockUntilCommit(tx, LOCKS.productStock, productId);

/**
 * Reads a lot again under the lock of its product: NOT_FOUND (« Lot introuvable. ») once it is gone.
 * @param {Tx} tx Transaction.
 * @param {StockLot} lot Lot as read before the lock.
 * @returns {Promise<StockLot>} Lot as it is now.
 */
async function lockedLot(tx: Tx, lot: StockLot): Promise<StockLot> {
  await lockProductStock(tx, lot.productId);
  return findOrNotFound(tx.stockLot, lot.id, 'Lot');
}

/**
 * Loads a lot whose product can change: NOT_FOUND (« Lot introuvable. »), or BAD_USER_INPUT when its product is
 * archived (read only).
 * @param {string} id Lot.
 * @returns {Promise<StockLot>} Lot.
 */
async function findOpenLot(id: string): Promise<StockLot> {
  const lot = await orNotFound(prisma.stockLot.findUnique({ where: { id }, include: { product: { select: { archivedAt: true } } } }), 'Lot');
  refuseArchived(lot.product);
  return lot;
}

/**
 * Changes some fields of a lot (`undefined`: unchanged), checked as the whole lot: its place (existing, not newly
 * archived; its history stays where it was made) and its date (its movements take it: once it is gone, what they took
 * goes back to a lot of this date). Landing on the place and date of another lot of its product, it is merged into it
 * (the rule of an entry: one lot per date at a place): its quantity and its movements go there. Read and written under
 * the lock of its product. Refused when its product is archived.
 * @param {string} id Lot.
 * @param {Partial<StockLotInput>} changes Fields given.
 * @returns {Promise<{ id: string }>} The lot it is now: itself, or the lot it was merged into.
 */
export async function updateLot(id: string, changes: Partial<StockLotInput>): Promise<{ id: string }> {
  const found = await findOpenLot(id);
  const { values } = checkedPatch(stockLotSchema, { locationId: found.locationId, expiresAt: formatOptionalDay(found.expiresAt) }, changes);
  if (patchGives(changes, ['locationId'])) await assertActive(prisma.stockLocation, values.locationId, 'Emplacement', { keep: found.locationId, field: 'locationId' });
  const date = parseOptionalDay(values.expiresAt);
  return prisma.$transaction(async (tx) => {
    const lot = await lockedLot(tx, found);
    const same = await tx.stockLot.findFirst({ where: { productId: lot.productId, locationId: values.locationId, expiresAt: date, id: { not: lot.id } }, orderBy: { createdAt: 'asc' } });
    if (same) {
      await tx.stockLot.update({ where: { id: same.id }, data: { quantity: toDecimal(roundNumber(fromDecimal(same.quantity) + fromDecimal(lot.quantity))) } });
      await tx.stockMovement.updateMany({ where: { lotId: lot.id }, data: { lotId: same.id, lotExpiresAt: date } });
      await tx.stockLot.delete({ where: { id: lot.id } });
      return { id: same.id };
    }
    await tx.stockLot.update({ where: { id }, data: givenColumns({ locationId: values.locationId, expiresAt: date }, changes) });
    if (patchGives(changes, ['expiresAt'])) await tx.stockMovement.updateMany({ where: { lotId: id }, data: { lotExpiresAt: date } });
    return { id };
  });
}

/**
 * Sets the quantity of a lot (corrected by hand): the difference with its quantity read under the lock of its product
 * is written as a correction (in, or out of it: emptied, it is removed); the same quantity, nothing. Two corrections
 * in a row, or one while the lot changes, each count from the lot as it then is. Refused when its product is archived.
 * @param {string} id Lot.
 * @param {number} quantity Quantity it has (0 or more).
 * @returns {Promise<number>} Quantity corrected (signed).
 */
export async function setLotQuantity(id: string, quantity: number): Promise<number> {
  const target = parseInput(quantitySchema, quantity);
  const found = await findOpenLot(id);
  return prisma.$transaction(async (tx) => {
    const lot = await lockedLot(tx, found);
    const difference = roundNumber(target - fromDecimal(lot.quantity));
    const source: MoveSource = { kind: 'CORRECTION' };
    if (difference > 0) await addIn(tx, { product: { id: lot.productId }, locationId: lot.locationId }, difference, formatOptionalDay(lot.expiresAt), lot.id, source);
    else if (difference < 0) await takeOut(tx, { productId: lot.productId, locationId: lot.locationId }, -difference, lot.id, source);
    return difference;
  });
}

/**
 * Takes a lot out of the stock: deleted with its movements (its history); the product stays followed in stock (at 0
 * when it was its last lot). Possible even archived.
 * @param {string} id Lot.
 * @returns {Promise<void>}
 */
export async function deleteLot(id: string): Promise<void> {
  await orNotFound(prisma.stockLot.findUnique({ where: { id }, select: { id: true } }), 'Lot');
  await prisma.$transaction([prisma.stockMovement.deleteMany({ where: { lotId: id } }), prisma.stockLot.delete({ where: { id } })]);
}

// Quantities -------------------------------------------------------------------------------------------------------

/** Where a movement comes from. */
interface MoveSource {
  kind: StockMovementKind;
  note?: string | null;
  shoppingItemId?: string | null;
  /** Added by hand from an item of a shopping list (kept when it is unticked). */
  manual?: boolean;
  listId?: string | null;
  checklistItemId?: string | null;
}

/**
 * Puts a quantity in the stock of a product at a place: into a lot given (one of its lots there), else into its lot
 * there of the same date (the oldest; without date: one without date), else a new lot of that date; under the lock of
 * the product (two entries at once never make two lots of a date).
 * @param {Tx} tx Transaction.
 * @param {StockPlace} place Product and place.
 * @param {number} quantity Positive.
 * @param {string | null} expiresAt Date of the lot.
 * @param {string | null} lotId Lot given.
 * @param {MoveSource | null} source Movement; none written when null (a take-back).
 * @returns {Promise<{ id: string }>} Lot it went into.
 */
async function addIn(tx: Tx, { product, locationId }: StockPlace, quantity: number, expiresAt: string | null, lotId: string | null, source: MoveSource | null): Promise<{ id: string }> {
  await lockProductStock(tx, product.id);
  const date = parseOptionalDay(expiresAt);
  const there = { productId: product.id, locationId };
  const lot = lotId ? await orNotFound(tx.stockLot.findFirst({ where: { id: lotId, ...there } }), 'Lot') : await tx.stockLot.findFirst({ where: { ...there, expiresAt: date }, orderBy: { createdAt: 'asc' } });
  const target = lot
    ? await tx.stockLot.update({ where: { id: lot.id }, data: { quantity: toDecimal(roundNumber(fromDecimal(lot.quantity) + quantity)) } })
    : await tx.stockLot.create({ data: { ...there, quantity: toDecimal(roundNumber(quantity)), expiresAt: date } });
  if (source) await tx.stockMovement.create({ data: { ...source, ...there, lotId: target.id, lotExpiresAt: target.expiresAt, quantity: toDecimal(roundNumber(quantity)) } });
  return { id: target.id };
}

/**
 * Takes a quantity out of the stock of a product (at a place, or at every place): from a lot given, else from the lots
 * that expire first (those without date last); empty lots are removed. Takes what there is; each movement is made at
 * the place of its lot; under the lock of the product.
 * @param {Tx} tx Transaction.
 * @param {{ productId: string, locationId?: string | null }} where Product, and its place (omitted: every place).
 * @param {number} quantity Positive.
 * @param {string | null} lotId Lot given.
 * @param {MoveSource | null} source Movement; none written when null (a take-back).
 * @returns {Promise<number>} Quantity taken.
 */
async function takeOut(tx: Tx, where: { productId: string; locationId?: string | null }, quantity: number, lotId: string | null, source: MoveSource | null): Promise<number> {
  await lockProductStock(tx, where.productId);
  const lots = await tx.stockLot.findMany({ where: { ...where, ...(lotId ? { id: lotId } : {}) }, orderBy: LOTS_ORDER });
  if (lotId && !lots.length) throw notFound('Lot');
  let left = quantity;
  for (const lot of lots) {
    if (left <= 0) break;
    const available = fromDecimal(lot.quantity);
    const taken = roundNumber(Math.min(available, left));
    if (taken <= 0) continue;
    left = roundNumber(left - taken);
    if (roundNumber(available - taken) <= 0) await tx.stockLot.delete({ where: { id: lot.id } });
    else await tx.stockLot.update({ where: { id: lot.id }, data: { quantity: toDecimal(roundNumber(available - taken)) } });
    if (source)
      await tx.stockMovement.create({
        data: { ...source, productId: lot.productId, locationId: lot.locationId, lotId: roundNumber(available - taken) <= 0 ? null : lot.id, lotExpiresAt: lot.expiresAt, quantity: toDecimal(-taken) },
      });
  }
  return roundNumber(quantity - left);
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
 * (« added by itself » with « followed »), its place checked only when given.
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
  await prisma.shoppingProduct.update({ where: { id }, data: productStockColumns(values, changes) });
}

/**
 * Adds what was bought (an item of a shopping list) to the stock: its quantity, at a place, until a date; an item
 * without product is first added to the products (followed in stock). Refused for an item of an archived list (or order
 * without list: read only), or sent back (`RETURNED_MESSAGE`).
 * @param {StockPurchaseInput} input Purchase.
 * @returns {Promise<{ id: string }>} Lot it went into.
 */
export async function addPurchase(input: StockPurchaseInput): Promise<{ id: string }> {
  const data = parseInput(stockPurchaseSchema, input);
  // Refused for an item of an archived list, or of an archived order without list, and for an item sent back.
  const item = await findOrNotFound(prisma.shoppingItem, data.shoppingItemId, 'Élément');
  await assertItemBuyable(item);
  if (item.returnedAt) throw fieldError('shoppingItemId', RETURNED_MESSAGE);
  await assertActive(prisma.stockLocation, data.locationId, 'Emplacement', { field: 'locationId' });
  return prisma.$transaction((tx) => storePurchase(tx, data.shoppingItemId, data.quantity, data.locationId, data.expiresAt, true));
}

/**
 * Puts an item of a shopping list in the stock of its product at a place (replaced by another product: that product;
 * an item without product: a product made of it, followed in stock; an archived product: refused).
 * @param {Tx} tx Transaction.
 * @param {string} shoppingItemId Item of the list.
 * @param {number} quantity Quantity.
 * @param {string | null} locationId Place.
 * @param {string | null} expiresAt Date.
 * @param {boolean} manual Added by hand (« Ajouter au stock »): kept when the item is unticked.
 * @returns {Promise<{ id: string }>} Lot it went into.
 */
async function storePurchase(tx: Tx, shoppingItemId: string, quantity: number, locationId: string | null, expiresAt: string | null, manual: boolean): Promise<{ id: string }> {
  const bought = await orNotFound(tx.shoppingItem.findUnique({ where: { id: shoppingItemId }, include: withPeople }), 'Élément');
  const productId = stockedProductId(bought);
  const product = productId
    ? await orNotFound(tx.shoppingProduct.findUnique({ where: { id: productId }, select: { id: true, archivedAt: true } }), 'Produit')
    : await productOfItem(tx, bought, { stockTracked: true });
  refuseArchived(product, 'shoppingItemId');
  await trackProduct(tx, product.id, locationId);
  return addIn(tx, { product, locationId }, quantity, expiresAt ?? formatOptionalDay(bought.expiresAt), null, { kind: 'PURCHASE', shoppingItemId, manual });
}

/**
 * Once an item of a shopping list is ticked as bought: a product followed in stock that goes there by itself is
 * added (its quantity, at its place, until its date; the product received instead of its own when it was replaced);
 * unticked, what it put in the stock is taken back.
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
  const bought = await tx.shoppingItem.findUnique({ where: { id: shoppingItemId }, include: { product: true, replacement: true } });
  const product = bought && (bought.replacement ?? bought.product);
  if (!bought || !product?.stockTracked || !product.autoStock || product.archivedAt) return;
  if (await tx.stockMovement.count({ where: { shoppingItemId, kind: 'PURCHASE' } })) return;
  await storePurchase(tx, shoppingItemId, (fromDecimal(bought.quantity) ?? 0) || 1, product.stockLocationId, null, false);
}

/**
 * Once the purchase of an item changes (its quantity received, the product received instead of its own): what it put
 * in the stock by itself is taken back, then put again as the purchase now is (`syncPurchaseStock`); what was added by
 * hand (« Ajouter au stock ») stays.
 * @param {Tx} tx Transaction.
 * @param {string} shoppingItemId Item of the list, bought.
 * @returns {Promise<void>}
 */
export async function restockPurchase(tx: Tx, shoppingItemId: string): Promise<void> {
  await takeBack(tx, { shoppingItemId, kind: 'PURCHASE', manual: false });
  await syncPurchaseStock(tx, shoppingItemId, true);
}

/**
 * Takes what an item sent back returns out of the stock (« Retour » movements), after giving back what an earlier
 * return of it took: of each product its purchase entered the stock of (its own, or the one received instead), at
 * most what entered (what never entered the stock does not leave it), from the lots that expire first; nothing of an
 * archived product. Without quantity, all that entered.
 * @param {Tx} tx Transaction.
 * @param {string} shoppingItemId Item of the list, bought.
 * @param {number | null} quantity Quantity sent back (none: all of it); null with `cancel`.
 * @param {boolean} [cancel] Only give back what its return took (the return cancelled). Optional. Default = false.
 * @returns {Promise<void>}
 */
export async function returnStock(tx: Tx, shoppingItemId: string, quantity: number | null, cancel = false): Promise<void> {
  await takeBack(tx, { shoppingItemId, kind: 'RETURN' });
  if (cancel) return;
  const entered = await tx.stockMovement.groupBy({ by: ['productId'], where: { shoppingItemId, kind: 'PURCHASE' }, _sum: { quantity: true } });
  let left = quantity ?? Infinity;
  for (const row of entered) {
    const there = Math.min(left, roundNumber(fromDecimal(row._sum.quantity) ?? 0));
    if (there <= 0) continue;
    left = roundNumber(left - (await consumeProduct(tx, row.productId, there, { kind: 'RETURN', shoppingItemId })));
  }
}

/**
 * What buying an item does to the product that receives it (its own, or the one received instead), the same
 * everywhere: bought, it keeps the date and the price and is no longer marked missing by hand; no longer bought (the
 * item unticked, or another product received instead), its own product is marked missing again (`MISSING_AGAIN`),
 * never a product received instead (it was not the need of the item); its date and price of last purchase kept.
 * @param {Tx} tx Transaction.
 * @param {string} productId Product receiving the purchase.
 * @param {{ unitPrice: Prisma.Decimal | null, own: boolean }} item Price of the item (none: its last price kept), and whether the product is its own (not one received instead).
 * @param {boolean} bought Bought by it, or no longer.
 * @param {Date} at Moment of the purchase.
 * @returns {Promise<void>}
 */
export async function productPurchaseEffects(tx: Tx, productId: string, { unitPrice, own }: { unitPrice: Prisma.Decimal | null; own: boolean }, bought: boolean, at: Date): Promise<void> {
  if (bought) await tx.shoppingProduct.update({ where: { id: productId }, data: { missing: false, lastPurchasedAt: at, ...(unitPrice !== null ? { lastPrice: unitPrice } : {}) } });
  // No longer bought: its own product marked missing again (renewed regularly, not followed in stock).
  else if (own) await tx.shoppingProduct.updateMany({ where: { id: productId, ...MISSING_AGAIN }, data: { missing: true } });
}

/**
 * What buying an item does (ticked on its list, or its delivery received), the same everywhere: a product followed
 * in stock that goes there by itself is added (taken back when unticked); the product that received it follows
 * (`productPurchaseEffects`: its own, or the one received instead).
 * @param {Tx} tx Transaction.
 * @param {{ id: string, productId: string | null, replacementId: string | null, unitPrice: Prisma.Decimal | null }} item Item of a shopping list (unticked: as it was, its replacement with it).
 * @param {boolean} purchased Bought or not.
 * @param {Date} now Moment of the purchase.
 * @returns {Promise<void>}
 */
export async function purchaseEffects(tx: Tx, item: { id: string; productId: string | null; replacementId: string | null; unitPrice: Prisma.Decimal | null }, purchased: boolean, now: Date): Promise<void> {
  await syncPurchaseStock(tx, item.id, purchased);
  const productId = stockedProductId(item);
  if (productId) await productPurchaseEffects(tx, productId, { unitPrice: item.unitPrice, own: !item.replacementId }, purchased, now);
}

/**
 * Takes back what movements of a source did (an item unticked): their quantities given back (or taken back) to their
 * own lots, or to a lot of the same date at their place once theirs is gone (taken back: from the lots of their place
 * first, then elsewhere), the movements removed, no correction
 * written (what was never done leaves no trace; a correction typed by hand stays). Those added by hand from a purchase
 * are left out by the caller (`manual: false`); some kind only when given (`kind`).
 * @param {Tx} tx Transaction.
 * @param {{ shoppingItemId?: string, checklistItemId?: string, manual?: boolean, kind?: StockMovementKind }} where Source.
 * @returns {Promise<void>}
 */
async function takeBack(tx: Tx, where: { shoppingItemId?: string; checklistItemId?: string; manual?: boolean; kind?: StockMovementKind }): Promise<void> {
  const movements = await tx.stockMovement.findMany({ where, include: { product: { select: { id: true } }, lot: { select: { id: true, locationId: true } } } });
  for (const movement of movements) {
    const quantity = fromDecimal(movement.quantity);
    // Its own lot while it is there (wherever it was moved to); gone (emptied, removed), a lot of its date at its place.
    const lotId = movement.lot?.id ?? null;
    if (quantity > 0) {
      // What its lot no longer holds (used since) comes from the lots that expire first at its place, then elsewhere.
      let left = lotId ? roundNumber(quantity - (await takeOut(tx, { productId: movement.productId }, quantity, lotId, null))) : quantity;
      if (left > 0) left = roundNumber(left - (await takeOut(tx, { productId: movement.productId, locationId: movement.locationId }, left, null, null)));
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
  // Only those renewed regularly and followed in stock can be missing by their stock.
  const inStock = await quantitiesInStock(products.filter((product) => product.renewal === 'REGULAR' && product.stockTracked).map((product) => product.id));
  return products.map((product) => isMissing(product, inStock.get(product.id) ?? 0));
}

// Lists and checklists ------------------------------------------------------------------------------------------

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
 * Uses a list (times a multiplier): its items used up that are products, the lists it contains unfolded (their
 * multipliers multiplied down the tree) and the quantities of a product added, take their quantities out of the stock.
 * Refused on an archived list, or a draft (`DRAFT_LIST_USED_MESSAGE`).
 * @param {string} listId List.
 * @param {number} multiplier Times.
 * @returns {Promise<{ taken: number, short: string[] }>} Products taken, and those short of stock (by the label of their first item).
 */
export async function useList(listId: string, multiplier: number): Promise<{ taken: number; short: string[] }> {
  const times = parseInput(newListMultiplierSchema, multiplier);
  const list = await orNotFound(prisma.list.findUnique({ where: { id: listId }, select: { archivedAt: true, draft: true } }), 'Liste');
  refuseArchived(list);
  if (list.draft) throw clientError('BAD_USER_INPUT', DRAFT_LIST_USED_MESSAGE);
  const wanted = usedProducts(await partsOf([{ listId, multiplier: times }]));
  return prisma.$transaction(async (tx) => {
    let taken = 0;
    const short: string[] = [];
    for (const [productId, { label, quantity }] of wanted) {
      const done = await consumeProduct(tx, productId, quantity, { kind: 'CONSUMPTION', listId });
      if (done > 0) taken += 1;
      if (done < quantity) short.push(label);
    }
    return { taken, short };
  });
}

/**
 * What using unfolded items of lists takes from the stock: the items used up that are products with a quantity, the
 * quantities of a product added, in the order of their first item.
 * @param {readonly ListPart[]} parts Items of the lists, unfolded and multiplied.
 * @returns {Map<string, { label: string, quantity: number }>} Quantity of each product, with the label of its first item.
 */
export function usedProducts(parts: readonly ListPart[]): Map<string, { label: string; quantity: number }> {
  const wanted = new Map<string, { label: string; quantity: number }>();
  for (const part of parts) {
    if (!part.consumable || !part.productId || part.quantity === null) continue;
    const sum = wanted.get(part.productId);
    if (sum) sum.quantity = roundNumber(sum.quantity + part.quantity);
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
