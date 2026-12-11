import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { createShoppingList } from '../src/services/shopping/shopping';
import {
  addListChild,
  addListItem,
  addListToChecklist,
  addListToShoppingList,
  checklist,
  createList,
  deleteList,
  removeListFromShoppingList,
  resetChecklist,
  setChecklistItemsChecked,
  setListChildMultiplier,
  setListLinks,
} from '../src/services/shopping/lists';
import { addToStock } from '../src/services/shopping/stock';
import { SOURCES_ORDER } from '../src/services/shopping/list-parts';
import { itemsToBuy } from '../src/services/shopping/list-stock';
import { sumOf } from '@ordo/shared';
import { fromDecimal } from '../src/services/core/decimal';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, taskFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Lists inside lists (`docs/business-rules/supplies/lists.md`): unfolded wherever a list is used, their multipliers
// multiplied down the tree, the quantities of a product added; the shares of the lists kept as rows with a foreign key
// (a list deleted leaves its share with its label); a loop refused.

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
 * A weekend list containing a suitcase × 1,5 (socks × 2), with socks of its own × 1.
 * @returns {Promise<{ weekend: string, suitcase: string, socks: string }>} Lists and product.
 */
async function weekendWithSuitcase() {
  const socks = (await prisma.shoppingProduct.create({ data: { label: 'Chaussettes', stockTracked: true } })).id;
  const suitcase = (await createList({ label: 'Valise de base', note: null, projectId: null, categoryIds: [] })).id;
  const weekend = (await createList({ label: 'Week-end ski', note: null, projectId: null, categoryIds: [] })).id;
  await addListItem(suitcase, { productId: socks, label: 'Chaussettes', categoryId: null, quantity: 2, unitId: null, note: null });
  await addListItem(weekend, { productId: socks, label: 'Chaussettes', categoryId: null, quantity: 1, unitId: null, note: null });
  await addListChild(weekend, { childListId: suitcase, multiplier: 1.5 });
  return { weekend, suitcase, socks };
}

describe('listes dans les listes', () => {
  it('adds a list to a shopping list with the lists it contains, one line per product, its share as a row', async () => {
    const { shoppingListId, weekend } = await inWorkspace(async () => {
      const lists = await weekendWithSuitcase();
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      await addListToShoppingList({ shoppingListId: list.id }, lists.weekend, 2);
      return { shoppingListId: list.id, weekend: lists.weekend };
    });
    const { items, toBuy } = await inWorkspace(async () => ({ items: await prisma.shoppingItem.findMany({ where: { shoppingListId }, include: { sources: true } }), toBuy: await itemsToBuy([shoppingListId]) }));
    // 1 × 2 of its own, 2 × 1,5 × 2 of the suitcase.
    expect(items.map((item) => [item.label, toBuy.get(item.id)?.quantity, item.sources.map((source) => [source.listId, source.label, fromDecimal(source.needed)])])).toEqual([
      ['Chaussettes', 8, [[weekend, 'Week-end ski', 8]]],
    ]);

    // Taken out: its share goes, the line it alone brought with it.
    await inWorkspace(() => removeListFromShoppingList({ shoppingListId }, weekend));
    expect(await inWorkspace(() => prisma.shoppingItem.count({ where: { shoppingListId } }))).toBe(0);
  });

  it('makes a checklist of the lists it contains, and keeps the share of a list deleted with its label', async () => {
    const { checklistId, weekend } = await inWorkspace(async () => {
      const lists = await weekendWithSuitcase();
      const task = await taskFactory.create({ label: 'Partir au ski' });
      await setListLinks({ taskId: task.id }, [{ listId: lists.weekend, multiplier: 1 }]);
      const made = await checklist({ taskId: task.id });
      return { checklistId: made!.id, weekend: lists.weekend };
    });
    const read = () => inWorkspace(() => prisma.checklistItem.findMany({ where: { checklistId }, include: { sources: true } }));
    expect((await read()).map((item) => [fromDecimal(item.quantity), item.sources.map((source) => source.listId)])).toEqual([[4, [weekend]]]);

    await inWorkspace(() => deleteList(weekend));
    expect((await read()).map((item) => item.sources.map((source) => [source.listId, source.label]))).toEqual([[[null, 'Week-end ski']]]);
  });

  it('takes out of a shopping list the share of the list removed only, the lists it contains with it', async () => {
    const { shoppingListId, weekend, suitcase } = await inWorkspace(async () => {
      const lists = await weekendWithSuitcase();
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      // The weekend (1 + 1,5 × 2 = 4 pairs), then the suitcase on its own (2 pairs): one line of 6.
      await addListToShoppingList({ shoppingListId: list.id }, lists.weekend, 1);
      await addListToShoppingList({ shoppingListId: list.id }, lists.suitcase, 1);
      return { shoppingListId: list.id, ...lists };
    });
    /**
     * Items of the list: what each is to buy, and what each of its lists asks for.
     * @returns {Promise<[number | null | undefined, [string | null, number | null][]][]>} Items.
     */
    const read = () =>
      inWorkspace(async () => {
        const toBuy = await itemsToBuy([shoppingListId]);
        return (await prisma.shoppingItem.findMany({ where: { shoppingListId }, include: { sources: SOURCES_ORDER } })).map((item) => [toBuy.get(item.id)?.quantity, item.sources.map((source) => [source.listId, fromDecimal(source.needed)])]);
      });
    expect(await read()).toEqual([
      [
        6,
        [
          [weekend, 4],
          [suitcase, 2],
        ],
      ],
    ]);

    await inWorkspace(() => removeListFromShoppingList({ shoppingListId }, weekend));
    expect(await read()).toEqual([[2, [[suitcase, 2]]]]);
  });

  it('makes a checklist again from the lists as they are now (the list contained changed), giving back what was ticked', async () => {
    const { checklistId, socks, line } = await inWorkspace(async () => {
      const lists = await weekendWithSuitcase();
      await addToStock({ productId: lists.socks, locationId: null, quantity: 10, expiresAt: null });
      const task = await taskFactory.create({ label: 'Partir au ski' });
      await setListLinks({ taskId: task.id }, [{ listId: lists.weekend, multiplier: 1 }]);
      const made = await checklist({ taskId: task.id });
      const items = await prisma.checklistItem.findMany({ where: { checklistId: made!.id } });
      await setChecklistItemsChecked(
        items.map((item) => item.id),
        true,
      );
      const childLine = await prisma.listItem.findFirstOrThrow({ where: { listId: lists.weekend, childListId: lists.suitcase } });
      return { checklistId: made!.id, socks: lists.socks, line: childLine.id };
    });
    const stocked = () => inWorkspace(async () => sumOf(await prisma.stockLot.findMany({ where: { productId: socks } }), (lot) => fromDecimal(lot.quantity)));
    // 4 pairs ticked: 6 left.
    expect(await stocked()).toBe(6);

    // The suitcase taken 3 times now: the checklist made again has 1 + 3 × 2 = 7 pairs, none ticked, the 4 given back.
    await inWorkspace(() => setListChildMultiplier(line, 3));
    await inWorkspace(() => resetChecklist(checklistId));
    const items = await inWorkspace(() => prisma.checklistItem.findMany({ where: { checklistId } }));
    expect(items.map((item) => [fromDecimal(item.quantity), item.checkedAt])).toEqual([[7, null]]);
    expect(await stocked()).toBe(10);
  });

  it('adds a list to a checklist on a line ticked already: the complement goes out of the stock', async () => {
    const { checklistId, socks, suitcase } = await inWorkspace(async () => {
      const lists = await weekendWithSuitcase();
      await addToStock({ productId: lists.socks, locationId: null, quantity: 10, expiresAt: null });
      const task = await taskFactory.create({ label: 'Partir au ski' });
      await setListLinks({ taskId: task.id }, [{ listId: lists.weekend, multiplier: 1 }]);
      const made = await checklist({ taskId: task.id });
      const items = await prisma.checklistItem.findMany({ where: { checklistId: made!.id } });
      await setChecklistItemsChecked(
        items.map((item) => item.id),
        true,
      );
      return { checklistId: made!.id, ...lists };
    });
    const stocked = () => inWorkspace(async () => sumOf(await prisma.stockLot.findMany({ where: { productId: socks } }), (lot) => fromDecimal(lot.quantity)));
    expect(await stocked()).toBe(6);

    // The suitcase on its own (2 pairs) on the ticked line: 6 pairs out in all.
    await inWorkspace(() => addListToChecklist(checklistId, suitcase, 1));
    const items = await inWorkspace(() => prisma.checklistItem.findMany({ where: { checklistId }, include: { sources: SOURCES_ORDER } }));
    expect(items.map((item) => [fromDecimal(item.quantity), item.sources.map((source) => source.listId)])).toEqual([[6, [expect.any(String), suitcase]]]);
    expect(await stocked()).toBe(4);
  });

  it('refuses a list put inside a list it contains, and takes the line away with the list it contains', async () => {
    await inWorkspace(async () => {
      const { weekend, suitcase } = await weekendWithSuitcase();
      await expect(addListChild(suitcase, { childListId: weekend, multiplier: 1 })).rejects.toThrow();
      await deleteList(suitcase);
      expect(await prisma.listItem.count({ where: { listId: weekend } })).toBe(1);
    });
  });
});
