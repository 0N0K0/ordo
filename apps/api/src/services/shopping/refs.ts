import { prisma } from '../../db';
import { type ActiveOptions, activeIds, assertNoneArchived, assertNotArchived, assertParentsActive, type ChosenOptions } from '../core/archive';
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
    ['SHOPPING_UNIT', 'unitId'],
  ] as const)
    await assertNotArchived(kind, next[key], { keep: current?.[key], field: key });
  await assertProductsActive([next.productId], { keep: current?.productId, field: 'productId' });
  // A unit of the workspace (its foreign key alone would take one of another): « Unité introuvable. » otherwise.
  await assertExists(prisma.shoppingUnit, next.unitId, 'Unité', { field: 'unitId' });
}

/**
 * Refuses products archived, or in an archived base list (read only with it): « Élément archivé… », those in `keep`
 * accepted. A missing product is not checked (its own lookup tells it).
 * @param {readonly (string | null | undefined)[]} ids Products.
 * @param {ChosenOptions} [options] Products kept and field of the error. Optional.
 * @returns {Promise<void>}
 */
export async function assertProductsActive(ids: readonly (string | null | undefined)[], options: ChosenOptions = {}): Promise<void> {
  await assertNoneArchived('SHOPPING_PRODUCT', ids, options);
  await assertParentsActive(prisma.shoppingProduct, ids, 'baseList', options);
}

/**
 * Products that can be changed: each exists (« Produit introuvable. »), is not archived, nor in an archived base list
 * (« Élément archivé… »).
 * @param {readonly string[]} ids Products.
 * @param {ActiveOptions} [options] Products kept, field of an archived one and of a missing one. Optional.
 * @returns {Promise<string[]>} The products, each once.
 */
export async function activeProducts(ids: readonly string[], options: ActiveOptions = {}): Promise<string[]> {
  const unique = await activeIds(prisma.shoppingProduct, ids, 'Produit', options);
  await assertParentsActive(prisma.shoppingProduct, unique, 'baseList', options);
  return unique;
}
