import { mapById, stockedProductId } from '@ordo/shared';
import { createElement } from 'react';
import { openFormPanel } from '../../../components/panels/panels';
import { useShoppingData, type ShoppingItem } from '../../shopping/api';
import { StockPurchaseForm } from '../components/StockPurchaseForm';

/**
 * Proposal to add items just bought to the stock: those of products followed in stock (the product received instead
 * of their own, when replaced) that do not go there by themselves (the others are added by the server, or not followed).
 * @returns {(items: ShoppingItem[]) => void} Opens the proposal (nothing when none is concerned).
 */
export function useStockProposal() {
  const { data } = useShoppingData();
  const products = mapById(data?.shoppingProducts ?? []);
  return (items: ShoppingItem[]) => {
    const concerned = items.filter((item) => {
      // Replaced by another product: that one receives it.
      const productId = stockedProductId(item);
      const product = productId ? products.get(productId) : undefined;
      return product?.stockTracked && !product.autoStock;
    });
    if (concerned.length) openFormPanel('Ajouter au stock', (close) => createElement(StockPurchaseForm, { items: concerned, onDone: close }));
  };
}
