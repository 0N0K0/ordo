import { describe, expect, it } from 'vitest';
import { forecastOccurrences, pendingParts, type OccurringForecast } from '../../src/accounting/treasury';
import { DEFAULT_RECURRENCE } from '../../src/dates/recurrence';

/** « Loyer + charges », −900 € a month: Loyer −800 €, Charges 10 % (−90 €), −10 € left. */
const LINES = [
  { id: 'rent', mode: 'AMOUNT' as const, value: -800 },
  { id: 'charges', mode: 'PERCENT' as const, value: 10 },
];

/**
 * The forecast, every month from 5 November 2026, with parts realized.
 * @param {OccurringForecast['realized']} realized Parts realized.
 * @returns {OccurringForecast} Forecast.
 */
const forecast = (realized: OccurringForecast['realized'] = []): OccurringForecast => ({
  date: '2026-11-05',
  amount: -900,
  rule: { ...DEFAULT_RECURRENCE, frequency: 'MONTHLY', exceptions: [{ date: '2026-12-05', kind: 'MOVED', amount: -1000 }] },
  realized,
  lines: LINES,
});

/**
 * The occurrence of a day still expected (its amount and parts), none when realized.
 * @param {OccurringForecast} item Forecast.
 * @param {string} day Day.
 * @returns {object | undefined} Occurrence.
 */
const on = (item: OccurringForecast, day: string) => forecastOccurrences(item, day, day)[0];

describe('parts of an occurrence of a split forecast', () => {
  it('a part realized: the others still expected, their amounts only', () => {
    expect(on(forecast([{ date: '2026-11-05', part: 'LINE', lineId: 'rent', expected: null }]), '2026-11-05')).toEqual({ date: '2026-11-05', amount: -100, pending: { lines: [null, -9000], rest: -1000 } });
  });

  it('every part realized (lines and what they leave), or all of it: no longer expected', () => {
    const parts = [
      { date: '2026-11-05', part: 'LINE' as const, lineId: 'rent', expected: null },
      { date: '2026-11-05', part: 'LINE' as const, lineId: 'charges', expected: null },
      { date: '2026-11-05', part: 'REST' as const, lineId: null, expected: null },
    ];
    expect(on(forecast(parts), '2026-11-05')).toBeUndefined();
    expect(on(forecast(parts.slice(0, 2)), '2026-11-05')?.amount).toBe(-10);
    expect(pendingParts(-900, LINES, [{ part: 'WHOLE', lineId: null, expected: null }])).toBeNull();
  });

  it('a « modifiée » occurrence: percentages of its other amount, amounts fixed, the rest the difference', () => {
    expect(on(forecast([{ date: '2026-12-05', part: 'LINE', lineId: 'rent', expected: null }]), '2026-12-05')).toEqual({ date: '2026-12-05', amount: -200, pending: { lines: [null, -10000], rest: -10000 } });
  });

  it('a part whose line of the forecast was deleted since: what it expected is not expected again', () => {
    const deleted = { ...forecast([{ date: '2026-11-05', part: 'LINE', lineId: null, expected: -80000 }]), lines: [LINES[1]] };
    expect(on(deleted, '2026-11-05')).toEqual({ date: '2026-11-05', amount: -100, pending: { lines: [-9000], rest: -1000 } });
  });

  it('that line deleted and the forecast lowered since: what is left goes to 0, never the other way', () => {
    const lowered = { ...forecast([{ date: '2026-11-05', part: 'LINE', lineId: null, expected: -80000 }]), amount: -100, rule: null, date: '2026-11-05', lines: [{ id: 'charges', mode: 'AMOUNT' as const, value: -100 }] };
    expect(pendingParts(-100, lowered.lines, lowered.realized)).toEqual({ lines: [-10000], rest: 0 });
  });

  it('a line of 0 €: no part expected, it never keeps an occurrence pending', () => {
    const lines = [...LINES, { id: 'zero', mode: 'AMOUNT' as const, value: 0 }];
    expect(pendingParts(-900, lines, [])).toEqual({ lines: [-80000, -9000, null], rest: -1000 });
    const realized = [
      { part: 'LINE' as const, lineId: 'rent', expected: null },
      { part: 'LINE' as const, lineId: 'charges', expected: null },
      { part: 'REST' as const, lineId: null, expected: null },
    ];
    expect(pendingParts(-900, lines, realized)).toBeNull();
    expect(pendingParts(-100, [{ id: 'zero', mode: 'AMOUNT', value: 0 }, { id: 'all', mode: 'AMOUNT', value: -100 }], [{ part: 'LINE', lineId: 'all', expected: null }])).toBeNull();
  });
});
