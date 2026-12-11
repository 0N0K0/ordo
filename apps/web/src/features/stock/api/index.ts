import type { ProductStockInput, StockAddInput, StockCountInput, StockLocationInput, StockMoveInput, StockPurchaseInput, StockRelocateInput } from '@ordo/shared';
import { touchedKeys, useInvalidatingMutation } from '../../../api/mutation';
import { shoppingKey } from '../../shopping/api';
import { expiringLotsKey, stockKey } from '../../../api/query-keys';
import { EXPIRY_SOON_DAYS } from '../lib/stock-format';
import { useQuery } from '@tanstack/react-query';
import { useToday } from '../../../hooks/use-now';
import { graphql } from '../../../graphql';
import type { ExpiringLotsQuery, StockCountsQuery, StockLinesQuery, StockLocationsQuery, StockMovementsQuery } from '../../../graphql/graphql';
import { execute } from '../../../api/graphql-client';

export type StockLocation = StockLocationsQuery['stockLocations'][number];
export type StockLine = StockLinesQuery['stockLines'][number];
export type StockLot = StockLine['lots'][number];
export type StockMovement = StockMovementsQuery['stockMovements'][number];
export type StockCount = StockCountsQuery['stockCounts'][number];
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
      locationId
      lotId
      kind
      quantity
      date
      note
      source
      shoppingListId
      sheetId
      countId
    }
  }
`);

const StockCountsDocument = graphql(`
  query StockCounts {
    stockCounts {
      id
      date
      locationId
      note
      lines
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
    createStockLocation(input: $input)
  }
`);
const UpdateLocation = graphql(`
  mutation UpdateStockLocation($id: ID!, $input: TreeItemPatch!) {
    updateStockLocation(id: $id, input: $input)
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
    addToStock(input: $input)
  }
`);
const RelocateStock = graphql(`
  mutation RelocateStock($productId: ID!, $fromLocationId: ID, $toLocationId: ID) {
    relocateStock(productId: $productId, fromLocationId: $fromLocationId, toLocationId: $toLocationId)
  }
`);
const DeleteStockLine = graphql(`
  mutation DeleteStockLine($productId: ID!, $locationId: ID) {
    deleteStockLine(productId: $productId, locationId: $locationId)
  }
`);
const MoveStock = graphql(`
  mutation MoveStock($input: StockMoveInput!) {
    moveStock(input: $input)
  }
`);
const SetLotExpiry = graphql(`
  mutation SetStockLotExpiry($id: ID!, $expiresAt: Date) {
    setStockLotExpiry(id: $id, expiresAt: $expiresAt)
  }
`);
const RecordCount = graphql(`
  mutation RecordStockCount($input: StockCountInput!) {
    recordStockCount(input: $input)
  }
`);
const SetProductStock = graphql(`
  mutation SetProductStock($id: ID!, $input: ProductStockPatch!) {
    setProductStock(id: $id, input: $input)
  }
`);
const AddPurchase = graphql(`
  mutation AddStockPurchase($input: StockPurchaseInput!) {
    addStockPurchase(input: $input)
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
 * Inventories, latest first.
 * @returns {object} Query.
 */
export function useStockCounts() {
  return useQuery({ queryKey: [...stockKey, 'counts'], queryFn: async () => (await execute(StockCountsDocument)).stockCounts });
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
    // The stock of a product moved to another place (all its lots there).
    relocate: useStockMutation(async (variables: StockRelocateInput) => (await execute(RelocateStock, variables)).relocateStock),
    deleteLine: useStockMutation(async (variables: { productId: string; locationId: string | null }) => (await execute(DeleteStockLine, variables)).deleteStockLine),
    move: useStockMutation(async (input: StockMoveInput) => (await execute(MoveStock, { input })).moveStock),
    setLotExpiry: useStockMutation(async (variables: { id: string; expiresAt: string | null }) => (await execute(SetLotExpiry, variables)).setStockLotExpiry),
    recordCount: useStockMutation(async (input: StockCountInput) => (await execute(RecordCount, { input })).recordStockCount),
    // Some stock settings of a product.
    setProductStock: useStockMutation(async (variables: { id: string; input: Partial<ProductStockInput> }) => (await execute(SetProductStock, variables)).setProductStock),
    addPurchase: useStockMutation(async (input: StockPurchaseInput) => (await execute(AddPurchase, { input })).addStockPurchase),
  };
}
