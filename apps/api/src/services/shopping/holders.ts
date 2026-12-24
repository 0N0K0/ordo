import { prisma } from '../../db';
import type { Prisma } from '../../generated/prisma/client';
import { clientError, orNotFound } from '../../graphql/errors';
import { assertNotArchived, refuseArchived } from '../core/archive';
import { refuseDrafts } from '../core/drafts';
import { LOCKS, lockRowsForShare, lockUntilCommit } from '../core/locks';

// The holder of an item (`holderId`): its shopping list, else its order without list. The items of a holder are
// counted together (the stock they share, their positions, the date of a product) and written one at a time
// (`lockHolderItems`).

/**
 * Takes the lock of the items of a holder (`holderId`: the shopping list of the items, or their order when they have no
 * list) until the end of the current transaction (`LOCKS.shoppingListItems`): the lists added or taken out (which count
 * the items again), the writes of its items, of its orders' items and deliveries wait for each other.
 * @param {Pick<Prisma.TransactionClient, '$executeRaw'>} client Client of the transaction.
 * @param {string} holderId Holder: a shopping list, or an order without list.
 * @returns {Promise<void>}
 */
export const lockHolderItems = (client: Pick<Prisma.TransactionClient, '$executeRaw'>, holderId: string): Promise<void> => lockUntilCommit(client, LOCKS.shoppingListItems, holderId);

/** Message refusing a write of an order whose list changed (`setOrderList`) since it was read. */
export const ORDER_MOVED_MESSAGE = 'La commande a changé de liste entre-temps : réessayez.';

/** Message refusing a write of an item whose list changed (its order moved, `setOrderList`) since it was read. */
export const ITEM_MOVED_MESSAGE = 'L’élément a changé de liste entre-temps : réessayez.';

/**
 * Refuses a write under the lock of a holder when the holder is archived (« Élément archivé… »): a shopping list, or an
 * order without list. Its row locked first (`lockRowsForShare`, `FOR SHARE`): archived at the same time, the archiving
 * waits for the write, or the write sees it archived.
 * @param {string} holderId Holder: a shopping list, or an order without list.
 * @returns {Promise<void>}
 */
async function assertHolderNotArchived(holderId: string): Promise<void> {
  await lockRowsForShare(prisma, 'ShoppingList', [holderId]);
  await lockRowsForShare(prisma, 'ShoppingOrder', [holderId]);
  const holder = (await prisma.shoppingList.findUnique({ where: { id: holderId }, select: { archivedAt: true } })) ?? (await prisma.shoppingOrder.findUnique({ where: { id: holderId }, select: { archivedAt: true } }));
  if (holder) refuseArchived(holder);
}

/**
 * Takes the lock of a holder read before the transaction, then reads the row written (an item, an order) again under
 * it: its holder changed in between (its order moved to another list), refused (CONFLICT, the message given), nothing
 * written under a lock that no longer holds its items; its holder archived in between (`assertHolderNotArchived`),
 * refused too, unless the write is allowed on an archived holder (the deletion of an order). The one way the writes of
 * items and orders take their lock.
 * @param {string} holderId Holder read before the transaction.
 * @param {() => Promise<T>} read The row read again (« X introuvable. » when gone).
 * @param {string} [message] Refusal. Optional. Default = `ITEM_MOVED_MESSAGE`.
 * @param {boolean} [archivedAllowed] The write is allowed on an archived holder. Optional. Default = false.
 * @returns {Promise<T>} The row, as it is now.
 */
export async function lockedUnderHolder<T extends { holderId: string }>(holderId: string, read: () => Promise<T>, message: string = ITEM_MOVED_MESSAGE, archivedAllowed = false): Promise<T> {
  await lockHolderItems(prisma, holderId);
  const row = await read();
  if (row.holderId !== holderId) throw clientError('CONFLICT', message);
  if (!archivedAllowed) await assertHolderNotArchived(holderId);
  return row;
}

/**
 * Takes the lock of the holder of a place items are written in (a list, or an order: its holder checked again under the
 * lock, `lockedUnderHolder`, an order moved to another list in between refused), its holder archived in between refused.
 * @param {{ orderId: string | null, holderId: string }} place Place, as read before the transaction.
 * @returns {Promise<void>}
 */
export async function lockPlace(place: { orderId: string | null; holderId: string }): Promise<void> {
  const { orderId } = place;
  if (!orderId) {
    await lockHolderItems(prisma, place.holderId);
    return assertHolderNotArchived(place.holderId);
  }
  await lockedUnderHolder(place.holderId, () => orNotFound(prisma.shoppingOrder.findUnique({ where: { id: orderId }, select: { holderId: true } }), 'Commande'), ORDER_MOVED_MESSAGE);
}

/**
 * Items counted together with an item, the same filter everywhere (stock, positions, the date of a product): those of
 * its holder (its list, else its order without list).
 * @param {string} holderId Holder.
 * @returns {Prisma.ShoppingItemWhereInput} Filter.
 */
export const holderItems = (holderId: string): Prisma.ShoppingItemWhereInput => ({ holderId });

/** Message refusing to buy, order or pay a shopping list that is a draft. */
export const DRAFT_SHOPPING_LIST_MESSAGE = 'Liste d’achats en brouillon : rendez-la active pour l’acheter, la commander ou la payer.';

/**
 * Refuses a shopping list that is a draft (BAD_USER_INPUT `DRAFT_SHOPPING_LIST_MESSAGE`): its items bought or received,
 * an order made of it or moved to it, a treasury entry paying it. An id of an order (the holder of an order without
 * list) is no list: let through.
 * @param {string | null | undefined} shoppingListId Shopping list (none: nothing checked).
 * @param {string} [field] Field of the error. Optional. Default = a toast.
 * @returns {Promise<void>}
 */
export const refuseDraftShoppingList = (shoppingListId: string | null | undefined, field?: string): Promise<void> =>
  refuseDrafts('SHOPPING_LIST', [shoppingListId], { message: DRAFT_SHOPPING_LIST_MESSAGE, field });

/**
 * Refuses the purchase of an item whose list (or order without list) is archived, or whose list is a draft
 * (`DRAFT_SHOPPING_LIST_MESSAGE`): ticking stays allowed on a closed list.
 * @param {{ shoppingListId: string | null, orderId: string | null }} item Item.
 * @returns {Promise<void>}
 */
export const assertItemBuyable = async (item: { shoppingListId: string | null; orderId: string | null }): Promise<void> => {
  if (item.shoppingListId) await assertNotArchived('SHOPPING_LIST', item.shoppingListId);
  else await assertNotArchived('SHOPPING_ORDER', item.orderId);
  await refuseDraftShoppingList(item.shoppingListId);
};


/** What an item that leaves its delivery is written with: no delivery, and so no longer missing from it. */
export const OUT_OF_DELIVERY = { deliveryId: null, missingFromDelivery: false } as const;

/** Message refusing to put in an order an item its list paid. */
export const PAID_WITH_LIST = 'Élément déjà payé avec la liste d’achats.';

/** Items paid with their list: bought in no order of a list attached to a treasury entry (`attachEntry` of `entry-links.ts`). */
export const PAID_WITH_LIST_ITEMS = { orderId: null, purchasedAt: { not: null }, shoppingList: { entryId: { not: null } } } satisfies Prisma.ShoppingItemWhereInput;

/**
 * Refuses to put items in an order when one of them is paid with its list (`PAID_WITH_LIST_ITEMS`); an item counts
 * for one payer only. Under the lock of their holder (taken by the caller): an attachment of the list waits for it.
 * @param {readonly string[]} itemIds Items put in an order.
 * @returns {Promise<void>}
 */
export async function assertNotPaidWithShoppingList(itemIds: readonly string[]): Promise<void> {
  if (!itemIds.length) return;
  if (await prisma.shoppingItem.count({ where: { id: { in: [...itemIds] }, ...PAID_WITH_LIST_ITEMS } })) throw clientError('BAD_USER_INPUT', PAID_WITH_LIST);
}

/** Message refusing to take a bought item out of its order back to its list paid. */
export const BOUGHT_IN_ORDER = 'Élément acheté avec la commande : il ne peut pas revenir sur la liste d’achats payée.';

/**
 * Refuses to take items out of their order (left in no order, their order deleted) when one of them is bought and
 * its list is attached to a treasury entry: it would count for the list too (its purchase paid with the order). Under
 * the lock of their holder (taken by the caller).
 * @param {Prisma.ShoppingItemWhereInput} leaving Items leaving their order.
 * @returns {Promise<void>}
 */
export async function assertNotBackToPaidShoppingList(leaving: Prisma.ShoppingItemWhereInput): Promise<void> {
  if (await prisma.shoppingItem.count({ where: { AND: [leaving, { purchasedAt: { not: null }, shoppingList: { entryId: { not: null } } }] } })) throw clientError('BAD_USER_INPUT', BOUGHT_IN_ORDER);
}

/** Message refusing to take a bought item out of an order paid by a treasury entry. */
export const BOUGHT_IN_PAID_ORDER = 'Élément acheté avec une commande payée : il ne peut plus la quitter.';

/**
 * Refuses to take items out of their order (back to the list, into another order, their order deleted) when one of
 * them is bought and its order is attached to a treasury entry: its purchase is paid with that order, whatever its
 * list. Under the lock of their holder (taken by the caller).
 * @param {Prisma.ShoppingItemWhereInput} leaving Items leaving their order.
 * @returns {Promise<void>}
 */
export async function assertNotOutOfPaidOrder(leaving: Prisma.ShoppingItemWhereInput): Promise<void> {
  if (await prisma.shoppingItem.count({ where: { AND: [leaving, { purchasedAt: { not: null }, order: { entryId: { not: null } } }] } })) throw clientError('BAD_USER_INPUT', BOUGHT_IN_PAID_ORDER);
}
