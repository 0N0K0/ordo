import type { ShoppingDeliveryInput, ShoppingItemInput } from '@ordo/shared';
import type { QueryKey } from '@tanstack/react-query';
import { touchedKeys } from '../../../api/mutation';
import { shoppingCategoryUsageKey, shoppingDataKey, shoppingListsKey, shoppingUnitUsageKey } from '../../../api/query-keys';

/**
 * Queries a change of some fields of an item of a list reloads besides the item written from its answer: its date or
 * whether it perishes, the products (the date of its product, that of its last purchase); its unit, the usage of the
 * units and the lists; its quantity wanted, the lists (the quantities to buy of the items of its product are counted
 * again); the others, nothing (its product keeps its own fields).
 * @param {Partial<ShoppingItemInput>} input Fields sent.
 * @returns {QueryKey[]} Keys.
 */
export function itemTouchedKeys(input: Partial<ShoppingItemInput>): QueryKey[] {
  return touchedKeys(input, { expiresAt: [shoppingDataKey], perishable: [shoppingDataKey], unitId: [shoppingUnitUsageKey, shoppingListsKey], categoryId: [shoppingCategoryUsageKey], wanted: [shoppingListsKey] }, []);
}

/**
 * Queries a change of a list reloads besides the list written from its answer: its tasks, the lists (those of each
 * task); its label, nothing.
 * @param {{ label?: string, taskIds?: string[] }} changes Label and / or tasks sent.
 * @returns {QueryKey[]} Keys.
 */
export function listTouchedKeys({ label, taskIds }: { label?: string; taskIds?: string[] }): QueryKey[] {
  return touchedKeys({ label, taskIds }, { label: [], taskIds: [shoppingListsKey] }, []);
}

/**
 * Queries a change of some fields of a delivery reloads besides the delivery written in its list: the items it brings,
 * the lists (their items show their delivery); the others, nothing.
 * @param {Partial<ShoppingDeliveryInput>} input Fields sent.
 * @returns {QueryKey[]} Keys.
 */
export function deliveryTouchedKeys(input: Partial<ShoppingDeliveryInput>): QueryKey[] {
  return touchedKeys(input, { itemIds: [shoppingListsKey] }, []);
}
