import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '../src/generated/prisma/client';
import { deleteStockLine, isMissing, moveStock, recordCount, relocateStock, stockByProduct, stockLines, syncPurchaseStock } from '../src/services/shopping/stock';
import { deleteProduct } from '../src/services/shopping/shopping';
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
/** Movement taken back by the test of an item unticked: 2 bought into the cellar, its lot gone since. */
const BOUGHT = { id: 'bought', productId: 'milk', locationId: 'cellar', quantity: decimal(2), lotId: null, lot: null, lotExpiresAt: null, product: { id: 'milk', perishable: true } };

/**
 * Answer of the fake database: the products followed in stock or with lots (the milk with lots, the salt followed
 * without any), the archived ones among those counted; the lots of a product (at a place, when one is asked); the
 * movement of an item unticked, and an inventory among the movements deleted; the rows of the test otherwise.
 * @param {string} model Model.
 * @param {string} operation Operation.
 * @param {unknown} args Arguments.
 * @returns {unknown} Answer.
 */
const answer = (model: string, operation: string, args: unknown): unknown => {
  const where = (args as { where?: { OR?: unknown; archivedAt?: unknown; id?: { in?: string[] }; productId?: string; locationId?: string | null; shoppingItemId?: string; countId?: unknown } } | undefined)
    ?.where;
  if (model === 'stockLot' && operation === 'findMany' && where?.productId)
    return ROWS.stockLot.filter((lot) => lot.productId === where.productId && (!('locationId' in where) || lot.locationId === where.locationId));
  // The salt has no lot: none moved.
  if (model === 'stockLot' && operation === 'updateMany' && where?.productId === 'salt') return { count: 0 };
  if (model === 'stockMovement' && operation === 'findMany' && where?.shoppingItemId) return [BOUGHT];
  if (model === 'stockMovement' && operation === 'findMany' && where?.countId) return [{ countId: 'count' }];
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

beforeEach(() => counter.reset());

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

  it('counts a place: its lines and those of its sub-places only, none without place', async () => {
    const outside = { locationId: 'kitchen', note: null, lines: [{ productId: 'milk', locationId: 'fridge', counted: 1 }] };
    await expect(run(() => recordCount(outside))).rejects.toThrow('Un produit compté n’est pas dans cet emplacement (ni dans l’un de ses sous-emplacements).');
    const without = { locationId: 'kitchen', note: null, lines: [{ productId: 'salt', locationId: null, counted: 1 }] };
    await expect(run(() => recordCount(without))).rejects.toThrow('Un produit compté n’est pas dans cet emplacement (ni dans l’un de ses sous-emplacements).');
    counter.reset();
    await run(() => recordCount({ locationId: 'kitchen', note: null, lines: [{ productId: 'salt', locationId: 'pantry', counted: 1 }] }));
    expect(counter.queries.map((query) => `${query.model}.${query.operation}`)).toContain('stockCount.create');
  });

  it('refuses a count of an archived product', async () => {
    await expect(run(() => recordCount({ locationId: null, note: null, lines: [{ productId: 'old', locationId: null, counted: 1 }] }))).rejects.toThrow('Élément archivé');
  });
});

describe('stock d’une ligne déplacé, retiré, repris', () => {
  it('moves the lots of a product there only; without lots, its place by default goes along', async () => {
    await run(() => relocateStock({ productId: 'milk', fromLocationId: 'fridge', toLocationId: 'kitchen' }));
    expect(counter.queries.filter((query) => query.model === 'shoppingProduct' && query.operation === 'updateMany')).toEqual([]);
    counter.reset();
    await run(() => relocateStock({ productId: 'salt', fromLocationId: 'pantry', toLocationId: 'fridge' }));
    const write = counter.queries.find((query) => query.model === 'shoppingProduct' && query.operation === 'updateMany');
    expect(write?.args).toEqual({ where: { id: 'salt', stockTracked: true, stockLocationId: 'pantry' }, data: { stockLocationId: 'fridge' } });
  });

  it('deletes the lots of a line, the movements of those lots and those made there without lot, and an inventory left empty', async () => {
    await run(() => deleteStockLine('milk', 'fridge'));
    const of = (model: string, operation: string) => counter.queries.find((query) => query.model === model && query.operation === operation)?.args;
    expect(of('stockMovement', 'deleteMany')).toEqual({ where: { productId: 'milk', OR: [{ lotId: { in: ['lot-fridge'] } }, { lotId: null, locationId: 'fridge' }] } });
    expect(of('stockLot', 'deleteMany')).toEqual({ where: { id: { in: ['lot-fridge'] } } });
    expect(of('stockCount', 'deleteMany')).toEqual({ where: { id: { in: ['count'] }, movements: { none: {} } } });
  });

  it('deletes a product, then the inventories its movements leave empty', async () => {
    await run(() => deleteProduct('milk'));
    const sent = counter.queries.map((query) => `${query.model}.${query.operation}`).filter((query) => /^(stockMovement|shoppingProduct|stockCount)\./.test(query));
    expect(sent).toEqual(['stockMovement.findMany', 'shoppingProduct.deleteMany', 'stockCount.deleteMany']);
    expect(counter.queries.find((query) => query.model === 'stockCount')?.args).toEqual({ where: { id: { in: ['count'] }, movements: { none: {} } } });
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
  it('sums the lots of every place against its threshold', () => {
    const lots = (...quantities: number[]) => quantities.map((quantity) => ({ quantity: new Prisma.Decimal(quantity) }));
    const product = { renewal: 'REGULAR' as const, stockTracked: true, missing: false, stockThreshold: new Prisma.Decimal(3), stockLots: lots(1, 1.5) };
    expect(isMissing(product)).toBe(true);
    expect(isMissing({ ...product, stockLots: lots(2, 1) })).toBe(false);
  });
});
