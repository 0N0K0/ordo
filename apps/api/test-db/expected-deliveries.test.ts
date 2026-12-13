import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { expectedDeliveriesWhere, type ExpectedDeliveriesQuery } from '../src/services/shopping/expected-deliveries';
import { createDelivery, createOrder, setDeliveryReceived } from '../src/services/shopping/orders';
import { createShoppingList } from '../src/services/shopping/shopping';
import { addToStock, expiringLotsWhere, LOTS_ORDER } from '../src/services/shopping/stock';
import { setArchived } from '../src/services/workspaces/archive';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Deliveries of a period (`docs/business-rules/activities/my-day.md`, « Éléments de la page »; the agenda) and the lots
// soon expired (`docs/business-rules/supplies/stock.md`, « Date d'un lot »), read by the database.

let workspace: WorkspaceScope;

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/** An order without store, number nor link, of the 11th of December. */
const ORDER = { storeId: null, date: '2026-12-11', number: null, url: null, itemIds: [] };

/** A delivery without anything but its period. */
const DELIVERY = { label: null, trackingUrl: null, pickup: false, windowFrom: null, windowTo: null, address: null, lat: null, lon: null, itemIds: [] };

/** Now in the tests: Friday 11 December 2026, 09:00 in Paris. */
const NOW = parisAt('2026-12-11', 9);

/** A reading of one day, nothing else. */
const DAY: ExpectedDeliveriesQuery = { from: '2026-12-11', to: '2026-12-11', includeArchived: false, late: false, receivedInPeriod: false, now: NOW };

beforeEach(async () => {
  freezeAt(NOW);
  workspace = await freshWorkspace();
});

/**
 * Labels of the deliveries a reading finds, in order.
 * @param {Partial<ExpectedDeliveriesQuery>} [query] What differs from a reading of the 11th. Optional.
 * @returns {Promise<string[]>} Labels.
 */
const found = (query: Partial<ExpectedDeliveriesQuery> = {}): Promise<string[]> =>
  inWorkspace(async () => (await prisma.shoppingDelivery.findMany({ where: expectedDeliveriesWhere({ ...DAY, ...query }), orderBy: { label: 'asc' }, select: { label: true } })).map((delivery) => delivery.label ?? ''));

/**
 * Adds deliveries to an order of its own, each with its label and its period (ISO instants).
 * @param {[string, string | null, string | null][]} periods Label, start and end of each.
 * @returns {Promise<string>} Order.
 */
async function deliveries(periods: [string, string | null, string | null][]): Promise<string> {
  return inWorkspace(async () => {
    const order = await createOrder(null, ORDER);
    for (const [label, windowFrom, windowTo] of periods) await createDelivery(order.id, { ...DELIVERY, label, windowFrom, windowTo });
    return order.id;
  });
}

describe('livraisons d’une période', () => {
  it('those whose period meets the day in Paris: a period ending at midnight is not on the day after; one bound alone lasts 30 minutes', async () => {
    await deliveries([
      // Thursday 23:00 – Friday 01:00 in Paris: on Friday.
      ['nuit', '2026-12-10T22:00:00.000Z', '2026-12-11T00:00:00.000Z'],
      // Ends at midnight Thursday-Friday in Paris (23:00 UTC): Thursday only.
      ['minuit', '2026-12-10T20:00:00.000Z', '2026-12-10T23:00:00.000Z'],
      // Friday 23:59 in Paris, from it: on Friday (and Saturday for its 30 minutes).
      ['soir', '2026-12-11T22:59:00.000Z', null],
      // Up to Saturday 00:15 in Paris: from Friday 23:45, on Friday too.
      ['samedi', null, '2026-12-11T23:15:00.000Z'],
      // Up to Saturday 00:45 in Paris: from 00:15, Saturday only.
      ['tard', null, '2026-12-11T23:45:00.000Z'],
      // Thursday 23:40 in Paris, from it: until 00:10 on Friday.
      ['veille', '2026-12-10T22:40:00.000Z', null],
      // Thursday 23:20, from it: until 23:50, Thursday only.
      ['avant', '2026-12-10T22:20:00.000Z', null],
      ['sans période', null, null],
    ]);
    expect(await found()).toEqual(['nuit', 'samedi', 'soir', 'veille']);
    expect(await found({ from: '2026-12-10', to: '2026-12-10' })).toEqual(['avant', 'minuit', 'nuit', 'veille']);
  });

  it('around a change of time: the days of 29 March (23 hours) and 25 October (25 hours) are those of Paris', async () => {
    await deliveries([
      // 29 March: 23:00 – 23:59 in Paris (summer time, UTC+2).
      ['mars soir', '2026-03-29T21:00:00.000Z', '2026-03-29T21:59:00.000Z'],
      // 30 March, 00:00 – 01:00 in Paris: the day after.
      ['mars lendemain', '2026-03-29T22:00:00.000Z', '2026-03-29T23:00:00.000Z'],
      // 28 March, 23:30 up to midnight in Paris (winter time, UTC+1): the day before.
      ['mars veille', '2026-03-28T22:30:00.000Z', '2026-03-28T23:00:00.000Z'],
      // 25 October: 23:30 – 23:50 in Paris (winter time again, UTC+1).
      ['octobre soir', '2026-10-25T22:30:00.000Z', '2026-10-25T22:50:00.000Z'],
      // 26 October, 00:00 – 00:30 in Paris: the day after.
      ['octobre lendemain', '2026-10-25T23:00:00.000Z', '2026-10-25T23:30:00.000Z'],
      // 24 October, 23:30 up to midnight in Paris (summer time, UTC+2): the day before.
      ['octobre veille', '2026-10-24T21:30:00.000Z', '2026-10-24T22:00:00.000Z'],
    ]);
    expect(await found({ from: '2026-03-29', to: '2026-03-29' })).toEqual(['mars soir']);
    expect(await found({ from: '2026-10-25', to: '2026-10-25' })).toEqual(['octobre soir']);
  });

  it('with late, those not received whose period ended before now; with receivedInPeriod, those received during the days', async () => {
    await inWorkspace(async () => {
      const order = await createOrder(null, ORDER);
      await createDelivery(order.id, { ...DELIVERY, label: 'en retard', windowTo: '2026-12-01T10:00:00.000Z' });
      const received = await createDelivery(order.id, { ...DELIVERY, label: 'reçue', windowTo: '2026-12-02T10:00:00.000Z' });
      await setDeliveryReceived(received.id, true);
    });
    expect(await found()).toEqual([]);
    expect(await found({ late: true })).toEqual(['en retard']);
    // Received now (the 11th): that day only.
    expect(await found({ receivedInPeriod: true })).toEqual(['reçue']);
    expect(await found({ receivedInPeriod: true, from: '2026-12-12', to: '2026-12-12' })).toEqual([]);
  });

  it('not those of an archived order, nor of an order of an archived list, unless asked', async () => {
    const own = await deliveries([['seule', '2026-12-11T10:00:00.000Z', '2026-12-11T11:00:00.000Z']]);
    const shoppingListId = await inWorkspace(async () => {
      const list = await createShoppingList({ label: 'Courses', taskIds: [], missing: false });
      const order = await createOrder(list.id, ORDER);
      await createDelivery(order.id, { ...DELIVERY, label: 'de liste', windowFrom: '2026-12-11T10:00:00.000Z', windowTo: '2026-12-11T11:00:00.000Z' });
      return list.id;
    });
    expect(await found()).toEqual(['de liste', 'seule']);
    await inWorkspace(() => setArchived('SHOPPING_ORDER', [own], true));
    expect(await found()).toEqual(['de liste']);
    await inWorkspace(() => setArchived('SHOPPING_LIST', [shoppingListId], true));
    expect(await found()).toEqual([]);
    expect(await found({ includeArchived: true })).toEqual(['de liste', 'seule']);
  });
});

describe('lots bientôt périmés', () => {
  // Only the lots of a perishable product have a date.
  it('those up to 3 days after today (today and the expired included), with a quantity, of a product not archived, by date', async () => {
    const archived = await inWorkspace(async () => {
      const add = async (label: string, expiresAt: string, quantity = 1) => {
        const product = await prisma.shoppingProduct.create({ data: { label, stockTracked: true, perishable: true } });
        await addToStock({ productId: product.id, locationId: null, quantity, expiresAt });
        return product.id;
      };
      await add('lait', '2026-12-14');
      await add('crème', '2026-12-09');
      await add('œufs', '2026-12-11');
      await add('beurre', '2026-12-15');
      await add('vide', '2026-12-10', 0);
      return add('ancien', '2026-12-01');
    });
    await inWorkspace(() => prisma.shoppingProduct.update({ where: { id: archived }, data: { archivedAt: new Date() } }));
    const lots = await inWorkspace(() => prisma.stockLot.findMany({ where: expiringLotsWhere(3, '2026-12-11'), orderBy: LOTS_ORDER, select: { product: { select: { label: true } } } }));
    expect(lots.map((lot) => lot.product.label)).toEqual(['crème', 'œufs', 'lait']);
    // Today only: below 0, cut to 0.
    expect((await inWorkspace(() => prisma.stockLot.findMany({ where: expiringLotsWhere(-5, '2026-12-11'), select: { id: true } }))).length).toBe(2);
  });

  it('at most a year ahead: a larger number of days is cut to 365', async () => {
    await inWorkspace(async () => {
      for (const [label, expiresAt] of [['dans un an', '2027-12-11'], ['après un an', '2027-12-12']]) {
        const product = await prisma.shoppingProduct.create({ data: { label, stockTracked: true, perishable: true } });
        await addToStock({ productId: product.id, locationId: null, quantity: 1, expiresAt });
      }
    });
    const lots = await inWorkspace(() => prisma.stockLot.findMany({ where: expiringLotsWhere(10_000, '2026-12-11'), select: { product: { select: { label: true } } } }));
    expect(lots.map((lot) => lot.product.label)).toEqual(['dans un an']);
  });
});
