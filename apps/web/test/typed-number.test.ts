import { describe, expect, it } from 'vitest';
import { typedNumber } from '../src/components/inputs/number-format';

// The number field gives a text, not a number, while a decimal is being typed (« 12, », « 1,50 »): the decimal fields
// pass on its number, so a unit price keeps its decimals.
describe('typedNumber', () => {
  it('reads the number of a decimal being typed', () => {
    expect(typedNumber('12.')).toBe(12);
    expect(typedNumber('1.50')).toBe(1.5);
    expect(typedNumber('0.0')).toBe(0);
    expect(typedNumber('-3.10')).toBe(-3.1);
    expect(typedNumber(1.879)).toBe(1.879);
  });

  it('keeps a text that is no number yet', () => {
    expect(typedNumber('')).toBe('');
    expect(typedNumber('-')).toBe('-');
  });
});
