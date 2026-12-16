import { prisma } from '../../db';
import { type ActiveOptions, activeIds, assertNoneArchived, assertNotArchived, type ChosenOptions } from '../core/archive';
import { assertExists } from '../core/lookup';
import { assertUsableCategory } from '../categories/usable';

/** Settings items and product an item of a list or of a list, or a stock item, points to. */
export interface ShoppingRefs {
  categoryId?: string | null;
  storeId?: string | null;
  storageId?: string | null;
  locationId?: string | null;
  productId?: string | null;
  unitId?: string | null;
}

/**
 * Refuses the archived settings items (and product) newly given to an element, and a category not usable for the
 * shopping: those it has already stay valid;
 * a unit must be one of the workspace.
 * @param {ShoppingRefs} next Values given.
 * @param {ShoppingRefs | null} [current] Values it has now. Optional. Default = none (a new element).
 * @returns {Promise<void>}
 */
export async function assertActiveRefs(next: ShoppingRefs, current?: ShoppingRefs | null): Promise<void> {
  await assertUsableCategory('SHOPPING', next.categoryId, { keep: current?.categoryId, field: 'categoryId' });
  for (const [kind, key] of [
    ['SHOPPING_STORE', 'storeId'],
    ['SHOPPING_STORAGE', 'storageId'],
    ['STOCK_LOCATION', 'locationId'],
    ['SHOPPING_UNIT', 'unitId'],
  ] as const)
    await assertNotArchived(kind, next[key], { keep: current?.[key], field: key });
  await assertProductsActive([next.productId], { keep: current?.productId, field: 'productId' });
  // A unit of the workspace (else its foreign key refuses it, without a message under its field): « Unité introuvable. » otherwise.
  await assertExists(prisma.shoppingUnit, next.unitId, 'Unité', { field: 'unitId' });
}

/**
 * Refuses archived products: « Élément archivé… », those in `keep` accepted. A missing product is not checked (its own
 * lookup tells it).
 * @param {readonly (string | null | undefined)[]} ids Products.
 * @param {ChosenOptions} [options] Products kept and field of the error. Optional.
 * @returns {Promise<void>}
 */
export async function assertProductsActive(ids: readonly (string | null | undefined)[], options: ChosenOptions = {}): Promise<void> {
  await assertNoneArchived('SHOPPING_PRODUCT', ids, options);
}

/**
 * Products that can be changed: each exists (« Produit introuvable. ») and is not archived (« Élément archivé… »).
 * @param {readonly string[]} ids Products.
 * @param {ActiveOptions} [options] Products kept, field of an archived one and of a missing one. Optional.
 * @returns {Promise<string[]>} The products, each once.
 */
export async function activeProducts(ids: readonly string[], options: ActiveOptions = {}): Promise<string[]> {
  return activeIds(prisma.shoppingProduct, ids, 'Produit', options);
}
