import { addDays, DELIVERY_ONE_BOUND_MINUTES, parisInstant } from '@ordo/shared';
import type { Prisma } from '../../generated/prisma/client';

// Deliveries of the orders the agenda and « Ma journée » show, read by period as the events and the routines are.

/** What a reading of the deliveries of a period takes. */
export interface ExpectedDeliveriesQuery {
  /** First and last days (YYYY-MM-DD, in Paris, the last one included). */
  from: string;
  to: string;
  /** The deliveries of archived orders (by themselves or by their list) too (« Afficher les archivés »). */
  includeArchived: boolean;
  /** The deliveries not received whose period ended before now too (« Ma journée » today: late). */
  late: boolean;
  /** The deliveries received during the period too, whatever their period (« Ma journée »: on the day of their reception). */
  receivedInPeriod: boolean;
  /** Now (the late ones). */
  now: Date;
}

/** Orders not archived: neither by themselves (an order without list), nor by their list. */
export const UNARCHIVED_ORDER: Prisma.ShoppingOrderWhereInput = { archivedAt: null, OR: [{ shoppingListId: null }, { shoppingList: { archivedAt: null } }] };

/**
 * Filter of the deliveries of a period, in the database:
 * - those whose period, as the agenda draws it, meets the days (from midnight of the first one to midnight after the
 *   last one, in Paris): both bounds, the start before the end of the days and the end after their start (a period
 *   ending at midnight is not on the day after); the start alone, 30 minutes from it; the end alone, 30 minutes up to
 *   it; without period, never;
 * - with `late`, those not received whose period ended before now;
 * - with `receivedInPeriod`, those received during the days;
 * - of the orders not archived (`UNARCHIVED_ORDER`), unless `includeArchived`.
 * @param {ExpectedDeliveriesQuery} query Days and options.
 * @returns {Prisma.ShoppingDeliveryWhereInput} Filter.
 */
export function expectedDeliveriesWhere({ from, to, includeArchived, late, receivedInPeriod, now }: ExpectedDeliveriesQuery): Prisma.ShoppingDeliveryWhereInput {
  const start = parisInstant(from);
  const end = parisInstant(addDays(to, 1));
  const bound = DELIVERY_ONE_BOUND_MINUTES * 60_000;
  const met: Prisma.ShoppingDeliveryWhereInput[] = [
    { windowFrom: { lt: end }, windowTo: { gt: start } },
    { windowTo: null, windowFrom: { lt: end, gt: new Date(start.getTime() - bound) } },
    { windowFrom: null, windowTo: { lt: new Date(end.getTime() + bound), gt: start } },
  ];
  return {
    OR: [...met, ...(late ? [{ receivedAt: null, windowTo: { lt: now } }] : []), ...(receivedInPeriod ? [{ receivedAt: { gte: start, lt: end } }] : [])],
    ...(!includeArchived && { order: UNARCHIVED_ORDER }),
  };
}
