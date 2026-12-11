import type { ShoppingDeliveryInput, ShoppingOrderInput, ShoppingPurchaseInput, ShoppingReturnInput } from '@ordo/shared';
import { type QueryKey, useQuery } from '@tanstack/react-query';
import { shoppingKey, shoppingOrdersKey, stockKey } from '../../../api/query-keys';
import { useInvalidatingMutation, writeInLists } from '../../../api/mutation';
import { execute } from '../../../api/graphql-client';
import { graphql } from '../../../graphql';
import { replacedById } from '../../../lib/sets';
import { treasuryKey } from '../../treasury/api';
import { orderTouchedKeys } from '../lib/touched-keys';
import { patchOrders, type ShoppingOrder } from './index';

/** A delivery of an order, as the cache holds it. */
export type ShoppingDelivery = ShoppingOrder['deliveries'][number];

graphql(`
  fragment ShoppingDeliveryFields on ShoppingDelivery {
    id
    orderId
    label
    trackingUrl
    pickup
    windowFrom
    windowTo
    address
    lat
    lon
    receivedAt
    position
  }
`);

graphql(`
  fragment ShoppingPaidEntryFields on TreasuryEntry {
    id
    date
    label
    amount
  }
`);

graphql(`
  fragment ShoppingOrderFields on ShoppingOrder {
    id
    label
    listId
    storeId
    date
    number
    url
    entryId
    entry {
      ...ShoppingPaidEntryFields
    }
    entryShared
    archived
    createdAt
  }
`);

const ShoppingOrdersDocument = graphql(`
  query ShoppingOrders {
    shoppingOrders {
      ...ShoppingOrderFields
      deliveries {
        ...ShoppingDeliveryFields
      }
      items {
        ...ShoppingItemFields
      }
    }
  }
`);

const CreateOrder = graphql(`
  mutation CreateShoppingOrder($listId: ID, $input: ShoppingOrderInput!) {
    createShoppingOrder(listId: $listId, input: $input)
  }
`);
const UpdateOrder = graphql(`
  mutation UpdateShoppingOrder($id: ID!, $input: ShoppingOrderPatch!) {
    updateShoppingOrder(id: $id, input: $input) {
      ...ShoppingOrderFields
    }
  }
`);
const DeleteOrder = graphql(`
  mutation DeleteShoppingOrder($id: ID!) {
    deleteShoppingOrder(id: $id)
  }
`);
const AttachEntry = graphql(`
  mutation AttachShoppingOrderEntry($id: ID!, $entryId: ID) {
    attachShoppingOrderEntry(id: $id, entryId: $entryId)
  }
`);
const CreateDelivery = graphql(`
  mutation CreateShoppingDelivery($orderId: ID!, $input: ShoppingDeliveryInput!) {
    createShoppingDelivery(orderId: $orderId, input: $input)
  }
`);
const UpdateDelivery = graphql(`
  mutation UpdateShoppingDelivery($id: ID!, $input: ShoppingDeliveryPatch!) {
    updateShoppingDelivery(id: $id, input: $input) {
      ...ShoppingDeliveryFields
    }
  }
`);
const DeleteDelivery = graphql(`
  mutation DeleteShoppingDelivery($id: ID!) {
    deleteShoppingDelivery(id: $id)
  }
`);
const SetDeliveryReceived = graphql(`
  mutation SetShoppingDeliveryReceived($id: ID!, $received: Boolean!) {
    setShoppingDeliveryReceived(id: $id, received: $received)
  }
`);

const SetItemMissing = graphql(`
  mutation SetShoppingItemMissing($id: ID!, $missing: Boolean!) {
    setShoppingItemMissing(id: $id, missing: $missing)
  }
`);
const UpdatePurchase = graphql(`
  mutation UpdateShoppingPurchase($id: ID!, $input: ShoppingPurchasePatch!) {
    updateShoppingPurchase(id: $id, input: $input)
  }
`);
const SetItemReturn = graphql(`
  mutation SetShoppingItemReturn($id: ID!, $input: ShoppingReturnPatch!) {
    setShoppingItemReturn(id: $id, input: $input)
  }
`);
const CancelItemReturn = graphql(`
  mutation CancelShoppingItemReturn($id: ID!) {
    cancelShoppingItemReturn(id: $id)
  }
`);

/**
 * Orders, latest first (by their day), with their items and deliveries: all of them; those of a list are read from them.
 * @returns {UseQueryResult} Query state.
 */
export function useShoppingOrders() {
  return useQuery({ queryKey: shoppingOrdersKey, queryFn: async () => (await execute(ShoppingOrdersDocument)).shoppingOrders });
}

/**
 * Mutation refreshing the shopping (lists and orders) once done, and what else it changes.
 * @param {(variables: V) => Promise<R>} fn Request.
 * @param {readonly QueryKey[]} [also] Other queries it changes. Optional. Default = none.
 * @returns {UseMutationResult<R, Error, V>} Mutation.
 */
function useOrderMutation<V, R>(fn: (variables: V) => Promise<R>, also: readonly QueryKey[] = []) {
  return useInvalidatingMutation(fn, { invalidate: [shoppingKey, ...also] });
}

/**
 * Mutations of the orders and their deliveries.
 * @returns {object} Mutations.
 */
export function useOrderMutations() {
  return {
    // Its items leave their lists' rows ordered.
    createOrder: useOrderMutation(async ({ listId, input }: { listId: string | null; input: ShoppingOrderInput }) => (await execute(CreateOrder, { listId, input })).createShoppingOrder),
    // Some fields of an order: written from the answer; its items, the lists and orders reloaded.
    updateOrder: useInvalidatingMutation(async (variables: { id: string; input: Partial<ShoppingOrderInput> }) => (await execute(UpdateOrder, variables)).updateShoppingOrder, {
      invalidate: ({ input }) => orderTouchedKeys(input),
      holds: [shoppingOrdersKey],
      written: (client, saved) => writeInLists(client, shoppingOrdersKey, saved, true),
    }),
    deleteOrder: useOrderMutation(async ({ id }: { id: string }) => (await execute(DeleteOrder, { id })).deleteShoppingOrder),
    // The entry gets lines of split.
    attachEntry: useOrderMutation(async (variables: { id: string; entryId: string | null }) => (await execute(AttachEntry, variables)).attachShoppingOrderEntry, [treasuryKey]),
    createDelivery: useOrderMutation(async (variables: { orderId: string; input: ShoppingDeliveryInput }) => (await execute(CreateDelivery, variables)).createShoppingDelivery),
    // Some fields of a delivery: written from the answer in its order; the items it brings, the lists and orders reloaded.
    updateDelivery: useInvalidatingMutation(async (variables: { id: string; input: Partial<ShoppingDeliveryInput> }) => (await execute(UpdateDelivery, variables)).updateShoppingDelivery, {
      invalidate: ({ input }) => orderTouchedKeys(input),
      holds: [shoppingOrdersKey],
      written: (client, delivery) => patchOrders(client, (order) => (order.id === delivery.orderId ? { ...order, deliveries: replacedById(order.deliveries, delivery) } : order)),
    }),
    deleteDelivery: useOrderMutation(async ({ id }: { id: string }) => (await execute(DeleteDelivery, { id })).deleteShoppingDelivery),
    // Its items bought: the stock too.
    setDeliveryReceived: useOrderMutation(async (variables: { id: string; received: boolean }) => (await execute(SetDeliveryReceived, variables)).setShoppingDeliveryReceived, [stockKey]),
  };
}

/**
 * Mutations of the reception and the return of an item, one field at a time: « Manquant », the quantity received, the
 * product received instead of its own, the return (its quantity, its refund) and its cancellation; the stock follows.
 * @returns {object} Mutations.
 */
export function useReceptionMutations() {
  return {
    // Bought, it is unticked: the stock too.
    setMissing: useOrderMutation(async (variables: { id: string; missing: boolean }) => (await execute(SetItemMissing, variables)).setShoppingItemMissing, [stockKey]),
    updatePurchase: useOrderMutation(async (variables: { id: string; input: Partial<ShoppingPurchaseInput> }) => (await execute(UpdatePurchase, variables)).updateShoppingPurchase, [stockKey]),
    setReturn: useOrderMutation(async (variables: { id: string; input: Partial<ShoppingReturnInput> }) => (await execute(SetItemReturn, variables)).setShoppingItemReturn, [stockKey]),
    cancelReturn: useOrderMutation(async ({ id }: { id: string }) => (await execute(CancelItemReturn, { id })).cancelShoppingItemReturn, [stockKey]),
  };
}
