import { beforeEach, describe, expect, it } from 'vitest';
import { RETURN_OVER_MESSAGE, RETURNED_MESSAGE } from '@ordo/shared';
import { prisma, unscopedPrisma } from '../src/db';
import { itemsToBuy } from '../src/services/shopping/list-stock';
import { NOTHING_TO_BUY_MESSAGE } from '../src/services/shopping/list-parts';
import { createDelivery, createOrder, deleteDelivery, deleteOrder, setDeliveryReceived, updateDelivery } from '../src/services/shopping/orders';
import { cancelItemReturn, MISSING_BOUGHT_MESSAGE, MISSING_WITHOUT_DELIVERY, REPLACEMENT_UNIT_MESSAGE, NOT_BOUGHT_MESSAGE, SAME_PRODUCT_MESSAGE, setItemMissing, setItemReturn, updatePurchase } from '../src/services/shopping/purchases';
import { addItem, addProducts, createShoppingList, deleteItem, deleteShoppingList, setItemPurchased, updateItem } from '../src/services/shopping/shopping';
import { addPurchase, addToStock } from '../src/services/shopping/stock';
import { createWorkspace, deleteWorkspace } from '../src/services/workspaces/workspaces';
import { quantitiesInStock } from '../src/services/shopping/stock-quantities';
import { createAccount } from '../src/services/treasury/treasury';
import { moveEntriesIntoSplit } from '../src/services/treasury/treasury-moves';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { createEntry, EMPTY_ENTRY, parisAt } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace, needOf } from './database';

// Reception item by item and returns (`docs/business-rules/supplies/shopping.md`, « Réception élément par élément » and
// « Retours »): an item of a delivery is received as planned, « Manquant » (to buy again, its need intact) or replaced
// by another product (whose stock receives it); an item sent back leaves the stock and is linked to its refund.

let workspace: WorkspaceScope;

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/** An order without store, number nor link, of the 11th of December. */
const ORDER = { storeId: null, date: '2026-12-11', number: null, url: null, itemIds: [] };

/** A delivery without anything but its items. */
const DELIVERY = { label: null, trackingUrl: null, pickup: false, windowFrom: null, windowTo: null, address: null, lat: null, lon: null };

/** An item of its own, without anything but its label and its quantity typed by hand. */
const ITEM = { categoryId: null, storeId: null, url: null, note: null, unitId: null, unitPrice: null };

beforeEach(async () => {
  freezeAt(parisAt('2026-12-11', 9));
  workspace = await freshWorkspace();
});

/**
 * Message of the refusal of a write.
 * @param {() => Promise<unknown>} write Write.
 * @returns {Promise<string>} Message (none: not refused).
 */
const refusal = (write: () => Promise<unknown>): Promise<string> =>
  inWorkspace(write).then(
    () => '',
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );

/**
 * A product followed in stock, added there by itself once bought, with what is in stock.
 * @param {string} label Label.
 * @param {number} inStock Quantity in stock.
 * @returns {Promise<string>} Product.
 */
async function trackedProduct(label: string, inStock: number): Promise<string> {
  const product = await prisma.shoppingProduct.create({ data: { label, stockTracked: true, autoStock: true } });
  if (inStock) await addToStock({ productId: product.id, locationId: null, quantity: inStock, expiresAt: null });
  return product.id;
}

/**
 * An order of a list with one delivery of some products of the list, each item wanting 4.
 * @param {string[]} productIds Products.
 * @returns {Promise<{ shoppingListId: string, delivery: string, items: Map<string, string> }>} List, delivery, items by product.
 */
async function deliveredList(productIds: string[]): Promise<{ shoppingListId: string; delivery: string; items: Map<string, string> }> {
  const list = await createShoppingList({ label: 'Drive', taskIds: [], missing: false });
  await addProducts({ shoppingListId: list.id }, productIds);
  const rows = await prisma.shoppingItem.findMany({ where: { shoppingListId: list.id }, select: { id: true, productId: true } });
  for (const row of rows) await updateItem(row.id, { typedQuantity: 4 });
  const order = await createOrder(list.id, { ...ORDER, itemIds: rows.map((row) => row.id) });
  const delivery = await createDelivery(order.id, { ...DELIVERY, itemIds: rows.map((row) => row.id) });
  return { shoppingListId: list.id, delivery: delivery.id, items: new Map(rows.map((row) => [row.productId!, row.id])) };
}

/**
 * Quantity in stock of a product, all places together.
 * @param {string} productId Product.
 * @returns {Promise<number>} Quantity.
 */
const stockOf = async (productId: string): Promise<number> => (await quantitiesInStock([productId])).get(productId) ?? 0;

describe('réception élément par élément', () => {
  it('leaves out of the reception an item with 0 typed by hand, and refuses to tick it bought', async () => {
    const { milk, rice, delivery, items } = await inWorkspace(async () => {
      const milk = await trackedProduct('Lait', 0);
      const rice = await trackedProduct('Riz', 0);
      return { milk, rice, ...(await deliveredList([milk, rice])) };
    });
    await inWorkspace(() => updateItem(items.get(milk)!, { typedQuantity: 0 }));
    // Nothing to buy: never ticked with 0, the rice received.
    expect(await inWorkspace(() => setDeliveryReceived(delivery, true))).toEqual([items.get(rice)!]);
    expect(await refusal(() => setItemPurchased(items.get(milk)!, true))).toBe(NOTHING_TO_BUY_MESSAGE);
  });

  it('receives a delivery in part: the missing one stays to buy with its need, the others enter the stock', async () => {
    const { milk, rice, delivery, shoppingListId, items } = await inWorkspace(async () => {
      const milk = await trackedProduct('Lait', 0);
      const rice = await trackedProduct('Riz', 0);
      return { milk, rice, ...(await deliveredList([milk, rice])) };
    });
    const milkItem = items.get(milk)!;
    const riceItem = items.get(rice)!;
    await inWorkspace(() => setItemMissing(milkItem, true));
    const ticked = await inWorkspace(() => setDeliveryReceived(delivery, true));
    // The missing milk is not received: only the rice is ticked, and enters the stock.
    expect(ticked).toEqual([riceItem]);
    const after = await inWorkspace(async () => ({
      milk: await prisma.shoppingItem.findUniqueOrThrow({ where: { id: milkItem } }),
      toBuy: await itemsToBuy([shoppingListId]),
      milkStock: await stockOf(milk),
      riceStock: await stockOf(rice),
    }));
    expect(after.milk).toMatchObject({ purchasedAt: null, missingFromDelivery: true, deliveryId: delivery });
    // Its need intact: still 4 to buy.
    expect(after.toBuy.get(milkItem)?.quantity).toBe(4);
    expect([after.milkStock, after.riceStock]).toEqual([0, 4]);
  });

  it('refuses « Manquant » for an item received: unticked first, it can be; ticked again, it is no longer missing', async () => {
    const { milk, delivery, items } = await inWorkspace(async () => {
      const milk = await trackedProduct('Lait', 0);
      return { milk, ...(await deliveredList([milk])) };
    });
    const item = items.get(milk)!;
    await inWorkspace(() => setDeliveryReceived(delivery, true));
    expect(await inWorkspace(() => stockOf(milk))).toBe(4);
    expect(await refusal(() => setItemMissing(item, true))).toBe(MISSING_BOUGHT_MESSAGE);
    await inWorkspace(() => setItemPurchased(item, false));
    await inWorkspace(() => setItemMissing(item, true));
    expect(await inWorkspace(() => prisma.shoppingItem.findUniqueOrThrow({ where: { id: item } }))).toMatchObject({ purchasedAt: null, quantity: null, missingFromDelivery: true });
    // What its purchase put in the stock by itself is taken back.
    expect(await inWorkspace(() => stockOf(milk))).toBe(0);
    await inWorkspace(() => setItemPurchased(item, true));
    expect(await inWorkspace(() => prisma.shoppingItem.findUniqueOrThrow({ where: { id: item } }))).toMatchObject({ missingFromDelivery: false });
  });

  it('refuses « Manquant » out of a delivery; leaving its delivery, or the delivery deleted, clears it', async () => {
    const { item, order } = await inWorkspace(async () => {
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      const bread = await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Pain', typedQuantity: 1 });
      const loose = await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Sel', typedQuantity: 1 });
      const order = await createOrder(list.id, { ...ORDER, itemIds: [bread.id, loose.id] });
      const delivery = await createDelivery(order.id, { ...DELIVERY, itemIds: [bread.id] });
      expect(await refusal(() => setItemMissing(loose.id, true))).toBe(MISSING_WITHOUT_DELIVERY);
      expect(delivery.id).toBeTruthy();
      return { item: bread.id, order: order.id };
    });
    await inWorkspace(() => setItemMissing(item, true));
    const other = await inWorkspace(() => createDelivery(order, { ...DELIVERY, itemIds: [] }));
    await inWorkspace(() => updateDelivery(other.id, { itemIds: [item] }));
    expect(await inWorkspace(() => prisma.shoppingItem.findUniqueOrThrow({ where: { id: item } }))).toMatchObject({ deliveryId: other.id, missingFromDelivery: false });
    await inWorkspace(() => setItemMissing(item, true));
    await inWorkspace(() => deleteDelivery(other.id));
    expect(await inWorkspace(() => prisma.shoppingItem.findUniqueOrThrow({ where: { id: item } }))).toMatchObject({ deliveryId: null, missingFromDelivery: false });
    // The database refuses « Manquant » once bought.
    await expect(inWorkspace(() => prisma.shoppingItem.update({ where: { id: item }, data: { missingFromDelivery: true, purchasedAt: new Date() } }))).rejects.toThrow();
  });

  it('changes the quantity received: the stock follows', async () => {
    const { milk, delivery, items } = await inWorkspace(async () => {
      const milk = await trackedProduct('Lait', 0);
      return { milk, ...(await deliveredList([milk])) };
    });
    await inWorkspace(() => setDeliveryReceived(delivery, true));
    await inWorkspace(() => updatePurchase(items.get(milk)!, { quantity: 3 }));
    expect(await inWorkspace(() => stockOf(milk))).toBe(3);
    await expect(inWorkspace(() => updatePurchase(items.get(milk)!, { quantity: 0 }))).rejects.toMatchObject({ extensions: { fields: { quantity: 'Quantité positive attendue.' } } });
  });

  it('replaces a product by another: the other receives the stock, the need of the list is met', async () => {
    const { milk, organic, delivery, shoppingListId, items } = await inWorkspace(async () => {
      const milk = await trackedProduct('Lait', 0);
      const organic = await trackedProduct('Lait bio', 0);
      return { milk, organic, ...(await deliveredList([milk])) };
    });
    const item = items.get(milk)!;
    expect(await refusal(() => updatePurchase(item, { replacementId: organic }))).toBe(NOT_BOUGHT_MESSAGE);
    await inWorkspace(() => prisma.shoppingItem.update({ where: { id: item }, data: { unitPrice: 1.2 } }));
    await inWorkspace(() => setDeliveryReceived(delivery, true));
    expect(await refusal(() => updatePurchase(item, { replacementId: milk }))).toBe(SAME_PRODUCT_MESSAGE);
    // Another unit: refused (the stock and what it claims are counted in the unit of the item).
    const litre = await inWorkspace(async () => (await prisma.shoppingUnit.create({ data: { label: 'litre test' } })).id);
    const other = await inWorkspace(async () => (await prisma.shoppingProduct.create({ data: { label: 'Lait en litres', unitId: litre } })).id);
    expect(await refusal(() => updatePurchase(item, { replacementId: other }))).toBe(REPLACEMENT_UNIT_MESSAGE);
    await inWorkspace(() => updatePurchase(item, { replacementId: organic }));
    const after = await inWorkspace(async () => ({ milk: await stockOf(milk), organic: await stockOf(organic), product: await prisma.shoppingProduct.findUniqueOrThrow({ where: { id: organic } }) }));
    expect([after.milk, after.organic]).toEqual([0, 4]);
    // The product received is bought as by a tick: its last purchase and its price.
    expect(after.product.lastPurchasedAt).not.toBeNull();
    expect(Number(after.product.lastPrice)).toBe(1.2);
    // 4 of milk put in the stock by hand and a new item of milk asking for 4: the replaced purchase claims nothing of the
    // milk's stock (what entered the other product's stock is not counted as milk): the stock covers the new item.
    const again = await inWorkspace(async () => {
      await addToStock({ productId: milk, locationId: null, quantity: 4, expiresAt: null });
      const added = await addItem({ shoppingListId }, { ...ITEM, label: 'Lait', typedQuantity: null });
      await prisma.shoppingItem.update({ where: { id: added.id }, data: { productId: milk } });
      await needOf(added.id, 4);
      return added.id;
    });
    expect((await inWorkspace(() => itemsToBuy([shoppingListId]))).get(again)?.quantity).toBe(0);
    // A new item of organic milk asking for 4: the replaced purchase claims the 4 it put in the organic stock, as an item
    // of it: still 4 to buy.
    const organicItem = await inWorkspace(async () => {
      const added = await addItem({ shoppingListId }, { ...ITEM, label: 'Lait bio', typedQuantity: null });
      await prisma.shoppingItem.update({ where: { id: added.id }, data: { productId: organic } });
      await needOf(added.id, 4);
      return added.id;
    });
    expect((await inWorkspace(() => itemsToBuy([shoppingListId]))).get(organicItem)?.quantity).toBe(4);
    // Replaced, its unit does not change.
    expect(await refusal(() => updateItem(item, { unitId: litre }))).toBe(REPLACEMENT_UNIT_MESSAGE);
    // Unticked: the replacement goes, the stock of the other product is taken back.
    await inWorkspace(() => setItemPurchased(item, false));
    expect(await inWorkspace(() => prisma.shoppingItem.findUniqueOrThrow({ where: { id: item } }))).toMatchObject({ replacementId: null });
    expect(await inWorkspace(() => stockOf(organic))).toBe(0);
  });

  it('never marks again missing a product received instead: it was not the need of the item', async () => {
    const { milk, raw, delivery, items } = await inWorkspace(async () => {
      const milk = await trackedProduct('Lait', 0);
      // Renewed regularly, not followed in stock: marked missing by hand.
      const raw = (await prisma.shoppingProduct.create({ data: { label: 'Lait cru', missing: true } })).id;
      return { milk, raw, ...(await deliveredList([milk])) };
    });
    const item = items.get(milk)!;
    await inWorkspace(() => setDeliveryReceived(delivery, true));
    await inWorkspace(() => updatePurchase(item, { replacementId: raw }));
    expect((await inWorkspace(() => prisma.shoppingProduct.findUniqueOrThrow({ where: { id: raw } }))).missing).toBe(false);
    await inWorkspace(() => setItemPurchased(item, false));
    expect((await inWorkspace(() => prisma.shoppingProduct.findUniqueOrThrow({ where: { id: raw } }))).missing).toBe(false);
  });

  it('receives under the lock of the list: two receptions at once buy an item once; « Manquant » at once with one, one of them', async () => {
    const { milk, delivery, items } = await inWorkspace(async () => {
      const milk = await trackedProduct('Lait', 0);
      return { milk, ...(await deliveredList([milk])) };
    });
    const item = items.get(milk)!;
    await inWorkspace(() => Promise.allSettled([setDeliveryReceived(delivery, true), setDeliveryReceived(delivery, true)]));
    expect(await inWorkspace(() => prisma.stockMovement.count({ where: { shoppingItemId: item } }))).toBe(1);
    expect(await inWorkspace(() => stockOf(milk))).toBe(4);
    await inWorkspace(() => setDeliveryReceived(delivery, false));
    await inWorkspace(() => setItemPurchased(item, false));
    await inWorkspace(() => Promise.allSettled([setDeliveryReceived(delivery, true), setItemMissing(item, true)]));
    const after = await inWorkspace(async () => ({ item: await prisma.shoppingItem.findUniqueOrThrow({ where: { id: item } }), stock: await stockOf(milk) }));
    // Whatever came first: received (« Manquant » then refused, 4 in stock), or missing (left out of the reception,
    // nothing in stock), never both.
    expect(after.item.missingFromDelivery ? [after.item.purchasedAt, after.stock] : [Boolean(after.item.purchasedAt), after.stock]).toEqual(after.item.missingFromDelivery ? [null, 0] : [true, 4]);
  });
});

describe('suppressions autour d’un élément manquant', () => {
  /**
   * An item marked « Manquant » in a delivery of an order of a list, or of an order without list.
   * @param {boolean} withList Of an order of a list.
   * @returns {Promise<{ shoppingListId: string | null, orderId: string, item: string }>} List, order and item.
   */
  const missingItem = async (withList: boolean): Promise<{ shoppingListId: string | null; orderId: string; item: string }> => {
    const list = withList ? await createShoppingList({ label: 'Drive', taskIds: [], missing: false }) : null;
    const listed = list && (await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Pain', typedQuantity: 1 }));
    const order = await createOrder(list?.id ?? null, { ...ORDER, itemIds: listed ? [listed.id] : [] });
    const item = listed ?? (await addItem({ orderId: order.id }, { ...ITEM, label: 'Pain', typedQuantity: 1 }));
    await createDelivery(order.id, { ...DELIVERY, itemIds: [item.id] });
    await setItemMissing(item.id, true);
    return { shoppingListId: list?.id ?? null, orderId: order.id, item: item.id };
  };

  it('deletes a list, an order without list, an order of a list, a workspace holding it', async () => {
    const ofList = await inWorkspace(() => missingItem(true));
    await inWorkspace(() => deleteShoppingList(ofList.shoppingListId!));
    expect(await inWorkspace(() => prisma.shoppingItem.count({ where: { id: ofList.item } }))).toBe(0);
    const own = await inWorkspace(() => missingItem(false));
    await inWorkspace(() => deleteOrder(own.orderId));
    expect(await inWorkspace(() => prisma.shoppingItem.count({ where: { id: own.item } }))).toBe(0);
    // An order of a list deleted: its item stays on the list, without delivery, no longer missing.
    const kept = await inWorkspace(() => missingItem(true));
    await inWorkspace(() => deleteOrder(kept.orderId));
    expect(await inWorkspace(() => prisma.shoppingItem.findUniqueOrThrow({ where: { id: kept.item } }))).toMatchObject({ deliveryId: null, missingFromDelivery: false });
    await inWorkspace(() => deleteItem(kept.item));
    // A whole workspace (another one stays), with its missing item.
    const other = await createWorkspace({ label: `Manquant ${Date.now()}`, kind: 'PRO' });
    const { item } = await runInWorkspace({ id: other.id, kind: other.kind }, () => missingItem(true));
    await deleteWorkspace(other.id);
    expect(await unscopedPrisma.shoppingItem.count({ where: { id: item } })).toBe(0);
  });
});

describe('retours', () => {
  it('sends a part back: it leaves the stock, the other items of the product keep what they had to buy', async () => {
    const { milk, delivery, shoppingListId, items } = await inWorkspace(async () => {
      const milk = await trackedProduct('Lait', 0);
      return { milk, ...(await deliveredList([milk])) };
    });
    const item = items.get(milk)!;
    await inWorkspace(() => setDeliveryReceived(delivery, true));
    const other = await inWorkspace(async () => {
      const added = await addItem({ shoppingListId }, { ...ITEM, label: 'Lait', typedQuantity: 3 });
      await prisma.shoppingItem.update({ where: { id: added.id }, data: { productId: milk } });
      return added.id;
    });
    // 4 bought and in stock, all claimed by the purchase: the other wants 3, 3 to buy.
    expect((await inWorkspace(() => itemsToBuy([shoppingListId]))).get(other)?.quantity).toBe(3);
    expect(await refusal(() => setItemReturn(item, { quantity: 5 }))).toBe(RETURN_OVER_MESSAGE);
    await inWorkspace(() => setItemReturn(item, { quantity: 1 }));
    const after = await inWorkspace(async () => ({
      stock: await stockOf(milk),
      item: await prisma.shoppingItem.findUniqueOrThrow({ where: { id: item } }),
      movements: await prisma.stockMovement.findMany({ where: { shoppingItemId: item, kind: 'RETURN' } }),
      toBuy: await itemsToBuy([shoppingListId]),
    }));
    expect(after.stock).toBe(3);
    expect(after.item.returnedAt).not.toBeNull();
    expect(after.movements.map((movement) => Number(movement.quantity))).toEqual([-1]);
    // Not to buy again: the purchase claims 3 of the 3 left, the other still has 3 to buy.
    expect(after.toBuy.get(other)?.quantity).toBe(3);
    // Its purchase is fixed while it is sent back.
    expect(await refusal(() => updatePurchase(item, { quantity: 2 }))).toBe(RETURNED_MESSAGE);
    expect(await refusal(() => setItemPurchased(item, false))).toBe(RETURNED_MESSAGE);
    expect(await refusal(() => setItemMissing(item, true))).toBe(RETURNED_MESSAGE);
    // Nothing of it goes to the stock by hand any more.
    expect(await refusal(() => addPurchase({ shoppingItemId: item, quantity: 1, locationId: null, expiresAt: null }))).toBe(RETURNED_MESSAGE);
    // Its quantity changed: the stock follows; cancelled: all back.
    await inWorkspace(() => setItemReturn(item, { quantity: 2 }));
    expect(await inWorkspace(() => stockOf(milk))).toBe(2);
    await inWorkspace(() => cancelItemReturn(item));
    expect(await inWorkspace(() => stockOf(milk))).toBe(4);
    expect(await inWorkspace(() => prisma.shoppingItem.findUniqueOrThrow({ where: { id: item } }))).toMatchObject({ returnedAt: null, returnedQuantity: null, refundEntryId: null });
  });

  it('links the refund to a treasury entry; an archived one is refused, a deleted one leaves the return without refund', async () => {
    const { item, entry, archived } = await inWorkspace(async () => {
      const { id: accountId } = await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' });
      const entry = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-12-12', label: 'Remboursement Drive', amount: 3, categoryIds: [], methodId: null });
      const archived = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-12-12', label: 'Ancien', amount: 3, categoryIds: [], methodId: null });
      await prisma.treasuryEntry.update({ where: { id: archived.id }, data: { archivedAt: new Date() } });
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      const bread = await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Pain', typedQuantity: 1 });
      expect(await refusal(() => setItemReturn(bread.id, {}))).toBe(NOT_BOUGHT_MESSAGE);
      await setItemPurchased(bread.id, true);
      return { item: bread.id, entry: entry.id, archived: archived.id };
    });
    // Bought without quantity: 1 at most is sent back.
    const loose = await inWorkspace(async () => {
      const list = await createShoppingList({ label: 'Autres', taskIds: [], missing: false });
      const salt = await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Sel', typedQuantity: null });
      await setItemPurchased(salt.id, true);
      return salt.id;
    });
    expect(await refusal(() => setItemReturn(loose, { quantity: 2 }))).toBe(RETURN_OVER_MESSAGE);
    // A return of an item never put in the stock: nothing leaves it.
    await inWorkspace(() => setItemReturn(item, {}));
    expect(await inWorkspace(() => prisma.stockMovement.count({ where: { shoppingItemId: item } }))).toBe(0);
    expect(await refusal(() => setItemReturn(item, { refundEntryId: archived }))).toBe('Élément archivé : restaurez-le pour le modifier.');
    await inWorkspace(() => setItemReturn(item, { refundEntryId: entry }));
    expect(await inWorkspace(() => prisma.shoppingItem.findUniqueOrThrow({ where: { id: item } }))).toMatchObject({ refundEntryId: entry, returnedQuantity: null });
    // The entry moved into the split of another one: the refund goes with it, as its orders.
    const card = await inWorkspace(async () => {
      const { accountId } = await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: entry } });
      const card = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-12-12', label: 'Relevé', amount: 3, categoryIds: [], methodId: null });
      await moveEntriesIntoSplit({ entryIds: [entry], targetId: card.id });
      return card.id;
    });
    expect(await inWorkspace(() => prisma.shoppingItem.findUniqueOrThrow({ where: { id: item } }))).toMatchObject({ refundEntryId: card });
    await inWorkspace(() => prisma.treasuryEntry.delete({ where: { id: card } }));
    expect(await inWorkspace(() => prisma.shoppingItem.findUniqueOrThrow({ where: { id: item } }))).toMatchObject({ refundEntryId: null });
    // The database refuses a refund without return.
    await expect(inWorkspace(() => prisma.shoppingItem.update({ where: { id: item }, data: { returnedAt: null } }))).resolves.toBeTruthy();
    await expect(inWorkspace(() => prisma.shoppingItem.update({ where: { id: item }, data: { refundEntryId: archived } }))).rejects.toThrow();
  });
});
