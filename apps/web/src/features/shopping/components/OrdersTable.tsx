import { Anchor, Group, Text, Tooltip } from '@mantine/core';
import { ArrowSquareInIcon, ArrowSquareOutIcon, ListPlusIcon, PlusIcon, TruckIcon } from '@phosphor-icons/react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { shoppingListPath, shoppingOrderPath } from '../../../app/pages';
import { ActionButton } from '../../../components/actions/ActionButton';
import { IconAction } from '../../../components/actions/IconAction';
import { EXTERNAL_LINK } from '../../../components/actions/link-props';
import { StackedValues } from '../../../components/data-table/cells/StackedValues';
import { readOnlyCells } from '../../../components/data-table/table/data-table';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ItemBadge } from '../../../components/items/ItemBadge';
import { openFormPanel } from '../../../components/panels/panels';
import { useNow } from '../../../hooks/use-now';
import { useShoppingData, useShoppingLists } from '../api';
import { useShoppingOrders } from '../api/orders';
import { useOrderColumns } from '../hooks/use-order-columns';
import { deliveryStateBadge } from '../lib/delivery-format';
import { orderArchived, paidEntryText, SHARED_AMOUNT, SHARED_REASON } from '../lib/order-format';
import { useArchivedToggle } from '../../../hooks/use-archived-toggle';
import { ShowArchivedSwitch } from '../../../components/filters/ShowArchivedSwitch';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { OrderActionsMenu } from './OrderActions';
import { OrderForm } from './OrderForm';
import { AttachOrderForm } from './AttachOrderForm';
import { ORDERS_START_FOOTER } from '../lib/start-footers';
import { shoppingOfProjects } from '../lib/shopping-format';

interface OrdersTableProps {
  /** List whose orders are shown (a new one is of it); none: every order (a new one without list). Optional. */
  shoppingListId?: string;
  /** Nothing changed (its list archived). Optional. Default = false. */
  readOnly?: boolean;
  /** Why no order is made now (its list a draft): « Nouvelle commande » and « Ajouter une commande existante… » disabled, the reason as their hint. Optional. Default = none. */
  refusal?: string;
  /** Project of the page (its views). Optional. */
  projectId?: string;
  /** Projects (a project and its sub-projects) whose orders are shown, by their own project. Optional. */
  projectIds?: ReadonlySet<string>;
  /** Project a new order is put in at first (that of the page, not archived). Optional. */
  createProjectId?: string;
}

/**
 * Orders, the data table of every table, latest first: each with its store, its day, the states of its deliveries
 * (read each minute), its amount (« partagé » when its entry pays another order too, out of the totals); the archived ones (without
 * list) hidden until « Afficher les archivées »; opened on its page, its actions in its menu; a new one placed (of the list, or without
 * list, in the project of the page). On the page of a list, its orders only, without the column of the list; on the page
 * of a project, those of the project and of its sub-projects (by their own project).
 * @param {OrdersTableProps} props Component props.
 * @returns {JSX.Element} Table.
 */
export function OrdersTable({ shoppingListId, readOnly = false, refusal, projectId, projectIds, createProjectId }: OrdersTableProps) {
  const { data: orders, isPending } = useShoppingOrders();
  const { data } = useShoppingData();
  const { data: lists } = useShoppingLists();
  // The states of the deliveries follow the time (late once their period has passed).
  const now = useNow(true, 60_000);
  const columns = useOrderColumns({ withList: !shoppingListId, now });
  const scoped = useMemo(() => {
    const ofList = (orders ?? []).filter((order) => !shoppingListId || order.shoppingListId === shoppingListId);
    return projectIds ? shoppingOfProjects(ofList, projectIds) : ofList;
  }, [orders, shoppingListId, projectIds]);
  // The archived orders (without list) hidden until asked.
  const { shown: rows, toggle: archivedToggle } = useArchivedToggle(scoped);
  const view = useDataView({ tableKey: shoppingListId ? 'shopping-list-orders' : 'shopping-orders', projectId: projectId ?? null, columns, rows, title: 'Commandes', startFooter: ORDERS_START_FOOTER, getKey: (order) => order.id });
  const stores = data?.shoppingStores ?? [];
  // Archived, or of an archived list: read only.
  const listArchived = (listOf: string | null) => orderArchived({ archived: false, shoppingListId: listOf }, lists);
  return (
    <DataTable
      view={view}
      getKey={(order) => order.id}
      loading={isPending}
      framed
      verticalSpacing="xs"
      bar={{
        searchLabel: 'Rechercher une commande',
        manualText: 'Sans tri : les commandes les plus récentes d’abord.',
        actions: (
          <Group gap="md">
            {!shoppingListId && <ShowArchivedSwitch {...archivedToggle} label="Afficher les archivées" />}
            {!readOnly && shoppingListId && (
              <ActionButton priority="secondary" icon={<ListPlusIcon aria-hidden />} disabled={Boolean(refusal)} hint={refusal} onClick={() => openFormPanel('Ajouter une commande existante', (close) => <AttachOrderForm shoppingListId={shoppingListId} onDone={close} />)}>
                Ajouter une commande existante…
              </ActionButton>
            )}
            {!readOnly && (
              <ActionButton icon={<PlusIcon aria-hidden />} disabled={Boolean(refusal)} hint={refusal} onClick={() => openFormPanel('Nouvelle commande', (close) => <OrderForm shoppingListId={shoppingListId ?? null} projectId={createProjectId ?? null} onDone={close} />)}>
                Nouvelle commande
              </ActionButton>
            )}
          </Group>
        ),
      }}
      empty={<EmptyState icon={<TruckIcon aria-hidden />} message={shoppingListId ? 'Aucune commande : commandez des éléments de la liste à un magasin.' : projectIds ? 'Aucune commande : une commande du projet s’affiche ici.' : 'Aucune commande pour le moment.'} />}
      cells={(order) => {
        const list = lists?.find((item) => item.id === order.shoppingListId);
        return {
          ...readOnlyCells(columns, order),
          label: (
            <Group gap="xs" wrap="nowrap">
              <Anchor component={Link} to={shoppingOrderPath(order.id)} size="sm" fw={600}>
                {order.label}
              </Anchor>
              {order.archived && <ArchivedBadge feminine size="sm" />}
              {order.url && (
                <IconAction label="Ouvrir la commande sur le site du magasin" component="a" href={order.url} {...EXTERNAL_LINK} size="sm" item={order.label}>
                  <ArrowSquareOutIcon aria-hidden />
                </IconAction>
              )}
            </Group>
          ),
          list: list && (
            <Group gap="xs" wrap="nowrap">
              <Anchor component={Link} to={shoppingListPath(list.id)} size="sm">
                {list.label}
              </Anchor>
              <ArrowSquareInIcon aria-hidden size={14} />
            </Group>
          ),
          store: <ItemBadge item={stores.find((store) => store.id === order.storeId)} />,
          // Paid by an entry that pays another list or order too: « partagé » instead of its amount (the money cell otherwise).
          ...(order.entry &&
            order.entryShared && {
              amount: (
                <Tooltip label={`${paidEntryText(order.entry)} : ${SHARED_REASON}.`}>
                  <Text span size="sm" c="dimmed">
                    {SHARED_AMOUNT}
                  </Text>
                </Tooltip>
              ),
            }),
          deliveries: (
            <StackedValues>
              {order.deliveries.map((delivery) => (
                <ItemBadge key={delivery.id} size="sm" variant="light" item={deliveryStateBadge(delivery, now)} />
              ))}
            </StackedValues>
          ),
        };
      }}
      actions={(order) =>
        !listArchived(order.shoppingListId) && (
          <Group justify="flex-end">
            <OrderActionsMenu order={order} />
          </Group>
        )
      }
      isArchived={(order) => orderArchived(order, lists)}
    />
  );
}
