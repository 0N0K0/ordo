import type { ItemTarget } from '@ordo/shared';
import { clientError } from './errors';

/**
 * Where items are added (or a list taken out): a shopping list or an order, exactly one of them (BAD_USER_INPUT
 * « Une liste d’achats ou une commande attendue. » otherwise).
 * @param {string | null | undefined} listId Shopping list.
 * @param {string | null | undefined} orderId Order.
 * @returns {ItemTarget} Target.
 */
export const itemTarget = (listId: string | null | undefined, orderId: string | null | undefined): ItemTarget => {
  if (listId && !orderId) return { listId };
  if (orderId && !listId) return { orderId };
  throw clientError('BAD_USER_INPUT', 'Une liste d’achats ou une commande attendue.');
};
