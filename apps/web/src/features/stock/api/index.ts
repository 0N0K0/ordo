import type { ProductStockInput, StockAddInput, StockLocationInput, StockLotInput, StockMoveInput, StockPurchaseInput } from '@ordo/shared';
import { touchedKeys, useInvalidatingMutation } from '../../../api/mutation';
import { shoppingKey } from '../../shopping/api';
import { expiringLotsKey, stockKey } from '../../../api/query-keys';
import { EXPIRY_SOON_DAYS } from '../lib/stock-format';
import { useQuery } from '@tanstack/react-query';
import { useToday } from '../../../hooks/use-now';
import { graphql } from '../../../graphql';
import type { ExpiringLotsQuery, StockLinesQuery, StockLocationsQuery, StockMovementsQuery } from '../../../graphql/graphql';
import { execute } from '../../../api/graphql-client';

export type StockLocation = StockLocationsQuery['stockLocations'][number];
export type StockLine = StockLinesQuery['stockLines'][number];
export type StockLot = StockLine['lots'][number];
export type StockMovement = StockMovementsQuery['stockMovements'][number];
/** A lot expired or soon expired, with its product (`useExpiringLots`). */
export type ExpiringStockLot = ExpiringLotsQuery['expiringLots'][number];

export { stockKey };
/** Key of the places of the stock. */
const stockLocationsKey = [...stockKey, 'locations'];

const StockLocationsDocument = graphql(`
  query StockLocations {
    stockLocations {
      id
      archived
      label
      color
      iconUrl
      parentId
      position
    }
  }
`);

const StockLinesDocument = graphql(`
  query StockLines {
    stockLines {
      id
      productId
      locationId
      quantity
      lots {
        id
        quantity
        expiresAt
        createdAt
      }
    }
  }
`);

const ExpiringLotsDocument = graphql(`
  query ExpiringLots($days: Int!) {
    expiringLots(days: $days) {
      id
      locationId
      quantity
      expiresAt
      product {
        id
        label
        unit
      }
    }
  }
`);

const StockMovementsDocument = graphql(`
  query StockMovements($productId: ID) {
    stockMovements(productId: $productId) {
      id
      productId
      productLabel
      unit
      locationId
      lotId
      kind
      quantity
      date
      note
      source
      shoppingListId
      listId
    }
  }
`);

const ProductStockDocument = graphql(`
  query ProductStock {
    productStock {
      productId
      quantity
      history
    }
  }
`);

const CreateLocation = graphql(`
  mutation CreateStockLocation($input: StockLocationInput!) {
    createStockLocation(input: $input) {
      id
    }
  }
`);
const UpdateLocation = graphql(`
  mutation UpdateStockLocation($id: ID!, $input: TreeItemPatch!) {
    updateStockLocation(id: $id, input: $input) {
      id
    }
  }
`);
const MoveLocation = graphql(`
  mutation MoveStockLocation($id: ID!, $parentId: ID, $index: Int) {
    moveStockLocation(id: $id, parentId: $parentId, index: $index)
  }
`);
const DeleteLocation = graphql(`
  mutation DeleteStockLocation($id: ID!) {
    deleteStockLocation(id: $id)
  }
`);
const AddToStock = graphql(`
  mutation AddToStock($input: StockAddInput!) {
    addToStock(input: $input) {
      id
    }
  }
`);
const UpdateLot = graphql(`
  mutation UpdateStockLot($id: ID!, $input: StockLotPatch!) {
    updateStockLot(id: $id, input: $input) {
      id
    }
  }
`);
const SetLotQuantity = graphql(`
  mutation SetStockLotQuantity($id: ID!, $quantity: Float!) {
    setStockLotQuantity(id: $id, quantity: $quantity)
  }
`);
const DeleteLot = graphql(`
  mutation DeleteStockLot($id: ID!) {
    deleteStockLot(id: $id)
  }
`);
const MoveStock = graphql(`
  mutation MoveStock($input: StockMoveInput!) {
    moveStock(input: $input) {
      id
    }
  }
`);
const SetProductStock = graphql(`
  mutation SetProductStock($id: ID!, $input: ProductStockPatch!) {
    setProductStock(id: $id, input: $input)
  }
`);
const AddPurchase = graphql(`
  mutation AddStockPurchase($input: StockPurchaseInput!) {
    addStockPurchase(input: $input) {
      id
    }
  }
`);
/**
 * Places of the stock, in their order.
 * @returns {object} Query.
 */
export function useStockLocations() {
  return useQuery({ queryKey: stockLocationsKey, queryFn: async () => (await execute(StockLocationsDocument)).stockLocations });
}

/**
 * Lines of the stock: each product at each place it has lots at (with them), each product followed in stock without
 * lots at its default place.
 * @returns {object} Query.
 */
export function useStockLines() {
  return useQuery({ queryKey: [...stockKey, 'lines'], queryFn: async () => (await execute(StockLinesDocument)).stockLines });
}

/**
 * Lots expired or expiring within `EXPIRY_SOON_DAYS` days, read by the server (`expiringLots`: with a date and a
 * quantity, of a product not archived, by date), with their product: what « Bientôt périmés » reads, without the lines
 * of the stock; read again when the day changes (today in its key).
 * @returns {UseQueryResult} Query state.
 */
export function useExpiringLots() {
  // Read again on the next day (the server counts from its today in Paris).
  const today = useToday();
  return useQuery({ queryKey: [...expiringLotsKey, today], queryFn: async () => (await execute(ExpiringLotsDocument, { days: EXPIRY_SOON_DAYS })).expiringLots });
}

/**
 * Movements of the stock, latest first: all, or those of a product (at every place).
 * @param {string | null} [productId] Product. Optional.
 * @returns {object} Query.
 */
export function useStockMovements(productId: string | null = null) {
  return useQuery({ queryKey: [...stockKey, 'movements', productId], queryFn: async () => (await execute(StockMovementsDocument, { productId })).stockMovements });
}

/**
 * Stock of the products that have some: the quantity in stock of each one (all places together), those with a stock
 * history, and whether it is still loading.
 * @returns {{ quantities: Map<string, number>, history: Set<string>, isPending: boolean }} Stock.
 */
export function useProductStockState(): { quantities: Map<string, number>; history: Set<string>; isPending: boolean } {
  const { data, isPending } = useQuery({ queryKey: [...stockKey, 'products'], queryFn: async () => (await execute(ProductStockDocument)).productStock });
  return {
    quantities: new Map((data ?? []).map((row) => [row.productId, row.quantity])),
    history: new Set((data ?? []).filter((row) => row.history).map((row) => row.productId)),
    isPending,
  };
}

/**
 * Quantities in stock of the products, by product.
 * @returns {Map<string, number>} Quantities.
 */
export function useProductStock(): Map<string, number> {
  return useProductStockState().quantities;
}

/**
 * Mutation refreshing the stock and the shopping once done.
 * @param {(variables: V) => Promise<R>} fn Mutation.
 * @returns {object} Mutation.
 */
function useStockMutation<V, R>(fn: (variables: V) => Promise<R>) {
  return useInvalidatingMutation(fn, { invalidate: [stockKey, shoppingKey] });
}

/**
 * Changes of the stock and of the stock settings of the products.
 * @returns {object} Mutations.
 */
export function useStockMutations() {
  return {
    createLocation: useStockMutation(async (input: StockLocationInput) => (await execute(CreateLocation, { input })).createStockLocation),
    // Some fields of a place: the places only (the items and products show it from them).
    updateLocation: useInvalidatingMutation(async (variables: { id: string; input: Partial<StockLocationInput> }) => (await execute(UpdateLocation, variables)).updateStockLocation, {
      invalidate: ({ input }) => touchedKeys(input, {}, [stockLocationsKey]),
    }),
    moveLocation: useStockMutation(async (variables: { id: string; parentId: string | null; index: number }) => (await execute(MoveLocation, variables)).moveStockLocation),
    deleteLocation: useStockMutation(async (id: string) => (await execute(DeleteLocation, { id })).deleteStockLocation),
    add: useStockMutation(async (input: StockAddInput) => (await execute(AddToStock, { input })).addToStock),
    // Some fields of a lot: its place, its date.
    updateLot: useStockMutation(async (variables: { id: string; input: Partial<StockLotInput> }) => (await execute(UpdateLot, variables)).updateStockLot),
    deleteLot: useStockMutation(async (id: string) => (await execute(DeleteLot, { id })).deleteStockLot),
    // The quantity a lot has (corrected by hand): the server writes the difference as a correction.
    setLotQuantity: useStockMutation(async (variables: { id: string; quantity: number }) => (await execute(SetLotQuantity, variables)).setStockLotQuantity),
    move: useStockMutation(async (input: StockMoveInput) => (await execute(MoveStock, { input })).moveStock),
    // Some stock settings of a product.
    setProductStock: useStockMutation(async (variables: { id: string; input: Partial<ProductStockInput> }) => (await execute(SetProductStock, variables)).setProductStock),
    addPurchase: useStockMutation(async (input: StockPurchaseInput) => (await execute(AddPurchase, { input })).addStockPurchase),
  };
}
