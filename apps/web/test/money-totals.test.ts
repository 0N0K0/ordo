import { describe, expect, it } from 'vitest';
import { inOutParts, inOutSum, inOutTotals } from '../src/components/money/money-totals';
import { signedText } from '../src/components/money/signed-text';
import * as fmt from '../src/lib/format';

/** Names of the two parts. */
const NAMES = { incoming: 'in', outgoing: 'out', net: 'net' };

describe('inOutTotals: money in and out of signed amounts', () => {
  it('apart, both positive, rounded to the cent', () => {
    expect(inOutTotals([10.1, -3.33, 0.2, -0.004, 0])).toEqual({ incoming: 10.3, outgoing: 3.33 });
    expect(inOutTotals([])).toEqual({ incoming: 0, outgoing: 0 });
  });
});

describe('inOutParts and inOutSum: « +X », « −Y » then their balance, their numbers signed', () => {
  it('money in with « + », money out with « − », then the balance marked as their result', () => {
    expect(inOutParts({ incoming: 12, outgoing: 3.5 }, NAMES)).toEqual([
      { value: 12, text: signedText(12), label: 'in' },
      { value: -3.5, text: signedText(-3.5), label: 'out' },
      { value: 8.5, text: signedText(8.5), label: 'net', net: true },
    ]);
  });

  it('a balance below zero is signed « − », rounded to the cent', () => {
    const [, , net] = inOutParts({ incoming: 0.1, outgoing: 0.3 }, NAMES);
    expect(net).toEqual({ value: -0.2, text: signedText(-0.2), label: 'net', net: true });
  });

  it('of rows, by their signed amount', () => {
    const sum = inOutSum((row: { amount: number }) => row.amount, NAMES);
    expect(sum([{ amount: 40 }, { amount: -15 }, { amount: -5 }]).map((part) => part.text)).toEqual([signedText(40), signedText(-20), signedText(20)]);
  });

  it('nothing in nor out, or as much in as out: zeros without sign', () => {
    expect(inOutParts({ incoming: 0, outgoing: 0 }, NAMES).map((part) => part.text)).toEqual([fmt.money(0), fmt.money(0), fmt.money(0)]);
    // Never « −0 » as the number of money out nor of the balance.
    expect(Object.is(inOutParts({ incoming: 0, outgoing: 0 }, NAMES)[1].value, 0)).toBe(true);
    expect(Object.is(inOutParts({ incoming: 5, outgoing: 5 }, NAMES)[2].value, 0)).toBe(true);
  });
});
