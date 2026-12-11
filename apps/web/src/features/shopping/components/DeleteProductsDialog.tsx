import { Stack } from '@mantine/core';
import { DestructiveActions, DestructiveRisks } from '../../../components/dialogs/DestructiveActions';
import { countOf, plural } from '../../../lib/text';
import { useProductStockState } from '../../stock/api';
import type { ShoppingProduct } from '../api';
import { stockLossText } from '../lib/shopping-format';

interface DeleteProductsDialogProps {
  /** Products deleted. */
  products: readonly ShoppingProduct[];
  /** The deletion, once confirmed. */
  onConfirm: () => void;
  /** Closes the dialog. */
  onClose: () => void;
}

/**
 * Confirmation of the deletion of products: what goes with them (their purchase history, their lots and the history of
 * their stock, `stockLossText`), the confirmation waiting for their stock to be read (never a wrong quantity).
 * @param {DeleteProductsDialogProps} props Component props.
 * @returns {JSX.Element} Dialog content.
 */
export function DeleteProductsDialog({ products, onConfirm, onClose }: DeleteProductsDialogProps) {
  const stock = useProductStockState();
  const one = products.length === 1;
  return (
    <Stack gap="md">
      <DestructiveRisks>
        {one ? `« ${products[0].label} »` : countOf(products.length, 'produit')} {plural(products.length, 'sera supprimé', 'seront supprimés')} définitivement, avec{' '}
        {plural(products.length, 'son', 'leur')} historique d’achat.{stock.isPending ? '' : stockLossText(products, stock)} Les listes d’achats et les listes déjà faites gardent leurs éléments.
      </DestructiveRisks>
      <DestructiveActions
        disabled={stock.isPending}
        onCancel={onClose}
        onConfirm={() => {
          onClose();
          onConfirm();
        }}
      />
    </Stack>
  );
}
