import { beforeEach, describe, expect, it } from 'vitest';
import { sumOf } from '@ordo/shared';
import { prisma } from '../src/db';
import { addItem, addProducts, createShoppingList, deleteItem, duplicateItem, duplicateShoppingList, setItemPurchased, updateItem } from '../src/services/shopping/shopping';
import { addListItem, addListToShoppingList, createShoppingListFrom, createList, deleteList, removeListFromShoppingList } from '../src/services/shopping/lists';
import { addPurchase, addToStock, useList } from '../src/services/shopping/stock';
import { BOUGHT_QUANTITY_MESSAGE, updatePurchase } from '../src/services/shopping/purchases';
import { createDelivery, createOrder, setDeliveryReceived } from '../src/services/shopping/orders';
import { COVERED_MESSAGE, NOTHING_TO_BUY_MESSAGE, SOURCES_ORDER } from '../src/services/shopping/list-parts';
import { itemsToBuy } from '../src/services/shopping/list-stock';
import { BY_POSITION_ONLY } from '../src/services/core/ordering';
import { fromDecimal } from '../src/services/core/decimal';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace, needOf } from './database';

// What the items of a shopping list are to buy (`docs/business-rules/supplies/shopping.md`): read when the list is read,
// the quantity typed by hand, else the computed one (what its lists ask for less the stock of a product followed in
// stock); an item the stock covers stays at 0 with its lists; once bought, what was bought.

let workspace: WorkspaceScope;

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

/**
 * Flour followed in stock (3 in stock), and three recipes: crêpes and waffles (2 flour each), a cake (5 flour, 6 eggs
 * not followed).
 * @returns {Promise<{ flour: string, crepes: string, waffles: string, cake: string }>} Product and lists.
 */
async function recipes() {
  const flour = (await prisma.shoppingProduct.create({ data: { label: 'Farine', stockTracked: true } })).id;
  await addToStock({ productId: flour, locationId: null, quantity: 3, expiresAt: null });
  /**
   * A list asking for some flour.
   * @param {string} label Label.
   * @param {number} quantity Flour.
   * @returns {Promise<string>} List.
   */
  const list = async (label: string, quantity: number): Promise<string> => {
    const id = (await createList({ label, note: null, projectId: null, categoryIds: [] })).id;
    await addListItem(id, { productId: flour, label: 'Farine', categoryId: null, quantity, unitId: null, note: null });
    return id;
  };
  const crepes = await list('Crêpes', 2);
  const waffles = await list('Gaufres', 2);
  const cake = await list('Gâteau', 5);
  await addListItem(cake, { productId: null, label: 'Œufs', categoryId: null, quantity: 6, unitId: null, note: null });
  return { flour, crepes, waffles, cake };
}

/**
 * Items of a list as read: label, what it is to buy (bought: what was bought), whether the stock covers it, what each
 * of its lists asks for.
 * @param {string} shoppingListId Shopping list.
 * @returns {Promise<[string, number | null, boolean, (number | null)[]][]>} Items.
 */
const itemsOf = (shoppingListId: string) =>
  inWorkspace(async () => {
    const toBuy = await itemsToBuy([shoppingListId]);
    return (await prisma.shoppingItem.findMany({ where: { shoppingListId }, include: { sources: SOURCES_ORDER }, orderBy: BY_POSITION_ONLY })).map((item) => [
      item.label,
      item.purchasedAt ? fromDecimal(item.quantity) : (toBuy.get(item.id)?.quantity ?? null),
      Boolean(toBuy.get(item.id)?.covered),
      item.sources.map((source) => fromDecimal(source.needed)),
    ]);
  });

/**
 * Another item of a product on a shopping list, after the others, asking (by a list of its own) for some of it.
 * @param {string} shoppingListId Shopping list.
 * @param {string} productId Product.
 * @param {number} needed What its list asks for.
 * @returns {Promise<string>} Item.
 */
const itemNeeding = async (shoppingListId: string, productId: string, needed: number): Promise<string> => {
  const position = await prisma.shoppingItem.count({ where: { holderId: shoppingListId } });
  const item = await prisma.shoppingItem.create({ data: { shoppingListId, holderId: shoppingListId, productId, label: 'Farine', position } });
  await needOf(item.id, needed);
  return item.id;
};

/**
 * A new empty list.
 * @returns {Promise<string>} List.
 */
const newList = async (): Promise<string> => (await createShoppingList({ label: 'Courses', taskIds: [], missing: false })).id;

describe('liste d’achats : ce qui manque au stock', () => {
  it('keeps at 0 a line the stock covers, then buys what lacks once a second list asks for more', async () => {
    const { shoppingListId, first, second } = await inWorkspace(async () => {
      const { crepes, waffles } = await recipes();
      const list = await newList();
      return { shoppingListId: list, first: await addListToShoppingList({ shoppingListId: list }, crepes, 1), second: await addListToShoppingList({ shoppingListId: list }, waffles, 1) };
    });
    expect(first).toEqual({ added: 0, covered: 1 });
    expect(second).toEqual({ added: 1, covered: 0 });
    // 3 in stock, 2 + 2 asked: 1 to buy.
    expect(await itemsOf(shoppingListId)).toEqual([['Farine', 1, false, [2, 2]]]);
  });

  it('buys 4 for 5 then 2 asked, and reads it again once a list is taken out', async () => {
    const { shoppingListId, cake } = await inWorkspace(async () => {
      const lists = await recipes();
      const list = await newList();
      await addListToShoppingList({ shoppingListId: list }, lists.cake, 1);
      await addListToShoppingList({ shoppingListId: list }, lists.crepes, 1);
      return { shoppingListId: list, cake: lists.cake };
    });
    expect(await itemsOf(shoppingListId)).toEqual([
      ['Farine', 4, false, [5, 2]],
      ['Œufs', 6, false, [6]],
    ]);

    // The cake taken out: the crêpes are covered by the stock, the eggs it alone brought leave.
    await inWorkspace(() => removeListFromShoppingList({ shoppingListId }, cake));
    expect(await itemsOf(shoppingListId)).toEqual([['Farine', 0, true, [2]]]);
  });

  it('makes a list of lists that share the stock', async () => {
    const { shoppingListId, result } = await inWorkspace(async () => {
      const lists = await recipes();
      const made = await createShoppingListFrom({ label: 'Courses', taskIds: [], missing: false, listIds: [lists.crepes, lists.cake] });
      return { shoppingListId: made.shoppingList.id, result: { added: made.added, covered: made.covered } };
    });
    expect(result).toEqual({ added: 2, covered: 1 });
    expect(await itemsOf(shoppingListId)).toEqual([
      ['Farine', 4, false, [2, 5]],
      ['Œufs', 6, false, [6]],
    ]);
  });

  it('buys a quantity typed by hand in place of the computed one, never covered; emptied, the computed one again', async () => {
    const { typed, emptied } = await inWorkspace(async () => {
      const { crepes } = await recipes();
      const list = await newList();
      // 2 asked, 3 in stock: covered (0).
      await addListToShoppingList({ shoppingListId: list }, crepes, 1);
      const item = await prisma.shoppingItem.findFirstOrThrow({ where: { shoppingListId: list } });
      await updateItem(item.id, { typedQuantity: 3 });
      const typedNow = (await itemsToBuy([list])).get(item.id);
      await updateItem(item.id, { typedQuantity: null });
      return { typed: typedNow, emptied: (await itemsToBuy([list])).get(item.id) };
    });
    expect(typed).toMatchObject({ quantity: 3, computed: 0, covered: false });
    expect(emptied).toMatchObject({ quantity: 0, computed: 0, covered: true });
  });

  it('a quantity typed by hand on an item never changes what the others are to buy', async () => {
    const { before, after } = await inWorkspace(async () => {
      const { flour, crepes } = await recipes();
      const list = await newList();
      // 3 in stock: the crêpes' 2 covered, then 2 asked by another item: 1 to buy.
      await addListToShoppingList({ shoppingListId: list }, crepes, 1);
      const first = await prisma.shoppingItem.findFirstOrThrow({ where: { shoppingListId: list } });
      const second = await itemNeeding(list, flour, 2);
      /**
       * What the two items are to buy now.
       * @returns {Promise<(number | null)[]>} To buy.
       */
      const read = async () => {
        const toBuy = await itemsToBuy([list]);
        return [toBuy.get(first.id)?.quantity ?? null, toBuy.get(second)?.quantity ?? null];
      };
      const beforeTyping = await read();
      await updateItem(first.id, { typedQuantity: 5 });
      return { before: beforeTyping, after: await read() };
    });
    expect(before).toEqual([0, 1]);
    expect(after).toEqual([5, 1]);
  });

  it('a purchase that did not enter the stock claims nothing of it beyond what it wanted', async () => {
    const shoppingListId = await inWorkspace(async () => {
      const { flour, cake } = await recipes();
      const list = await newList();
      // 2 typed and bought (not in the stock: it claims nothing), the cake asks for 5: 3 in stock, 2 to buy.
      await prisma.shoppingItem.create({ data: { shoppingListId: list, holderId: list, productId: flour, label: 'Farine', quantity: 2, typedQuantity: 2, purchasedAt: new Date(), position: 0 } });
      await prisma.shoppingItem.create({ data: { shoppingListId: list, holderId: list, productId: flour, label: 'Farine', position: 1 } });
      await addListToShoppingList({ shoppingListId: list }, cake, 1);
      return list;
    });
    expect(await itemsOf(shoppingListId)).toEqual([
      ['Farine', 2, false, []],
      ['Farine', 2, false, [5]],
      ['Œufs', 6, false, [6]],
    ]);
  });

  it('counts a purchase that entered the stock in what the list wants: it never covers a later list too', async () => {
    const shoppingListId = await inWorkspace(async () => {
      const eggs = (await prisma.shoppingProduct.create({ data: { label: 'Œufs', stockTracked: true, autoStock: true } })).id;
      const omelette = (await createList({ label: 'Omelette', note: null, projectId: null, categoryIds: [] })).id;
      await addListItem(omelette, { productId: eggs, label: 'Œufs', categoryId: null, quantity: 3, unitId: null, note: null });
      const list = await newList();
      await addProducts({ shoppingListId: list }, [eggs]);
      const item = await prisma.shoppingItem.findFirstOrThrow({ where: { shoppingListId: list } });
      // 5 typed by hand, bought: 5 enter the stock by themselves.
      await updateItem(item.id, { typedQuantity: 5 });
      await setItemPurchased(item.id, true);
      await addListToShoppingList({ shoppingListId: list }, omelette, 1);
      return list;
    });
    // The 5 in stock are those bought for the 5 typed: the omelette's 3 are to buy.
    expect(await itemsOf(shoppingListId)).toEqual([
      ['Œufs', 5, false, []],
      ['Œufs', 3, false, [3]],
    ]);
  });

  it('buys again what the stock covered once the stock is used', async () => {
    const shoppingListId = await inWorkspace(async () => {
      const { crepes } = await recipes();
      const list = await newList();
      await addListToShoppingList({ shoppingListId: list }, crepes, 1);
      // The crêpes made: 2 of the 3 in stock taken, 1 left.
      await useList(crepes, 1);
      return list;
    });
    expect(await itemsOf(shoppingListId)).toEqual([['Farine', 1, false, [2]]]);
  });

  it('reads again the item left of a product once another one is removed', async () => {
    const { shoppingListId, before } = await inWorkspace(async () => {
      const { flour } = await recipes();
      const list = await newList();
      const first = await itemNeeding(list, flour, 3);
      const second = await itemNeeding(list, flour, 3);
      // Both ask for 3 of the 3 in stock: the second has 3 to buy.
      const toBuy = (await itemsToBuy([list])).get(second)?.quantity;
      await deleteItem(first);
      return { shoppingListId: list, before: toBuy };
    });
    // The first removed, the stock covers the second.
    expect(before).toBe(3);
    expect(await itemsOf(shoppingListId)).toEqual([['Farine', 0, true, [3]]]);
  });

  it('duplicates an item typing by hand the quantity it shows, without its lists', async () => {
    const copies = await inWorkspace(async () => {
      const { cake } = await recipes();
      const list = await newList();
      await addListToShoppingList({ shoppingListId: list }, cake, 1);
      const flour = await prisma.shoppingItem.findFirstOrThrow({ where: { shoppingListId: list, label: 'Farine' } });
      // 5 asked, 3 in stock: 2 computed, copied as 2 typed.
      const computed = await duplicateItem(flour.id);
      // 1 typed (5 asked): copied as 1 typed, never 6.
      await updateItem(flour.id, { typedQuantity: 1 });
      const typed = await duplicateItem(flour.id);
      const toBuy = await itemsToBuy([list]);
      return [computed, typed].map((copy) => ({ typedQuantity: fromDecimal(copy.typedQuantity), toBuy: toBuy.get(copy.id) }));
    });
    expect(copies).toMatchObject([
      { typedQuantity: 2, toBuy: { quantity: 2, computed: null, covered: false } },
      { typedQuantity: 1, toBuy: { quantity: 1, computed: null, covered: false } },
    ]);
  });

  it('a purchase typed by hand claims what it took of the stock then plus what it typed: never its lists twice', async () => {
    const toBuy = await inWorkspace(async () => {
      const salt = (await prisma.shoppingProduct.create({ data: { label: 'Sel', stockTracked: true, autoStock: true } })).id;
      const list = await newList();
      // 3 asked, none in stock, 3 typed and bought (entered the stock), then 4 more put in the stock from it: 7.
      const first = await itemNeeding(list, salt, 3);
      await updateItem(first, { typedQuantity: 3 });
      await setItemPurchased(first, true);
      await addPurchase({ shoppingItemId: first, quantity: 4, locationId: null, expiresAt: null });
      // It claims 3: the other 4 cover a new item asking for 4.
      const second = await itemNeeding(list, salt, 4);
      return (await itemsToBuy([list])).get(second);
    });
    expect(toBuy).toMatchObject({ quantity: 0, covered: true });
  });

  it.each([
    // Stock 2, 3 asked, 1 computed, 4 typed: takes 2 and buys 4: nothing free before or after; a later item asking for 4 buys 4.
    ['typed over the computed one', 2, 3, 4, 4, 4],
    // Stock 10, 3 asked and covered, 2 typed in more: 7 free before and after; a later item asking for 8 buys 1.
    ['typed in more of what the stock covers', 10, 3, 2, 8, 1],
  ])('a purchase typed by hand frees nothing of the stock it took (%s)', async (_case, stock, asked, typed, later, expected) => {
    const { before, after, taken, untaken } = await inWorkspace(async () => {
      const oil = (await prisma.shoppingProduct.create({ data: { label: 'Huile', stockTracked: true, autoStock: true } })).id;
      await addToStock({ productId: oil, locationId: null, quantity: stock, expiresAt: null });
      const list = await newList();
      const first = await itemNeeding(list, oil, asked);
      await updateItem(first, { typedQuantity: typed });
      const second = await itemNeeding(list, oil, later);
      const beforeBuying = (await itemsToBuy([list])).get(second)?.quantity;
      const bought = await setItemPurchased(first, true);
      const afterBuying = (await itemsToBuy([list])).get(second)?.quantity;
      // Unticked: what it took goes with its purchase.
      const unticked = await setItemPurchased(first, false);
      return { before: beforeBuying, after: afterBuying, taken: fromDecimal(bought.stockTaken), untaken: unticked.stockTaken };
    });
    expect(before).toBe(expected);
    expect(after).toBe(expected);
    expect(taken).toBe(stock >= asked ? asked : stock);
    expect(untaken).toBeNull();
  });

  it('refuses to tick bought a line the stock covers, and buys the quantity typed by hand in its place', async () => {
    const { covered, bought } = await inWorkspace(async () => {
      const { crepes } = await recipes();
      const list = await newList();
      await addListToShoppingList({ shoppingListId: list }, crepes, 1);
      const item = await prisma.shoppingItem.findFirstOrThrow({ where: { shoppingListId: list } });
      // 2 asked by the crêpes, 3 in stock: covered.
      const coveredNow = (await itemsToBuy([list])).get(item.id);
      await expect(setItemPurchased(item.id, true)).rejects.toThrow(COVERED_MESSAGE);
      // 1 typed by hand: bought for it.
      await updateItem(item.id, { typedQuantity: 1 });
      return { covered: coveredNow, bought: fromDecimal((await setItemPurchased(item.id, true)).quantity) };
    });
    expect(covered).toMatchObject({ quantity: 0, covered: true });
    expect(bought).toBe(1);
  });

  it('refuses to change the quantity typed by hand of a bought item: what it keeps of the stock does not move', async () => {
    const { before, after, kept, same } = await inWorkspace(async () => {
      const oil = (await prisma.shoppingProduct.create({ data: { label: 'Huile', stockTracked: true, autoStock: false } })).id;
      await addToStock({ productId: oil, locationId: null, quantity: 2, expiresAt: null });
      const list = await newList();
      // 3 asked, 2 in stock, 4 typed and bought: it took the 2 of the stock.
      const first = await itemNeeding(list, oil, 3);
      await updateItem(first, { typedQuantity: 4 });
      const bought = await setItemPurchased(first, true);
      const second = await itemNeeding(list, oil, 4);
      const beforeChange = (await itemsToBuy([list])).get(second)?.quantity;
      await expect(updateItem(first, { typedQuantity: 1 })).rejects.toThrow(BOUGHT_QUANTITY_MESSAGE);
      // The same quantity given again is no change.
      const unchanged = await updateItem(first, { typedQuantity: 4, note: 'Bio' });
      const afterChange = (await itemsToBuy([list])).get(second)?.quantity;
      const now = await prisma.shoppingItem.findUniqueOrThrow({ where: { id: first } });
      return {
        before: beforeChange,
        after: afterChange,
        kept: [fromDecimal(bought.stockTaken), fromDecimal(now.quantity), fromDecimal(now.typedQuantity), fromDecimal(now.stockTaken)],
        same: unchanged.note,
      };
    });
    expect([before, after]).toEqual([4, 4]);
    expect(kept).toEqual([2, 4, 4, 2]);
    expect(same).toBe('Bio');
  });

  it.each([
    ['entered the stock by itself', true, 5],
    ['not entered the stock', false, 3],
  ])('counts first what a purchase still claims of the stock (%s)', async (_case, autoStock, stockAfter) => {
    const { before, after, inStock } = await inWorkspace(async () => {
      const rice = (await prisma.shoppingProduct.create({ data: { label: 'Riz', stockTracked: true, autoStock } })).id;
      await addToStock({ productId: rice, locationId: null, quantity: 3, expiresAt: null });
      const list = await newList();
      const first = await itemNeeding(list, rice, 5);
      const second = await itemNeeding(list, rice, 4);
      /**
       * What the two items are to buy now.
       * @returns {Promise<(number | null)[]>} To buy.
       */
      const read = async () => {
        const toBuy = await itemsToBuy([list]);
        return [toBuy.get(first)?.quantity ?? null, toBuy.get(second)?.quantity ?? null];
      };
      // 3 in stock, 5 then 4 asked: 2 and 4 to buy.
      const beforeBuying = await read();
      // The first bought (2): it still claims 5 of the stock (3 + its 2 when they entered it), the second still 4.
      await setItemPurchased(first, true);
      const lots = await prisma.stockLot.findMany({ where: { productId: rice } });
      return { before: beforeBuying, after: (await read())[1], inStock: sumOf(lots, (lot) => fromDecimal(lot.quantity) ?? 0) };
    });
    expect(before).toEqual([2, 4]);
    expect(inStock).toBe(stockAfter);
    expect(after).toBe(4);
  });

  it.each([
    ['what its lists ask for', null],
    ['what it took of the stock then plus a quantity typed by hand', 4],
  ])('a purchase replaced by another product keeps of the stock of the product received %s, and gives back the stock of its own', async (_label, typed) => {
    const { list, bought, organic, milkProbe, organicProbe } = await inWorkspace(async () => {
      const milk = (await prisma.shoppingProduct.create({ data: { label: 'Lait', stockTracked: true } })).id;
      const organic = (await prisma.shoppingProduct.create({ data: { label: 'Lait bio', stockTracked: true } })).id;
      await addToStock({ productId: milk, locationId: null, quantity: 2, expiresAt: null });
      await addToStock({ productId: organic, locationId: null, quantity: 3, expiresAt: null });
      const list = await newList();
      // 5 asked, 2 in stock: 3 to buy, 2 taken of the stock; the others of each product after it.
      const bought = await itemNeeding(list, milk, 5);
      const milkProbe = await itemNeeding(list, milk, 2);
      const organicProbe = await itemNeeding(list, organic, 3);
      if (typed !== null) await updateItem(bought, { typedQuantity: typed });
      return { list, bought, organic, milkProbe, organicProbe };
    });
    /**
     * What the item bought takes of the stock and what the others are to buy.
     * @returns {Promise<{ taken: number | null, milk: number | null, organic: number | null }>} Quantities.
     */
    const read = () =>
      inWorkspace(async () => {
        const toBuy = await itemsToBuy([list]);
        return { taken: toBuy.get(bought)?.taken ?? null, milk: toBuy.get(milkProbe)?.quantity ?? null, organic: toBuy.get(organicProbe)?.quantity ?? null };
      });
    expect(await read()).toEqual({ taken: 2, milk: 2, organic: 0 });
    await inWorkspace(() => setItemPurchased(bought, true));
    // Bought (3, or 4 typed, not in the stock): it keeps the 2 it took of the milk.
    expect(await inWorkspace(() => prisma.shoppingItem.findUniqueOrThrow({ where: { id: bought } }))).toMatchObject({ purchasedAt: expect.any(Date) });
    expect(await read()).toMatchObject({ milk: 2, organic: 0 });
    // Replaced by organic milk: the 2 go back to the milk, and are taken of the organic milk.
    await inWorkspace(() => updatePurchase(bought, { replacementId: organic }));
    expect(await read()).toMatchObject({ milk: 0, organic: 2 });
    // Its replacement taken back: as bought.
    await inWorkspace(() => updatePurchase(bought, { replacementId: null }));
    expect(await read()).toMatchObject({ milk: 2, organic: 0 });
    // Replaced again then unticked: as before the purchase.
    await inWorkspace(() => updatePurchase(bought, { replacementId: organic }));
    await inWorkspace(() => setItemPurchased(bought, false));
    expect(await read()).toEqual({ taken: 2, milk: 2, organic: 0 });
  });

  it('frees for the others what entered the stock beyond what was bought', async () => {
    const toBuy = await inWorkspace(async () => {
      const milk = (await prisma.shoppingProduct.create({ data: { label: 'Lait', stockTracked: true } })).id;
      const list = await newList();
      const first = await itemNeeding(list, milk, 2);
      // 2 bought, 5 put in the stock by hand from it: it claims 2, 3 are free.
      await setItemPurchased(first, true);
      await addPurchase({ shoppingItemId: first, quantity: 5, locationId: null, expiresAt: null });
      const second = await itemNeeding(list, milk, 4);
      return (await itemsToBuy([list])).get(second)?.quantity;
    });
    expect(toBuy).toBe(1);
  });

  it('places a new source after the others, never at the place of one', async () => {
    const positions = await inWorkspace(async () => {
      const { crepes, waffles, cake } = await recipes();
      const list = await newList();
      await addListToShoppingList({ shoppingListId: list }, crepes, 1);
      await addListToShoppingList({ shoppingListId: list }, waffles, 1);
      await removeListFromShoppingList({ shoppingListId: list }, crepes);
      await addListToShoppingList({ shoppingListId: list }, cake, 1);
      const flour = await prisma.shoppingItem.findFirstOrThrow({ where: { shoppingListId: list, label: 'Farine' }, include: { sources: SOURCES_ORDER } });
      return flour.sources.map((source) => [source.label, source.position]);
    });
    expect(positions).toEqual([
      ['Gaufres', 1],
      ['Gâteau', 2],
    ]);
  });

  it('sums two lists added at once one after the other: one item, both needs', async () => {
    const shoppingListId = await inWorkspace(async () => {
      const { crepes, waffles } = await recipes();
      const list = await newList();
      await Promise.all([addListToShoppingList({ shoppingListId: list }, crepes, 1), addListToShoppingList({ shoppingListId: list }, waffles, 1)]);
      return list;
    });
    // 2 + 2 asked, 3 in stock: 1, whatever list came first.
    expect(await itemsOf(shoppingListId)).toEqual([['Farine', 1, false, [2, 2]]]);
  });

  it('keeps an item with comments once the list that alone brought it is taken out', async () => {
    const shoppingListId = await inWorkspace(async () => {
      const { cake } = await recipes();
      const list = await newList();
      await addListToShoppingList({ shoppingListId: list }, cake, 1);
      const eggs = await prisma.shoppingItem.findFirstOrThrow({ where: { shoppingListId: list, label: 'Œufs' } });
      await prisma.comment.create({ data: { body: 'Bio', shoppingItemId: eggs.id } });
      await removeListFromShoppingList({ shoppingListId: list }, cake);
      return list;
    });
    // The flour goes; the eggs stay, without quantity.
    expect(await itemsOf(shoppingListId)).toEqual([['Œufs', null, false, []]]);
  });

  it('takes the missing products on a new list without quantity, to fill in', async () => {
    const shoppingListId = await inWorkspace(async () => {
      const rice = (await prisma.shoppingProduct.create({ data: { label: 'Riz', stockTracked: true, stockThreshold: 5 } })).id;
      await addToStock({ productId: rice, locationId: null, quantity: 3, expiresAt: null });
      await prisma.shoppingProduct.create({ data: { label: 'Sel', missing: true, renewal: 'OCCASIONAL' } });
      return (await createShoppingList({ label: 'Courses', taskIds: [], missing: true })).id;
    });
    // The rice under its threshold, the occasional salt marked by hand: both on the list, without quantity.
    expect(await itemsOf(shoppingListId)).toEqual([
      ['Riz', null, false, []],
      ['Sel', null, false, []],
    ]);
  });

  it('receives a delivery without ticking bought the items the stock covers', async () => {
    const { ticked, eggs, flourBought } = await inWorkspace(async () => {
      const { crepes } = await recipes();
      const list = await newList();
      await addListToShoppingList({ shoppingListId: list }, crepes, 1);
      const flour = await prisma.shoppingItem.findFirstOrThrow({ where: { shoppingListId: list } });
      const egg = await addItem({ shoppingListId: list }, { label: 'Œufs', categoryId: null, storeId: null, url: null, note: null, unitId: null, unitPrice: null, typedQuantity: 6 });
      const order = await createOrder(list, { storeId: null, date: '2026-12-11', number: null, url: null, itemIds: [flour.id, egg.id] });
      const delivery = await createDelivery(order.id, { label: null, trackingUrl: null, pickup: false, windowFrom: null, windowTo: null, address: null, lat: null, lon: null, itemIds: [flour.id, egg.id] });
      return {
        ticked: await setDeliveryReceived(delivery.id, true),
        eggs: egg.id,
        flourBought: (await prisma.shoppingItem.findUniqueOrThrow({ where: { id: flour.id } })).purchasedAt,
      };
    });
    // The flour (covered by the stock) is left as it is; the eggs are bought.
    expect(ticked).toEqual([eggs]);
    expect(flourBought).toBeNull();
  });
});

describe('liste d’achats dupliquée : les parts de ses listes copiées', () => {
  /**
   * A shopping list with the cake added (5 flour of the 3 in stock: 2 to buy; 6 eggs), changed by a function, then
   * duplicated.
   * @param {(items: { flour: string, eggs: string, cake: string }) => Promise<void>} [change] Change made before the copy. Optional. Default = none.
   * @returns {Promise<{ original: string, copy: string, cake: string }>} Original, copy and the list added.
   */
  const duplicatedCake = (change: (items: { flour: string; eggs: string; cake: string }) => Promise<void> = async () => {}) =>
    inWorkspace(async () => {
      const { cake } = await recipes();
      const original = await newList();
      await addListToShoppingList({ shoppingListId: original }, cake, 1);
      const item = async (label: string) => (await prisma.shoppingItem.findFirstOrThrow({ where: { shoppingListId: original, label } })).id;
      await change({ flour: await item('Farine'), eggs: await item('Œufs'), cake });
      return { original, copy: (await duplicateShoppingList(original)).id, cake };
    });

  /**
   * Items of a shopping list as stored: label, quantity typed by hand, bought, what it took of the stock, the lists of its sources.
   * @param {string} shoppingListId Shopping list.
   * @returns {Promise<object[]>} Items.
   */
  const storedOf = (shoppingListId: string) =>
    inWorkspace(async () =>
      (await prisma.shoppingItem.findMany({ where: { shoppingListId }, include: { sources: SOURCES_ORDER }, orderBy: BY_POSITION_ONLY })).map((item) => ({
        label: item.label,
        typedQuantity: fromDecimal(item.typedQuantity),
        quantity: fromDecimal(item.quantity),
        purchasedAt: item.purchasedAt,
        stockTaken: fromDecimal(item.stockTaken),
        optional: item.optional,
        lists: item.sources.map((source) => source.listId),
      })),
    );

  it('holds the lists added to the original: the same shares, the same computed quantities, the stock counted on its own', async () => {
    const { original, copy, cake } = await duplicatedCake();
    // 5 flour asked, 3 in stock: 2 to buy in each (each shopping list counts all the stock).
    expect(await itemsOf(copy)).toEqual([
      ['Farine', 2, false, [5]],
      ['Œufs', 6, false, [6]],
    ]);
    expect(await itemsOf(original)).toEqual(await itemsOf(copy));
    expect((await storedOf(copy)).map((item) => item.lists)).toEqual([[cake], [cake]]);
  });

  it('a list removed from the copy leaves the original as it was', async () => {
    const { original, copy, cake } = await duplicatedCake();
    await inWorkspace(() => removeListFromShoppingList({ shoppingListId: copy }, cake));
    expect(await itemsOf(copy)).toEqual([]);
    expect(await itemsOf(original)).toEqual([
      ['Farine', 2, false, [5]],
      ['Œufs', 6, false, [6]],
    ]);
  });

  it('keeps the quantity typed by hand of the original (none: none)', async () => {
    const { copy } = await duplicatedCake(async ({ flour }) => {
      await updateItem(flour, { typedQuantity: 1 });
    });
    expect(await storedOf(copy)).toMatchObject([
      { label: 'Farine', typedQuantity: 1 },
      { label: 'Œufs', typedQuantity: null },
    ]);
    expect(await itemsOf(copy)).toEqual([
      ['Farine', 1, false, [5]],
      ['Œufs', 6, false, [6]],
    ]);
  });

  it('a bought original is copied not bought, to buy what its lists ask for less the stock', async () => {
    const { original, copy } = await duplicatedCake(async ({ flour, eggs }) => {
      await setItemPurchased(flour, true);
      await updateItem(eggs, { optional: true });
    });
    expect(await storedOf(original)).toMatchObject([{ label: 'Farine', quantity: 2, stockTaken: 3 }, { optional: true }]);
    expect(await storedOf(copy)).toEqual([
      { label: 'Farine', typedQuantity: null, quantity: null, purchasedAt: null, stockTaken: null, optional: false, lists: [expect.any(String)] },
      { label: 'Œufs', typedQuantity: null, quantity: null, purchasedAt: null, stockTaken: null, optional: false, lists: [expect.any(String)] },
    ]);
    expect(await itemsOf(copy)).toEqual([
      ['Farine', 2, false, [5]],
      ['Œufs', 6, false, [6]],
    ]);
  });

  /**
   * An item of a shopping list by its label.
   * @param {string} shoppingListId Shopping list.
   * @param {string} label Label.
   * @returns {Promise<string>} Item.
   */
  const itemOf = async (shoppingListId: string, label: string): Promise<string> => (await prisma.shoppingItem.findFirstOrThrow({ where: { shoppingListId, label } })).id;

  it('an item typed at 0 is copied typed at 0: nothing to buy', async () => {
    const { copy } = await duplicatedCake(async ({ eggs }) => {
      await updateItem(eggs, { typedQuantity: 0 });
    });
    expect(await storedOf(copy)).toMatchObject([{ label: 'Farine', typedQuantity: null }, { label: 'Œufs', typedQuantity: 0 }]);
    expect((await itemsOf(copy))[1]).toEqual(['Œufs', 0, false, [6]]);
    await expect(inWorkspace(async () => setItemPurchased(await itemOf(copy, 'Œufs'), true))).rejects.toThrow(NOTHING_TO_BUY_MESSAGE);
  });

  it('buying or typing on the copy leaves the original as it was', async () => {
    const { original, copy } = await duplicatedCake();
    const before = { stored: await storedOf(original), read: await itemsOf(original) };
    await inWorkspace(async () => {
      await setItemPurchased(await itemOf(copy, 'Farine'), true);
      await updateItem(await itemOf(copy, 'Œufs'), { typedQuantity: 9 });
    });
    expect(await storedOf(copy)).toMatchObject([{ label: 'Farine', quantity: 2, stockTaken: 3 }, { label: 'Œufs', typedQuantity: 9 }]);
    expect({ stored: await storedOf(original), read: await itemsOf(original) }).toEqual(before);
  });

  it('a share whose list was deleted is copied with its label and its need', async () => {
    const { copy } = await duplicatedCake(async ({ cake }) => {
      await deleteList(cake);
    });
    const sources = await inWorkspace(() => prisma.shoppingItemSource.findMany({ where: { item: { shoppingListId: copy } }, orderBy: { needed: 'asc' } }));
    expect(sources.map((source) => [source.listId, source.label, fromDecimal(source.needed)])).toEqual([
      [null, 'Gâteau', 5],
      [null, 'Gâteau', 6],
    ]);
    expect(await itemsOf(copy)).toEqual([
      ['Farine', 2, false, [5]],
      ['Œufs', 6, false, [6]],
    ]);
  });

  it('counts the stock of today as a new list: the purchases of the original claim nothing on the copy', async () => {
    const { original, copy } = await inWorkspace(async () => {
      const flour = (await prisma.shoppingProduct.create({ data: { label: 'Farine', stockTracked: true, autoStock: true } })).id;
      const list = await newList();
      // 3 asked, none in stock, bought: the 3 entered the stock, claimed by it; another item asks for 2.
      const bought = await itemNeeding(list, flour, 3);
      await setItemPurchased(bought, true);
      await itemNeeding(list, flour, 2);
      return { original: list, copy: (await duplicateShoppingList(list)).id };
    });
    // On the original the 3 in stock are its purchase: 2 to buy for the other.
    expect(await itemsOf(original)).toEqual([
      ['Farine', 3, false, [3]],
      ['Farine', 2, false, [2]],
    ]);
    // On the copy nothing is bought: the 3 in stock cover the first, the other has 2 to buy.
    expect(await itemsOf(copy)).toEqual([
      ['Farine', 0, true, [3]],
      ['Farine', 2, false, [2]],
    ]);
  });
});
