import { skippedExceptions } from '../../src/dates/rule-exceptions';
import { describe, expect, it } from 'vitest';
import { changedScheduleSlot, daysInHours, hoursOverDaysKept, newScheduleLimitBreak, nextRange, plannedSlots, rangePieces, rangeSpan, rangesDays, scheduleCaseLimitError, slotMinutes, workScheduleSchema } from '../../src/calendar/work-schedules';
import { DEFAULT_RECURRENCE, ONE_DAY, type Recurrence } from '../../src/dates/recurrence';
import { schedule, scheduleCase } from './schedules';

const threeDays = { ...ONE_DAY, count: 3 };

/**
 * Rule changed by some fields.
 * @param {Partial<Recurrence>} fields Fields.
 * @returns {Recurrence} Rule.
 */
const rule = (fields: Partial<Recurrence>): Recurrence => ({ ...DEFAULT_RECURRENCE, ...fields });

/**
 * Case with hours.
 * @param {Partial<Recurrence>} fields Fields of its rule.
 * @param {{ start: string, end: string, days?: number }[]} [ranges] Hours. Optional. Default = 09:00–17:00.
 * @returns {object} Case.
 */
const hoursCase = (fields: Partial<Recurrence>, ranges: { start: string; end: string; days?: number }[] = [{ start: '09:00', end: '17:00' }]) => ({
  start: null,
  rule: rule(fields),
  times: { allDay: false, ranges },
});

describe('hours of a single day: as before', () => {
  it('pieces, span and slots unchanged', () => {
    expect(rangePieces('2026-11-02', { start: '09:00', end: '17:00' })).toEqual([{ date: '2026-11-02', start: '09:00', end: '17:00' }]);
    expect(rangeSpan({ start: '09:00', end: '17:00' })).toEqual({ start: '09:00', minutes: 480, end: { time: '17:00', days: 0 } });
    expect(rangesDays([{ start: '09:00', end: '17:00' }])).toBe(1);
    expect(plannedSlots([schedule([scheduleCase({ weekdays: [1] })])], '2026-11-02', '2026-11-09').map((slot) => `${slot.date} ${slot.start}-${slot.end}`)).toEqual(['2026-11-02 09:00-12:00', '2026-11-09 09:00-12:00']);
  });
});

describe('hours over several days', () => {
  it('a piece each day: its start to midnight, whole days, midnight to its end', () => {
    expect(rangePieces('2026-11-02', { start: '22:00', end: '06:00', days: 2 })).toEqual([
      { date: '2026-11-02', start: '22:00', end: '24:00' },
      { date: '2026-11-03', start: '00:00', end: '24:00' },
      { date: '2026-11-04', start: '00:00', end: '06:00' },
    ]);
    expect(rangeSpan({ start: '22:00', end: '06:00', days: 1 }).minutes).toBe(480);
    expect(rangesDays([{ start: '22:00', end: '06:00', days: 2 }])).toBe(3);
    expect(rangesDays([{ start: '22:00', end: '00:00', days: 1 }])).toBe(1);
  });
  it('planned slots: pieces, those started before the first date reaching into it, with their origin', () => {
    const night = schedule([hoursCase({ weekdays: [1], interval: 1 }, [{ start: '22:00', end: '06:00', days: 1 }])]);
    const slots = plannedSlots([night], '2026-11-03', '2026-11-03');
    expect(slots.map((slot) => `${slot.date} ${slot.start}-${slot.end}`)).toEqual(['2026-11-03 00:00-06:00']);
    expect(slots[0].partOf).toEqual({ date: '2026-11-02', range: { start: '22:00', end: '06:00', days: 1 } });
    expect(slotMinutes(plannedSlots([night], '2026-11-02', '2026-11-08'))).toBe(480);
  });
  it('the schema: an end on another day may come before the start; overlaps counted over the days', () => {
    const input = { label: 'Nuit', startDate: '2026-11-02', endDate: null, exceptions: [] };
    expect(workScheduleSchema.safeParse({ ...input, cases: [hoursCase({ weekdays: [1] }, [{ start: '22:00', end: '06:00', days: 1 }])] }).success).toBe(true);
    expect(workScheduleSchema.safeParse({ ...input, cases: [hoursCase({ weekdays: [1] }, [{ start: '09:00', end: '09:00', days: 0 }])] }).success).toBe(false);
    expect(
      workScheduleSchema.safeParse({ ...input, cases: [hoursCase({ weekdays: [1] }, [{ start: '08:00', end: '10:00', days: 1 }, { start: '12:00', end: '13:00' }])] }).error?.issues[0].message,
    ).toBe('Des horaires se chevauchent.');
  });
  it('limits: the real length of the hours, the next occurrence once the previous one has ended', () => {
    const night = [{ start: '22:00', end: '06:00', days: 1 }];
    // A night slot (8 h): every day, Monday to Friday.
    expect(scheduleCaseLimitError(hoursCase({ frequency: 'DAILY' }, night))).toBeNull();
    expect(scheduleCaseLimitError(hoursCase({ weekdays: [1, 2, 3, 4, 5] }, night))).toBeNull();
    // 26 h: not every day, every 2 days.
    const long = [{ start: '08:00', end: '10:00', days: 1 }];
    expect(scheduleCaseLimitError(hoursCase({ frequency: 'DAILY' }, long))?.field).toBe('interval');
    expect(scheduleCaseLimitError(hoursCase({ frequency: 'DAILY', interval: 2 }, long))).toBeNull();
    expect(scheduleCaseLimitError(hoursCase({ weekdays: [1, 2] }, long))?.field).toBe('weekdays');
    expect(scheduleCaseLimitError(hoursCase({ weekdays: [1, 3] }, long))).toBeNull();
    // 48 h every 2 days: end to end.
    expect(scheduleCaseLimitError(hoursCase({ frequency: 'DAILY', interval: 2 }, [{ start: '08:00', end: '08:00', days: 2 }]))).toBeNull();
    expect(scheduleCaseLimitError(hoursCase({ frequency: 'DAILY' }, long))?.message).toBe('Chaque occurrence dure 1 jour 2 h : au moins 2, la suivante dès sa fin.');
    // Exactly a day: the next one starts when it ends.
    expect(scheduleCaseLimitError(hoursCase({ frequency: 'DAILY' }, [{ start: '09:00', end: '09:00', days: 1 }]))).toBeNull();
    expect(scheduleCaseLimitError(hoursCase({ frequency: 'DAILY' }))).toBeNull();
    const kept = hoursCase({ frequency: 'DAILY' }, long);
    expect(newScheduleLimitBreak([kept], [kept])).toBeNull();
    expect(newScheduleLimitBreak([kept])?.field).toBe('interval');
  });
});

describe('saved « pendant N jours » with hours: each of those days at those hours', () => {
  it('« le lundi pendant 3 jours, 09:00–17:00 »: Monday, Tuesday and Wednesday, one day each', () => {
    const read = daysInHours(hoursCase({ weekdays: [1], duration: threeDays }), '2026-11-02');
    expect(read.rule).toMatchObject({ weekdays: [1, 2, 3], duration: null });
    expect(hoursOverDaysKept(read)).toBe(false);
  });
  it('the same slots as before', () => {
    const before = schedule([hoursCase({ weekdays: [1], duration: threeDays })]);
    const after = schedule([daysInHours(hoursCase({ weekdays: [1], duration: threeDays }), '2026-11-02')]);
    expect(plannedSlots([after], '2026-11-02', '2026-11-30')).toEqual(plannedSlots([before], '2026-11-02', '2026-11-30'));
  });
  it('past Sunday, every week: the days of the next week', () => {
    expect(daysInHours(hoursCase({ weekdays: [6], duration: threeDays }), '2026-11-07').rule?.weekdays).toEqual([1, 6, 7]);
  });
  it('its end: the last day of its last occurrence; a number of times turned into it; « rien » stretched', () => {
    expect(daysInHours(hoursCase({ weekdays: [1], duration: threeDays, count: 2 }), '2026-11-02').rule).toMatchObject({ count: null, until: '2026-11-11' });
    expect(daysInHours(hoursCase({ weekdays: [1], duration: threeDays, until: '2026-11-20' }), '2026-11-02').rule?.until).toBe('2026-11-18');
    expect(daysInHours(hoursCase({ weekdays: [1], duration: threeDays, exceptions: skippedExceptions(['2026-11-09']) }), '2026-11-02').rule?.exceptions).toEqual(skippedExceptions(['2026-11-09', '2026-11-10', '2026-11-11']));
  });
  it('a rule that cannot be written so is kept as it is', () => {
    const monthly = hoursCase({ frequency: 'MONTHLY', monthDay: 15, duration: threeDays });
    expect(daysInHours(monthly, '2026-11-15')).toBe(monthly);
    expect(hoursOverDaysKept(monthly)).toBe(true);
    const fortnight = hoursCase({ weekdays: [6], interval: 2, duration: threeDays });
    expect(daysInHours(fortnight, '2026-11-07')).toBe(fortnight);
    const overlapping = hoursCase({ weekdays: [1, 2], duration: threeDays });
    expect(daysInHours(overlapping, '2026-11-02')).toBe(overlapping);
  });
});

describe('review: first week, end of the period, a change of one day', () => {
  it('the days extended start at its first occurrence (a period starting on a Wednesday)', () => {
    const before = schedule([hoursCase({ weekdays: [1], duration: threeDays })], { startDate: '2026-11-04' });
    const read = daysInHours(hoursCase({ weekdays: [1], duration: threeDays }), '2026-11-04');
    expect(read.start).toBe('2026-11-09');
    const after = schedule([read], { startDate: '2026-11-04' });
    expect(plannedSlots([after], '2026-11-04', '2026-11-30')).toEqual(plannedSlots([before], '2026-11-04', '2026-11-30'));
  });
  it('no piece after the end of the schedule', () => {
    const night = schedule([hoursCase({ weekdays: [1] }, [{ start: '22:00', end: '06:00', days: 1 }])], { endDate: '2026-11-09' });
    expect(plannedSlots([night], '2026-11-09', '2026-11-10').map((slot) => `${slot.date} ${slot.start}`)).toEqual(['2026-11-09 22:00']);
  });
  it('a slot of a day changed alone keeps the hours over several days of that day whole', () => {
    const night = schedule([hoursCase({ frequency: 'DAILY', interval: 3 }, [{ start: '22:00', end: '06:00', days: 1 }, { start: '12:00', end: '13:00' }])]);
    const changed = changedScheduleSlot(night, { date: '2026-11-02', start: '12:00', end: '13:00', allDay: false }, { date: '2026-11-02', start: '14:00', end: '15:00', allDay: false }, 'THIS');
    expect(plannedSlots([{ ...night, ...changed }], '2026-11-02', '2026-11-03').map((slot) => `${slot.date} ${slot.start}-${slot.end}`)).toEqual([
      '2026-11-02 14:00-15:00',
      '2026-11-02 22:00-24:00',
      '2026-11-03 00:00-06:00',
    ]);
  });
});

describe('nextRange: hours « Ajouter des horaires » proposes', () => {
  it('first, the morning; after it, the afternoon; after the afternoon, up to 23:59', () => {
    expect([nextRange([]), nextRange([{ start: '09:00', end: '12:30' }]), nextRange([{ start: '14:00', end: '18:00' }])]).toEqual([
      { start: '09:00', end: '12:30' },
      { start: '14:00', end: '18:00' },
      { start: '18:00', end: '23:59' },
    ]);
  });
  it('after hours ending the next day: from their end, up to 4 hours, before the next range, without overlap', () => {
    expect(nextRange([{ start: '20:00', end: '14:00', days: 1 }])).toEqual({ start: '14:00', end: '18:00' });
    expect(nextRange([{ start: '16:00', end: '18:00' }, { start: '20:00', end: '15:00', days: 1 }])).toEqual({ start: '15:00', end: '16:00' });
    // Its end inside another range of the first day: after that range.
    expect(nextRange([{ start: '10:00', end: '18:00' }, { start: '20:00', end: '12:00', days: 1 }])).toEqual({ start: '18:00', end: '20:00' });
  });
});
