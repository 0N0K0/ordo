import { roundQuantity } from '@ordo/shared';
import { prisma } from '../../db';
import { fromDecimal } from '../core/decimal';
import type { Prisma } from '../../generated/prisma/client';

/**
 * Quantities in stock of products, all places together (their lots summed, in one query): the one reading of the
 * stock of a product: its computed « Manque », the stock by product, and the quantities to buy of the shopping lists.
 * @param {readonly string[]} [productIds] Products. Optional. Default = every product with lots.
 * @param {Prisma.TransactionClient} [client] Client or transaction. Optional. Default = the scoped client.
 * @returns {Promise<Map<string, number>>} Quantity in stock by product (those without lots left out: 0).
 */
export async function quantitiesInStock(productIds?: readonly string[], client: Prisma.TransactionClient = prisma): Promise<Map<string, number>> {
  // eslint-disable-next-line no-restricted-syntax -- quantitiesInStock itself.
  const sums = await client.stockLot.groupBy({ by: ['productId'], ...(productIds && { where: { productId: { in: [...productIds] } } }), _sum: { quantity: true } });
  return new Map(sums.map((sum) => [sum.productId, roundQuantity(fromDecimal(sum._sum.quantity) ?? 0)]));
}
