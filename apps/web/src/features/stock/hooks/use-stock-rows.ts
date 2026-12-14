import { mapById } from '@ordo/shared';
import { useShoppingData, type ShoppingProduct } from '../../shopping/api';
import { useStockLines, type StockLot } from '../api';

/**
 * Row of the stock: a lot (its quantity, its date, its place) with the fields of its product (label, category, unit,
 * people, conservation, description, archive), and the product itself; a product followed in stock without lot: one
 * row at its place by default, without lot, at 0.
 */
export type StockRow = Omit<ShoppingProduct, 'id'> & {
  /** The lot, or (without lot) its product and its place. */
  id: string;
  productId: string;
  locationId: string | null;
  /** Its lot (none: a product followed in stock that has none left). */
  lot: StockLot | null;
  /** Quantity of its lot (0 without lot). */
  quantity: number;
  /** Date of its lot (YYYY-MM-DD; none: without date). */
  expiresAt: string | null;
  /** When its lot entered the stock (none: without lot). */
  createdAt: string | null;
  product: ShoppingProduct;
};

/**
 * Rows of the stock: a row per lot, each with its product, and a row for each product followed in stock without lot (at
 * its place by default); those whose product is not loaded yet left out.
 * @returns {{ rows: StockRow[], isPending: boolean }} Rows, and whether they are still loading.
 */
export function useStockRows(): { rows: StockRow[]; isPending: boolean } {
  const { data: lines, isPending } = useStockLines();
  const { data: shopping, isPending: productsPending } = useShoppingData();
  const products = mapById(shopping?.shoppingProducts ?? []);
  const rows = (lines ?? []).flatMap((line): StockRow[] => {
    const product = products.get(line.productId);
    if (!product) return [];
    const place = { ...product, productId: line.productId, locationId: line.locationId ?? null, product };
    if (!line.lots.length) return [{ ...place, id: line.id, lot: null, quantity: 0, expiresAt: null, createdAt: null }];
    return line.lots.map((lot) => ({ ...place, id: lot.id, lot, quantity: lot.quantity, expiresAt: lot.expiresAt || null, createdAt: lot.createdAt }));
  });
  return { rows, isPending: isPending || productsPending };
}
