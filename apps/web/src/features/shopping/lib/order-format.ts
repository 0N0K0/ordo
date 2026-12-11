import type { ShoppingOrder } from '../api';
import type { DataColumn } from '../../../components/data-table/table/data-table';
import * as fmt from '../../../lib/format';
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

/**
 * Whether an order is archived: by itself (an order without list), or by its list (an order of a list follows it);
 * read only then (its page, its deliveries). The server reads it the same way for the deliveries of the agenda and of
 * « Ma journée » (`archived` of a delivery).
 * @param {Pick<ShoppingOrder, 'archived' | 'shoppingListId'>} order Order.
 * @param {readonly { id: string, archived: boolean }[] | undefined} lists Shopping lists (none loaded: its list not read).
 * @returns {boolean} Archived.
 */
export const orderArchived = (order: Pick<ShoppingOrder, 'archived' | 'shoppingListId'>, lists: readonly { id: string; archived: boolean }[] | undefined): boolean =>
  // eslint-disable-next-line no-restricted-syntax -- the one reading of an archived order.
  order.archived || Boolean(order.shoppingListId && lists?.find((list) => list.id === order.shoppingListId)?.archived);

/** A list or an order, with the treasury entry paying it (its items in no order for a list). */
interface Paid {
  entry: { label: string; date: string; amount: number } | null;
  entryShared: boolean;
}

/** Words of the amount of a list or an order whose entry pays another list or order too. */
export const SHARED_AMOUNT = 'partagé';

/** Why a list or an order is « partagé ». */
export const SHARED_REASON = 'ce mouvement paie aussi une autre liste ou commande';

/**
 * The treasury entry paying a list or an order, in words: its label, its amount, its day.
 * @param {{ label: string, date: string, amount: number }} entry Entry.
 * @returns {string} Words.
 */
export const paidEntryText = (entry: { label: string; date: string; amount: number }): string => `${entry.label} · ${fmt.money(entry.amount)} · ${fmt.day(entry.date)}`;

/**
 * Amount of a list or an order: that of the treasury entry paying it alone (spent: positive); none while it is not
 * paid, nor when its entry pays another list or order too (`entryShared`): never counted twice.
 * @param {Paid} payer List or order.
 * @returns {number | null} Amount.
 */
export const paidAmount = (payer: Paid): number | null => (payer.entry && !payer.entryShared ? Math.abs(payer.entry.amount) : null);

/**
 * Column « Montant » of the lists or of the orders: the amount of the entry paying each alone (`paidAmount`), in the
 * totals; « partagé » when the entry pays another list or order too, out of the totals.
 * @param {Partial<DataColumn<T>>} [options] What differs (hidden by default…). Optional. Default = none.
 * @returns {DataColumn<T>} Column.
 */
export const paidAmountColumn = <T extends Paid>(options: Partial<DataColumn<T>> = {}): DataColumn<T> => ({
  id: 'amount',
  label: 'Montant',
  size: 110,
  numeric: true,
  sortValue: paidAmount,
  text: (payer) => {
    const amount = paidAmount(payer);
    return amount === null ? (payer.entryShared ? SHARED_AMOUNT : '') : fmt.money(amount);
  },
  formatTotal: fmt.money,
  ...options,
});

/**
 * Estimated cost of the items of an order (`shoppingTotal`: their quantity times their price).
 * @param {ShoppingOrder} order Order.
 * @returns {number} Cost.
 */
export const orderEstimate = (order: ShoppingOrder): number => shoppingTotal(order.items);
