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

/** Names of money in, money out and their balance, the three parts of a sum of signed amounts in the exports (« Entrées », « Sorties », « Solde »). */
export interface InOutNames {
  incoming: string;
  outgoing: string;
  net: string;
}

/**
 * Money in, money out and their balance as the three parts of a total, « +X », « −Y » then X − Y (`signedText`), their
 * numbers signed (an export writes X, −Y and X − Y) and named; the balance is the result of the two others (`net`: shown
 * under a rule, in bold). The « Somme » of a column of signed amounts in the footers of a table and of its groups
 * (`sumParts`), linked money offset or not.
 * @param {InOutTotals} totals Money in and out (both positive).
 * @param {InOutNames} names Names of the three parts.
 * @returns {TotalPart[]} Money in, money out, balance.
 */
export const inOutParts = ({ incoming, outgoing }: InOutTotals, names: InOutNames): TotalPart[] => {
  // Never « −0 » in an export.
  const net = round2(incoming - outgoing) || 0;
  return [
    { value: incoming, text: signedText(incoming), label: names.incoming },
    { value: outgoing ? -outgoing : 0, text: signedText(-outgoing), label: names.outgoing },
    { value: net, text: signedText(net), label: names.net, net: true },
  ];
};

/**
 * « Somme » of a column with one signed amount per row (lines of a split, operations of a statement): its money in and
 * its money out apart, « +X » over « −Y », then their balance (`sumParts` of the column).
 * @param {(row: R) => number} amount Signed amount of a row (€).
 * @param {InOutNames} names Names of the three parts.
 * @returns {(rows: readonly R[]) => TotalPart[]} Parts of the sum of rows.
 */
export function inOutSum<R>(amount: (row: R) => number, names: InOutNames): (rows: readonly R[]) => TotalPart[] {
  return (rows) => inOutParts(inOutTotals(rows.map(amount)), names);
}
