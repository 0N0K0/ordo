import { beforeEach, describe, expect, it } from 'vitest';
import { formatOptionalDay, sumOf } from '@ordo/shared';
import { prisma } from '../src/db';
import { createShoppingList, createProduct, createUnit, deleteProduct, deleteUnit, setItemPurchased, unitUsage, updateUnit } from '../src/services/shopping/shopping';
import { addPurchase, addToStock, deleteLot, moveStock, setLotQuantity, updateLot } from '../src/services/shopping/stock';
import { fromDecimal } from '../src/services/core/decimal';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { EMPTY_ARTICLE, parisAt, taskFactory, workspaceOf } from '../prisma/fixtures/factories';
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
      const product = await prisma.shoppingProduct.create({ data: { label: 'Riz', stockTracked: true, autoStock: true } });
      const list = await prisma.shoppingList.create({ data: { label: 'Semaine' } });
      return (await prisma.shoppingItem.create({ data: { shoppingListId: list.id, holderId: list.id, label: 'Riz', productId: product.id, typedQuantity: 2 } })).id;
    });
    // Ticked: 2 go in by themselves; then 1 more added by hand.
    await inWorkspace(() => setItemPurchased(itemId, true));
    await inWorkspace(() => addPurchase({ shoppingItemId: itemId, quantity: 1, locationId: null, expiresAt: null }));
    const stocked = () => inWorkspace(async () => sumOf(await prisma.stockLot.findMany(), (lot) => fromDecimal(lot.quantity)));
    expect(await stocked()).toBe(3);

    await inWorkspace(() => setItemPurchased(itemId, false));
    expect(await stocked()).toBe(1);
    const movements = await inWorkspace(() => prisma.stockMovement.findMany({ select: { manual: true, quantity: true } }));
    expect(movements.map((movement) => ({ manual: movement.manual, quantity: fromDecimal(movement.quantity) }))).toEqual([{ manual: true, quantity: 1 }]);

    // Ticked again (the 1 in stock does not cover the 2 it wants): something already went in for it, nothing more by itself.
    await inWorkspace(() => setItemPurchased(itemId, true));
    expect(await stocked()).toBe(1);
  });

  it('keeps a correction « Annulé » written before the take-back', async () => {
    const itemId = await inWorkspace(async () => {
      const product = await prisma.shoppingProduct.create({ data: { label: 'Pâtes', stockTracked: true, autoStock: true } });
      const list = await prisma.shoppingList.create({ data: { label: 'Semaine' } });
      return (await prisma.shoppingItem.create({ data: { shoppingListId: list.id, holderId: list.id, label: 'Pâtes', productId: product.id, typedQuantity: 1 } })).id;
    });
    await inWorkspace(() => setItemPurchased(itemId, true));
    // A correction typed by hand on the same product, with the same note, a moment before.
    const productId = (await inWorkspace(() => prisma.shoppingProduct.findFirstOrThrow())).id;
    const typed = await inWorkspace(() => prisma.stockMovement.create({ data: { productId, kind: 'CORRECTION', note: 'Annulé', quantity: 0 } }));
    await inWorkspace(() => setItemPurchased(itemId, false));
    expect((await inWorkspace(() => prisma.stockMovement.findMany({ select: { id: true } }))).map((movement) => movement.id)).toEqual([typed.id]);
  });
});

describe('unités', () => {
  it('renames, counts and removes a unit of every row that points to it', async () => {
    const unit = await inWorkspace(() => createUnit({ label: 'sachet' }));
    await inWorkspace(async () => {
      await prisma.shoppingProduct.create({ data: { label: 'Thé', unitId: unit.id } });
      const list = await prisma.shoppingList.create({ data: { label: 'Semaine' } });
      await prisma.shoppingItem.create({ data: { shoppingListId: list.id, holderId: list.id, label: 'Thé', unitId: unit.id } });
      const suitcase = await prisma.list.create({ data: { label: 'Valise' } });
      await prisma.listItem.create({ data: { listId: suitcase.id, label: 'Thé', unitId: unit.id } });
      // A checklist has a target: a task.
      const checklist = await prisma.checklist.create({ data: { taskId: (await taskFactory.create({ label: 'Partir' })).id } });
      await prisma.checklistItem.create({ data: { checklistId: checklist.id, label: 'Thé', unitId: unit.id } });
    });
    expect(await inWorkspace(unitUsage)).toEqual([{ id: unit.id, count: 4 }]);

    await inWorkspace(() => updateUnit(unit.id, { label: 'poche' }));
    const units = () =>
      inWorkspace(async () =>
        (
          await Promise.all([
            prisma.shoppingProduct.findMany({ select: { unit: { select: { label: true } } } }),
            prisma.shoppingItem.findMany({ select: { unit: { select: { label: true } } } }),
            prisma.listItem.findMany({ select: { unit: { select: { label: true } } } }),
            prisma.checklistItem.findMany({ select: { unit: { select: { label: true } } } }),
          ])
        ).flatMap((rows) => rows.map((row) => row.unit?.label ?? null)),
      );
    expect(await units()).toEqual(['poche', 'poche', 'poche', 'poche']);
    expect(await inWorkspace(unitUsage)).toEqual([{ id: unit.id, count: 4 }]);

    await inWorkspace(() => deleteUnit(unit.id));
    expect(await units()).toEqual([null, null, null, null]);
  });

  it('refuses a unit of another workspace, or none', async () => {
    const { id: otherId, kind } = await workspaceOf('PERSO', 'Maison');
    const elsewhere = await runInWorkspace({ id: otherId, kind }, async () => (await prisma.shoppingUnit.findFirst()) ?? createUnit({ label: 'bocal' }));
    const product = (unitId: string) => ({ label: 'Riz', categoryId: null, storeId: null, ...EMPTY_ARTICLE, unitId, missing: false });
    await expect(inWorkspace(() => createProduct(product(elsewhere.id)))).rejects.toThrow('Unité introuvable.');
    await expect(inWorkspace(() => createProduct(product('missing')))).rejects.toThrow('Unité introuvable.');
  });
});

describe('stock par produit', () => {
  it('keeps the stock of a product at each place, its lots apart, and moves it from a place to another', async () => {
    await inWorkspace(async () => {
      const product = await createProduct({ label: 'Lait', categoryId: null, storeId: null, ...EMPTY_ARTICLE, perishable: true, missing: false });
      const [fridge, cellar] = [await prisma.stockLocation.create({ data: { label: 'Frigo' } }), await prisma.stockLocation.create({ data: { label: 'Cave' } })];
      await addToStock({ productId: product.id, locationId: fridge.id, quantity: 2, expiresAt: '2026-11-10' });
      await addToStock({ productId: product.id, locationId: cellar.id, quantity: 6, expiresAt: '2026-12-01' });
      // Followed in stock from now on, its place by default the first one given.
      expect(await prisma.shoppingProduct.findUniqueOrThrow({ where: { id: product.id }, select: { stockTracked: true, stockLocationId: true } })).toEqual({ stockTracked: true, stockLocationId: fridge.id });
      // Taken out of the fridge only, even though the cellar's lot is there too.
      await moveStock({ productId: product.id, locationId: fridge.id, kind: 'CONSUMPTION', quantity: 5, lotId: null, expiresAt: null, note: null });
      const lots = await prisma.stockLot.findMany({ select: { locationId: true, quantity: true } });
      expect(lots.map((lot) => ({ locationId: lot.locationId, quantity: fromDecimal(lot.quantity) }))).toEqual([{ locationId: cellar.id, quantity: 6 }]);
    });
  });

  it('puts a product followed in stock on a list of the missing products once under its threshold', async () => {
    await inWorkspace(async () => {
      const product = await createProduct(
        { label: 'Café', categoryId: null, storeId: null, ...EMPTY_ARTICLE, missing: true, stockThreshold: 2 },
        { stockTracked: true },
      );
      // Its mark by hand stays: on the list whatever its stock, until it is unticked (or bought).
      expect((await prisma.shoppingProduct.findUniqueOrThrow({ where: { id: product.id } })).missing).toBe(true);
      await prisma.shoppingProduct.update({ where: { id: product.id }, data: { missing: false } });
      await addToStock({ productId: product.id, locationId: null, quantity: 3, expiresAt: null });
      const listed = async () => (await prisma.shoppingItem.findMany({ where: { shoppingListId: (await createShoppingList({ label: 'Semaine', taskIds: [], missing: true })).id } })).map((item) => item.label);
      expect(await listed()).toEqual([]);
      await moveStock({ productId: product.id, locationId: null, kind: 'CONSUMPTION', quantity: 1.5, lotId: null, expiresAt: null, note: null });
      expect(await listed()).toEqual(['Café']);
    });
  });

  it('enters lots of a product one by one: one per date at a place, the same date added to its lot', async () => {
    await inWorkspace(async () => {
      const fridge = await prisma.stockLocation.create({ data: { label: 'Frigo' } });
      const product = await createProduct({ label: 'Lait', categoryId: null, storeId: null, ...EMPTY_ARTICLE, missing: false });
      await addToStock({ productId: product.id, locationId: fridge.id, quantity: 1, expiresAt: '2026-12-25' });
      await addToStock({ productId: product.id, locationId: fridge.id, quantity: 1, expiresAt: '2027-01-02' });
      await addToStock({ productId: product.id, locationId: fridge.id, quantity: 0.5, expiresAt: '2027-01-02' });
      const lots = await prisma.stockLot.findMany({ orderBy: { expiresAt: 'asc' } });
      expect(lots.map((lot) => ({ quantity: fromDecimal(lot.quantity), expiresAt: formatOptionalDay(lot.expiresAt) }))).toEqual([
        { quantity: 1, expiresAt: '2026-12-25' },
        { quantity: 1.5, expiresAt: '2027-01-02' },
      ]);
      expect((await prisma.stockMovement.findMany()).map((movement) => movement.kind)).toEqual(['CORRECTION', 'CORRECTION', 'CORRECTION']);
      expect((await prisma.shoppingProduct.findUniqueOrThrow({ where: { id: product.id } })).stockTracked).toBe(true);
    });
  });

  it('moves a lot to another place and takes it out of the stock with its history, the product still followed', async () => {
    await inWorkspace(async () => {
      const [fridge, cellar] = [await prisma.stockLocation.create({ data: { label: 'Frigo' } }), await prisma.stockLocation.create({ data: { label: 'Cave' } })];
      const product = await createProduct({ label: 'Lait', categoryId: null, storeId: null, ...EMPTY_ARTICLE, missing: false }, { stockTracked: true });
      await addToStock({ productId: product.id, locationId: fridge.id, quantity: 2, expiresAt: null });
      await addToStock({ productId: product.id, locationId: cellar.id, quantity: 6, expiresAt: '2027-01-02' });
      const [own, other] = [await prisma.stockLot.findFirstOrThrow({ where: { locationId: fridge.id } }), await prisma.stockLot.findFirstOrThrow({ where: { locationId: cellar.id } })];
      await updateLot(other.id, { locationId: fridge.id });
      expect((await prisma.stockLot.findUniqueOrThrow({ where: { id: other.id } })).locationId).toBe(fridge.id);
      await deleteLot(own.id);
      expect(await prisma.stockLot.count()).toBe(1);
      expect(await prisma.stockMovement.count({ where: { lotId: own.id } })).toBe(0);
      expect((await prisma.shoppingProduct.findUniqueOrThrow({ where: { id: product.id } })).stockTracked).toBe(true);
    });
  });

  it('corrects a lot twice in a row from what it holds each time, and makes one lot of two entries of a date at once', async () => {
    await inWorkspace(async () => {
      const fridge = await prisma.stockLocation.create({ data: { label: 'Frigo' } });
      const product = await createProduct({ label: 'Lait', categoryId: null, storeId: null, ...EMPTY_ARTICLE, missing: false });
      // Two entries of the same date at once: one lot (under the lock of the product).
      await Promise.all([
        addToStock({ productId: product.id, locationId: fridge.id, quantity: 1, expiresAt: '2026-12-25' }),
        addToStock({ productId: product.id, locationId: fridge.id, quantity: 1, expiresAt: '2026-12-25' }),
      ]);
      const lots = await prisma.stockLot.findMany();
      expect(lots.map((lot) => fromDecimal(lot.quantity))).toEqual([2]);
      expect(await setLotQuantity(lots[0].id, 5)).toBe(3);
      expect(await setLotQuantity(lots[0].id, 3)).toBe(-2);
      expect(fromDecimal((await prisma.stockLot.findUniqueOrThrow({ where: { id: lots[0].id } })).quantity)).toBe(3);
      // Both made at the frozen time of the test: same date, so read in no given order.
      const corrections = await prisma.stockMovement.findMany({ where: { lotId: lots[0].id, note: null } });
      expect(corrections.map((movement) => [movement.kind, fromDecimal(movement.quantity)]).sort(([, a], [, b]) => Number(b) - Number(a))).toEqual([
        ['CORRECTION', 3],
        ['CORRECTION', -2],
      ]);
    });
  });

  it('merges a lot moved onto the place and date of another lot of its product, with its movements', async () => {
    await inWorkspace(async () => {
      const [fridge, cellar] = [await prisma.stockLocation.create({ data: { label: 'Frigo' } }), await prisma.stockLocation.create({ data: { label: 'Cave' } })];
      const product = await createProduct({ label: 'Lait', categoryId: null, storeId: null, ...EMPTY_ARTICLE, missing: false });
      await addToStock({ productId: product.id, locationId: fridge.id, quantity: 1, expiresAt: '2026-12-25' });
      await addToStock({ productId: product.id, locationId: cellar.id, quantity: 2, expiresAt: '2026-12-25' });
      const moved = await prisma.stockLot.findFirstOrThrow({ where: { locationId: fridge.id } });
      await updateLot(moved.id, { locationId: cellar.id });
      const lots = await prisma.stockLot.findMany();
      expect(lots.map((lot) => [lot.locationId, fromDecimal(lot.quantity)])).toEqual([[cellar.id, 3]]);
      expect(await prisma.stockMovement.count({ where: { lotId: lots[0].id } })).toBe(2);
    });
  });

  it('never makes an occasional product missing by its stock: only by hand', async () => {
    await inWorkspace(async () => {
      const product = await createProduct({ label: 'Riz', categoryId: null, storeId: null, ...EMPTY_ARTICLE, renewal: 'OCCASIONAL', missing: false }, { stockTracked: true });
      const listed = async () => (await prisma.shoppingItem.findMany({ where: { shoppingListId: (await createShoppingList({ label: 'Semaine', taskIds: [], missing: true })).id } })).map((item) => item.productId);
      expect(await listed()).toEqual([]);
      await prisma.shoppingProduct.update({ where: { id: product.id }, data: { missing: true } });
      expect(await listed()).toEqual([product.id]);
    });
  });

  it('deletes a product with its stock and history', async () => {
    await inWorkspace(async () => {
      const cupboard = await prisma.stockLocation.create({ data: { label: 'Placard' } });
      const rice = await createProduct({ label: 'Riz', categoryId: null, storeId: null, ...EMPTY_ARTICLE, missing: false }, { stockTracked: true });
      await addToStock({ productId: rice.id, locationId: cupboard.id, quantity: 2, expiresAt: null });
      await deleteProduct(rice.id);
      expect(await prisma.stockLot.count({ where: { productId: rice.id } })).toBe(0);
      expect(await prisma.stockMovement.count({ where: { productId: rice.id } })).toBe(0);
    });
  });

  it('marks an occasional product missing by hand: on the next list of the missing products, without quantity', async () => {
    await inWorkspace(async () => {
      const product = await createProduct({ label: 'Pâte feuilletée', categoryId: null, storeId: null, ...EMPTY_ARTICLE, renewal: 'OCCASIONAL', missing: true });
      const list = await createShoppingList({ label: 'Semaine', taskIds: [], missing: true });
      const items = await prisma.shoppingItem.findMany({ where: { shoppingListId: list.id } });
      expect(items.map((item) => ({ productId: item.productId, typedQuantity: item.typedQuantity }))).toEqual([{ productId: product.id, typedQuantity: null }]);
    });
  });

  it('takes back a purchase unticked from the lots of its place first', async () => {
    const { itemId, productId, fridgeId, cellarId } = await inWorkspace(async () => {
      const [fridge, cellar] = [await prisma.stockLocation.create({ data: { label: 'Frigo' } }), await prisma.stockLocation.create({ data: { label: 'Cave' } })];
      const product = await prisma.shoppingProduct.create({ data: { label: 'Lait', perishable: true, stockTracked: true, autoStock: true, stockLocationId: fridge.id } });
      const list = await prisma.shoppingList.create({ data: { label: 'Semaine' } });
      const item = await prisma.shoppingItem.create({ data: { shoppingListId: list.id, holderId: list.id, label: 'Lait', productId: product.id, typedQuantity: 2, perishable: true, expiresAt: new Date('2027-02-28') } });
      return { itemId: item.id, productId: product.id, fridgeId: fridge.id, cellarId: cellar.id };
    });
    // Bought with no stock: the 2 it wants go in by themselves, at the place of the product.
    await inWorkspace(() => setItemPurchased(itemId, true));
    // Then stocked: the fridge's lot expires later than the cellar's, the lots that expire first alone would take from the cellar.
    await inWorkspace(async () => {
      await prisma.stockLot.create({ data: { productId, locationId: fridgeId, quantity: 3, expiresAt: new Date('2027-01-31') } });
      await prisma.stockLot.create({ data: { productId, locationId: cellarId, quantity: 3, expiresAt: new Date('2026-12-31') } });
    });
    // Its own lot used up since: gone.
    await inWorkspace(async () => {
      const lot = await prisma.stockLot.findFirstOrThrow({ where: { expiresAt: new Date('2027-02-28') } });
      await moveStock({ productId: lot.productId, locationId: lot.locationId, kind: 'CONSUMPTION', quantity: 2, lotId: lot.id, expiresAt: null, note: null });
    });
    await inWorkspace(() => setItemPurchased(itemId, false));
    const lots = await inWorkspace(() => prisma.stockLot.findMany({ include: { location: true }, orderBy: { expiresAt: 'asc' } }));
    expect(lots.map((lot) => ({ place: lot.location?.label, quantity: fromDecimal(lot.quantity) }))).toEqual([
      { place: 'Cave', quantity: 3 },
      { place: 'Frigo', quantity: 1 },
    ]);
  });

  it('takes « Manque » by hand on any product in the database', async () => {
    await inWorkspace(async () => {
      await expect(prisma.shoppingProduct.create({ data: { label: 'Sel', stockTracked: true, missing: true } })).resolves.toBeTruthy();
      await expect(prisma.shoppingProduct.create({ data: { label: 'Sel', renewal: 'OCCASIONAL', missing: true } })).resolves.toBeTruthy();
    });
  });
});
