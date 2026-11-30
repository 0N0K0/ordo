import { skippedExceptions } from '../../src/dates/rule-exceptions';
import { describe, expect, it } from 'vitest';
import {
  crossedWeeks,
  cutSeries,
  lastCountedOccurrence,
  maxSpanDays,
  movedWeekdays,
  occurrenceDates,
  occurrencesBefore,
  recurrenceSchema,
  ruleCountsFromDay,
  ruleMovedTo,
  seriesHolding,
  seriesOn,
  shiftedRulePieces,
  shiftedSeries,
  spanEnd,
  weeksChange,
  type Duration,
  type MovedSeries,
} from '../../src/dates/recurrence';
import { addDays, daysBetween, isoWeek, weekdayOfDate } from '../../src/dates/days';
import { allDates, rule } from '../rules';

/** Mondays and Fridays every 2 weeks from Monday 2026-11-02, 6 occurrences. */
const MON_FRI_2W = rule({ weekdays: [1, 5], interval: 2, count: 6 });
const MON_FRI_2W_DATES = ['2026-11-02', '2026-11-06', '2026-11-16', '2026-11-20', '2026-11-30', '2026-12-04'];

/**
 * Every occurrence of the series a series became, in order.
 * @param {MovedSeries[]} series Series.
 * @returns {string[]} Dates.
 */
const datesOf = (series: MovedSeries[]): string[] => series.flatMap((item) => allDates(item.rule, item.start)).sort();

describe('occurrenceDates: frequencies', () => {
  it('daily every n days counts from the first date', () => {
    expect(occurrenceDates(rule({ frequency: 'DAILY', interval: 3 }), '2026-11-02', '2026-11-03', '2026-11-12')).toEqual(['2026-11-05', '2026-11-08', '2026-11-11']);
  });

  it('weekly without weekdays: the weekday of the first date', () => {
    expect(occurrenceDates(rule({}), '2026-11-04', '2026-11-01', '2026-11-20')).toEqual(['2026-11-04', '2026-11-11', '2026-11-18']);
  });

  it('weekly with weekdays: every chosen weekday, the first date included', () => {
    expect(occurrenceDates(rule({ weekdays: [2, 4] }), '2026-11-03', '2026-11-01', '2026-11-12')).toEqual(['2026-11-03', '2026-11-05', '2026-11-10', '2026-11-12']);
  });

  it('every n weeks counts weeks from the week of the first date (Monday to Sunday)', () => {
    // First date a Friday: the Monday of the same week is on the rhythm too, the week after is not.
    expect(occurrenceDates(rule({ weekdays: [1, 5], interval: 2 }), '2026-11-06', '2026-11-01', '2026-11-30')).toEqual(['2026-11-06', '2026-11-16', '2026-11-20', '2026-11-30']);
  });

  it('a day of a weekly rule before the first date never occurs', () => {
    expect(occurrenceDates(rule({ weekdays: [1, 5] }), '2026-11-04', '2026-11-01', '2026-11-08')).toEqual(['2026-11-06']);
  });

  it('even ISO weeks, whatever the interval', () => {
    const dates = occurrenceDates(rule({ weekdays: [1], weekParity: 'EVEN', interval: 3 }), '2026-11-02', '2026-11-02', '2026-12-01');
    expect(dates).toEqual(['2026-11-09', '2026-11-23']);
    expect(dates.every((date) => isoWeek(date) % 2 === 0)).toBe(true);
  });

  it('odd ISO weeks: week 53 and week 1 follow each other (two odd weeks in a row)', () => {
    expect(isoWeek('2026-12-28')).toBe(53);
    expect(occurrenceDates(rule({ weekdays: [1], weekParity: 'ODD' }), '2026-12-14', '2026-12-14', '2027-01-20')).toEqual(['2026-12-14', '2026-12-28', '2027-01-04', '2027-01-18']);
  });

  it('even ISO weeks: none in weeks 53 and 1', () => {
    expect(occurrenceDates(rule({ weekdays: [1], weekParity: 'EVEN' }), '2026-12-21', '2026-12-21', '2027-01-20')).toEqual(['2026-12-21', '2027-01-11']);
  });

  it('monthly « le 15 »: the same day number every month', () => {
    expect(occurrenceDates(rule({ frequency: 'MONTHLY', monthlyMode: 'DAY' }), '2026-01-15', '2026-01-01', '2026-03-31')).toEqual(['2026-01-15', '2026-02-15', '2026-03-15']);
  });

  it('monthly on the 31st: the last day of a shorter month', () => {
    expect(occurrenceDates(rule({ frequency: 'MONTHLY', monthlyMode: 'DAY' }), '2026-01-31', '2026-01-01', '2026-04-30')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  });

  it('monthly on a chosen day number rather than the first date’s', () => {
    expect(occurrenceDates(rule({ frequency: 'MONTHLY', monthlyMode: 'DAY', monthDay: 30 }), '2026-01-10', '2026-01-01', '2026-03-31')).toEqual(['2026-01-30', '2026-02-28', '2026-03-30']);
  });

  it('every n months counts months from the first date', () => {
    expect(occurrenceDates(rule({ frequency: 'MONTHLY', monthlyMode: 'DAY', interval: 2 }), '2026-11-15', '2026-11-01', '2027-03-31')).toEqual(['2026-11-15', '2027-01-15', '2027-03-15']);
  });

  it('monthly « 2e mardi »: the position of the first date', () => {
    expect(occurrenceDates(rule({ frequency: 'MONTHLY', monthlyMode: 'WEEKDAY' }), '2026-11-10', '2026-11-01', '2027-01-31')).toEqual(['2026-11-10', '2026-12-08', '2027-01-12']);
  });

  it('monthly last weekday (position -1)', () => {
    expect(occurrenceDates(rule({ frequency: 'MONTHLY', monthlyMode: 'WEEKDAY', position: -1, weekday: 5 }), '2026-11-27', '2026-11-01', '2027-01-31')).toEqual(['2026-11-27', '2026-12-25', '2027-01-29']);
  });

  it('monthly weekday without a chosen position: a first date that is the last of its month means « the last »', () => {
    // Tuesday 2026-11-24 is both the 4th and the last Tuesday of November: December gives its last one (the 29th, the 5th).
    expect(occurrenceDates(rule({ frequency: 'MONTHLY', monthlyMode: 'WEEKDAY' }), '2026-11-24', '2026-11-01', '2026-12-31')).toEqual(['2026-11-24', '2026-12-29']);
  });

  it('monthly chosen 4th weekday: the 4th even when a 5th exists', () => {
    expect(occurrenceDates(rule({ frequency: 'MONTHLY', monthlyMode: 'WEEKDAY', position: 4, weekday: 2 }), '2026-11-24', '2026-11-01', '2026-12-31')).toEqual(['2026-11-24', '2026-12-22']);
  });

  it('yearly on a day number: 29 February falls on the 28th of a common year', () => {
    expect(occurrenceDates(rule({ frequency: 'YEARLY', monthlyMode: 'DAY' }), '2024-02-29', '2024-01-01', '2028-12-31')).toEqual(['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
  });

  it('yearly on the nth weekday of a month (first Saturday of April)', () => {
    expect(occurrenceDates(rule({ frequency: 'YEARLY', monthlyMode: 'WEEKDAY', position: 1, weekday: 6, month: 4 }), '2026-01-01', '2026-01-01', '2027-12-31')).toEqual(['2026-04-04', '2027-04-03']);
  });

  it('yearly on a weekday of an ISO week (Monday of week 51)', () => {
    const dates = occurrenceDates(rule({ frequency: 'YEARLY', monthlyMode: 'WEEK' }), '2026-12-14', '2026-12-01', '2028-12-31');
    expect(dates).toEqual(['2026-12-14', '2027-12-20', '2028-12-18']);
    expect(dates.map(isoWeek)).toEqual([51, 51, 51]);
  });

  it('yearly on week 53: no occurrence in a year without one', () => {
    expect(occurrenceDates(rule({ frequency: 'YEARLY', monthlyMode: 'WEEK' }), '2026-12-28', '2026-12-01', '2028-12-31')).toEqual(['2026-12-28']);
  });

  it('every n years counts years from the first date', () => {
    expect(occurrenceDates(rule({ frequency: 'YEARLY', monthlyMode: 'DAY', interval: 2 }), '2026-03-10', '2026-01-01', '2030-12-31')).toEqual(['2026-03-10', '2028-03-10', '2030-03-10']);
  });
});

describe('occurrenceDates: end, exceptions', () => {
  it('ends on its last date, included', () => {
    expect(occurrenceDates(rule({ frequency: 'DAILY', interval: 1, until: '2026-11-04' }), '2026-11-02', '2026-11-01', '2026-11-30')).toEqual(['2026-11-02', '2026-11-03', '2026-11-04']);
  });

  it('a number of occurrences counts from the first date, even when the range starts later', () => {
    expect(occurrenceDates(rule({ frequency: 'DAILY', interval: 1, count: 3 }), '2026-11-02', '2026-11-03', '2026-11-30')).toEqual(['2026-11-03', '2026-11-04']);
  });

  it('exceptions, and the days of a former pause, do not occur and are not counted', () => {
    const repeated = rule({ frequency: 'DAILY', interval: 1, count: 3, exceptions: skippedExceptions(['2026-11-03']), pauses: [{ from: '2026-11-05', to: '2026-11-06' }] });
    expect(occurrenceDates(repeated, '2026-11-02', '2026-11-01', '2026-11-30')).toEqual(['2026-11-02', '2026-11-04', '2026-11-07']);
  });

  it('the first date excluded is no occurrence', () => {
    expect(occurrenceDates(rule({ exceptions: skippedExceptions(['2026-11-02']) }), '2026-11-02', '2026-11-01', '2026-11-10')).toEqual(['2026-11-09']);
  });

  it('nothing before the first date', () => {
    expect(occurrenceDates(rule({ frequency: 'DAILY', interval: 1 }), '2026-11-10', '2026-11-01', '2026-11-09')).toEqual([]);
  });

  it('occurrencesBefore counts those before a date, the date excluded, its number of occurrences ignored', () => {
    expect(occurrencesBefore(MON_FRI_2W, '2026-11-02', '2026-11-16')).toBe(2);
    expect(occurrencesBefore(MON_FRI_2W, '2026-11-02', '2027-06-01')).toBeGreaterThan(6);
    expect(occurrencesBefore(MON_FRI_2W, '2026-11-02', '2026-11-02')).toBe(0);
  });
});

describe('recurrenceSchema', () => {
  it('refuses an end date with a number of occurrences', () => {
    const result = recurrenceSchema.safeParse(rule({ until: '2026-12-31', count: 3 }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe('Choisissez une date de fin ou un nombre d’occurrences.');
  });

  it('interval 1 to 999, count 1 to 9999', () => {
    expect(recurrenceSchema.safeParse(rule({ interval: 0 })).success).toBe(false);
    expect(recurrenceSchema.safeParse(rule({ interval: 1000 })).success).toBe(false);
    expect(recurrenceSchema.safeParse(rule({ count: 10000 })).success).toBe(false);
    expect(recurrenceSchema.safeParse(rule({ interval: 999, count: 9999 })).success).toBe(true);
  });

  it('refuses a former pause ending before it starts', () => {
    expect(recurrenceSchema.safeParse({ ...rule({}), pauses: [{ from: '2026-11-10', to: '2026-11-09' }] }).success).toBe(false);
  });

  it('reads former pauses as exceptions on the days they may occur, and never keeps them', () => {
    const read = rule({ weekdays: [1], exceptions: skippedExceptions(['2026-11-30']), pauses: [{ from: '2026-11-09', to: '2026-11-17' }] });
    expect(read.exceptions).toEqual(skippedExceptions(['2026-11-09', '2026-11-16', '2026-11-30']));
    expect('pauses' in read).toBe(false);
    expect(rule({ frequency: 'MONTHLY', monthDay: 31, pauses: [{ from: '2027-02-01', to: '2027-04-30' }] }).exceptions).toEqual(skippedExceptions(['2027-02-28', '2027-03-31', '2027-04-30']));
  });

  it('a former pause on a day-of-month rule with a weekday left from another mode: every paused day of the month taken away', () => {
    expect(rule({ frequency: 'MONTHLY', monthlyMode: 'DAY', monthDay: null, weekday: 3, pauses: [{ from: '2026-12-10', to: '2026-12-10' }] }).exceptions).toEqual(skippedExceptions(['2026-12-10']));
  });

  it('a former pause past the end of the rule: only its days up to that end', () => {
    expect(rule({ frequency: 'DAILY', until: '2026-11-11', pauses: [{ from: '2026-11-10', to: '2026-11-20' }] }).exceptions).toEqual(skippedExceptions(['2026-11-10', '2026-11-11']));
  });

  it('a former pause too long for the exceptions: its last days left out, 5000 exceptions at most', () => {
    expect(rule({ frequency: 'DAILY', pauses: [{ from: '2026-01-01', to: '2046-01-01' }] }).exceptions).toHaveLength(5000);
  });
});

describe('ruleCountsFromDay', () => {
  it('every n (n > 1) and a number of occurrences depend on the day counted from; even / odd weeks do not', () => {
    expect(ruleCountsFromDay(null)).toBe(false);
    expect(ruleCountsFromDay(rule({}))).toBe(false);
    expect(ruleCountsFromDay(rule({ interval: 2 }))).toBe(true);
    expect(ruleCountsFromDay(rule({ interval: 2, weekParity: 'EVEN' }))).toBe(false);
    expect(ruleCountsFromDay(rule({ count: 4 }))).toBe(true);
  });
});

describe('spanEnd: duration of an occurrence', () => {
  const duration = (fields: Partial<Duration>): Duration => ({ unit: 'DAYS', count: 1, day: null, month: null, week: null, ...fields });

  it('N days, both included', () => {
    expect(spanEnd(duration({ count: 3 }), '2026-11-02')).toBe('2026-11-04');
  });

  it('N weeks: to the Sunday of the last week', () => {
    expect(spanEnd(duration({ unit: 'WEEKS', count: 1 }), '2026-11-04')).toBe('2026-11-08');
    expect(spanEnd(duration({ unit: 'WEEKS', count: 2 }), '2026-11-04')).toBe('2026-11-15');
  });

  it('N months: to the last day of the last month, over a year end', () => {
    expect(spanEnd(duration({ unit: 'MONTHS', count: 1 }), '2026-11-15')).toBe('2026-11-30');
    expect(spanEnd(duration({ unit: 'MONTHS', count: 4 }), '2026-11-15')).toBe('2027-02-28');
  });

  it('N months from the first or last day of a month, and over several years', () => {
    expect(spanEnd(duration({ unit: 'MONTHS', count: 1 }), '2026-12-01')).toBe('2026-12-31');
    expect(spanEnd(duration({ unit: 'MONTHS', count: 1 }), '2026-02-28')).toBe('2026-02-28');
    expect(spanEnd(duration({ unit: 'MONTHS', count: 2 }), '2026-12-31')).toBe('2027-01-31');
    expect(spanEnd(duration({ unit: 'MONTHS', count: 25 }), '2026-01-10')).toBe('2028-01-31');
  });

  it('N months never lasts longer than maxSpanDays looks back', () => {
    for (const count of [1, 2, 12, 36]) {
      const months = duration({ unit: 'MONTHS', count });
      for (const start of ['2026-01-01', '2026-07-31', '2027-12-01']) {
        expect(daysBetween(start, spanEnd(months, start)) + 1).toBeLessThanOrEqual(maxSpanDays(months));
      }
    }
  });

  it('to a day of the month: this month, or the next one when it comes before', () => {
    expect(spanEnd(duration({ unit: 'TO_DAY', day: 20 }), '2026-11-15')).toBe('2026-11-20');
    expect(spanEnd(duration({ unit: 'TO_DAY', day: 10 }), '2026-12-15')).toBe('2027-01-10');
  });

  it('to the 31st: the last day of a shorter month', () => {
    expect(spanEnd(duration({ unit: 'TO_DAY', day: 31 }), '2026-02-10')).toBe('2026-02-28');
  });

  it('to a day of a month of the year: this year, or the next one when it comes before', () => {
    expect(spanEnd(duration({ unit: 'TO_DAY', day: 5, month: 1 }), '2026-11-15')).toBe('2027-01-05');
    expect(spanEnd(duration({ unit: 'TO_DAY', day: 5, month: 12 }), '2026-11-15')).toBe('2026-12-05');
  });

  it('to an ISO week: its Sunday, in the next ISO year when it comes before', () => {
    expect(spanEnd(duration({ unit: 'TO_WEEK', week: 53 }), '2026-12-01')).toBe('2027-01-03');
    expect(spanEnd(duration({ unit: 'TO_WEEK', week: 2 }), '2026-12-30')).toBe('2027-01-17');
  });

  it('to a month: its last day, next year when it comes before', () => {
    expect(spanEnd(duration({ unit: 'TO_MONTH', month: 2 }), '2026-11-15')).toBe('2027-02-28');
    expect(spanEnd(duration({ unit: 'TO_MONTH' }), '2026-11-15')).toBe('2026-11-30');
  });
});

describe('crossedWeeks / weeksChange', () => {
  it('weeks crossed: past Sunday the next one, before Monday the previous one', () => {
    expect(crossedWeeks(1, 3)).toBe(0);
    expect(crossedWeeks(5, 3)).toBe(1);
    expect(crossedWeeks(7, 1)).toBe(1);
    expect(crossedWeeks(1, -1)).toBe(-1);
    expect(crossedWeeks(1, 7)).toBe(1);
    expect(crossedWeeks(3, -9)).toBe(-1);
    expect(crossedWeeks(3, -10)).toBe(-2);
  });

  it('even / odd weeks change on any number of weeks; every n weeks on a number that is not a multiple of n', () => {
    expect(weeksChange(rule({ weekParity: 'EVEN' }), 1)).toBe(true);
    expect(weeksChange(rule({ weekParity: 'EVEN' }), -2)).toBe(true);
    expect(weeksChange(rule({ weekParity: 'EVEN' }), 0)).toBe(false);
    expect(weeksChange(rule({ interval: 3 }), 3)).toBe(false);
    expect(weeksChange(rule({ interval: 3 }), -1)).toBe(true);
    expect(weeksChange(rule({}), 1)).toBe(false);
    expect(weeksChange(rule({ frequency: 'DAILY', interval: 2 }), 1)).toBe(false);
  });
});

describe('ruleMovedTo', () => {
  it('takes the monthly and yearly values of the new day', () => {
    expect(ruleMovedTo(rule({ frequency: 'MONTHLY' }), '2026-11-10')).toMatchObject({ monthDay: 10, weekday: 2, position: 2, month: 11, week: 46 });
  });

  it('a 5th weekday becomes « the last »; a last 4th stays 4th unless it was last before', () => {
    expect(ruleMovedTo(rule({ frequency: 'MONTHLY' }), '2026-12-29').position).toBe(-1);
    expect(ruleMovedTo(rule({ frequency: 'MONTHLY', position: 2 }), '2026-11-24').position).toBe(4);
    expect(ruleMovedTo(rule({ frequency: 'MONTHLY', position: -1 }), '2026-11-24').position).toBe(-1);
  });
});

describe('movedWeekdays', () => {
  it('turns the weekdays and swaps even / odd weeks when they change week an odd number of times', () => {
    const moved = movedWeekdays(rule({ weekdays: [5], weekParity: 'EVEN' }), null, [5], 3);
    expect(moved).toEqual({ rule: expect.objectContaining({ weekdays: [1], weekParity: 'ODD' }), anchor: null });
  });

  it('keeps the parity within the same week', () => {
    expect(movedWeekdays(rule({ weekdays: [1], weekParity: 'EVEN' }), null, [1], 3).rule).toMatchObject({ weekdays: [4], weekParity: 'EVEN' });
  });

  it('keeps the parity over two weeks', () => {
    expect(movedWeekdays(rule({ weekdays: [1], weekParity: 'ODD' }), null, [1], 14).rule.weekParity).toBe('ODD');
  });

  it('every n weeks: the anchor becomes the first of those weekdays on the rhythm, moved', () => {
    const moved = movedWeekdays(rule({ weekdays: [1, 5], interval: 2 }), '2026-11-02', [5], 3);
    expect(moved.rule.weekdays).toEqual([1]);
    expect(moved.anchor).toBe('2026-11-09');
  });

  it('a rule without weekdays keeps none (the weekday comes from its first date)', () => {
    expect(movedWeekdays(rule({ interval: 2 }), '2026-11-04', [3], 2)).toEqual({ rule: expect.objectContaining({ weekdays: [] }), anchor: '2026-11-06' });
  });

  it('moving earlier turns the weekdays back, past Monday to the previous week', () => {
    expect(movedWeekdays(rule({ weekdays: [1], weekParity: 'EVEN' }), null, [1], -1).rule).toMatchObject({ weekdays: [7], weekParity: 'ODD' });
  });
});

describe('shiftedRulePieces', () => {
  it('no move: the rule unchanged', () => {
    expect(shiftedRulePieces(MON_FRI_2W, '2026-11-02', 0, '2026-11-02')).toEqual([{ rule: MON_FRI_2W, anchor: null }]);
  });

  it('daily: end and exceptions moved, one piece', () => {
    const daily = rule({ frequency: 'DAILY', interval: 2, until: '2026-11-30', exceptions: skippedExceptions(['2026-11-10']), pauses: [{ from: '2026-11-20', to: '2026-11-21' }] });
    expect(shiftedRulePieces(daily, null, 2, '2026-11-02')).toEqual([
      { rule: { ...daily, until: '2026-12-02', exceptions: skippedExceptions(['2026-11-12', '2026-11-22', '2026-11-23']) }, anchor: null },
    ]);
  });

  it('every week: one piece, weekdays turned (even when some change week)', () => {
    const [piece, ...others] = shiftedRulePieces(rule({ weekdays: [1, 5] }), null, 3, '2026-11-02');
    expect(others).toEqual([]);
    expect(piece.rule.weekdays).toEqual([1, 4]);
  });

  it('monthly: the values of the first occurrence, moved', () => {
    const [piece] = shiftedRulePieces(rule({ frequency: 'MONTHLY', monthlyMode: 'DAY' }), '2026-01-15', 3, '2026-01-15');
    expect(piece.rule.monthDay).toBe(18);
  });

  it('every n weeks, all weekdays in the same week: one piece', () => {
    expect(shiftedRulePieces(MON_FRI_2W, '2026-11-02', 1, '2026-11-02')).toHaveLength(1);
  });

  it('mixed shift: two pieces, each on its own weekdays and anchor; the count becomes the day of the last occurrence, moved', () => {
    const pieces = shiftedRulePieces(MON_FRI_2W, '2026-11-02', 3, '2026-11-02');
    expect(pieces).toEqual([
      { rule: expect.objectContaining({ weekdays: [4], count: null, until: '2026-12-07' }), anchor: '2026-11-05' },
      { rule: expect.objectContaining({ weekdays: [1], count: null, until: '2026-12-07' }), anchor: '2026-11-09' },
    ]);
  });

  it('mixed shift on even / odd weeks: only the piece changing week swaps its parity', () => {
    const pieces = shiftedRulePieces(rule({ weekdays: [1, 5], weekParity: 'EVEN' }), null, 3, '2026-11-09');
    expect(pieces.map((piece) => [piece.rule.weekdays, piece.rule.weekParity])).toEqual([
      [[4], 'EVEN'],
      [[1], 'ODD'],
    ]);
  });
});

describe('shiftedSeries', () => {
  it('mixed shift: Mon + Fri every 2 weeks, 6 occurrences, +3 days → Thursdays 11-05, 11-19, 12-03 and Mondays 11-09, 11-23, 12-07', () => {
    const series = shiftedSeries(MON_FRI_2W, '2026-11-02', 3);
    expect(series.map((item) => [item.start, item.rule.weekdays])).toEqual([
      ['2026-11-05', [4]],
      ['2026-11-09', [1]],
    ]);
    expect(allDates(series[0].rule, series[0].start)).toEqual(['2026-11-05', '2026-11-19', '2026-12-03']);
    expect(allDates(series[1].rule, series[1].start)).toEqual(['2026-11-09', '2026-11-23', '2026-12-07']);
  });

  it('every occurrence moves by the same days: none lost, none added', () => {
    expect(datesOf(shiftedSeries(MON_FRI_2W, '2026-11-02', 3))).toEqual(MON_FRI_2W_DATES.map((date) => addDays(date, 3)));
    expect(datesOf(shiftedSeries(MON_FRI_2W, '2026-11-02', -2))).toEqual(MON_FRI_2W_DATES.map((date) => addDays(date, -2)));
  });

  it('even / odd weeks moved within a year: the same occurrences, moved', () => {
    const even = rule({ weekdays: [1, 5], weekParity: 'EVEN', until: '2026-12-20' });
    expect(datesOf(shiftedSeries(even, '2026-11-09', 3))).toEqual(allDates(even, '2026-11-09').map((date) => addDays(date, 3)));
  });

  it('even / odd weeks moved across a year with week 53: the same occurrences, moved (the Friday of week 53 to the Monday of week 1 too)', () => {
    const odd = rule({ weekdays: [1, 5], weekParity: 'ODD', until: '2027-01-31' });
    const moved = allDates(odd, '2026-12-14').map((date) => addDays(date, 3));
    expect(moved).toContain('2027-01-04');
    expect(datesOf(shiftedSeries(odd, '2026-12-14', 3))).toEqual(moved);
  });

  it('every week: one series from the first day moved', () => {
    const series = shiftedSeries(rule({ weekdays: [1, 5], count: 4 }), '2026-11-02', 3);
    expect(series).toHaveLength(1);
    expect(allDates(series[0].rule, series[0].start)).toEqual(['2026-11-05', '2026-11-09', '2026-11-12', '2026-11-16']);
  });

  it('a series with an end date keeps the same occurrences, moved', () => {
    const until = rule({ weekdays: [1, 5], interval: 2, until: '2026-12-04' });
    expect(datesOf(shiftedSeries(until, '2026-11-02', 3))).toEqual(MON_FRI_2W_DATES.map((date) => addDays(date, 3)));
  });

  it('a piece that would start after the end of the series makes no series', () => {
    // One occurrence (Monday 11-02): its Fridays, moved to Mondays, would start on 11-09, after the new end (11-05).
    const series = shiftedSeries(rule({ weekdays: [1, 5], interval: 2, count: 1 }), '2026-11-02', 3);
    expect(series.map((item) => item.start)).toEqual(['2026-11-05']);
    expect(series[0].rule.weekdays).toEqual([4]);
    expect(datesOf(series)).toEqual(['2026-11-05']);
  });

  it('a piece whose days are all excluded or paused is kept: they can be given back', () => {
    // Mon + Fri every 2 weeks until Mon 11-16: +3 days, the Fridays (11-06) become Mondays 11-09, excluded.
    const excluded = rule({ weekdays: [1, 5], interval: 2, until: '2026-11-16', exceptions: skippedExceptions(['2026-11-06']) });
    const series = shiftedSeries(excluded, '2026-11-02', 3);
    expect(series.map((item) => item.rule.weekdays)).toEqual([[4], [1]]);
    expect(datesOf(series)).toEqual(['2026-11-05', '2026-11-19']);
    const paused = rule({ weekdays: [1, 5], interval: 2, until: '2026-11-16', pauses: [{ from: '2026-11-06', to: '2026-11-06' }] });
    expect(shiftedSeries(paused, '2026-11-02', 3)).toHaveLength(2);
  });

  it('every piece of a mixed shift with occurrences is kept, whatever its end', () => {
    const until = rule({ weekdays: [1, 5], interval: 2, until: '2026-12-04' });
    expect(shiftedSeries(until, '2026-11-02', 3)).toHaveLength(2);
    expect(shiftedSeries(MON_FRI_2W, '2026-11-02', 3)).toHaveLength(2);
    expect(shiftedSeries(rule({ weekdays: [1, 5], interval: 2 }), '2026-11-02', 3)).toHaveLength(2);
  });

  it('monthly « le 15 » moved by 3 days: « le 18 »', () => {
    const [series] = shiftedSeries(rule({ frequency: 'MONTHLY', monthlyMode: 'DAY', count: 3 }), '2026-01-15', 3);
    expect(allDates(series.rule, series.start)).toEqual(['2026-01-18', '2026-02-18', '2026-03-18']);
  });

  it('monthly « 2e mardi » moved by a day: « 2e mercredi »', () => {
    const [series] = shiftedSeries(rule({ frequency: 'MONTHLY', monthlyMode: 'WEEKDAY', count: 2 }), '2026-11-10', 1);
    expect(allDates(series.rule, series.start)).toEqual(['2026-11-11', '2026-12-09']);
  });

  it('a weekly series starting off its weekdays moves from its first occurrence’s weekday', () => {
    // Every week, no weekdays, first date a Wednesday: moved by 2 days, on Fridays.
    const [series] = shiftedSeries(rule({ count: 2 }), '2026-11-04', 2);
    expect(allDates(series.rule, series.start)).toEqual(['2026-11-06', '2026-11-13']);
  });
});

describe('cutSeries (« Celle-ci et les suivantes »)', () => {
  it('a number of occurrences left unchanged is reduced by those before the cut', () => {
    const [series] = cutSeries(MON_FRI_2W, MON_FRI_2W, '2026-11-02', '2026-11-16', 0);
    expect(series.start).toBe('2026-11-16');
    expect(series.rule.count).toBe(4);
    expect(allDates(series.rule, series.start)).toEqual(MON_FRI_2W_DATES.slice(2));
  });

  it('at least one occurrence remains', () => {
    const [series] = cutSeries(MON_FRI_2W, MON_FRI_2W, '2026-11-02', '2027-02-01', 0);
    expect(series.rule.count).toBe(1);
  });

  it('a number of occurrences changed is kept as given', () => {
    const [series] = cutSeries({ ...MON_FRI_2W, count: 10 }, MON_FRI_2W, '2026-11-02', '2026-11-16', 0);
    expect(series.rule.count).toBe(10);
  });

  it('mixed shift after the cut: one series per group of weekdays, the following occurrences moved', () => {
    const series = cutSeries(MON_FRI_2W, MON_FRI_2W, '2026-11-02', '2026-11-16', 3);
    expect(series.map((item) => item.start)).toEqual(['2026-11-19', '2026-11-23']);
    expect(datesOf(series)).toEqual(MON_FRI_2W_DATES.slice(2).map((date) => addDays(date, 3)));
  });

  it('mixed shift with an occurrence in each group: both series kept', () => {
    // Cut at Monday 11-30, 2 occurrences left, +4 days: Mondays → Fridays of the same week, Fridays → Tuesdays.
    const series = cutSeries(MON_FRI_2W, MON_FRI_2W, '2026-11-02', '2026-11-30', 4);
    expect(series).toHaveLength(2);
    expect(datesOf(series)).toEqual(['2026-12-04', '2026-12-08']);
  });

  it('mixed shift at the last occurrence: the group with no occurrence left makes no series', () => {
    // Cut at Friday 12-04, the last one, +3 days: it becomes Monday 12-07; the Mondays (→ Thursdays) would start on
    // 12-17, after the end.
    const last = cutSeries(MON_FRI_2W, MON_FRI_2W, '2026-11-02', '2026-12-04', 3);
    expect(last).toHaveLength(1);
    expect(last[0].rule.weekdays).toEqual([1]);
    expect(datesOf(last)).toEqual(['2026-12-07']);
  });
});

describe('seriesOn', () => {
  const series = shiftedSeries(MON_FRI_2W, '2026-11-02', 3);

  it('the series of the weekday of the day', () => {
    expect(seriesOn(series, '2026-11-23').start).toBe('2026-11-09');
    expect(seriesOn(series, '2026-11-19').start).toBe('2026-11-05');
  });

  it('the first one when none holds the weekday', () => {
    expect(weekdayOfDate('2026-11-18')).toBe(3);
    expect(seriesOn(series, '2026-11-18')).toBe(series[0]);
  });
});

describe('seriesHolding', () => {
  const series = shiftedSeries(MON_FRI_2W, '2026-11-02', 3);

  it('the series that has an occurrence on the day, once moved', () => {
    expect(seriesHolding(series, '2026-11-19')).toBe(series[0]);
    expect(seriesHolding(series, '2026-11-23')).toBe(series[1]);
  });

  it('within the days an occurrence lasts: the series of the occurrence started before', () => {
    expect(seriesHolding(series, '2026-11-20')).toBeUndefined();
    expect(seriesHolding(series, '2026-11-20', 1)).toBe(series[0]);
  });

  it('an occurrence that no series has once moved: none (its comments, checklist and routine links go with it)', () => {
    // The 2nd Tuesday from 2026-11-10, +1 day: the 2nd Wednesday; the 2nd Tuesday 2027-09-14 becomes the 3rd Wednesday, lost.
    const tuesday = rule({ frequency: 'MONTHLY', monthlyMode: 'WEEKDAY', weekday: 2, position: 2, until: '2027-12-31' });
    const moved = shiftedSeries(tuesday, '2026-11-10', 1);
    expect(seriesHolding(moved, addDays('2027-09-14', 1))).toBeUndefined();
    expect(seriesHolding(moved, addDays('2027-10-12', 1))).toBeDefined();
  });
});

describe('lastCountedOccurrence', () => {
  it('ends a counted series on its last occurrence, its days deleted and paused not counted', () => {
    const counted = rule({ weekdays: [1], count: 3, exceptions: skippedExceptions(['2026-11-09']), pauses: [{ from: '2026-11-16', to: '2026-11-22' }] });
    expect(lastCountedOccurrence(counted, '2026-11-02')).toBe('2026-11-30');
    expect(lastCountedOccurrence(rule({ weekdays: [1], count: 1 }), '2026-11-02')).toBe('2026-11-02');
  });
});
