import { describe, expect, it } from 'vitest';
import {
  splitAmounts,
  splitTotalAmount,
  SPLIT_TOTAL_NIL,
  SPLIT_TOTAL_OTHER_WAY,
  SPLIT_TOTAL_PERCENT_100,
  SPLIT_TOTAL_PERCENT_OVER,
  SPLIT_TOTAL_TOO_LARGE,
} from '../../src/accounting/treasury';

describe('amount of an entry equal to the total of its split (`splitTotalAmount`)', () => {
  it('nothing to apply: no lines, or nothing left', () => {
    expect(splitTotalAmount(-100, [])).toBeNull();
    expect(splitTotalAmount(-100, [{ mode: 'AMOUNT', value: -100 }])).toBeNull();
    expect(splitTotalAmount(100, [{ mode: 'PERCENT', value: 100 }])).toBeNull();
    expect(splitTotalAmount(-100, [{ mode: 'AMOUNT', value: -60 }, { mode: 'PERCENT', value: 40 }])).toBeNull();
  });

  it('lines in amounts: their sum, below or past the amount', () => {
    expect(splitTotalAmount(-100, [{ mode: 'AMOUNT', value: -60 }, { mode: 'AMOUNT', value: -15.5 }])).toEqual({ amount: -75.5 });
    // Going past it (allowed): the amount grows to their total.
    expect(splitTotalAmount(50, [{ mode: 'AMOUNT', value: 80 }])).toEqual({ amount: 80 });
    // A line the other way counts in the total.
    expect(splitTotalAmount(-100, [{ mode: 'AMOUNT', value: -120 }, { mode: 'AMOUNT', value: 10 }])).toEqual({ amount: -110 });
  });

  it('lines in amounts and in percent: the amount whose percentages, with the amounts, make it', () => {
    // 60 € + 50 % of A = A: A = 120 €.
    expect(splitTotalAmount(100, [{ mode: 'AMOUNT', value: 60 }, { mode: 'PERCENT', value: 50 }])).toEqual({ amount: 120 });
    expect(splitTotalAmount(-100, [{ mode: 'AMOUNT', value: -30 }, { mode: 'PERCENT', value: 25 }])).toEqual({ amount: -40 });
  });

  it('rounded to the cent, so that the lines, each rounded, leave nothing', () => {
    const lines = [{ mode: 'AMOUNT', value: 10 }, { mode: 'PERCENT', value: 33 }] as const;
    const result = splitTotalAmount(20, lines);
    expect(result?.amount).toBe(14.93);
    expect(splitAmounts(14.93, lines).remainder).toBe(0);
    const thirds = [{ mode: 'AMOUNT', value: 1 }, { mode: 'PERCENT', value: 33.33 }, { mode: 'PERCENT', value: 33.33 }] as const;
    const third = splitTotalAmount(5, thirds);
    expect(third?.amount).toBeDefined();
    expect(splitAmounts(third?.amount as number, thirds).remainder).toBe(0);
  });

  it('no such amount: told why', () => {
    // Lines in percent alone (below 100 %): only 0 €.
    expect(splitTotalAmount(100, [{ mode: 'PERCENT', value: 60 }])).toEqual({ refusal: SPLIT_TOTAL_NIL });
    expect(splitTotalAmount(100, [{ mode: 'AMOUNT', value: 20 }, { mode: 'AMOUNT', value: -20 }])).toEqual({ refusal: SPLIT_TOTAL_NIL });
    // 100 % and an amount: none.
    expect(splitTotalAmount(100, [{ mode: 'AMOUNT', value: 10 }, { mode: 'PERCENT', value: 100 }])).toEqual({ refusal: SPLIT_TOTAL_PERCENT_100 });
    // Past 100 %: only an amount the other way.
    expect(splitTotalAmount(100, [{ mode: 'AMOUNT', value: 10 }, { mode: 'PERCENT', value: 150 }])).toEqual({ refusal: SPLIT_TOTAL_PERCENT_OVER });
    // Lines in amounts the other way.
    expect(splitTotalAmount(-100, [{ mode: 'AMOUNT', value: 30 }])).toEqual({ refusal: SPLIT_TOTAL_OTHER_WAY });
    // Too large.
    expect(splitTotalAmount(100, [{ mode: 'AMOUNT', value: 99_000_000 }, { mode: 'PERCENT', value: 50 }])).toEqual({ refusal: SPLIT_TOTAL_TOO_LARGE });
  });

  it('past 100 % with an amount the other way: the same direction, allowed', () => {
    // −10 € + 150 % of A = A: A = 20 €.
    expect(splitTotalAmount(100, [{ mode: 'AMOUNT', value: -10 }, { mode: 'PERCENT', value: 150 }])).toEqual({ amount: 20 });
  });

  it('many lines in percent: nothing left whenever a cent near the exact value leaves nothing, never worse than before', () => {
    // 10 € + 6 × 7,77 %: 18,73 € (the rounded value) would leave −0,03 €.
    const six = [{ mode: 'AMOUNT', value: 10 }, ...Array.from({ length: 6 }, () => ({ mode: 'PERCENT', value: 7.77 }) as const)] as const;
    const applied = splitTotalAmount(20, six)?.amount as number;
    expect(splitAmounts(applied, six).remainder).toBe(0);
    for (const count of [6, 7, 8]) {
      const percent = 80 / count + 0.37;
      for (let fixed = 1000; fixed <= 200_000; fixed += 997) {
        const lines = [{ mode: 'AMOUNT' as const, value: fixed / 100 }, ...Array.from({ length: count }, () => ({ mode: 'PERCENT' as const, value: percent }))];
        const before = Math.abs(splitAmounts(fixed / 100, lines).remainder);
        const result = splitTotalAmount(fixed / 100, lines);
        if (!result) continue;
        expect(result.refusal).toBeUndefined();
        const after = Math.abs(splitAmounts(result.amount as number, lines).remainder);
        expect(after).toBeLessThan(before);
        // Some cent within the window leaves nothing: the one taken leaves nothing too.
        const exact = (fixed * 100) / (100 - count * percent);
        const reach = count + 2;
        const reachable = Array.from({ length: 2 * reach + 2 }, (_, index) => Math.floor(exact) - reach + index).some((cents) => splitAmounts(cents / 100, lines).remainder === 0);
        if (reachable) expect(after).toBe(0);
      }
    }
  });
});
