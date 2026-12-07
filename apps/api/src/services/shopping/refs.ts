import { prisma } from '../../db';
import { assertNotArchived } from '../core/archive';
import { assertExists } from '../core/lookup';

/** Settings items and reference a product, an item of a list or of a sheet, or a stock item points to. */
export interface ShoppingRefs {
  categoryId?: string | null;
  storeId?: string | null;
  storageId?: string | null;
  locationId?: string | null;
  productId?: string | null;
  unitId?: string | null;
}

/**
 * Refuses the archived settings items (and reference) newly given to an element: those it has already stay valid;
 * a unit must be one of the workspace.
 * @param {ShoppingRefs} next Values given.
 * @param {ShoppingRefs | null} [current] Values it has now. Optional. Default = none (a new element).
 * @returns {Promise<void>}
 */
export async function assertActiveRefs(next: ShoppingRefs, current?: ShoppingRefs | null): Promise<void> {
  for (const [kind, key] of [
    ['SHOPPING_CATEGORY', 'categoryId'],
    ['SHOPPING_STORE', 'storeId'],
    ['SHOPPING_STORAGE', 'storageId'],
    ['STOCK_LOCATION', 'locationId'],
    ['SHOPPING_PRODUCT', 'productId'],
    ['SHOPPING_UNIT', 'unitId'],
  ] as const)
    await assertNotArchived(kind, next[key], { keep: current?.[key], field: key });
  // A unit of the workspace (its foreign key alone would take one of another): « Unité introuvable. » otherwise.
  await assertExists(prisma.shoppingUnit, next.unitId, 'Unité', { field: 'unitId' });
}
