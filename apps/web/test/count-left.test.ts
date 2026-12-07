import { describe, expect, it } from 'vitest';
import { countLeft } from '../src/components/inputs/number-format';

describe('countLeft', () => {
  const bounds = { min: 1, max: 53, fallback: 1 };

  it('brings a number within its bounds once the field is left, rounded', () => {
    expect(countLeft(60, bounds)).toBe(53);
    expect(countLeft(0, bounds)).toBe(1);
    expect(countLeft(12.6, bounds)).toBe(13);
  });

  it('gives the fallback to a field left empty', () => {
    expect(countLeft('', bounds)).toBe(1);
    expect(countLeft('', { ...bounds, fallback: 0, min: 0 })).toBe(0);
  });

  it('keeps a number out of its bounds when unbounded (its error said)', () => {
    expect(countLeft(1, { ...bounds, min: 2, unbounded: true })).toBe(1);
  });
});
