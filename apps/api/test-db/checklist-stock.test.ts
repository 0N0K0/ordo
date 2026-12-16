import { beforeEach, describe, expect, it } from 'vitest';
import { formatOptionalDay, sumOf } from '@ordo/shared';
import { prisma } from '../src/db';
import { addListToChecklist, deleteChecklistItem, duplicateList, resetChecklist, setChecklistItemsChecked, updateChecklistItem } from '../src/services/shopping/lists';
import { updateLot } from '../src/services/shopping/stock';
import { setDeliveryReceived } from '../src/services/shopping/orders';
import { fromDecimal } from '../src/services/core/decimal';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, projectFactory, taskFactory } from '../prisma/fixtures/factories';
import { setProjectArchived } from '../src/services/projects/projects';
import { freezeAt, freshWorkspace } from './database';
import { linkRows } from '../src/services/core/relations';

// Checklists and the stock (`docs/business-rules/supplies/lists.md`, `stock.md`): what a ticked item took out of the
// stock is given back when the list is made again, the item removed or changed, not when its owner is deleted; a list
// added to a ticked line takes the complement out; a take-back gives back to the lot of its date; a delivery received
// buys as a ticked item does; a copy of a list keeps its archived project.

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
 * @returns {Promise<{ productId: string, checklistId: string, itemId: string }>} Ids.
 */
const setUp = () =>
  inWorkspace(async () => {
    const product = await prisma.shoppingProduct.create({ data: { label: 'Piles', stockTracked: true } });
    await prisma.stockLot.create({ data: { productId: product.id, quantity: 10 } });
    const task = await taskFactory.create({ label: 'Randonnée' });
    const checklist = await prisma.checklist.create({ data: { taskId: task.id } });
    const item = await prisma.checklistItem.create({ data: { checklistId: checklist.id, label: 'Piles', productId: product.id, quantity: 2, consumable: true, position: 0 } });
    return { productId: product.id, checklistId: checklist.id, itemId: item.id };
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
    const { checklistId, itemId } = await setUp();
    await inWorkspace(() => setChecklistItemsChecked([itemId], true));
    expect(await stocked()).toBe(8);
    await inWorkspace(() => resetChecklist(checklistId));
    expect(await stocked()).toBe(10);
  });

  it('gives back what a ticked item took when it is removed', async () => {
    const { itemId } = await setUp();
    await inWorkspace(() => setChecklistItemsChecked([itemId], true));
    await inWorkspace(() => deleteChecklistItem(itemId));
    expect(await stocked()).toBe(10);
  });

  it('keeps out of the stock what a ticked item took when its owner is deleted: consumed, its movement kept without its item', async () => {
    const { checklistId, itemId } = await setUp();
    await inWorkspace(() => setChecklistItemsChecked([itemId], true));
    await inWorkspace(async () => {
      const { taskId } = await prisma.checklist.findUniqueOrThrow({ where: { id: checklistId }, select: { taskId: true } });
      await prisma.task.delete({ where: { id: taskId! } });
    });
    expect(await stocked()).toBe(8);
    expect(await inWorkspace(() => prisma.stockMovement.findMany({ select: { checklistItemId: true } }))).toEqual([{ checklistItemId: null }]);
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

  it('takes the complement out when a list adds to a ticked line', async () => {
    const { productId, checklistId, itemId } = await setUp();
    await inWorkspace(() => setChecklistItemsChecked([itemId], true));
    const listId = await inWorkspace(async () => {
      const list = await prisma.list.create({ data: { label: 'Lampe' } });
      await prisma.listItem.create({ data: { listId: list.id, label: 'Piles', productId, quantity: 1, consumable: true, position: 0 } });
      return list.id;
    });
    await inWorkspace(() => addListToChecklist(checklistId, listId, 1));
    expect(await stocked()).toBe(7);
  });
});

describe('reprise d’un mouvement', () => {
  it('gives back to a lot of its date once its own lot is gone', async () => {
    const { itemId } = await setUp();
    // A perishable product, its lot of 2 dated: ticked, the lot is emptied and removed.
    await inWorkspace(async () => {
      await prisma.shoppingProduct.updateMany({ data: { perishable: true } });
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
    await inWorkspace(() => prisma.shoppingProduct.updateMany({ data: { perishable: true } }));
    await inWorkspace(() => setChecklistItemsChecked([itemId], true));
    const lot = await inWorkspace(() => prisma.stockLot.findFirstOrThrow());
    await inWorkspace(() => updateLot(lot.id, { expiresAt: '2027-02-28' }));
    const movement = await inWorkspace(() => prisma.stockMovement.findFirstOrThrow());
    expect(formatOptionalDay(movement.lotExpiresAt)).toBe('2027-02-28');
  });
});

describe('livraison réceptionnée', () => {
  it('buys its items as a ticked item: the product no longer missing', async () => {
    const productId = await inWorkspace(async () => {
      const product = await prisma.shoppingProduct.create({ data: { label: 'Lait', perishable: true, missing: true } });
      const list = await prisma.shoppingList.create({ data: { label: 'Drive' } });
      const order = await prisma.shoppingOrder.create({ data: { shoppingListId: list.id, holderId: list.id, date: new Date('2026-11-15') } });
      const delivery = await prisma.shoppingDelivery.create({ data: { orderId: order.id, position: 0 } });
      await prisma.shoppingItem.create({ data: { shoppingListId: list.id, orderId: order.id, holderId: list.id, label: 'Lait', productId: product.id, perishable: true, expiresAt: new Date('2026-11-20'), deliveryId: delivery.id } });
      return product.id;
    });
    const deliveryId = await inWorkspace(async () => (await prisma.shoppingDelivery.findFirstOrThrow()).id);
    await inWorkspace(() => setDeliveryReceived(deliveryId, true));
    const product = await inWorkspace(() => prisma.shoppingProduct.findUniqueOrThrow({ where: { id: productId } }));
    expect(product.missing).toBe(false);
  });
});

describe('copie d’une liste', () => {
  it('keeps its archived project and categories', async () => {
    const id = await inWorkspace(async () => {
      const project = await projectFactory.create({ label: 'Vacances' });
      await setProjectArchived(project.id, true);
      const category = await prisma.category.create({ data: { label: 'Valises', color: '#fab005', forLists: true, archivedAt: new Date() } });
      return (await prisma.list.create({ data: { label: 'Valise', projectId: project.id, categories: linkRows('categoryId', [category.id]), items: { create: { label: 'Lampe', position: 0 } } } })).id;
    });
    const copy = await inWorkspace(() => duplicateList(id));
    const stored = await inWorkspace(() => prisma.list.findUniqueOrThrow({ where: { id: copy.id }, include: { categories: true, items: true } }));
    expect({ project: stored.projectId !== null, categories: stored.categories.length, items: stored.items.length }).toEqual({ project: true, categories: 1, items: 1 });
  });
});
