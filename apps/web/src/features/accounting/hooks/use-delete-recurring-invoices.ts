import { deleteItemsAction, rowLabel } from '../../../components/data-table/selection/selection-actions';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import { useRecurringMutations, type RecurringInvoice } from '../api/documents';

/**
 * « Supprimer » of recurring invoices, the same confirmation on a row, on a selection and from an occurrence of the
 * forecast (« Toutes les occurrences »): « … et son modèle seront supprimés définitivement ; les factures déjà émises
 * sont conservées. ».
 * @returns {(rows: RecurringInvoice[], clear?: () => void) => SelectionAction} Action on some recurring invoices (and the clearing of the selection once done, optional).
 */
export function useDeleteRecurringInvoices(): (rows: RecurringInvoice[], clear?: () => void) => SelectionAction {
  const { remove } = useRecurringMutations();
  return (rows, clear) =>
    deleteItemsAction(rows, {
      noun: 'facture récurrente',
      many: 'factures récurrentes',
      feminine: true,
      the: 'la facture récurrente',
      label: rowLabel,
      risks: (subject, one) => `${subject} et ${one ? 'son modèle' : 'leurs modèles'} seront supprimés définitivement ; les factures déjà émises sont conservées.`,
      remove: (item) => remove.mutateAsync(item.id),
      clear,
    });
}
