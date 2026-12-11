import { describe, expect, it } from 'vitest';
import { canBeMissing, productMissing, shoppingCategorySchema, shoppingProductSchema } from '../../src/shopping/shopping';
import { stockCountSchema, stockMoveSchema } from '../../src/shopping/stock';

/** A product with its required fields only. */
const PRODUCT = { label: 'Lait', categoryId: null, storeId: null, url: null, note: null, quantity: null, unitPrice: null, missing: true };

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

  it('may be marked missing by hand only when renewed regularly and not followed in stock', () => {
    expect(canBeMissing({ renewal: 'REGULAR' })).toBe(true);
    expect(canBeMissing({ renewal: 'REGULAR', stockTracked: false })).toBe(true);
    expect(canBeMissing({ renewal: 'REGULAR', stockTracked: true })).toBe(false);
    expect(canBeMissing({ renewal: 'OCCASIONAL' })).toBe(false);
  });

  it('no longer belongs to a base list, nor a category to base lists', () => {
    expect(shoppingProductSchema.parse({ ...PRODUCT, baseListId: 'old' })).not.toHaveProperty('baseListId');
    expect(shoppingCategorySchema.parse({ label: 'Frais', color: null, parentId: null, baseListIds: ['old'] })).not.toHaveProperty('baseListIds');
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

  it('followed in stock: its mark by hand is not read', () => {
    expect(productMissing({ ...TRACKED, missing: true }, 5)).toBe(false);
  });

  it('not followed in stock: its mark by hand, whatever the stock', () => {
    expect(productMissing({ ...TRACKED, stockTracked: false, missing: true }, 10)).toBe(true);
    expect(productMissing({ ...TRACKED, stockTracked: false, missing: false }, 0)).toBe(false);
  });

  it('occasional: never missing', () => {
    expect(productMissing({ ...TRACKED, renewal: 'OCCASIONAL' }, 0)).toBe(false);
    expect(productMissing({ ...TRACKED, renewal: 'OCCASIONAL', stockTracked: false, missing: true }, 0)).toBe(false);
  });
});

describe('stock d’un produit à un emplacement', () => {
  it('moves and counts name a product and its place (none: without place)', () => {
    expect(stockMoveSchema.parse({ productId: 'p', locationId: null, kind: 'CONSUMPTION', quantity: 1, lotId: null, expiresAt: null, note: null })).toMatchObject({ productId: 'p', locationId: null });
    expect(stockMoveSchema.safeParse({ itemId: 'i', locationId: null, kind: 'CONSUMPTION', quantity: 1, lotId: null, expiresAt: null, note: null }).success).toBe(false);
    expect(stockCountSchema.parse({ locationId: null, note: null, lines: [{ productId: 'p', locationId: 'l', counted: 2 }] }).lines[0]).toEqual({ productId: 'p', locationId: 'l', counted: 2 });
    expect(stockCountSchema.safeParse({ locationId: null, note: null, lines: [] }).error?.issues[0]?.message).toBe('Comptez au moins un produit.');
  });
});
