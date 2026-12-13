import { describe, expect, it } from 'vitest';
import { evaluateCalculation } from '../../src/core/calculation';

describe('evaluateCalculation: a simple calculation typed in a number field', () => {
  it('works out the four operations, multiplication and division first', () => {
    expect(evaluateCalculation('12,5 + 3*2')).toBe(18.5);
    expect(evaluateCalculation('2 + 3 * 4 - 6 / 2')).toBe(11);
    expect(evaluateCalculation('10 - 4 - 3')).toBe(3);
    expect(evaluateCalculation('100 / 10 / 2')).toBe(5);
  });

  it('follows the parentheses', () => {
    expect(evaluateCalculation('(100 - 20) / 4')).toBe(20);
    expect(evaluateCalculation('((1 + 2) * (3 + 4))')).toBe(21);
    expect(evaluateCalculation('2 * (3 + (4 - 1))')).toBe(12);
  });

  it('reads a minus sign before a number or a parenthesis', () => {
    expect(evaluateCalculation('-3 + 5')).toBe(2);
    expect(evaluateCalculation('3 - -2')).toBe(5);
    expect(evaluateCalculation('-(2 + 3) * 2')).toBe(-10);
    expect(evaluateCalculation('-0')).toBe(0);
    expect(Object.is(evaluateCalculation('-0'), -0)).toBe(false);
  });

  it('reads a decimal comma or dot, spaces, groups of thousands, a lone number', () => {
    expect(evaluateCalculation('1,5+1.5')).toBe(3);
    expect(evaluateCalculation('  4  *  2,25 ')).toBe(9);
    expect(evaluateCalculation('1 000,5 + 2')).toBe(1002.5);
    expect(evaluateCalculation('12,')).toBe(12);
    expect(evaluateCalculation(',5')).toBe(0.5);
    expect(evaluateCalculation('42')).toBe(42);
  });

  it('is exact: no float noise', () => {
    expect(evaluateCalculation('0,1 + 0,2')).toBe(0.3);
    expect(evaluateCalculation('1,1 * 3')).toBe(3.3);
    expect(evaluateCalculation('0,3 - 0,1')).toBe(0.2);
    expect(evaluateCalculation('1 / 3 * 3')).toBe(1);
  });

  it('rounds to the decimals asked, a half away from zero', () => {
    expect(evaluateCalculation('10 / 3', 2)).toBe(3.33);
    expect(evaluateCalculation('2,345', 2)).toBe(2.35);
    expect(evaluateCalculation('-2,345', 2)).toBe(-2.35);
    expect(evaluateCalculation('1,005 * 1', 2)).toBe(1.01);
    expect(evaluateCalculation('7 / 2', 0)).toBe(4);
    expect(evaluateCalculation('-7 / 2', 0)).toBe(-4);
  });

  it('refuses what is no calculation', () => {
    for (const text of ['', '   ', '3 +', '2 ** 3', '* 2', 'abc', '2a', '(1 + 2', '1 + 2)', '()', '1 2', ',', '1,2,3', '2 ^ 3', '1e3', '+3']) {
      expect(evaluateCalculation(text), text).toBeNull();
    }
  });

  it('refuses a division by zero', () => {
    expect(evaluateCalculation('4 / 0')).toBeNull();
    expect(evaluateCalculation('4 / (2 - 2)')).toBeNull();
    expect(evaluateCalculation('0 / 4')).toBe(0);
  });
});
