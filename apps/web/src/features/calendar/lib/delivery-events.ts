import type { EventInput } from '@fullcalendar/core';
import { DELIVERY_ONE_BOUND_MINUTES, taggedKey } from '@ordo/shared';
import { parisParts } from '../../../lib/dates';
import type { ExpectedDelivery } from '../../shopping/api/orders';
import { deliveryOrderTitle, deliveryStateBadge } from '../../shopping/lib/delivery-format';

/**
 * Instants a delivery is drawn between: its period; one bound alone, `DELIVERY_ONE_BOUND_MINUTES` from it, or up to it; none without
 * period.
 * @param {Pick<ExpectedDelivery, 'windowFrom' | 'windowTo'>} delivery Delivery.
 * @returns {{ start: Date, end: Date } | null} Start and end.
 */
export function deliveryInterval({ windowFrom, windowTo }: Pick<ExpectedDelivery, 'windowFrom' | 'windowTo'>): { start: Date; end: Date } | null {
  const bound = DELIVERY_ONE_BOUND_MINUTES * 60_000;
  const from = windowFrom ? new Date(windowFrom) : null;
  const to = windowTo ? new Date(windowTo) : null;
  if (from && to) return { start: from, end: to };
  if (from) return { start: from, end: new Date(from.getTime() + bound) };
  return to ? { start: new Date(to.getTime() - bound), end: to } : null;
}

/**
 * Whether an interval is on some days (in Paris): its start on or before the last one, its end after midnight of the
 * first one (an interval ending at midnight is not on the day after).
 * @param {{ start: Date, end: Date }} interval Instants drawn.
 * @param {{ from: string, to: string }} range Days (YYYY-MM-DD, the last one included).
 * @returns {boolean} On the days.
 */
function onDays({ start, end }: { start: Date; end: Date }, range: { from: string; to: string }): boolean {
  const last = parisParts(new Date(end.getTime() - 1)).date;
  return parisParts(start).date <= range.to && (end.getTime() === start.getTime() ? parisParts(start).date : last) >= range.from;
}

/**
 * Deliveries and pickups of the orders in a period, as events of FullCalendar: at their hours, between the instants of
 * `deliveryInterval` (over several days when it lasts so), titled by their name and their order (« Drive · Commande
 * Leclerc n° 4521 »), outlined in the colour of their state read at `now` (to come or to pick up blue, late orange,
 * received green), struck through once received, faded once their order is archived (read only), not movable; a
 * delivery without period, or out of the days shown (read in Paris), is left out. `kind: 'delivery'` opens its read
 * preview.
 * @param {readonly ExpectedDelivery[]} deliveries Deliveries, with their order.
 * @param {{ from: string, to: string }} range Days shown (YYYY-MM-DD, the last one included).
 * @param {number} now Now (ms): the state of each.
 * @param {{ closed: string, archived: string }} classes Classes of an item struck through, of one archived.
 * @returns {EventInput[]} Events.
 */
export function deliveryEvents(deliveries: readonly ExpectedDelivery[], range: { from: string; to: string }, now: number, classes: { closed: string; archived: string }): EventInput[] {
  return deliveries.flatMap((delivery): EventInput[] => {
    const interval = deliveryInterval(delivery);
    if (!interval || !onDays(interval, range)) return [];
    const state = deliveryStateBadge(delivery, now);
    return [
      {
        id: taggedKey('delivery', delivery.id),
        title: deliveryOrderTitle(delivery),
        start: interval.start,
        end: interval.end,
        allDay: false,
        editable: false,
        backgroundColor: 'transparent',
        borderColor: `var(--mantine-color-${state.color}-6)`,
        textColor: 'var(--mantine-color-text)',
        classNames: [...(delivery.receivedAt ? [classes.closed] : []), ...(delivery.archived ? [classes.archived] : [])],
        extendedProps: { kind: 'delivery', delivery },
      },
    ];
  });
}
