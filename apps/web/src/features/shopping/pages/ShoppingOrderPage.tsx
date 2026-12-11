import { Anchor, Group, Text } from '@mantine/core';
import { ArrowSquareOutIcon, BankIcon, ListChecksIcon } from '@phosphor-icons/react';
import { Link, useNavigate, useParams } from 'react-router';
import { PAGES, SHOPPING_ORDERS_PATH, shoppingListPath } from '../../../app/pages';
import { EXTERNAL_LINK } from '../../../components/actions/link-props';
import { removeItemsAction } from '../lib/remove-items';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { DetailNotFound } from '../../../components/feedback/DetailNotFound';
import { TableSkeleton } from '../../../components/feedback/Skeletons';
import { ItemBadge } from '../../../components/items/ItemBadge';
import * as fmt from '../../../lib/format';
import { countOf, plural } from '../../../lib/text';
import { useShoppingData, useShoppingLists, useShoppingMutations, type ShoppingItem } from '../api';
import { useOrderMutations, useShoppingOrders } from '../api/orders';
import { OrderActionsMenu } from '../components/OrderActions';
import { OrderDeliveries } from '../components/OrderDeliveries';
import { ShoppingItemsTable } from '../components/ShoppingItemsTable';
import { ShoppingDetail } from '../components/ShoppingDetail';
import { orderEstimate, SHARED_AMOUNT } from '../lib/order-format';
import { listClosed, shoppingProgress } from '../lib/shopping-format';
import { useTaskContext } from '../../tasks/hooks/use-task-context';

/**
 * Page of an order: its store, day, number, link, its list and the treasury entry paying it in its header; its items
 * (those of its list it orders, or its own: products added directly), ticked as bought, changed in place, put in the
 * stock; its deliveries with their states. An archived order (without list), or an order of an archived list, is read
 * only; of a closed list, its items stay
 * read only but bought, its deliveries received.
 * @returns {JSX.Element} Page.
 */
export function ShoppingOrderPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: orders, isPending } = useShoppingOrders();
  const { data: lists } = useShoppingLists();
  const { data } = useShoppingData();
  const { context } = useTaskContext();
  const mutations = useShoppingMutations();
  const { updateOrder } = useOrderMutations();
  const order = orders?.find((item) => item.id === id);

  if (isPending) return <TableSkeleton rows={4} />;
  if (!order) return <DetailNotFound what="Cette commande" feminine backTo={SHOPPING_ORDERS_PATH} backLabel="Commandes" />;

  const list = lists?.find((item) => item.id === order.listId);
  // Archived (an order without list), or its list: read only.
  const archived = order.archived || Boolean(list?.archived);
  // Its list closed (by hand or with its tasks) or archived: its items read only.
  const readOnly = archived || Boolean(list && listClosed(list, context));
  const store = data?.shoppingStores.find((item) => item.id === order.storeId);
  const { bought, total: required } = shoppingProgress(order.items);
  const estimate = orderEstimate(order);

  /**
   * « Retirer de la commande » of items, on one row or a selection, confirmed: an item of the list stays on it, not
   * ordered; an item of the order only is deleted for good.
   * @param {readonly ShoppingItem[]} rows Items.
   * @param {() => void} [clear] Clears the selection once done. Optional.
   * @returns {SelectionAction} Action.
   */
  const removeAction = (rows: readonly ShoppingItem[], clear?: () => void): SelectionAction => {
    const named = rows.length === 1 ? `« ${rows[0].label} »` : countOf(rows.length, 'élément');
    const ids = new Set(rows.map((row) => row.id));
    return order.listId
      ? removeItemsAction(
          rows,
          {
            label: 'Retirer de la commande',
            risks: `${named} ${plural(rows.length, 'sera retiré', 'seront retirés')} de la commande et de sa livraison ; ${plural(rows.length, 'il reste', 'ils restent')} sur la liste.`,
            remove: () => updateOrder.mutateAsync({ id: order.id, input: { itemIds: order.items.filter((row) => !ids.has(row.id)).map((row) => row.id) } }),
          },
          clear,
        )
      : removeItemsAction(
          rows,
          {
            label: 'Retirer de la commande',
            risks: `${named} ${plural(rows.length, 'sera supprimé', 'seront supprimés')} définitivement, avec ce qui y est noté (achat, prix, date de péremption, livraison).`,
            remove: (item) => mutations.deleteItem.mutateAsync({ id: item.id }),
          },
          clear,
        );
  };

  return (
    <ShoppingDetail
      back={{ to: SHOPPING_ORDERS_PATH, label: 'Commandes' }}
      title={order.label}
      badges={
        <Group gap="xs">
          {store && <ItemBadge item={store} />}
          {archived && <ArchivedBadge feminine />}
        </Group>
      }
      subtitle={
        <Group gap="md">
          <Text size="sm" c="dimmed">
            Passée le {fmt.day(order.date)}
            {order.number && ` · n° ${order.number}`}
          </Text>
          {order.url && (
            <Anchor href={order.url} {...EXTERNAL_LINK} size="sm">
              Voir sur le site <ArrowSquareOutIcon aria-hidden style={{ verticalAlign: 'middle' }} />
            </Anchor>
          )}
          {list && (
            <Group gap={4} wrap="nowrap">
              <ListChecksIcon aria-hidden size={14} />
              <Anchor component={Link} to={shoppingListPath(list.id)} size="sm">
                {list.label}
              </Anchor>
            </Group>
          )}
          {order.entry && (
            <Group gap={4} wrap="nowrap">
              <BankIcon aria-hidden size={14} />
              <Anchor component={Link} to={PAGES.treasury.path} size="sm">
                {order.entry.label} · {fmt.money(order.entry.amount)} · {fmt.day(order.entry.date)}
                {order.entryShared && ` (${SHARED_AMOUNT} : ce mouvement paie aussi une autre commande)`}
              </Anchor>
            </Group>
          )}
          <Text size="sm" c="dimmed">
            {bought} sur {required} {plural(bought, 'acheté')}
            {estimate > 0 && ` · ${fmt.money(estimate)} estimés`}
          </Text>
        </Group>
      }
      actions={!list?.archived && <OrderActionsMenu order={order} header onDeleted={() => navigate(SHOPPING_ORDERS_PATH)} />}
    >

      <ShoppingItemsTable
        items={order.items}
        target={{ orderId: order.id }}
        elsewhere={list?.items.filter((item) => item.orderId !== order.id)}
        tableKey="shopping-order"
        title={order.label}
        readOnly={readOnly}
        archived={archived}
        deliveries={order.deliveries}
        removeAction={removeAction}
        empty={order.listId ? 'Aucun élément : choisissez ceux de la liste qu’elle commande (« Modifier la commande »), ou ajoutez des produits.' : 'La commande est vide : ajoutez ses produits ou d’autres éléments.'}
      />

      <OrderDeliveries order={order} readOnly={archived} />
    </ShoppingDetail>
  );
}
