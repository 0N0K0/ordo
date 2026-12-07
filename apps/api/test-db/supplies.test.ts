import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LABEL_COLOR, sumOf } from '@ordo/shared';
import { prisma } from '../src/db';
import { createUnit, deleteUnit, setItemPurchased, unitUsage, updateUnit } from '../src/services/shopping/shopping';
import { addPurchase, createStockItem } from '../src/services/shopping/stock';
import { fromDecimal } from '../src/services/core/decimal';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, workspaceOf } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Purchases and stock, units of quantity (`docs/business-rules/supplies/stock.md`, `shopping.md`): an item unticked
// takes back what was added by itself, not what was added by hand; every line points to its unit: renamed, its new
// label shows everywhere; deleted, the lines are left without one.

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

describe('achat décoché', () => {
  it('takes back what went in by itself, keeps what was added by hand', async () => {
    const itemId = await inWorkspace(async () => {
      const baseList = await prisma.shoppingBaseList.create({ data: { label: 'Courses' } });
      const product = await prisma.shoppingProduct.create({ data: { baseListId: baseList.id, label: 'Riz', stockTracked: true, autoStock: true } });
      const list = await prisma.shoppingList.create({ data: { label: 'Semaine' } });
      return (await prisma.shoppingItem.create({ data: { listId: list.id, label: 'Riz', productId: product.id, quantity: 2 } })).id;
    });
    // Ticked: 2 go in by themselves; then 3 more added by hand.
    await inWorkspace(() => setItemPurchased(itemId, true));
    await inWorkspace(() => addPurchase({ shoppingItemId: itemId, quantity: 3, locationId: null, expiresAt: null }));
    const stocked = () => inWorkspace(async () => sumOf(await prisma.stockLot.findMany(), (lot) => fromDecimal(lot.quantity)));
    expect(await stocked()).toBe(5);

    await inWorkspace(() => setItemPurchased(itemId, false));
    expect(await stocked()).toBe(3);
    const movements = await inWorkspace(() => prisma.stockMovement.findMany({ select: { manual: true, quantity: true } }));
    expect(movements.map((movement) => ({ manual: movement.manual, quantity: fromDecimal(movement.quantity) }))).toEqual([{ manual: true, quantity: 3 }]);

    // Ticked again: something already went in for it, nothing more by itself.
    await inWorkspace(() => setItemPurchased(itemId, true));
    expect(await stocked()).toBe(3);
  });

  it('keeps a correction « Annulé » written before the take-back', async () => {
    const itemId = await inWorkspace(async () => {
      const baseList = await prisma.shoppingBaseList.create({ data: { label: 'Courses' } });
      const product = await prisma.shoppingProduct.create({ data: { baseListId: baseList.id, label: 'Pâtes', stockTracked: true, autoStock: true } });
      const list = await prisma.shoppingList.create({ data: { label: 'Semaine' } });
      return (await prisma.shoppingItem.create({ data: { listId: list.id, label: 'Pâtes', productId: product.id, quantity: 1 } })).id;
    });
    await inWorkspace(() => setItemPurchased(itemId, true));
    // A correction typed by hand on the same article, with the same note, a moment before.
    const stockItemId = (await inWorkspace(() => prisma.stockItem.findFirstOrThrow())).id;
    const typed = await inWorkspace(() => prisma.stockMovement.create({ data: { itemId: stockItemId, kind: 'CORRECTION', note: 'Annulé', quantity: 0 } }));
    await inWorkspace(() => setItemPurchased(itemId, false));
    expect((await inWorkspace(() => prisma.stockMovement.findMany({ select: { id: true } }))).map((movement) => movement.id)).toEqual([typed.id]);
  });
});

describe('unités', () => {
  it('renames, counts and removes a unit of every row that points to it', async () => {
    const unit = await inWorkspace(() => createUnit({ label: 'sachet', color: DEFAULT_LABEL_COLOR }));
    await inWorkspace(async () => {
      const baseList = await prisma.shoppingBaseList.create({ data: { label: 'Courses' } });
      await prisma.shoppingProduct.create({ data: { baseListId: baseList.id, label: 'Thé', unitId: unit.id } });
      const list = await prisma.shoppingList.create({ data: { label: 'Semaine' } });
      await prisma.shoppingItem.create({ data: { listId: list.id, label: 'Thé', unitId: unit.id } });
      await prisma.stockItem.create({ data: { label: 'Thé', unitId: unit.id } });
      const sheet = await prisma.sheet.create({ data: { label: 'Valise' } });
      await prisma.sheetItem.create({ data: { sheetId: sheet.id, label: 'Thé', unitId: unit.id } });
      const checklist = await prisma.checklist.create({ data: {} });
      await prisma.checklistItem.create({ data: { listId: checklist.id, label: 'Thé', unitId: unit.id } });
    });
    expect(await inWorkspace(unitUsage)).toEqual([{ unitId: unit.id, count: 5 }]);

    await inWorkspace(() => updateUnit(unit.id, { label: 'poche' }));
    const units = () =>
      inWorkspace(async () =>
        (
          await Promise.all([
            prisma.shoppingProduct.findMany({ select: { unit: { select: { label: true } } } }),
            prisma.shoppingItem.findMany({ select: { unit: { select: { label: true } } } }),
            prisma.stockItem.findMany({ select: { unit: { select: { label: true } } } }),
            prisma.sheetItem.findMany({ select: { unit: { select: { label: true } } } }),
            prisma.checklistItem.findMany({ select: { unit: { select: { label: true } } } }),
          ])
        ).flatMap((rows) => rows.map((row) => row.unit?.label ?? null)),
      );
    expect(await units()).toEqual(['poche', 'poche', 'poche', 'poche', 'poche']);
    expect(await inWorkspace(unitUsage)).toEqual([{ unitId: unit.id, count: 5 }]);

    await inWorkspace(() => deleteUnit(unit.id));
    expect(await units()).toEqual([null, null, null, null, null]);
  });

  it('refuses a unit of another workspace, or none', async () => {
    const { id: otherId, kind } = await workspaceOf('PERSO', 'Maison');
    const elsewhere = await runInWorkspace({ id: otherId, kind }, async () => (await prisma.shoppingUnit.findFirst()) ?? createUnit({ label: 'bocal', color: DEFAULT_LABEL_COLOR }));
    const item = (unitId: string) => ({ productId: null, label: 'Riz', categoryId: null, unitId, locationId: null, note: null, perishable: false, memberIds: [], relationIds: [], quantity: null, expiresAt: null });
    await expect(inWorkspace(() => createStockItem(item(elsewhere.id)))).rejects.toThrow('Unité introuvable.');
    await expect(inWorkspace(() => createStockItem(item('missing')))).rejects.toThrow('Unité introuvable.');
  });
});
