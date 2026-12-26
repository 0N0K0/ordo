import { beforeEach, describe, expect, it } from 'vitest';
import { ORDER_WITHOUT_LIST_ITEMS } from '@ordo/shared';
import { prisma } from '../src/db';
import { BY_POSITION_ONLY } from '../src/services/core/ordering';
import { ARCHIVED_MESSAGE } from '../src/services/core/archive';
import { setArchived } from '../src/services/workspaces/archive';
import { createDelivery, createOrder, deleteDelivery, deleteOrder, ORDER_OF_LIST_ARCHIVED, setDeliveryReceived, updateDelivery, updateOrder } from '../src/services/shopping/orders';
import { attachEntry, ENTRY_SHARED, entryShared } from '../src/services/shopping/entry-links';
import { addItem, addProducts, createShoppingList, deleteShoppingList, setItemPurchased, updateItem } from '../src/services/shopping/shopping';
import { addToStock } from '../src/services/shopping/stock';
import { createAccount } from '../src/services/treasury/treasury';
import { createContributor } from '../src/services/people/contributors';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { createEntry, EMPTY_ENTRY, parisAt } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace, needOf } from './database';

// Orders of the shopping (`docs/business-rules/supplies/shopping.md`, « Commandes et livraisons »): an order of some
// items of a list, or of items of its own; its deliveries bring some of its items; deleted, the items of its list stay.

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

describe('commande d’une liste', () => {
  it('takes items of its list; one taken by another order leaves its delivery; deleted, they stay on the list', async () => {
    const { first, second, milk, bread, parcel } = await inWorkspace(async () => {
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      const milk = await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Lait', typedQuantity: 2 });
      const bread = await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Pain', typedQuantity: 1 });
      const first = await createOrder(list.id, { ...ORDER, itemIds: [milk.id, bread.id] });
      const parcel = await createDelivery(first.id, { ...DELIVERY, itemIds: [milk.id] });
      const second = await createOrder(list.id, ORDER);
      await updateOrder(second.id, { itemIds: [milk.id] });
      return { first, second, milk: milk.id, bread: bread.id, parcel: parcel.id };
    });
    const item = (id: string) => inWorkspace(() => prisma.shoppingItem.findUniqueOrThrow({ where: { id }, select: { shoppingListId: true, orderId: true, deliveryId: true } }));
    expect(await item(milk)).toMatchObject({ orderId: second.id, deliveryId: null });
    expect(await item(bread)).toMatchObject({ orderId: first.id });
    await inWorkspace(() => deleteOrder(first.id));
    expect(await item(bread)).toMatchObject({ orderId: null, deliveryId: null });
    expect(await inWorkspace(() => prisma.shoppingDelivery.count({ where: { id: parcel } }))).toBe(0);
  });

  it('refuses an item of another list, and a change while its list is archived', async () => {
    const { order, other } = await inWorkspace(async () => {
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      const elsewhere = await createShoppingList({ label: 'Autre', taskIds: [], missing: false });
      const other = await addItem({ shoppingListId: elsewhere.id }, { ...ITEM, label: 'Riz', typedQuantity: 1 });
      return { order: await createOrder(list.id, ORDER), other: other.id };
    });
    expect(await refusal(() => updateOrder(order.id, { itemIds: [other] }))).toBe('Élément introuvable.');
    await inWorkspace(() => setArchived('SHOPPING_LIST', [order.shoppingListId!], true));
    expect(await refusal(() => updateOrder(order.id, { number: '12' }))).toBe(ARCHIVED_MESSAGE);
  });
});

describe('commande sans liste', () => {
  it('takes its products directly, counts them against the stock, receives them, and goes with them', async () => {
    const { order, ticked, rice, salt } = await inWorkspace(async () => {
      const riceProduct = await prisma.shoppingProduct.create({ data: { label: 'Riz', stockTracked: true } });
      const saltProduct = await prisma.shoppingProduct.create({ data: { label: 'Sel' } });
      await addToStock({ productId: riceProduct.id, locationId: null, quantity: 5, expiresAt: null });
      const order = await createOrder(null, ORDER);
      expect(await addProducts({ orderId: order.id }, [riceProduct.id, saltProduct.id])).toHaveLength(2);
      const items = await prisma.shoppingItem.findMany({ where: { orderId: order.id }, orderBy: { label: 'asc' } });
      // 2 of rice asked (5 in stock) and 1 of salt typed by hand.
      await needOf(items[0]!.id, 2);
      await updateItem(items[1]!.id, { typedQuantity: 1 });
      const delivery = await createDelivery(order.id, { ...DELIVERY, itemIds: items.map((item) => item.id) });
      return { order, ticked: await setDeliveryReceived(delivery.id, true), rice: items[0]!, salt: items[1]! };
    });
    expect([rice.shoppingListId, salt.shoppingListId]).toEqual([null, null]);
    // The rice, covered by its stock, is not ticked; the salt is bought.
    expect(ticked).toEqual([salt.id]);
    expect(await refusal(() => updateOrder(order.id, { itemIds: [salt.id] }))).toBe(ORDER_WITHOUT_LIST_ITEMS);
    await inWorkspace(() => deleteOrder(order.id));
    expect(await inWorkspace(() => prisma.shoppingItem.count({ where: { id: { in: [rice.id, salt.id] } } }))).toBe(0);
  });

  it('is archived on its own: read only, its items too; an order of a list is not', async () => {
    const { order, item, ofList } = await inWorkspace(async () => {
      const order = await createOrder(null, ORDER);
      const item = await addItem({ orderId: order.id }, { ...ITEM, label: 'Café', typedQuantity: 1 });
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      return { order, item, ofList: await createOrder(list.id, ORDER) };
    });
    await inWorkspace(() => setArchived('SHOPPING_ORDER', [order.id], true));
    expect(await refusal(() => updateOrder(order.id, { number: '12' }))).toBe(ARCHIVED_MESSAGE);
    expect(await refusal(() => updateItem(item.id, { note: 'Bio' }))).toBe(ARCHIVED_MESSAGE);
    expect(await refusal(() => addItem({ orderId: order.id }, { ...ITEM, label: 'Thé', typedQuantity: 1 }))).toBe(ARCHIVED_MESSAGE);
    expect(await refusal(() => createDelivery(order.id, { ...DELIVERY, itemIds: [] }))).toBe(ARCHIVED_MESSAGE);
    expect(await refusal(() => setArchived('SHOPPING_ORDER', [ofList.id], true))).toBe(ORDER_OF_LIST_ARCHIVED);
    // The database refuses it too.
    await expect(inWorkspace(() => prisma.shoppingOrder.update({ where: { id: ofList.id }, data: { archivedAt: new Date() } }))).rejects.toThrow();
    // Archived, it stays deletable, with its items.
    await inWorkspace(() => deleteOrder(order.id));
    expect(await inWorkspace(() => prisma.shoppingItem.count({ where: { id: item.id } }))).toBe(0);
  });
});

describe('intégrité des commandes dans la base', () => {
  it('refuses an item on no list and in no order, of another list, in a delivery of another order', async () => {
    const { list, other, otherOrder, parcel, item } = await inWorkspace(async () => {
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      const other = await createShoppingList({ label: 'Autre', taskIds: [], missing: false });
      const item = await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Lait', typedQuantity: 1 });
      const order = await createOrder(list.id, { ...ORDER, itemIds: [item.id] });
      const second = await createOrder(list.id, ORDER);
      const parcel = await createDelivery(second.id, { ...DELIVERY, itemIds: [] });
      return { list: list.id, other: other.id, otherOrder: (await createOrder(other.id, ORDER)).id, parcel: parcel.id, item: item.id, order: order.id };
    });
    await expect(inWorkspace(() => prisma.shoppingItem.create({ data: { label: 'Seul' } }))).rejects.toThrow();
    // An item of a list in an order of another list.
    await expect(inWorkspace(() => prisma.shoppingItem.update({ where: { id: item }, data: { orderId: otherOrder } }))).rejects.toThrow();
    // An item in a delivery of another order of its list (checked at the end of the transaction).
    await expect(inWorkspace(() => prisma.shoppingItem.update({ where: { id: item }, data: { deliveryId: parcel } }))).rejects.toThrow();
    // A delivery without order.
    await expect(inWorkspace(() => prisma.shoppingItem.create({ data: { shoppingListId: list, holderId: list, label: 'Pain', deliveryId: parcel } }))).rejects.toThrow();
    expect(other).toBeTruthy();
  });

  it('deletes what goes with a delivery, an order with or without list, a list', async () => {
    const ids = await inWorkspace(async () => {
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      const milk = await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Lait', typedQuantity: 1 });
      const ofList = await createOrder(list.id, { ...ORDER, itemIds: [milk.id] });
      const parcel = await createDelivery(ofList.id, { ...DELIVERY, itemIds: [milk.id] });
      const own = await createOrder(null, ORDER);
      const tea = await addItem({ orderId: own.id }, { ...ITEM, label: 'Thé', typedQuantity: 1 });
      const relay = await createDelivery(own.id, { ...DELIVERY, itemIds: [tea.id] });
      return { list: list.id, milk: milk.id, ofList: ofList.id, parcel: parcel.id, own: own.id, tea: tea.id, relay: relay.id };
    });
    const item = (id: string) => inWorkspace(() => prisma.shoppingItem.findUnique({ where: { id }, select: { orderId: true, deliveryId: true } }));
    // A delivery deleted: its items stay in their order.
    await inWorkspace(() => deleteDelivery(ids.relay));
    expect(await item(ids.tea)).toEqual({ orderId: ids.own, deliveryId: null });
    // An order without list: its items with it.
    await inWorkspace(() => deleteOrder(ids.own));
    expect(await item(ids.tea)).toBeNull();
    // An order of a list: its items stay on the list.
    await inWorkspace(() => deleteOrder(ids.ofList));
    expect(await item(ids.milk)).toEqual({ orderId: null, deliveryId: null });
    // A list: its items and orders with it.
    const again = await inWorkspace(async () => (await createOrder(ids.list, { ...ORDER, itemIds: [ids.milk] })).id);
    await inWorkspace(() => deleteShoppingList(ids.list));
    expect(await item(ids.milk)).toBeNull();
    expect(await inWorkspace(() => prisma.shoppingOrder.count({ where: { id: { in: [again, ids.ofList] } } }))).toBe(0);
  });

  it('keeps an item in a delivery of its own order when it is moved to another order at the same time', async () => {
    const { item, parcel } = await inWorkspace(async () => {
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      const milk = await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Lait', typedQuantity: 1 });
      const first = await createOrder(list.id, { ...ORDER, itemIds: [milk.id] });
      const second = await createOrder(list.id, ORDER);
      const parcel = await createDelivery(first.id, { ...DELIVERY, itemIds: [] });
      // Both at once: put in the parcel of the first order, moved to the second one.
      await Promise.allSettled([updateDelivery(parcel.id, { itemIds: [milk.id] }), updateOrder(second.id, { itemIds: [milk.id] })]);
      return { item: milk.id, parcel };
    });
    const after = await inWorkspace(() => prisma.shoppingItem.findUniqueOrThrow({ where: { id: item }, select: { orderId: true, deliveryId: true } }));
    // Whatever came first: never in a delivery of another order than its own.
    expect(after.deliveryId === null || after.orderId === parcel.orderId).toBe(true);
  });
});

describe('montant d’une commande', () => {
  it('is the amount of its entry only when the entry pays it alone', async () => {
    const shared = await inWorkspace(async () => {
      const { id: accountId } = await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' });
      // Already split with lines of its own (a card withdrawal): still paying the order alone.
      const entry = await createEntry({
        ...EMPTY_ENTRY,
        accountId,
        status: 'ACTUAL',
        date: '2026-12-11',
        label: 'Carte',
        amount: -50,
        categoryIds: [],
        methodId: null,
      });
      await prisma.treasuryEntryLine.create({ data: { entryId: entry.id, position: 0, label: 'Boulangerie', mode: 'AMOUNT', value: -5 } });
      const first = await createOrder(null, { ...ORDER, number: '1' });
      await attachEntry({ orderId: first.id }, entry.id);
      const alone = entryShared(await prisma.shoppingOrder.findUniqueOrThrow({ where: { id: first.id }, select: ENTRY_SHARED }));
      const second = await createOrder(null, { ...ORDER, number: '2' });
      await attachEntry({ orderId: second.id }, entry.id);
      return { alone, both: await Promise.all([first.id, second.id].map(async (id) => entryShared(await prisma.shoppingOrder.findUniqueOrThrow({ where: { id }, select: ENTRY_SHARED })))) };
    });
    expect(shared).toEqual({ alone: false, both: [true, true] });
  });
});

describe('ajout de produits à une commande d’une liste', () => {
  it('puts in the order a product of the list in no order; one of another order stays there, a new item made in this one (two stores)', async () => {
    const { added, list, milk, bread, order, other } = await inWorkspace(async () => {
      const milkProduct = await prisma.shoppingProduct.create({ data: { label: 'Lait' } });
      const breadProduct = await prisma.shoppingProduct.create({ data: { label: 'Pain' } });
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      await addProducts({ shoppingListId: list.id }, [milkProduct.id, breadProduct.id]);
      const milk = await prisma.shoppingItem.findFirstOrThrow({ where: { shoppingListId: list.id, productId: milkProduct.id } });
      const bread = await prisma.shoppingItem.findFirstOrThrow({ where: { shoppingListId: list.id, productId: breadProduct.id } });
      const other = await createOrder(list.id, { ...ORDER, itemIds: [bread.id] });
      const order = await createOrder(list.id, ORDER);
      return { added: await addProducts({ orderId: order.id }, [milkProduct.id, breadProduct.id]), list: list.id, milk: milk.id, bread: bread.id, order: order.id, other: other.id };
    });
    const items = await inWorkspace(() => prisma.shoppingItem.findMany({ where: { shoppingListId: list }, select: { id: true, label: true, orderId: true, productId: true }, orderBy: BY_POSITION_ONLY }));
    expect(items.map((item) => [item.id === milk || item.id === bread ? item.id : 'new', item.label, item.orderId])).toEqual([
      [milk, 'Lait', order],
      [bread, 'Pain', other],
      ['new', 'Pain', order],
    ]);
    // The items given back: the one of the list put in the order first, then the one made.
    expect(added).toEqual([milk, items.find((item) => item.id !== milk && item.id !== bread)!.id]);
    // Added again to the order: already in it, nothing more.
    expect(await inWorkspace(() => addProducts({ orderId: order }, [items[0].productId ?? '']))).toEqual([]);
  });
});

describe('ajout d’un produit déjà acheté', () => {
  it('reuses the item of it not bought yet; once bought, a new item is made (several items of a product at one place)', async () => {
    const counts = await inWorkspace(async () => {
      const product = await prisma.shoppingProduct.create({ data: { label: 'Lait' } });
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      await addProducts({ shoppingListId: list.id }, [product.id]);
      const again = await addProducts({ shoppingListId: list.id }, [product.id]);
      const milk = await prisma.shoppingItem.findFirstOrThrow({ where: { shoppingListId: list.id, productId: product.id } });
      await setItemPurchased(milk.id, true);
      const bought = await addProducts({ shoppingListId: list.id }, [product.id]);
      return { again: again.length, bought: bought.length, items: await prisma.shoppingItem.count({ where: { shoppingListId: list.id, productId: product.id } }) };
    });
    expect(counts).toEqual({ again: 0, bought: 1, items: 2 });
  });
});

describe('commande payée', () => {
  it('adds to the entry one line by person, named after the order', async () => {
    const { entryId } = await inWorkspace(async () => {
      const { id: accountId } = await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' });
      const entry = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-12-11', label: 'Drive', amount: -20, categoryIds: [], methodId: null });
      const member = await createContributor({ name: 'Paul', handle: 'paul' });
      const store = await prisma.shoppingStore.create({ data: { label: 'Drive Leclerc', color: '#336699' } });
      const order = await createOrder(null, { ...ORDER, storeId: store.id, number: '4521' });
      await addItem({ orderId: order.id }, { ...ITEM, label: 'Café', typedQuantity: 2, unitPrice: 5, memberIds: [member.id] });
      await attachEntry({ orderId: order.id }, entry.id);
      return { entryId: entry.id };
    });
    const lines = await inWorkspace(() => prisma.treasuryEntryLine.findMany({ where: { entryId }, select: { label: true, value: true } }));
    expect(lines.map((line) => [line.label, Number(line.value)])).toEqual([['Commande Drive Leclerc n° 4521', -10]]);
  });
});
