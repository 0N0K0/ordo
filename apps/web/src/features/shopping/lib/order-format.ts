import type { ShoppingOrder } from '../api';
import { shoppingTotal } from './export';

/**
 * Puts items into a group (a delivery, an order) or out of any: each group whose items change (the one they join, those
 * they leave) is saved with its items, the others left as they are.
 * @param {readonly G[]} groups Groups.
 * @param {(group: G) => readonly { id: string }[]} members Items of a group now.
 * @param {readonly { id: string }[]} moved Items moved.
 * @param {string | null} groupId Group they join (none: out of any).
 * @param {(group: G, itemIds: string[]) => void} save Saves the items of a group.
 * @returns {void}
 */
export function regrouped<G extends { id: string }>(groups: readonly G[], members: (group: G) => readonly { id: string }[], moved: readonly { id: string }[], groupId: string | null, save: (group: G, itemIds: string[]) => void): void {
  const ids = new Set(moved.map((item) => item.id));
  for (const group of groups) {
    const own = members(group).map((item) => item.id);
    const next = group.id === groupId ? [...new Set([...own, ...ids])] : own.filter((id) => !ids.has(id));
    if (next.length !== own.length || next.some((id) => !own.includes(id))) save(group, next);
  }
}

/** Words of the amount of an order whose entry pays more than it. */
export const SHARED_AMOUNT = 'partagé';

/**
 * Amount of an order: that of the treasury entry paying it alone (spent: positive); none while it is not paid, nor when
 * its entry pays another order too (`entryShared`): never counted twice.
 * @param {ShoppingOrder} order Order.
 * @returns {number | null} Amount.
 */
export const orderAmount = (order: ShoppingOrder): number | null => (order.entry && !order.entryShared ? Math.abs(order.entry.amount) : null);

/**
 * Estimated cost of the items of an order (`shoppingTotal`: their quantity times their price).
 * @param {ShoppingOrder} order Order.
 * @returns {number} Cost.
 */
export const orderEstimate = (order: ShoppingOrder): number => shoppingTotal(order.items);

/**
 * Lists paid: those one of whose orders is attached to a treasury entry.
 * @param {readonly ShoppingOrder[] | undefined} orders Orders.
 * @returns {ReadonlySet<string>} Ids of the lists.
 */
export const paidListIds = (orders: readonly ShoppingOrder[] | undefined): ReadonlySet<string> => new Set((orders ?? []).flatMap((order) => (order.entryId && order.listId ? [order.listId] : [])));
