import { Select, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { FormActions } from '../../../components/dialogs/FormActions';
import { unarchived } from '../../../lib/archive';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { useShoppingLists, type ShoppingOrder } from '../api';
import { useShoppingOrders } from '../api/orders';
import { useSetOrderList } from '../hooks/use-set-order-list';
import { orderArchived } from '../lib/order-format';
import { shoppingListClosed } from '../lib/shopping-format';

/** The order attached to a list chosen, or the order chosen attached to the list. */
type AttachOrderFormProps = { order: Pick<ShoppingOrder, 'id' | 'shoppingListId'>; shoppingListId?: never; onDone: () => void } | { order?: never; shoppingListId: string; onDone: () => void };

/**
 * Attaches an order to a shopping list: from the order, the list chosen among those open (neither closed nor
 * archived) other than its own; from a list, the order chosen among those not archived without list or of another list.
 * Its items follow it; the toast offers « Annuler » (`useSetOrderList`).
 * @param {AttachOrderFormProps} props The order (a list to choose) or the list (an order to choose), and the close.
 * @returns {JSX.Element} Form.
 */
export function AttachOrderForm({ order, shoppingListId, onDone }: AttachOrderFormProps) {
  const { data: lists } = useShoppingLists();
  const { data: orders } = useShoppingOrders();
  const { context } = useTaskContext();
  const { setList, pending } = useSetOrderList();
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listOptions = unarchived(lists ?? [])
    .filter((list) => list.id !== order?.shoppingListId && !shoppingListClosed(list, context))
    .map((list) => ({ value: list.id, label: list.label }));
  const listLabel = (id: string | null) => lists?.find((list) => list.id === id)?.label;
  const orderOptions = (orders ?? [])
    .filter((item) => item.shoppingListId !== shoppingListId && !orderArchived(item, lists))
    .map((item) => ({ value: item.id, label: item.shoppingListId ? `${item.label} · ${listLabel(item.shoppingListId) ?? ''}` : item.label }));
  /**
   * Attaches the order chosen, or to the list chosen.
   * @returns {void}
   */
  const submit = () => {
    if (!chosen) {
      setError(order ? 'Choisissez une liste d’achats.' : 'Choisissez une commande.');
      return;
    }
    if (order) setList(order, chosen, onDone);
    else setList({ id: chosen, shoppingListId: orders?.find((item) => item.id === chosen)?.shoppingListId ?? null }, shoppingListId!, onDone);
  };
  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed">
        {order
          ? 'Ses éléments deviennent des éléments de la liste choisie (un produit déjà sur la liste garde sa propre ligne) ; elle garde son projet, son mouvement et ses livraisons.'
          : 'Ses éléments deviennent des éléments de cette liste (un produit déjà sur la liste garde sa propre ligne) ; une commande d’une autre liste la quitte.'}
      </Text>
      <Select
        data-autofocus
        label={order ? 'Liste d’achats' : 'Commande'}
        required
        searchable
        nothingFoundMessage={order ? 'Aucune liste d’achats ouverte' : 'Aucune commande'}
        data={order ? listOptions : orderOptions}
        value={chosen}
        error={error}
        onChange={(value) => {
          setChosen(value);
          setError(null);
        }}
      />
      <FormActions onCancel={onDone} submitLabel="Rattacher" onSubmit={submit} loading={pending} />
    </Stack>
  );
}
