import { describe, expect, it } from 'vitest';
import { DEFAULT_RECURRENCE, occurrenceDates, recurrenceSchema, splitRule, type Recurrence } from '../../src/dates/recurrence';
import { exceptionsCutAt, type RuleException } from '../../src/dates/rule-exceptions';

/** Every Monday from Monday 2 November 2026. */
const START = '2026-11-02';
const MONDAYS: Recurrence = { ...DEFAULT_RECURRENCE, weekdays: [1] };

/**
 * Days of a rule from a first day, up to the end of January 2027.
 * @param {Recurrence} rule Rule.
 * @param {string} start First day.
 * @returns {string[]} Days.
 */
const days = (rule: Recurrence, start: string) => occurrenceDates(rule, start, start, '2027-01-31');

describe('rule split at an occurrence (« Celle-ci et les suivantes »)', () => {
  it('without end: the item ends the day before, the new one goes on from the occurrence', () => {
    const split = splitRule(MONDAYS, START, '2026-11-23')!;
    expect(split.before.until).toBe('2026-11-22');
    expect(days(split.before, START)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    expect(split.after.start).toBe('2026-11-23');
    expect(split.after.rule.until).toBeNull();
    expect(days(split.after.rule, split.after.start).slice(0, 3)).toEqual(['2026-11-23', '2026-11-30', '2026-12-07']);
  });

  it('with a count: the item keeps those before, the new one the remaining ones (a cancelled one takes none)', () => {
    const rule = recurrenceSchema.parse({ ...MONDAYS, count: 5, exceptions: [{ date: '2026-11-09', kind: 'CANCELLED' }] });
    const split = splitRule(rule, START, '2026-11-23')!;
    expect(split.before.count).toBe(2);
    expect(days(split.before, START)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    expect(split.after.rule.count).toBe(3);
    expect(days(split.after.rule, split.after.start)).toEqual(['2026-11-23', '2026-11-30', '2026-12-07']);
  });

  it('with an end date: the new one keeps it', () => {
    const rule = { ...MONDAYS, until: '2026-12-14' };
    const split = splitRule(rule, START, '2026-11-23')!;
    expect(split.before.until).toBe('2026-11-22');
    expect(split.after.rule.until).toBe('2026-12-14');
    expect(days(split.after.rule, split.after.start)).toEqual(['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
  });

  it('exceptions: those before stay with the item, those from the day go with the new one, a period is cut in two', () => {
    const rule = recurrenceSchema.parse({
      ...MONDAYS,
      exceptions: [
        { date: '2026-11-09', kind: 'CANCELLED', reason: 'Congés' },
        { date: '2026-11-16', to: '2026-11-30', kind: 'MOVED', time: '10:00' },
        { date: '2026-12-07', kind: 'NONE' },
      ],
    });
    const split = splitRule(rule, START, '2026-11-23')!;
    expect(split.before.exceptions).toEqual([
      { date: '2026-11-09', kind: 'CANCELLED', reason: 'Congés' },
      { date: '2026-11-16', to: '2026-11-22', kind: 'MOVED', time: '10:00' },
    ]);
    expect(split.after.rule.exceptions).toEqual([
      { date: '2026-11-23', to: '2026-11-30', kind: 'MOVED', time: '10:00' },
      { date: '2026-12-07', kind: 'NONE' },
    ]);
  });

  it('an earlier occurrence moved after the day stays with the item, as in a series of events', () => {
    const rule = recurrenceSchema.parse({ ...MONDAYS, exceptions: [{ date: '2026-11-16', kind: 'MOVED', startDate: '2026-11-25' }] });
    const split = splitRule(rule, START, '2026-11-23')!;
    expect(split.before.exceptions).toEqual([{ date: '2026-11-16', kind: 'MOVED', startDate: '2026-11-25' }]);
    expect(split.after.rule.exceptions).toEqual([]);
  });

  it('monthly on the 31st: the new one stays on the last days, not on the day it starts', () => {
    const rule: Recurrence = { ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' };
    const split = splitRule(rule, '2026-10-31', '2026-11-30')!;
    expect(split.after.start).toBe('2026-11-30');
    expect(occurrenceDates(split.after.rule, split.after.start, split.after.start, '2027-01-31')).toEqual(['2026-11-30', '2026-12-31', '2027-01-31']);
  });

  it('on its first occurrence: none (« Celle-ci et les suivantes » is « Toutes »)', () => {
    expect(splitRule(MONDAYS, START, START)).toBeNull();
    // Its first one « supprimée »: the next one is the first.
    const rule = recurrenceSchema.parse({ ...MONDAYS, exceptions: [{ date: START, kind: 'NONE' }] });
    expect(splitRule(rule, START, '2026-11-09')).toBeNull();
  });
});

describe('exceptions cut at a day (`exceptionsCutAt`)', () => {
  it('keeps the days before and from it apart, a period reaching it cut in two (one day left: that day)', () => {
    const exceptions: RuleException[] = [
      { date: '2026-11-02', kind: 'CANCELLED' },
      { date: '2026-11-09', to: '2026-11-30', kind: 'MOVED', time: '10:00' },
      // Ending the day before: all before; one day left after: that day alone.
      { date: '2026-11-10', to: '2026-11-15', kind: 'NONE' },
      { date: '2026-11-15', to: '2026-11-16', kind: 'CANCELLED' },
      { date: '2026-12-07', kind: 'NONE' },
    ];
    expect(exceptionsCutAt(exceptions, '2026-11-16')).toEqual({
      before: [
        { date: '2026-11-02', kind: 'CANCELLED' },
        { date: '2026-11-09', to: '2026-11-15', kind: 'MOVED', time: '10:00' },
        { date: '2026-11-10', to: '2026-11-15', kind: 'NONE' },
        { date: '2026-11-15', to: null, kind: 'CANCELLED' },
      ],
      after: [
        { date: '2026-11-16', to: '2026-11-30', kind: 'MOVED', time: '10:00' },
        { date: '2026-11-16', to: null, kind: 'CANCELLED' },
        { date: '2026-12-07', kind: 'NONE' },
      ],
    });
  });
});
