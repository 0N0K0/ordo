import { describe, expect, it } from 'vitest';
import { decimalsOf, formatNumber, formatPercent, NUMBER_DECIMALS, productCents, roundNumber } from '../../src/core/numbers';
import { shoppingCost } from '../../src/shopping/shopping';

// Every number that is not whole is typed, stored, computed and shown with up to 5 decimals (`NUMBER_DECIMALS`).

describe('numbers with 5 decimals', () => {
  it('rounds to 5 decimals by default, or to the decimals asked', () => {
    expect(NUMBER_DECIMALS).toBe(5);
    expect(roundNumber(10 / 3)).toBe(3.33333);
    expect(roundNumber(0.123456)).toBe(0.12346);
    expect(roundNumber(1.005, 2)).toBe(1);
    expect(roundNumber(2.5, 0)).toBe(3);
  });

  it('counts the decimals of a number, at most some', () => {
    expect(decimalsOf(12)).toBe(0);
    expect(decimalsOf(1.5)).toBe(1);
    expect(decimalsOf(0.12345)).toBe(5);
    expect(decimalsOf(0.123456)).toBe(5);
    expect(decimalsOf(0.123456, 2)).toBe(2);
    expect(decimalsOf(1.10000000001)).toBe(1);
  });

  it('writes up to 5 decimals by default, none of their trailing zeros', () => {
    expect(formatNumber(0.12345)).toBe('0,12345');
    expect(formatNumber(1.5)).toBe('1,5');
    expect(formatNumber(1.123456)).toBe('1,12346');
    expect(formatNumber(1.126, 2)).toBe('1,13');
    expect(formatPercent(5.55555)).toBe('5,55555 %');
  });
});

describe('productCents', () => {
  it('multiplies exactly and rounds a half cent away from zero', () => {
    expect(productCents(1, 1.005)).toBe(101);
    expect(productCents(3, 0.725)).toBe(218);
    expect(productCents(-1, 1.005)).toBe(-101);
  });

  it('gives NaN for a number that is not finite, as toCents', () => {
    expect(productCents(Number.NaN, 1)).toBeNaN();
    expect(productCents(1, Number.POSITIVE_INFINITY)).toBeNaN();
  });

  it('gives the cost of a shopping item to the cent', () => {
    expect(shoppingCost({ quantity: 3, unitPrice: 0.725 })).toBe(2.18);
    expect(shoppingCost({ quantity: null, unitPrice: 1.005 })).toBe(1.01);
    expect(shoppingCost({ quantity: 2, unitPrice: null })).toBeNull();
  });
});
