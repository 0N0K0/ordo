import { beforeEach, describe, expect, it } from 'vitest';
import { formatOptionalDay, sumOf } from '@ordo/shared';
import { prisma } from '../src/db';
import { addSheetToChecklist, deleteChecklistItem, duplicateSheet, resetChecklist, setChecklistItemsChecked, updateChecklistItem } from '../src/services/shopping/sheets';
import { setDeliveryReceived, setLotExpiry } from '../src/services/shopping/stock';
import { fromDecimal } from '../src/services/core/decimal';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, projectFactory, taskFactory } from '../prisma/fixtures/factories';
import { setProjectArchived } from '../src/services/projects/projects';
import { freezeAt, freshWorkspace } from './database';

// Checklists and the stock (`docs/business-rules/supplies/sheets.md`, `stock.md`): what a ticked item took out of the
// stock is given back when the list is made again, the item removed or changed; a sheet added to a ticked line takes
// the complement out; a take-back gives back to the lot of its date; a delivery received buys as a ticked item does;
// a copy of a sheet keeps its archived project.

let workspace: WorkspaceScope;

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/** Quantity in stock, all lots. */
const stocked = () => inWorkspace(async () => sumOf(await prisma.stockLot.findMany(), (lot) => fromDecimal(lot.quantity)));

/**
 * A product followed in stock (10 in one lot), and a checklist of a task with one consumable item of it, 2 of them.
 * @returns {Promise<{ productId: string, listId: string, itemId: string }>} Ids.
 */
const setUp = () =>
  inWorkspace(async () => {
    const baseList = await prisma.shoppingBaseList.create({ data: { label: 'Maison' } });
    const product = await prisma.shoppingProduct.create({ data: { baseListId: baseList.id, label: 'Piles', stockTracked: true } });
    await prisma.stockItem.create({ data: { label: 'Piles', productId: product.id, lots: { create: { quantity: 10 } } } });
    const task = await taskFactory.create({ label: 'Randonnée' });
    const list = await prisma.checklist.create({ data: { taskId: task.id } });
    const item = await prisma.checklistItem.create({ data: { listId: list.id, label: 'Piles', productId: product.id, quantity: 2, consumable: true, position: 0 } });
    return { productId: product.id, listId: list.id, itemId: item.id };
  });

/**
 * Input of the checklist item of the set-up, its quantity given.
 * @param {string} productId Product.
 * @param {number} quantity Quantity.
 * @returns {object} Input.
 */
const itemInput = (productId: string, quantity: number) => ({ productId, label: 'Piles', categoryId: null, quantity, unitId: null, note: null, consumable: true });

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

describe('liste à cocher et stock', () => {
  it('gives back what a ticked item took when the list is made again', async () => {
    const { listId, itemId } = await setUp();
    await inWorkspace(() => setChecklistItemsChecked([itemId], true));
    expect(await stocked()).toBe(8);
    await inWorkspace(() => resetChecklist(listId));
    expect(await stocked()).toBe(10);
  });

  it('gives back what a ticked item took when it is removed', async () => {
    const { itemId } = await setUp();
    await inWorkspace(() => setChecklistItemsChecked([itemId], true));
    await inWorkspace(() => deleteChecklistItem(itemId));
    expect(await stocked()).toBe(10);
  });

  it('follows a ticked item changed: 2 then 3 takes one more out', async () => {
    const { productId, itemId } = await setUp();
    await inWorkspace(() => setChecklistItemsChecked([itemId], true));
    await inWorkspace(() => updateChecklistItem(itemId, itemInput(productId, 3)));
    expect(await stocked()).toBe(7);
    // Unticked: all of it back.
    await inWorkspace(() => setChecklistItemsChecked([itemId], false));
    expect(await stocked()).toBe(10);
  });

  it('takes the complement out when a sheet adds to a ticked line', async () => {
    const { productId, listId, itemId } = await setUp();
    await inWorkspace(() => setChecklistItemsChecked([itemId], true));
    const sheetId = await inWorkspace(async () => {
      const sheet = await prisma.sheet.create({ data: { label: 'Lampe' } });
      await prisma.sheetItem.create({ data: { sheetId: sheet.id, label: 'Piles', productId, quantity: 1, consumable: true, position: 0 } });
      return sheet.id;
    });
    await inWorkspace(() => addSheetToChecklist(listId, sheetId, 1));
    expect(await stocked()).toBe(7);
  });
});

describe('reprise d’un mouvement', () => {
  it('gives back to a lot of its date once its own lot is gone', async () => {
    const { itemId } = await setUp();
    // A perishable article, its lot of 2 dated: ticked, the lot is emptied and removed.
    await inWorkspace(async () => {
      await prisma.stockItem.updateMany({ data: { perishable: true } });
      await prisma.stockLot.updateMany({ data: { quantity: 2, expiresAt: new Date('2027-01-31') } });
    });
    await inWorkspace(() => setChecklistItemsChecked([itemId], true));
    expect(await inWorkspace(() => prisma.stockLot.count())).toBe(0);
    await inWorkspace(() => setChecklistItemsChecked([itemId], false));
    const lots = await inWorkspace(() => prisma.stockLot.findMany());
    expect(lots.map((lot) => ({ quantity: fromDecimal(lot.quantity), expiresAt: formatOptionalDay(lot.expiresAt) }))).toEqual([{ quantity: 2, expiresAt: '2027-01-31' }]);
  });

  it('keeps the new date of a lot on its movements', async () => {
    const { itemId } = await setUp();
    await inWorkspace(() => prisma.stockItem.updateMany({ data: { perishable: true } }));
    await inWorkspace(() => setChecklistItemsChecked([itemId], true));
    const lot = await inWorkspace(() => prisma.stockLot.findFirstOrThrow());
    await inWorkspace(() => setLotExpiry(lot.id, '2027-02-28'));
    const movement = await inWorkspace(() => prisma.stockMovement.findFirstOrThrow());
    expect(formatOptionalDay(movement.lotExpiresAt)).toBe('2027-02-28');
  });
});

describe('livraison réceptionnée', () => {
  it('buys its items as a ticked item: the date of the product follows', async () => {
    const productId = await inWorkspace(async () => {
      const baseList = await prisma.shoppingBaseList.create({ data: { label: 'Courses' } });
      const product = await prisma.shoppingProduct.create({ data: { baseListId: baseList.id, label: 'Lait', perishable: true, missing: true } });
      const list = await prisma.shoppingList.create({ data: { label: 'Drive' } });
      const delivery = await prisma.shoppingDelivery.create({ data: { listId: list.id, position: 0 } });
      await prisma.shoppingItem.create({ data: { listId: list.id, label: 'Lait', productId: product.id, perishable: true, expiresAt: new Date('2026-11-20'), deliveryId: delivery.id } });
      return product.id;
    });
    const deliveryId = await inWorkspace(async () => (await prisma.shoppingDelivery.findFirstOrThrow()).id);
    await inWorkspace(() => setDeliveryReceived(deliveryId, true));
    const product = await inWorkspace(() => prisma.shoppingProduct.findUniqueOrThrow({ where: { id: productId } }));
    expect({ missing: product.missing, expiresAt: formatOptionalDay(product.expiresAt) }).toEqual({ missing: false, expiresAt: '2026-11-20' });
  });
});

describe('copie d’une fiche', () => {
  it('keeps its archived project and categories', async () => {
    const id = await inWorkspace(async () => {
      const project = await projectFactory.create({ label: 'Vacances' });
      await setProjectArchived(project.id, true);
      const category = await prisma.sheetCategory.create({ data: { label: 'Valises', color: '#fab005', archivedAt: new Date() } });
      return (await prisma.sheet.create({ data: { label: 'Valise', projectId: project.id, categories: { connect: { id: category.id } }, items: { create: { label: 'Lampe', position: 0 } } } })).id;
    });
    const copy = await inWorkspace(() => duplicateSheet(id));
    const stored = await inWorkspace(() => prisma.sheet.findUniqueOrThrow({ where: { id: copy.id }, include: { categories: true, items: true } }));
    expect({ project: stored.projectId !== null, categories: stored.categories.length, items: stored.items.length }).toEqual({ project: true, categories: 1, items: 1 });
  });
});
