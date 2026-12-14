import { describe, expect, it } from 'vitest';
import { missingByStock, productMissing, shoppingProductSchema } from '../../src/shopping/shopping';
import { categorySchema } from '../../src/categories/categories';
import { STOCK_MOVEMENT_KINDS, stockLotSchema, stockMoveSchema } from '../../src/shopping/stock';

/** A product with its required fields only. */
const PRODUCT = { label: 'Lait', categoryId: null, storeId: null, url: null, note: null, unitPrice: null, missing: true };

describe('produit des achats', () => {
  it('is renewed regularly and without threshold by default', () => {
    expect(shoppingProductSchema.parse(PRODUCT)).toMatchObject({ renewal: 'REGULAR', stockThreshold: null, missing: true });
  });

  it('takes a threshold of 0 or more, in the limits of a quantity', () => {
    expect(shoppingProductSchema.parse({ ...PRODUCT, stockThreshold: 0 }).stockThreshold).toBe(0);
    expect(shoppingProductSchema.safeParse({ ...PRODUCT, stockThreshold: -1 }).error?.issues[0]?.message).toBe('Quantité positive attendue.');
    expect(shoppingProductSchema.safeParse({ ...PRODUCT, stockThreshold: 1_000_000 }).error?.issues[0]?.message).toBe('Quantité trop grande.');
  });

  it('refuses another way of renewal', () => {
    expect(shoppingProductSchema.safeParse({ ...PRODUCT, renewal: 'WEEKLY' }).success).toBe(false);
  });

  it('may be marked missing by hand whatever its renewal, and has no quantity nor date of its own (those of its lots)', () => {
    expect(shoppingProductSchema.parse({ ...PRODUCT, renewal: 'OCCASIONAL', missing: true })).toMatchObject({ renewal: 'OCCASIONAL', missing: true });
    expect(shoppingProductSchema.parse({ ...PRODUCT, quantity: 2, expiresAt: '2026-12-25' })).not.toHaveProperty('quantity');
    expect(shoppingProductSchema.parse({ ...PRODUCT, quantity: 2, expiresAt: '2026-12-25' })).not.toHaveProperty('expiresAt');
  });

  it('no longer belongs to a base list, nor a category to base lists', () => {
    expect(shoppingProductSchema.parse({ ...PRODUCT, baseListId: 'old' })).not.toHaveProperty('baseListId');
    expect(categorySchema.parse({ label: 'Frais', color: null, parentId: null, baseListIds: ['old'] })).not.toHaveProperty('baseListIds');
  });
});

/** A product renewed regularly, followed in stock, without threshold nor mark by hand. */
const TRACKED = { renewal: 'REGULAR' as const, stockTracked: true, missing: false, stockThreshold: null };

describe('produit en manque', () => {
  it('followed in stock without threshold: missing once there is none left', () => {
    expect(productMissing(TRACKED, 0)).toBe(true);
    expect(productMissing(TRACKED, -1)).toBe(true);
    expect(productMissing(TRACKED, 0.001)).toBe(false);
  });

  it('followed in stock with a threshold of 0: as without threshold', () => {
    expect(productMissing({ ...TRACKED, stockThreshold: 0 }, 0)).toBe(true);
    expect(productMissing({ ...TRACKED, stockThreshold: 0 }, 1)).toBe(false);
  });

  it('followed in stock with a threshold: missing under it, all places together', () => {
    expect(productMissing({ ...TRACKED, stockThreshold: 3 }, 2.999)).toBe(true);
    expect(productMissing({ ...TRACKED, stockThreshold: 3 }, 3)).toBe(false);
  });

  it('followed in stock: its mark by hand stays read, its stock aside', () => {
    expect(productMissing({ ...TRACKED, missing: true }, 5)).toBe(true);
    expect(missingByStock(TRACKED, 5)).toBe(false);
    expect(missingByStock(TRACKED, 0)).toBe(true);
  });

  it('not followed in stock: its mark by hand, whatever the stock', () => {
    expect(productMissing({ ...TRACKED, stockTracked: false, missing: true }, 10)).toBe(true);
    expect(productMissing({ ...TRACKED, stockTracked: false, missing: false }, 0)).toBe(false);
  });

  it('not followed in stock: never missing by its stock', () => {
    expect(missingByStock({ ...TRACKED, stockTracked: false }, 0)).toBe(false);
  });

  it('occasional: missing only when marked by hand, never by its stock', () => {
    expect(missingByStock({ ...TRACKED, renewal: 'OCCASIONAL' }, 0)).toBe(false);
    expect(productMissing({ ...TRACKED, renewal: 'OCCASIONAL' }, 0)).toBe(false);
    expect(productMissing({ ...TRACKED, renewal: 'OCCASIONAL', missing: true }, 10)).toBe(true);
  });
});

describe('stock d’un produit à un emplacement', () => {
  it('moves name a product and its place (none: without place); a lot changes its place and its date', () => {
    expect(stockMoveSchema.parse({ productId: 'p', locationId: null, kind: 'CONSUMPTION', quantity: 1, lotId: null, expiresAt: null, note: null })).toMatchObject({ productId: 'p', locationId: null });
    expect(stockMoveSchema.safeParse({ itemId: 'i', locationId: null, kind: 'CONSUMPTION', quantity: 1, lotId: null, expiresAt: null, note: null }).success).toBe(false);
    expect(stockLotSchema.parse({ locationId: 'l', expiresAt: '2026-12-25' })).toEqual({ locationId: 'l', expiresAt: '2026-12-25' });
    expect(STOCK_MOVEMENT_KINDS).not.toContain('COUNT');
  });
});
