import { beforeEach, describe, expect, it } from 'vitest';
import { sumOf } from '@ordo/shared';
import { prisma } from '../src/db';
import { addItem, addProducts, createList, deleteItem, duplicateItem, setItemPurchased, updateItem } from '../src/services/shopping/shopping';
import { addSheetItem, addSheetToShoppingList, createListFrom, createSheet, removeSheetFromShoppingList } from '../src/services/shopping/sheets';
import { addPurchase, addToStock, useSheet } from '../src/services/shopping/stock';
import { createDelivery, createOrder, setDeliveryReceived } from '../src/services/shopping/orders';
import { COVERED_MESSAGE, SOURCES_ORDER } from '../src/services/shopping/sheet-parts';
import { itemsToBuy } from '../src/services/shopping/list-stock';
import { BY_POSITION_ONLY } from '../src/services/core/ordering';
import { fromDecimal } from '../src/services/core/decimal';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// What the items of a shopping list are to buy (`docs/business-rules/supplies/shopping.md`): read when the list is read,
// what each wants in all (typed by hand, plus what its sheets ask for) less the stock of a product followed in stock;
// an item the stock covers stays at 0 with its sheets; once bought, what was bought.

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
 * @returns {Promise<{ flour: string, crepes: string, waffles: string, cake: string }>} Product and sheets.
 */
async function recipes() {
  const flour = (await prisma.shoppingProduct.create({ data: { label: 'Farine', stockTracked: true } })).id;
  await addToStock({ productId: flour, locationId: null, quantity: 3, expiresAt: null });
  /**
   * A sheet asking for some flour.
   * @param {string} label Label.
   * @param {number} quantity Flour.
   * @returns {Promise<string>} Sheet.
   */
  const sheet = async (label: string, quantity: number): Promise<string> => {
    const id = (await createSheet({ label, note: null, projectId: null, categoryIds: [] })).id;
    await addSheetItem(id, { productId: flour, label: 'Farine', categoryId: null, quantity, unitId: null, note: null });
    return id;
  };
  const crepes = await sheet('Crêpes', 2);
  const waffles = await sheet('Gaufres', 2);
  const cake = await sheet('Gâteau', 5);
  await addSheetItem(cake, { productId: null, label: 'Œufs', categoryId: null, quantity: 6, unitId: null, note: null });
  return { flour, crepes, waffles, cake };
}

/**
 * Items of a list as read: label, what it is to buy (bought: what was bought), whether the stock covers it, what each
 * of its sheets asks for.
 * @param {string} listId List.
 * @returns {Promise<[string, number | null, boolean, (number | null)[]][]>} Items.
 */
const itemsOf = (listId: string) =>
  inWorkspace(async () => {
    const toBuy = await itemsToBuy([listId]);
    return (await prisma.shoppingItem.findMany({ where: { listId }, include: { sources: SOURCES_ORDER }, orderBy: BY_POSITION_ONLY })).map((item) => [
      item.label,
      item.purchasedAt ? fromDecimal(item.quantity) : (toBuy.get(item.id)?.quantity ?? null),
      Boolean(toBuy.get(item.id)?.covered),
      item.sources.map((source) => fromDecimal(source.needed)),
    ]);
  });

/**
 * A new empty list.
 * @returns {Promise<string>} List.
 */
const newList = async (): Promise<string> => (await createList({ label: 'Courses', taskIds: [], missing: false })).id;

describe('liste d’achats : ce qui manque au stock', () => {
  it('keeps at 0 a line the stock covers, then buys what lacks once a second sheet asks for more', async () => {
    const { listId, first, second } = await inWorkspace(async () => {
      const { crepes, waffles } = await recipes();
      const list = await newList();
      return { listId: list, first: await addSheetToShoppingList({ listId: list }, crepes, 1), second: await addSheetToShoppingList({ listId: list }, waffles, 1) };
    });
    expect(first).toEqual({ added: 0, covered: 1 });
    expect(second).toEqual({ added: 1, covered: 0 });
    // 3 in stock, 2 + 2 asked: 1 to buy.
    expect(await itemsOf(listId)).toEqual([['Farine', 1, false, [2, 2]]]);
  });

  it('buys 4 for 5 then 2 asked, and reads it again once a sheet is taken out', async () => {
    const { listId, cake } = await inWorkspace(async () => {
      const sheets = await recipes();
      const list = await newList();
      await addSheetToShoppingList({ listId: list }, sheets.cake, 1);
      await addSheetToShoppingList({ listId: list }, sheets.crepes, 1);
      return { listId: list, cake: sheets.cake };
    });
    expect(await itemsOf(listId)).toEqual([
      ['Farine', 4, false, [5, 2]],
      ['Œufs', 6, false, [6]],
    ]);

    // The cake taken out: the crêpes are covered by the stock, the eggs it alone brought leave.
    await inWorkspace(() => removeSheetFromShoppingList({ listId }, cake));
    expect(await itemsOf(listId)).toEqual([['Farine', 0, true, [2]]]);
  });

  it('makes a list of sheets that share the stock', async () => {
    const { listId, result } = await inWorkspace(async () => {
      const sheets = await recipes();
      const made = await createListFrom({ label: 'Courses', taskIds: [], missing: false, sheetIds: [sheets.crepes, sheets.cake] });
      return { listId: made.list.id, result: { added: made.added, covered: made.covered } };
    });
    expect(result).toEqual({ added: 2, covered: 1 });
    expect(await itemsOf(listId)).toEqual([
      ['Farine', 4, false, [2, 5]],
      ['Œufs', 6, false, [6]],
    ]);
  });

  it('takes the quantity wanted as a total the stock covers, the sheets adding their needs', async () => {
    const listId = await inWorkspace(async () => {
      const { flour, crepes } = await recipes();
      const list = await newList();
      await addProducts({ listId: list }, [flour]);
      const item = await prisma.shoppingItem.findFirstOrThrow({ where: { listId: list } });
      // 3 wanted, 3 in stock: covered; the crêpes ask for 2 more: 2 to buy.
      await updateItem(item.id, { wanted: 3 });
      await addSheetToShoppingList({ listId: list }, crepes, 1);
      return list;
    });
    expect(await itemsOf(listId)).toEqual([['Farine', 2, false, [2]]]);
  });

  it('covers 2 wanted and 3 asked with 10 in stock', async () => {
    const listId = await inWorkspace(async () => {
      const { flour } = await recipes();
      await addToStock({ productId: flour, locationId: null, quantity: 7, expiresAt: null });
      const big = (await createSheet({ label: 'Pain', note: null, projectId: null, categoryIds: [] })).id;
      await addSheetItem(big, { productId: flour, label: 'Farine', categoryId: null, quantity: 3, unitId: null, note: null });
      const list = await newList();
      await addProducts({ listId: list }, [flour]);
      await updateItem((await prisma.shoppingItem.findFirstOrThrow({ where: { listId: list } })).id, { wanted: 2 });
      await addSheetToShoppingList({ listId: list }, big, 1);
      return list;
    });
    expect(await itemsOf(listId)).toEqual([['Farine', 0, true, [3]]]);
  });

  it('counts what is wanted by hand; a purchase that did not enter the stock claims of it what it wanted beyond what it bought', async () => {
    const listId = await inWorkspace(async () => {
      const { flour, cake } = await recipes();
      const list = await newList();
      // 2 wanted and bought (not in the stock: it claims nothing more), 1 wanted by hand and 5 by the cake: 6, 3 in stock, 3 to buy.
      await prisma.shoppingItem.create({ data: { listId: list, holderId: list, productId: flour, label: 'Farine', quantity: 2, wanted: 2, purchasedAt: new Date(), position: 0 } });
      await prisma.shoppingItem.create({ data: { listId: list, holderId: list, productId: flour, label: 'Farine', wanted: 1, position: 1 } });
      await addSheetToShoppingList({ listId: list }, cake, 1);
      return list;
    });
    expect(await itemsOf(listId)).toEqual([
      ['Farine', 2, false, []],
      ['Farine', 3, false, [5]],
      ['Œufs', 6, false, [6]],
    ]);
  });

  it('counts a purchase that entered the stock in what the list wants: it never covers a later sheet too', async () => {
    const listId = await inWorkspace(async () => {
      const eggs = (await prisma.shoppingProduct.create({ data: { label: 'Œufs', stockTracked: true, autoStock: true } })).id;
      const omelette = (await createSheet({ label: 'Omelette', note: null, projectId: null, categoryIds: [] })).id;
      await addSheetItem(omelette, { productId: eggs, label: 'Œufs', categoryId: null, quantity: 3, unitId: null, note: null });
      const list = await newList();
      await addProducts({ listId: list }, [eggs]);
      const item = await prisma.shoppingItem.findFirstOrThrow({ where: { listId: list } });
      // 5 wanted, bought: 5 enter the stock by themselves.
      await updateItem(item.id, { wanted: 5 });
      await setItemPurchased(item.id, true);
      await addSheetToShoppingList({ listId: list }, omelette, 1);
      return list;
    });
    // The 5 in stock are those bought for the 5 wanted: the omelette's 3 are to buy.
    expect(await itemsOf(listId)).toEqual([
      ['Œufs', 5, false, []],
      ['Œufs', 3, false, [3]],
    ]);
  });

  it('buys again what the stock covered once the stock is used', async () => {
    const listId = await inWorkspace(async () => {
      const { crepes } = await recipes();
      const list = await newList();
      await addSheetToShoppingList({ listId: list }, crepes, 1);
      // The crêpes made: 2 of the 3 in stock taken, 1 left.
      await useSheet(crepes, 1);
      return list;
    });
    expect(await itemsOf(listId)).toEqual([['Farine', 1, false, [2]]]);
  });

  it('reads again the item left of a product once its duplicate is removed', async () => {
    const { listId, before } = await inWorkspace(async () => {
      const { flour } = await recipes();
      const list = await newList();
      await addProducts({ listId: list }, [flour]);
      const item = await prisma.shoppingItem.findFirstOrThrow({ where: { listId: list } });
      await updateItem(item.id, { wanted: 3 });
      const copy = await duplicateItem(item.id);
      // Both want 3 of the 3 in stock: the copy has 3 to buy.
      const toBuy = (await itemsToBuy([list])).get(copy.id)?.quantity;
      await deleteItem(item.id);
      return { listId: list, before: toBuy };
    });
    // The first removed, the stock covers the copy.
    expect(before).toBe(3);
    expect(await itemsOf(listId)).toEqual([['Farine', 0, true, []]]);
  });

  it('keeps covered a line raised by hand within the stock, refuses to tick it bought, and buys what lacks beyond', async () => {
    const { covered, raised } = await inWorkspace(async () => {
      const { crepes } = await recipes();
      const list = await newList();
      await addSheetToShoppingList({ listId: list }, crepes, 1);
      const item = await prisma.shoppingItem.findFirstOrThrow({ where: { listId: list } });
      // 1 wanted by hand + 2 by the crêpes, 3 in stock: still covered.
      await updateItem(item.id, { wanted: 1 });
      const stillCovered = (await itemsToBuy([list])).get(item.id);
      await expect(setItemPurchased(item.id, true)).rejects.toThrow(COVERED_MESSAGE);
      // 2 wanted by hand: 1 to buy.
      await updateItem(item.id, { wanted: 2 });
      return { covered: stillCovered, raised: (await itemsToBuy([list])).get(item.id) };
    });
    expect(covered).toMatchObject({ quantity: 0, covered: true });
    expect(raised).toMatchObject({ quantity: 1, covered: false });
  });

  it('buys what it was to buy then, and keeps it once its quantity wanted changes (a purchase is a fact)', async () => {
    const { bought, edited } = await inWorkspace(async () => {
      const { cake } = await recipes();
      const list = await newList();
      await addSheetToShoppingList({ listId: list }, cake, 1);
      const flour = await prisma.shoppingItem.findFirstOrThrow({ where: { listId: list, label: 'Farine' } });
      // 5 asked, 3 in stock: 2 bought.
      const purchased = await setItemPurchased(flour.id, true);
      const changed = await updateItem(flour.id, { wanted: 1 });
      return { bought: fromDecimal(purchased.quantity), edited: [fromDecimal(changed.quantity), fromDecimal(changed.wanted)] };
    });
    expect([bought, edited]).toEqual([2, [2, 1]]);
  });

  it.each([
    ['entered the stock by itself', true, 5],
    ['not entered the stock', false, 3],
  ])('counts first what a purchase still claims of the stock (%s)', async (_case, autoStock, stockAfter) => {
    const { before, after, inStock } = await inWorkspace(async () => {
      const rice = (await prisma.shoppingProduct.create({ data: { label: 'Riz', stockTracked: true, autoStock } })).id;
      await addToStock({ productId: rice, locationId: null, quantity: 3, expiresAt: null });
      const list = await newList();
      await addProducts({ listId: list }, [rice]);
      const first = await prisma.shoppingItem.findFirstOrThrow({ where: { listId: list } });
      await updateItem(first.id, { wanted: 5 });
      const second = await duplicateItem(first.id);
      await updateItem(second.id, { wanted: 4 });
      /**
       * What the two items are to buy now.
       * @returns {Promise<(number | null)[]>} To buy.
       */
      const read = async () => {
        const toBuy = await itemsToBuy([list]);
        return [toBuy.get(first.id)?.quantity ?? null, toBuy.get(second.id)?.quantity ?? null];
      };
      // 3 in stock, 5 then 4 wanted: 2 and 4 to buy.
      const beforeBuying = await read();
      // The first bought (2): it still claims 5 of the stock (3 + its 2 when they entered it), the second still 4.
      await setItemPurchased(first.id, true);
      const lots = await prisma.stockLot.findMany({ where: { productId: rice } });
      return { before: beforeBuying, after: (await read())[1], inStock: sumOf(lots, (lot) => fromDecimal(lot.quantity) ?? 0) };
    });
    expect(before).toEqual([2, 4]);
    expect(inStock).toBe(stockAfter);
    expect(after).toBe(4);
  });

  it('frees for the others what entered the stock beyond what was bought', async () => {
    const toBuy = await inWorkspace(async () => {
      const milk = (await prisma.shoppingProduct.create({ data: { label: 'Lait', stockTracked: true } })).id;
      const list = await newList();
      await addProducts({ listId: list }, [milk]);
      const first = await prisma.shoppingItem.findFirstOrThrow({ where: { listId: list } });
      await updateItem(first.id, { wanted: 2 });
      // 2 bought, 5 put in the stock by hand from it: it claims 2, 3 are free.
      await setItemPurchased(first.id, true);
      await addPurchase({ shoppingItemId: first.id, quantity: 5, locationId: null, expiresAt: null });
      const second = await duplicateItem(first.id);
      await updateItem(second.id, { wanted: 4 });
      return (await itemsToBuy([list])).get(second.id)?.quantity;
    });
    expect(toBuy).toBe(1);
  });

  it('places a new source after the others, never at the place of one', async () => {
    const positions = await inWorkspace(async () => {
      const { crepes, waffles, cake } = await recipes();
      const list = await newList();
      await addSheetToShoppingList({ listId: list }, crepes, 1);
      await addSheetToShoppingList({ listId: list }, waffles, 1);
      await removeSheetFromShoppingList({ listId: list }, crepes);
      await addSheetToShoppingList({ listId: list }, cake, 1);
      const flour = await prisma.shoppingItem.findFirstOrThrow({ where: { listId: list, label: 'Farine' }, include: { sources: SOURCES_ORDER } });
      return flour.sources.map((source) => [source.label, source.position]);
    });
    expect(positions).toEqual([
      ['Gaufres', 1],
      ['Gâteau', 2],
    ]);
  });

  it('sums two sheets added at once one after the other: one item, both needs', async () => {
    const listId = await inWorkspace(async () => {
      const { crepes, waffles } = await recipes();
      const list = await newList();
      await Promise.all([addSheetToShoppingList({ listId: list }, crepes, 1), addSheetToShoppingList({ listId: list }, waffles, 1)]);
      return list;
    });
    // 2 + 2 asked, 3 in stock: 1, whatever sheet came first.
    expect(await itemsOf(listId)).toEqual([['Farine', 1, false, [2, 2]]]);
  });

  it('keeps an item with comments once the sheet that alone brought it is taken out', async () => {
    const listId = await inWorkspace(async () => {
      const { cake } = await recipes();
      const list = await newList();
      await addSheetToShoppingList({ listId: list }, cake, 1);
      const eggs = await prisma.shoppingItem.findFirstOrThrow({ where: { listId: list, label: 'Œufs' } });
      await prisma.comment.create({ data: { body: 'Bio', shoppingItemId: eggs.id } });
      await removeSheetFromShoppingList({ listId: list }, cake);
      return list;
    });
    // The flour goes; the eggs stay, without quantity.
    expect(await itemsOf(listId)).toEqual([['Œufs', null, false, []]]);
  });

  it('buys of a missing product taken on a new list its quantity, the stock apart', async () => {
    const listId = await inWorkspace(async () => {
      const rice = (await prisma.shoppingProduct.create({ data: { label: 'Riz', stockTracked: true, stockThreshold: 5, quantity: 2 } })).id;
      await addToStock({ productId: rice, locationId: null, quantity: 3, expiresAt: null });
      await prisma.shoppingProduct.create({ data: { label: 'Sel', missing: true, quantity: 4 } });
      return (await createList({ label: 'Courses', taskIds: [], missing: true })).id;
    });
    // To buy, the quantity of each product: rice, 2 (it wants 2 + its 3 in stock); salt (not followed in stock), 4.
    expect(await itemsOf(listId)).toEqual([
      ['Riz', 2, false, []],
      ['Sel', 4, false, []],
    ]);
  });

  it('receives a delivery without ticking bought the items the stock covers', async () => {
    const { ticked, eggs, flourBought } = await inWorkspace(async () => {
      const { crepes } = await recipes();
      const list = await newList();
      await addSheetToShoppingList({ listId: list }, crepes, 1);
      const flour = await prisma.shoppingItem.findFirstOrThrow({ where: { listId: list } });
      const egg = await addItem({ listId: list }, { label: 'Œufs', categoryId: null, storeId: null, url: null, note: null, unitId: null, unitPrice: null, wanted: 6 });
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
