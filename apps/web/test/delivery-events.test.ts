import { describe, expect, it } from 'vitest';
import { deliveryEvents, deliveryInterval } from '../src/features/calendar/lib/delivery-events';
import type { ExpectedDelivery } from '../src/features/shopping/api/orders';
import { nextDeliveryChange } from '../src/features/shopping/hooks/use-delivery-now';

/** Now: 12 December 2026, 12:00 in Paris. */
const NOW = Date.parse('2026-12-12T11:00:00.000Z');

/** Classes of the agenda. */
const CLASSES = { closed: 'closed', archived: 'archived' };

/** The week of the 14th to the 20th of December. */
const WEEK = { from: '2026-12-14', to: '2026-12-20' };

/**
 * A delivery of an order, with its period and its reception.
 * @param {string} id Delivery.
 * @param {Partial<ExpectedDelivery>} fields Its fields.
 * @returns {ExpectedDelivery} Delivery with its order.
 */
const expected = (id: string, fields: Partial<ExpectedDelivery>): ExpectedDelivery =>
  ({
    id,
    orderId: 'o',
    label: null,
    trackingUrl: null,
    pickup: true,
    windowFrom: null,
    windowTo: null,
    address: null,
    lat: null,
    lon: null,
    receivedAt: null,
    position: 0,
    archived: false,
    order: { id: 'o', label: 'Commande Drive', url: null },
    items: [],
    ...fields,
  }) as ExpectedDelivery;

/**
 * Ids of the deliveries drawn in the week.
 * @param {ExpectedDelivery[]} deliveries Deliveries.
 * @returns {string[]} Ids.
 */
const inWeek = (deliveries: ExpectedDelivery[]): string[] => deliveryEvents(deliveries, WEEK, NOW, CLASSES).map((event) => (event.extendedProps as { delivery: ExpectedDelivery }).delivery.id);

describe('livraisons dans l’agenda', () => {
  it('at the hours of their period, titled by their name and their order, in the colour of their state', () => {
    const [event] = deliveryEvents([expected('d', { label: 'Drive', windowFrom: '2026-12-12T16:00:00.000Z', windowTo: '2026-12-12T18:00:00.000Z' })], { from: '2026-12-07', to: '2026-12-13' }, NOW, CLASSES);
    expect(event).toMatchObject({ title: 'Drive · Commande Drive', allDay: false, editable: false, borderColor: 'var(--mantine-color-blue-6)', classNames: [], extendedProps: { kind: 'delivery' } });
    expect((event.start as Date).toISOString()).toBe('2026-12-12T16:00:00.000Z');
    expect((event.end as Date).toISOString()).toBe('2026-12-12T18:00:00.000Z');
  });

  it('one bound alone: 30 minutes from it, or up to it; late in orange; received struck through in green; archived faded', () => {
    expect(deliveryInterval({ windowFrom: null, windowTo: '2026-12-11T18:00:00.000Z' })?.start.toISOString()).toBe('2026-12-11T17:30:00.000Z');
    expect(deliveryInterval({ windowFrom: '2026-12-12T08:00:00.000Z', windowTo: null })?.end.toISOString()).toBe('2026-12-12T08:30:00.000Z');
    expect(deliveryInterval({ windowFrom: null, windowTo: null })).toBeNull();
    const [late, received] = deliveryEvents(
      [expected('late', { pickup: false, windowTo: '2026-12-11T18:00:00.000Z', archived: true }), expected('done', { windowFrom: '2026-12-12T08:00:00.000Z', receivedAt: '2026-12-12T09:00:00.000Z' })],
      { from: '2026-12-07', to: '2026-12-13' },
      NOW,
      CLASSES,
    );
    expect(late).toMatchObject({ title: 'Livraison · Commande Drive', borderColor: 'var(--mantine-color-orange-6)', classNames: ['archived'] });
    expect(received).toMatchObject({ title: 'Retrait · Commande Drive', borderColor: 'var(--mantine-color-green-6)', classNames: ['closed'] });
  });

  it('on the days of its start and end instants read in Paris: an end at midnight is not on the day after', () => {
    expect(
      inWeek([
        // Sunday 13, 23:30 to Monday 14, 01:00 in Paris: on the Monday.
        expected('night', { windowFrom: '2026-12-13T22:30:00.000Z', windowTo: '2026-12-14T00:00:00.000Z' }),
        // Sunday 13, 22:00 up to midnight in Paris: the week before.
        expected('midnight', { windowFrom: '2026-12-13T21:00:00.000Z', windowTo: '2026-12-13T23:00:00.000Z' }),
        // Up to Monday 14, 00:15: from Sunday 23:45, on the Monday too.
        expected('early', { windowTo: '2026-12-13T23:15:00.000Z' }),
        // From Sunday 23:40: until 00:10 on the Monday.
        expected('late-sunday', { windowFrom: '2026-12-13T22:40:00.000Z' }),
        // Sunday 23:00 up to 23:30: the week before.
        expected('sunday', { windowTo: '2026-12-13T22:30:00.000Z' }),
        // Sunday 20 at 23:50 in Paris: the last day shown; Monday 21 at 00:10, from Sunday 23:40: shown too.
        expected('last', { windowFrom: '2026-12-20T22:50:00.000Z' }),
        expected('after', { windowTo: '2026-12-20T23:10:00.000Z' }),
        // Monday 21 at 00:30: after.
        expected('next', { windowTo: '2026-12-20T23:30:00.000Z', windowFrom: '2026-12-20T23:00:00.000Z' }),
        expected('none', {}),
      ]),
    ).toEqual(['night', 'early', 'late-sunday', 'last', 'after']);
  });
});

describe('état des livraisons relu à la fin d’une période', () => {
  it('the next end of the period of a delivery not received still to come; none without', () => {
    expect(
      nextDeliveryChange(
        [
          { windowTo: '2026-12-12T18:00:00.000Z', receivedAt: null },
          { windowTo: '2026-12-12T13:00:00.000Z', receivedAt: null },
          { windowTo: '2026-12-12T12:00:00.000Z', receivedAt: '2026-12-12T10:00:00.000Z' },
          { windowTo: '2026-12-12T10:00:00.000Z', receivedAt: null },
          { windowTo: null, receivedAt: null },
        ],
        NOW,
      ),
    ).toBe(Date.parse('2026-12-12T13:00:00.000Z'));
    expect(nextDeliveryChange([{ windowTo: '2026-12-12T10:00:00.000Z', receivedAt: null }], NOW)).toBeNull();
  });
});
