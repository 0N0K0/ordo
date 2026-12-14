import { addQuantities, coveredByStock, linesAfterStock, mapById, purchaseClaim, roundNumber, stockedProductId, type NeedLine } from '@ordo/shared';
import { prisma } from '../../db';
import type { Prisma } from '../../generated/prisma/client';
import { fromDecimal } from '../core/decimal';
import { BY_POSITION_ONLY } from '../core/ordering';
import { quantitiesInStock } from './stock-quantities';
import { SOURCES_ORDER } from './list-parts';

// Quantities to buy of the items of the shopping lists, read when they are read (as the computed « Manque » of the
// stock), never stored: the quantity typed by hand (`typedQuantity`), else the quantity computed: what the lists added ask
// for less the stock of a product followed in stock. Only an item bought keeps a quantity: what was bought.

/** What an item not bought yet is to buy, as read: its quantity, the computed one, whether the stock covers it, what each of its lists adds. */
export interface ItemToBuy {
  /** To buy: the quantity typed by hand, else the computed one. */
  quantity: number | null;
  /** Computed: what its lists ask for less the stock (the quantity typed by hand apart). */
  computed: number | null;
  /** What it takes of the stock: what its lists ask for less the computed quantity (none: they ask for none). Kept once bought (`stockTaken`). */
  taken: number | null;
  covered: boolean;
  /** What each of its lists adds, by source (its row). */
  shares: Map<string, number | null>;
}

/**
 * What an item bought wants in all, as its purchase claims it of the stock (`purchaseClaim`): with a quantity typed by
 * hand, what it took of the stock when it was bought (`stockTaken`) plus what it typed (the purchase replaces what its
 * lists asked for, whatever lists it has since); without, what its lists ask for (none without either).
 * @param {{ typedQuantity: Prisma.Decimal | null, stockTaken: Prisma.Decimal | null, sources: readonly { needed: Prisma.Decimal | null }[] }} item Item with its sources.
 * @returns {number | null} Quantity wanted in all.
 */
export const wantedInAll = (item: { typedQuantity: Prisma.Decimal | null; stockTaken: Prisma.Decimal | null; sources: readonly { needed: Prisma.Decimal | null }[] }): number | null => {
  const typed = fromDecimal(item.typedQuantity);
  if (typed !== null) return roundNumber((fromDecimal(item.stockTaken) ?? 0) + typed);
  return item.sources.reduce<number | null>((sum, source) => addQuantities(sum, fromDecimal(source.needed)), null);
};

/**
 * What the items not bought yet of some lists are to buy (`linesAfterStock`), for each list and product: the items of
 * a product followed in stock, in its unit (or both without unit), share its stock, all places together; it covers
 * first what the items bought still claim of it (`purchaseClaim`: what they want in all less what was sent back and
 * what was bought and did not enter the stock, never more than they want: a purchase never covers its own need and
 * another one, and what entered beyond it is free for the others; a purchase replaced by another product claims its
 * share of the stock of that product, as one of its items, and nothing of its own), then what the lists of the others
 * ask for, in their order. Each of the others is computed to buy what its lists ask for and the stock lacks; a
 * quantity typed by hand (`typedQuantity`) replaces that computed quantity (the stock it would cover stays taken: typing a
 * quantity never changes what the other items are to buy). Read in a few queries for all the lists (items with their
 * lists, the purchases in stock, the products, their stock). Each holder counts the whole stock: a list, or an order
 * without list (`holderId` of its items).
 * @param {readonly string[]} holderIds Holders (lists, orders without list).
 * @param {Prisma.TransactionClient} [client] Client or transaction. Optional. Default = the scoped client.
 * @returns {Promise<Map<string, ItemToBuy>>} What each item not bought yet is to buy, by item.
 */
export async function itemsToBuy(holderIds: readonly string[], client: Prisma.TransactionClient = prisma): Promise<Map<string, ItemToBuy>> {
  const items = await client.shoppingItem.findMany({
    where: { holderId: { in: [...new Set(holderIds)] } },
    select: {
      id: true,
      holderId: true,
      productId: true,
      unitId: true,
      typedQuantity: true,
      stockTaken: true,
      quantity: true,
      purchasedAt: true,
      replacementId: true,
      returnedAt: true,
      returnedQuantity: true,
      sources: { select: { id: true, needed: true }, ...SOURCES_ORDER },
    },
    // Their place, then their id: the same order everywhere (never two at the same place).
    orderBy: [BY_POSITION_ONLY, { id: 'asc' }],
  });
  /**
   * Product whose stock an item is counted against: bought, the one that received its purchase (`stockedProductId`:
   * the one received instead of its own, when replaced); not bought, its own.
   * @param {(typeof items)[number]} item Item.
   * @returns {string | null} Product.
   */
  const countedProduct = (item: (typeof items)[number]): string | null => (item.purchasedAt ? stockedProductId(item) : item.productId);
  const productIds = [
    ...new Set(
      items.flatMap((item) => {
        const productId = countedProduct(item);
        return productId ? [productId] : [];
      }),
    ),
  ];
  const bought = items.filter((item) => item.purchasedAt && countedProduct(item)).map((item) => item.id);
  const [products, inStock, entered] = await Promise.all([
    client.shoppingProduct.findMany({ where: { id: { in: productIds } }, select: { id: true, stockTracked: true, unitId: true } }),
    quantitiesInStock(productIds, client),
    bought.length
      ? client.stockMovement.groupBy({ by: ['shoppingItemId', 'productId'], where: { shoppingItemId: { in: bought }, kind: { in: ['PURCHASE', 'RETURN'] } }, _sum: { quantity: true } })
      : Promise.resolve([]),
  ]);
  const productById = mapById(products);
  // What the purchase of each item put in the stock of a product, less what its return took out of it.
  const enteredBy = new Map(entered.map((row) => [`${row.shoppingItemId}:${row.productId}`, roundNumber(fromDecimal(row._sum.quantity) ?? 0)]));
  const result = new Map<string, ItemToBuy>();
  /**
   * Counts some items not bought yet against a stock, after what the items bought still claim of it.
   * @param {typeof items} open Items not bought yet, in their order.
   * @param {number[]} taken What the items bought of the same product still claim of the stock.
   * @param {number | null} stock Stock (none: not counted).
   * @returns {void}
   */
  const count = (open: typeof items, taken: number[], stock: number | null): void => {
    // The lists of the items not bought yet only: a quantity typed by hand replaces the computed one, never takes stock.
    const lines: NeedLine[] = [...taken.map((quantity) => ({ wanted: quantity, needs: [] })), ...open.map((item) => ({ wanted: null, needs: item.sources.map((source) => fromDecimal(source.needed)) }))];
    linesAfterStock(lines, stock)
      .slice(taken.length)
      .forEach((line, index) => {
        const item = open[index]!;
        const typedQuantity = fromDecimal(item.typedQuantity);
        const quantity = typedQuantity ?? line.quantity;
        const needs = item.sources.reduce<number | null>((sum, source) => addQuantities(sum, fromDecimal(source.needed)), null);
        result.set(item.id, {
          quantity,
          computed: line.quantity,
          taken: needs === null ? null : roundNumber(Math.max(0, needs - (line.quantity ?? 0))),
          shares: new Map(item.sources.map((source, position) => [source.id, line.shares[position] ?? null])),
          covered: coveredByStock({ purchasedAt: null, quantity, typedQuantity, sources: item.sources.map((source) => ({ needed: fromDecimal(source.needed) })) }),
        });
      });
  };
  const groups = new Map<string, typeof items>();
  for (const item of items) {
    const productId = countedProduct(item);
    const product = productId ? productById.get(productId) : undefined;
    const counted = product?.stockTracked && item.unitId === product.unitId;
    if (!counted) {
      if (!item.purchasedAt) count([item], [], null);
      continue;
    }
    const key = `${item.holderId}:${productId}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  for (const group of groups.values()) {
    const productId = countedProduct(group[0]!)!;
    count(
      group.filter((item) => !item.purchasedAt),
      // What a purchase still claims of the stock (`purchaseClaim`): what it wants in all, less what was sent back and
      // what was bought without entering the stock (a purchase replaced by another product: of the stock of that one).
      group.flatMap((item) =>
        item.purchasedAt
          ? [
              purchaseClaim({
                wanted: wantedInAll(item),
                bought: fromDecimal(item.quantity),
                returned: item.returnedAt ? (fromDecimal(item.returnedQuantity) ?? 'all') : null,
                inStock: enteredBy.get(`${item.id}:${productId}`) ?? 0,
              }),
            ]
          : [],
      ),
      inStock.get(productId) ?? 0,
    );
  }
  return result;
}

/**
 * What an item not bought yet is to buy now (`itemsToBuy` of its holder).
 * @param {{ id: string, holderId: string }} item Item.
 * @returns {Promise<ItemToBuy | undefined>} What it is to buy (none: bought, or not found).
 */
export async function itemToBuy(item: { id: string; holderId: string }): Promise<ItemToBuy | undefined> {
  return (await itemsToBuy([item.holderId])).get(item.id);
}
