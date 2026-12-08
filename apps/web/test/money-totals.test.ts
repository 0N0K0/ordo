import { describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import { inOutGroupSummary, inOutSummary, inOutTotals, moneyGroupSummary } from '../src/components/money/money-totals';
import type { MoneyTotalPart } from '../src/components/money/MoneyTotals';
import type { DataColumn } from '../src/components/data-table/table/data-table';
import { signedText } from '../src/components/money/signed-text';
import * as fmt from '../src/lib/format';

/**
 * Totals written by a summary of a group.
 * @param {unknown} summary What the summary renders.
 * @returns {MoneyTotalPart[]} Its totals.
 */
const partsOf = (summary: unknown) => (summary as ReactElement<{ parts: MoneyTotalPart[] }>).props.parts;

/** A document: totals excluding and including tax, what is left to pay (none: nothing due). */
type Doc = { net: number; gross: number; balance: number | null };

const COLUMNS: DataColumn<Doc>[] = [
  { id: 'net', size: 120, label: 'Total HT', numeric: true, sortValue: (row) => row.net, text: (row) => fmt.money(row.net) },
  { id: 'gross', size: 120, label: 'Total TTC', numeric: true, sortValue: (row) => row.gross, text: (row) => fmt.money(row.gross) },
  { id: 'balance', size: 120, label: 'Reste dû', numeric: true, sortValue: (row) => row.balance, text: (row) => (row.balance === null ? '' : fmt.money(row.balance)) },
  { id: 'shared', size: 120, label: 'Partagé', numeric: true, noTotal: true, sortValue: (row) => row.net, text: (row) => fmt.money(row.net) },
  { id: 'signed', size: 120, label: 'Solde', numeric: true, sortValue: (row) => -row.net, text: (row) => signedText(-row.net), formatTotal: (total) => signedText(total) },
];

const ROWS: Doc[] = [
  { net: 100, gross: 120, balance: 20 },
  { net: 50.1, gross: 60.12, balance: null },
];

describe('inOutTotals: money in and out of signed amounts', () => {
  it('apart, both positive, rounded to the cent', () => {
    expect(inOutTotals([10.1, -3.33, 0.2, -0.004, 0])).toEqual({ incoming: 10.3, outgoing: 3.33 });
    expect(inOutTotals([])).toEqual({ incoming: 0, outgoing: 0 });
  });
});

describe('inOutSummary and inOutGroupSummary: « +X · −Y »', () => {
  it('money in with « + », money out with « − », no name', () => {
    expect(partsOf(inOutSummary({ incoming: 12, outgoing: 3.5 }))).toEqual([{ text: signedText(12) }, { text: signedText(-3.5) }]);
  });

  it('of the rows of a group, by their signed amount', () => {
    const summary = inOutGroupSummary((row: { amount: number }) => row.amount);
    expect(partsOf(summary([{ amount: 40 }, { amount: -15 }, { amount: -5 }]))).toEqual([{ text: signedText(40) }, { text: signedText(-20) }]);
  });

  it('nothing in nor out: two zeros without sign', () => {
    expect(partsOf(inOutSummary({ incoming: 0, outgoing: 0 }))).toEqual([{ text: fmt.money(0) }, { text: fmt.money(0) }]);
  });
});

describe('moneyGroupSummary: the sum of each amount column, named', () => {
  it('in the order asked, written as the footer writes them (an empty value counts for nothing)', () => {
    expect(partsOf(moneyGroupSummary({ shown: COLUMNS }, ['gross', 'net', 'balance'])(ROWS))).toEqual([
      { label: 'Total TTC', text: fmt.money(180.12) },
      { label: 'Total HT', text: fmt.money(150.1) },
      { label: 'Reste dû', text: fmt.money(20) },
    ]);
  });

  it('a signed column by its own total (`formatTotal`)', () => {
    expect(partsOf(moneyGroupSummary({ shown: COLUMNS }, ['signed'])(ROWS))).toEqual([{ label: 'Solde', text: signedText(-150.1) }]);
  });

  it('a column whose values do not add up, or unknown, is left out', () => {
    expect(partsOf(moneyGroupSummary({ shown: COLUMNS }, ['shared', 'missing', 'net'])(ROWS))).toEqual([{ label: 'Total HT', text: fmt.money(150.1) }]);
  });

  it('only the columns shown: a hidden one (by default or by the user) is left out', () => {
    expect(partsOf(moneyGroupSummary({ shown: COLUMNS.filter((column) => column.id !== 'gross') }, ['net', 'gross'])(ROWS))).toEqual([{ label: 'Total HT', text: fmt.money(150.1) }]);
  });

  it('a column without amount in the group is not written; none: no summary', () => {
    const left: DataColumn<Doc> = { id: 'left', size: 120, label: 'Partiel', numeric: true, sortValue: (row) => row.net, totalValue: () => null, text: (row) => fmt.money(row.net) };
    expect(partsOf(moneyGroupSummary({ shown: [...COLUMNS, left] }, ['left', 'net'])(ROWS))).toEqual([{ label: 'Total HT', text: fmt.money(150.1) }]);
    expect(moneyGroupSummary({ shown: [left] }, ['left'])(ROWS)).toBeNull();
  });
});
