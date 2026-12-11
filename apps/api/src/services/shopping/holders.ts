import type { Prisma } from '../../generated/prisma/client';
import { assertNotArchived } from '../core/archive';

// The holder of an item (`holderId`): its shopping list, else its order without list. The items of a holder are
// counted together (the stock they share, their positions, the date of a product) and written one at a time
// (`lockListItems`).

/**
 * Items counted together with an item, the same filter everywhere (stock, positions, the date of a product): those of
 * its holder (its list, else its order without list).
 * @param {string} holderId Holder.
 * @returns {Prisma.ShoppingItemWhereInput} Filter.
 */
export const holderItems = (holderId: string): Prisma.ShoppingItemWhereInput => ({ holderId });

/**
 * Refuses the purchase of an item whose list (or order without list) is archived: ticking stays allowed on a closed list.
 * @param {{ listId: string | null, orderId: string | null }} item Item.
 * @returns {Promise<void>}
 */
export const assertItemBuyable = async (item: { listId: string | null; orderId: string | null }): Promise<void> => {
  if (item.listId) await assertNotArchived('SHOPPING_LIST', item.listId);
  else await assertNotArchived('SHOPPING_ORDER', item.orderId);
};

