import { LinkBreakIcon, ListPlusIcon, PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react';
import { ActionsMenu, type RowMenuEntry } from '../../../components/actions/ActionsMenu';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { openFormPanel } from '../../../components/panels/panels';
import { countWith } from '../../../lib/text';
import type { ShoppingOrder } from '../api';
import { useOrderMutations } from '../api/orders';
import { shoppingKey } from '../api';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { entryAction } from './entry-action';
import { OrderForm } from './OrderForm';
import { AttachOrderForm } from './AttachOrderForm';
import { useSetOrderList } from '../hooks/use-set-order-list';

/**
 * Actions of an order, from its page or from the table of the orders: change it, attach it to a shopping list (or to
 * another one) or detach it from its list (its items follow it), attach it to the treasury entry paying it or detach it, archive or restore it (an order without list: one of a list follows its list), delete it. Archived:
 * « Restaurer » and « Supprimer » only.
 * @param {ShoppingOrder} order Order.
 * @param {() => void} [onDeleted] After it is deleted (leaves its page). Optional.
 * @returns {RowMenuEntry[]} Actions.
 */
function useOrderActions(order: ShoppingOrder, onDeleted?: () => void): RowMenuEntry[] {
  const { attachEntry, deleteOrder } = useOrderMutations();
  const { setList } = useSetOrderList();
  const setArchived = useSetArchived('SHOPPING_ORDER', [shoppingKey]);
  const own = order.shoppingListId ? 0 : order.items.length;
  const archive: RowMenuEntry[] = order.shoppingListId ? [] : [archiveEntry({ archived: order.archived, type: 'Commande', label: order.label, feminine: true }, setArchived, order.id)];
  const remove: RowMenuEntry = {
    label: 'Supprimer',
    icon: <TrashIcon aria-hidden />,
    danger: true,
    onClick: () =>
      confirmDestructive({
        title: 'Supprimer la commande',
        risks: `« ${order.label} » et ses livraisons seront supprimées définitivement${own ? `, avec ${countWith(own, 'élément', ['son', 'ses'])}` : order.shoppingListId ? ' ; ses éléments restent sur la liste, sans commande' : ''}. La répartition d’un mouvement rattaché ne change pas.`,
        run: () => deleteOrder.mutateAsync({ id: order.id }).then(() => onDeleted?.()),
        done: 'Commande supprimée.',
      }),
  };
  if (order.archived) return [...archive, remove];
  return [
    { label: 'Modifier la commande', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openFormPanel('Modifier la commande', (close) => <OrderForm shoppingListId={order.shoppingListId} order={order} onDone={close} />) },
    {
      label: 'Rattacher à une liste d’achats…',
      icon: <ListPlusIcon aria-hidden />,
      onClick: () => openFormPanel('Rattacher à une liste d’achats', (close) => <AttachOrderForm order={order} onDone={close} />),
    },
    ...(order.shoppingListId ? [{ label: 'Détacher de la liste', icon: <LinkBreakIcon aria-hidden />, onClick: () => setList(order, null) }] : []),
    entryAction({ kind: 'order', payer: order, attach: attachEntry }),
    'divider',
    ...archive,
    remove,
  ];
}

interface OrderActionsMenuProps {
  order: ShoppingOrder;
  /** In the header of the order's page (a bordered button). Optional. Default = false. */
  header?: boolean;
  /** After the order is deleted (leaves its page). Optional. */
  onDeleted?: () => void;
}

/**
 * Menu of the actions of an order (the menu of every row, and of its page).
 * @param {OrderActionsMenuProps} props Component props.
 * @returns {JSX.Element} Menu.
 */
export function OrderActionsMenu({ order, header = false, onDeleted }: OrderActionsMenuProps) {
  return <ActionsMenu about={`la commande « ${order.label} »`} items={useOrderActions(order, onDeleted)} {...(header ? { variant: 'light' as const, size: 'input-sm' } : {})} />;
}
