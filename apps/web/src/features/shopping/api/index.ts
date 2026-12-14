import { expiringLotsKey, listsKey, shoppingCategoryUsageKey, shoppingDataKey, shoppingKey, shoppingListsKey, shoppingOrdersKey, shoppingUnitUsageKey, stockKey, treasuryKey } from '../../../api/query-keys';
import { itemTouchedKeys, shoppingListTouchedKeys } from '../lib/touched-keys';
import type { QueryClient } from '@tanstack/react-query';
import { touchedKeys, useInvalidatingMutation, writeInLists } from '../../../api/mutation';
import { patchedById } from '../../../lib/sets';
import type { ItemTarget, ProductStockInput, ShoppingCategoryInput, ShoppingItemInput, ShoppingProductInput, ShoppingStoreInput, ShoppingUnitInput } from '@ordo/shared';
import { useQuery } from '@tanstack/react-query';
import { moveInTree } from '../../../components/tree/category-tree';
import { graphql } from '../../../graphql';
import type { ShoppingDataQuery, ShoppingListsQuery, ShoppingOrdersQuery } from '../../../graphql/graphql';
import { execute } from '../../../api/graphql-client';

export type ShoppingCategory = ShoppingDataQuery['shoppingCategories'][number];
export type ShoppingStore = ShoppingDataQuery['shoppingStores'][number];
export type ShoppingStorage = ShoppingDataQuery['shoppingStorages'][number];
export type ShoppingUnit = ShoppingDataQuery['shoppingUnits'][number];
export type ShoppingProduct = ShoppingDataQuery['shoppingProducts'][number];
export type ShoppingList = ShoppingListsQuery['shoppingLists'][number];
export type ShoppingItem = ShoppingList['items'][number];

export { shoppingKey, shoppingListsKey, shoppingOrdersKey };

/** An order, with its items and deliveries, as the cache holds it. */
export type ShoppingOrder = ShoppingOrdersQuery['shoppingOrders'][number];

graphql(`
  fragment ShoppingProductFields on ShoppingProduct {
    id
    archived
    label
    categoryId
    storeId
    url
    note
    unitId
    unit
    unitPrice
    perishable
    storageId
    renewal
    missing
    stockThreshold
    lastPurchasedAt
    lastPrice
    memberIds
    relationIds
    stockTracked
    consumable
    autoStock
    stockLocationId
    updatedAt
  }
`);

graphql(`
  fragment ShoppingItemFields on ShoppingItem {
    id
    shoppingListId
    orderId
    productId
    label
    categoryId
    storeId
    url
    note
    quantity
    unitId
    unit
    unitPrice
    perishable
    storageId
    expiresAt
    purchasedAt
    optional
    deliveryId
    missingFromDelivery
    replacementId
    returnedAt
    returnedQuantity
    refundEntryId
    refundEntry {
      id
      date
      label
      amount
    }
    listSources {
      id
      listId
      label
      quantity
      needed
    }
    covered
    typedQuantity
    computedQuantity
    position
    memberIds
    relationIds
  }
`);

const ShoppingDataDocument = graphql(`
  query ShoppingData {
    shoppingCategories {
      id
      archived
      label
      color
      iconUrl
      parentId
      position
    }
    shoppingStorages {
      id
      archived
      label
      color
      iconUrl
      position
    }
    shoppingUnits {
      id
      archived
      label
      iconUrl
      position
    }
    shoppingStores {
      id
      archived
      label
      color
      iconUrl
      position
    }
    shoppingProducts {
      ...ShoppingProductFields
    }
  }
`);

const ShoppingListsDocument = graphql(`
  query ShoppingLists($taskId: ID) {
    shoppingLists(taskId: $taskId) {
      id
      archived
      label
      taskIds
      closed
      closedAt
      createdAt
      entryId
      entry {
        ...ShoppingPaidEntryFields
      }
      entryShared
      payment
      items {
        ...ShoppingItemFields
      }
    }
  }
`);

const CreateCategory = graphql(`
  mutation CreateShoppingCategory($input: ShoppingCategoryInput!) {
    createShoppingCategory(input: $input)
  }
`);
const UpdateCategory = graphql(`
  mutation UpdateShoppingCategory($id: ID!, $input: ShoppingCategoryPatch!) {
    updateShoppingCategory(id: $id, input: $input)
  }
`);
const DeleteCategory = graphql(`
  mutation DeleteShoppingCategory($id: ID!) {
    deleteShoppingCategory(id: $id)
  }
`);
const MoveCategory = graphql(`
  mutation MoveShoppingCategory($id: ID!, $parentId: ID, $index: Int) {
    moveShoppingCategory(id: $id, parentId: $parentId, index: $index)
  }
`);
const CreateUnit = graphql(`
  mutation CreateShoppingUnit($input: LabelInput!) {
    createShoppingUnit(input: $input) {
      id
    }
  }
`);
const UpdateUnit = graphql(`
  mutation UpdateShoppingUnit($id: ID!, $input: LabelPatch!) {
    updateShoppingUnit(id: $id, input: $input) {
      id
    }
  }
`);
const DeleteUnit = graphql(`
  mutation DeleteShoppingUnit($id: ID!) {
    deleteShoppingUnit(id: $id)
  }
`);

const CreateStorage = graphql(`
  mutation CreateShoppingStorage($input: LabelColorInput!) {
    createShoppingStorage(input: $input) {
      id
    }
  }
`);
const UpdateStorage = graphql(`
  mutation UpdateShoppingStorage($id: ID!, $input: LabelColorPatch!) {
    updateShoppingStorage(id: $id, input: $input) {
      id
    }
  }
`);
const DeleteStorage = graphql(`
  mutation DeleteShoppingStorage($id: ID!) {
    deleteShoppingStorage(id: $id)
  }
`);
const DuplicateItem = graphql(`
  mutation DuplicateShoppingItem($id: ID!) {
    duplicateShoppingItem(id: $id)
  }
`);
const CreateStore = graphql(`
  mutation CreateShoppingStore($input: LabelColorInput!) {
    createShoppingStore(input: $input) {
      id
    }
  }
`);
const UpdateStore = graphql(`
  mutation UpdateShoppingStore($id: ID!, $input: LabelColorPatch!) {
    updateShoppingStore(id: $id, input: $input) {
      id
    }
  }
`);
const DeleteStore = graphql(`
  mutation DeleteShoppingStore($id: ID!) {
    deleteShoppingStore(id: $id)
  }
`);
const CreateProduct = graphql(`
  mutation CreateShoppingProduct($input: ShoppingProductInput!, $stock: ProductStockPatch) {
    createShoppingProduct(input: $input, stock: $stock)
  }
`);
const UpdateProduct = graphql(`
  mutation UpdateShoppingProduct($id: ID!, $input: ShoppingProductPatch!) {
    updateShoppingProduct(id: $id, input: $input) {
      ...ShoppingProductFields
    }
  }
`);
const SetProductsMissing = graphql(`
  mutation SetShoppingProductsMissing($ids: [ID!]!, $missing: Boolean!) {
    setShoppingProductsMissing(ids: $ids, missing: $missing)
  }
`);
const DeleteProduct = graphql(`
  mutation DeleteShoppingProduct($id: ID!) {
    deleteShoppingProduct(id: $id)
  }
`);
const CreateShoppingList = graphql(`
  mutation CreateShoppingList($label: String!, $taskIds: [ID!]!, $missing: Boolean!, $listIds: [ID!]) {
    createShoppingList(label: $label, taskIds: $taskIds, missing: $missing, listIds: $listIds) {
      id
      lists {
        added
        covered
      }
    }
  }
`);
const UpdateShoppingList = graphql(`
  mutation UpdateShoppingList($id: ID!, $label: String, $taskIds: [ID!]) {
    updateShoppingList(id: $id, label: $label, taskIds: $taskIds) {
      id
      label
      taskIds
      closed
    }
  }
`);
const SetShoppingListClosed = graphql(`
  mutation SetShoppingListClosed($id: ID!, $closed: Boolean!) {
    setShoppingListClosed(id: $id, closed: $closed)
  }
`);
const DuplicateShoppingList = graphql(`
  mutation DuplicateShoppingList($id: ID!) {
    duplicateShoppingList(id: $id)
  }
`);
const AttachEntry = graphql(`
  mutation AttachShoppingListEntry($id: ID!, $entryId: ID) {
    attachShoppingListEntry(id: $id, entryId: $entryId)
  }
`);
const DeleteShoppingList = graphql(`
  mutation DeleteShoppingList($id: ID!) {
    deleteShoppingList(id: $id)
  }
`);
const AddItem = graphql(`
  mutation AddShoppingItem($shoppingListId: ID, $orderId: ID, $input: ShoppingItemInput!) {
    addShoppingItem(shoppingListId: $shoppingListId, orderId: $orderId, input: $input)
  }
`);
const AddProducts = graphql(`
  mutation AddShoppingProducts($shoppingListId: ID, $orderId: ID, $productIds: [ID!]!) {
    addShoppingProducts(shoppingListId: $shoppingListId, orderId: $orderId, productIds: $productIds)
  }
`);
const UpdateItem = graphql(`
  mutation UpdateShoppingItem($id: ID!, $input: ShoppingItemPatch!) {
    updateShoppingItem(id: $id, input: $input) {
      ...ShoppingItemFields
    }
  }
`);
const SetItemPurchased = graphql(`
  mutation SetShoppingItemPurchased($id: ID!, $purchased: Boolean!) {
    setShoppingItemPurchased(id: $id, purchased: $purchased)
  }
`);
const SaveItemAsProduct = graphql(`
  mutation SaveShoppingItemAsProduct($id: ID!) {
    saveShoppingItemAsProduct(id: $id)
  }
`);
const DeleteItem = graphql(`
  mutation DeleteShoppingItem($id: ID!) {
    deleteShoppingItem(id: $id)
  }
`);

/**
 * Categories, stores, storage modes, units and the products.
 * @returns {UseQueryResult} Query state.
 */
export function useShoppingData() {
  return useQuery({ queryKey: shoppingDataKey, queryFn: () => execute(ShoppingDataDocument) });
}

/**
 * Count of each unit or category, by its id.
 * @param {{ id: string, count: number }[]} usage Rows in each.
 * @returns {Map<string, number>} Count by id.
 */
const usageMap = (usage: readonly { id: string; count: number }[]): Map<string, number> => new Map(usage.map((item) => [item.id, item.count]));

const ShoppingUnitUsageDocument = graphql(`
  query ShoppingUnitUsage {
    shoppingUnitUsage {
      id
      count
    }
  }
`);

const ShoppingCategoryUsageDocument = graphql(`
  query ShoppingCategoryUsage {
    shoppingCategoryUsage {
      id
      count
    }
  }
`);

/**
 * Rows in each unit of quantity (products, items of shopping lists, of the stock, of lists and of checklists).
 * @returns {UseQueryResult} Query state: count by unit id.
 */
export function useUnitUsage() {
  return useQuery({ queryKey: shoppingUnitUsageKey, queryFn: async () => usageMap((await execute(ShoppingUnitUsageDocument)).shoppingUnitUsage) });
}

/**
 * Rows in each category of the products, everywhere a category is given (products, items of shopping lists, of the
 * stock, of lists and of checklists).
 * @returns {UseQueryResult} Query state: count by category id.
 */
export function useCategoryUsage() {
  return useQuery({ queryKey: shoppingCategoryUsageKey, queryFn: async () => usageMap((await execute(ShoppingCategoryUsageDocument)).shoppingCategoryUsage) });
}


/**
 * Shopping lists, latest first: all, or those of a task.
 * @param {string | null} [taskId] Task. Optional.
 * @returns {UseQueryResult} Query state.
 */
export function useShoppingLists(taskId: string | null = null) {
  return useQuery({ queryKey: [...shoppingListsKey, taskId], queryFn: async () => (await execute(ShoppingListsDocument, { taskId })).shoppingLists });
}

/**
 * Mutation refreshing the shopping data (and the treasury, which a list may change) once done.
 * @param {(variables: V) => Promise<R>} fn Request.
 * @returns {UseMutationResult<R, Error, V>} Mutation.
 */
function useShoppingMutation<V, R>(fn: (variables: V) => Promise<R>) {
  return useInvalidatingMutation(fn, { invalidate: [shoppingKey] });
}

/**
 * Mutation shown at once in the cached shopping data (put back on failure), refreshed once done.
 * @param {(variables: V) => Promise<R>} fn Request.
 * @param {(queryClient: QueryClient, variables: V) => void} patch Change of the cache.
 * @returns {UseMutationResult<R, Error, V>} Mutation.
 */
function useOptimisticMutation<V, R>(fn: (variables: V) => Promise<R>, patch: (queryClient: QueryClient, variables: V) => void) {
  return useInvalidatingMutation(fn, { invalidate: [shoppingKey], optimistic: patch });
}

/**
 * Changes an item in the cached lists and orders.
 * @param {QueryClient} queryClient Query client.
 * @param {string} id Item id.
 * @param {(item: ShoppingItem) => ShoppingItem} change Change.
 * @returns {void}
 */
function patchItem(queryClient: QueryClient, id: string, change: (item: ShoppingItem) => ShoppingItem): void {
  patchShoppingLists(queryClient, (list) => ({ ...list, items: patchedById(list.items, id, change) }));
  patchOrders(queryClient, (order) => ({ ...order, items: patchedById(order.items, id, change) }));
}

/**
 * Changes products in the cached products.
 * @param {QueryClient} queryClient Query client.
 * @param {(product: ShoppingProduct) => ShoppingProduct | null} change Change (null: unchanged).
 * @returns {void}
 */
function patchProducts(queryClient: QueryClient, change: (product: ShoppingProduct) => ShoppingProduct | null): void {
  queryClient.setQueryData<ShoppingDataQuery>(shoppingDataKey, (data) => data && { ...data, shoppingProducts: data.shoppingProducts.map((product) => change(product) ?? product) });
}

/**
 * Label of a unit chosen, as the cache shows it: none for no unit; the label of the settings; nothing when the units
 * are not there (the label shown stays).
 * @param {QueryClient} client Query client.
 * @param {string | null} unitId Unit chosen.
 * @returns {{ unit?: string | null }} Label to show, or nothing.
 */
const unitLabelOf = (client: QueryClient, unitId: string | null): { unit?: string | null } => {
  if (!unitId) return { unit: null };
  const label = client.getQueryData<ShoppingDataQuery>(shoppingDataKey)?.shoppingUnits.find((unit) => unit.id === unitId)?.label;
  return label === undefined ? {} : { unit: label };
};

/**
 * Fields given of a product or an item as they are cached (empty texts as null; not perishable: no storage mode nor
 * date), shown at once before the answer.
 * @param {Partial<ShoppingItemInput>} input Fields given.
 * @param {QueryClient} client Query client (the units of the settings, for the label of a unit chosen).
 * @returns {object} Fields.
 */
const cached = (input: Partial<ShoppingItemInput>, client: QueryClient) => ({
  ...input,
  ...(input.url !== undefined && { url: input.url || null }),
  ...(input.note !== undefined && { note: input.note || null }),
  // Its unit and the label shown, from the units of the settings (not found there: the label shown kept until the answer).
  ...(input.unitId !== undefined && { unitId: input.unitId || null }),
  ...(input.unitId !== undefined && unitLabelOf(client, input.unitId || null)),
  ...(input.perishable === false && { storageId: null, expiresAt: null }),
});

/**
 * GraphQL variables of an item (people always given).
 * @param {ShoppingItemInput} input Item.
 * @returns {object} Variables.
 */
const itemVariables = (input: ShoppingItemInput) => ({ ...input, memberIds: input.memberIds ?? [], relationIds: input.relationIds ?? [] });

/**
 * Writes the lists of the cache with a change of each (all the lists of every query: of a task, or all).
 * @param {QueryClient} queryClient Query client.
 * @param {(list: ShoppingList) => ShoppingList} change Change of a list.
 * @returns {void}
 */
export function patchShoppingLists(queryClient: QueryClient, change: (list: ShoppingList) => ShoppingList): void {
  queryClient.setQueriesData<ShoppingList[]>({ queryKey: shoppingListsKey }, (lists) => lists?.map(change));
}

/**
 * Writes the orders of the cache with a change of each.
 * @param {QueryClient} queryClient Query client.
 * @param {(order: ShoppingOrder) => ShoppingOrder} change Change of an order.
 * @returns {void}
 */
export function patchOrders(queryClient: QueryClient, change: (order: ShoppingOrder) => ShoppingOrder): void {
  queryClient.setQueriesData<ShoppingOrder[]>({ queryKey: shoppingOrdersKey }, (orders) => orders?.map(change));
}


/**
 * GraphQL variables of a product (people always given; renewed regularly and without threshold by default).
 * @param {ShoppingProductInput} input Product.
 * @returns {object} Variables.
 */
const productVariables = (input: ShoppingProductInput) => ({ ...itemVariables(input), renewal: input.renewal ?? 'REGULAR', missing: input.missing, stockThreshold: input.stockThreshold ?? null });

/**
 * Variables of a request on a shopping list or an order (`shoppingListId` and `orderId`, the other one null).
 * @param {ItemTarget} target Shopping list or order.
 * @returns {{ shoppingListId: string | null, orderId: string | null }} Variables.
 */
export const targetVariables = (target: ItemTarget): { shoppingListId: string | null; orderId: string | null } => ({
  shoppingListId: target.shoppingListId ?? null,
  orderId: target.orderId ?? null,
});

/**
 * Mutations of the shopping lists, their items, the products and their categories, stores, storage modes and units.
 * @returns {object} Mutations.
 */
export function useShoppingMutations() {
  return {
    createCategory: useShoppingMutation(async (input: ShoppingCategoryInput) => (await execute(CreateCategory, { input })).createShoppingCategory),
    // Some fields of a category: the settings and products only (the lists, lists and stock show it from them).
    updateCategory: useInvalidatingMutation(async (variables: { id: string; input: Partial<ShoppingCategoryInput> }) => (await execute(UpdateCategory, variables)).updateShoppingCategory, {
      invalidate: ({ input }) => touchedKeys(input, {}, [shoppingDataKey]),
    }),
    deleteCategory: useShoppingMutation(async (id: string) => (await execute(DeleteCategory, { id })).deleteShoppingCategory),
    moveCategory: useOptimisticMutation(
      async (variables: { id: string; parentId: string | null; index: number }) => (await execute(MoveCategory, variables)).moveShoppingCategory,
      (client, { id, parentId, index }) =>
        client.setQueryData<ShoppingDataQuery>(shoppingDataKey, (data) => data && { ...data, shoppingCategories: moveInTree(data.shoppingCategories, id, parentId, index) }),
    ),
    createUnit: useShoppingMutation(async (input: ShoppingUnitInput) => (await execute(CreateUnit, { input })).createShoppingUnit),
    // A renamed or deleted unit changes the label of every line in it: the shopping, the stock and the lists refreshed.
    updateUnit: useInvalidatingMutation(async (variables: { id: string; input: Partial<ShoppingUnitInput> }) => (await execute(UpdateUnit, variables)).updateShoppingUnit, {
      invalidate: [shoppingKey, stockKey, listsKey],
    }),
    deleteUnit: useInvalidatingMutation(async ({ id }: { id: string }) => (await execute(DeleteUnit, { id })).deleteShoppingUnit, { invalidate: [shoppingKey, stockKey, listsKey] }),
    createStorage: useShoppingMutation(async (input: ShoppingStoreInput) => (await execute(CreateStorage, { input })).createShoppingStorage),
    updateStorage: useShoppingMutation(async (variables: { id: string; input: Partial<ShoppingStoreInput> }) => (await execute(UpdateStorage, variables)).updateShoppingStorage),
    deleteStorage: useShoppingMutation(async ({ id }: { id: string }) => (await execute(DeleteStorage, { id })).deleteShoppingStorage),
    createStore: useShoppingMutation(async (input: ShoppingStoreInput) => (await execute(CreateStore, { input })).createShoppingStore),
    updateStore: useShoppingMutation(async (variables: { id: string; input: Partial<ShoppingStoreInput> }) => (await execute(UpdateStore, variables)).updateShoppingStore),
    deleteStore: useShoppingMutation(async ({ id }: { id: string }) => (await execute(DeleteStore, { id })).deleteShoppingStore),
    // A product, with its stock settings (those not given: not followed in stock, used up, not added by itself, no place).
    createProduct: useShoppingMutation(
      async ({ stock, ...input }: ShoppingProductInput & { stock?: Partial<ProductStockInput> }) => (await execute(CreateProduct, { input: productVariables(input), stock: stock ?? null })).createShoppingProduct,
    ),
    // Some fields of a product, shown at once: the product written from the answer; its unit, the usage of the units
    // reloaded (the lists keep their copy).
    updateProduct: useInvalidatingMutation(async (variables: { id: string; input: Partial<ShoppingProductInput> }) => (await execute(UpdateProduct, variables)).updateShoppingProduct, {
      // Its unit: the lists too (what their items of it are to buy is read in its unit); its label or unit, the lots soon
      // expired (« Bientôt périmés » names them).
      invalidate: ({ input }) => touchedKeys(input, { unitId: [shoppingUnitUsageKey, shoppingListsKey, expiringLotsKey], categoryId: [shoppingCategoryUsageKey], label: [expiringLotsKey] }, []),
      holds: [shoppingDataKey],
      optimistic: (client, { id, input }) => patchProducts(client, (product) => (product.id === id ? { ...product, ...cached(input, client) } : null)),
      written: (client, saved) => patchProducts(client, (product) => (product.id === saved.id ? saved : null)),
    }),
    setMissing: useOptimisticMutation(
      async (variables: { ids: string[]; missing: boolean }) => (await execute(SetProductsMissing, variables)).setShoppingProductsMissing,
      (client, { ids, missing }) => patchProducts(client, (product) => (ids.includes(product.id) ? { ...product, missing } : null)),
    ),
    // Its lots go with it: the stock too.
    deleteProduct: useInvalidatingMutation(async ({ id }: { id: string }) => (await execute(DeleteProduct, { id })).deleteShoppingProduct, { invalidate: [shoppingKey, stockKey] }),
    createShoppingList: useShoppingMutation(async (variables: { label: string; taskIds: string[]; missing: boolean; listIds: string[] }) => (await execute(CreateShoppingList, variables)).createShoppingList),
    // Its label and / or its tasks: the list written from the answer; its tasks, the lists of each task reloaded.
    updateShoppingList: useInvalidatingMutation(async (variables: { id: string; label?: string; taskIds?: string[] }) => (await execute(UpdateShoppingList, variables)).updateShoppingList, {
      invalidate: shoppingListTouchedKeys,
      holds: [shoppingListsKey],
      written: (client, saved) => writeInLists(client, shoppingListsKey, saved, true),
    }),
    setClosed: useShoppingMutation(async (variables: { id: string; closed: boolean }) => (await execute(SetShoppingListClosed, variables)).setShoppingListClosed),
    duplicateShoppingList: useShoppingMutation(async ({ id }: { id: string }) => (await execute(DuplicateShoppingList, { id })).duplicateShoppingList),
    deleteShoppingList: useShoppingMutation(async ({ id }: { id: string }) => (await execute(DeleteShoppingList, { id })).deleteShoppingList),
    // The entry gets lines of split.
    attachEntry: useInvalidatingMutation(async (variables: { id: string; entryId: string | null }) => (await execute(AttachEntry, variables)).attachShoppingListEntry, { invalidate: [shoppingKey, treasuryKey] }),
    addItem: useShoppingMutation(
      async ({ target, input }: { target: ItemTarget; input: ShoppingItemInput }) =>
        (await execute(AddItem, { ...targetVariables(target), input: itemVariables(input) })).addShoppingItem,
    ),
    addProducts: useShoppingMutation(
      async ({ target, productIds }: { target: ItemTarget; productIds: string[] }) =>
        (await execute(AddProducts, { ...targetVariables(target), productIds })).addShoppingProducts,
    ),
    // Some fields of an item, shown at once: the item written from the answer; its date or whether it perishes, the
    // date of its product (that of its last purchase) reloaded.
    updateItem: useInvalidatingMutation(async (variables: { id: string; input: Partial<ShoppingItemInput> }) => (await execute(UpdateItem, variables)).updateShoppingItem, {
      invalidate: ({ input }) => itemTouchedKeys(input),
      holds: [shoppingListsKey, shoppingOrdersKey],
      // Its quantity typed by hand shown at once (emptied: the computed one), the answer bringing what it is to buy.
      optimistic: (client, { id, input }) =>
        patchItem(client, id, (item) => ({ ...item, ...cached(input, client), ...(input.typedQuantity !== undefined && !item.purchasedAt && { quantity: input.typedQuantity ?? item.computedQuantity ?? null }) })),
      written: (client, saved) => patchItem(client, saved.id, () => saved),
    }),
    duplicateItem: useShoppingMutation(async ({ id }: { id: string }) => (await execute(DuplicateItem, { id })).duplicateShoppingItem),
    setPurchased: useOptimisticMutation(
      async (variables: { id: string; purchased: boolean }) => (await execute(SetItemPurchased, variables)).setShoppingItemPurchased,
      (client, { id, purchased }) => patchItem(client, id, (item) => ({ ...item, purchasedAt: purchased ? new Date().toISOString() : null })),
    ),
    saveAsProduct: useShoppingMutation(async (variables: { id: string }) => (await execute(SaveItemAsProduct, variables)).saveShoppingItemAsProduct),
    deleteItem: useShoppingMutation(async ({ id }: { id: string }) => (await execute(DeleteItem, { id })).deleteShoppingItem),
  };
}
