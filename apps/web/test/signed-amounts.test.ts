import { describe, expect, it } from 'vitest';
import { signedColor, signedText } from '../src/components/money/signed-text';

// Money in is always shown as money in, money out as money out (`signedText`, `signedColor`).

const euros = (value: number) => `${value.toFixed(2)} €`;

describe('montants signés', () => {
  it('writes money in with « + » in green, money out with « − » in orange, a written zero without sign', () => {
    expect(signedText(12, euros)).toBe('+12.00 €');
    expect(signedText(-3.5, euros)).toBe('−3.50 €');
    expect(signedText(0, euros)).toBe('0.00 €');
    expect(signedText(-0.000001, euros)).toBe('0.00 €');
    expect([signedColor(12), signedColor(-3.5), signedColor(0)]).toEqual(['green', 'orange', undefined]);
  });
});
