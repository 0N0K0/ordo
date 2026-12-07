import { describe, expect, it } from 'vitest';
import { percentOf, percentSplit } from '../../src/accounting/accounting-documents';

// A deposit invoice of a quote at several VAT rates: its lines add up to the percentage of the quote's total, the
// amount the screen announces (`docs/business-rules/finances/accounting.md`, « Factures d’acompte »).

describe('percentSplit', () => {
  it('adds up to the percentage of the total, the largest part taking the rounding', () => {
    const parts = [
      { rate: 20, base: 3335 },
      { rate: 10, base: 3335 },
      { rate: 5.5, base: 3335 },
    ];
    const split = percentSplit(10005, parts, 30);
    expect(split.reduce((sum, part) => sum + part.amount, 0)).toBe(percentOf(10005, 30));
    expect(split.map((part) => part.rate)).toEqual([20, 10, 5.5]);
    expect(split[1].amount).toBe(percentOf(3335, 30));
  });

  it('gives one part the whole percentage, none for no part', () => {
    expect(percentSplit(5100, [{ rate: 20, base: 5100 }], 30)).toEqual([{ rate: 20, amount: 1530 }]);
    expect(percentSplit(0, [], 30)).toEqual([]);
  });
});
