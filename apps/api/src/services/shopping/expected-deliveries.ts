import { addDays, DELIVERY_ONE_BOUND_MINUTES, parisInstant } from '@ordo/shared';
import type { Prisma } from '../../generated/prisma/client';
import { NOT_DRAFT } from '../core/drafts';

// Deliveries of the orders the agenda and « Ma journée » show, read by period as the events and the routines are.

/** What a reading of the deliveries of a period takes. */
export interface ExpectedDeliveriesQuery {
  /** First and last days (YYYY-MM-DD, in Paris, the last one included). */
  from: string;
  to: string;
  /** The deliveries of archived orders (by themselves or by their list) too (« Afficher les archivés »). */
  includeArchived: boolean;
  /** The deliveries received during the period too, whatever their period (« Ma journée »: on the day of their reception). */
  receivedInPeriod: boolean;
}

/** Orders not archived: neither by themselves (an order without list), nor by their list. */
export const UNARCHIVED_ORDER: Prisma.ShoppingOrderWhereInput = { archivedAt: null, OR: [{ shoppingListId: null }, { shoppingList: { archivedAt: null } }] };

/** Orders of no list that is a draft (a draft counts nowhere): without list, or of an active list. */
const NOT_OF_A_DRAFT: Prisma.ShoppingOrderWhereInput = { OR: [{ shoppingListId: null }, { shoppingList: NOT_DRAFT }] };

/**
 * Filter of the deliveries of a period, in the database:
 * - those whose period, as the agenda draws it, meets the days (from midnight of the first one to midnight after the
 *   last one, in Paris): both bounds, the start before the end of the days and the end after their start (a period
 *   ending at midnight is not on the day after); the start alone, 30 minutes from it; the end alone, 30 minutes up to
 *   it; without period, never;
 * - with `receivedInPeriod`, those received during the days;
 * - of the orders not archived (`UNARCHIVED_ORDER`), unless `includeArchived`; never of a list that is a draft.
 * @param {ExpectedDeliveriesQuery} query Days and options.
 * @returns {Prisma.ShoppingDeliveryWhereInput} Filter.
 */
export function expectedDeliveriesWhere({ from, to, includeArchived, receivedInPeriod }: ExpectedDeliveriesQuery): Prisma.ShoppingDeliveryWhereInput {
  const start = parisInstant(from);
  const end = parisInstant(addDays(to, 1));
  const bound = DELIVERY_ONE_BOUND_MINUTES * 60_000;
  const met: Prisma.ShoppingDeliveryWhereInput[] = [
    { windowFrom: { lt: end }, windowTo: { gt: start } },
    { windowTo: null, windowFrom: { lt: end, gt: new Date(start.getTime() - bound) } },
    { windowFrom: null, windowTo: { lt: new Date(end.getTime() + bound), gt: start } },
  ];
  return {
    OR: [...met, ...(receivedInPeriod ? [{ receivedAt: { gte: start, lt: end } }] : [])],
    order: includeArchived ? NOT_OF_A_DRAFT : { AND: [UNARCHIVED_ORDER, NOT_OF_A_DRAFT] },
  };
}
