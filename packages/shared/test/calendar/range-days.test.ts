import { describe, expect, it } from 'vitest';
import { changedScheduleSlot, hoursLength, plannedSlots, scheduleCaseLimitError, workScheduleSchema, type TimeRange } from '../../src/calendar/work-schedules';
import { DEFAULT_RECURRENCE, ONE_DAY, type Recurrence } from '../../src/dates/recurrence';
import { schedule } from './schedules';

/**
 * Case with hours.
 * @param {Partial<Recurrence>} fields Fields of its rule.
 * @param {TimeRange[]} ranges Hours.
 * @returns {object} Case.
 */
const hoursCase = (fields: Partial<Recurrence>, ranges: TimeRange[]) => ({ start: null, rule: { ...DEFAULT_RECURRENCE, ...fields }, times: { allDay: false, ranges } });

/**
 * Slots of some cases between two days, in words.
 * @param {ReturnType<typeof hoursCase>[]} cases Cases.
 * @param {string} from First day.
 * @param {string} to Last day.
 * @returns {string[]} « 2026-11-02 09:00-17:00 ».
 */
const slotsOf = (cases: ReturnType<typeof hoursCase>[], from: string, to: string) => plannedSlots([schedule(cases)], from, to).map((slot) => `${slot.date} ${slot.start}-${slot.end}`);

describe('hours without days chosen (and every former one): every day of the occurrence, as before', () => {
  it('weekly on several weekdays: every range each day', () => {
    expect(slotsOf([hoursCase({ weekdays: [1, 5] }, [{ start: '09:00', end: '12:00' }])], '2026-11-02', '2026-11-08')).toEqual(['2026-11-02 09:00-12:00', '2026-11-06 09:00-12:00']);
  });
  it('monthly over three days: every range each day of the occurrence', () => {
    const monthly = hoursCase({ frequency: 'MONTHLY', monthlyMode: 'DAY', monthDay: 15, duration: { ...ONE_DAY, count: 3 } }, [{ start: '09:00', end: '12:00' }]);
    expect(slotsOf([monthly], '2026-11-14', '2026-11-18')).toEqual(['2026-11-15 09:00-12:00', '2026-11-16 09:00-12:00', '2026-11-17 09:00-12:00']);
  });
  it('the length of the hours: the earliest start to the latest end', () => {
    expect(hoursLength([{ start: '09:00', end: '12:00' }, { start: '14:00', end: '18:00' }])).toBe(540);
  });
});

describe('hours by weekday: each range on the days it chooses', () => {
  const week = hoursCase({ weekdays: [1, 2, 3, 4, 5] }, [
    { start: '09:00', end: '17:00', onWeekdays: [1, 2, 3, 4] },
    { start: '09:00', end: '12:00', onWeekdays: [5] },
  ]);
  it('Monday to Thursday 09:00–17:00, Friday 09:00–12:00, in one case', () => {
    expect(slotsOf([week], '2026-11-02', '2026-11-08')).toEqual([
      '2026-11-02 09:00-17:00',
      '2026-11-03 09:00-17:00',
      '2026-11-04 09:00-17:00',
      '2026-11-05 09:00-17:00',
      '2026-11-06 09:00-12:00',
    ]);
  });
  it('a range still ends on a later day (Monday 20:00 → Tuesday 14:00)', () => {
    const night = hoursCase({ weekdays: [1, 3] }, [{ start: '20:00', end: '14:00', days: 1, onWeekdays: [1] }]);
    expect(slotsOf([night], '2026-11-02', '2026-11-05')).toEqual(['2026-11-02 20:00-24:00', '2026-11-03 00:00-14:00']);
  });
  it('the weekdays of a monthly rule are left out: its days in order instead (the 1st, 2nd, 3rd of the occurrence)', () => {
    const monthly = hoursCase({ frequency: 'MONTHLY', monthlyMode: 'DAY', monthDay: 15, duration: { ...ONE_DAY, count: 3 } }, [
      { start: '09:00', end: '12:00', onDays: [1, 3], onWeekdays: [2] },
      { start: '14:00', end: '15:00', onDays: [2] },
    ]);
    expect(slotsOf([monthly], '2026-11-14', '2026-11-18')).toEqual(['2026-11-15 09:00-12:00', '2026-11-16 14:00-15:00', '2026-11-17 09:00-12:00']);
  });
  it('overlaps and length only between ranges sharing a day', () => {
    const input = { label: 'Semaine', startDate: '2026-11-02', endDate: null, exceptions: [] };
    expect(workScheduleSchema.safeParse({ ...input, cases: [week] }).success).toBe(true);
    const overlapping = hoursCase({ weekdays: [1, 5] }, [
      { start: '09:00', end: '17:00', onWeekdays: [1, 5] },
      { start: '10:00', end: '12:00', onWeekdays: [5] },
    ]);
    expect(workScheduleSchema.safeParse({ ...input, cases: [overlapping] }).success).toBe(false);
    expect(hoursLength(week.times.ranges, week.rule)).toBe(480);
    // Monday 20:00 → Tuesday 14:00 and Friday morning: 18 hours, not Friday 09:00 to Tuesday 14:00.
    const apart = hoursCase({ weekdays: [1, 5] }, [
      { start: '20:00', end: '14:00', days: 1, onWeekdays: [1] },
      { start: '09:00', end: '12:00', onWeekdays: [5] },
    ]);
    expect(hoursLength(apart.times.ranges, apart.rule)).toBe(18 * 60);
    expect(scheduleCaseLimitError(apart)).toBeNull();
  });
  it('days the rule no longer offers are left out; none left: every day, as the chips show', () => {
    const moved = hoursCase({ weekdays: [3, 5] }, [{ start: '09:00', end: '12:00', onWeekdays: [1] }]);
    expect(slotsOf([moved], '2026-11-02', '2026-11-08')).toEqual(['2026-11-04 09:00-12:00', '2026-11-06 09:00-12:00']);
  });
  it('a slot moved for all its occurrences keeps the days of its hours, turned as much', () => {
    const daily = hoursCase({ frequency: 'DAILY' }, [
      { start: '09:00', end: '12:00', onWeekdays: [1] },
      { start: '14:00', end: '17:00' },
    ]);
    const changed = changedScheduleSlot(schedule([daily]), { date: '2026-11-02', start: '09:00', end: '12:00', allDay: false }, { date: '2026-11-03', start: '10:00', end: '13:00', allDay: false }, 'ALL');
    const ranges = changed.cases.flatMap((item) => item.times.ranges);
    expect(ranges).toContainEqual({ start: '10:00', end: '13:00', onWeekdays: [2] });
  });
  /**
   * Slots of a schedule once a slot moved for all its occurrences, between two days.
   * @param {ReturnType<typeof hoursCase>} item Case.
   * @param {object} slot Slot moved.
   * @param {object} change Its new day and hours.
   * @returns {string[]} Slots, in words.
   */
  const afterMove = (item: ReturnType<typeof hoursCase>, slot: { date: string; start: string; end: string }, change: { date: string; start: string; end: string }) => {
    const changed = changedScheduleSlot(schedule([item]), { ...slot, allDay: false }, { ...change, allDay: false }, 'ALL');
    return plannedSlots([schedule(changed.cases)], '2026-11-30', '2026-12-06').map((other) => `${other.date} ${other.start}-${other.end}`);
  };
  it('weekly Monday and Wednesday, the Monday hours moved to Tuesday for all: Wednesday never gets them', () => {
    const weekly = hoursCase({ weekdays: [1, 3] }, [
      { start: '09:00', end: '12:00', onWeekdays: [1] },
      { start: '14:00', end: '17:00' },
    ]);
    expect(afterMove(weekly, { date: '2026-11-30', start: '09:00', end: '12:00' }, { date: '2026-12-01', start: '10:00', end: '13:00' })).toEqual([
      '2026-11-30 14:00-17:00',
      '2026-12-01 10:00-13:00',
      '2026-12-02 14:00-17:00',
    ]);
  });
  it('daily hours on Monday and Wednesday, the Monday ones moved to Tuesday for all: only that day moves', () => {
    const daily = hoursCase({ frequency: 'DAILY' }, [{ start: '09:00', end: '12:00', onWeekdays: [1, 3] }]);
    expect(afterMove(daily, { date: '2026-11-30', start: '09:00', end: '12:00' }, { date: '2026-12-01', start: '10:00', end: '13:00' })).toEqual([
      '2026-12-01 10:00-13:00',
      '2026-12-02 09:00-12:00',
    ]);
  });
  /**
   * Slots of a schedule once a slot moved for all its occurrences, between two days given.
   * @param {ReturnType<typeof hoursCase>} item Case.
   * @param {object} slot Slot moved.
   * @param {object} change Its new day and hours.
   * @param {string} from First day shown.
   * @param {string} to Last day shown.
   * @returns {string[]} Slots, in words.
   */
  const movedBetween = (item: ReturnType<typeof hoursCase>, slot: { date: string; start: string; end: string }, change: { date: string; start: string; end: string }, from: string, to: string) => {
    const changed = changedScheduleSlot(schedule([item]), { ...slot, allDay: false }, { ...change, allDay: false }, 'ALL');
    return plannedSlots([schedule(changed.cases)], from, to).map((other) => `${other.date} ${other.start}-${other.end}`);
  };
  it('days the rule no longer offers (every day, as read) stay every day once another range moves', () => {
    const stale = hoursCase({ weekdays: [3, 5] }, [
      { start: '09:00', end: '12:00', onWeekdays: [1] },
      { start: '14:00', end: '17:00' },
    ]);
    expect(movedBetween(stale, { date: '2026-12-02', start: '14:00', end: '17:00' }, { date: '2026-12-03', start: '14:00', end: '17:00' }, '2026-11-30', '2026-12-06')).toEqual([
      '2026-12-02 09:00-12:00',
      '2026-12-03 14:00-17:00',
      '2026-12-04 09:00-12:00',
      '2026-12-04 14:00-17:00',
    ]);
  });
  it('a slot on a later day of an occurrence of several days moves the occurrence from its first day', () => {
    const long = hoursCase({ weekdays: [1], duration: { ...ONE_DAY, count: 3 } }, [{ start: '09:00', end: '12:00', onWeekdays: [1, 3] }]);
    expect(movedBetween(long, { date: '2026-12-02', start: '09:00', end: '12:00' }, { date: '2026-12-03', start: '09:00', end: '12:00' }, '2026-11-30', '2026-12-06')).toEqual([
      '2026-12-01 09:00-12:00',
      '2026-12-03 09:00-12:00',
    ]);
    const monthly = hoursCase({ frequency: 'MONTHLY', monthlyMode: 'DAY', monthDay: 15, duration: { ...ONE_DAY, count: 3 } }, [{ start: '09:00', end: '12:00', onDays: [2] }]);
    expect(movedBetween(monthly, { date: '2026-12-16', start: '09:00', end: '12:00' }, { date: '2026-12-17', start: '09:00', end: '12:00' }, '2026-12-14', '2026-12-20')).toEqual(['2026-12-17 09:00-12:00']);
  });
  it('weekly on Monday and Thursday for 2 days: the Tuesday slot moved to Wednesday for all moves only the Monday occurrence', () => {
    const twoDays = hoursCase({ weekdays: [1, 4], duration: { ...ONE_DAY, count: 2 } }, [{ start: '09:00', end: '12:00' }]);
    expect(movedBetween(twoDays, { date: '2026-12-01', start: '09:00', end: '12:00' }, { date: '2026-12-02', start: '09:00', end: '12:00' }, '2026-11-30', '2026-12-06')).toEqual([
      '2026-12-01 09:00-12:00',
      '2026-12-02 09:00-12:00',
      '2026-12-03 09:00-12:00',
      '2026-12-04 09:00-12:00',
    ]);
  });
});
