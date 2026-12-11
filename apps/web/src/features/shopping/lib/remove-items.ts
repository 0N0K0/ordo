import { deleteRowsAction } from '../../../components/data-table/selection/selection-actions';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import { countOf, plural } from '../../../lib/text';
import type { ShoppingItem } from '../api';

/**
 * « Retirer » of items of a list or of an order, on one row or a selection, always confirmed (« Retirer l’élément » /
 * « Retirer les éléments »), the same on both pages: its name, its risks, what removes each, « N éléments retirés. ».
 * @param {readonly ShoppingItem[]} rows Items.
 * @param {{ label: string, risks: string, remove: (item: ShoppingItem) => Promise<unknown> }} removal Name of the action, its risks, what removes an item.
 * @param {() => void} [clear] Clears the selection once done. Optional. Default = nothing.
 * @returns {SelectionAction} Action.
 */
export function removeItemsAction(rows: readonly ShoppingItem[], { label, risks, remove }: { label: string; risks: string; remove: (item: ShoppingItem) => Promise<unknown> }, clear: () => void = () => {}): SelectionAction {
  return deleteRowsAction(rows, {
    label,
    title: plural(rows.length, 'Retirer l’élément', 'Retirer les éléments'),
    risks,
    remove,
    done: `${countOf(rows.length, 'élément')} ${plural(rows.length, 'retiré')}.`,
    clear,
  });
}
