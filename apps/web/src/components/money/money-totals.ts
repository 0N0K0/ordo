import { round2, sumOf } from '@ordo/shared';
import { signedText } from './signed-text';

/** Money in and money out of some amounts (both positive, in euros). */
export interface InOutTotals {
  incoming: number;
  outgoing: number;
}

/**
 * Money in and money out of signed amounts, apart: the positive ones, the negative ones (as positive).
 * @param {readonly number[]} amounts Signed amounts (€).
 * @returns {InOutTotals} Money in and out, rounded to the cent.
 */
export function inOutTotals(amounts: readonly number[]): InOutTotals {
  return {
    incoming: round2(sumOf(amounts, (amount) => Math.max(0, amount))),
    outgoing: round2(sumOf(amounts, (amount) => Math.max(0, -amount))),
  };
}

/**
 * Money in and out written as the two parts of a total, « +X » then « −Y » (`signedText`): the « Somme » of a column of
 * signed amounts in the footers of a table and of its groups (`sumParts`), linked money offset or not.
 * @param {InOutTotals} totals Money in and out (both positive).
 * @returns {string[]} Money in, money out.
 */
export const inOutParts = ({ incoming, outgoing }: InOutTotals): string[] => [signedText(incoming), signedText(-outgoing)];

/**
 * « Somme » of a column with one signed amount per row (lines of a split, operations of a statement): its money in and
 * its money out apart, « +X » over « −Y » (`sumParts` of the column).
 * @param {(row: R) => number} amount Signed amount of a row (€).
 * @returns {(rows: readonly R[]) => string[]} Parts of the sum of rows.
 */
export function inOutSum<R>(amount: (row: R) => number): (rows: readonly R[]) => string[] {
  return (rows) => inOutParts(inOutTotals(rows.map(amount)));
}
