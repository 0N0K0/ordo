import { describe, expect, it } from 'vitest';
import { canBeMissing, shoppingCategorySchema, shoppingProductSchema } from '../../src/shopping/shopping';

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

  it('may be marked missing only when renewed regularly', () => {
    expect(canBeMissing({ renewal: 'REGULAR' })).toBe(true);
    expect(canBeMissing({ renewal: 'OCCASIONAL' })).toBe(false);
  });

  it('no longer belongs to a base list, nor a category to base lists', () => {
    expect(shoppingProductSchema.parse({ ...PRODUCT, baseListId: 'old' })).not.toHaveProperty('baseListId');
    expect(shoppingCategorySchema.parse({ label: 'Frais', color: null, parentId: null, baseListIds: ['old'] })).not.toHaveProperty('baseListIds');
  });
});
