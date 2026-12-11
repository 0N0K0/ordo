import { mapById } from '@ordo/shared';
import { useShoppingData, type ShoppingProduct } from '../../shopping/api';
import { useStockLines, type StockLine } from '../api';

/**
 * Row of the stock: a line (a product at a place, its lots and their quantity) with the fields of its product (label,
 * category, unit, people, conservation, description, archive), and the product itself.
 */
export type StockRow = Omit<ShoppingProduct, 'id' | 'quantity'> & StockLine & { product: ShoppingProduct };

/**
 * Rows of the stock: its lines, each with its product (those whose product is not loaded yet left out).
 * @returns {{ rows: StockRow[], isPending: boolean }} Rows, and whether they are still loading.
 */
export function useStockRows(): { rows: StockRow[]; isPending: boolean } {
  const { data: lines, isPending } = useStockLines();
  const { data: shopping, isPending: productsPending } = useShoppingData();
  const products = mapById(shopping?.shoppingProducts ?? []);
  const rows = (lines ?? []).flatMap((line) => {
    const product = products.get(line.productId);
    return product ? [{ ...product, ...line, product }] : [];
  });
  return { rows, isPending: isPending || productsPending };
}
