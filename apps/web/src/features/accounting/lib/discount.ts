import type { DiscountType } from '@ordo/shared';

/** Value and type of a discount (or a deposit): both null when there is none. */
export interface Discount {
  value: number | null;
  type: DiscountType | null;
}

/**
 * Discount as its amount is typed: a value above 0 takes the type chosen (a percentage at first); emptied while it is
 * typed, its type is kept (never changed while typing: a value typed again keeps « € »).
 * @param {number | string} typed Value typed (empty: '').
 * @param {DiscountType | null} type Type chosen.
 * @returns {Discount} Discount.
 */
export const typedDiscount = (typed: number | string, type: DiscountType | null): Discount =>
  typeof typed === 'number' && typed > 0 ? { value: typed, type: type ?? 'PERCENT' } : { value: null, type };

/** Value and type of the discounts of a document saved together: its deposit and its overall discount. */
const DOCUMENT_DISCOUNTS = [
  ['depositValue', 'depositType'],
  ['globalDiscountValue', 'globalDiscountType'],
] as const;

/** Discounts of a document's values. */
type DocumentDiscounts = Partial<Record<(typeof DOCUMENT_DISCOUNTS)[number][0], number | null>> & Partial<Record<(typeof DOCUMENT_DISCOUNTS)[number][1], DiscountType | null>>;

/**
 * Values of a document as they are saved: a discount or deposit type without its value is none (null), so it is never
 * sent alone, whatever the way (its change, leaving it, Enter, the panel closed); the form keeps the type chosen.
 * @param {V} values Values of the form.
 * @returns {V} Values as saved.
 */
export function withSavedDiscounts<V extends DocumentDiscounts>(values: V): V {
  const saved = { ...values };
  for (const [value, type] of DOCUMENT_DISCOUNTS) if (saved[value] === null || saved[value] === undefined) saved[type] = null;
  return saved;
}
