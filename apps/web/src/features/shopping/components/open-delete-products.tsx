import { openModal } from '../../../components/panels/open-modal';
import type { ShoppingProduct } from '../api';
import { plural } from '../../../lib/text';
import { DeleteProductsDialog } from './DeleteProductsDialog';

/**
 * Opens the confirmation of the deletion of products (« Supprimer le produit », « Supprimer les produits »).
 * @param {readonly ShoppingProduct[]} products Products deleted.
 * @param {() => void} onConfirm The deletion, once confirmed.
 * @returns {void}
 */
export function openDeleteProducts(products: readonly ShoppingProduct[], onConfirm: () => void): void {
  openModal(`Supprimer ${plural(products.length, 'le produit', 'les produits')}`, (close) => <DeleteProductsDialog products={products} onConfirm={onConfirm} onClose={close} />);
}
