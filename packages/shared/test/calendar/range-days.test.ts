import { describe, expect, it } from 'vitest';
import { changedScheduleSlot, hoursLength, scheduleFollowingOffered, hoursSlotsOn, plannedSlots, rangeChosenDays, rangeDaysInRule, rangeShownDays, scheduleCaseLimitError, scheduleRuns, workScheduleSchema, type TimeRange } from '../../src/calendar/work-schedules';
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
  it('none of the days chosen falling in the occurrence: the range is not possible, never every day', () => {
    const moved = hoursCase({ weekdays: [3, 5] }, [{ start: '09:00', end: '12:00', onWeekdays: [1] }]);
    expect(slotsOf([moved], '2026-11-02', '2026-11-08')).toEqual([]);
    // Only some of them fall: those days only.
    const some = hoursCase({ weekdays: [3, 5] }, [{ start: '09:00', end: '12:00', onWeekdays: [1, 5] }]);
    expect(slotsOf([some], '2026-11-02', '2026-11-08')).toEqual(['2026-11-06 09:00-12:00']);
  });
  it('monthly over two days, a range on the 3rd day: not possible in the occurrence', () => {
    const monthly = hoursCase({ frequency: 'MONTHLY', monthlyMode: 'DAY', monthDay: 15, duration: { ...ONE_DAY, count: 2 } }, [
      { start: '09:00', end: '12:00', onDays: [3] },
      { start: '14:00', end: '15:00' },
    ]);
    expect(slotsOf([monthly], '2026-11-14', '2026-11-18')).toEqual(['2026-11-15 14:00-15:00', '2026-11-16 14:00-15:00']);
  });
  it('a rule offering no choice of days (« chaque mercredi »): a range on Monday is not possible; on Wednesday, there', () => {
    const single = hoursCase({ weekdays: [3] }, [{ start: '09:00', end: '12:00', onWeekdays: [1] }]);
    expect(slotsOf([single], '2026-11-02', '2026-11-08')).toEqual([]);
    const wednesday = hoursCase({ weekdays: [3] }, [{ start: '09:00', end: '12:00', onWeekdays: [3] }]);
    expect(slotsOf([wednesday], '2026-11-02', '2026-11-08')).toEqual(['2026-11-04 09:00-12:00']);
  });
  it('a day twice in the list of one range: read once', () => {
    const twice = hoursCase({ frequency: 'DAILY' }, [{ start: '09:00', end: '12:00', onWeekdays: [1, 1, 3] }]);
    expect(slotsOf([twice], '2026-11-02', '2026-11-08')).toEqual(['2026-11-02 09:00-12:00', '2026-11-04 09:00-12:00']);
    expect(rangeChosenDays(twice.times.ranges[0], twice.rule)).toEqual([1, 3]);
  });
  it('the same day in several ranges is allowed, each range there', () => {
    const input = { label: 'Semaine', startDate: '2026-11-02', endDate: null, exceptions: [] };
    const week = hoursCase({ weekdays: [1, 2, 3, 4, 5] }, [
      { start: '09:00', end: '12:00', onWeekdays: [1, 2, 3, 4, 5] },
      { start: '13:00', end: '17:00', onWeekdays: [1, 2, 3, 4] },
      { start: '13:00', end: '16:00', onWeekdays: [5] },
    ]);
    expect(workScheduleSchema.safeParse({ ...input, cases: [week] }).success).toBe(true);
    expect(slotsOf([week], '2026-11-05', '2026-11-06')).toEqual(['2026-11-05 09:00-12:00', '2026-11-05 13:00-17:00', '2026-11-06 09:00-12:00', '2026-11-06 13:00-16:00']);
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
  it('a range none of whose days fall comes back to every day once another range moves (saved), never dropped', () => {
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

describe('a range none of whose days fall that day, everywhere hours are read', () => {
  const cases = [
    hoursCase({ weekdays: [3, 5] }, [
      { start: '09:00', end: '12:00', onWeekdays: [1] },
      { start: '14:00', end: '17:00' },
    ]),
  ];
  const expected = ['2026-11-04 14:00-17:00', '2026-11-06 14:00-17:00'];
  it('a créneau: absent; the range without days, each day', () => {
    expect(slotsOf(cases, '2026-11-02', '2026-11-08')).toEqual(expected);
  });
  it('an éphéméride: absent, its runs from the range possible', () => {
    const ephemeris = schedule(cases, { ephemeris: true });
    expect(plannedSlots([ephemeris], '2026-11-02', '2026-11-08').map((slot) => `${slot.date} ${slot.start}-${slot.end}`)).toEqual(expected);
    expect(scheduleRuns(ephemeris, '2026-11-02', '2026-11-08')).toEqual([
      { day: '2026-11-04', start: '14:00' },
      { day: '2026-11-06', start: '14:00' },
    ]);
  });
  it('the hours of a task: absent', () => {
    const hours = { cases, exceptions: [] };
    expect(['2026-11-02', '2026-11-04'].flatMap((day) => hoursSlotsOn(hours, day).map((slot) => `${slot.date} ${slot.start}-${slot.end}`))).toEqual(['2026-11-04 14:00-17:00']);
  });
});

describe('the length of hours none of whose days fall', () => {
  it('is not counted: neither in the length nor in the limits of the repetition', () => {
    const stale = hoursCase({ weekdays: [3, 5] }, [
      { start: '09:00', end: '12:00' },
      { start: '20:00', end: '14:00', days: 1, onWeekdays: [1] },
    ]);
    expect(hoursLength(stale.times.ranges, stale.rule)).toBe(180);
  });
});

describe('the days of a range kept to those its rule offers, as a case is saved', () => {
  it('those it no longer offers removed; none left: every day (no day chosen), never refused, the range kept', () => {
    const item = hoursCase({ weekdays: [1, 2, 3, 4] }, [
      { start: '09:00', end: '12:00', onWeekdays: [1, 5] },
      { start: '13:00', end: '16:00', onWeekdays: [5] },
      { start: '17:00', end: '18:00' },
    ]);
    expect(rangeDaysInRule(item).times.ranges).toEqual([
      { start: '09:00', end: '12:00', onWeekdays: [1] },
      { start: '13:00', end: '16:00' },
      { start: '17:00', end: '18:00' },
    ]);
  });
  it('a rule offering no choice (« chaque mercredi »): every day', () => {
    const item = hoursCase({ weekdays: [3] }, [{ start: '09:00', end: '12:00', onWeekdays: [1] }]);
    expect(rangeDaysInRule(item).times.ranges).toEqual([{ start: '09:00', end: '12:00' }]);
  });
  it('the days of the other kind removed, a day twice kept once', () => {
    const monthly = hoursCase({ frequency: 'MONTHLY', monthlyMode: 'DAY', monthDay: 15, duration: { ...ONE_DAY, count: 3 } }, [{ start: '09:00', end: '12:00', onDays: [3, 1, 3, 4], onWeekdays: [2] }]);
    expect(rangeDaysInRule(monthly).times.ranges).toEqual([{ start: '09:00', end: '12:00', onDays: [1, 3] }]);
  });
  it('the same day in several ranges stays in each', () => {
    const week = hoursCase({ weekdays: [1, 2, 3, 4, 5] }, [
      { start: '09:00', end: '12:00', onWeekdays: [1, 2, 3, 4, 5] },
      { start: '13:00', end: '17:00', onWeekdays: [1, 2, 3, 4] },
      { start: '13:00', end: '16:00', onWeekdays: [5] },
    ]);
    expect(rangeDaysInRule(week)).toEqual(week);
  });
  it('a rule offering no choice: the length counts only the hours on its single day', () => {
    const mondays = hoursCase({ weekdays: [1] }, [
      { start: '09:00', end: '12:00' },
      { start: '20:00', end: '14:00', days: 1, onWeekdays: [2] },
    ]);
    expect(hoursLength(mondays.times.ranges, mondays.rule)).toBe(180);
  });
  it('whole days: as they are', () => {
    const whole = { ...hoursCase({ weekdays: [3] }, []), times: { allDay: true, ranges: [] } };
    expect(rangeDaysInRule(whole)).toBe(whole);
  });
});

describe('the days of a range as they are shown (chips, summary)', () => {
  it('those chosen the rule offers; none chosen: every day; none offered: none (not possible)', () => {
    const rule = { ...DEFAULT_RECURRENCE, weekdays: [1, 2, 3, 4] };
    expect(rangeShownDays({ start: '09:00', end: '12:00', onWeekdays: [1, 5] }, rule)).toEqual([1]);
    expect(rangeShownDays({ start: '09:00', end: '12:00' }, rule)).toBeNull();
    expect(rangeShownDays({ start: '09:00', end: '12:00', onWeekdays: [5] }, rule)).toEqual([]);
  });
  it('a rule offering no choice: every day when on its single day, else none', () => {
    const wednesdays = { ...DEFAULT_RECURRENCE, weekdays: [3] };
    expect(rangeShownDays({ start: '09:00', end: '12:00', onWeekdays: [3] }, wednesdays)).toBeNull();
    expect(rangeShownDays({ start: '09:00', end: '12:00', onWeekdays: [1] }, wednesdays)).toEqual([]);
  });
  it('a weekly rule without weekdays (its day unknown): every day, as once saved', () => {
    expect(rangeShownDays({ start: '09:00', end: '12:00', onWeekdays: [1] }, { ...DEFAULT_RECURRENCE, weekdays: [] })).toBeNull();
  });
});

describe('« Celle-ci et les suivantes » from a following day of an occurrence over several days', () => {
  it('cuts before the first day of that occurrence: the earlier part never keeps it, no range shows twice', () => {
    // The 15th for 3 days, 09:00–12:00 on its 1st day, 14:00–15:00 on its 2nd; the 2nd day of November moved to the 17th.
    const monthly = hoursCase({ frequency: 'MONTHLY', monthlyMode: 'DAY', monthDay: 15, duration: { ...ONE_DAY, count: 3 } }, [
      { start: '09:00', end: '12:00', onDays: [1] },
      { start: '14:00', end: '15:00', onDays: [2] },
    ]);
    const before = schedule([monthly], { startDate: '2026-09-01' });
    const changed = changedScheduleSlot(before, { date: '2026-11-16', start: '14:00', end: '15:00', allDay: false }, { date: '2026-11-17', start: '14:00', end: '15:00', allDay: false }, 'FOLLOWING');
    const after = plannedSlots([{ ...before, ...changed }], '2026-10-14', '2026-12-18').map((slot) => `${slot.date} ${slot.start}-${slot.end}`);
    expect(after).toEqual([
      '2026-10-15 09:00-12:00',
      '2026-10-16 14:00-15:00',
      '2026-11-15 09:00-12:00',
      '2026-11-17 14:00-15:00',
      '2026-12-15 09:00-12:00',
      '2026-12-17 14:00-15:00',
    ]);
  });

  it('offered only with an occurrence before the one of that day: never from a following day of the first one', () => {
    const monthly = hoursCase({ frequency: 'MONTHLY', monthlyMode: 'DAY', monthDay: 15, duration: { ...ONE_DAY, count: 3 } }, [{ start: '14:00', end: '15:00', onDays: [2] }]);
    const series = schedule([monthly], { startDate: '2026-10-01' });
    expect(scheduleFollowingOffered(series, { date: '2026-10-16', start: '14:00', end: '15:00', allDay: false })).toBe(false);
    expect(scheduleFollowingOffered(series, { date: '2026-11-16', start: '14:00', end: '15:00', allDay: false })).toBe(true);
  });
});
