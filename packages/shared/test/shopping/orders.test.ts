import { describe, expect, it } from 'vitest';
import { deliveryDay, deliveryDays, deliveryState, shoppingListPayment, type PaymentItem, returnedInFull, shoppingDeliverySchema, shoppingOrderLabel, shoppingOrderSchema } from '../../src/shopping/orders';

/** A delivery with its required fields only. */
const DELIVERY = { label: null, trackingUrl: null, pickup: false, windowFrom: null, windowTo: null, address: null, lat: null, lon: null, itemIds: [] };

/** Now, for the states: 12 December 2026, 12:00 in Paris. */
const NOW = Date.parse('2026-12-12T11:00:00.000Z');

describe('état d’une livraison', () => {
  it('a parcel received: « Livrée », on its day; a pickup: « Retirée »', () => {
    expect(deliveryState({ pickup: false, windowFrom: null, windowTo: '2026-12-10T18:00:00.000Z', receivedAt: '2026-12-11T09:00:00.000Z' }, NOW)).toEqual({ kind: 'DELIVERED', at: '2026-12-11T09:00:00.000Z' });
    expect(deliveryState({ pickup: true, windowFrom: null, windowTo: null, receivedAt: new Date('2026-12-11T09:00:00.000Z') }, NOW).kind).toBe('PICKED_UP');
  });

  it('not received once its period is over: « En retard », a pickup too', () => {
    expect(deliveryState({ pickup: false, windowFrom: null, windowTo: '2026-12-12T10:59:00.000Z', receivedAt: null }, NOW)).toEqual({ kind: 'LATE', at: '2026-12-12T10:59:00.000Z' });
    expect(deliveryState({ pickup: true, windowFrom: null, windowTo: '2026-12-11T18:00:00.000Z', receivedAt: null }, NOW).kind).toBe('LATE');
  });

  it('still in its period, or without one: « À venir » from its start, « À retirer » until its end', () => {
    expect(deliveryState({ pickup: false, windowFrom: '2026-12-12T16:00:00.000Z', windowTo: '2026-12-12T18:00:00.000Z', receivedAt: null }, NOW)).toEqual({ kind: 'UPCOMING', at: '2026-12-12T16:00:00.000Z' });
    expect(deliveryState({ pickup: true, windowFrom: null, windowTo: '2026-12-12T18:00:00.000Z', receivedAt: null }, NOW)).toEqual({ kind: 'TO_PICK_UP', at: '2026-12-12T18:00:00.000Z' });
    expect(deliveryState({ pickup: false, windowFrom: null, windowTo: null, receivedAt: null }, NOW)).toEqual({ kind: 'UPCOMING', at: null });
  });
});

describe('livraison', () => {
  it('takes instants with their zone, written back in UTC, the end after the start', () => {
    expect(shoppingDeliverySchema.parse({ ...DELIVERY, windowFrom: '2026-12-12T17:00:00+01:00' }).windowFrom).toBe('2026-12-12T16:00:00.000Z');
    expect(shoppingDeliverySchema.safeParse({ ...DELIVERY, windowFrom: '2026-12-12T17:00:00.000Z', windowTo: '2026-12-12T16:00:00.000Z' }).error?.issues[0]?.message).toBe('La fin doit suivre le début.');
    expect(shoppingDeliverySchema.safeParse({ ...DELIVERY, windowFrom: '2026-12-12' }).success).toBe(false);
  });
});

describe('commande', () => {
  it('requires its day; an empty link or number is none', () => {
    expect(shoppingOrderSchema.parse({ storeId: null, date: '2026-12-12', number: '', url: '', itemIds: [] })).toMatchObject({ number: null, url: null });
    expect(shoppingOrderSchema.safeParse({ storeId: null, date: '', number: null, url: null, itemIds: [] }).success).toBe(false);
    expect(shoppingOrderSchema.safeParse({ storeId: null, date: '2026-12-12', number: null, url: 'ftp://site', itemIds: [] }).error?.issues[0]?.message).toBe('Lien invalide (http ou https).');
  });

  it('is named by its store and number, else by its list, else by its day', () => {
    expect(shoppingOrderLabel({ store: 'Drive Leclerc', number: '4521', shoppingList: 'Courses' })).toBe('Commande Drive Leclerc n° 4521');
    expect(shoppingOrderLabel({ number: '4521' })).toBe('Commande n° 4521');
    expect(shoppingOrderLabel({ shoppingList: 'Courses', date: '2026-12-12' })).toBe('Commande « Courses »');
    expect(shoppingOrderLabel({ date: '2026-12-12' })).toBe('Commande du 12 déc. 2026');
    expect(shoppingOrderLabel({ date: new Date('2026-12-12T00:00:00Z') })).toBe('Commande du 12 déc. 2026');
    expect(shoppingOrderLabel({})).toBe('Commande');
  });

});

describe('paiement d’une liste', () => {
  /**
   * An item of a list: bought or not, in an order or not.
   * @param {Partial<PaymentItem>} fields Fields that differ.
   * @returns {PaymentItem} Item.
   */
  const item = (fields: Partial<PaymentItem> = {}): PaymentItem => ({ orderId: null, bought: false, optional: false, nothingToBuy: false, returnedInFull: false, ...fields });
  const none = { listPaid: false, paidOrderIds: new Set<string>() };

  it('« Payée » when each item that counts has a payer: bought in the store with the list paid, or in an order paid', () => {
    expect(shoppingListPayment([item({ bought: true }), item({ orderId: 'drive' })], { listPaid: true, paidOrderIds: new Set(['drive']) })).toBe('PAID');
  });

  it('« Partiellement payée » when some have; nothing when none has', () => {
    // Paid in the store, but the jam is not bought yet: the list pays only what was bought.
    expect(shoppingListPayment([item({ bought: true }), item()], { listPaid: true, paidOrderIds: new Set() })).toBe('PARTIAL');
    expect(shoppingListPayment([item({ bought: true }), item({ orderId: 'drive' })], { listPaid: true, paidOrderIds: new Set() })).toBe('PARTIAL');
    expect(shoppingListPayment([item({ bought: true })], none)).toBeNull();
  });

  it('left out: nothing to buy (covered by the stock, or nothing wanted), optional not bought, returned in full; nothing left: paid when a payer is attached', () => {
    expect(shoppingListPayment([item({ bought: true }), item({ nothingToBuy: true }), item({ optional: true }), item({ bought: true, returnedInFull: true })], { listPaid: true, paidOrderIds: new Set() })).toBe('PAID');
    expect(shoppingListPayment([item({ nothingToBuy: true })], none)).toBeNull();
    expect(shoppingListPayment([], { listPaid: false, paidOrderIds: new Set(['drive']) })).toBe('PAID');
  });

  it('returned in full: without quantity, or at least what was bought', () => {
    expect(returnedInFull({ returnedAt: '2026-12-12', returnedQuantity: null, quantity: 3 })).toBe(true);
    expect(returnedInFull({ returnedAt: '2026-12-12', returnedQuantity: 2, quantity: 3 })).toBe(false);
    expect(returnedInFull({ returnedAt: '2026-12-12', returnedQuantity: 1, quantity: null })).toBe(true);
    expect(returnedInFull({ returnedAt: null, returnedQuantity: null, quantity: 3 })).toBe(false);
  });
});

describe('jours d’une livraison (agenda, « Ma journée »)', () => {
  /** Now: 12 December 2026, 12:00 in Paris. */
  const now = new Date(NOW);

  it('its period read in Paris: « 17:00 – 19:00 » on its day, whatever the zone it was written in', () => {
    const delivery = { windowFrom: '2026-12-12T16:00:00.000Z', windowTo: '2026-12-12T18:00:00.000Z', receivedAt: null };
    expect(deliveryDays(delivery)).toEqual({ startDate: '2026-12-12', endDate: '2026-12-12', time: { start: '17:00', end: '19:00' } });
    expect(deliveryDay(delivery, '2026-12-12', now)).toEqual({ startDate: '2026-12-12', endDate: '2026-12-12', time: { start: '17:00', end: '19:00' } });
    expect(deliveryDay(delivery, '2026-12-13', now)).toBeNull();
  });

  it('late at night in UTC is the next day in Paris; a change of time (summer, winter) keeps the hours of Paris', () => {
    // 23:30 UTC on 11 December is 00:30 on the 12th in Paris (winter, UTC+1).
    expect(deliveryDays({ windowFrom: '2026-12-11T23:30:00.000Z', windowTo: null, receivedAt: null })).toEqual({ startDate: '2026-12-12', endDate: '2026-12-12', time: { start: '00:30', end: null } });
    // From Saturday 24 to Monday 26 October 2026 (back to winter time on the 25th): 17:00 and 09:00 in Paris.
    expect(deliveryDays({ windowFrom: '2026-10-24T15:00:00.000Z', windowTo: '2026-10-26T08:00:00.000Z', receivedAt: null })).toEqual({ startDate: '2026-10-24', endDate: '2026-10-26', time: { start: '17:00', end: '09:00' } });
    // Summer time on 29 March 2026: 01:30 UTC is 03:30 in Paris.
    expect(deliveryDays({ windowFrom: null, windowTo: '2026-03-29T01:30:00.000Z', receivedAt: null })).toEqual({ startDate: '2026-03-29', endDate: '2026-03-29', time: { start: null, end: '03:30' } });
  });

  it('a period over several days is on each of its days; none without period', () => {
    const delivery = { windowFrom: '2026-12-13T07:00:00.000Z', windowTo: '2026-12-15T22:59:00.000Z', receivedAt: null };
    for (const day of ['2026-12-13', '2026-12-14', '2026-12-15']) expect(deliveryDay(delivery, day, now)?.startDate).toBe('2026-12-13');
    expect(deliveryDay(delivery, '2026-12-16', now)).toBeNull();
    expect(deliveryDay({ windowFrom: null, windowTo: null, receivedAt: null }, '2026-12-12', now)).toBeNull();
  });

  it('received: on the day it was received only, done at that time, whatever its period', () => {
    const delivery = { windowFrom: '2026-12-10T08:00:00.000Z', windowTo: '2026-12-14T18:00:00.000Z', receivedAt: '2026-12-11T23:15:00.000Z' };
    expect(deliveryDay(delivery, '2026-12-12', now)).toEqual({ done: true, doneAt: '00:15' });
    expect(deliveryDay(delivery, '2026-12-11', now)).toBeNull();
    expect(deliveryDay(delivery, '2026-12-14', now)).toBeNull();
  });

  it('not received after its period: late today at its hours when its period is on today, not shown once it ended a day before; on the days of its period before', () => {
    const delivery = { windowFrom: '2026-12-10T08:00:00.000Z', windowTo: '2026-12-11T18:00:00.000Z', receivedAt: null };
    expect(deliveryDay(delivery, '2026-12-12', now)).toBeNull();
    expect(deliveryDay(delivery, '2026-12-11', now)?.time).toEqual({ start: '09:00', end: '19:00' });
    expect(deliveryDay(delivery, '2026-12-13', now)).toBeNull();
    // Its period ends today, before now: late, still at its time (it cannot be fetched later); ending later today: at its time.
    expect(deliveryDay({ windowFrom: null, windowTo: '2026-12-12T10:59:00.000Z', receivedAt: null }, '2026-12-12', now)).toEqual({
      late: true,
      startDate: '2026-12-12',
      endDate: '2026-12-12',
      time: { start: null, end: '11:59' },
    });
    expect(deliveryDay({ windowFrom: null, windowTo: '2026-12-12T11:00:00.000Z', receivedAt: null }, '2026-12-12', now)?.late).toBeUndefined();
  });
});
