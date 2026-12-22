import { beforeEach, describe, expect, it } from 'vitest';
import { sumOf } from '@ordo/shared';
import { prisma } from '../src/db';
import { ATTACHED_ELSEWHERE, attachEntry, ENTRY_SHARED, entryShared, shoppingListPayments } from '../src/services/shopping/entry-links';
import { itemsToBuy } from '../src/services/shopping/list-stock';
import { addToStock } from '../src/services/shopping/stock';
import { moveEntryLinks } from '../src/services/shopping/entry-moves';
import { BOUGHT_IN_ORDER, BOUGHT_IN_PAID_ORDER, PAID_WITH_LIST } from '../src/services/shopping/holders';
import { createOrder, deleteOrder, updateOrder } from '../src/services/shopping/orders';
import { addItem, addProducts, createShoppingList, duplicateItem, setItemPurchased, updateItem } from '../src/services/shopping/shopping';
import { addListItem, addListToShoppingList, createList, removeListFromShoppingList } from '../src/services/shopping/lists';
import { SOURCES_ORDER } from '../src/services/shopping/list-parts';
import { BY_POSITION_ONLY } from '../src/services/core/ordering';
import { fromDecimal } from '../src/services/core/decimal';
import { addComment } from '../src/services/core/comments';
import { createAccount } from '../src/services/treasury/treasury';
import { createContributor } from '../src/services/people/contributors';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { createEntry, EMPTY_ENTRY, parisAt } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace, needOf } from './database';

// What pays the shopping (`docs/business-rules/supplies/shopping.md`, « Rattachement à un mouvement de trésorerie »): a
// list pays its items bought in no order, an order its items, each item counted once (an item paid with its list never
// goes into an order); and the lists added to an order
// (« Ajouter une liste à une commande », `docs/business-rules/supplies/lists.md`).

let workspace: WorkspaceScope;

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/** An order without store, number nor link, of the 11th of December. */
const ORDER = { storeId: null, date: '2026-12-11', number: null, url: null, itemIds: [] };

/** An item of its own, without anything but its label and its quantity typed by hand. */
const ITEM = { categoryId: null, storeId: null, url: null, note: null, unitId: null, unitPrice: null };

beforeEach(async () => {
  freezeAt(parisAt('2026-12-11', 9));
  workspace = await freshWorkspace();
});

/**
 * A treasury entry of the 11th of December.
 * @param {string} label Label.
 * @param {number} amount Amount (signed).
 * @returns {Promise<string>} Entry.
 */
async function entryOf(label: string, amount: number): Promise<string> {
  const { id: accountId } = await createAccount({ label: `Compte ${label}`, openingBalance: 0, openingDate: '2026-10-01' });
  return (await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-12-11', label, amount, categoryIds: [], methodId: null })).id;
}

/**
 * A list « Courses » with milk (2 × 1,50 €) ordered in a store, bread (1 × 2 €) bought in the shop and jam (1 × 4 €)
 * not bought yet, all for a member.
 * @returns {Promise<{ list: string, order: string, milk: string, bread: string, jam: string }>} List, order and items.
 */
async function listWithOrder() {
  const member = await createContributor({ name: 'Paul', handle: 'paul' });
  const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
  const milk = await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Lait', typedQuantity: 2, unitPrice: 1.5, memberIds: [member.id] });
  const bread = await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Pain', typedQuantity: 1, unitPrice: 2, memberIds: [member.id] });
  const jam = await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Confiture', typedQuantity: 1, unitPrice: 4, memberIds: [member.id] });
  await setItemPurchased(bread.id, true);
  const order = await createOrder(list.id, { ...ORDER, number: '7', itemIds: [milk.id] });
  return { list: list.id, order: order.id, milk: milk.id, bread: bread.id, jam: jam.id };
}

/**
 * Message of the refusal of a write (none: done).
 * @param {Promise<unknown>} write Write.
 * @returns {Promise<string>} Message.
 */
const refusalOf = (write: Promise<unknown>): Promise<string> =>
  write.then(
    () => '',
    (error: Error) => error.message,
  );

/**
 * Lines of split of an entry: label and value, in their order.
 * @param {string} entryId Entry.
 * @returns {Promise<[string | null, number][]>} Lines.
 */
const linesOf = (entryId: string) =>
  inWorkspace(async () => (await prisma.treasuryEntryLine.findMany({ where: { entryId }, orderBy: BY_POSITION_ONLY })).map((line): [string | null, number] => [line.label, Number(line.value)]));

describe('liste et commande payées', () => {
  it('a list pays its items in no order, its order its items: on the same entry, each item counted once, both « partagé »', async () => {
    const { entryId, shared } = await inWorkspace(async () => {
      const { list, order } = await listWithOrder();
      const entryId = await entryOf('Courses', -20);
      await attachEntry({ shoppingListId: list }, entryId);
      await attachEntry({ orderId: order }, entryId);
      const listShared = entryShared(await prisma.shoppingList.findUniqueOrThrow({ where: { id: list }, select: ENTRY_SHARED }));
      const orderShared = entryShared(await prisma.shoppingOrder.findUniqueOrThrow({ where: { id: order }, select: ENTRY_SHARED }));
      return { entryId, shared: [listShared, orderShared] };
    });
    // The bread bought for the list (its name; the jam not bought yet left out), the milk for the order (its name): 5 €
    // in all, never 8.
    expect(await linesOf(entryId)).toEqual([
      ['Courses', -2],
      ['Commande n° 7', -3],
    ]);
    expect(shared).toEqual([true, true]);
  });

  it('a list alone on its entry: not « partagé »; attached again, or to another entry: refused', async () => {
    const { shared, again, elsewhere } = await inWorkspace(async () => {
      const { list } = await listWithOrder();
      const entryId = await entryOf('Marché', -2);
      await attachEntry({ shoppingListId: list }, entryId);
      const shared = entryShared(await prisma.shoppingList.findUniqueOrThrow({ where: { id: list }, select: ENTRY_SHARED }));
      const again = await refusalOf(attachEntry({ shoppingListId: list }, entryId));
      const elsewhere = await refusalOf(attachEntry({ shoppingListId: list }, await entryOf('Autre', -2)));
      return { shared, again, elsewhere };
    });
    expect(shared).toBe(false);
    expect(again).toBe('La liste d’achats est déjà rattachée à ce mouvement.');
    expect(elsewhere).toBe(ATTACHED_ELSEWHERE);
  });

  it('attached at the same time to two entries: the second refused (read under the lock of the holder)', async () => {
    const { results, lines } = await inWorkspace(async () => {
      const { list } = await listWithOrder();
      const first = await entryOf('Marché', -10);
      const second = await entryOf('Carte', -10);
      const results = await Promise.all([refusalOf(attachEntry({ shoppingListId: list }, first)), refusalOf(attachEntry({ shoppingListId: list }, second))]);
      return { results, lines: await prisma.treasuryEntryLine.count({ where: { entryId: { in: [first, second] } } }) };
    });
    expect([...results].sort()).toEqual(['', ATTACHED_ELSEWHERE]);
    expect(lines).toBe(1);
  });

  it('nothing to split (no item bought in no order): the entry stays as it is, its links and categories kept', async () => {
    const after = await inWorkspace(async () => {
      const list = await createShoppingList({ label: 'Vide', taskIds: [], missing: false });
      await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Confiture', typedQuantity: 1, unitPrice: 4 });
      const category = await prisma.category.create({ data: { label: 'Alimentation', forTreasury: true } });
      const { id: accountId } = await createAccount({ label: 'Compte vide', openingBalance: 0, openingDate: '2026-10-01' });
      const other = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-12-10', label: 'Remboursement', amount: 10, categoryIds: [], methodId: null });
      const entry = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-12-11', label: 'Marché', amount: -10, categoryIds: [category.id], methodId: null, linkedEntryIds: [other.id] });
      await attachEntry({ shoppingListId: list.id }, entry.id);
      const read = await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: entry.id }, include: { categories: true, links: true, linkedBy: true, lines: true } });
      return { categories: read.categories.length, links: read.links.length + read.linkedBy.length, lines: read.lines.length, paid: (await prisma.shoppingList.findUniqueOrThrow({ where: { id: list.id } })).entryId === entry.id };
    });
    expect(after).toEqual({ categories: 1, links: 1, lines: 0, paid: true });
  });

  it('a list paid: an item bought with its order never goes back to it (taken out of the order, the order deleted)', async () => {
    const refusals = await inWorkspace(async () => {
      const { list, order, milk } = await listWithOrder();
      await setItemPurchased(milk, true);
      await attachEntry({ shoppingListId: list }, await entryOf('Marché', -10));
      return { update: await refusalOf(updateOrder(order, { itemIds: [] })), remove: await refusalOf(deleteOrder(order)) };
    });
    expect(refusals).toEqual({ update: BOUGHT_IN_ORDER, remove: BOUGHT_IN_ORDER });
  });

  it('an item bought in no order of a list paid: never put in an order (its items refused; its product added: a new item in the order), the others may', async () => {
    const refusals = await inWorkspace(async () => {
      const { list, order, milk, bread, jam } = await listWithOrder();
      await attachEntry({ shoppingListId: list }, await entryOf('Marché', -10));
      const product = await prisma.shoppingProduct.create({ data: { label: 'Beurre' } });
      await addProducts({ shoppingListId: list }, [product.id]);
      const butter = await prisma.shoppingItem.findFirstOrThrow({ where: { shoppingListId: list, productId: product.id } });
      await setItemPurchased(butter.id, true);
      return {
        update: await refusalOf(updateOrder(order, { itemIds: [milk, bread] })),
        create: await refusalOf(createOrder(list, { ...ORDER, itemIds: [bread] })),
        product: (await addProducts({ orderId: order }, [product.id])).length,
        butter: (await prisma.shoppingItem.findMany({ where: { shoppingListId: list, productId: product.id }, select: { orderId: true }, orderBy: BY_POSITION_ONLY })).map((item) => item.orderId !== null),
        // Not bought yet: not paid by the list, it may be ordered.
        jam: await refusalOf(updateOrder(order, { itemIds: [milk, jam] })),
      };
    });
    expect(refusals).toEqual({ update: PAID_WITH_LIST, create: PAID_WITH_LIST, product: 1, butter: [false, true], jam: '' });
  });

  it('an entry not split yet with a category of its own: it stays on what the lines leave, a line of its label first', async () => {
    const lines = await inWorkspace(async () => {
      const { list } = await listWithOrder();
      const category = await prisma.category.create({ data: { label: 'Alimentation', forTreasury: true } });
      const { id: accountId } = await createAccount({ label: 'Compte marché', openingBalance: 0, openingDate: '2026-10-01' });
      const entry = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-12-11', label: 'Marché', amount: -10, categoryIds: [category.id], methodId: null });
      await attachEntry({ shoppingListId: list }, entry.id);
      const read = await prisma.treasuryEntryLine.findMany({ where: { entryId: entry.id }, include: { categories: { select: { categoryId: true } } }, orderBy: BY_POSITION_ONLY });
      const kept = await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: entry.id }, include: { categories: { select: { categoryId: true } } } });
      return { lines: read.map((line) => [line.label, Number(line.value), line.categories.length]), entryCategories: kept.categories.length };
    });
    expect(lines).toEqual({
      lines: [
        ['Marché', -8, 1],
        ['Courses', -2, 0],
      ],
      entryCategories: 0,
    });
  });

  it('attached at the same time as its order to one entry: the lines of both, each item once (the entry and the holder locked)', async () => {
    const entryId = await inWorkspace(async () => {
      const { list, order } = await listWithOrder();
      const entryId = await entryOf('Courses', -20);
      await Promise.all([attachEntry({ shoppingListId: list }, entryId), attachEntry({ orderId: order }, entryId)]);
      return entryId;
    });
    const lines = await linesOf(entryId);
    expect(lines.map(([label]) => label).sort()).toEqual(['Commande n° 7', 'Courses']);
    expect(sumOf(lines, ([, value]) => value)).toBe(-5);
  });

  it('attached while its bread is put in an order: one payer only, whichever comes first under the lock', async () => {
    const { entryId, bread, update } = await inWorkspace(async () => {
      const { list, order, milk, bread } = await listWithOrder();
      const entryId = await entryOf('Courses', -20);
      const [, update] = await Promise.all([attachEntry({ shoppingListId: list }, entryId), refusalOf(updateOrder(order, { itemIds: [milk, bread] }))]);
      return { entryId, bread, update };
    });
    const { orderId } = await inWorkspace(() => prisma.shoppingItem.findUniqueOrThrow({ where: { id: bread }, select: { orderId: true } }));
    const lines = await linesOf(entryId);
    // The list first: the bread is paid with it, the order refused; the order first: the bread in it, the list pays nothing.
    expect([
      { lines: [['Courses', -2]], inOrder: false, update: PAID_WITH_LIST },
      { lines: [], inOrder: true, update: '' },
    ]).toContainEqual({ lines, inOrder: orderId !== null, update });
  });

  it('paid: « Partiellement payée » while an item that counts has no payer, « Payée » once each has one', async () => {
    const states = await inWorkspace(async () => {
      const { list, order, jam } = await listWithOrder();
      const read = async () => (await shoppingListPayments([list])).get(list) ?? null;
      const before = await read();
      await attachEntry({ shoppingListId: list }, await entryOf('Marché', -10));
      // The bread paid in the store; the milk (its order not paid) and the jam (not bought) without payer.
      const partly = await read();
      await attachEntry({ orderId: order }, await entryOf('Drive', -10));
      await setItemPurchased(jam, true);
      return { before, partly, after: await read() };
    });
    expect(states).toEqual({ before: null, partly: 'PARTIAL', after: 'PAID' });
  });

  it('paid: an item not bought with no quantity typed by hand does not count', async () => {
    const state = await inWorkspace(async () => {
      const list = await createShoppingList({ label: 'Marché', taskIds: [], missing: false });
      const bread = await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Pain', typedQuantity: 1, unitPrice: 2 });
      await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'Sel', typedQuantity: 0 });
      await setItemPurchased(bread.id, true);
      await attachEntry({ shoppingListId: list.id }, await entryOf('Marché', -2));
      return (await shoppingListPayments([list.id])).get(list.id);
    });
    expect(state).toBe('PAID');
  });

  it('the same product in two orders: each item asks for its own quantity, sharing the stock in their order', async () => {
    const toBuy = await inWorkspace(async () => {
      const list = await createShoppingList({ label: 'Habits', taskIds: [], missing: false });
      const product = await prisma.shoppingProduct.create({ data: { label: 'Pantalon', stockTracked: true } });
      await addToStock({ productId: product.id, locationId: null, quantity: 1, expiresAt: null });
      const first = await createOrder(list.id, { ...ORDER, number: '1' });
      const second = await createOrder(list.id, { ...ORDER, number: '2' });
      await addProducts({ orderId: first.id }, [product.id]);
      await addProducts({ orderId: second.id }, [product.id]);
      const items = await prisma.shoppingItem.findMany({ where: { shoppingListId: list.id }, orderBy: BY_POSITION_ONLY });
      for (const item of items) await needOf(item.id, 2);
      const read = await itemsToBuy([list.id]);
      return items.map((item) => [item.orderId === first.id ? 'first' : 'second', read.get(item.id)?.quantity ?? null]);
    });
    // 2 asked in each, 1 in stock: 1 then 2 to buy.
    expect(toBuy).toEqual([
      ['first', 1],
      ['second', 2],
    ]);
  });

  it('an entry moved into another one: the lists and orders it pays follow it', async () => {
    const { list, order, target } = await inWorkspace(async () => {
      const { list, order } = await listWithOrder();
      const entryId = await entryOf('Carte', -20);
      const target = await entryOf('Relevé', -100);
      await attachEntry({ shoppingListId: list }, entryId);
      await attachEntry({ orderId: order }, entryId);
      await moveEntryLinks([entryId], target);
      return { list, order, target };
    });
    const rows = await inWorkspace(async () => [
      (await prisma.shoppingList.findUniqueOrThrow({ where: { id: list } })).entryId,
      (await prisma.shoppingOrder.findUniqueOrThrow({ where: { id: order } })).entryId,
    ]);
    expect(rows).toEqual([target, target]);
  });
});

/**
 * Products milk, bread and coffee, and a list « Petit-déjeuner » asking for 2 milk, 1 bread, 1 coffee and
 * 3 croissants (an item of its own).
 * @param {string} [label] Label of the list (unique in the workspace). Optional. Default = « Petit-déjeuner ».
 * @returns {Promise<{ milk: string, bread: string, coffee: string, list: string }>} Products and list.
 */
async function breakfast(label = 'Petit-déjeuner') {
  const milk = (await prisma.shoppingProduct.create({ data: { label: 'Lait' } })).id;
  const bread = (await prisma.shoppingProduct.create({ data: { label: 'Pain' } })).id;
  const coffee = (await prisma.shoppingProduct.create({ data: { label: 'Café' } })).id;
  const list = (await createList({ label, note: null, projectId: null, categoryIds: [] })).id;
  for (const [productId, label, quantity] of [
    [milk, 'Lait', 2],
    [bread, 'Pain', 1],
    [coffee, 'Café', 1],
    [null, 'Croissants', 3],
  ] as const) {
    await addListItem(list, { productId, label, categoryId: null, quantity, unitId: null, note: null });
  }
  return { milk, bread, coffee, list };
}

/**
 * Items of a holder as read: label, order (as a name given), what the lists ask for.
 * @param {string} holderId Holder (a list, or an order without list).
 * @param {Record<string, string>} names Name of each order.
 * @returns {Promise<[string, string | null, (number | null)[]][]>} Items.
 */
const itemsOf = (holderId: string, names: Record<string, string>) =>
  inWorkspace(async () =>
    (await prisma.shoppingItem.findMany({ where: { holderId }, include: { sources: SOURCES_ORDER }, orderBy: BY_POSITION_ONLY })).map((item): [string, string | null, (number | null)[]] => [
      item.label,
      item.orderId ? (names[item.orderId] ?? item.orderId) : null,
      item.sources.map((source) => fromDecimal(source.needed)),
    ]),
  );

describe('liste ajoutée à une commande', () => {
  it('of a list: its lines go on the list and into the order; one in no order is put in it, one of another order untouched (a new one made); taken out, from the order only', async () => {
    const { list, order, other, added, result } = await inWorkspace(async () => {
      const products = await breakfast();
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      await addProducts({ shoppingListId: list.id }, [products.milk, products.bread]);
      // Each wants 1 by hand.
      for (const item of await prisma.shoppingItem.findMany({ where: { shoppingListId: list.id } })) await updateItem(item.id, { typedQuantity: 1 });
      const bread = await prisma.shoppingItem.findFirstOrThrow({ where: { shoppingListId: list.id, productId: products.bread } });
      const other = await createOrder(list.id, { ...ORDER, itemIds: [bread.id] });
      const order = await createOrder(list.id, ORDER);
      const result = await addListToShoppingList({ orderId: order.id }, products.list, 1);
      return { list: list.id, order: order.id, other: other.id, added: products.list, result };
    });
    const names = { [order]: 'commande', [other]: 'autre' };
    // The bread of another order untouched: a new bread made in this order (the same product from two stores).
    expect(result).toEqual({ added: 4, covered: 0 });
    expect(await itemsOf(list, names)).toEqual([
      ['Lait', 'commande', [2]],
      ['Pain', 'autre', []],
      ['Pain', 'commande', [1]],
      ['Café', 'commande', [1]],
      ['Croissants', 'commande', [3]],
    ]);
    await inWorkspace(() => removeListFromShoppingList({ orderId: order }, added));
    // Milk stays in the order (typed by hand), its share back on the list in a new item; the bread, coffee and
    // croissants it alone brought leave the order with their share and stay on the list.
    expect(await itemsOf(list, names)).toEqual([
      ['Lait', 'commande', []],
      ['Pain', 'autre', []],
      ['Pain', null, [1]],
      ['Café', null, [1]],
      ['Croissants', null, [3]],
      ['Lait', null, [2]],
    ]);
  });

  it('taken out of an order: an item it alone brought gives its share to the item of the list not bought yet in no order of the same product, deleted, or kept with its comments', async () => {
    /**
     * A list, an order with the list, then croissants added to the list by hand, and the list taken out of the order.
     * @param {boolean} commented The croissants of the order have a comment.
     * @returns {Promise<[string, string | null, (number | null)[]][]>} Items of the list after.
     */
    const run = async (commented: boolean) => {
      const { list, order } = await inWorkspace(async () => {
        // Run twice in the workspace: a list of its own each time.
        const products = await breakfast(commented ? 'Petit-déjeuner commenté' : 'Petit-déjeuner');
        const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
        const order = await createOrder(list.id, ORDER);
        await addListToShoppingList({ orderId: order.id }, products.list, 1);
        await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'croissants', typedQuantity: 2 });
        const ordered = await prisma.shoppingItem.findFirstOrThrow({ where: { orderId: order.id, label: 'Croissants' } });
        if (commented) await addComment('SHOPPING_ITEM', ordered.id, 'Au beurre.');
        await removeListFromShoppingList({ orderId: order.id }, products.list);
        return { list: list.id, order: order.id };
      });
      return itemsOf(list, { [order]: 'commande' });
    };
    // The croissants by hand take the share of the list; those of the order go (milk, bread, coffee: back on the list).
    expect(await run(false)).toEqual([
      ['Lait', null, [2]],
      ['Pain', null, [1]],
      ['Café', null, [1]],
      ['croissants', null, [3]],
    ]);
    // Commented, those of the order stay in it, without their share.
    expect(await run(true)).toEqual([
      ['Lait', null, [2]],
      ['Pain', null, [1]],
      ['Café', null, [1]],
      ['Croissants', 'commande', []],
      ['croissants', null, [3]],
    ]);
  });

  it('taken out of an order: two of its items of one product give their shares to the same item of the list, summed', async () => {
    const { list, order } = await inWorkspace(async () => {
      const products = await breakfast();
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      const order = await createOrder(list.id, ORDER);
      await addListToShoppingList({ orderId: order.id }, products.list, 1);
      const ordered = await prisma.shoppingItem.findFirstOrThrow({ where: { orderId: order.id, label: 'Croissants' } });
      // A second croissants item of the order with a share of the same list (another date), nothing typed by hand.
      const copy = await duplicateItem(ordered.id);
      await prisma.shoppingItem.update({ where: { id: copy.id }, data: { typedQuantity: null } });
      await prisma.shoppingItemSource.create({ data: { itemId: copy.id, listId: products.list, label: 'Petit-déjeuner', needed: 2, position: 0 } });
      await addItem({ shoppingListId: list.id }, { ...ITEM, label: 'croissants', typedQuantity: 1 });
      await removeListFromShoppingList({ orderId: order.id }, products.list);
      return { list: list.id, order: order.id };
    });
    expect((await itemsOf(list, { [order]: 'commande' })).filter(([label]) => label.toLowerCase() === 'croissants')).toEqual([['croissants', null, [5]]]);
  });

  it('an order paid: an item bought in it never leaves it (back to the list, into another order), nor is the order deleted', async () => {
    const refusals = await inWorkspace(async () => {
      const { list, order, milk } = await listWithOrder();
      await setItemPurchased(milk, true);
      await attachEntry({ orderId: order }, await entryOf('Drive', -10));
      return {
        update: await refusalOf(updateOrder(order, { itemIds: [] })),
        other: await refusalOf(createOrder(list, { ...ORDER, itemIds: [milk] })),
        remove: await refusalOf(deleteOrder(order)),
      };
    });
    expect(refusals).toEqual({ update: BOUGHT_IN_PAID_ORDER, other: BOUGHT_IN_PAID_ORDER, remove: BOUGHT_IN_PAID_ORDER });
  });

  it('without list: its lines go into the order only, summed with its items', async () => {
    const { order, items } = await inWorkspace(async () => {
      const products = await breakfast();
      const order = await createOrder(null, ORDER);
      await addProducts({ orderId: order.id }, [products.milk]);
      await addListToShoppingList({ orderId: order.id }, products.list, 2);
      return { order: order.id, items: await prisma.shoppingItem.findMany({ where: { orderId: order.id }, select: { shoppingListId: true, holderId: true } }) };
    });
    expect(items.every((item) => item.shoppingListId === null && item.holderId === order)).toBe(true);
    expect(await itemsOf(order, { [order]: 'commande' })).toEqual([
      ['Lait', 'commande', [4]],
      ['Pain', 'commande', [2]],
      ['Café', 'commande', [2]],
      ['Croissants', 'commande', [6]],
    ]);
  });

  it('two lists added at once to an order and to its list: summed one after the other under the lock of the list', async () => {
    const { list, order } = await inWorkspace(async () => {
      const products = await breakfast();
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      const order = await createOrder(list.id, ORDER);
      await Promise.all([addListToShoppingList({ orderId: order.id }, products.list, 1), addListToShoppingList({ shoppingListId: list.id }, products.list, 1)]);
      return { list: list.id, order: order.id };
    });
    // Each line once on the list, its share doubled, in the order whichever came first (made in it, or put in it from
    // the list when the order's list comes second).
    const items = await itemsOf(list, { [order]: 'commande' });
    expect(items.map(([label, , needs]) => [label, needs])).toEqual([
      ['Lait', [4]],
      ['Pain', [2]],
      ['Café', [2]],
      ['Croissants', [6]],
    ]);
    expect(items.every(([, inOrder]) => inOrder === 'commande')).toBe(true);
  });
});
