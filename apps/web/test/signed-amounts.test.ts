import { describe, expect, it } from 'vitest';
import { signedColor, signedText } from '../src/components/money/signed-text';
import { directedAmountText } from '../src/features/treasury/lib/direction';

// Money in is always shown as money in, money out as money out (`signedText`, `signedColor`), whatever the sign an
// amount of a category is counted with (`directedAmountText`).

const euros = (value: number) => `${value.toFixed(2)} €`;

describe('montants signés', () => {
  it('writes money in with « + » in green, money out with « − » in orange, a written zero without sign', () => {
    expect(signedText(12, euros)).toBe('+12.00 €');
    expect(signedText(-3.5, euros)).toBe('−3.50 €');
    expect(signedText(0, euros)).toBe('0.00 €');
    expect(signedText(-0.000001, euros)).toBe('0.00 €');
    expect([signedColor(12), signedColor(-3.5), signedColor(0)]).toEqual(['green', 'orange', undefined]);
  });

  it('writes an amount of a category of money out as money out, a refund or an overrun the other way', () => {
    expect(directedAmountText('OUT', 200)).toBe(signedText(-200));
    expect(directedAmountText('OUT', -50)).toBe(signedText(50));
    expect(directedAmountText('IN', 200)).toBe(signedText(200));
    expect(directedAmountText(undefined, -20)).toBe(signedText(-20));
  });
});
