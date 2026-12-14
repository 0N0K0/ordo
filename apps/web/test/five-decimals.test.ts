import { describe, expect, it } from 'vitest';
import { timeLines } from '../src/features/accounting/lib/time-lines';
import { equalShares, valueInMode } from '../src/features/treasury/lib/lines';
import { settleCalculation } from '../src/components/inputs/number-format';
import * as fmt from '../src/lib/format';

// Numbers that are not whole are worked out, kept and shown with up to 5 decimals; the amounts of money moved stay to
// the cent.

/** Options of time billed by the hour, one line in all, without rounding. */
const BY_HOUR = { grouping: 'TOTAL' as const, unit: 'HOUR' as const, hoursPerDay: 7, unitPrice: 60, vatRate: 20, label: 'Prestation', roundQuarter: false };

describe('5 decimals', () => {
  it('bills time in hours or days with 5 decimals', () => {
    const time = { id: 't', day: '2026-12-01', seconds: 80 * 60, description: null, tasks: [] };
    expect(timeLines([time], BY_HOUR)[0].quantity).toBe(1.33333);
    expect(timeLines([{ ...time, seconds: 7.5 * 3600 }], { ...BY_HOUR, unit: 'DAY' })[0].quantity).toBe(1.07143);
  });

  it('splits in percent with 5 decimals, the last line taking the rest', () => {
    expect(equalShares([{ id: 'a' }, { id: 'b' }, { id: 'c' }], null).map((line) => line.value)).toEqual([33.33333, 33.33333, 33.33334]);
    expect(valueInMode('PERCENT', 1, 3)).toBe(33.33333);
    expect(valueInMode('AMOUNT', 1.25, 3)).toBe(1.25);
  });

  it('keeps a calculation to the decimals of its field: 5 by default, 2 for an amount of money moved', () => {
    expect(settleCalculation('10 / 3', {})).toEqual({ value: 3.33333 });
    expect(settleCalculation('10 / 3', { decimalScale: 2 })).toEqual({ value: 3.33 });
  });

  it('shows prices, quantities and rates with their decimals, up to 5', () => {
    expect(fmt.price(0.12345)).toBe('0,12345 €');
    expect(fmt.price(1.5)).toBe('1,50 €');
    expect(fmt.money(0.12345)).toBe('0,12 €');
    expect(fmt.quantity({ quantity: 1.23456, unit: 'kg' })).toBe('1,23456 kg');
    expect(fmt.percent(5.5)).toBe('5,5 %');
  });
});
