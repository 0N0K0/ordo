import { skippedExceptions } from '../../src/dates/rule-exceptions';
import { describe, expect, it } from 'vitest';
import {
  dayTakenByExceptions,
  designatesOccurrence,
  followedOccurrence,
  mergedAway,
  mergeRefusal,
  shiftedRoutineRule,
  shiftMovesAll,
  weekdayMovedEnd,
  listedWeeklyStart,
  shiftedRoutinePiece,
  earlierCases,
  lastTicked,
  MAX_MERGED_ROWS,
  moveKey,
  movedFrom,
  movedOccurrences,
  occurrenceByExceptions,
  occurrenceDueDay,
  opensFits,
  opensMisfits,
  previousMove,
  readOpens,
  relinkedOccurrence,
  routineCasesOn,
  routineCaseMomentsOn,
  routineCaseSchema,
  routineHasHours,
  routineExceptionSchema,
  routineExceptionsSchema,
  exceptionDay,
  routineOccurrences,
  routineOpenDate,
  routineSchedule,
  routineSlotSpan,
  routineStateAt,
  shiftedRoutineLink,
  shiftTime,
  withMove,
  withMovedTimes,
  MAX_OCCURRENCE_MOMENTS,
  routineMoveTimesSchema,
  type RoutineCase,
  type RoutineException,
} from '../../src/routines/routines';
import { occurrenceDates, type Recurrence } from '../../src/dates/recurrence';
import { addDays, weekdayOfDate } from '../../src/dates/days';
import { rule } from '../rules';
import { twoDigits } from '../../src/core/numbers';

/**
 * Exception as saved (fields the schema adds by default left out).
 * @param {Partial<RoutineException>} fields Fields (default: « modifiée »).
 * @returns {RoutineException} Exception.
 */
const move = (fields: Partial<RoutineException> & { date: string }): RoutineException => ({ kind: 'MOVED', times: null, ...fields });

describe('routineExceptionSchema: the common shape of the exceptions, with what a routine adds', () => {
  it('reads a move kept apart, a merge with the rows it brought, and the exception kept before', () => {
    const parsed = routineExceptionSchema.parse({
      date: '2026-11-23',
      kind: 'MOVED',
      startDate: '2026-11-25',
      merged: true,
      mergedRows: ['comment:1', 'checklist:2'],
      previous: { kind: 'MOVED', startDate: '2026-11-24', times: [{ fromTime: '08:00', dueTime: null }], apart: true },
    });
    expect(parsed).toEqual({
      date: '2026-11-23',
      kind: 'MOVED',
      startDate: '2026-11-25',
      times: null,
      merged: true,
      mergedRows: ['comment:1', 'checklist:2'],
      previous: { kind: 'MOVED', startDate: '2026-11-24', times: [{ fromTime: '08:00', dueTime: null }], apart: true },
    });
    expect(routineExceptionSchema.parse({ date: '2026-11-23', kind: 'MOVED', startDate: '2026-11-25', apart: true }).apart).toBe(true);
  });

  it('an occurrence « annulée », « supprimée », and a period of them « supprimées », « annulées » or with other times, never moved', () => {
    expect(routineExceptionSchema.safeParse({ date: '2026-11-23', kind: 'CANCELLED', previous: { kind: 'MOVED', times: null } }).success).toBe(true);
    expect(routineExceptionSchema.safeParse({ date: '2026-11-23', kind: 'NONE', to: '2026-11-30' }).success).toBe(true);
    expect(routineExceptionSchema.safeParse({ date: '2026-11-23', kind: 'CANCELLED', to: '2026-11-30', reason: 'Vacances' }).success).toBe(true);
    expect(routineExceptionSchema.safeParse({ date: '2026-11-23', kind: 'MOVED', to: '2026-11-30', times: [{ fromTime: '10:00', dueTime: '11:00' }] }).success).toBe(true);
    expect(routineExceptionSchema.safeParse({ date: '2026-11-23', kind: 'MOVED', to: '2026-11-30', startDate: '2026-12-02', times: null }).success).toBe(false);
    expect(routineExceptionSchema.safeParse({ date: '2026-11-23', kind: 'CANCELLED', to: '2026-11-30', previous: { kind: 'MOVED', times: null } }).success).toBe(false);
  });

  it('refuses a « modifiée » on the same day with the same times', () => {
    expect(routineExceptionSchema.safeParse({ date: '2026-11-23', kind: 'MOVED' }).error?.issues[0].message).toBe('Choisissez un autre jour ou d’autres horaires.');
    expect(routineExceptionSchema.safeParse({ date: '2026-11-23', kind: 'MOVED', startDate: '2026-11-23' }).success).toBe(false);
    expect(routineExceptionSchema.safeParse({ date: '2026-11-23', kind: 'MOVED', times: [{ fromTime: '09:00', dueTime: null }] }).success).toBe(true);
  });

  it('1 000 merged rows at most, one changed time per moment of an occurrence at most', () => {
    expect(MAX_MERGED_ROWS).toBe(1000);
    expect(routineExceptionSchema.safeParse({ date: '2026-11-23', kind: 'MOVED', startDate: '2026-11-25', merged: true, mergedRows: Array(MAX_MERGED_ROWS).fill('r') }).success).toBe(true);
    expect(routineExceptionSchema.safeParse({ date: '2026-11-23', kind: 'MOVED', startDate: '2026-11-25', merged: true, mergedRows: Array(MAX_MERGED_ROWS + 1).fill('r') }).success).toBe(false);
    expect(routineExceptionSchema.safeParse({ date: '2026-11-23', kind: 'MOVED', times: Array(12).fill(null) }).success).toBe(true);
    expect(routineExceptionSchema.safeParse({ date: '2026-11-23', kind: 'MOVED', times: Array(MAX_OCCURRENCE_MOMENTS + 1).fill(null) }).success).toBe(false);
  });

  it('the common limits: 500 occurrences « annulées » or « modifiées », 5000 exceptions', () => {
    const cancelled = Array.from({ length: 501 }, (_, index) => ({ date: addDays('2026-01-01', index), kind: 'CANCELLED' }));
    expect(routineExceptionsSchema.safeParse(cancelled).error?.issues[0].message).toBe('500 occurrences modifiées au plus.');
    expect(routineExceptionsSchema.safeParse(cancelled.slice(1)).success).toBe(true);
  });

  it('the day an occurrence takes place on: its new day, its own, none « annulée » or « supprimée »', () => {
    expect(exceptionDay(move({ date: '2026-11-23', startDate: '2026-11-25' }))).toBe('2026-11-25');
    expect(exceptionDay(move({ date: '2026-11-23', times: [{ fromTime: '09:00', dueTime: null }] }))).toBe('2026-11-23');
    expect(exceptionDay(move({ date: '2026-11-23', kind: 'CANCELLED' }))).toBeNull();
    expect(exceptionDay(move({ date: '2026-11-23', kind: 'NONE' }))).toBeNull();
  });
});

describe('previousMove: what a cancel or a merge keeps to give back', () => {
  const moved = move({ date: '2026-11-23', startDate: '2026-11-24', times: [{ fromTime: '08:00', dueTime: null }], apart: true });
  const cancel = move({ date: '2026-11-23', kind: 'CANCELLED' });
  const merge = move({ date: '2026-11-23', startDate: '2026-11-25', merged: true });

  it('the exception the occurrence had before (moved, other times, kept apart)', () => {
    expect(previousMove(moved, cancel)).toEqual({ kind: 'MOVED', startDate: '2026-11-24', times: [{ fromTime: '08:00', dueTime: null }], apart: true });
    expect(previousMove(move({ date: '2026-11-23', startDate: '2026-11-24' }), merge)).toEqual({ kind: 'MOVED', startDate: '2026-11-24', times: null });
  });

  it('nothing without an exception before, nor for a plain move', () => {
    expect(previousMove(undefined, cancel)).toBeUndefined();
    expect(previousMove(moved, move({ date: '2026-11-23', startDate: '2026-11-26' }))).toBeUndefined();
  });

  it('cancelled again, or merged again: the one kept before the first', () => {
    const first = { kind: 'MOVED' as const, startDate: '2026-11-24', times: null };
    expect(previousMove({ ...cancel, previous: first }, cancel)).toBe(first);
    expect(previousMove({ ...merge, previous: first }, { ...merge, startDate: '2026-11-26' })).toBe(first);
  });

  it('merged before, then cancelled: none', () => {
    expect(previousMove({ ...merge, previous: { kind: 'MOVED', startDate: '2026-11-24', times: null } }, cancel)).toBeUndefined();
  });

  it('cancelled before, then merged: the cancel', () => {
    expect(previousMove(cancel, merge)).toEqual({ kind: 'CANCELLED', times: null });
  });
});

describe('identity of a moved occurrence', () => {
  it('moveKey: its new day; kept apart or cancelled, the day of its rule', () => {
    expect(moveKey(move({ date: '2026-11-23', startDate: '2026-11-25' }))).toBe('2026-11-25');
    expect(moveKey(move({ date: '2026-11-23', startDate: '2026-11-25', apart: true }))).toBe('2026-11-23');
    expect(moveKey(move({ date: '2026-11-23', kind: 'CANCELLED' }))).toBe('2026-11-23');
  });

  it('occurrenceDueDay: kept apart, the day it went to', () => {
    const exceptions = [move({ date: '2026-11-23', startDate: '2026-11-25', apart: true })];
    expect(occurrenceDueDay(exceptions, '2026-11-23')).toBe('2026-11-25');
    expect(occurrenceDueDay(exceptions, '2026-11-25')).toBe('2026-11-25');
  });

  it('movedFrom: the day of its rule; an occurrence others were merged into stays that of its day', () => {
    expect(movedFrom([move({ date: '2026-11-23', startDate: '2026-11-25' })], '2026-11-25')).toBe('2026-11-23');
    expect(movedFrom([move({ date: '2026-11-23', startDate: '2026-11-25', merged: true })], '2026-11-25')).toBe('2026-11-25');
    expect(movedFrom([move({ date: '2026-11-23', startDate: '2026-11-25', apart: true })], '2026-11-23')).toBe('2026-11-23');
  });
});

describe('occurrenceByExceptions: the occurrence a day designates, by the exceptions', () => {
  const MON = '2026-11-23';
  const TUE = '2026-11-24';
  const WED = '2026-11-25';

  it('no exception about it: up to the rule', () => {
    expect(occurrenceByExceptions([], MON)).toBeNull();
    expect(occurrenceByExceptions([move({ date: MON, startDate: WED })], TUE)).toBeNull();
  });

  it('moved there: designated by its new day, no longer by the day of its rule', () => {
    const exceptions = [move({ date: MON, startDate: WED })];
    expect(occurrenceByExceptions(exceptions, WED)).toBe(true);
    expect(occurrenceByExceptions(exceptions, MON)).toBe(false);
  });

  it('kept apart, cancelled or its times changed: still designated by the day of its rule', () => {
    expect(occurrenceByExceptions([move({ date: MON, startDate: WED, apart: true })], MON)).toBe(true);
    expect(occurrenceByExceptions([move({ date: MON, kind: 'CANCELLED' })], MON)).toBe(true);
    expect(occurrenceByExceptions([move({ date: MON, times: [{ fromTime: '08:00', dueTime: null }] })], MON)).toBe(true);
  });

  it('merged into another occurrence: its day designates none (a stale tab), the one it went into stays up to the rule', () => {
    const exceptions = [move({ date: MON, startDate: TUE, merged: true, mergedRows: ['r'] })];
    expect(occurrenceByExceptions(exceptions, MON)).toBe(false);
    expect(occurrenceByExceptions(exceptions, TUE)).toBeNull();
  });

  it('a day its own occurrence left but another one moved onto: that other one', () => {
    expect(occurrenceByExceptions([move({ date: MON, startDate: WED }), move({ date: TUE, startDate: MON })], MON)).toBe(true);
    expect(occurrenceByExceptions([move({ date: MON, startDate: TUE, merged: true }), move({ date: WED, startDate: MON })], MON)).toBe(true);
  });
});

describe('designatesOccurrence: a day given for a write', () => {
  const MON = '2026-11-23';
  const WED = '2026-11-25';
  const ruleDay = (day: string) => day === MON;

  it('the exceptions decide when they are about it, else the rule', () => {
    expect(designatesOccurrence([], MON, ruleDay)).toBe(true);
    expect(designatesOccurrence([], WED, ruleDay)).toBe(false);
    expect(designatesOccurrence([move({ date: MON, startDate: WED })], WED, ruleDay)).toBe(true);
    expect(designatesOccurrence([move({ date: MON, startDate: WED })], MON, ruleDay)).toBe(false);
    expect(designatesOccurrence([move({ date: MON, startDate: WED, merged: true })], MON, ruleDay)).toBe(false);
    expect(designatesOccurrence([move({ date: MON, kind: 'CANCELLED' })], MON, ruleDay)).toBe(true);
  });

  it('the rule is not asked when an exception is about the day', () => {
    let asked = false;
    designatesOccurrence([move({ date: MON, startDate: WED })], WED, () => (asked = true));
    expect(asked).toBe(false);
  });
});

describe('followedOccurrence: the occurrence of a sub-routine when the one of its parent moves', () => {
  const held = (before: boolean, afterOnDay: boolean, afterOnNewDay: boolean) => ({ before: () => before, afterOnDay: () => afterOnDay, afterOnNewDay: () => afterOnNewDay });

  it('moved or merged into an occurrence it has on the new day: follows', () => {
    expect(followedOccurrence(held(true, false, true), '2026-11-25')).toBe('FOLLOWS');
  });

  it('merged into an occurrence it does not have that day: would disappear', () => {
    expect(followedOccurrence(held(true, false, false), '2026-11-25')).toBe('STRANDED');
  });

  it('not there before, still there after (kept apart), or cancelled: stays', () => {
    expect(followedOccurrence(held(false, false, false), '2026-11-25')).toBe('STAYS');
    expect(followedOccurrence(held(true, true, false), '2026-11-25')).toBe('STAYS');
    expect(followedOccurrence(held(true, false, false), null)).toBe('STAYS');
  });
});

describe('mergeRefusal', () => {
  it('a sub-routine that would lose its occurrence', () => {
    expect(mergeRefusal(1)).toBe('Une sous-routine qui suit ses exceptions n’a pas d’occurrence ce jour-là : gardez les deux.');
  });

  it('more rows than a merge notes', () => {
    expect(mergeRefusal(0, MAX_MERGED_ROWS)).toBeNull();
    expect(mergeRefusal(0, MAX_MERGED_ROWS + 1)).toMatch(/^Cette occurrence a trop de commentaires, listes et liens pour être fusionnée \(1.000 au plus\) : gardez les deux\.$/);
  });

  it('more links with shopping lists dropped than a merge notes', () => {
    expect(mergeRefusal(0, 0, MAX_MERGED_ROWS)).toBeNull();
    expect(mergeRefusal(0, 0, MAX_MERGED_ROWS + 1)).toMatch(/^Cette occurrence a trop de commentaires, listes et liens/);
  });

  it('accepted otherwise', () => {
    expect(mergeRefusal(0)).toBeNull();
  });
});

describe('shiftedRoutineRule: the rule going on from an occurrence changed', () => {
  it('monthly on a day of the month: the day of the month of the new day', () => {
    const shifted = shiftedRoutineRule(rule({ frequency: 'MONTHLY', monthDay: 10 }), '2026-01-10', '2026-11-10', '2026-11-12', true);
    expect(shifted.monthDay).toBe(12);
  });

  it('monthly on a weekday of the month: the weekday and position of the new day', () => {
    // 2nd Tuesday (2026-11-10) moved to the 3rd Thursday (2026-11-19).
    const shifted = shiftedRoutineRule(rule({ frequency: 'MONTHLY', monthlyMode: 'WEEKDAY', weekday: 2, position: 2 }), '2026-01-13', '2026-11-10', '2026-11-19', false);
    expect(shifted).toMatchObject({ weekday: 4, position: 3 });
    expect(occurrenceDates(shifted, '2026-11-19', '2026-11-19', '2026-12-31')).toEqual(['2026-11-19', '2026-12-17']);
  });

  it('yearly: the month and day of the new day', () => {
    expect(shiftedRoutineRule(rule({ frequency: 'YEARLY', month: 11, monthDay: 10 }), '2025-11-10', '2026-11-10', '2026-12-01', false)).toMatchObject({ month: 12, monthDay: 1 });
  });

  it('its times only changed: the rule as it was', () => {
    const monthly = rule({ frequency: 'MONTHLY', monthDay: 10 });
    expect(shiftedRoutineRule(monthly, '2026-01-10', '2026-11-10', '2026-11-10', false)).toEqual(monthly);
  });

  it('weekly on listed days: the new weekday instead of the former one; counted: the occurrences left', () => {
    const weekly = rule({ frequency: 'WEEKLY', weekdays: [1, 3], count: 10 });
    const shifted = shiftedRoutineRule(weekly, '2026-11-02', '2026-11-09', '2026-11-10', true);
    expect(shifted.weekdays).toEqual([2, 3]);
    expect(shifted.count).toBe(8);
    expect(shifted.monthDay).toBe(weekly.monthDay);
  });

  it('daily: unchanged values', () => {
    const daily = rule({ frequency: 'DAILY' });
    expect(shiftedRoutineRule(daily, '2026-11-01', '2026-11-10', '2026-11-12', false)).toEqual(daily);
  });

  it('all its occurrences moved: its end and exceptions move with them, as an event series', () => {
    const daily = rule({ frequency: 'DAILY', interval: 2, until: '2026-12-31', exceptions: skippedExceptions(['2026-11-15']), daysOff: [{ from: '2026-12-01', to: '2026-12-05' }] });
    expect(shiftedRoutineRule(daily, '2026-11-01', '2026-11-11', '2026-11-13', false)).toMatchObject({
      until: '2027-01-02',
      exceptions: skippedExceptions(['2026-11-17', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07']),
    });
  });

  it('monthly moved to another day of the month: an excluded occurrence stays excluded', () => {
    const monthly = rule({ frequency: 'MONTHLY', monthDay: 10, exceptions: skippedExceptions(['2027-01-10']) });
    const shifted = shiftedRoutineRule(monthly, '2026-01-10', '2026-11-10', '2026-11-12', false);
    expect(shifted.exceptions).toEqual(skippedExceptions(['2027-01-12']));
    expect(occurrenceDates(shifted, '2026-01-12', '2026-11-01', '2027-02-28')).toEqual(['2026-11-12', '2026-12-12', '2027-02-12']);
  });

  it('cut (« Celle-ci et les suivantes »): the excluded dates after the occurrence, moved', () => {
    const weekly = rule({ frequency: 'WEEKLY', exceptions: skippedExceptions(['2026-10-26', '2026-11-16']) });
    expect(shiftedRoutineRule(weekly, '2026-10-05', '2026-11-09', '2026-11-11', true).exceptions).toEqual(skippedExceptions(['2026-11-18']));
  });

  it('weekly on one listed day: everything moves with it', () => {
    const weekly = rule({ frequency: 'WEEKLY', weekdays: [1], until: '2026-12-28', exceptions: skippedExceptions(['2026-11-23']) });
    expect(shiftedRoutineRule(weekly, '2026-11-02', '2026-11-09', '2026-11-10', false)).toMatchObject({ weekdays: [2], until: '2026-12-29', exceptions: skippedExceptions(['2026-11-24']) });
  });

  it('weekly on several listed days: only the exceptions of the weekday moved move (those of a former pause too)', () => {
    const weekly = rule({ frequency: 'WEEKLY', weekdays: [1, 5], until: '2026-12-25', exceptions: skippedExceptions(['2026-11-16', '2026-11-20']), daysOff: [{ from: '2026-12-07', to: '2026-12-11' }] });
    const shifted = shiftedRoutineRule(weekly, '2026-11-02', '2026-11-13', '2026-11-14', false);
    expect(shifted).toMatchObject({ weekdays: [1, 6], until: '2026-12-26', exceptions: skippedExceptions(['2026-11-16', '2026-11-21', '2026-12-07', '2026-12-12']) });
    expect(occurrenceDates(shifted, '2026-11-02', '2026-11-14', '2026-11-22')).toEqual(['2026-11-14']);
  });

  it('weekly, the weekday moved onto another of its weekdays: its occurrences merge there, nothing moves', () => {
    const weekly = rule({ frequency: 'WEEKLY', weekdays: [1, 5], exceptions: skippedExceptions(['2026-11-20']) });
    expect(shiftedRoutineRule(weekly, '2026-11-02', '2026-11-13', '2026-11-16', false)).toMatchObject({ weekdays: [1], exceptions: skippedExceptions(['2026-11-20']) });
  });
});

describe('shiftedRoutineRule: weekly on several listed days, its end', () => {
  it('put off as far as the last occurrence of the weekday moved goes', () => {
    // Mondays and Fridays to Friday 2026-12-25; Friday 2026-11-13 moved to Saturday.
    const weekly = rule({ frequency: 'WEEKLY', weekdays: [1, 5], until: '2026-12-25' });
    const shifted = shiftedRoutineRule(weekly, '2026-11-02', '2026-11-13', '2026-11-14', false);
    expect(shifted.until).toBe('2026-12-26');
    expect(occurrenceDates(shifted, '2026-11-02', '2026-12-20', '2026-12-31')).toEqual(['2026-12-21', '2026-12-26']);
  });

  it('never brought forward (moved earlier, or its last occurrence far enough from the end)', () => {
    const weekly = rule({ frequency: 'WEEKLY', weekdays: [1, 5], until: '2026-12-25' });
    expect(shiftedRoutineRule(weekly, '2026-11-02', '2026-11-13', '2026-11-12', false).until).toBe('2026-12-25');
    const earlyEnd = rule({ frequency: 'WEEKLY', weekdays: [1, 3], until: '2026-12-27' });
    expect(shiftedRoutineRule(earlyEnd, '2026-11-02', '2026-11-04', '2026-11-05', false).until).toBe('2026-12-27');
  });
});

/**
 * Occurrences of a rule once « Toutes » moved one of its occurrences, as the API computes them (`shiftedRoutinePiece`).
 * @param {Recurrence} weekly Rule.
 * @param {string} start First day it counts from.
 * @param {string} date Occurrence moved.
 * @param {string} to New day.
 * @returns {string[]} Occurrences, over two years.
 */
const allMoved = (weekly: Recurrence, start: string, date: string, to: string): string[] => {
  const piece = shiftedRoutinePiece(weekly, start, date, to, false);
  return occurrenceDates(piece.recurrence, piece.start, piece.start, '2028-12-31');
};

/**
 * Former occurrences of a rule, those of the weekday of a day moved by a number of days.
 * @param {Recurrence} weekly Rule.
 * @param {string} start First day.
 * @param {string} date Occurrence moved.
 * @param {number} days Days moved.
 * @returns {string[]} Expected occurrences, in order.
 */
const expectedMoved = (weekly: Recurrence, start: string, date: string, days: number): string[] =>
  occurrenceDates(weekly, start, start, '2028-12-31')
    .map((day) => (weekdayOfDate(day) === weekdayOfDate(date) ? addDays(day, days) : day))
    .sort();

describe('« Toutes » on a weekly rule with several listed weekdays, one moved alone: exactly the former occurrences', () => {
  it('until: Mondays and Thursdays to Tuesday 2026-11-24, Monday 2026-11-09 moved to Saturday', () => {
    const weekly = rule({ frequency: 'WEEKLY', weekdays: [1, 4], until: '2026-11-24' });
    expect(allMoved(weekly, '2026-11-02', '2026-11-09', '2026-11-14')).toEqual(expectedMoved(weekly, '2026-11-02', '2026-11-09', 5));
    expect(allMoved(weekly, '2026-11-02', '2026-11-09', '2026-11-14')).not.toContain('2026-11-26');
  });

  it('until: Tuesdays and Thursdays from 2026-11-24 to Monday 2026-12-14, Tuesday 2026-12-01 moved to Monday 2026-11-30', () => {
    const weekly = rule({ frequency: 'WEEKLY', weekdays: [2, 4], until: '2026-12-14' });
    const moved = allMoved(weekly, '2026-11-24', '2026-12-01', '2026-11-30');
    expect(moved).toEqual(['2026-11-23', '2026-11-26', '2026-11-30', '2026-12-03', '2026-12-07', '2026-12-10']);
    expect(moved).not.toContain('2026-12-14');
  });

  it('earlier first day: Tuesdays and Wednesdays from Wednesday 2026-11-25, Tuesday 2026-12-01 moved to Sunday 2026-12-06', () => {
    const weekly = rule({ frequency: 'WEEKLY', weekdays: [2, 3], until: '2027-01-31' });
    const moved = allMoved(weekly, '2026-11-25', '2026-12-01', '2026-12-06');
    expect(moved).toEqual(expectedMoved(weekly, '2026-11-25', '2026-12-01', 5));
    expect(moved).not.toContain('2026-11-29');
  });

  it('counted: the same number, the same last occurrence', () => {
    const weekly = rule({ frequency: 'WEEKLY', weekdays: [2, 3], count: 6 });
    const moved = allMoved(weekly, '2026-11-25', '2026-12-01', '2026-12-06');
    const expected = expectedMoved(weekly, '2026-11-25', '2026-12-01', 5);
    expect(moved).toEqual(expected);
    expect(moved).toHaveLength(6);
  });

  it('without end: the same occurrences, from its first days on', () => {
    const weekly = rule({ frequency: 'WEEKLY', weekdays: [2, 4] });
    const moved = allMoved(weekly, '2026-11-24', '2026-12-01', '2026-11-30').filter((day) => day <= '2027-03-31');
    expect(moved).toEqual(expectedMoved(weekly, '2026-11-24', '2026-12-01', -1).filter((day) => day <= '2027-03-31'));
  });

  it('a single listed weekday counted: its first day earlier, no occurrence lost (Wednesdays ×4 from 2026-11-04, 11-11 to Monday 11-09)', () => {
    const weekly = rule({ frequency: 'WEEKLY', weekdays: [3], count: 4 });
    expect(listedWeeklyStart(weekly, '2026-11-04', '2026-11-11', '2026-11-09')).toBe('2026-11-02');
    expect(allMoved(weekly, '2026-11-04', '2026-11-11', '2026-11-09')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']);
  });

  it('moved later, onto another of its weekdays, or not listed: its first day unchanged', () => {
    expect(listedWeeklyStart(rule({ frequency: 'WEEKLY', weekdays: [3] }), '2026-11-04', '2026-11-11', '2026-11-12')).toBe('2026-11-04');
    expect(listedWeeklyStart(rule({ frequency: 'WEEKLY', weekdays: [1, 3] }), '2026-11-04', '2026-11-11', '2026-11-09')).toBe('2026-11-04');
    expect(listedWeeklyStart(rule({ frequency: 'DAILY' }), '2026-11-04', '2026-11-11', '2026-11-09')).toBe('2026-11-04');
  });

  it('its end never brought forward', () => {
    const weekly = rule({ frequency: 'WEEKLY', weekdays: [1, 4], until: '2026-11-24' });
    expect(weekdayMovedEnd(weekly, '2026-11-02', '2026-11-09', '2026-11-14', '2026-11-24')).toBe('2026-11-28');
    expect(weekdayMovedEnd(weekly, '2026-11-02', '2026-11-12', '2026-11-11', '2026-11-24')).toBe('2026-11-24');
    expect(weekdayMovedEnd(weekly, '2026-11-02', '2026-11-09', '2026-11-12', '2026-11-24')).toBe('2026-11-24');
  });
});

describe('earlierCases: « Toutes » moved before the first time of the routine', () => {
  type Item = { from: string | null; name: string };
  const START = '2026-11-10';

  it('the first time becomes the earliest day moved, the other cases keep the day they counted from', () => {
    const before: Item = { from: null, name: 'before' };
    const clamped: Item = { from: '2026-11-01', name: 'clamped' };
    const moved: Item = { from: '2026-11-03', name: 'moved' };
    const later: Item = { from: '2026-12-01', name: 'later' };
    const { startDate, cases } = earlierCases([before, clamped, moved, later], new Set([moved]), START);
    expect(startDate).toBe('2026-11-03');
    expect(cases.map((item) => item.from)).toEqual([START, START, '2026-11-03', '2026-12-01']);
  });

  it('nothing before the first time: unchanged', () => {
    const moved: Item = { from: '2026-11-12', name: 'moved' };
    const other: Item = { from: null, name: 'other' };
    expect(earlierCases([other, moved], new Set([moved]), START)).toEqual({ startDate: START, cases: [other, moved] });
  });
});

describe('shiftMovesAll: whether every occurrence moves with one', () => {
  it('all rules but a weekly one with several listed weekdays', () => {
    expect(shiftMovesAll(rule({ frequency: 'DAILY' }))).toBe(true);
    expect(shiftMovesAll(rule({ frequency: 'MONTHLY' }))).toBe(true);
    expect(shiftMovesAll(rule({ weekdays: [] }))).toBe(true);
    expect(shiftMovesAll(rule({ weekdays: [3] }))).toBe(true);
    expect(shiftMovesAll(rule({ weekdays: [1, 3] }))).toBe(false);
  });
});

describe('lastTicked: the occurrence ticked last among several due the same day', () => {
  const MON = '2026-11-23';
  const WED = '2026-11-25';

  it('the one whose tick was done last, whatever the order of their days', () => {
    expect(lastTicked([MON, WED], [{ date: WED, doneAt: 1 }, { date: MON, doneAt: 2 }])).toBe(MON);
    expect(lastTicked([MON, WED], [{ date: MON, doneAt: 1 }, { date: WED, doneAt: 2 }])).toBe(WED);
  });

  it('its latest tick counts (several times of the day)', () => {
    expect(lastTicked([MON, WED], [{ date: MON, doneAt: 1 }, { date: WED, doneAt: 2 }, { date: MON, doneAt: 3 }])).toBe(MON);
  });

  it('at the same time or without times: the last in order; none ticked: none', () => {
    expect(lastTicked([MON, WED], [{ date: MON, doneAt: 5 }, { date: WED, doneAt: 5 }])).toBe(WED);
    expect(lastTicked([MON, WED], [{ date: MON }, { date: WED }])).toBe(WED);
    expect(lastTicked([MON, WED], [{ date: '2026-11-24', doneAt: 9 }])).toBeUndefined();
  });
});

describe('dayTakenByExceptions: whether a day identifies another occurrence, by the exceptions', () => {
  const MON = '2026-11-23';
  const TUE = '2026-11-24';
  const WED = '2026-11-25';
  const THU = '2026-11-26';

  it('another one moved there, kept apart or cancelled from it: taken', () => {
    expect(dayTakenByExceptions([move({ date: TUE, startDate: MON })], WED, MON)).toBe(true);
    expect(dayTakenByExceptions([move({ date: MON, startDate: TUE, apart: true })], WED, MON)).toBe(true);
    expect(dayTakenByExceptions([move({ date: MON, kind: 'CANCELLED' })], WED, MON)).toBe(true);
  });

  it('its own exception does not take its day', () => {
    expect(dayTakenByExceptions([move({ date: MON, startDate: TUE, apart: true })], MON, MON)).toBe(false);
  });

  it('the day of its own rule: free unless another one is identified by it', () => {
    expect(dayTakenByExceptions([], MON, MON)).toBe(false);
    expect(dayTakenByExceptions([move({ date: TUE, startDate: MON })], MON, MON)).toBe(true);
  });

  it('the occurrence of the rule there moved elsewhere: free', () => {
    expect(dayTakenByExceptions([move({ date: MON, startDate: THU })], WED, MON)).toBe(false);
  });

  it('the occurrence of the rule there merged into another one: taken until the merge is undone (rows of its own may have stayed there)', () => {
    const exceptions = [move({ date: MON, startDate: TUE, merged: true, mergedRows: [] })];
    expect(dayTakenByExceptions(exceptions, WED, MON)).toBe(true);
    expect(mergedAway(exceptions, MON)).toBe(true);
    expect(mergedAway(exceptions, TUE)).toBe(false);
  });

  it('its own merge does not take the day of its rule (undoing it brings it back there)', () => {
    expect(dayTakenByExceptions([move({ date: MON, startDate: TUE, merged: true })], MON, MON)).toBe(false);
  });

  it('a merged one does not take the day it went into: up to the rule there', () => {
    expect(dayTakenByExceptions([move({ date: MON, startDate: TUE, merged: true })], WED, TUE)).toBeNull();
  });

  it('no exception about the day: up to the rule', () => {
    expect(dayTakenByExceptions([], WED, MON)).toBeNull();
    expect(dayTakenByExceptions([move({ date: THU, startDate: WED })], THU, MON)).toBeNull();
  });
});

describe('withMove', () => {
  it('moving again changes its exception; back to its day with its times removes it', () => {
    const exceptions = withMove([], '2026-11-23', '2026-11-25');
    expect(exceptions).toEqual([{ date: '2026-11-23', kind: 'MOVED', startDate: '2026-11-25', times: null }]);
    expect(withMove(exceptions, '2026-11-25', '2026-11-26')).toEqual([{ date: '2026-11-23', kind: 'MOVED', startDate: '2026-11-26', times: null }]);
    expect(withMove(exceptions, '2026-11-25', '2026-11-23')).toEqual([]);
  });

  it('only times that differ are kept; other times on its day make an exception', () => {
    expect(withMove([], '2026-11-23', '2026-11-23', [null, null])).toEqual([]);
    expect(withMove([], '2026-11-23', '2026-11-23', [{ fromTime: '07:00', dueTime: null }])).toEqual([{ date: '2026-11-23', kind: 'MOVED', times: [{ fromTime: '07:00', dueTime: null }] }]);
  });

  it('kept apart or merged as asked, as it was otherwise; a cancel or a merge keeps no times', () => {
    const apart = withMove([], '2026-11-23', '2026-11-25', [{ fromTime: '07:00', dueTime: null }], 'APART');
    expect(apart).toEqual([{ date: '2026-11-23', kind: 'MOVED', startDate: '2026-11-25', times: [{ fromTime: '07:00', dueTime: null }], apart: true }]);
    expect(withMove(apart, '2026-11-23', '2026-11-26')[0].apart).toBe(true);
    expect(withMove(apart, '2026-11-23', '2026-11-26', undefined, 'MERGED')).toEqual([{ date: '2026-11-23', kind: 'MOVED', startDate: '2026-11-26', times: null, merged: true }]);
    expect(withMove(apart, '2026-11-23', null)).toEqual([{ date: '2026-11-23', kind: 'CANCELLED', times: null }]);
  });

  it('exceptions stay in the order of their days', () => {
    expect(withMove([move({ date: '2026-11-30', startDate: '2026-12-01' })], '2026-11-23', '2026-11-24').map((item) => item.date)).toEqual(['2026-11-23', '2026-11-30']);
  });
});

describe('withMovedTimes', () => {
  it('the times its exception changes, the others those of its rule', () => {
    const slots = [
      { fromTime: '08:00', dueTime: '09:00', optional: false },
      { fromTime: '20:00', dueTime: null, optional: true },
    ];
    expect(withMovedTimes(slots, [null, { fromTime: '21:00', dueTime: '22:00' }])).toEqual([slots[0], { fromTime: '21:00', dueTime: '22:00', optional: true }]);
    expect(withMovedTimes(slots, null)).toEqual(slots);
    // A block placed by hand in its range: its start kept with its range.
    expect(withMovedTimes(slots, [{ fromTime: '08:00', dueTime: '09:00', at: '08:20' }, null])[0]).toMatchObject({ fromTime: '08:00', dueTime: '09:00', at: '08:20' });
    expect(routineMoveTimesSchema.parse([{ fromTime: '08:00', dueTime: '09:00', at: '08:20' }])).toEqual([{ fromTime: '08:00', dueTime: '09:00', at: '08:20' }]);
    expect(routineMoveTimesSchema.safeParse([{ fromTime: '08:00', dueTime: '09:00', at: '8h' }]).success).toBe(false);
  });
});

describe('event links moved with their event', () => {
  it('shiftedRoutineLink: an occurrence shown on its own day is asked on the new day; one kept apart keeps its day', () => {
    expect(shiftedRoutineLink({ routineId: 'r', date: '2026-11-23' }, '2026-11-23', 2)).toEqual({ routineId: 'r', date: '2026-11-25', shownDate: '2026-11-25' });
    expect(shiftedRoutineLink({ routineId: 'r', date: '2026-11-23' }, '2026-11-24', 2)).toEqual({ routineId: 'r', date: '2026-11-23', shownDate: '2026-11-26' });
    expect(shiftedRoutineLink({ routineId: 'r', date: '2026-11-23' }, '2026-11-23', -1).shownDate).toBe('2026-11-22');
  });

  it('relinkedOccurrence: the one it was linked to if still there, else the one of the same kind, else the other; none: dropped', () => {
    const own = { routineId: 'r', date: '2026-11-25', shownDate: '2026-11-25' };
    const apart = { routineId: 'r', date: '2026-11-23', shownDate: '2026-11-25' };
    expect(relinkedOccurrence({ routineId: 'r', date: '2026-11-23', shownDate: '2026-11-25' }, [own, apart])).toBe('2026-11-23');
    expect(relinkedOccurrence({ routineId: 'r', date: '2026-11-20', shownDate: '2026-11-25' }, [own, apart])).toBe('2026-11-23');
    expect(relinkedOccurrence({ routineId: 'r', date: '2026-11-25' }, [apart, own])).toBe('2026-11-25');
    expect(relinkedOccurrence({ routineId: 'r', date: '2026-11-24', shownDate: '2026-11-25' }, [own])).toBe('2026-11-25');
    expect(relinkedOccurrence({ routineId: 'r', date: '2026-11-25' }, [{ ...own, cancelled: true }])).toBeNull();
    expect(relinkedOccurrence({ routineId: 'other', date: '2026-11-25' }, [own])).toBeNull();
  });
});

describe('routineOccurrences: current and next', () => {
  const weekly = rule({ weekdays: [1] });

  it('the current one is the last on or before today, the next the first after', () => {
    expect(routineOccurrences(weekly, '2026-11-02', '2026-11-25')).toEqual({ current: '2026-11-23', next: '2026-11-30' });
    expect(routineOccurrences(weekly, '2026-11-02', '2026-11-23')).toEqual({ current: '2026-11-23', next: '2026-11-30' });
  });

  it('nothing current before the first date', () => {
    expect(routineOccurrences(weekly, '2026-11-30', '2026-11-25')).toEqual({ current: null, next: '2026-11-30' });
  });

  it('once the rule has ended, a past last occurrence is no longer current; the last one today still is', () => {
    expect(routineOccurrences({ ...weekly, until: '2026-11-16' }, '2026-11-02', '2026-11-25')).toEqual({ current: null, next: null });
    expect(routineOccurrences({ ...weekly, until: '2026-11-23' }, '2026-11-02', '2026-11-23')).toEqual({ current: '2026-11-23', next: null });
  });

  it('with an « Ouverture », the next one becomes current from its open day', () => {
    const monthly = rule({ frequency: 'MONTHLY', monthlyMode: 'DAY' });
    const opens = { mode: 'BEFORE' as const, days: 3 };
    expect(routineOccurrences(monthly, '2026-10-30', '2026-11-26', opens).current).toBe('2026-10-30');
    expect(routineOccurrences(monthly, '2026-10-30', '2026-11-27', opens)).toEqual({ current: '2026-11-30', next: '2026-12-30' });
  });

  it('routineStateAt: upcoming without current, done, late from the instant given, due before it', () => {
    const now = new Date('2026-11-23T10:00:00Z');
    expect(routineStateAt(null, null, false, now)).toBe('upcoming');
    expect(routineStateAt('2026-11-20', '2026-11-20T23:00:00Z', true, now)).toBe('done');
    expect(routineStateAt('2026-11-20', '2026-11-20T23:00:00Z', false, now)).toBe('late');
    expect(routineStateAt('2026-11-23', '2026-11-23T23:00:00Z', false, now)).toBe('due');
    expect(routineStateAt('2026-11-30', '2026-11-30T23:00:00Z', false, now)).toBe('due');
  });
});

describe('movedOccurrences: with exceptions', () => {
  const weekly = rule({ weekdays: [1] });
  const compute = (today: string) => routineOccurrences(weekly, '2026-11-02', today);

  it('a moved occurrence occurs on the day it went to', () => {
    const exceptions = [move({ date: '2026-11-30', startDate: '2026-11-27' })];
    expect(movedOccurrences(compute, exceptions, '2026-11-25')).toEqual({ current: '2026-11-23', next: '2026-11-27' });
    expect(movedOccurrences(compute, exceptions, '2026-11-28')).toEqual({ current: '2026-11-27', next: '2026-12-07' });
  });

  it('the latest one postponed: nothing due until the day it goes to (the previous ones do not come back)', () => {
    const exceptions = [move({ date: '2026-11-23', startDate: '2026-11-26' })];
    expect(movedOccurrences(compute, exceptions, '2026-11-24')).toEqual({ current: null, next: '2026-11-26' });
  });

  it('a cancelled one is skipped', () => {
    expect(movedOccurrences(compute, [move({ date: '2026-11-30', kind: 'CANCELLED' })], '2026-11-25').next).toBe('2026-12-07');
  });

  it('two due the same day (one kept apart): both by the days that identify them, the first by default', () => {
    const exceptions = [move({ date: '2026-11-23', startDate: '2026-11-30', apart: true })];
    expect(movedOccurrences(compute, exceptions, '2026-11-30')).toEqual({ current: '2026-11-23', next: '2026-12-07' });
    expect(movedOccurrences(compute, exceptions, '2026-11-30', (dates) => dates[dates.length - 1]).current).toBe('2026-11-30');
  });

  it('a merged one is no occurrence of its own', () => {
    const exceptions = [move({ date: '2026-11-23', startDate: '2026-11-30', merged: true })];
    expect(movedOccurrences(compute, exceptions, '2026-11-30')).toEqual({ current: '2026-11-30', next: '2026-12-07' });
  });
});

describe('« Ouverture »', () => {
  it('opensFits: days before always; a day of the month for a monthly rule, of a month for a yearly one', () => {
    expect(opensFits({ mode: 'BEFORE', days: 2 }, 'WEEKLY')).toBe(true);
    expect(opensFits({ mode: 'DAY', day: 1, month: null }, 'MONTHLY')).toBe(true);
    expect(opensFits({ mode: 'DAY', day: 1, month: 3 }, 'MONTHLY')).toBe(false);
    expect(opensFits({ mode: 'DAY', day: 1, month: null }, 'YEARLY')).toBe(false);
    expect(opensFits({ mode: 'WEEK', week: 7, weekday: 1 }, 'MONTHLY')).toBe(false);
    expect(opensFits({ mode: 'WEEK', week: 12, weekday: 1 }, 'YEARLY')).toBe(true);
    expect(opensFits({ mode: 'DAY', day: 1, month: null }, 'WEEKLY')).toBe(false);
  });

  it('opensMisfits: a routine with cases has none of its own', () => {
    expect(opensMisfits({ opensOn: { mode: 'BEFORE', days: 2 }, cases: [{}], recurrence: { frequency: 'DAILY' } })).toBe(true);
    expect(opensMisfits({ opensOn: { mode: 'BEFORE', days: 2 }, cases: [], recurrence: { frequency: 'DAILY' } })).toBe(false);
    expect(opensMisfits({ opensOn: null, cases: [{}], recurrence: null })).toBe(false);
  });

  it('readOpens: the former "DD" and "MM-DD"', () => {
    expect(readOpens('05')).toEqual({ mode: 'DAY', day: 5, month: null });
    expect(readOpens('03-15')).toEqual({ mode: 'DAY', day: 15, month: 3 });
    expect(readOpens('nope')).toBeNull();
  });

  it('routineOpenDate: in its period, the one before when that day comes after the due day', () => {
    expect(routineOpenDate('2026-11-30', { mode: 'DAY', day: 25, month: null }, 'MONTHLY')).toBe('2026-11-25');
    expect(routineOpenDate('2026-11-10', { mode: 'DAY', day: 25, month: null }, 'MONTHLY')).toBe('2026-10-25');
    expect(routineOpenDate('2026-01-10', { mode: 'DAY', day: 25, month: null }, 'MONTHLY')).toBe('2025-12-25');
    expect(routineOpenDate('2026-02-28', { mode: 'DAY', day: 31, month: null }, 'MONTHLY')).toBe('2026-02-28');
    expect(routineOpenDate('2026-11-30', { mode: 'WEEKDAY', position: -1, weekday: 5, month: null }, 'MONTHLY')).toBe('2026-11-27');
    expect(routineOpenDate('2026-11-30', { mode: 'WEEKDAY', position: 2, weekday: 2, month: null }, 'MONTHLY')).toBe('2026-11-10');
    expect(routineOpenDate('2026-11-30', { mode: 'BEFORE', days: 3 }, 'WEEKLY')).toBe('2026-11-27');
    expect(routineOpenDate('2026-06-30', { mode: 'DAY', day: 15, month: 3 }, 'YEARLY')).toBe('2026-03-15');
    expect(routineOpenDate('2026-02-01', { mode: 'DAY', day: 15, month: 3 }, 'YEARLY')).toBe('2025-03-15');
    expect(routineOpenDate('2026-11-30', { mode: 'DAY', day: 1, month: 3 }, 'MONTHLY')).toBe('2026-11-30');
  });

  it('a weekday of week n of the month: weeks from Monday, the first that of the 1st, kept within the month', () => {
    // November 2026 starts on a Sunday: the Monday of week 1 falls before the 1st, so it is the first Monday (the 2nd).
    expect(routineOpenDate('2026-11-30', { mode: 'WEEK', week: 1, weekday: 1 }, 'MONTHLY')).toBe('2026-11-02');
    expect(routineOpenDate('2026-11-30', { mode: 'WEEK', week: 2, weekday: 7 }, 'MONTHLY')).toBe('2026-11-08');
    expect(routineOpenDate('2026-11-30', { mode: 'WEEK', week: 6, weekday: 7 }, 'MONTHLY')).toBe('2026-11-29');
  });

  it('yearly on an ISO week', () => {
    expect(routineOpenDate('2026-12-31', { mode: 'WEEK', week: 12, weekday: 1 }, 'YEARLY')).toBe('2026-03-16');
    expect(routineOpenDate('2026-03-01', { mode: 'WEEK', week: 12, weekday: 1 }, 'YEARLY')).toBe('2025-03-17');
  });
});

describe('times of a routine', () => {
  it('routineSchedule: leave at its start less travel, back at its end after travel', () => {
    expect(routineSchedule({ moment: { fromTime: '08:30', dueTime: '09:00' }, travelBefore: 10, travelAfter: 15 })).toEqual({ leaveAt: '08:20', backAt: '09:15', backDays: 0 });
    // Over several days: back on its end day (22:00 for 2 days and 2 h, then 30 min).
    expect(routineSchedule({ moment: { fromTime: '22:00', dueTime: '00:00', minutes: 2 * 1440 + 120 }, travelBefore: 0, travelAfter: 30 })).toEqual({ leaveAt: null, backAt: '00:30', backDays: 3 });
    expect(routineSchedule({ moment: { fromTime: '08:00', dueTime: null }, travelBefore: 10, travelAfter: 15 })).toEqual({ leaveAt: '07:50', backAt: '08:45', backDays: 0 });
    expect(routineSchedule({ moment: { fromTime: null, dueTime: null }, travelBefore: 10, travelAfter: 15 })).toEqual({ leaveAt: null, backAt: null, backDays: 0 });
  });

  it('times stay within the day', () => {
    expect(shiftTime('00:10', -20)).toBe('23:50');
    expect(shiftTime('23:50', 20)).toBe('00:10');
  });

  it('routineSlotSpan: a window of a day as it is', () => {
    expect(routineSlotSpan({ fromTime: '08:00', dueTime: null })).toEqual({ start: '08:00', end: null });
    expect(routineSlotSpan({ fromTime: null, dueTime: '10:00' })).toEqual({ start: '00:00', end: '10:00' });
    expect(routineSlotSpan({ fromTime: null, dueTime: null })).toBeNull();
  });

  it('routineHasHours: a moment with an hour or a condition; with cases, theirs only', () => {
    const none = { moments: [{ fromTime: null, dueTime: null }], slotCondition: null, cases: [] };
    expect(routineHasHours(none)).toBe(false);
    expect(routineHasHours({ ...none, moments: [{ fromTime: '08:00', dueTime: null }] })).toBe(true);
    expect(routineHasHours({ ...none, fromTime: '08:00', cases: [{ slots: [{ fromTime: null, dueTime: null }], condition: null }] })).toBe(false);
    const condition = { type: 'group' as const, id: 'g', combinator: 'and' as const, children: [{ type: 'condition' as const, id: 'c', field: 'freeTime' as const, operator: 'isEmpty' }] };
    expect(routineHasHours({ ...none, slotCondition: condition })).toBe(true);
  });
});

describe('cases of a routine', () => {
  const routineCase = (fields: Partial<RoutineCase>): RoutineCase =>
    routineCaseSchema.parse({ recurrence: rule({ weekdays: [1] }), slots: [{ fromTime: null, dueTime: null }], ...fields });

  it('a day due by several cases has each of them, in order; a case counts from its from (never before the routine)', () => {
    const mondays = routineCase({});
    const daily = routineCase({ recurrence: rule({ frequency: 'DAILY' }), from: '2026-11-25' });
    expect(routineCasesOn([mondays, daily], '2026-11-02', '2026-11-23')).toEqual([mondays]);
    expect(routineCasesOn([mondays, daily], '2026-11-02', '2026-11-24')).toEqual([]);
    expect(routineCasesOn([mondays, daily], '2026-11-02', '2026-11-26')).toEqual([daily]);
    expect(routineCasesOn([mondays, daily], '2026-11-02', '2026-11-30')).toEqual([mondays, daily]);
  });

  it('the moments of a day due by several cases follow one another: the first case keeps its ranks, the next ones follow', () => {
    const lunch = routineCase({ recurrence: rule({ frequency: 'DAILY' }), slots: [{ fromTime: '12:00', dueTime: '13:00', optional: false }, { fromTime: '13:00', dueTime: '14:00', optional: true }] });
    const mondayDinner = routineCase({ slots: [{ fromTime: '19:00', dueTime: '21:00', optional: false }] });
    // Monday: lunch at 0 and 1 (as on the other days), dinner at 2.
    expect(routineCaseMomentsOn([lunch, mondayDinner], '2026-11-02', '2026-11-30').map(({ moment, item, rank, position }) => [moment.fromTime, item === lunch ? 'lunch' : 'dinner', rank, position])).toEqual([
      ['12:00', 'lunch', 0, 0],
      ['13:00', 'lunch', 1, 1],
      ['19:00', 'dinner', 2, 0],
    ]);
    // Tuesday: lunch alone, at the same ranks.
    expect(routineCaseMomentsOn([lunch, mondayDinner], '2026-11-02', '2026-12-01').map(({ rank, position }) => [rank, position])).toEqual([
      [0, 0],
      [1, 1],
    ]);
  });

  it('a case needs a moment, at least one required, 10 at most', () => {
    expect(routineCaseSchema.safeParse({ recurrence: rule({}), slots: [] }).error?.issues[0].message).toBe('Ajoutez au moins un moment.');
    expect(routineCaseSchema.safeParse({ recurrence: rule({}), slots: [{ optional: true }] }).error?.issues[0].message).toBe('Au moins un moment doit être obligatoire.');
    expect(routineCaseSchema.safeParse({ recurrence: rule({}), slots: Array(11).fill({}) }).error?.issues[0].message).toBe('10 moments au plus.');
  });

  it('its « Ouverture » must fit its repetition', () => {
    expect(routineCaseSchema.safeParse({ recurrence: rule({}), slots: [{}], opens: { mode: 'DAY', day: 1 } }).success).toBe(false);
  });
});

describe('times of the moments of an occurrence changed by an exception', () => {
  const at = (hour: number) => ({ fromTime: `${twoDigits(hour)}:00`, dueTime: `${twoDigits(hour)}:30` });

  it('holds one entry per moment of an occurrence due by every case (more than the 10 of one case)', () => {
    const twelve = [...Array.from({ length: 11 }, () => null), at(19)];
    expect(routineMoveTimesSchema.parse(twelve)).toHaveLength(12);
    expect(routineMoveTimesSchema.safeParse(Array.from({ length: MAX_OCCURRENCE_MOMENTS }, () => at(8))).success).toBe(true);
    expect(routineMoveTimesSchema.safeParse(Array.from({ length: MAX_OCCURRENCE_MOMENTS + 1 }, () => at(8))).success).toBe(false);
  });

  it('is written without the moments left as they are after the last one changed', () => {
    const [written] = withMove([], '2026-12-09', '2026-12-09', [null, at(13), null, null]);
    expect(written.times).toEqual([null, at(13)]);
    expect(withMove([], '2026-12-09', '2026-12-09', [null, null])).toEqual([]);
  });
});
