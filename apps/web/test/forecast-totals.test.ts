import { describe, expect, it } from 'vitest';
import type { ForecastEntry, ProjectionItem } from '../src/features/treasury/api';
import { forecastTotals } from '../src/features/treasury/lib/forecast-totals';
import type { ForecastRow } from '../src/features/treasury/lib/treasury-columns';

/**
 * Entry of the forecast, with its links.
 * @param {string} id Id.
 * @param {number} amount Signed amount (€).
 * @param {string[]} [linked] Entries linked to it. Optional.
 * @returns {ForecastEntry} Entry.
 */
const entry = (id: string, amount: number, linked: string[] = [], lines: number[] = []) =>
  ({
    id,
    date: '2026-12-10',
    amount,
    lines: lines.map((value, index) => ({ id: `${id}-${index}`, mode: 'AMOUNT', value, linkedLines: [], linkedEntries: [] })),
    linkedEntries: linked.map((other) => ({ id: other })),
    linkedByLines: [],
  }) as unknown as ForecastEntry;

/** Place of the next row. */
let index = 0;

/**
 * Row of the forecast.
 * @param {number} amount Signed amount of the row (€).
 * @param {string | null} entryId Its entry, none for an invoice due.
 * @param {string} [date] Its day. Optional.
 * @param {number[]} [parts] Its parts still expected, as the projection gives them. Optional. Default = its amount whole.
 * @returns {ForecastRow} Row.
 */
const row = (amount: number, entryId: string | null, date = '2026-12-10', parts: number[] = [amount]): ForecastRow => ({
  item: { amount, entryId, date, kind: entryId ? 'FORECAST' : 'INVOICE', parts: parts.map((part) => ({ amount: part, contextId: null })) } as unknown as ProjectionItem,
  index: index++,
});

// A refund expected (+100) mirroring an expense forecast (−100); a repeating forecast (−30 a month) offset by +30.
const ENTRIES = new Map([
  ['expense', entry('expense', -100, ['refund'])],
  ['refund', entry('refund', 100, ['expense'])],
  ['monthly', entry('monthly', -30, ['back'])],
  ['back', entry('back', 30, ['monthly'])],
  // A repeated forecast of −40 split: −100 of shopping, +60 paid back.
  ['split', entry('split', -40, [], [-100, 60])],
]);
/**
 * Entry of a row.
 * @param {ForecastRow} forecast Row.
 * @returns {ForecastEntry | undefined} Entry.
 */
const entryOf = (forecast: ForecastRow) => (forecast.item.entryId ? ENTRIES.get(forecast.item.entryId) : undefined);

describe('forecastTotals: money in and out of the forecast, linked ones offset', () => {
  it('a forecast and the forecast or coming entry linked to it offset each other', () => {
    expect(forecastTotals([row(-100, 'expense'), row(100, 'refund')], entryOf)).toEqual({ incoming: 0, outgoing: 0 });
  });

  it('a draft counts in no total, its links neither', () => {
    const draft = { ...row(-100, 'expense'), item: { ...row(-100, 'expense').item, draft: true } };
    expect(forecastTotals([draft, row(100, 'refund'), row(-20, null)], entryOf)).toEqual({ incoming: 100, outgoing: 20 });
  });

  it('an invoice due, a credit note, a recurring invoice: no link, counted as they are', () => {
    expect(forecastTotals([row(-100, 'expense'), row(100, 'refund'), row(250, null), row(-40, null)], entryOf)).toEqual({ incoming: 250, outgoing: 40 });
  });

  it('a link to an entry not counted offsets nothing', () => {
    expect(forecastTotals([row(-100, 'expense')], entryOf)).toEqual({ incoming: 0, outgoing: 100 });
  });

  it('a row at its own amount (an occurrence changed), not the amount of its entry', () => {
    expect(forecastTotals([row(-80, 'expense'), row(100, 'refund')], entryOf)).toEqual({ incoming: 20, outgoing: 0 });
  });

  it('a repeating forecast once in a group (a month) is offset; counted several times, its occurrences are counted as they are', () => {
    expect(forecastTotals([row(-30, 'monthly'), row(30, 'back')], entryOf)).toEqual({ incoming: 0, outgoing: 0 });
    expect(forecastTotals([row(-30, 'monthly'), row(-30, 'monthly', '2027-01-10'), row(30, 'back')], entryOf)).toEqual({ incoming: 30, outgoing: 60 });
  });

  it('a split forecast: each line in its own direction', () => {
    expect(forecastTotals([row(-40, 'split', '2026-12-10', [-100, 60])], entryOf)).toEqual({ incoming: 60, outgoing: 100 });
  });

  it('an occurrence of a split forecast with a line realized: its parts still expected only', () => {
    expect(forecastTotals([row(-100, 'split', '2026-12-10', [-100])], entryOf)).toEqual({ incoming: 0, outgoing: 100 });
  });

  it('a row counted as it is is split by its parts too: the same money in and out, alone or not', () => {
    const occurrences = [row(-40, 'split', '2026-12-10', [-100, 60]), row(-40, 'split', '2027-01-10', [-100, 60])];
    expect(forecastTotals(occurrences, entryOf)).toEqual({ incoming: 120, outgoing: 200 });
  });
});
