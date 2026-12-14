import type { ShoppingDeliveryInput, ShoppingItemInput, ShoppingOrderInput } from '@ordo/shared';
import type { QueryKey } from '@tanstack/react-query';
import { touchedKeys } from '../../../api/mutation';
import { expectedDeliveriesKey, shoppingCategoryUsageKey, shoppingDataKey, shoppingListsKey, shoppingOrdersKey, shoppingUnitUsageKey } from '../../../api/query-keys';

/**
 * Queries a change of some fields of an item of a list reloads besides the item written from its answer: its date or
 * whether it perishes, the products (the date of its product, that of its last purchase); its unit, the usage of the
 * units and the lists; its quantity typed by hand, the lists and the orders (their payment leaves out the items with
 * nothing to buy); its label, the deliveries of the agenda and of « Ma journée » (their items are named in their preview); the
 * others, nothing (its product keeps its own fields).
 * @param {Partial<ShoppingItemInput>} input Fields sent.
 * @returns {QueryKey[]} Keys.
 */
export function itemTouchedKeys(input: Partial<ShoppingItemInput>): QueryKey[] {
  return touchedKeys(input, { expiresAt: [shoppingDataKey], perishable: [shoppingDataKey], unitId: [shoppingUnitUsageKey, shoppingListsKey, shoppingOrdersKey], categoryId: [shoppingCategoryUsageKey], typedQuantity: [shoppingListsKey, shoppingOrdersKey], label: [expectedDeliveriesKey] }, []);
}

/**
 * Queries a change of a list reloads besides the list written from its answer: its tasks, the lists (those of each
 * task); its label, the deliveries of the agenda and of « Ma journée » (an order without store nor number is named
 * after its list).
 * @param {{ label?: string, taskIds?: string[] }} changes Label and / or tasks sent.
 * @returns {QueryKey[]} Keys.
 */
export function shoppingListTouchedKeys({ label, taskIds }: { label?: string; taskIds?: string[] }): QueryKey[] {
  return touchedKeys({ label, taskIds }, { label: [expectedDeliveriesKey], taskIds: [shoppingListsKey] }, []);
}

/**
 * Queries a change of some fields of an order or of a delivery reloads besides the one written in the orders: the
 * items it takes, the lists and the orders (their items show their order and delivery); its store, the orders (their
 * names); every field, the deliveries of the agenda and of « Ma journée » (`expectedDeliveriesKey`: the name and the
 * link of their order, their period, place, label, items).
 * @param {Partial<ShoppingOrderInput> | Partial<ShoppingDeliveryInput>} input Fields sent.
 * @returns {QueryKey[]} Keys.
 */
export function orderTouchedKeys(input: Partial<ShoppingOrderInput> | Partial<ShoppingDeliveryInput>): QueryKey[] {
  return touchedKeys(input as Partial<ShoppingOrderInput>, { itemIds: [shoppingListsKey, shoppingOrdersKey, expectedDeliveriesKey], storeId: [shoppingOrdersKey, expectedDeliveriesKey] }, [expectedDeliveriesKey]);
}
