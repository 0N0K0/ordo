import { prisma } from '../../db';

/**
 * Moves what links shopping rows to some treasury entries onto another one (entries moved into its split, then
 * deleted): the lists and orders they pay and the returns they refund. The one write of these links by another domain
 * (`services/treasury`); apart from `entry-links.ts`, which the treasury does not import back.
 * @param {readonly string[]} fromIds Entries left.
 * @param {string} toId Entry taking their links.
 * @returns {Promise<void>}
 */
export async function moveEntryLinks(fromIds: readonly string[], toId: string): Promise<void> {
  const moved = { where: { entryId: { in: [...fromIds] } }, data: { entryId: toId } };
  await prisma.shoppingList.updateMany(moved);
  await prisma.shoppingOrder.updateMany(moved);
  await prisma.shoppingItem.updateMany({ where: { refundEntryId: { in: [...fromIds] } }, data: { refundEntryId: toId } });
}
