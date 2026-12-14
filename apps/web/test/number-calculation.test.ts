import { describe, expect, it } from 'vitest';
import {
  CALCULATION_ERROR,
  calculationStart,
  countSettled,
  countTyped,
  NEGATIVE_CALCULATION_ERROR,
  opensCalculation,
  pastedCalculation,
  settleCalculation,
} from '../src/components/inputs/number-format';

// A number field takes a simple calculation: an operation sign opens it, it is worked out once the field is left (or
// on Enter), and only its result, rounded and brought within the field's bounds, is passed on.
describe('opensCalculation', () => {
  it('opens on an operation sign or a parenthesis', () => {
    for (const key of [...'+*/()']) expect(opensCalculation(key, '12', true)).toBe(true);
    expect(opensCalculation('(', '', true)).toBe(true);
  });

  it('opens on a minus sign after a digit, or anywhere when no negative number is taken', () => {
    expect(opensCalculation('-', '100', true)).toBe(true);
    expect(opensCalculation('-', '', true)).toBe(false);
    expect(opensCalculation('-', '', false)).toBe(true);
  });

  it('leaves digits, separators and other keys to the number', () => {
    for (const key of ['1', ',', '.', 'a', 'Enter', 'ArrowUp', 'Backspace']) expect(opensCalculation(key, '12', true)).toBe(false);
  });

  it('opens on a pasted calculation only', () => {
    expect(pastedCalculation('12+3')).toBe(true);
    expect(pastedCalculation('100 - 20')).toBe(true);
    expect(pastedCalculation('-12,5')).toBe(false);
    expect(pastedCalculation('1 000,50')).toBe(false);
  });
});

describe('calculationStart', () => {
  const look = { suffix: ' €', thousandSeparator: ' ' };

  it('starts from the number without its suffix nor thousands separators, what is typed at the caret', () => {
    expect(calculationStart({ text: '1 000,5 €', start: 7, end: 7, typed: '+' }, look)).toEqual({ text: '1000,5+', caret: 7 });
    expect(calculationStart({ text: '× 12', start: 4, end: 4, typed: '*' }, { prefix: '× ' })).toEqual({ text: '12*', caret: 3 });
  });

  it('puts what is typed in place of the selection', () => {
    expect(calculationStart({ text: '1 234', start: 2, end: 5, typed: '/' }, look)).toEqual({ text: '1/', caret: 2 });
    expect(calculationStart({ text: '', start: 0, end: 0, typed: '(2+3' }, look)).toEqual({ text: '(2+3', caret: 4 });
  });

  it('keeps the number of a field without separators as shown', () => {
    expect(calculationStart({ text: '65535', start: 5, end: 5, typed: '-' }, {})).toEqual({ text: '65535-', caret: 6 });
  });
});

describe('settleCalculation', () => {
  it('passes on the result, rounded to the decimals of the field', () => {
    expect(settleCalculation('12,5 + 3*2', {})).toEqual({ value: 18.5 });
    expect(settleCalculation('(100 - 20) / 4', { decimalScale: 2 })).toEqual({ value: 20 });
    expect(settleCalculation('10 / 3', { decimalScale: 2 })).toEqual({ value: 3.33 });
    expect(settleCalculation('0,1 + 0,2', {})).toEqual({ value: 0.3 });
    expect(settleCalculation('7 / 2', { allowDecimal: false, decimalScale: 2 })).toEqual({ value: 4 });
    expect(settleCalculation('10 / 3', { allowDecimal: false })).toEqual({ value: 3 });
  });

  it('keeps 5 decimals at most in a field that sets none', () => {
    expect(settleCalculation('10 / 3', {})).toEqual({ value: 3.33333 });
    expect(settleCalculation('2 / 3', {})).toEqual({ value: 0.66667 });
  });

  it('brings the result within the bounds, unless the field does not', () => {
    expect(settleCalculation('50 * 2', { min: 1, max: 31 })).toEqual({ value: 31 });
    expect(settleCalculation('2 - 5', { min: 0 })).toEqual({ value: 0 });
    expect(settleCalculation('50 * 2', { min: 1, max: 31, clamp: false })).toEqual({ value: 100 });
  });

  it('empties the field when nothing is typed', () => {
    expect(settleCalculation('  ', {})).toEqual({ value: '' });
  });

  it('refuses no calculation, a division by zero', () => {
    for (const text of ['3 +', '2 ** 3', '4 / 0', 'abc', '(1 + 2']) expect(settleCalculation(text, {})).toEqual({ error: CALCULATION_ERROR });
    expect(CALCULATION_ERROR).toBe('Calcul invalide.');
  });

  it('says a negative result is impossible where none is taken', () => {
    expect(settleCalculation('2 - 5', { allowNegative: false })).toEqual({ error: NEGATIVE_CALCULATION_ERROR });
    expect(NEGATIVE_CALCULATION_ERROR).toBe('Nombre négatif impossible.');
  });
});

// A bounded number (CountInput) takes the result of a calculation as a number typed: kept as typed, then brought within
// its bounds once the field is left, reading what it holds after the result.
describe('countTyped then countSettled: the result of a calculation in a bounded number', () => {
  it('brings a result above the bounds to the largest, as a number typed', () => {
    const { draft, passed } = countTyped(10, 5, { min: 1, max: 6 });
    expect(passed).toBeNull();
    expect(countSettled(draft, 5, { min: 1, max: 6, fallback: 1 })).toBe(6);
  });

  it('keeps a result typed over an emptied field', () => {
    const emptied = countTyped('', 5, { min: 1, max: 999 });
    expect(emptied.passed).toBeNull();
    expect(countSettled(emptied.draft, 5, { min: 1, max: 999, fallback: 1 })).toBe(1);
    const result = countTyped(5, 5, { min: 1, max: 999 });
    expect(result.passed).toBe(5);
    expect(countSettled(result.draft, 5, { min: 1, max: 999, fallback: 1 })).toBe(5);
  });

  it('keeps the value when nothing was typed over it or it changed since', () => {
    expect(countSettled(null, 4, { min: 1, max: 6, fallback: 1 })).toBe(4);
    expect(countSettled({ text: 10, base: 5 }, 3, { min: 1, max: 6, fallback: 1 })).toBe(3);
  });
});
