import { describe, expect, it } from 'vitest';
import { splitExceeds, splitOverrun } from '../../src/accounting/treasury';

describe('a split going past its amount (`splitExceeds`)', () => {
  it('what the lines leave is nil or of the sign of the amount: within it', () => {
    expect(splitExceeds(-100, [])).toBe(false);
    expect(splitExceeds(-100, [{ mode: 'AMOUNT', value: -100 }])).toBe(false);
    expect(splitExceeds(-100, [{ mode: 'AMOUNT', value: -60 }])).toBe(false);
    expect(splitExceeds(100, [{ mode: 'PERCENT', value: 100 }])).toBe(false);
  });

  it('what the lines leave is of the other sign: past it, in amounts or in percent, either way', () => {
    expect(splitExceeds(-100, [{ mode: 'AMOUNT', value: -100.01 }])).toBe(true);
    expect(splitExceeds(100, [{ mode: 'AMOUNT', value: 60 }, { mode: 'PERCENT', value: 50 }])).toBe(true);
    expect(splitExceeds(-100, [{ mode: 'PERCENT', value: 101 }])).toBe(true);
    expect(splitExceeds(50, [{ mode: 'AMOUNT', value: 80 }])).toBe(true);
  });

  it('only the total counts: a line the other way is allowed', () => {
    expect(splitExceeds(-100, [{ mode: 'AMOUNT', value: -120 }, { mode: 'AMOUNT', value: 20 }])).toBe(false);
    expect(splitExceeds(-100, [{ mode: 'AMOUNT', value: -120 }, { mode: 'AMOUNT', value: 10 }])).toBe(true);
  });

  it('past it only when both roundings are: each line to the cent, and the percentages together once', () => {
    // Each line rounded: 5 € + 2,50 € + 2,50 € = 10 €; together: 50,08 % = 5,01 €, 10,01 €.
    expect(splitExceeds(10, [{ mode: 'AMOUNT', value: 5 }, { mode: 'PERCENT', value: 25.04 }, { mode: 'PERCENT', value: 25.04 }])).toBe(false);
    // Each line rounded: 5,01 € + 5,01 € = 10,02 €; together: 10,01 €.
    expect(splitExceeds(10.01, [{ mode: 'PERCENT', value: 50 }, { mode: 'PERCENT', value: 50 }])).toBe(false);
    expect(splitExceeds(10, [{ mode: 'PERCENT', value: 50.0001 }, { mode: 'PERCENT', value: 50 }])).toBe(false);
    // Both past it: by the smaller.
    expect(splitOverrun(10, [{ mode: 'AMOUNT', value: 8 }, { mode: 'PERCENT', value: 30 }])).toBe(100);
  });

  it('an amount of 0: past it as soon as the lines leave anything', () => {
    expect(splitExceeds(0, [{ mode: 'AMOUNT', value: -10 }])).toBe(true);
    expect(splitExceeds(0, [{ mode: 'AMOUNT', value: -10 }, { mode: 'AMOUNT', value: 10 }])).toBe(false);
    expect(splitExceeds(0, [{ mode: 'PERCENT', value: 50 }])).toBe(false);
  });
});
