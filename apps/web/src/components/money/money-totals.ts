import { round2, sumOf } from '@ordo/shared';
import { createElement, type ReactNode } from 'react';
import { columnTotal, NO_TOTAL } from '../data-table/table/column-total';
import type { DataColumn } from '../data-table/table/data-table';
import { MoneyTotals } from './MoneyTotals';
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
 * Money in and out written « +X · −Y » (`MoneyTotals`): the summary of a group of a table of signed amounts, linked
 * money offset or not.
 * @param {InOutTotals} totals Money in and out (both positive).
 * @returns {ReactNode} Totals.
 */
export const inOutSummary = ({ incoming, outgoing }: InOutTotals): ReactNode => createElement(MoneyTotals, { parts: [{ text: signedText(incoming) }, { text: signedText(-outgoing) }] });

/**
 * Summary of the groups of a table with one signed amount (lines of a split, operations of a statement, budgets):
 * their money in and money out, « +X · −Y » (`groupSummary` of `DataTable`).
 * @param {(row: R) => number} amount Signed amount of a row (€).
 * @returns {(rows: R[]) => ReactNode} Summary of a group.
 */
export function inOutGroupSummary<R>(amount: (row: R) => number): (rows: R[]) => ReactNode {
  return (rows) => inOutSummary(inOutTotals(rows.map(amount)));
}

/**
 * Summary of the groups of a table with amounts in several columns (totals excluding and including tax, actual and
 * forecast…): the sum of each column shown, named by it and written as its footer writes it (`columnTotal`: its total
 * values, one total per currency), « Total HT 1 000,00 € · Total TTC 1 200,00 € » (`groupSummary` of `DataTable`). A
 * column hidden (by default or by the user), whose values do not add up (`noTotal`), or unknown, is left out, and so is
 * a column without amount to sum in the group (« — »); a group with none has no summary.
 * @param {{ shown: readonly DataColumn<R>[] }} view View of the table (`useDataView`): its columns shown.
 * @param {readonly string[]} ids Columns summed, in their order.
 * @returns {(rows: R[]) => ReactNode} Summary of a group.
 */
export function moneyGroupSummary<R>(view: { shown: readonly DataColumn<R>[] }, ids: readonly string[]): (rows: R[]) => ReactNode {
  const summed = ids.flatMap((id) => view.shown.filter((column) => column.id === id && !column.noTotal));
  return (rows) => {
    // A column without amount to sum in the group (quotes left out): not written; none: no summary.
    const parts = summed.flatMap((column) => {
      const { text } = columnTotal(column, rows, 'sum');
      return text === NO_TOTAL ? [] : [{ label: column.label, text }];
    });
    return parts.length ? createElement(MoneyTotals, { parts }) : null;
  };
}
