import { describe, expect, it } from 'vitest';
import { linkedEntryParts, linkedEntryTotals, type LinkableEntry, type LinkableLine } from '../../src/accounting/treasury';

// Linked money in and out offsetting each other part by part, as the charts, the totals of the Mouvements page and
// the PDF statement count them (`docs/business-rules/finances/treasury.md`, « Liens entre mouvements »).

/**
 * An actual entry.
 * @param {string} id Id.
 * @param {number} amount Signed amount (€).
 * @param {Partial<LinkableEntry>} [rest] Other fields. Optional. Default = none.
 * @returns {LinkableEntry} Entry, on 3 November 2026 unless given.
 */
const entry = (id: string, amount: number, rest: Partial<LinkableEntry> = {}): LinkableEntry => ({ id, date: '2026-11-03', amount, linkedEntries: [], linkedByLines: [], lines: [], ...rest });

/**
 * A line in amount.
 * @param {string} id Id.
 * @param {number} value Signed amount (€).
 * @param {Partial<LinkableLine>} [rest] Other fields. Optional. Default = none.
 * @returns {LinkableLine} Line.
 */
const line = (id: string, value: number, rest: Partial<LinkableLine> = {}): LinkableLine => ({ id, mode: 'AMOUNT', value, linkedLines: [], linkedEntries: [], ...rest });

/**
 * Remaining amount of each part, by part id.
 * @param {readonly LinkableEntry[]} entries Entries.
 * @param {(day: string) => string} [periodOf] Period of a day. Optional.
 * @returns {Record<string, number>} Remaining amounts.
 */
const remaining = (entries: readonly LinkableEntry[], periodOf?: (day: string) => string) =>
  Object.fromEntries(linkedEntryParts(entries, periodOf).map((part) => [part.id, Math.round(part.remaining * 100) / 100 + 0]));

const ids = (...values: string[]) => values.map((id) => ({ id }));

describe('linkedEntryParts', () => {
  it('counts a split entry by its lines and what they leave, an entry without lines as a whole', () => {
    const parts = linkedEntryParts([entry('a', -100, { lines: [line('l1', -60), line('l2', 10, { mode: 'PERCENT' })] }), entry('b', 20)]);
    expect(parts.map((part) => [part.id, part.amount, part.line?.id ?? null])).toEqual([
      ['line:l1', -60, 'l1'],
      ['line:l2', -10, 'l2'],
      ['entry:a', -30, null],
      ['entry:b', 20, null],
    ]);
  });

  it('a line linked to a line of another entry: both offset, what the lines leave keeps its amount', () => {
    const shopping = entry('a', -100, { lines: [line('l1', -60, { linkedLines: ids('m1') })] });
    const refund = entry('b', 60, { lines: [line('m1', 60, { linkedLines: ids('l1') })] });
    expect(remaining([shopping, refund])).toEqual({ 'line:l1': 0, 'entry:a': -40, 'line:m1': 0 });
  });

  it('a line linked to a whole entry: both offset, in proportion when the amounts differ', () => {
    const shopping = entry('a', -100, { lines: [line('l1', -30, { linkedEntries: ids('c') })] });
    const refund = entry('c', 20, { linkedByLines: ids('l1') });
    expect(remaining([shopping, refund])).toEqual({ 'line:l1': -10, 'entry:a': -70, 'entry:c': 0 });
  });

  it('lines of a same entry linked together offset each other as those of two entries', () => {
    const shopping = entry('a', -100, { lines: [line('paul', -60, { linkedLines: ids('credit') }), line('credit', 5, { linkedLines: ids('paul') })] });
    expect(remaining([shopping])).toEqual({ 'line:paul': -55, 'line:credit': 0, 'entry:a': -45 });
  });

  it('the mirror compensation of a split entry: its lines offset, its rest linked to what the lines leave too, the pair nets to 0', () => {
    const shopping = entry('a', -100, { lines: [line('paul', -60, { linkedLines: ids('paul2') }), line('credit', 5, { linkedLines: ids('credit2') })], linkedByLines: ids('rest') });
    const compensation = entry('b', 100, {
      date: '2026-12-08',
      lines: [line('paul2', 60, { linkedLines: ids('paul') }), line('credit2', -5, { linkedLines: ids('credit') }), line('rest', 45, { linkedEntries: ids('a') })],
    });
    const parts = remaining([shopping, compensation]);
    expect(parts).toEqual({ 'line:paul': 0, 'line:credit': 0, 'entry:a': 0, 'line:paul2': 0, 'line:credit2': 0, 'line:rest': 0 });
    expect(linkedEntryTotals([shopping, compensation])).toEqual({ incoming: 0, outgoing: 0, offset: 110 });
  });

  it('a line linked to a split entry links what its lines leave only, not its lines', () => {
    const shopping = entry('a', -100, { lines: [line('paul', -60)], linkedByLines: ids('l1') });
    const refund = entry('b', 40, { lines: [line('l1', 40, { linkedEntries: ids('a') })] });
    expect(remaining([shopping, refund])).toEqual({ 'line:paul': -60, 'entry:a': 0, 'line:l1': 0 });
  });

  it('a line linked to a split entry whose lines leave nothing offsets nothing', () => {
    const shopping = entry('a', -100, { lines: [line('paul', -100)], linkedByLines: ids('l1') });
    const refund = entry('b', 40, { lines: [line('l1', 40, { linkedEntries: ids('a') })] });
    expect(remaining([shopping, refund])).toEqual({ 'line:paul': -100, 'line:l1': 40 });
  });

  it('linked parts of different periods do not offset; a line counts on its own day', () => {
    const card = entry('a', -100, { date: '2026-11-30', lines: [line('l1', -100, { date: '2026-12-02', linkedEntries: ids('b') })] });
    const refund = entry('b', 100, { date: '2026-11-30', linkedByLines: ids('l1') });
    const month = (day: string) => day.slice(0, 7);
    expect(remaining([card, refund], month)).toEqual({ 'line:l1': -100, 'entry:b': 100 });
    expect(remaining([card, refund])).toEqual({ 'line:l1': 0, 'entry:b': 0 });
    expect(linkedEntryParts([card])[0].date).toBe('2026-12-02');
  });

  it('without a period, nothing is offset', () => {
    const entries = [entry('a', 50, { linkedEntries: ids('b') }), entry('b', -50, { linkedEntries: ids('a') })];
    expect(linkedEntryParts(entries, null).map((part) => part.remaining)).toEqual([50, -50]);
  });

  it('a link to an entry not given offsets nothing', () => {
    expect(remaining([entry('a', -40, { linkedEntries: ids('gone') })])).toEqual({ 'entry:a': -40 });
  });
});

describe('linkedEntryTotals', () => {
  it('linked whole entries: offset, unlinked ones kept', () => {
    const entries = [entry('a', 50, { linkedEntries: ids('b') }), entry('b', -50, { linkedEntries: ids('a') }), entry('c', -20)];
    expect(linkedEntryTotals(entries)).toEqual({ incoming: 0, outgoing: 20, offset: 50 });
  });

  it('counts part by part: lines of a same entry linked together offset each other', () => {
    const shopping = entry('a', -100, { lines: [line('paul', -60, { linkedLines: ids('credit') }), line('credit', 5, { linkedLines: ids('paul') })] });
    expect(linkedEntryTotals([shopping])).toEqual({ incoming: 0, outgoing: 100, offset: 5 });
    expect(linkedEntryTotals([entry('a', -100, { lines: [line('paul', -60), line('credit', 5)] })])).toEqual({ incoming: 5, outgoing: 105, offset: 0 });
  });

  it('a line of the opposite sign offset alone: money in and out lose its amount, never more than they hold', () => {
    const shopping = entry('a', -100, { lines: [line('paul', -60), line('credit', 5, { linkedLines: ids('credit2') })] });
    const mirror = entry('b', 100, { lines: [line('paul2', 60), line('credit2', -5, { linkedLines: ids('credit') }), line('rest', 45)] });
    expect(linkedEntryTotals([shopping, mirror])).toEqual({ incoming: 105, outgoing: 105, offset: 5 });
  });

  it('a line linked to another entry: money in and out lose the same amount', () => {
    const shopping = entry('a', -100, { lines: [line('l1', -30, { linkedEntries: ids('c') })] });
    const refund = entry('c', 30, { linkedByLines: ids('l1') });
    expect(linkedEntryTotals([shopping, refund])).toEqual({ incoming: 0, outgoing: 70, offset: 30 });
  });
});
