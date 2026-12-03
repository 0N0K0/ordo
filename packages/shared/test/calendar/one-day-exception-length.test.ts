import { describe, expect, it } from 'vitest';
import { changedScheduleSlot, plannedSlots, slotOnceChanged, prunedScheduleExceptions, scheduleFollowingOffered, scheduleRuns, workScheduleSchema, type ScheduleCase, type ScheduleException, type WorkScheduleRule } from '../../src/calendar/work-schedules';
import { scheduleSlotsOn } from '../../src/calendar/slot-conditions';
import { addDays } from '../../src/dates/days';
import { ONE_DAY } from '../../src/dates/recurrence';
import { rule } from '../rules';
import { schedule } from './schedules';

/**
 * Yearly case over some days, whole days or 09:00–12:00.
 * @param {number} days Its length in days.
 * @param {boolean} [allDay] Whole days. Optional. Default = true.
 * @returns {ScheduleCase} Case.
 */
const yearly = (days: number, allDay = true): ScheduleCase => ({
  start: null,
  rule: rule({ frequency: 'YEARLY', duration: { ...ONE_DAY, count: days } }),
  times: allDay ? { allDay: true, ranges: [] } : { allDay: false, ranges: [{ start: '09:00', end: '12:00' }] },
});

/**
 * Éphéméride every year from 2025-12-01 over 7 days, with some exceptions.
 * @param {ScheduleException[]} exceptions Exceptions.
 * @param {Partial<WorkScheduleRule>} [other] Other fields. Optional.
 * @returns {WorkScheduleRule} Éphéméride.
 */
const ephemeris = (exceptions: ScheduleException[], other: Partial<WorkScheduleRule> = {}): WorkScheduleRule =>
  schedule([yearly(7)], { startDate: '2025-12-01', ephemeris: true, exceptions, ...other });

/**
 * Slots of a schedule between two dates: the day of a whole day, else the day and its hours.
 * @param {WorkScheduleRule} item Schedule.
 * @param {string} from First date.
 * @param {string} to Last date.
 * @returns {string[]} Slots.
 */
const slotsOf = (item: WorkScheduleRule, from: string, to: string) => plannedSlots([item], from, to).map((slot) => (slot.allDay ? slot.date : `${slot.date} ${slot.start}-${slot.end}`));

/**
 * Some days in a row.
 * @param {string} first First day.
 * @param {number} count Number of days.
 * @returns {string[]} Days.
 */
const daysFrom = (first: string, count: number) => Array.from({ length: count }, (_, index) => addDays(first, index));

/**
 * An occurrence « modifiée » of 2026-11-26 lasting 7 days, whole days.
 * @param {Partial<ScheduleException>} [fields] Other fields. Optional.
 * @returns {ScheduleException} Exception.
 */
const lasting = (fields: Partial<ScheduleException> = {}): ScheduleException => ({ date: '2026-11-26', kind: 'MOVED', cases: [yearly(7)], ...fields });

describe('an occurrence « modifiée » of one day lasting several days', () => {
  it('takes place over the whole length of its case, the occurrences of the rule as they are', () => {
    expect(slotsOf(ephemeris([lasting()]), '2026-11-20', '2026-12-10')).toEqual([...daysFrom('2026-11-26', 7), ...daysFrom('2026-12-01', 7)].sort());
  });

  it('moved to another day: from that day over its whole length, in place of the whole occurrence of its own day', () => {
    const item = ephemeris([lasting({ date: '2026-12-01', startDate: '2026-11-26' })]);
    const slots = plannedSlots([item], '2026-11-20', '2026-12-10');
    expect(slots.map((slot) => slot.date)).toEqual(daysFrom('2026-11-26', 7));
    // Only the day it takes place on tells where it comes from.
    expect(slots.filter((slot) => slot.movedFrom).map((slot) => slot.date)).toEqual(['2026-11-26']);
  });

  it('with hours: its hours each day of its length', () => {
    const item = schedule([yearly(1, false)], { startDate: '2025-12-01', exceptions: [lasting({ cases: [yearly(3, false)] })] });
    expect(slotsOf(item, '2026-11-20', '2026-11-30')).toEqual(['2026-11-26 09:00-12:00', '2026-11-27 09:00-12:00', '2026-11-28 09:00-12:00']);
  });

  it('read from a later day alone (conditions, « Ma journée »): its days still there', () => {
    expect(slotsOf(ephemeris([lasting()]), '2026-11-29', '2026-11-29')).toEqual(['2026-11-29']);
    expect(slotsOf(ephemeris([lasting({ date: '2026-12-01', startDate: '2026-11-26' })]), '2026-12-01', '2026-12-01')).toEqual(['2026-12-01']);
  });

  it('its days held by another exception follow it: « supprimée », nothing; « modifiée », its own hours', () => {
    const item = ephemeris([lasting(), { date: '2026-11-28', kind: 'NONE', cases: [] }, { date: '2026-11-29', kind: 'MOVED', cases: [yearly(1, false)] }]);
    expect(slotsOf(item, '2026-11-26', '2026-11-30')).toEqual(['2026-11-26', '2026-11-27', '2026-11-29 09:00-12:00', '2026-11-30']);
  });

  it('a day it reaches within a period « supprimée »: nothing there', () => {
    const item = ephemeris([lasting(), { date: '2026-11-27', to: '2026-11-28', kind: 'NONE', cases: [] }]);
    expect(slotsOf(item, '2026-11-26', '2026-11-30')).toEqual(['2026-11-26', '2026-11-29', '2026-11-30']);
  });

  it('none of its days after the end of the schedule, none at all when it takes place out of its period', () => {
    expect(slotsOf(ephemeris([lasting()], { endDate: '2026-11-28' }), '2026-11-20', '2026-12-10')).toEqual(['2026-11-26', '2026-11-27', '2026-11-28']);
    // Moved before the period: none of its hours, the occurrence of the rule from the first day of the period alone.
    const before = ephemeris([lasting({ date: '2026-12-01', startDate: '2026-11-26', cases: [yearly(7, false)] })], { startDate: '2026-11-27' });
    expect(slotsOf(before, '2026-11-20', '2026-11-30')).toEqual(daysFrom('2026-11-27', 4));
  });

  it('hours over several days on its last day: their end the next day, read from that day alone', () => {
    const night: ScheduleCase = { ...yearly(2, false), times: { allDay: false, ranges: [{ start: '22:00', end: '06:00', days: 1 }] } };
    const item = schedule([yearly(1, false)], { startDate: '2025-12-01', exceptions: [lasting({ cases: [night] })] });
    expect(slotsOf(item, '2026-11-28', '2026-11-28')).toEqual(['2026-11-28 00:00-06:00']);
    expect(plannedSlots([item], '2026-11-28', '2026-11-28')[0].partOf?.date).toBe('2026-11-27');
  });

  it('a day « supprimée » without reason within its length is kept: its hours would be there without it', () => {
    const deleted: ScheduleException = { date: '2026-11-28', kind: 'NONE', cases: [] };
    expect(prunedScheduleExceptions(ephemeris([lasting(), deleted]))).toEqual([lasting(), deleted]);
    expect(prunedScheduleExceptions(ephemeris([lasting({ cases: [yearly(2)] }), deleted]))).toEqual([lasting({ cases: [yearly(2)] })]);
  });

  it('a period « modifiée » keeps its occurrences within it', () => {
    expect(slotsOf(ephemeris([lasting({ to: '2026-11-27' })]), '2026-11-20', '2026-11-30')).toEqual(['2026-11-26', '2026-11-27']);
  });

  it('counts for the conditions on schedules and « Indisponible », and the reminders count from its first day', () => {
    const item = ephemeris([lasting()], { unavailable: true });
    const slotsOn = scheduleSlotsOn([item]);
    expect(slotsOn({ ids: [item.id] }, '2026-11-30')).toHaveLength(1);
    expect(slotsOn({ unavailable: true }, '2026-11-30')).toHaveLength(1);
    expect(scheduleRuns(item, '2026-11-20', '2026-12-10').map((run) => run.day)).toEqual(['2026-11-26']);
  });
});

describe('an exception on the first day of an occurrence of several days', () => {
  const deleted = (date: string): ScheduleException => ({ date, kind: 'NONE', cases: [] });

  it('« supprimée »: the whole occurrence; on a later day: that day alone', () => {
    expect(slotsOf(ephemeris([deleted('2026-12-01')]), '2026-11-25', '2026-12-10')).toEqual([]);
    expect(slotsOf(ephemeris([deleted('2026-12-03')]), '2026-11-25', '2026-12-10')).toEqual(daysFrom('2026-12-01', 7).filter((day) => day !== '2026-12-03'));
  });

  it('« modifiée »: its own cases in place of the whole occurrence', () => {
    expect(slotsOf(ephemeris([lasting({ date: '2026-12-01', cases: [yearly(3)] })]), '2026-11-25', '2026-12-10')).toEqual(daysFrom('2026-12-01', 3));
    expect(slotsOf(ephemeris([lasting({ date: '2026-12-01', cases: [yearly(1, false)] })]), '2026-11-25', '2026-12-10')).toEqual(['2026-12-01 09:00-12:00']);
  });

  it('within a period « modifiée »: the occurrence of the cases of that period', () => {
    const period: ScheduleException = { date: '2026-11-20', to: '2026-12-20', kind: 'MOVED', cases: [{ ...yearly(5), start: '2026-11-28' }] };
    expect(slotsOf(ephemeris([period]), '2026-11-25', '2026-12-10')).toEqual(daysFrom('2026-11-28', 5));
    expect(slotsOf(ephemeris([period, deleted('2026-11-28')]), '2026-11-25', '2026-12-10')).toEqual([]);
  });

  it('« N fois »: the occurrence whose first day is « supprimée » takes no place, one on a later day still does', () => {
    const twice = (exceptions: ScheduleException[]) => schedule([{ ...yearly(7), rule: rule({ frequency: 'YEARLY', count: 2, duration: { ...ONE_DAY, count: 7 } }) }], { startDate: '2025-12-01', ephemeris: true, exceptions });
    const firstDays = (item: WorkScheduleRule) => scheduleRuns(item, '2025-01-01', '2028-12-31').map((run) => run.day);
    expect(firstDays(twice([deleted('2026-12-01')]))).toEqual(['2025-12-01', '2027-12-01']);
    expect(firstDays(twice([deleted('2026-12-03')]))).toEqual(['2025-12-01', '2026-12-01', '2026-12-04']);
  });

  it('a day « supprimée » without reason on its first day is kept, as on a later day', () => {
    expect(prunedScheduleExceptions(ephemeris([deleted('2026-12-01')])).map((exception) => exception.date)).toEqual(['2026-12-01']);
    expect(prunedScheduleExceptions(ephemeris([deleted('2026-12-03')])).map((exception) => exception.date)).toEqual(['2026-12-03']);
  });
});

describe('changed from the calendar, an occurrence of several days keeps its length', () => {
  const week = (exceptions: ScheduleException[] = []) => schedule([yearly(7, false)], { startDate: '2025-12-01', exceptions });
  const at = (date: string, start = '09:00', end = '12:00') => ({ date, start, end, allDay: false });
  const after = (item: WorkScheduleRule, changed: ReturnType<typeof changedScheduleSlot>) => ({ ...item, ...changed });

  it('« Cette occurrence » on its first day: its hours over its whole length, the next occurrences as they are', () => {
    const item = week();
    const changed = after(item, changedScheduleSlot(item, at('2026-12-01'), at('2026-12-01', '10:00', '13:00'), 'THIS'));
    expect(slotsOf(changed, '2026-11-25', '2026-12-10')).toEqual(daysFrom('2026-12-01', 7).map((day) => `${day} 10:00-13:00`));
    expect(slotsOf(changed, '2027-12-01', '2027-12-01')).toEqual(['2027-12-01 09:00-12:00']);
    expect(workScheduleSchema.safeParse({ ...changed, label: 'Vacances' }).success).toBe(true);
  });

  it('« Cette occurrence » moved from its first day: over its whole length from its new day', () => {
    const item = week();
    const changed = after(item, changedScheduleSlot(item, at('2026-12-01'), at('2026-11-26'), 'THIS'));
    expect(slotsOf(changed, '2026-11-20', '2026-12-10')).toEqual(daysFrom('2026-11-26', 7).map((day) => `${day} 09:00-12:00`));
  });

  it('« Cette occurrence » deleted on its first day: the whole occurrence; on a later day: that day alone', () => {
    const item = week();
    expect(slotsOf(after(item, changedScheduleSlot(item, at('2026-12-01'), null, 'THIS')), '2026-11-25', '2026-12-10')).toEqual([]);
    expect(slotsOf(after(item, changedScheduleSlot(item, at('2026-12-03'), null, 'THIS')), '2026-11-25', '2026-12-10')).toHaveLength(6);
  });

  it('an occurrence « modifiée » of one day, from its own day: the exception itself, its length kept', () => {
    const item = week([lasting({ cases: [yearly(7, false)] })]);
    const changed = after(item, changedScheduleSlot(item, at('2026-11-26'), at('2026-11-26', '10:00', '13:00'), 'THIS'));
    expect(changed.exceptions.filter((exception) => exception.date < '2026-12-01')).toHaveLength(1);
    expect(slotsOf(changed, '2026-11-26', '2026-11-30')).toEqual(daysFrom('2026-11-26', 5).map((day) => `${day} 10:00-13:00`));
  });

  it('from one of its following days: the exception itself, as from its own day, whatever the scope', () => {
    const item = week([lasting({ cases: [yearly(7, false)] })]);
    expect(scheduleFollowingOffered(item, at('2026-11-28'))).toBe(false);
    for (const scope of ['THIS', 'ALL'] as const) {
      const changed = after(item, changedScheduleSlot(item, at('2026-11-28'), at('2026-11-28', '10:00', '13:00'), scope));
      expect(changed.exceptions).toHaveLength(1);
      expect(slotsOf(changed, '2026-11-26', '2026-11-30')).toEqual(daysFrom('2026-11-26', 5).map((day) => `${day} 10:00-13:00`));
    }
    // Dragged one day later, whatever the scope: the whole occurrence moves.
    for (const scope of ['THIS', 'ALL'] as const) {
      const moved = after(item, changedScheduleSlot(item, at('2026-11-28'), at('2026-11-29'), scope));
      expect(slotsOf(moved, '2026-11-20', '2026-11-30')).toEqual(daysFrom('2026-11-27', 4).map((day) => `${day} 09:00-12:00`));
    }
    // Deleted: the whole occurrence.
    expect(slotsOf(after(item, changedScheduleSlot(item, at('2026-11-28'), null, 'THIS')), '2026-11-20', '2026-11-30')).toEqual([]);
  });

  it('moved to another day, from one of its following days: as from the day it arrives on (« Toutes »: its series, the move kept)', () => {
    const item = week([lasting({ date: '2026-12-01', startDate: '2026-11-26', cases: [yearly(7, false)] })]);
    const one = after(item, changedScheduleSlot(item, at('2026-11-28'), at('2026-11-28', '10:00', '13:00'), 'THIS'));
    expect(slotsOf(one, '2026-11-20', '2026-12-10')).toEqual(daysFrom('2026-11-26', 7).map((day) => `${day} 10:00-13:00`));
    expect(slotsOf(one, '2027-12-01', '2027-12-01')).toEqual(['2027-12-01 09:00-12:00']);
    const all = after(item, changedScheduleSlot(item, at('2026-11-28'), at('2026-11-28', '10:00', '13:00'), 'ALL'));
    expect(slotsOf(all, '2026-11-20', '2026-12-10')).toEqual(daysFrom('2026-11-26', 7).map((day) => `${day} 10:00-13:00`));
    expect(slotsOf(all, '2027-12-01', '2027-12-01')).toEqual(['2027-12-01 10:00-13:00']);
  });
});

describe('changed from the calendar on the first day of an occurrence of several days: nothing else lost', () => {
  const at = (date: string, start = '09:00', end = '12:00') => ({ date, start, end, allDay: false });
  const after = (item: WorkScheduleRule, changed: ReturnType<typeof changedScheduleSlot>) => ({ ...item, ...changed });

  it('the hours of its other days stay', () => {
    const item = schedule([{ ...yearly(3, false), times: { allDay: false, ranges: [{ start: '09:00', end: '12:00', onDays: [1] }, { start: '14:00', end: '16:00', onDays: [2] }] } }], { startDate: '2025-12-01' });
    expect(slotsOf(item, '2026-12-01', '2026-12-03')).toEqual(['2026-12-01 09:00-12:00', '2026-12-02 14:00-16:00']);
    const changed = after(item, changedScheduleSlot(item, at('2026-12-01'), at('2026-12-01', '10:00', '12:00'), 'THIS'));
    expect(slotsOf(changed, '2026-12-01', '2026-12-03')).toEqual(['2026-12-01 10:00-12:00', '2026-12-02 14:00-16:00']);
  });

  it('another case starting an occurrence that day, without hours that day, stays', () => {
    const third: ScheduleCase = { ...yearly(7, false), times: { allDay: false, ranges: [{ start: '09:00', end: '12:00', onDays: [3] }] } };
    const daily: ScheduleCase = { start: null, rule: rule({ frequency: 'DAILY' }), times: { allDay: false, ranges: [{ start: '14:00', end: '15:00' }] } };
    const item = schedule([third, daily], { startDate: '2025-12-01' });
    for (const change of [null, at('2026-12-01', '15:00', '16:00')]) {
      const changed = after(item, changedScheduleSlot(item, at('2026-12-01', '14:00', '15:00'), change, 'THIS'));
      expect(slotsOf(changed, '2026-12-03', '2026-12-03')).toEqual(['2026-12-03 09:00-12:00', '2026-12-03 14:00-15:00']);
    }
  });

  it('an exception with the hours of the rule: its following days are its own, not the rule’s', () => {
    const item = schedule([yearly(7, false)], { startDate: '2025-12-01', exceptions: [lasting({ date: '2026-12-01', cases: [yearly(3, false)] })] });
    expect(scheduleFollowingOffered(item, at('2026-12-02'))).toBe(false);
    for (const scope of ['THIS', 'ALL'] as const) {
      const changed = after(item, changedScheduleSlot(item, at('2026-12-02'), at('2026-12-02', '10:00', '13:00'), scope));
      expect(slotsOf(changed, '2026-11-30', '2026-12-08')).toEqual(daysFrom('2026-12-01', 3).map((day) => `${day} 10:00-13:00`));
      expect(slotsOf(changed, '2027-12-01', '2027-12-01')).toEqual(['2027-12-01 09:00-12:00']);
    }
    // Its occurrence dragged one day later, then changed from a following day: still that occurrence.
    const week = schedule([yearly(7, false)], { startDate: '2025-12-01' });
    const dragged = after(week, changedScheduleSlot(week, at('2026-12-01'), at('2026-12-02'), 'THIS'));
    const changed = after(dragged, changedScheduleSlot(dragged, at('2026-12-04'), at('2026-12-04', '10:00', '13:00'), 'THIS'));
    expect(slotsOf(changed, '2026-11-30', '2026-12-10')).toEqual(daysFrom('2026-12-02', 7).map((day) => `${day} 10:00-13:00`));
  });

  it('moved earlier over its own day that keeps other hours: no gap on that day', () => {
    const daily: ScheduleCase = { start: null, rule: rule({ frequency: 'DAILY' }), times: { allDay: false, ranges: [{ start: '14:00', end: '15:00' }] } };
    const item = schedule([yearly(7, false), daily], { startDate: '2025-12-01' });
    const changed = after(item, changedScheduleSlot(item, at('2026-12-01'), at('2026-11-29'), 'THIS'));
    expect(slotsOf(changed, '2026-11-25', '2026-12-10').filter((slot) => slot.endsWith('09:00-12:00'))).toEqual(daysFrom('2026-11-29', 7).map((day) => `${day} 09:00-12:00`));
    expect(slotsOf(changed, '2026-12-01', '2026-12-01')).toEqual(['2026-12-01 09:00-12:00', '2026-12-01 14:00-15:00']);
  });

  it('on the last day of the month, « Cette occurrence » moved asks no rule', () => {
    const item = schedule([{ ...yearly(3, false), rule: rule({ frequency: 'MONTHLY', monthlyMode: 'DAY', monthDay: -1, duration: { ...ONE_DAY, count: 3 } }) }], { startDate: '2026-01-31' });
    const changed = after(item, changedScheduleSlot(item, at('2026-11-30'), at('2026-11-27'), 'THIS'));
    expect(slotsOf(changed, '2026-11-25', '2026-12-02')).toEqual(daysFrom('2026-11-27', 3).map((day) => `${day} 09:00-12:00`));
  });

  it('saved twice from a following day (a panel saved field by field): the same occurrence', () => {
    const item = schedule([yearly(1, false)], { startDate: '2025-12-01', exceptions: [lasting({ cases: [yearly(5, false)] })] });
    const first = at('2026-11-28', '10:00', '12:00');
    const once = after(item, changedScheduleSlot(item, at('2026-11-28'), first, 'THIS'));
    const slot = slotOnceChanged(once, at('2026-11-28'), first);
    const twice = after(once, changedScheduleSlot(once, slot, at('2026-11-28', '10:00', '13:00'), 'THIS'));
    expect(twice.exceptions).toHaveLength(1);
    expect(slotsOf(twice, '2026-11-26', '2026-11-30')).toEqual(daysFrom('2026-11-26', 5).map((day) => `${day} 10:00-13:00`));
  });
});
