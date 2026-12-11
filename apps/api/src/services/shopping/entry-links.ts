import { prisma } from '../../db';

// Links of the shopping to the treasury entries: the entry paying an order, the entry refunding a return.

/**
 * Moves what links shopping rows to some treasury entries onto another one (entries moved into its split, then
 * deleted): the orders they pay and the returns they refund. The one write of these links by another domain
 * (`services/treasury`).
 * @param {readonly string[]} fromIds Entries left.
 * @param {string} toId Entry taking their links.
 * @returns {Promise<void>}
 */
export async function moveEntryLinks(fromIds: readonly string[], toId: string): Promise<void> {
  await prisma.shoppingOrder.updateMany({ where: { entryId: { in: [...fromIds] } }, data: { entryId: toId } });
  await prisma.shoppingItem.updateMany({ where: { refundEntryId: { in: [...fromIds] } }, data: { refundEntryId: toId } });
}
