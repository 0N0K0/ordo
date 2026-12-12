import { round2, sumOf } from '@ordo/shared';
import { signedText } from './signed-text';
import type { TotalPart } from '../data-table/table/data-table';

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

/** Names of money in and money out, the two parts of a sum of signed amounts in the exports (« Entrées », « Sorties »). */
export interface InOutNames {
  incoming: string;
  outgoing: string;
}

/**
 * Money in and out as the two parts of a total, « +X » then « −Y » (`signedText`), their numbers signed (an export
 * writes X and −Y) and named: the « Somme » of a column of signed amounts in the footers of a table and of its groups
 * (`sumParts`), linked money offset or not.
 * @param {InOutTotals} totals Money in and out (both positive).
 * @param {InOutNames} names Names of the two parts.
 * @returns {TotalPart[]} Money in, money out.
 */
export const inOutParts = ({ incoming, outgoing }: InOutTotals, names: InOutNames): TotalPart[] => [
  { value: incoming, text: signedText(incoming), label: names.incoming },
  // Never « −0 » in an export.
  { value: outgoing ? -outgoing : 0, text: signedText(-outgoing), label: names.outgoing },
];

/**
 * « Somme » of a column with one signed amount per row (lines of a split, operations of a statement): its money in and
 * its money out apart, « +X » over « −Y » (`sumParts` of the column).
 * @param {(row: R) => number} amount Signed amount of a row (€).
 * @param {InOutNames} names Names of the two parts.
 * @returns {(rows: readonly R[]) => TotalPart[]} Parts of the sum of rows.
 */
export function inOutSum<R>(amount: (row: R) => number, names: InOutNames): (rows: readonly R[]) => TotalPart[] {
  return (rows) => inOutParts(inOutTotals(rows.map(amount)), names);
}
