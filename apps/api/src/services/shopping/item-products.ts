import type { Prisma, ShoppingItem, ShoppingProduct } from '../../generated/prisma/client';
import type { WithPeople } from './people';

/**
 * Adds an item of a shopping list to the products (renewed regularly), and links it to the new product: its fields and
 * people; bought, with its date, its last purchase and not missing; not bought yet, missing (marked by hand, unless it
 * is followed in stock: its stock tells it). The same for « Ajouter aux produits » and for an item without product put
 * in the stock.
 * @param {Prisma.TransactionClient} tx Transaction.
 * @param {ShoppingItem & WithPeople} item Item, with its people.
 * @param {{ stockTracked?: boolean }} [options] Followed in stock from now on. Optional. Default = not followed.
 * @returns {Promise<ShoppingProduct>} Product.
 */
export async function productOfItem(tx: Prisma.TransactionClient, item: ShoppingItem & WithPeople, { stockTracked = false }: { stockTracked?: boolean } = {}): Promise<ShoppingProduct> {
  const product = await tx.shoppingProduct.create({
    data: {
      label: item.label,
      categoryId: item.categoryId,
      storeId: item.storeId,
      url: item.url,
      note: item.note,
      // Its usual quantity: what the item wants (typed by hand), else what it had to buy.
      quantity: item.wanted ?? item.quantity,
      unitId: item.unitId,
      unitPrice: item.unitPrice,
      perishable: item.perishable,
      storageId: item.storageId,
      expiresAt: item.purchasedAt ? item.expiresAt : null,
      stockTracked,
      missing: !stockTracked && item.purchasedAt === null,
      ...(item.purchasedAt ? { lastPurchasedAt: item.purchasedAt, lastPrice: item.unitPrice } : {}),
      members: { connect: item.members },
      relations: { connect: item.relations },
    },
  });
  await tx.shoppingItem.update({ where: { id: item.id }, data: { productId: product.id } });
  return product;
}
