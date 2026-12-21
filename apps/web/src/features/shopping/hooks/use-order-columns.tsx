import { DELIVERY_STATE_LABELS, DELIVERY_STATES } from '@ordo/shared';
import { useMemo } from 'react';
import { BADGE_COLUMN, multiValues, STACKED_COLUMN, type DataColumn } from '../../../components/data-table/table/data-table';
import { itemChoices } from '../../../components/items/item-look';
import * as fmt from '../../../lib/format';
import { useShoppingData, useShoppingLists, type ShoppingOrder, type ShoppingStore } from '../api';
import { deliveryStateBadge } from '../lib/delivery-format';
import { orderEstimate, paidAmountColumn } from '../lib/order-format';
import { contextProjectNames, projectColumn } from '../../projects/lib/project-column';
import { useTaskContext, type TaskContext } from '../../tasks/hooks/use-task-context';

/**
 * States of the deliveries of an order, read at an instant (each once, in the order of the states).
 * @param {ShoppingOrder} order Order.
 * @param {number} now Now (ms).
 * @returns {string[]} States (`DeliveryStateKind`).
 */
export const orderDeliveryStates = (order: ShoppingOrder, now: number): string[] => {
  const kinds = new Set(order.deliveries.map((delivery) => deliveryStateBadge(delivery, now).id));
  return DELIVERY_STATES.filter((kind) => kinds.has(kind));
};

/**
 * Columns of the table of the orders: its name, its list (left out on the page of a list), its project, its store, its
 * day, its number, the states of its deliveries, its amount (the entry paying it alone; « partagé » when it pays another order too, out of the
 * totals) and the estimate of its items, its items.
 * @param {{ withList: boolean, now: number }} options Whether the list is shown, and now (the states of the deliveries).
 * @returns {DataColumn<ShoppingOrder>[]} Columns.
 */
export function useOrderColumns({ withList, now }: { withList: boolean; now: number }): DataColumn<ShoppingOrder>[] {
  const { data } = useShoppingData();
  const { data: lists } = useShoppingLists();
  const { context } = useTaskContext();
  return useMemo(() => orderColumns({ stores: data?.shoppingStores ?? [], lists: lists ?? [], withList, now, context }), [data, lists, withList, now, context]);
}

/**
 * Columns of the table of the orders (see `useOrderColumns`), from what they read.
 * @param {{ stores: readonly ShoppingStore[], lists: readonly { id: string, label: string }[], withList: boolean, now: number, context?: TaskContext | null }} env Stores, lists, whether the list is shown, now, names of the projects (none: while they load).
 * @returns {DataColumn<ShoppingOrder>[]} Columns.
 */
export function orderColumns({
  stores,
  lists,
  withList,
  now,
  context = null,
}: {
  stores: readonly ShoppingStore[];
  lists: readonly { id: string; label: string }[];
  withList: boolean;
  now: number;
  context?: TaskContext | null;
}): DataColumn<ShoppingOrder>[] {
  const storeName = (order: ShoppingOrder) => stores.find((store) => store.id === order.storeId)?.label ?? '';
  const listName = (order: ShoppingOrder) => lists.find((list) => list.id === order.shoppingListId)?.label ?? '';
  const columns: (DataColumn<ShoppingOrder> | null)[] = [
    { id: 'label', required: true, label: 'Commande', size: 240, locked: true, sortValue: (order) => order.label, text: (order) => order.label },
    withList ? { id: 'shoppingList', label: 'Liste d’achats', size: 200, groupable: true, sortValue: (order) => listName(order) || null, text: listName } : null,
    projectColumn<ShoppingOrder>(contextProjectNames(context), (order) => order.projectId ?? null, { bulk: false, hiddenByDefault: true }),
    {
      id: 'store',
      label: 'Magasin',
      size: 160,
      groupable: true,
      ...BADGE_COLUMN,
      sortValue: (order) => storeName(order) || null,
      text: storeName,
      filter: { kind: 'choice', value: (order) => order.storeId ?? null, options: itemChoices(stores) },
    },
    { id: 'date', label: 'Passée le', size: 110, sortValue: (order) => order.date, text: (order) => fmt.day(order.date), filter: { kind: 'date', value: (order) => order.date } },
    { id: 'number', label: 'Numéro', size: 120, hiddenByDefault: true, sortValue: (order) => order.number ?? null, text: (order) => order.number ?? '' },
    {
      id: 'deliveries',
      label: 'Livraisons',
      size: 200,
      groupable: false,
      ...STACKED_COLUMN,
      ...multiValues((order) => order.deliveries.map((delivery) => deliveryStateBadge(delivery, now).label)),
      filter: {
        kind: 'choices',
        value: (order) => orderDeliveryStates(order, now),
        options: DELIVERY_STATES.map((kind) => ({ value: kind, label: DELIVERY_STATE_LABELS[kind] })),
      },
    },
    paidAmountColumn<ShoppingOrder>(),
    {
      id: 'estimate',
      label: 'Total estimé',
      size: 120,
      numeric: true,
      hiddenByDefault: true,
      sortValue: (order) => orderEstimate(order) || null,
      text: (order) => fmt.money(orderEstimate(order)),
      formatTotal: fmt.money,
    },
    {
      id: 'itemCount',
      label: 'Éléments',
      size: 90,
      numeric: true,
      sortValue: (order) => order.items.length,
      text: (order) => fmt.count(order.items.length),
      filter: { kind: 'number', value: (order) => order.items.length },
    },
  ];
  return columns.filter((column): column is DataColumn<ShoppingOrder> => column !== null);
}
