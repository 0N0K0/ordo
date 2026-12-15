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

/**
 * Discount once its amount is left: without a value, there is none (its type with it).
 * @param {Discount} discount Discount.
 * @returns {Discount} Discount.
 */
export const leftDiscount = (discount: Discount): Discount => (discount.value === null ? { value: null, type: null } : discount);

/**
 * Whether a change of a discount is saved at once: its type changed on a value already there (the value itself is
 * saved on leaving it; a type without a value is no discount, nothing to save).
 * @param {Discount} next Discount after the change.
 * @param {number | null} value Value before the change.
 * @returns {boolean} Saved at once.
 */
export const discountTypeSaved = (next: Discount, value: number | null): boolean => next.value !== null && next.value === value;
