import { LINK_LOOP_MESSAGE } from '@ordo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addSheetChild, NOT_A_SHEET_LINE_MESSAGE, setSheetChildMultiplier, SHEET_LINE_MESSAGE, updateSheetItem } from '../src/services/shopping/sheets';
import { partsOf, withSource } from '../src/services/shopping/sheet-parts';
import { usedProducts } from '../src/services/shopping/stock';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer } from './query-counter';

/**
 * A decimal as Prisma reads it (only its number is used).
 * @param {number} value Value.
 * @returns {{ toNumber: () => number }} Decimal.
 */
const decimal = (value: number) => ({ toNumber: () => value });

/**
 * Line of a sheet as the database gives it: a product with its quantity, or a sheet times a multiplier.
 * @param {string} id Line.
 * @param {{ productId?: string, label?: string, quantity?: number, childSheetId?: string, multiplier?: number, consumable?: boolean }} line Its fields.
 * @returns {object} Row.
 */
const line = (id: string, { productId, label, quantity, childSheetId, multiplier, consumable = true }: { productId?: string; label?: string; quantity?: number; childSheetId?: string; multiplier?: number; consumable?: boolean }) => ({
  id,
  sheetId: 'sheet',
  productId: productId ?? null,
  label: childSheetId ? null : (label ?? productId ?? id),
  childSheetId: childSheetId ?? null,
  multiplier: multiplier === undefined ? null : decimal(multiplier),
  categoryId: null,
  quantity: quantity === undefined ? null : decimal(quantity),
  unitId: null,
  note: null,
  consumable,
  storeId: null,
  url: null,
  perishable: false,
  storageId: null,
  optional: false,
  members: [],
  relations: [],
});

/**
 * Rows of the test: « Week-end ski » contains « Valise de base » × 1,5 and sun cream; the suitcase contains socks and
 * « Trousse » × 2; the kit contains socks too, and a towel that comes back. « Seule » contains nothing.
 */
const ROWS = {
  sheet: [
    { id: 'weekend', label: 'Week-end ski', archivedAt: null, items: [line('w1', { childSheetId: 'suitcase', multiplier: 1.5 }), line('w2', { productId: 'cream', quantity: 1 })] },
    { id: 'suitcase', label: 'Valise de base', archivedAt: null, items: [line('s1', { productId: 'sock', quantity: 2 }), line('s2', { childSheetId: 'kit', multiplier: 2 })] },
    { id: 'kit', label: 'Trousse', archivedAt: null, items: [line('k1', { productId: 'sock', quantity: 1 }), line('k2', { productId: 'towel', quantity: 1, consumable: false })] },
    { id: 'alone', label: 'Seule', archivedAt: null, items: [] },
    // A loop written by hand (never by the services): each sheet unfolded once on its path.
    { id: 'loop-a', label: 'Boucle A', archivedAt: null, items: [line('a1', { childSheetId: 'loop-b', multiplier: 2 }), line('a2', { productId: 'rope', quantity: 1 })] },
    { id: 'loop-b', label: 'Boucle B', archivedAt: null, items: [line('b1', { childSheetId: 'loop-a', multiplier: 3 }), line('b2', { productId: 'knot', quantity: 1 })] },
  ],
  // The lines that are sheets: the weekend contains the suitcase, which contains the kit.
  sheetItem: [
    { id: 'w1', sheetId: 'weekend', childSheetId: 'suitcase', archivedAt: null },
    { id: 's2', sheetId: 'suitcase', childSheetId: 'kit', archivedAt: null },
    { id: 'w2', sheetId: 'weekend', childSheetId: null, archivedAt: null },
  ],
};

// The client of the services, read on each use: the fake one of the test.
const fake = vi.hoisted(() => ({ client: {} as object, transactions: 0 }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: (work: () => Promise<unknown>) => {
    fake.transactions += 1;
    return work();
  },
  afterCommit: (job: () => void) => job(),
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

const counter = countingClient(rowsAnswer(ROWS));
fake.client = counter.client;

/**
 * Runs a service in a workspace.
 * @param {() => Promise<T>} work Service.
 * @returns {Promise<T>} Its result.
 */
const run = <T>(work: () => Promise<T>): Promise<T> => runInWorkspace({ id: 'workspace', kind: 'PERSO' }, work);

/**
 * Lines written so far.
 * @returns {string[]} « model.operation » of the writes.
 */
const writes = () => counter.queries.map((query) => `${query.model}.${query.operation}`).filter((query) => /\.(create|update|delete|deleteMany)$/.test(query));

describe('fiches dans les fiches', () => {
  beforeEach(() => {
    counter.reset();
    fake.transactions = 0;
  });

  it('unfolds a loop already stored once on its path, and stops', async () => {
    const parts = await run(() => partsOf([{ sheetId: 'loop-a', multiplier: 1 }]));
    expect(parts.map((part) => [part.productId, part.quantity])).toEqual([
      ['knot', 2],
      ['rope', 1],
    ]);
  });

  it('unfolds the sheets a sheet contains, their multipliers multiplied down the tree, each noted as coming from the sheet added', async () => {
    const parts = await run(() => partsOf([{ sheetId: 'weekend', multiplier: 2 }]));
    expect(parts.map((part) => [part.productId, part.quantity, part.sheetId, part.sheetLabel])).toEqual([
      // Suitcase × 1,5 in the weekend × 2: its socks × 3; the kit × 2 in it: × 6.
      ['sock', 6, 'weekend', 'Week-end ski'],
      ['sock', 6, 'weekend', 'Week-end ski'],
      ['towel', 6, 'weekend', 'Week-end ski'],
      ['cream', 2, 'weekend', 'Week-end ski'],
    ]);
  });

  it('adds up what using a sheet takes from the stock by product, the items that come back left out', async () => {
    const wanted = usedProducts(await run(() => partsOf([{ sheetId: 'weekend', multiplier: 1 }])));
    expect([...wanted]).toEqual([
      ['sock', { label: 'sock', quantity: 6 }],
      ['cream', { label: 'cream', quantity: 1 }],
    ]);
  });

  it('notes one share per sheet added, its quantities added', async () => {
    const parts = await run(() => partsOf([{ sheetId: 'weekend', multiplier: 1 }]));
    const socks = parts.filter((part) => part.productId === 'sock').reduce((sources, part) => withSource(sources, part), [] as ReturnType<typeof withSource>);
    expect(socks).toEqual([{ sheetId: 'weekend', label: 'Week-end ski', quantity: 6 }]);
  });

  it.each([
    ['the sheet itself', 'kit', 'kit'],
    ['a sheet that contains it', 'kit', 'suitcase'],
    ['a sheet that contains it through another', 'kit', 'weekend'],
  ])('refuses to put in a sheet %s, before writing anything', async (_case, sheetId, childSheetId) => {
    await expect(run(() => addSheetChild(sheetId, { childSheetId, multiplier: 1 }))).rejects.toThrow(LINK_LOOP_MESSAGE);
    expect(writes()).toEqual([]);
  });

  it('puts a sheet in a sheet when no loop is made, the lock of the workspace taken before the check, in one transaction', async () => {
    await run(() => addSheetChild('weekend', { childSheetId: 'alone', multiplier: 2 }));
    const order = counter.queries.map((query) => `${query.model}.${query.operation}`);
    expect(fake.transactions).toBe(1);
    expect(order.indexOf('$raw.$executeRaw')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('$raw.$executeRaw')).toBeLessThan(order.indexOf('sheetItem.findMany'));
    expect(order.indexOf('sheetItem.findMany')).toBeLessThan(order.indexOf('sheetItem.create'));
    const created = counter.queries.find((query) => query.model === 'sheetItem' && query.operation === 'create');
    expect((created?.args as { data: Record<string, unknown> }).data).toMatchObject({ sheetId: 'weekend', label: null, childSheetId: 'alone' });
  });

  it('refuses a multiplier below 0,25 of a sheet put in a sheet', async () => {
    const error = await run(() => addSheetChild('weekend', { childSheetId: 'alone', multiplier: 0.1 })).catch((refusal: unknown) => refusal);
    expect(JSON.stringify((error as { extensions?: unknown }).extensions)).toContain('0,25 au moins.');
  });

  it('changes only the multiplier of a line that is a sheet', async () => {
    await expect(run(() => updateSheetItem('w1', { label: 'Autre' }))).rejects.toThrow(SHEET_LINE_MESSAGE);
    await run(() => setSheetChildMultiplier('w1', 3));
    expect(writes()).toEqual(['sheetItem.update']);
    await expect(run(() => setSheetChildMultiplier('w2', 3))).rejects.toThrow(NOT_A_SHEET_LINE_MESSAGE);
  });
});
