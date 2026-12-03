import { describe, expect, it } from 'vitest';
import { plannedSlots, prunedScheduleExceptions, scheduleRuns, type ScheduleCase, type ScheduleException, type WorkScheduleRule } from '../../src/calendar/work-schedules';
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

  it('moved to another day: from that day over its whole length, the rest of the occurrence of its own day as it is', () => {
    const item = ephemeris([lasting({ date: '2026-12-01', startDate: '2026-11-26' })]);
    const slots = plannedSlots([item], '2026-11-20', '2026-12-10');
    expect(slots.map((slot) => slot.date)).toEqual([...daysFrom('2026-11-26', 7), ...daysFrom('2026-12-02', 6)].sort());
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
