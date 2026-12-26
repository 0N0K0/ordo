import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { BY_POSITION_ONLY } from '../src/services/core/ordering';
import { attachEntry, shoppingListPayments } from '../src/services/shopping/entry-links';
import {
  createDelivery,
  createOrder,
  ORDER_MOVED_MESSAGE,
  SOURCE_LIST_CLOSED_MESSAGE,
  setDeliveryReceived,
  setOrderList,
  TARGET_LIST_CLOSED_MESSAGE,
} from '../src/services/shopping/orders';
import { addItem, addProducts, createProduct, createShoppingList, setItemPurchased, setShoppingListClosed } from '../src/services/shopping/shopping';
import { ITEM_MOVED_MESSAGE } from '../src/services/shopping/holders';
import { setArchived } from '../src/services/workspaces/archive';
import { createAccount } from '../src/services/treasury/treasury';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { createEntry, EMPTY_ENTRY, parisAt } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// The list of an order changed (`docs/business-rules/supplies/shopping.md`, « Liste d’une commande »): an order
// without list attached to a list, moved to another one, detached; its items follow it, kept as they are.

let workspace: WorkspaceScope;

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/** An order without store, number nor link, of the 11th of December. */
const ORDER = { storeId: null, date: '2026-12-11', number: null, url: null, itemIds: [] };

/** An item of its own, without anything but its label. */
const ITEM = { categoryId: null, storeId: null, url: null, note: null, unitId: null, unitPrice: null };

/** A parcel without anything but its items. */
const DELIVERY = { label: null, trackingUrl: null, pickup: false, windowFrom: null, windowTo: null, address: null, lat: null, lon: null };

/** A product, as `createProduct` takes it. */
const PRODUCT = { ...ITEM, perishable: false, storageId: null, renewal: 'REGULAR' as const, missing: false, stockThreshold: null };

/**
 * Message of the refusal of a write (none: done).
 * @param {Promise<unknown>} write Write.
 * @returns {Promise<string>} Message.
 */
const refusalOf = (write: Promise<unknown>): Promise<string> =>
  write.then(
    () => 'none',
    (error: Error) => error.message,
  );

/**
 * The order and its items as stored: their list, holder, order and delivery.
 * @param {string} id Order.
 * @returns {Promise<{ order: object, items: object[] }>} Rows.
 */
const stored = (id: string) =>
  inWorkspace(async () => ({
    order: await prisma.shoppingOrder.findUniqueOrThrow({ where: { id }, select: { shoppingListId: true, holderId: true, entryId: true } }),
    items: await prisma.shoppingItem.findMany({ where: { orderId: id }, select: { label: true, shoppingListId: true, holderId: true, deliveryId: true, purchasedAt: true }, orderBy: BY_POSITION_ONLY }),
  }));

/**
 * An order without list of milk and bread, the milk in a parcel.
 * @returns {Promise<{ order: string, delivery: string }>} Order and parcel.
 */
async function orderOfItsOwn() {
  return inWorkspace(async () => {
    const order = await createOrder(null, ORDER);
    const milk = await addItem({ orderId: order.id }, { ...ITEM, label: 'Lait', typedQuantity: 2 });
    await addItem({ orderId: order.id }, { ...ITEM, label: 'Pain', typedQuantity: 1 });
    const delivery = await createDelivery(order.id, { ...DELIVERY, itemIds: [milk.id] });
    return { order: order.id, delivery: delivery.id };
  });
}

beforeEach(async () => {
  freezeAt(parisAt('2026-12-11', 9));
  workspace = await freshWorkspace();
});

describe('liste d’une commande', () => {
  it('attaches an order without list: its items become items of the list, after its own, with their delivery', async () => {
    const { order, delivery } = await orderOfItsOwn();
    const list = await inWorkspace(() => createShoppingList({ label: 'Courses', taskIds: [], missing: false }));
    await inWorkspace(() => addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Lait', typedQuantity: 1 }));
    await inWorkspace(() => setOrderList(order, list.id));
    const after = await stored(order);
    expect(after.order).toEqual({ shoppingListId: list.id, holderId: list.id, entryId: null });
    expect(after.items).toEqual([
      { label: 'Lait', shoppingListId: list.id, holderId: list.id, deliveryId: delivery, purchasedAt: null },
      { label: 'Pain', shoppingListId: list.id, holderId: list.id, deliveryId: null, purchasedAt: null },
    ]);
    // The milk of the list keeps its own line, in no order; the order's come after it.
    const lines = await inWorkspace(() => prisma.shoppingItem.findMany({ where: { shoppingListId: list.id }, select: { label: true, orderId: true }, orderBy: BY_POSITION_ONLY }));
    expect(lines).toEqual([
      { label: 'Lait', orderId: null },
      { label: 'Lait', orderId: order },
      { label: 'Pain', orderId: order },
    ]);
  });

  it('moves an order of a list to another one, then detaches it and puts it back (the undo)', async () => {
    const { first, second, order } = await inWorkspace(async () => {
      const one = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      const two = await createShoppingList({ label: 'Fête', taskIds: [], missing: false });
      const milk = await addItem({ shoppingListId: one.id }, { ...ITEM, label: 'Lait', typedQuantity: 2 });
      await addItem({ shoppingListId: one.id }, { ...ITEM, label: 'Œufs', typedQuantity: 6 });
      const placed = await createOrder(one.id, { ...ORDER, itemIds: [milk.id] });
      return { first: one.id, second: two.id, order: placed.id };
    });
    await inWorkspace(() => setOrderList(order, second));
    expect((await stored(order)).items).toEqual([{ label: 'Lait', shoppingListId: second, holderId: second, deliveryId: null, purchasedAt: null }]);
    expect(await inWorkspace(() => prisma.shoppingItem.findMany({ where: { shoppingListId: first }, select: { label: true } }))).toEqual([{ label: 'Œufs' }]);
    await inWorkspace(() => setOrderList(order, null));
    expect(await stored(order)).toEqual({ order: { shoppingListId: null, holderId: order, entryId: null }, items: [{ label: 'Lait', shoppingListId: null, holderId: order, deliveryId: null, purchasedAt: null }] });
    await inWorkspace(() => setOrderList(order, second));
    expect((await stored(order)).order).toEqual({ shoppingListId: second, holderId: second, entryId: null });
  });

  it('puts the items back at their positions when a change is undone', async () => {
    const { list, order } = await inWorkspace(async () => {
      const created = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      const milk = await addItem({ shoppingListId: created.id }, { ...ITEM, label: 'Lait', typedQuantity: 1 });
      await addItem({ shoppingListId: created.id }, { ...ITEM, label: 'Œufs', typedQuantity: 6 });
      const bread = await addItem({ shoppingListId: created.id }, { ...ITEM, label: 'Pain', typedQuantity: 1 });
      return { list: created.id, order: (await createOrder(created.id, { ...ORDER, itemIds: [milk.id, bread.id] })).id };
    });
    const positions = () => inWorkspace(() => prisma.shoppingItem.findMany({ where: { orderId: order }, select: { label: true, position: true }, orderBy: BY_POSITION_ONLY }));
    const before = await positions();
    const change = await inWorkspace(() => setOrderList(order, null));
    expect(change.positions).toHaveLength(2);
    await inWorkspace(() => setOrderList(order, list, change.positions));
    expect(await positions()).toEqual(before);
  });

  it('checks the positions given back: whole, each once, of the order only; taken since, after the items there', async () => {
    const { list, order, other } = await inWorkspace(async () => {
      const created = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      const milk = await addItem({ shoppingListId: created.id }, { ...ITEM, label: 'Lait', typedQuantity: 1 });
      const bread = await addItem({ shoppingListId: created.id }, { ...ITEM, label: 'Pain', typedQuantity: 1 });
      const foreign = await addItem({ shoppingListId: created.id }, { ...ITEM, label: 'Œufs', typedQuantity: 6 });
      return { list: created.id, order: (await createOrder(created.id, { ...ORDER, itemIds: [milk.id, bread.id] })).id, other: foreign.id };
    });
    const change = await inWorkspace(() => setOrderList(order, null));
    const [first, second] = change.positions;
    expect(await refusalOf(inWorkspace(() => setOrderList(order, list, [first, { ...second, position: first.position }])))).not.toBe('none');
    expect(await refusalOf(inWorkspace(() => setOrderList(order, list, [{ id: first.id, position: -1 }])))).not.toBe('none');
    expect(await refusalOf(inWorkspace(() => setOrderList(order, list, [{ id: first.id, position: 1.5 }])))).not.toBe('none');
    expect(await refusalOf(inWorkspace(() => setOrderList(order, list, [{ id: other, position: 9 }])))).toBe('Élément introuvable.');
    // Its places taken since by another item of the list: after the items there.
    await inWorkspace(() => addItem({ shoppingListId: list }, { ...ITEM, label: 'Beurre', typedQuantity: 1 }));
    await inWorkspace(() => prisma.shoppingItem.updateMany({ where: { shoppingListId: list, label: 'Beurre' }, data: { position: first.position } }));
    await inWorkspace(() => setOrderList(order, list, change.positions));
    const lines = await inWorkspace(() => prisma.shoppingItem.findMany({ where: { shoppingListId: list }, select: { position: true } }));
    expect(new Set(lines.map((line) => line.position)).size).toBe(lines.length);
  });

  it('refuses a write of an item under the lock of the list its order left', async () => {
    const { order } = await orderOfItsOwn();
    const list = await inWorkspace(async () => (await createShoppingList({ label: 'Courses', taskIds: [], missing: false })).id);
    const bread = await inWorkspace(async () => (await prisma.shoppingItem.findFirstOrThrow({ where: { orderId: order, label: 'Pain' } })).id);
    const results = await Promise.allSettled([inWorkspace(() => setOrderList(order, list)), inWorkspace(() => setItemPurchased(bread, true))]);
    for (const result of results) if (result.status === 'rejected') expect((result.reason as Error).message).toBe(ITEM_MOVED_MESSAGE);
    const after = await stored(order);
    for (const item of after.items) expect(item).toMatchObject({ shoppingListId: after.order.shoppingListId, holderId: after.order.holderId });
  });

  it('serializes the archiving of an order without list with a purchase of its items: never bought once archived', async () => {
    const { order } = await orderOfItsOwn();
    const bread = await inWorkspace(async () => (await prisma.shoppingItem.findFirstOrThrow({ where: { orderId: order, label: 'Pain' } })).id);
    const results = await Promise.allSettled([inWorkspace(() => setArchived('SHOPPING_ORDER', [order], true)), inWorkspace(() => setItemPurchased(bread, true))]);
    for (const result of results) if (result.status === 'rejected') expect((result.reason as Error).message).toBe('Élément archivé : restaurez-le pour le modifier.');
    const item = await inWorkspace(() => prisma.shoppingItem.findUniqueOrThrow({ where: { id: bread }, select: { purchasedAt: true } }));
    const archived = await inWorkspace(() => prisma.shoppingOrder.findUniqueOrThrow({ where: { id: order }, select: { archivedAt: true } }));
    // Bought, it was before the archiving.
    if (item.purchasedAt && archived.archivedAt) expect(item.purchasedAt.getTime()).toBeLessThanOrEqual(archived.archivedAt.getTime());
    expect(await refusalOf(inWorkspace(() => setItemPurchased(bread, false)))).toBe('Élément archivé : restaurez-le pour le modifier.');
  });

  it('refuses to take an order out of a closed list', async () => {
    const { list, order } = await inWorkspace(async () => {
      const created = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      return { list: created.id, order: (await createOrder(created.id, ORDER)).id };
    });
    await inWorkspace(() => setShoppingListClosed(list, true));
    expect(await refusalOf(inWorkspace(() => setOrderList(order, null)))).toBe(SOURCE_LIST_CLOSED_MESSAGE);
  });

  it('keeps a write of the order’s items from going on under the lock of the list it left', async () => {
    const { order } = await orderOfItsOwn();
    const list = await inWorkspace(async () => (await createShoppingList({ label: 'Courses', taskIds: [], missing: false })).id);
    const items = await inWorkspace(() => prisma.shoppingItem.findMany({ where: { orderId: order }, select: { id: true } }));
    const results = await Promise.allSettled([
      inWorkspace(() => setOrderList(order, list)),
      inWorkspace(() => createDelivery(order, { ...DELIVERY, itemIds: items.map((item) => item.id) })),
    ]);
    for (const result of results) if (result.status === 'rejected') expect((result.reason as Error).message).toBe(ORDER_MOVED_MESSAGE);
    const after = await stored(order);
    for (const item of after.items) expect(item).toMatchObject({ shoppingListId: after.order.shoppingListId, holderId: after.order.holderId });
  });

  it('refuses a closed or archived list, an archived order, an order of an archived list', async () => {
    const { order } = await orderOfItsOwn();
    const { closed, archived, other } = await inWorkspace(async () => ({
      closed: (await createShoppingList({ label: 'Close', taskIds: [], missing: false })).id,
      archived: (await createShoppingList({ label: 'Archivée', taskIds: [], missing: false })).id,
      other: (await createShoppingList({ label: 'Autre', taskIds: [], missing: false })).id,
    }));
    await inWorkspace(() => setShoppingListClosed(closed, true));
    await inWorkspace(() => setArchived('SHOPPING_LIST', [archived], true));
    expect(await refusalOf(inWorkspace(() => setOrderList(order, closed)))).toBe(TARGET_LIST_CLOSED_MESSAGE);
    expect(await refusalOf(inWorkspace(() => setOrderList(order, archived)))).toBe('Liste d’achats : Élément archivé : restaurez-le pour le modifier.');
    await inWorkspace(() => setArchived('SHOPPING_ORDER', [order], true));
    expect(await refusalOf(inWorkspace(() => setOrderList(order, other)))).toBe('Élément archivé : restaurez-le pour le modifier.');
    const ofList = await inWorkspace(async () => (await createOrder(other, ORDER)).id);
    await inWorkspace(() => setArchived('SHOPPING_LIST', [other], true));
    expect(await refusalOf(inWorkspace(() => setOrderList(ofList, null)))).toBe('Élément archivé : restaurez-le pour le modifier.');
  });

  it('keeps its entry, its deliveries received and what its items bought; the list counts them paid by the order', async () => {
    const { order, delivery } = await orderOfItsOwn();
    const entry = await inWorkspace(async () => {
      const { id: accountId } = await createAccount({ label: 'Compte', openingBalance: 0, openingDate: '2026-10-01' });
      return (await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-12-11', label: 'Drive', amount: -10, categoryIds: [], methodId: null })).id;
    });
    await inWorkspace(() => attachEntry({ orderId: order }, entry));
    await inWorkspace(() => setDeliveryReceived(delivery, true));
    const list = await inWorkspace(() => createShoppingList({ label: 'Courses', taskIds: [], missing: false }));
    await inWorkspace(() => setOrderList(order, list.id));
    const after = await stored(order);
    expect(after.order.entryId).toBe(entry);
    expect(after.items.map((item) => [item.label, item.deliveryId, item.purchasedAt !== null])).toEqual([
      ['Lait', delivery, true],
      ['Pain', null, false],
    ]);
    expect((await inWorkspace(() => prisma.shoppingDelivery.findUniqueOrThrow({ where: { id: delivery } }))).receivedAt).not.toBeNull();
    // Both of its items have a payer: the order, attached to an entry.
    expect((await inWorkspace(() => shoppingListPayments([list.id]))).get(list.id)).toBe('PAID');
  });

  it('takes a product of the order already on the list as a line of its own; adding it again to the order reuses its line', async () => {
    const { list, order, product } = await inWorkspace(async () => {
      const made = await createProduct({ ...PRODUCT, label: 'Farine', memberIds: [], relationIds: [] });
      const created = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      await addProducts({ shoppingListId: created.id }, [made.id]);
      const placed = await createOrder(null, ORDER);
      const added = await addProducts({ orderId: placed.id }, [made.id]);
      // The item added given back.
      expect(added).toEqual([(await prisma.shoppingItem.findFirstOrThrow({ where: { orderId: placed.id, productId: made.id } })).id]);
      return { list: created.id, order: placed.id, product: made.id };
    });
    await inWorkspace(() => setOrderList(order, list));
    expect(await inWorkspace(() => prisma.shoppingItem.count({ where: { shoppingListId: list, productId: product } }))).toBe(2);
    expect(await inWorkspace(() => addProducts({ orderId: order }, [product]))).toEqual([]);
  });

  it('serializes two changes of the same order at once: one goes through, the other one follows or is refused, all consistent', async () => {
    const { order } = await orderOfItsOwn();
    const [one, two] = await inWorkspace(async () => [(await createShoppingList({ label: 'Un', taskIds: [], missing: false })).id, (await createShoppingList({ label: 'Deux', taskIds: [], missing: false })).id]);
    const results = await Promise.allSettled([inWorkspace(() => setOrderList(order, one)), inWorkspace(() => setOrderList(order, two))]);
    expect(results.some((result) => result.status === 'fulfilled')).toBe(true);
    for (const result of results) if (result.status === 'rejected') expect((result.reason as Error).message).toBe(ORDER_MOVED_MESSAGE);
    const after = await stored(order);
    expect([one, two]).toContain(after.order.shoppingListId);
    expect(after.order.holderId).toBe(after.order.shoppingListId);
    for (const item of after.items) expect(item).toMatchObject({ shoppingListId: after.order.shoppingListId, holderId: after.order.holderId });
  });
});
