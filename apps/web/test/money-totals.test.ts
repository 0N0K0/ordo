import { describe, expect, it } from 'vitest';
import { inOutParts, inOutSum, inOutTotals } from '../src/components/money/money-totals';
import { signedText } from '../src/components/money/signed-text';
import * as fmt from '../src/lib/format';

describe('inOutTotals: money in and out of signed amounts', () => {
  it('apart, both positive, rounded to the cent', () => {
    expect(inOutTotals([10.1, -3.33, 0.2, -0.004, 0])).toEqual({ incoming: 10.3, outgoing: 3.33 });
    expect(inOutTotals([])).toEqual({ incoming: 0, outgoing: 0 });
  });
});

describe('inOutParts and inOutSum: « +X » then « −Y »', () => {
  it('money in with « + », money out with « − »', () => {
    expect(inOutParts({ incoming: 12, outgoing: 3.5 })).toEqual([signedText(12), signedText(-3.5)]);
  });

  it('of rows, by their signed amount', () => {
    const sum = inOutSum((row: { amount: number }) => row.amount);
    expect(sum([{ amount: 40 }, { amount: -15 }, { amount: -5 }])).toEqual([signedText(40), signedText(-20)]);
  });

  it('nothing in nor out: two zeros without sign', () => {
    expect(inOutParts({ incoming: 0, outgoing: 0 })).toEqual([fmt.money(0), fmt.money(0)]);
  });
});
