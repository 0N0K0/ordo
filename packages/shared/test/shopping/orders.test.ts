import { describe, expect, it } from 'vitest';
import { deliveryState, listPayment, type PaymentItem, returnedInFull, shoppingDeliverySchema, shoppingOrderLabel, shoppingOrderSchema } from '../../src/shopping/orders';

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
    expect(shoppingOrderLabel({ store: 'Drive Leclerc', number: '4521', list: 'Courses' })).toBe('Commande Drive Leclerc n° 4521');
    expect(shoppingOrderLabel({ number: '4521' })).toBe('Commande n° 4521');
    expect(shoppingOrderLabel({ list: 'Courses', date: '2026-12-12' })).toBe('Commande « Courses »');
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
    expect(listPayment([item({ bought: true }), item({ orderId: 'drive' })], { listPaid: true, paidOrderIds: new Set(['drive']) })).toBe('PAID');
  });

  it('« Partiellement payée » when some have; nothing when none has', () => {
    // Paid in the store, but the jam is not bought yet: the list pays only what was bought.
    expect(listPayment([item({ bought: true }), item()], { listPaid: true, paidOrderIds: new Set() })).toBe('PARTIAL');
    expect(listPayment([item({ bought: true }), item({ orderId: 'drive' })], { listPaid: true, paidOrderIds: new Set() })).toBe('PARTIAL');
    expect(listPayment([item({ bought: true })], none)).toBeNull();
  });

  it('left out: nothing to buy (covered by the stock, or nothing wanted), optional not bought, returned in full; nothing left: paid when a payer is attached', () => {
    expect(listPayment([item({ bought: true }), item({ nothingToBuy: true }), item({ optional: true }), item({ bought: true, returnedInFull: true })], { listPaid: true, paidOrderIds: new Set() })).toBe('PAID');
    expect(listPayment([item({ nothingToBuy: true })], none)).toBeNull();
    expect(listPayment([], { listPaid: false, paidOrderIds: new Set(['drive']) })).toBe('PAID');
  });

  it('returned in full: without quantity, or at least what was bought', () => {
    expect(returnedInFull({ returnedAt: '2026-12-12', returnedQuantity: null, quantity: 3 })).toBe(true);
    expect(returnedInFull({ returnedAt: '2026-12-12', returnedQuantity: 2, quantity: 3 })).toBe(false);
    expect(returnedInFull({ returnedAt: '2026-12-12', returnedQuantity: 1, quantity: null })).toBe(true);
    expect(returnedInFull({ returnedAt: null, returnedQuantity: null, quantity: 3 })).toBe(false);
  });
});
