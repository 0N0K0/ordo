import { notifyWithUndo, ON_ERROR } from '../../../components/feedback/notify';
import { useShoppingLists } from '../api';
import { useOrderMutations } from '../api/orders';

/**
 * Change of the list of an order (attached to a list, moved to another one, detached), with a toast offering
 * « Annuler » (the order put back on the list it had, or without list, its items at the positions they had).
 * @returns {{ setList: (order: { id: string, shoppingListId?: string | null }, shoppingListId: string | null, onDone?: () => void) => void, pending: boolean }} Change, and whether one runs.
 */
export function useSetOrderList() {
  const { setOrderList } = useOrderMutations();
  const { data: lists } = useShoppingLists();
  const labelOf = (id: string) => lists?.find((list) => list.id === id)?.label ?? '';
  /**
   * Changes the list of an order, then offers to undo it.
   * @param {{ id: string, shoppingListId?: string | null }} order Order, with the list it has.
   * @param {string | null} shoppingListId List it goes to (none: detached).
   * @param {() => void} [onDone] Once changed (the panel closed). Optional.
   * @returns {void}
   */
  const setList = (order: { id: string; shoppingListId?: string | null }, shoppingListId: string | null, onDone?: () => void) => {
    const before = order.shoppingListId ?? null;
    setOrderList.mutate(
      { id: order.id, shoppingListId },
      {
        ...ON_ERROR,
        onSuccess: (change) => {
          onDone?.();
          notifyWithUndo(
            shoppingListId ? `Commande rattachée à « ${labelOf(shoppingListId)} » : ses éléments la suivent.` : 'Commande détachée de sa liste d’achats : ses éléments la suivent.',
            () => setOrderList.mutate({ id: order.id, shoppingListId: before, positions: change.positions }, ON_ERROR),
          );
        },
      },
    );
  };
  return { setList, pending: setOrderList.isPending };
}
