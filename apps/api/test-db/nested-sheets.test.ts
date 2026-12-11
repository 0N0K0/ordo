import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { createList } from '../src/services/shopping/shopping';
import {
  addSheetChild,
  addSheetItem,
  addSheetToChecklist,
  addSheetToShoppingList,
  checklist,
  createSheet,
  deleteSheet,
  removeSheetFromShoppingList,
  resetChecklist,
  setChecklistItemsChecked,
  setSheetChildMultiplier,
  setSheetLinks,
} from '../src/services/shopping/sheets';
import { addToStock } from '../src/services/shopping/stock';
import { SOURCES_ORDER } from '../src/services/shopping/sheet-parts';
import { itemsToBuy } from '../src/services/shopping/list-stock';
import { sumOf } from '@ordo/shared';
import { fromDecimal } from '../src/services/core/decimal';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, taskFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Sheets inside sheets (`docs/business-rules/supplies/sheets.md`): unfolded wherever a sheet is used, their multipliers
// multiplied down the tree, the quantities of a product added; the shares of the sheets kept as rows with a foreign key
// (a sheet deleted leaves its share with its label); a loop refused.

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
 * A weekend sheet containing a suitcase × 1,5 (socks × 2), with socks of its own × 1.
 * @returns {Promise<{ weekend: string, suitcase: string, socks: string }>} Sheets and product.
 */
async function weekendWithSuitcase() {
  const socks = (await prisma.shoppingProduct.create({ data: { label: 'Chaussettes', stockTracked: true } })).id;
  const suitcase = (await createSheet({ label: 'Valise de base', note: null, projectId: null, categoryIds: [] })).id;
  const weekend = (await createSheet({ label: 'Week-end ski', note: null, projectId: null, categoryIds: [] })).id;
  await addSheetItem(suitcase, { productId: socks, label: 'Chaussettes', categoryId: null, quantity: 2, unitId: null, note: null });
  await addSheetItem(weekend, { productId: socks, label: 'Chaussettes', categoryId: null, quantity: 1, unitId: null, note: null });
  await addSheetChild(weekend, { childSheetId: suitcase, multiplier: 1.5 });
  return { weekend, suitcase, socks };
}

describe('listes dans les listes', () => {
  it('adds a sheet to a shopping list with the sheets it contains, one line per product, its share as a row', async () => {
    const { listId, weekend } = await inWorkspace(async () => {
      const sheets = await weekendWithSuitcase();
      const list = await createList({ label: 'Courses', taskIds: [], missing: false });
      await addSheetToShoppingList({ listId: list.id }, sheets.weekend, 2);
      return { listId: list.id, weekend: sheets.weekend };
    });
    const { items, toBuy } = await inWorkspace(async () => ({ items: await prisma.shoppingItem.findMany({ where: { listId }, include: { sources: true } }), toBuy: await itemsToBuy([listId]) }));
    // 1 × 2 of its own, 2 × 1,5 × 2 of the suitcase.
    expect(items.map((item) => [item.label, toBuy.get(item.id)?.quantity, item.sources.map((source) => [source.sheetId, source.label, fromDecimal(source.needed)])])).toEqual([
      ['Chaussettes', 8, [[weekend, 'Week-end ski', 8]]],
    ]);

    // Taken out: its share goes, the line it alone brought with it.
    await inWorkspace(() => removeSheetFromShoppingList({ listId }, weekend));
    expect(await inWorkspace(() => prisma.shoppingItem.count({ where: { listId } }))).toBe(0);
  });

  it('makes a checklist of the sheets it contains, and keeps the share of a sheet deleted with its label', async () => {
    const { listId, weekend } = await inWorkspace(async () => {
      const sheets = await weekendWithSuitcase();
      const task = await taskFactory.create({ label: 'Partir au ski' });
      await setSheetLinks({ taskId: task.id }, [{ sheetId: sheets.weekend, multiplier: 1 }]);
      const made = await checklist({ taskId: task.id });
      return { listId: made!.id, weekend: sheets.weekend };
    });
    const read = () => inWorkspace(() => prisma.checklistItem.findMany({ where: { listId }, include: { sources: true } }));
    expect((await read()).map((item) => [fromDecimal(item.quantity), item.sources.map((source) => source.sheetId)])).toEqual([[4, [weekend]]]);

    await inWorkspace(() => deleteSheet(weekend));
    expect((await read()).map((item) => item.sources.map((source) => [source.sheetId, source.label]))).toEqual([[[null, 'Week-end ski']]]);
  });

  it('takes out of a shopping list the share of the sheet removed only, the sheets it contains with it', async () => {
    const { listId, weekend, suitcase } = await inWorkspace(async () => {
      const sheets = await weekendWithSuitcase();
      const list = await createList({ label: 'Courses', taskIds: [], missing: false });
      // The weekend (1 + 1,5 × 2 = 4 pairs), then the suitcase on its own (2 pairs): one line of 6.
      await addSheetToShoppingList({ listId: list.id }, sheets.weekend, 1);
      await addSheetToShoppingList({ listId: list.id }, sheets.suitcase, 1);
      return { listId: list.id, ...sheets };
    });
    /**
     * Items of the list: what each is to buy, and what each of its sheets asks for.
     * @returns {Promise<[number | null | undefined, [string | null, number | null][]][]>} Items.
     */
    const read = () =>
      inWorkspace(async () => {
        const toBuy = await itemsToBuy([listId]);
        return (await prisma.shoppingItem.findMany({ where: { listId }, include: { sources: SOURCES_ORDER } })).map((item) => [toBuy.get(item.id)?.quantity, item.sources.map((source) => [source.sheetId, fromDecimal(source.needed)])]);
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

    await inWorkspace(() => removeSheetFromShoppingList({ listId }, weekend));
    expect(await read()).toEqual([[2, [[suitcase, 2]]]]);
  });

  it('makes a checklist again from the sheets as they are now (the sheet contained changed), giving back what was ticked', async () => {
    const { listId, socks, line } = await inWorkspace(async () => {
      const sheets = await weekendWithSuitcase();
      await addToStock({ productId: sheets.socks, locationId: null, quantity: 10, expiresAt: null });
      const task = await taskFactory.create({ label: 'Partir au ski' });
      await setSheetLinks({ taskId: task.id }, [{ sheetId: sheets.weekend, multiplier: 1 }]);
      const made = await checklist({ taskId: task.id });
      const items = await prisma.checklistItem.findMany({ where: { listId: made!.id } });
      await setChecklistItemsChecked(
        items.map((item) => item.id),
        true,
      );
      const childLine = await prisma.sheetItem.findFirstOrThrow({ where: { sheetId: sheets.weekend, childSheetId: sheets.suitcase } });
      return { listId: made!.id, socks: sheets.socks, line: childLine.id };
    });
    const stocked = () => inWorkspace(async () => sumOf(await prisma.stockLot.findMany({ where: { productId: socks } }), (lot) => fromDecimal(lot.quantity)));
    // 4 pairs ticked: 6 left.
    expect(await stocked()).toBe(6);

    // The suitcase taken 3 times now: the checklist made again has 1 + 3 × 2 = 7 pairs, none ticked, the 4 given back.
    await inWorkspace(() => setSheetChildMultiplier(line, 3));
    await inWorkspace(() => resetChecklist(listId));
    const items = await inWorkspace(() => prisma.checklistItem.findMany({ where: { listId } }));
    expect(items.map((item) => [fromDecimal(item.quantity), item.checkedAt])).toEqual([[7, null]]);
    expect(await stocked()).toBe(10);
  });

  it('adds a sheet to a checklist on a line ticked already: the complement goes out of the stock', async () => {
    const { listId, socks, suitcase } = await inWorkspace(async () => {
      const sheets = await weekendWithSuitcase();
      await addToStock({ productId: sheets.socks, locationId: null, quantity: 10, expiresAt: null });
      const task = await taskFactory.create({ label: 'Partir au ski' });
      await setSheetLinks({ taskId: task.id }, [{ sheetId: sheets.weekend, multiplier: 1 }]);
      const made = await checklist({ taskId: task.id });
      const items = await prisma.checklistItem.findMany({ where: { listId: made!.id } });
      await setChecklistItemsChecked(
        items.map((item) => item.id),
        true,
      );
      return { listId: made!.id, ...sheets };
    });
    const stocked = () => inWorkspace(async () => sumOf(await prisma.stockLot.findMany({ where: { productId: socks } }), (lot) => fromDecimal(lot.quantity)));
    expect(await stocked()).toBe(6);

    // The suitcase on its own (2 pairs) on the ticked line: 6 pairs out in all.
    await inWorkspace(() => addSheetToChecklist(listId, suitcase, 1));
    const items = await inWorkspace(() => prisma.checklistItem.findMany({ where: { listId }, include: { sources: SOURCES_ORDER } }));
    expect(items.map((item) => [fromDecimal(item.quantity), item.sources.map((source) => source.sheetId)])).toEqual([[6, [expect.any(String), suitcase]]]);
    expect(await stocked()).toBe(4);
  });

  it('refuses a sheet put inside a sheet it contains, and takes the line away with the sheet it contains', async () => {
    await inWorkspace(async () => {
      const { weekend, suitcase } = await weekendWithSuitcase();
      await expect(addSheetChild(suitcase, { childSheetId: weekend, multiplier: 1 })).rejects.toThrow();
      await deleteSheet(suitcase);
      expect(await prisma.sheetItem.count({ where: { sheetId: weekend } })).toBe(1);
    });
  });
});
