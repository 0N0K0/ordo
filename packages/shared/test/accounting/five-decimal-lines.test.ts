import { describe, expect, it } from 'vitest';
import { computeTotals, formatPrice, lineGross } from '../../src/accounting/accounting-documents';
import { splitAmounts } from '../../src/accounting/treasury';

// Lines of a document typed with up to 5 decimals (a unit price of 0,12345 €, a quantity of 1,33333 h, a rate of
// 5,5 %): each line is worked out with all its decimals and rounded to the cent once multiplied, the totals stay to
// the cent (`docs/business-rules/finances/accounting.md`, « Lignes et totaux »).

/**
 * An item line: its quantity, unit price and VAT rate, no discount.
 * @param {number} quantity Quantity.
 * @param {number} unitPrice Unit price.
 * @param {number} [vatRate=20] VAT rate. Optional. Default = 20.
 * @returns {object} Line.
 */
const item = (quantity: number, unitPrice: number, vatRate = 20) => ({ kind: 'ITEM' as const, quantity, unitPrice, vatRate, discountType: null, discountValue: null });

describe('totals of lines with 5 decimals', () => {
  it('keeps the decimals of the unit price and of the quantity until the line is multiplied', () => {
    // 1 000 × 0,12345 € = 123,45 €, not 1 000 × 0,12 € = 120,00 €.
    const totals = computeTotals({ lines: [item(1000, 0.12345)], globalDiscountType: null, globalDiscountValue: null, vatApplicable: true });
    expect(totals.lines[0].gross).toBe(12345);
    expect(totals.totalNet).toBe(12345);
    expect(totals.totalVat).toBe(2469);
    expect(totals.totalGross).toBe(14814);
  });

  it('rounds each line to the cent, then adds the lines', () => {
    // 3 × 0,33333 € = 0,99999 €: 1,00 € each line, 2,00 € for two.
    const totals = computeTotals({ lines: [item(3, 0.33333), item(1.33333, 3)], globalDiscountType: null, globalDiscountValue: null, vatApplicable: false });
    expect(totals.lines.map((line) => line.gross)).toEqual([100, 400]);
    expect(totals.totalNet).toBe(500);
    expect(totals.totalGross).toBe(500);
  });

  it('takes a discount and a VAT rate with 5 decimals, the totals to the cent', () => {
    const totals = computeTotals({
      lines: [{ ...item(1, 1000, 5.55555), discountType: 'PERCENT', discountValue: 12.34567 }],
      globalDiscountType: null,
      globalDiscountValue: null,
      vatApplicable: true,
    });
    // 1 000,00 € less 12,34567 % = 123,46 €: 876,54 €; its VAT at 5,55555 % = 48,70 €.
    expect(totals.lines[0].discount).toBe(12346);
    expect(totals.totalNet).toBe(87654);
    expect(totals.totalVat).toBe(4870);
    expect(totals.totalGross).toBe(92524);
  });
});

describe('lineGross', () => {
  it('multiplies exactly, then rounds a half cent away from zero', () => {
    // On floating numbers, 1 × 1,005 gives 1,00 € and 3 × 0,725 gives 2,17 €.
    expect(lineGross(1, 1.005)).toBe(101);
    expect(lineGross(3, 0.725)).toBe(218);
    expect(lineGross(-1, 1.005)).toBe(-101);
    expect(lineGross(1, -0.125)).toBe(-13);
    // 999 999 × 0,12345 € = 123 449,87655 €.
    expect(lineGross(999_999, 0.12345)).toBe(12_344_988);
    expect(lineGross(0.00001, 0.00001)).toBe(0);
    expect(lineGross(Number.NaN, 1)).toBeNaN();
  });

  it('rounds every half cent of a grid of quantities and prices as written by hand', () => {
    for (let quantity = 1; quantity <= 20; quantity += 1) {
      for (let thousandths = 0; thousandths <= 2000; thousandths += 1) {
        // quantity × price in thousandths of a cent: rounded half up, as on paper.
        const exact = quantity * thousandths;
        expect(lineGross(quantity, thousandths / 1000)).toBe(Math.floor((exact + 5) / 10));
      }
    }
  });

  it('a document totals its lines through it', () => {
    expect(computeTotals({ lines: [item(1, 1.005), item(3, 0.725)], globalDiscountType: null, globalDiscountValue: null, vatApplicable: false }).totalNet).toBe(319);
  });
});

describe('formatPrice', () => {
  it('writes the cents always and the other decimals a price has', () => {
    expect(formatPrice(1.5)).toBe('1,50 €');
    expect(formatPrice(0.12345)).toBe('0,12345 €');
    expect(formatPrice(1234.1)).toBe('1 234,10 €');
  });
});

describe('amount of a treasury movement', () => {
  it('stays to the cent: its lines in percent take 5 decimals, their amounts are in cents', () => {
    // A movement of 12,3456 € counts as 12,35 €; a third of it in percent (33,33333 %) is 4,12 €.
    expect(splitAmounts(12.3456, [{ mode: 'PERCENT', value: 33.33333 }])).toEqual({ amounts: [412], remainder: 823 });
    expect(splitAmounts(-10, [{ mode: 'AMOUNT', value: -3.333 }])).toEqual({ amounts: [-333], remainder: -667 });
  });
});
