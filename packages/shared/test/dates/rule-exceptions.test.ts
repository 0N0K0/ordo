import { describe, expect, it } from 'vitest';
import { cutSeries, DEFAULT_RECURRENCE, occurrenceDates, prunedExceptions, recurrenceSchema, shiftedDates, type Recurrence } from '../../src/dates/recurrence';
import { exceptionOn, exceptionsOfKind, ruleExceptions, skippedDays, withException, withoutException, withSkippedDays } from '../../src/dates/rule-exceptions';

/** A rule as an older version stored it: plain days, and the changes of an alarm apart. */
const OLD = { ...DEFAULT_RECURRENCE, frequency: 'DAILY', exceptions: ['2026-11-25'], changed: [{ date: '2026-11-24', cancelled: true }, { date: '2026-11-26', time: '18:00' }] };

describe('exceptions of a rule: one list, three kinds', () => {
  it('reads an old rule (plain days « rien », the changes of an alarm) at read time, whatever the path', () => {
    const expected = [
      { date: '2026-11-24', kind: 'CANCELLED' },
      { date: '2026-11-25', kind: 'NONE' },
      { date: '2026-11-26', kind: 'MOVED', time: '18:00' },
    ];
    // Raw, as the web gets it.
    expect(ruleExceptions(OLD as unknown as Recurrence)).toEqual(expected);
    // Parsed, as the API saves it: the new shape, `changed` gone.
    const parsed = recurrenceSchema.parse(OLD);
    expect(parsed.exceptions).toEqual(expected);
    expect('changed' in parsed).toBe(false);
  });

  it('only « rien » leaves out an occurrence and its count; « annulée » and « modifiée » stay occurrences', () => {
    const rule = recurrenceSchema.parse({ ...OLD, count: 3 });
    expect([...skippedDays(rule)]).toEqual(['2026-11-25']);
    expect(occurrenceDates(rule, '2026-11-23', '2026-11-23', '2026-11-30')).toEqual(['2026-11-23', '2026-11-24', '2026-11-26']);
  });

  it('one per day: a « rien » wins over a change of the same day', () => {
    const both = { ...OLD, exceptions: ['2026-11-24'] } as unknown as Recurrence;
    expect(exceptionOn(both, '2026-11-24')).toEqual({ date: '2026-11-24', kind: 'NONE' });
  });

  it('writes: set, « rien », removed, each kind found', () => {
    const rule: Recurrence = { ...DEFAULT_RECURRENCE };
    const moved = withException(rule, { date: '2026-11-24', kind: 'MOVED', time: '07:00' });
    const skipped = withSkippedDays(moved, ['2026-11-24', '2026-11-30']);
    expect(skipped.exceptions).toEqual([
      { date: '2026-11-24', kind: 'NONE' },
      { date: '2026-11-30', kind: 'NONE' },
    ]);
    expect(withoutException(skipped, '2026-11-24').exceptions).toEqual([{ date: '2026-11-30', kind: 'NONE' }]);
    expect(exceptionsOfKind(moved, 'MOVED')).toHaveLength(1);
  });

  it('shifted and pruned with every kind: a moved one moves its new day too; one no longer a day of the rule goes', () => {
    const rule = recurrenceSchema.parse({ ...OLD, changed: [{ date: '2026-11-24', startDate: '2026-11-27' }] });
    expect(shiftedDates(rule, 7).exceptions).toEqual([
      { date: '2026-12-01', kind: 'MOVED', startDate: '2026-12-04' },
      { date: '2026-12-02', kind: 'NONE' },
    ]);
    expect(prunedExceptions(rule, '2026-11-25').exceptions).toEqual([{ date: '2026-11-25', kind: 'NONE' }]);
  });
  it('« rien » and changed alone are counted apart: 5000 « rien » and 500 changes at most', () => {
    const days = Array.from({ length: 5000 }, (_, index) => `${2030 + Math.floor(index / 300)}-01-01`).map((day, index) => day.replace('-01-01', `-${String(1 + Math.floor((index % 300) / 28)).padStart(2, '0')}-${String(1 + (index % 28)).padStart(2, '0')}`));
    expect(recurrenceSchema.safeParse({ ...OLD, exceptions: days }).success).toBe(true);
    expect(recurrenceSchema.safeParse({ ...OLD, exceptions: [...days, '2050-01-01'], changed: [] }).success).toBe(false);
  });
});

describe('number of times: a deleted occurrence never counts', () => {
  it('« tous les lundis, 5 fois » from Monday 2 with Monday 9 deleted: 2, 16, 23, 30 and 7', () => {
    const rule = recurrenceSchema.parse({ ...DEFAULT_RECURRENCE, weekdays: [1], count: 5, exceptions: [{ date: '2026-11-09', kind: 'NONE' }] });
    expect(occurrenceDates(rule, '2026-11-02', '2026-11-02', '2027-01-31')).toEqual(['2026-11-02', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
  });
  it('a series cut (« Celle-ci et les suivantes ») with its number of times changed keeps the one given, deleted days not counted', () => {
    // Weekly from 2026-11-02, 6 times, 11-09 deleted: 11-02, 16, 23, 30, 12-07, 14; from 11-30, 3 times.
    const before = recurrenceSchema.parse({ ...DEFAULT_RECURRENCE, weekdays: [1], count: 6, exceptions: [{ date: '2026-11-09', kind: 'NONE' }] });
    const series = cutSeries({ ...before, count: 3 }, before, '2026-11-02', '2026-11-30', 0);
    expect(series.flatMap((item) => occurrenceDates(item.rule, item.start, item.start, '2027-03-01'))).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
  });
});
