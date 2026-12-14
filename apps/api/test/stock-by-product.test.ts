import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '../src/generated/prisma/client';
import { ADDED_NOTE, addToStock, deleteLot, isMissing, moveStock, setLotQuantity, stockByProduct, stockLines, syncPurchaseStock, updateLot } from '../src/services/shopping/stock';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer } from './query-counter';

/**
 * A decimal as Prisma reads it (only its number is used).
 * @param {number} value Value.
 * @returns {{ toNumber: () => number }} Decimal.
 */
const decimal = (value: number) => ({ toNumber: () => value });

/** Rows of the test: two products (one archived), two places (the pantry under the kitchen), lots of the milk. */
const ROWS = {
  shoppingProduct: [
    { id: 'milk', perishable: true, stockLocationId: 'fridge', archivedAt: null },
    { id: 'old', perishable: false, stockLocationId: null, archivedAt: new Date('2026-11-01T00:00:00Z') },
    { id: 'salt', perishable: false, stockLocationId: 'pantry', archivedAt: null },
  ],
  stockLocation: [
    { id: 'kitchen', parentId: null, archivedAt: null },
    { id: 'pantry', parentId: 'kitchen', archivedAt: null },
    { id: 'fridge', parentId: null, archivedAt: null },
    { id: 'cellar', parentId: null, archivedAt: null },
  ],
  stockLot: [
    { id: 'lot-fridge', productId: 'milk', locationId: 'fridge', quantity: decimal(2), expiresAt: null, createdAt: new Date('2026-11-01T00:00:00Z') },
    { id: 'lot-cellar', productId: 'milk', locationId: 'cellar', quantity: decimal(6), expiresAt: null, createdAt: new Date('2026-11-02T00:00:00Z') },
    { id: 'lot-none', productId: 'milk', locationId: null, quantity: decimal(1), expiresAt: null, createdAt: new Date('2026-11-03T00:00:00Z') },
  ],
};

// The client of the services, read on each use: the fake one of the test.
const fake = vi.hoisted(() => ({ client: {} as object }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: (work: () => Promise<unknown>) => work(),
  afterCommit: (job: () => void) => job(),
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

const rows = rowsAnswer(ROWS);
/** Quantity the lot of the fridge has when it is read again (under the lock): none, as in the rows; else changed meanwhile. */
const fridgeNow: { quantity: number | null } = { quantity: null };
/** Times the lot of the fridge was read by its id. */
const fridgeReads = { count: 0 };
/** Movement taken back by the test of an item unticked: 2 bought into the cellar, its lot gone since. */
const BOUGHT = { id: 'bought', productId: 'milk', locationId: 'cellar', quantity: decimal(2), lotId: null, lot: null, lotExpiresAt: null, product: { id: 'milk' } };

/**
 * Answer of the fake database: the products followed in stock or with lots (the milk with lots, the salt followed
 * without any), the archived ones among those counted; the lots of a product (at a place, when one is asked); the
 * movement of an item unticked; a lot of the milk and one of the archived product; the rows of the test otherwise.
 * @param {string} model Model.
 * @param {string} operation Operation.
 * @param {unknown} args Arguments.
 * @returns {unknown} Answer.
 */
const answer = (model: string, operation: string, args: unknown): unknown => {
  const where = (args as { where?: { OR?: unknown; archivedAt?: unknown; id?: { in?: string[] }; productId?: string; locationId?: string | null; shoppingItemId?: string } } | undefined)
    ?.where;
  if (model === 'stockLot' && operation === 'findMany' && where?.productId)
    return ROWS.stockLot.filter((lot) => lot.productId === where.productId && (!('locationId' in where) || lot.locationId === where.locationId));
  if (model === 'stockMovement' && operation === 'findMany' && where?.shoppingItemId) return [BOUGHT];
  // Another lot of the product at a place and date (a lot moved there merges into it).
  const other = (where as { id?: { not?: string } } | undefined)?.id?.not;
  if (model === 'stockLot' && operation === 'findFirst' && other) {
    const at = where as { productId: string; locationId: string | null; expiresAt: Date | null };
    return ROWS.stockLot.find((lot) => lot.id !== other && lot.productId === at.productId && lot.locationId === at.locationId && ((lot.expiresAt as Date | null)?.getTime() ?? null) === (at.expiresAt?.getTime() ?? null)) ?? null;
  }
  if (model === 'stockLot' && operation === 'findUnique') {
    const id = (args as { where: { id: string } }).where.id;
    if (id === 'lot-fridge' && fridgeNow.quantity !== null && fridgeReads.count++ > 0) return { ...ROWS.stockLot[0], quantity: decimal(fridgeNow.quantity), product: { archivedAt: null } };
    if (id === 'lot-old') return { id, productId: 'old', locationId: null, expiresAt: null, product: { archivedAt: new Date('2026-11-01T00:00:00Z') } };
    const lot = ROWS.stockLot.find((row) => row.id === id);
    return lot && { ...lot, product: { archivedAt: null } };
  }
  if (model === 'stockLot' && operation === 'groupBy') return [{ productId: 'milk', _sum: { quantity: decimal(9) } }];
  if (model === 'stockMovement' && operation === 'groupBy') return [{ productId: 'milk' }, { productId: 'old' }];
  if (model === 'shoppingProduct' && operation === 'findMany' && where?.OR) return ROWS.shoppingProduct.filter((product) => product.id !== 'old');
  if (model === 'shoppingProduct' && operation === 'count' && where?.archivedAt) return ROWS.shoppingProduct.filter((product) => product.archivedAt && where.id?.in?.includes(product.id)).length;
  return rows(model, operation, args);
};
const counter = countingClient(answer);
fake.client = counter.client;

/**
 * Runs a service in a workspace.
 * @param {() => Promise<T>} work Service.
 * @returns {Promise<T>} Its result.
 */
const run = <T>(work: () => Promise<T>): Promise<T> => runInWorkspace({ id: 'workspace', kind: 'PERSO' }, work);

beforeEach(() => {
  counter.reset();
  fridgeNow.quantity = null;
  fridgeReads.count = 0;
});

/**
 * Queries sent, as « model.operation » (the lock: `$raw.$executeRaw`).
 * @returns {string[]} Queries.
 */
const sent = () => counter.queries.map((query) => `${query.model}.${query.operation}`);

describe('stock par produit', () => {
  it('lists a line per product and place it has lots at, and a product followed without lots at its place', async () => {
    const lines = await run(stockLines);
    expect(lines.map((line) => ({ productId: line.productId, locationId: line.locationId, lots: line.lots.map((lot) => lot.id) }))).toEqual([
      { productId: 'milk', locationId: 'fridge', lots: ['lot-fridge'] },
      { productId: 'milk', locationId: 'cellar', lots: ['lot-cellar'] },
      { productId: 'milk', locationId: null, lots: ['lot-none'] },
      { productId: 'salt', locationId: 'pantry', lots: [] },
    ]);
  });

  it('takes out of the lots of the product at the place given only', async () => {
    await run(() => moveStock({ productId: 'milk', locationId: 'fridge', kind: 'CONSUMPTION', quantity: 1, lotId: null, expiresAt: null, note: null }));
    const read = counter.queries.find((query) => query.model === 'stockLot' && query.operation === 'findMany');
    expect((read?.args as { where: object }).where).toEqual({ productId: 'milk', locationId: 'fridge' });
  });

  it('refuses a movement of an archived product', async () => {
    await expect(run(() => moveStock({ productId: 'old', locationId: null, kind: 'PURCHASE', quantity: 1, lotId: null, expiresAt: null, note: null }))).rejects.toThrow('Élément archivé');
  });

  it('puts a lot in the stock: the product followed, the quantity entered as a correction into a lot of its date', async () => {
    await run(() => addToStock({ productId: 'salt', locationId: 'pantry', quantity: 1, expiresAt: '2026-12-25' }));
    const read = counter.queries.find((query) => query.model === 'stockLot' && query.operation === 'findFirst');
    expect((read?.args as { where: object }).where).toEqual({ productId: 'salt', locationId: 'pantry', expiresAt: new Date('2026-12-25T00:00:00Z') });
    const movement = counter.queries.find((query) => query.model === 'stockMovement' && query.operation === 'create');
    expect((movement?.args as { data: object }).data).toMatchObject({ kind: 'CORRECTION', note: ADDED_NOTE, productId: 'salt', locationId: 'pantry' });
    // Its mark « Manque » by hand stays.
    const track = counter.queries.find((query) => query.model === 'shoppingProduct' && query.operation === 'updateMany');
    expect((track?.args as { data: object }).data).toEqual({ stockTracked: true });
  });
});

describe('lot déplacé, retiré, repris', () => {
  it('moves a lot to another place: that lot only, its date and its movements left as they are', async () => {
    await run(() => updateLot('lot-fridge', { locationId: 'kitchen' }));
    const write = counter.queries.find((query) => query.model === 'stockLot' && query.operation === 'update');
    expect(write?.args).toEqual({ where: { id: 'lot-fridge' }, data: { locationId: 'kitchen' } });
    expect(counter.queries.filter((query) => query.model === 'stockMovement')).toEqual([]);
  });

  it('changes the date of a lot: its movements take it', async () => {
    await run(() => updateLot('lot-fridge', { expiresAt: '2027-01-02' }));
    const date = new Date('2027-01-02T00:00:00Z');
    expect(counter.queries.find((query) => query.model === 'stockLot' && query.operation === 'update')?.args).toEqual({ where: { id: 'lot-fridge' }, data: { expiresAt: date } });
    expect(counter.queries.find((query) => query.model === 'stockMovement' && query.operation === 'updateMany')?.args).toEqual({ where: { lotId: 'lot-fridge' }, data: { lotExpiresAt: date } });
  });

  it('merges a lot moved onto the place and date of another lot of its product, under the lock of the product', async () => {
    await run(() => updateLot('lot-fridge', { locationId: 'cellar' }));
    // Locked before the lots are read again.
    expect(sent().indexOf('$raw.$executeRaw')).toBeLessThan(sent().lastIndexOf('stockLot.findUnique'));
    const of = (model: string, operation: string) => counter.queries.find((query) => query.model === model && query.operation === operation)?.args;
    expect(of('stockLot', 'update')).toEqual({ where: { id: 'lot-cellar' }, data: { quantity: new Prisma.Decimal(8) } });
    expect(of('stockMovement', 'updateMany')).toEqual({ where: { lotId: 'lot-fridge' }, data: { lotId: 'lot-cellar', lotExpiresAt: null } });
    expect(of('stockLot', 'delete')).toEqual({ where: { id: 'lot-fridge' } });
  });

  it('corrects a lot to the quantity typed: the difference with the lot read under the lock, written as a correction', async () => {
    expect(await run(() => setLotQuantity('lot-fridge', 5))).toBe(3);
    expect(sent().indexOf('$raw.$executeRaw')).toBeLessThan(sent().lastIndexOf('stockLot.findUnique'));
    const movement = counter.queries.find((query) => query.model === 'stockMovement' && query.operation === 'create');
    expect((movement?.args as { data: object }).data).toMatchObject({ kind: 'CORRECTION', lotId: 'lot-fridge', quantity: new Prisma.Decimal(3) });
    counter.reset();
    expect(await run(() => setLotQuantity('lot-fridge', 0.5))).toBe(-1.5);
    const out = counter.queries.find((query) => query.model === 'stockMovement' && query.operation === 'create');
    expect((out?.args as { data: object }).data).toMatchObject({ kind: 'CORRECTION', lotId: 'lot-fridge', quantity: new Prisma.Decimal(-1.5) });
  });

  it('counts a correction from the lot as it is once locked (changed meanwhile), nothing when it already has it', async () => {
    fridgeNow.quantity = 4;
    expect(await run(() => setLotQuantity('lot-fridge', 5))).toBe(1);
    counter.reset();
    fridgeReads.count = 0;
    expect(await run(() => setLotQuantity('lot-fridge', 4))).toBe(0);
    expect(counter.queries.filter((query) => query.model === 'stockMovement')).toEqual([]);
  });

  it('refuses a correction of a lot of an archived product, or a negative quantity', async () => {
    await expect(run(() => setLotQuantity('lot-old', 1))).rejects.toThrow('Élément archivé');
    await expect(run(() => setLotQuantity('lot-fridge', -1))).rejects.toThrow();
  });

  it('refuses a change of a lot of an archived product', async () => {
    await expect(run(() => updateLot('lot-old', { expiresAt: null }))).rejects.toThrow('Élément archivé');
  });

  it('deletes a lot with its movements, the product left followed in stock', async () => {
    await run(() => deleteLot('lot-fridge'));
    const of = (model: string, operation: string) => counter.queries.find((query) => query.model === model && query.operation === operation)?.args;
    expect(of('stockMovement', 'deleteMany')).toEqual({ where: { lotId: 'lot-fridge' } });
    expect(of('stockLot', 'delete')).toEqual({ where: { id: 'lot-fridge' } });
    expect(counter.queries.filter((query) => query.model === 'shoppingProduct')).toEqual([]);
  });

  it('gives the stock of each product with lots or a history', async () => {
    expect(await run(stockByProduct)).toEqual([
      { productId: 'milk', quantity: 9, history: true },
      { productId: 'old', quantity: 0, history: true },
    ]);
  });

  it('takes back a purchase unticked from the lots of its place first', async () => {
    await run(() => syncPurchaseStock(counter.client as Prisma.TransactionClient, 'item', false));
    const reads = counter.queries.filter((query) => query.model === 'stockLot' && query.operation === 'findMany').map((query) => (query.args as { where: object }).where);
    expect(reads[0]).toEqual({ productId: 'milk', locationId: 'cellar' });
    // The cellar held enough: nothing taken elsewhere.
    expect(reads).toHaveLength(1);
  });
});

describe('produit en manque lu de l’API', () => {
  it('reads its stock of every place against its threshold', () => {
    const product = { renewal: 'REGULAR' as const, stockTracked: true, missing: false, stockThreshold: new Prisma.Decimal(3) };
    expect(isMissing(product, 2.5)).toBe(true);
    expect(isMissing(product, 3)).toBe(false);
    // Marked by hand: missing whatever its stock.
    expect(isMissing({ ...product, missing: true }, 3)).toBe(true);
    // Occasional: only marked by hand, never by its stock.
    expect(isMissing({ ...product, renewal: 'OCCASIONAL' }, 0)).toBe(false);
    expect(isMissing({ ...product, renewal: 'OCCASIONAL', missing: true }, 10)).toBe(true);
  });
});
