import type { ItemTarget } from '@ordo/shared';
import { clientError } from './errors';

/**
 * Where items are added (or a list taken out): a shopping list or an order, exactly one of them (BAD_USER_INPUT
 * « Une liste d’achats ou une commande attendue. » otherwise).
 * @param {string | null | undefined} shoppingListId Shopping list.
 * @param {string | null | undefined} orderId Order.
 * @returns {ItemTarget} Target.
 */
export const itemTarget = (shoppingListId: string | null | undefined, orderId: string | null | undefined): ItemTarget => {
  if (shoppingListId && !orderId) return { shoppingListId };
  if (orderId && !shoppingListId) return { orderId };
  throw clientError('BAD_USER_INPUT', 'Une liste d’achats ou une commande attendue.');
};
