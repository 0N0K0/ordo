import { RETURN_OVER_MESSAGE, RETURNED_MESSAGE, stockedProductId, type ShoppingPurchaseInput, shoppingPurchaseSchema, type ShoppingReturnInput, shoppingReturnSchema } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import type { ShoppingItem } from '../../generated/prisma/client';
import { clientError, fieldError } from '../../graphql/errors';
import { assertActive } from '../core/archive';
import { fromDecimal, toDecimal } from '../core/decimal';
import { findOrNotFound } from '../core/lookup';
import { checkedPatch, givenColumns, patchGives } from '../core/patch';
import { assertItemBuyable, lockedUnderHolder } from './holders';
import { productPurchaseEffects, purchaseEffects, restockPurchase, returnStock } from './stock';

// What was bought of an item, once bought (on its list, or received with its delivery): ticked or unticked, missing
// from its delivery, the quantity received and the product received instead of its own, sent back. Every write is made
// under the lock of the items of its holder (its list, or its order without list), the item read again after it;
// allowed on a closed list (as ticking), refused on an archived one.

/** Message refusing « Manquant » for an item that no delivery brings. */
export const MISSING_WITHOUT_DELIVERY = 'Seul un élément d’une livraison peut manquer : mettez-le dans une livraison.';

/** Message refusing to change the purchase of an item not bought yet. */
export const NOT_BOUGHT_MESSAGE = 'Pas encore acheté : cochez-le acheté d’abord.';

/** Message refusing « Manquant » for an item bought (received). */
export const MISSING_BOUGHT_MESSAGE = 'Décochez l’élément d’abord : il est acheté.';

/** Message refusing to change the quantity typed by hand of an item bought (what was bought stays). */
export const BOUGHT_QUANTITY_MESSAGE = 'Déjà acheté : décochez l’élément pour changer sa quantité.';

/** Message refusing a product received instead of another of another unit, or a change of the unit of an item replaced. */
export const REPLACEMENT_UNIT_MESSAGE = 'Le produit reçu à la place et l’élément doivent avoir la même unité.';

/** Message refusing to replace an item by its own product. */
export const SAME_PRODUCT_MESSAGE = 'C’est déjà son produit : choisissez-en un autre.';

/**
 * Ticks an item as bought (with what it is to buy now: its quantity, and what it takes of the stock now; no longer
 * missing from its delivery) or unticks it (without quantity, stock taken nor replacement), with what buying does (`purchaseEffects`). Unticking an item sent back is
 * refused (`RETURNED_MESSAGE`). In the transaction of the caller, under the lock of its holder.
 * @param {ShoppingItem} item Item, read under the lock.
 * @param {{ quantity: number | null, stockTaken: number | null } | null} bought What it is bought for and what it took of the stock then (`taken` of `itemsToBuy`), or null to untick it (both emptied).
 * @param {Date} now Moment of the purchase.
 * @returns {Promise<ShoppingItem>} Item.
 */
export async function writePurchased(item: ShoppingItem, bought: { quantity: number | null; stockTaken: number | null } | null, now: Date): Promise<ShoppingItem> {
  if (!bought && item.returnedAt) throw clientError('BAD_USER_INPUT', RETURNED_MESSAGE);
  const updated = await prisma.shoppingItem.update({
    where: { id: item.id },
    data: bought
      ? { purchasedAt: now, quantity: toDecimal(bought.quantity), stockTaken: toDecimal(bought.stockTaken), missingFromDelivery: false }
      : { purchasedAt: null, quantity: null, stockTaken: null, replacementId: null },
  });
  // Unticked: the product that received it until now (the one received instead, when it was replaced) follows.
  await purchaseEffects(prisma, bought ? updated : { ...updated, replacementId: item.replacementId }, Boolean(bought), now);
  return updated;
}

/**
 * Runs a write of the purchase of an item under the lock of its holder, the item read again after it; refused when its
 * list (or its order without list) is archived, or its list a draft (`assertItemBuyable`).
 * @param {string} id Item.
 * @param {(item: ShoppingItem) => Promise<T>} work Write.
 * @returns {Promise<T>} What the write gives.
 */
async function underItemLock<T>(id: string, work: (item: ShoppingItem) => Promise<T>): Promise<T> {
  const item = await findOrNotFound(prisma.shoppingItem, id, 'Élément');
  await assertItemBuyable(item);
  return inTransaction(async () => {
    return work(await lockedUnderHolder(item.holderId, () => findOrNotFound(prisma.shoppingItem, id, 'Élément')));
  });
}

/**
 * Marks an item of a delivery « Manquant » (its delivery did not bring it: not bought, to buy again, what it wants
 * intact) or not. Refused for an item in no delivery (`MISSING_WITHOUT_DELIVERY`), sent back (`RETURNED_MESSAGE`) or
 * bought (`MISSING_BOUGHT_MESSAGE`: unticked first).
 * @param {string} id Item.
 * @param {boolean} missing Missing or not.
 * @returns {Promise<ShoppingItem>} Item.
 */
export function setItemMissing(id: string, missing: boolean): Promise<ShoppingItem> {
  return underItemLock(id, async (item) => {
    if (item.missingFromDelivery === missing) return item;
    if (missing && !item.deliveryId) throw clientError('BAD_USER_INPUT', MISSING_WITHOUT_DELIVERY);
    if (missing && item.returnedAt) throw clientError('BAD_USER_INPUT', RETURNED_MESSAGE);
    if (missing && item.purchasedAt) throw clientError('BAD_USER_INPUT', MISSING_BOUGHT_MESSAGE);
    return prisma.shoppingItem.update({ where: { id }, data: { missingFromDelivery: missing } });
  });
}

/**
 * Refuses a change of the purchase of an item not bought (`NOT_BOUGHT_MESSAGE`) or sent back (`RETURNED_MESSAGE`).
 * @param {ShoppingItem} item Item, read under the lock.
 * @returns {void}
 */
function assertPurchaseChangeable(item: ShoppingItem): void {
  if (!item.purchasedAt) throw clientError('BAD_USER_INPUT', NOT_BOUGHT_MESSAGE);
  if (item.returnedAt) throw clientError('BAD_USER_INPUT', RETURNED_MESSAGE);
}

/**
 * Changes the purchase of an item bought (`undefined`: unchanged): the quantity received, the product received instead
 * of its own (« Remplacé par… »: a product of the workspace, not newly archived, never its own, of the unit of the
 * item: `REPLACEMENT_UNIT_MESSAGE`; null: its own again). What its purchase put in the stock by itself follows
 * (`restockPurchase`); the product receiving it changed, the one it leaves is no longer bought by it and the one it
 * goes to is (`productPurchaseEffects`, as an untick and a tick). Refused for an item not bought, or sent back.
 * @param {string} id Item.
 * @param {Partial<ShoppingPurchaseInput>} changes Fields given.
 * @returns {Promise<ShoppingItem>} Item.
 */
export function updatePurchase(id: string, changes: Partial<ShoppingPurchaseInput>): Promise<ShoppingItem> {
  return underItemLock(id, async (item) => {
    assertPurchaseChangeable(item);
    const { values } = checkedPatch(shoppingPurchaseSchema, { quantity: fromDecimal(item.quantity), replacementId: item.replacementId }, changes);
    const replaced = patchGives(changes, ['replacementId']) && values.replacementId !== item.replacementId ? values.replacementId : undefined;
    if (replaced) {
      if (replaced === item.productId) throw fieldError('replacementId', SAME_PRODUCT_MESSAGE);
      await assertActive(prisma.shoppingProduct, replaced, 'Produit', { field: 'replacementId', missingField: 'replacementId' });
      const product = await prisma.shoppingProduct.findUniqueOrThrow({ where: { id: replaced }, select: { unitId: true } });
      if (product.unitId !== item.unitId) throw fieldError('replacementId', REPLACEMENT_UNIT_MESSAGE);
    }
    const updated = await prisma.shoppingItem.update({ where: { id }, data: givenColumns({ quantity: toDecimal(values.quantity), replacementId: values.replacementId }, changes) });
    // The product receiving it changed: the one it leaves as when unticked, the one it goes to as when ticked.
    const [before, after] = [stockedProductId(item), stockedProductId(updated)];
    if (before !== after) {
      if (before) await productPurchaseEffects(prisma, before, { unitPrice: item.unitPrice, own: before === item.productId }, false, item.purchasedAt!);
      if (after) await productPurchaseEffects(prisma, after, { unitPrice: item.unitPrice, own: after === item.productId }, true, item.purchasedAt!);
    }
    await restockPurchase(prisma, id);
    return updated;
  });
}

/**
 * Sends an item bought back to the store, or changes its return (`undefined`: unchanged): how much (none: all of it;
 * never more than bought, 1 without quantity: `RETURN_OVER_MESSAGE`), the treasury entry of its refund (one of the workspace, not newly
 * archived; null: none). What its purchase put in the stock leaves it for the quantity sent back (`returnStock`, a
 * « Retour » movement). A first return is made on the day it is saved, for all of it when no quantity is given.
 * @param {string} id Item.
 * @param {Partial<ShoppingReturnInput>} changes Fields given.
 * @returns {Promise<ShoppingItem>} Item.
 */
export function setItemReturn(id: string, changes: Partial<ShoppingReturnInput>): Promise<ShoppingItem> {
  return underItemLock(id, async (item) => {
    if (!item.purchasedAt) throw clientError('BAD_USER_INPUT', NOT_BOUGHT_MESSAGE);
    const stored = item.returnedAt ? { quantity: fromDecimal(item.returnedQuantity), refundEntryId: item.refundEntryId } : { quantity: null, refundEntryId: null };
    const { values } = checkedPatch(shoppingReturnSchema, stored, changes);
    // Never more than bought (1 without quantity: the item itself).
    if (values.quantity !== null && values.quantity > (fromDecimal(item.quantity) ?? 1)) throw fieldError('quantity', RETURN_OVER_MESSAGE);
    if (patchGives(changes, ['refundEntryId'])) await assertActive(prisma.treasuryEntry, values.refundEntryId, 'Mouvement', { keep: item.refundEntryId, field: 'refundEntryId', missingField: 'refundEntryId' });
    const first = !item.returnedAt;
    // A first return writes all of it; a change, the fields given only.
    const given = givenColumns({ quantity: toDecimal(values.quantity), refundEntryId: values.refundEntryId }, first ? { quantity: true, refundEntryId: true } : changes);
    const updated = await prisma.shoppingItem.update({
      where: { id },
      data: { ...(first && { returnedAt: new Date() }), ...('quantity' in given && { returnedQuantity: given.quantity }), ...('refundEntryId' in given && { refundEntryId: given.refundEntryId }) },
    });
    if ('quantity' in given) await returnStock(prisma, id, values.quantity);
    return updated;
  });
}

/**
 * Cancels the return of an item: what it took out of the stock goes back (to its lots), its quantity and its refund
 * are forgotten (the treasury entry stays).
 * @param {string} id Item.
 * @returns {Promise<ShoppingItem>} Item.
 */
export function cancelItemReturn(id: string): Promise<ShoppingItem> {
  return underItemLock(id, async (item) => {
    if (!item.returnedAt) return item;
    await returnStock(prisma, id, null, true);
    return prisma.shoppingItem.update({ where: { id }, data: { returnedAt: null, returnedQuantity: null, refundEntryId: null } });
  });
}
