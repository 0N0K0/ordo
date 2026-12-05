import { exceptionOverlapError } from '../../src/dates/rule-exceptions';
import { describe, expect, it } from 'vitest';
import {
  changedWholeDaysPeriod,
  isWholeDaysPeriod,
  moreRuleOverlaps,
  type TimeRange,
  hoursSlotsOn,
  changedScheduleSlot,
  countedSchedules,
  fromLegacySchedule,
  plannedSlots,
  readScheduleCases,
  prunedScheduleExceptions,
  readScheduleExceptions,
  scheduleException,
  scheduleFollowingOffered,
  slotOnceChanged,
  movedScheduleSeries,
  withScheduleDay,
  scheduleCasesSchema,
  scheduleRuns,
  scheduleTypeContextError,
  SPLIT_CASES_REFUSAL,
  slotMinutes,
  withinSlots,
  workScheduleSchema,
  type ScheduleSlotTime,
  type WorkScheduleRule,
} from '../../src/calendar/work-schedules';
import { addDays } from '../../src/dates/days';
import { ownHours, schedule, scheduleCase } from './schedules';

/**
 * Days with a slot of a schedule between two dates.
 * @param {WorkScheduleRule} rule Schedule.
 * @param {string} from First day.
 * @param {string} to Last day.
 * @returns {string[]} Days, each once.
 */
const slotDays = (rule: WorkScheduleRule, from: string, to: string): string[] => [...new Set(plannedSlots([rule], from, to).map((slot) => slot.date))];

const MONDAY_CASE = scheduleCase({ weekdays: [1] });
const slot = (date: string, start = '09:00', end = '12:00') => ({ date, start, end, allDay: false });

describe('workScheduleSchema', () => {
  const input = { label: 'Travail', startDate: '2026-11-02', endDate: null, cases: [MONDAY_CASE], exceptions: [] };

  it('1 to 20 cases', () => {
    expect(workScheduleSchema.safeParse({ ...input, cases: [] }).error?.issues[0].message).toBe('Ajoutez au moins un cas.');
    expect(workScheduleSchema.safeParse({ ...input, cases: Array(20).fill(MONDAY_CASE) }).success).toBe(true);
    expect(workScheduleSchema.safeParse({ ...input, cases: Array(21).fill(MONDAY_CASE) }).error?.issues[0].message).toBe('20 cas au plus.');
  });

  it('an exception has 20 cases at most too', () => {
    const exception = { date: '2026-11-10', to: '2026-11-12', kind: 'MOVED' as const, cases: Array(21).fill(MONDAY_CASE) };
    expect(workScheduleSchema.safeParse({ ...input, exceptions: [exception] }).error?.issues[0].message).toBe('20 cas au plus.');
  });

  it('a weekly case needs a weekday', () => {
    expect(workScheduleSchema.safeParse({ ...input, cases: [scheduleCase({})] }).error?.issues[0].message).toBe('Choisissez au moins un jour.');
  });

  it('hours: some ranges unless the whole day, none overlapping, each ending after it starts', () => {
    const times = (value: object) => workScheduleSchema.safeParse({ ...input, cases: [{ ...MONDAY_CASE, times: value }] }).error?.issues[0].message;
    expect(times({ allDay: false, ranges: [] })).toBe('Ajoutez des horaires, ou « Journée entière ».');
    expect(times({ allDay: false, ranges: [{ start: '09:00', end: '12:00' }, { start: '11:00', end: '13:00' }] })).toBe('Des horaires se chevauchent.');
    expect(times({ allDay: false, ranges: [{ start: '12:00', end: '09:00' }] })).toBe('La fin doit suivre le début.');
    expect(times({ allDay: true, ranges: [] })).toBeUndefined();
  });

  it('hours: a night overlapping the hours of the day after it runs into', () => {
    const times = (fields: Parameters<typeof scheduleCase>[0], ranges: TimeRange[]) => workScheduleSchema.safeParse({ ...input, cases: [scheduleCase(fields, { times: { allDay: false, ranges } })] }).error?.issues[0].message;
    const night = { start: '22:00', end: '06:00', days: 1 };
    // Every day: Monday's night runs into Tuesday's morning.
    expect(times({ frequency: 'DAILY' }, [night, { start: '05:00', end: '07:00' }])).toBe('Des horaires se chevauchent.');
    expect(times({ frequency: 'DAILY' }, [night, { start: '06:00', end: '07:00' }])).toBeUndefined();
    // Their own days: the night of Monday, the morning of Wednesday only.
    expect(times({ frequency: 'DAILY' }, [{ ...night, onWeekdays: [1] }, { start: '05:00', end: '07:00', onWeekdays: [3] }])).toBeUndefined();
    expect(times({ frequency: 'DAILY' }, [{ ...night, onWeekdays: [7] }, { start: '05:00', end: '07:00', onWeekdays: [1] }])).toBe('Des horaires se chevauchent.');
    // Mondays only: the night runs into a Tuesday without hours.
    expect(times({ weekdays: [1] }, [night, { start: '05:00', end: '07:00' }])).toBeUndefined();
    // Sunday and Monday, every two weeks: Sunday's night does not run into a Monday of the case.
    expect(times({ weekdays: [1, 7], interval: 2 }, [{ ...night, onWeekdays: [7] }, { start: '05:00', end: '07:00', onWeekdays: [1] }])).toBeUndefined();
    expect(times({ weekdays: [1, 7] }, [{ ...night, onWeekdays: [7] }, { start: '05:00', end: '07:00', onWeekdays: [1] }])).toBe('Des horaires se chevauchent.');
    // Even weeks: the Monday after an even Sunday is in an odd week.
    expect(times({ weekdays: [1, 7], weekParity: 'EVEN' }, [{ ...night, onWeekdays: [7] }, { start: '05:00', end: '07:00', onWeekdays: [1] }])).toBeUndefined();
  });

  it('the end of the period follows its start', () => {
    expect(workScheduleSchema.safeParse({ ...input, endDate: '2026-11-01' }).error?.issues[0].message).toBe('La fin doit suivre le début.');
  });
});

describe('whole days period', () => {
  const holidays = schedule([scheduleCase({ frequency: 'DAILY' }, { times: { allDay: true, ranges: [] } })], { startDate: '2026-12-19', endDate: '2027-01-03', ephemeris: true });

  it('is a period of whole days, every day from its first to its last one', () => {
    expect(isWholeDaysPeriod(holidays)).toBe(true);
    expect(isWholeDaysPeriod({ ...holidays, endDate: null })).toBe(false);
    expect(isWholeDaysPeriod(schedule([MONDAY_CASE], { endDate: '2027-01-03' }))).toBe(false);
    // Its exceptions shown day by day.
    expect(isWholeDaysPeriod({ ...holidays, exceptions: [{ date: '2026-12-25', kind: 'NONE', cases: [] }] })).toBe(false);
  });

  it('moved as a whole when its length stays, else its first or last day changed', () => {
    expect(changedWholeDaysPeriod(holidays, '2026-12-21', '2027-01-05')).toMatchObject({ startDate: '2026-12-21', endDate: '2027-01-05' });
    expect(changedWholeDaysPeriod(holidays, '2026-12-19', '2027-01-04')).toMatchObject({ startDate: '2026-12-19', endDate: '2027-01-04' });
    expect(changedWholeDaysPeriod(holidays, '2026-12-20', '2027-01-03')).toMatchObject({ startDate: '2026-12-20', endDate: '2027-01-03' });
    expect(() => changedWholeDaysPeriod(holidays, '2027-01-04', '2027-01-03')).toThrow();
    // A case with a « Début » of its own: from the new first day.
    const started = { ...holidays, cases: [{ ...holidays.cases[0], start: '2026-12-19' }] };
    const longer = { ...started, ...changedWholeDaysPeriod(started, '2026-12-17', '2027-01-03') };
    expect(plannedSlots([longer], '2026-12-17', '2026-12-20').map((item) => item.date)).toEqual(['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
  });
});

describe('moreRuleOverlaps', () => {
  const monday = scheduleCase({ weekdays: [1] });
  it('counts the hours of two cases overlapping on a day of the rule, however far', () => {
    // 09:00–12:00 every Monday; 11:00–13:00 every year on 7 June 2027 (a Monday).
    const yearly = scheduleCase({ frequency: 'YEARLY', monthDay: 7, month: 6 }, { start: '2027-06-07', times: { allDay: false, ranges: [{ start: '11:00', end: '13:00' }] } });
    expect(moreRuleOverlaps(null, schedule([monday]))).toBe(false);
    expect(moreRuleOverlaps(null, schedule([monday, yearly]))).toBe(true);
    // Those it had stay, over a longer period too: none added.
    expect(moreRuleOverlaps(schedule([monday, yearly]), schedule([monday, yearly], { label: 'Autre' }))).toBe(false);
    const both = scheduleCase({ weekdays: [1] }, { times: { allDay: false, ranges: [{ start: '10:00', end: '11:00' }] } });
    expect(moreRuleOverlaps(schedule([monday, both], { endDate: '2027-11-01' }), schedule([monday, both], { endDate: null }))).toBe(false);
    expect(moreRuleOverlaps(schedule([monday, both], { endDate: '2027-11-01' }), schedule([monday, both, yearly], { endDate: null }))).toBe(true);
  });

  it('counts a night of a case running into the hours of another the day after', () => {
    const sunday = scheduleCase({ weekdays: [7] }, { times: { allDay: false, ranges: [{ start: '22:00', end: '06:00', days: 1 }] } });
    const early = scheduleCase({ weekdays: [1] }, { times: { allDay: false, ranges: [{ start: '05:00', end: '07:00' }] } });
    expect(moreRuleOverlaps(null, schedule([sunday, early]))).toBe(true);
  });
});

describe('plannedSlots', () => {
  it('the slots of the cases on their days, by date and start, within the period', () => {
    const rule = schedule([MONDAY_CASE, scheduleCase({ weekdays: [1, 2] }, { times: { allDay: false, ranges: [{ start: '07:00', end: '08:00' }] } })], { endDate: '2026-11-09' });
    expect(plannedSlots([rule], '2026-10-26', '2026-11-20').map((item) => `${item.date} ${item.start}`)).toEqual([
      '2026-11-02 07:00',
      '2026-11-02 09:00',
      '2026-11-03 07:00',
      '2026-11-09 07:00',
      '2026-11-09 09:00',
    ]);
  });

  it('a whole day gives 00:00–24:00', () => {
    expect(plannedSlots([schedule([scheduleCase({ weekdays: [1] }, { times: { allDay: true, ranges: [] } })])], '2026-11-02', '2026-11-02')).toEqual([
      { date: '2026-11-02', start: '00:00', end: '24:00', allDay: true, scheduleId: 's' },
    ]);
  });

  it('an exception replaces the general cases on its days; without cases it is a pause', () => {
    const rule = schedule([scheduleCase({ frequency: 'DAILY' })], {
      exceptions: [
        { date: '2026-11-03', to: '2026-11-04', kind: 'NONE' as const, reason: 'Congés', cases: [] },
        { date: '2026-11-05', kind: 'MOVED' as const, cases: [scheduleCase({ frequency: 'DAILY' }, { times: { allDay: false, ranges: [{ start: '14:00', end: '15:00' }] } })] },
      ],
    });
    expect(plannedSlots([rule], '2026-11-02', '2026-11-06').map((item) => `${item.date} ${item.start}`)).toEqual(['2026-11-02 09:00', '2026-11-05 14:00', '2026-11-06 09:00']);
  });

  it('of overlapping exceptions, the one started last applies; on the same day, the shorter', () => {
    const own = (start: string) => [scheduleCase({ frequency: 'DAILY' }, { times: { allDay: false, ranges: [{ start, end: '23:00' }] } })];
    const rule = schedule([], {
      exceptions: [
        { date: '2026-11-02', to: '2026-11-30', kind: 'MOVED' as const, cases: own('10:00') },
        { date: '2026-11-10', to: '2026-11-20', kind: 'MOVED' as const, cases: own('11:00') },
        { date: '2026-11-10', kind: 'MOVED' as const, cases: own('12:00') },
      ],
    });
    expect(plannedSlots([rule], '2026-11-09', '2026-11-11').map((item) => item.start)).toEqual(['10:00', '12:00', '11:00']);
  });

  it('a case with a « Début » and an end applies from one to the other, its rhythm counted from its « Début »', () => {
    const rule = schedule([scheduleCase({ frequency: 'DAILY', interval: 2, until: '2026-11-09' }, { start: '2026-11-05' })]);
    expect(slotDays(rule, '2026-11-01', '2026-11-30')).toEqual(['2026-11-05', '2026-11-07', '2026-11-09']);
  });

  it('an occurrence lasting several days covers all of them, started before the range too', () => {
    const rule = schedule([scheduleCase({ weekdays: [1], duration: { unit: 'DAYS', count: 3, day: null, month: null, week: null } })]);
    expect(slotDays(rule, '2026-11-03', '2026-11-10')).toEqual(['2026-11-03', '2026-11-04', '2026-11-09', '2026-11-10']);
  });

  it('cases out of any schedule count their rhythm from 2000-01-03 (a Monday)', () => {
    expect(hoursSlotsOn(ownHours([scheduleCase({ weekdays: [1], interval: 2 })]), '2026-11-02').length + hoursSlotsOn(ownHours([scheduleCase({ weekdays: [1], interval: 2 })]), '2026-11-09').length).toBe(1);
  });
});

describe('planned time', () => {
  it('slotMinutes leaves out whole days', () => {
    expect(slotMinutes([slot('2026-11-02'), { ...slot('2026-11-02', '14:00', '15:30') }, { date: '2026-11-03', start: '00:00', end: '24:00', allDay: true }])).toBe(270);
  });

  it('withinSlots: a range of the day within one slot', () => {
    const slots = [{ ...slot('2026-11-02'), scheduleId: 's' }];
    expect(withinSlots(slots, '2026-11-02', '09:00', '12:00')).toBe(true);
    expect(withinSlots(slots, '2026-11-02', '11:00', '12:30')).toBe(false);
    expect(withinSlots(slots, '2026-11-03', '09:00', '10:00')).toBe(false);
  });

  it('scheduleRuns: the first day of each run of consecutive days, and its first start', () => {
    const rule = schedule([scheduleCase({ weekdays: [1, 2, 4] })]);
    expect(scheduleRuns(rule, '2026-11-03', '2026-11-12')).toEqual([
      { day: '2026-11-05', start: '09:00' },
      { day: '2026-11-09', start: '09:00' },
      { day: '2026-11-12', start: '09:00' },
    ]);
  });
});

describe('stored schedules', () => {
  it('invalid stored cases are left out', () => {
    expect(readScheduleCases([MONDAY_CASE, { rule: 'nope' }], '2026-11-02')).toHaveLength(1);
    expect(readScheduleCases('nope', '2026-11-02')).toEqual([]);
  });

  it('a case of the former form (every n weeks from the period) keeps its days', () => {
    const [converted] = readScheduleCases([{ pattern: 'WEEKLY', weekdays: [1], every: 2, ranges: [{ start: '09:00', end: '12:00' }] }], '2026-11-04');
    expect(slotDays(schedule([converted], { startDate: '2026-11-04' }), '2026-11-01', '2026-11-30')).toEqual(['2026-11-16', '2026-11-30']);
  });

  it('the former format: weekdays with the same hours make one case, pauses become exceptions without cases', () => {
    const legacy = fromLegacySchedule({
      startDate: '2026-11-02',
      intervalWeeks: 1,
      slots: [
        { weekday: 1, start: '09:00', end: '12:00' },
        { weekday: 3, start: '09:00', end: '12:00' },
        { weekday: 5, start: '14:00', end: '18:00' },
      ],
      pauses: [{ from: '2026-11-10', to: '2026-11-12' }],
    });
    expect(legacy.cases.map((item) => item.rule?.weekdays)).toEqual([[1, 3], [5]]);
    expect(legacy.exceptions).toEqual([{ date: '2026-11-10', to: '2026-11-12', kind: 'NONE' as const, cases: [] }]);
  });
});

describe('changedScheduleSlot', () => {
  const rule = schedule([scheduleCase({ weekdays: [1, 3] })]);

  describe('an occurrence over several days, changed as one', () => {
    /** Every Friday 20:00 to Sunday 14:00. */
    const weekend = schedule([scheduleCase({ weekdays: [5] }, { times: { allDay: false, ranges: [{ start: '20:00', end: '14:00', days: 2 }] } })]);
    const friday = { date: '2026-11-06', start: '20:00', end: '14:00', days: 2, allDay: false };
    const pieces = (result: WorkScheduleRule, from: string, to: string) => plannedSlots([result], from, to).map((item) => `${item.date} ${item.start}–${item.end}`);

    it('THIS: moved a day later with its length, the others as they are', () => {
      const result = { ...weekend, ...changedScheduleSlot(weekend, friday, { ...friday, date: '2026-11-07' }, 'THIS') };
      expect(pieces(result, '2026-11-06', '2026-11-10')).toEqual(['2026-11-07 20:00–24:00', '2026-11-08 00:00–24:00', '2026-11-09 00:00–14:00']);
      expect(pieces(result, '2026-11-13', '2026-11-13')).toEqual(['2026-11-13 20:00–24:00']);
    });

    it('ALL: every occurrence starts on Saturday, its length kept', () => {
      const result = { ...weekend, ...changedScheduleSlot(weekend, friday, { ...friday, date: '2026-11-07' }, 'ALL') };
      expect(pieces(result, '2026-11-13', '2026-11-16')).toEqual(['2026-11-14 20:00–24:00', '2026-11-15 00:00–24:00', '2026-11-16 00:00–14:00']);
    });

    it('stretched: its end one day later (Monday 14:00)', () => {
      const result = { ...weekend, ...changedScheduleSlot(weekend, friday, { ...friday, days: 3 }, 'THIS') };
      expect(pieces(result, '2026-11-06', '2026-11-10')).toEqual(['2026-11-06 20:00–24:00', '2026-11-07 00:00–24:00', '2026-11-08 00:00–24:00', '2026-11-09 00:00–14:00']);
    });

    it('a whole-day occurrence of three days: its later days point to its first one, moved as one', () => {
      const holidays = schedule([scheduleCase({ weekdays: [1], duration: { unit: 'DAYS', count: 3, day: null, month: null, week: null } }, { times: { allDay: true, ranges: [] } })]);
      expect(plannedSlots([holidays], '2026-11-02', '2026-11-04').map((item) => [item.date, item.occurrenceStart])).toEqual([
        ['2026-11-02', undefined],
        ['2026-11-03', '2026-11-02'],
        ['2026-11-04', '2026-11-02'],
      ]);
      const day = { date: '2026-11-09', start: '00:00', end: '24:00', allDay: true };
      const result = { ...holidays, ...changedScheduleSlot(holidays, day, { ...day, date: '2026-11-10' }, 'THIS') };
      expect(plannedSlots([result], '2026-11-09', '2026-11-13').map((item) => item.date)).toEqual(['2026-11-10', '2026-11-11', '2026-11-12']);
    });
  });

  it('THIS: an exception of the day with its other slots, and one of the day it goes to', () => {
    const changed = changedScheduleSlot(rule, slot('2026-11-09'), slot('2026-11-10', '10:00', '11:00'), 'THIS');
    expect(changed.cases).toEqual(rule.cases);
    const result = { ...rule, ...changed };
    expect(plannedSlots([result], '2026-11-09', '2026-11-11').map((item) => `${item.date} ${item.start}`)).toEqual(['2026-11-10 10:00', '2026-11-11 09:00']);
  });

  it('THIS deleted: the day loses that slot only', () => {
    const result = { ...rule, ...changedScheduleSlot(rule, slot('2026-11-09'), null, 'THIS') };
    expect(slotDays(result, '2026-11-02', '2026-11-16')).toEqual(['2026-11-02', '2026-11-04', '2026-11-11', '2026-11-16']);
  });

  it('FOLLOWING: the case stops the day before, a new one follows with the change; its other weekdays stay', () => {
    const changed = changedScheduleSlot(rule, slot('2026-11-09'), slot('2026-11-09', '13:00', '14:00'), 'FOLLOWING');
    expect(changed.cases.map((item) => [item.start, item.rule?.until, item.rule?.weekdays, item.times.ranges[0].start])).toEqual([
      [null, '2026-11-08', [1, 3], '09:00'],
      ['2026-11-11', null, [3], '09:00'],
      ['2026-11-09', null, [1, 3], '13:00'],
    ]);
  });

  it('FOLLOWING on the first day of the case does not split it', () => {
    const changed = changedScheduleSlot(rule, slot('2026-11-02'), slot('2026-11-02', '13:00', '14:00'), 'FOLLOWING');
    expect(changed.cases.some((item) => item.rule?.until)).toBe(false);
  });

  it('ALL moved to another weekday: the rhythm follows the day', () => {
    const changed = changedScheduleSlot(schedule([MONDAY_CASE]), slot('2026-11-09'), slot('2026-11-10'), 'ALL');
    expect(changed.cases[0].rule?.weekdays).toEqual([2]);
  });

  it('ALL, even weeks, moved into the next week: parity swapped, the same days follow', () => {
    const even = schedule([scheduleCase({ weekdays: [1], weekParity: 'EVEN' })]);
    const changed = changedScheduleSlot(even, slot('2026-11-09'), slot('2026-11-17'), 'ALL');
    expect(changed.cases[0].rule).toMatchObject({ weekdays: [2], weekParity: 'ODD' });
    // Even Mondays 11-09, 11-23, 12-07 become 11-17, 12-01, 12-15: no odd Tuesday before the first one moved (11-03).
    expect(slotDays({ ...even, ...changed }, '2026-11-02', '2026-12-15')).toEqual(['2026-11-17', '2026-12-01', '2026-12-15']);
  });

  it('ALL, every 2 weeks, moved into the next week: its weeks counted from the moved day', () => {
    const everyTwo = schedule([scheduleCase({ weekdays: [1], interval: 2 })]);
    const changed = changedScheduleSlot(everyTwo, slot('2026-11-16'), slot('2026-11-24'), 'ALL');
    expect(slotDays({ ...everyTwo, ...changed }, '2026-11-02', '2026-12-31')).toEqual(['2026-11-10', '2026-11-24', '2026-12-08', '2026-12-22']);
  });

  it('a monthly case moved: the new day of the month', () => {
    const monthly = schedule([scheduleCase({ frequency: 'MONTHLY', monthlyMode: 'DAY', monthDay: 15 })]);
    const changed = changedScheduleSlot(monthly, slot('2026-11-15'), slot('2026-11-20'), 'ALL');
    expect(slotDays({ ...monthly, ...changed }, '2026-11-01', '2027-01-31')).toEqual(['2026-11-20', '2026-12-20', '2027-01-20']);
  });

  it('refusals in the words of the schedule', () => {
    const ended = schedule([MONDAY_CASE], { endDate: '2026-11-30' });
    expect(() => changedScheduleSlot(ended, slot('2026-11-09'), slot('2026-12-01'), 'THIS')).toThrow('Ce jour est en dehors de la période du créneau.');
    expect(() => changedScheduleSlot({ ...ended, ephemeris: true }, slot('2026-11-09'), slot('2026-12-01'), 'THIS')).toThrow('Ce jour est en dehors de la période de l’éphéméride.');
    expect(() => changedScheduleSlot(ended, slot('2026-11-09'), slot('2026-11-09', '12:00', '09:00'), 'THIS')).toThrow('La fin doit suivre le début.');
    expect(() => changedScheduleSlot(ended, slot('2026-11-10'), null, 'ALL')).toThrow('Horaires introuvables ce jour-là.');
    expect(() => changedScheduleSlot(ended, slot('2026-11-09'), null, 'ALL')).toThrow('Ce sont les derniers horaires du créneau : supprimez le créneau lui-même.');
  });

  it('a change giving more than 20 cases is refused when saved (« 20 cas au plus. »)', () => {
    const full = schedule(Array.from({ length: 20 }, () => scheduleCase({ weekdays: [1, 3] }, { times: { allDay: false, ranges: [{ start: '09:00', end: '10:00' }, { start: '11:00', end: '12:00' }] } })));
    const changed = changedScheduleSlot(full, slot('2026-11-09', '09:00', '10:00'), slot('2026-11-09', '13:00', '14:00'), 'FOLLOWING');
    expect(changed.cases.length).toBeGreaterThan(20);
    expect(scheduleCasesSchema.safeParse(changed.cases).error?.issues[0].message).toBe('20 cas au plus.');
  });

  describe('éphémérides moved with their period', () => {
    const holiday = { ephemeris: true, endDate: '2026-11-02' };

    it('a single day moves with its whole period, whatever the scope', () => {
      const one = schedule([scheduleCase({ frequency: 'DAILY' }, { times: { allDay: true, ranges: [] } })], holiday);
      const changed = changedScheduleSlot(one, { date: '2026-11-02', start: '00:00', end: '24:00', allDay: true }, { date: '2026-11-05', start: '00:00', end: '24:00', allDay: true }, 'THIS');
      expect([changed.startDate, changed.endDate]).toEqual(['2026-11-05', '2026-11-05']);
    });

    it('ALL, Mon + Fri every 2 weeks, +3 days: two cases, the same days moved, none lost', () => {
      const days = { allDay: true, ranges: [] };
      const period = schedule([scheduleCase({ weekdays: [1, 5], interval: 2 }, { times: days })], { ephemeris: true, endDate: '2026-12-31', exceptions: [{ date: '2026-11-16', kind: 'NONE' as const, cases: [] }] });
      const whole = (date: string) => ({ date, start: '00:00', end: '24:00', allDay: true });
      const changed = changedScheduleSlot(period, whole('2026-11-02'), whole('2026-11-05'), 'ALL');
      expect(changed.cases.map((item) => item.rule?.weekdays)).toEqual([[4], [1]]);
      expect([changed.startDate, changed.endDate, changed.exceptions[0].date]).toEqual(['2026-11-05', '2027-01-03', '2026-11-19']);
      const before = slotDays(period, '2026-11-01', '2026-12-31');
      expect(slotDays({ ...period, ...changed }, '2026-11-01', '2027-01-03')).toEqual(before.map((date) => addDays(date, 3)));
    });

    it('moved whole, cases split beyond 20: refused with its reason, not « 20 cas au plus. » at the save', () => {
      const days = { allDay: true, ranges: [] };
      const whole = (date: string) => ({ date, start: '00:00', end: '24:00', allDay: true });
      // Each Mon + Fri every 2 weeks case, +3 days, becomes two (Thursday the same week, Monday the next).
      const cases = (count: number) => Array.from({ length: count }, () => scheduleCase({ weekdays: [1, 5], interval: 2 }, { times: days }));
      const period = (count: number) => schedule(cases(count), { ephemeris: true, endDate: '2026-12-31' });
      expect(() => changedScheduleSlot(period(11), whole('2026-11-02'), whole('2026-11-05'), 'ALL')).toThrow(SPLIT_CASES_REFUSAL);
      // 10 cases make 20: accepted.
      expect(changedScheduleSlot(period(10), whole('2026-11-02'), whole('2026-11-05'), 'ALL').cases).toHaveLength(20);
      // The same in an exception of the period.
      const exception = { date: '2026-11-09', to: '2026-11-22', kind: 'MOVED' as const, cases: cases(11) };
      expect(() => changedScheduleSlot({ ...period(1), exceptions: [exception] }, whole('2026-11-02'), whole('2026-11-05'), 'ALL')).toThrow(SPLIT_CASES_REFUSAL);
      // Moved by whole weeks, nothing splits: 20 cases stay 20.
      const full = schedule(cases(20), { ephemeris: true, endDate: '2026-12-31' });
      expect(changedScheduleSlot(full, whole('2026-11-02'), whole('2026-11-16'), 'ALL').cases).toHaveLength(20);
    });

    it('several days with THIS: the day stays within the period (créneau rule)', () => {
      const period = schedule([scheduleCase({ frequency: 'DAILY' })], { ephemeris: true, endDate: '2026-11-10' });
      const changed = changedScheduleSlot(period, slot('2026-11-03'), slot('2026-11-04'), 'THIS');
      expect([changed.startDate, changed.endDate]).toEqual(['2026-11-02', '2026-11-10']);
    });
  });
});

describe('scheduleTypeContextError', () => {
  it('only a kind of éphémérides is a context of the budget; only a context is shared', () => {
    expect(scheduleTypeContextError({ ephemeris: false, budgetContext: true, sharedContext: false })?.field).toBe('budgetContext');
    expect(scheduleTypeContextError({ ephemeris: true, budgetContext: false, sharedContext: true })?.field).toBe('sharedContext');
    expect(scheduleTypeContextError({ ephemeris: true, budgetContext: true, sharedContext: true })).toBeNull();
  });
});

describe('countedSchedules', () => {
  // What a page shows without « Afficher les archivés », and what the slot conditions count: neither archived nor of an
  // archived kind, in their own workspace (another workspace's as it says).
  const own = { id: 'own', archived: false, kindArchived: false };
  const archived = { id: 'archived', archived: true, kindArchived: false };
  const ofArchivedKind = { id: 'kind', archived: false, kindArchived: true };
  const both = { id: 'both', archived: true, kindArchived: true };
  const unknown = { id: 'unknown', archived: null, kindArchived: undefined };

  it('keeps a schedule neither archived nor of an archived kind', () => {
    expect(countedSchedules([own]).map(({ id }) => id)).toEqual(['own']);
  });

  it('leaves out an archived schedule, one of an archived kind, and one archived of an archived kind', () => {
    expect(countedSchedules([archived, ofArchivedKind, both])).toEqual([]);
  });

  it('counts a schedule that does not say it (none, or null) as not archived', () => {
    expect(countedSchedules([unknown]).map(({ id }) => id)).toEqual(['unknown']);
  });

  it('keeps the order of the schedules given', () => {
    expect(countedSchedules([unknown, archived, own, ofArchivedKind]).map(({ id }) => id)).toEqual(['unknown', 'own']);
  });
});

describe('exceptions of a schedule, in the common shape', () => {
  it('a day « supprimée » from the calendar and from the list of exceptions is the same exception', () => {
    const rule = schedule([scheduleCase({ frequency: 'DAILY' })]);
    const fromCalendar = changedScheduleSlot(rule, { date: '2026-11-04', start: '09:00', end: '12:00', allDay: false }, null, 'THIS').exceptions;
    expect(fromCalendar).toEqual(withScheduleDay([], '2026-11-04'));
    expect(fromCalendar).toEqual([{ date: '2026-11-04', kind: 'NONE' as const, cases: [] }]);
    expect(slotDays({ ...rule, exceptions: fromCalendar }, '2026-11-02', '2026-11-06')).toEqual(['2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06']);
  });

  it('a day changed alone is « modifiée » with its hours; its last hours gone, « supprimée »', () => {
    const rule = schedule([scheduleCase({ frequency: 'DAILY' }), scheduleCase({ frequency: 'DAILY' }, { times: { allDay: false, ranges: [{ start: '14:00', end: '15:00' }] } })]);
    const morning = { date: '2026-11-04', start: '09:00', end: '12:00', allDay: false };
    const [exception] = changedScheduleSlot(rule, morning, null, 'THIS').exceptions;
    expect([exception.kind, exception.cases.length]).toEqual(['MOVED', 1]);
    const afternoon = { ...morning, start: '14:00', end: '15:00' };
    expect(changedScheduleSlot({ ...rule, exceptions: [exception] }, afternoon, null, 'THIS').exceptions).toEqual([{ date: '2026-11-04', kind: 'NONE' as const, cases: [] }]);
  });

  it('occurrences wholly « supprimées » take no place in a number of times', () => {
    const rule = schedule([scheduleCase({ frequency: 'DAILY', count: 3 })], { exceptions: [scheduleException({ date: '2026-11-03' })] });
    expect(slotDays(rule, '2026-11-01', '2026-11-10')).toEqual(['2026-11-02', '2026-11-04', '2026-11-05']);
  });

  it('an occurrence the number of times lengthens to is changed from the calendar like any other', () => {
    const rule = schedule([scheduleCase({ frequency: 'DAILY', count: 5 })], { exceptions: [scheduleException({ date: '2026-11-03' })] });
    const slot = (date: string, start = '09:00') => ({ date, start, end: start === '09:00' ? '12:00' : '13:00', allDay: false });
    expect(slotDays(rule, '2026-11-01', '2026-11-12')).toEqual(['2026-11-02', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07']);
    expect(scheduleFollowingOffered(rule, slot('2026-11-06'))).toBe(true);
    const all = changedScheduleSlot(rule, slot('2026-11-07'), slot('2026-11-07', '10:00'), 'ALL');
    expect(all.cases.every((item) => !item.rule?.exceptions.length)).toBe(true);
    // Cut at the 5th: the days before kept, those after at 10:00, none lost nor twice.
    const following = changedScheduleSlot(rule, slot('2026-11-05'), slot('2026-11-05', '10:00'), 'FOLLOWING');
    expect(following.cases.every((item) => !item.rule?.exceptions.length)).toBe(true);
    expect(plannedSlots([{ ...rule, ...following }], '2026-11-01', '2026-11-12').map((item) => `${item.date} ${item.start}`)).toEqual([
      '2026-11-02 09:00',
      '2026-11-04 09:00',
      '2026-11-05 10:00',
      '2026-11-06 10:00',
      '2026-11-07 10:00',
    ]);
  });

  it('drops a day « supprimée » without slot left, keeps periods and reasons', () => {
    const rule = schedule([scheduleCase({ weekdays: [1] })], {
      exceptions: [scheduleException({ date: '2026-11-04' }), scheduleException({ date: '2026-11-09' }), scheduleException({ date: '2026-11-11', reason: 'Férié' }), scheduleException({ date: '2026-11-12', to: '2026-11-13' })],
    });
    expect(prunedScheduleExceptions(rule).map((item) => item.date)).toEqual(['2026-11-09', '2026-11-11', '2026-11-12']);
    // A number of times lengthened by a day deleted: each day is checked alone, both kept.
    const counted = schedule([scheduleCase({ frequency: 'DAILY', count: 3 })], { exceptions: [scheduleException({ date: '2026-11-03' }), scheduleException({ date: '2026-11-05' })] });
    expect(slotDays(counted, '2026-11-01', '2026-11-10')).toEqual(['2026-11-02', '2026-11-04', '2026-11-06']);
    expect(prunedScheduleExceptions(counted).map((item) => item.date)).toEqual(['2026-11-03', '2026-11-05']);
    // A period of one day is written as that day.
    expect(prunedScheduleExceptions(schedule([scheduleCase({ weekdays: [1] })], { exceptions: [{ date: '2026-11-09', to: '2026-11-09', kind: 'NONE', reason: 'x', cases: [] }] }))).toEqual([
      { date: '2026-11-09', kind: 'NONE', reason: 'x', cases: [] },
    ]);
    // Hours over the night: two days deleted in a row both kept.
    const night = schedule([scheduleCase({ frequency: 'DAILY' }, { times: { allDay: false, ranges: [{ start: '22:00', end: '02:00', days: 1 }] } })], {
      exceptions: [scheduleException({ date: '2026-11-04' }), scheduleException({ date: '2026-11-05' })],
    });
    expect(prunedScheduleExceptions(night).map((item) => item.date)).toEqual(['2026-11-04', '2026-11-05']);
  });

  it('a day « modifiée » within a period « supprimée » takes place: no place lost in the number of times', () => {
    const own = scheduleCase({ frequency: 'DAILY', count: 1 }, { times: { allDay: false, ranges: [{ start: '14:00', end: '15:00' }] } });
    const rule = schedule([scheduleCase({ frequency: 'DAILY' })], {
      exceptions: [scheduleException({ date: '2026-11-01', to: '2026-11-30', reason: 'Congés' }), scheduleException({ date: '2026-11-10', cases: [own] })],
    });
    expect(plannedSlots([rule], '2026-11-01', '2026-11-30').map((item) => `${item.date} ${item.start}`)).toEqual(['2026-11-10 14:00']);
  });

  it('refuses two exceptions on the same days', () => {
    const taken = (day: string) => `Le ${day} a déjà une exception : changez-la ou choisissez d’autres jours.`;
    expect(exceptionOverlapError([{ date: '2026-11-03' }, { date: '2026-11-04', to: '2026-11-05' }])).toBeNull();
    expect(exceptionOverlapError([{ date: '2026-11-03' }, { date: '2026-11-03', to: '2026-11-05' }])).toEqual({ index: 1, message: taken('3 nov. 2026') });
    expect(exceptionOverlapError([{ date: '2026-11-03', to: '2026-11-05' }, { date: '2026-11-04' }])).toEqual({ index: 1, message: taken('4 nov. 2026') });
    const base = { label: 'Travail', startDate: '2026-11-02', endDate: null, cases: [scheduleCase({ weekdays: [1] })] };
    const parsed = workScheduleSchema.safeParse({ ...base, exceptions: [{ date: '2026-11-03', kind: 'NONE' }, { date: '2026-11-03', kind: 'NONE', reason: 'Congés' }] });
    expect(parsed.error?.issues.map((issue) => [issue.path.join('.'), issue.message])).toEqual([['exceptions.1.date', taken('3 nov. 2026')]]);
  });

  it('reads the common shape only, one by one, in order of their day (a « modifiée » without readable hours: « supprimée »)', () => {
    expect(
      readScheduleExceptions([
        { date: '2026-11-10', to: '2026-11-12', kind: 'NONE' as const, reason: 'Congés' },
        { from: '2026-11-01', to: '2026-11-02', label: '', cases: [] },
        { date: '2026-11-05', kind: 'MOVED' as const, cases: [] },
        { date: '2026-11-03', kind: 'NONE' as const },
        { date: '2026-11-20', to: '2026-11-20', kind: 'NONE' as const },
      ]),
    ).toEqual([
      { date: '2026-11-03', kind: 'NONE' as const, cases: [] },
      // Hours of its own unreadable: no slot.
      { date: '2026-11-05', kind: 'NONE', cases: [] },
      { date: '2026-11-10', to: '2026-11-12', kind: 'NONE' as const, reason: 'Congés', cases: [] },
      // A period of one day: that day.
      { date: '2026-11-20', kind: 'NONE', cases: [] },
    ]);
  });

  it('refuses an occurrence « modifiée » without hours and one « supprimée » with some', () => {
    const base = { label: 'Travail', startDate: '2026-11-02', endDate: null, cases: [scheduleCase({ weekdays: [1] })] };
    expect(workScheduleSchema.safeParse({ ...base, exceptions: [{ date: '2026-11-03', kind: 'MOVED' as const, cases: [] }] }).success).toBe(false);
    expect(workScheduleSchema.safeParse({ ...base, exceptions: [{ date: '2026-11-03', kind: 'NONE' as const, cases: [scheduleCase({ weekdays: [1] })] }] }).success).toBe(false);
  });
});

describe('days « supprimée » a number of times leaves out', () => {
  it('follow the exception each day follows: the one started last, then the shorter', () => {
    const counted = scheduleCase({ frequency: 'DAILY', count: 4 });
    const own = scheduleCase({ frequency: 'DAILY' }, { times: { allDay: false, ranges: [{ start: '14:00', end: '15:00' }] } });
    // A period « supprimée » from the 3rd to the 6th, a day « modifiée » the 4th within it, a day « supprimée » the 5th.
    const rule = schedule([counted], {
      exceptions: [scheduleException({ date: '2026-11-03', to: '2026-11-06', reason: 'Congés' }), scheduleException({ date: '2026-11-04', cases: [own] }), scheduleException({ date: '2026-11-05' })],
    });
    // The 4th « modifiée » takes place (its own hours) and takes one of the 4 times; the 3rd, 5th, 6th take none: 2, 4, then 7, 8.
    expect(plannedSlots([rule], '2026-11-01', '2026-11-12').map((item) => `${item.date} ${item.start}`)).toEqual(['2026-11-02 09:00', '2026-11-04 14:00', '2026-11-07 09:00', '2026-11-08 09:00']);
  });
});

describe('an occurrence moved to another day', () => {
  const slot = (date: string, start = '09:00') => ({ date, start, end: start === '09:00' ? '12:00' : '13:00', allDay: false });
  const daily = schedule([scheduleCase({ frequency: 'DAILY', count: 3 })]);
  const shown = (rule: WorkScheduleRule) => plannedSlots([rule], '2026-11-01', '2026-11-12').map((item) => `${item.date} ${item.start}`);

  it('is one occurrence « modifiée » held by its own day: it keeps its place in the number of times', () => {
    const moved = changedScheduleSlot(daily, slot('2026-11-03'), slot('2026-11-05', '10:00'), 'THIS');
    expect(moved.exceptions).toEqual([{ date: '2026-11-03', kind: 'MOVED', startDate: '2026-11-05', cases: [expect.objectContaining({ start: null })] }]);
    expect(shown({ ...daily, ...moved })).toEqual(['2026-11-02 09:00', '2026-11-04 09:00', '2026-11-05 10:00']);
  });

  it('refuses to move another slot onto a day whose own occurrence is moved away: it would be lost', () => {
    const two = schedule([scheduleCase({ frequency: 'DAILY' }), scheduleCase({ frequency: 'DAILY' }, { times: { allDay: false, ranges: [{ start: '14:00', end: '15:00' }] } })]);
    const fifth = { ...two, ...changedScheduleSlot(two, slot('2026-11-05'), slot('2026-11-12'), 'THIS') };
    const away = { ...fifth, ...changedScheduleSlot(fifth, { date: '2026-11-05', start: '14:00', end: '15:00', allDay: false }, { date: '2026-11-12', start: '14:00', end: '15:00', allDay: false }, 'THIS') };
    // Its last slot moved too: the 5th has its occurrence moved to the 12th.
    expect(away.exceptions.find((item) => item.date === '2026-11-05')?.startDate).toBe('2026-11-12');
    // The 3rd keeps its other slot: moving one onto the 5th would write over its exception.
    expect(() => changedScheduleSlot(away, slot('2026-11-03'), slot('2026-11-05'), 'THIS')).toThrow('Le 5 nov. 2026 a son horaire déplacé au jeu. 12 nov. : rétablissez-le d’abord pour y déplacer un horaire d’un jour qui en garde d’autres.');
  });

  it('an occurrence moved onto a day is told apart from its own slot with the same hours', () => {
    const moved = { ...daily, ...changedScheduleSlot(daily, slot('2026-11-03'), slot('2026-11-04'), 'THIS') };
    expect(plannedSlots([moved], '2026-11-04', '2026-11-04').map((item) => item.movedFrom ?? null)).toEqual([null, '2026-11-03']);
    // The own slot of the 4th changed alone: the one moved there stays.
    const own = { ...moved, ...changedScheduleSlot(moved, slot('2026-11-04'), slot('2026-11-04', '10:00'), 'THIS') };
    expect(plannedSlots([own], '2026-11-04', '2026-11-04').map((item) => `${item.start} ${item.movedFrom ?? ''}`)).toEqual(['09:00 2026-11-03', '10:00 ']);
    // The one moved there, deleted: its occurrence « supprimée »; the own slot stays.
    const gone = { ...moved, ...changedScheduleSlot(moved, { ...slot('2026-11-04'), movedFrom: '2026-11-03' }, null, 'THIS') };
    expect(plannedSlots([gone], '2026-11-03', '2026-11-04').map((item) => `${item.date} ${item.start}`)).toEqual(['2026-11-04 09:00']);
  });

  it('a panel saved twice, then « Supprimer »: the slot saved tells where it comes from', () => {
    let current: WorkScheduleRule = daily;
    let saved: ScheduleSlotTime = slot('2026-11-03');
    for (const change of [slot('2026-11-05', '10:00'), slot('2026-11-06', '10:00')]) {
      current = { ...current, ...changedScheduleSlot(current, saved, change, 'THIS') };
      saved = slotOnceChanged(current, saved, change);
    }
    expect(saved.movedFrom).toBe('2026-11-03');
    expect(current.exceptions.map((item) => [item.date, item.startDate])).toEqual([['2026-11-03', '2026-11-06']]);
    current = { ...current, ...changedScheduleSlot(current, saved, null, 'THIS') };
    expect(current.exceptions).toEqual([{ date: '2026-11-03', kind: 'NONE', cases: [] }]);
    // Back on its own day: no longer moved.
    const moved = { ...daily, ...changedScheduleSlot(daily, slot('2026-11-03'), slot('2026-11-05'), 'THIS') };
    const back = slot('2026-11-03', '10:00');
    const home = { ...moved, ...changedScheduleSlot(moved, { ...slot('2026-11-05'), movedFrom: '2026-11-03' }, back, 'THIS') };
    expect(slotOnceChanged(home, { ...slot('2026-11-05'), movedFrom: '2026-11-03' }, back).movedFrom).toBeUndefined();
  });

  it('« Toutes » and « Celle-ci et les suivantes » from it change its series from its own day', () => {
    const weekly = schedule([scheduleCase({ weekdays: [2] })]);
    // Tuesday the 10th moved alone to Thursday the 12th at 10:00.
    const moved = { ...weekly, ...changedScheduleSlot(weekly, slot('2026-11-10'), slot('2026-11-12', '10:00'), 'THIS') };
    const there = { ...slot('2026-11-12', '10:00'), movedFrom: '2026-11-10' };
    const days = (rule: WorkScheduleRule) => plannedSlots([rule], '2026-11-01', '2026-11-30').map((item) => `${item.date} ${item.start}`);
    expect(scheduleFollowingOffered(moved, there)).toBe(true);
    // The panel on « Toutes »: from the values of its series on its own day (Tuesday 09:00), hours changed to 08:00.
    const series = movedScheduleSeries(moved, there)!.series;
    expect(series).toEqual(slot('2026-11-10'));
    const all = { ...moved, ...changedScheduleSlot(moved, series, { ...series, start: '08:00' }, 'ALL') };
    expect(days(all)).toEqual(['2026-11-03 08:00', '2026-11-12 10:00', '2026-11-17 08:00', '2026-11-24 08:00']);
    // Dragged with « Toutes » one day later and one hour earlier: its series moves as much, from its own day.
    const dragged = { ...moved, ...changedScheduleSlot(moved, there, { ...there, date: '2026-11-13', start: '09:00', end: '12:00' }, 'ALL') };
    expect(dragged.cases[0].rule?.weekdays).toEqual([3]);
    // Its move follows (from Wednesday the 11th), dropped on Friday the 13th.
    expect(days(dragged)).toEqual(['2026-11-04 08:00', '2026-11-13 09:00', '2026-11-18 08:00', '2026-11-25 08:00']);
    // Deleted with « Celle-ci et les suivantes »: the series ends the day before its own day, its move gone with it.
    const cut = { ...moved, ...changedScheduleSlot(moved, there, null, 'FOLLOWING') };
    expect(cut.exceptions).toEqual([]);
    expect(days(cut)).toEqual(['2026-11-03 09:00']);
  });

  it('refuses to make its move follow the series onto a day with other slots', () => {
    const two = schedule([scheduleCase({ weekdays: [1] }), scheduleCase({ weekdays: [3] }, { times: { allDay: false, ranges: [{ start: '14:00', end: '17:00' }] } })]);
    const moved = { ...two, ...changedScheduleSlot(two, slot('2026-11-09'), slot('2026-11-10'), 'THIS') };
    const there = { ...slot('2026-11-10'), movedFrom: '2026-11-09' };
    expect(() => changedScheduleSlot(moved, there, { ...there, date: '2026-11-12' }, 'ALL')).toThrow(
      'Le 11 nov. 2026 a d’autres horaires : l’occurrence déplacée du 9 nov. 2026 ne peut pas y suivre la série. Rétablissez-la d’abord.',
    );
    // Other slots at the very same hours refuse too, from the drag as from the panel.
    const same = schedule([scheduleCase({ weekdays: [1] }), scheduleCase({ weekdays: [3] })]);
    const sameMoved = { ...same, ...changedScheduleSlot(same, slot('2026-11-09'), slot('2026-11-10'), 'THIS') };
    expect(() => changedScheduleSlot(sameMoved, there, { ...there, date: '2026-11-12' }, 'ALL')).toThrow('a d’autres horaires');
    expect(() => changedScheduleSlot(sameMoved, there, { ...there, date: '2026-11-12' }, 'FOLLOWING')).toThrow('a d’autres horaires');
    const series = movedScheduleSeries(sameMoved, there)!.series;
    expect(() => changedScheduleSlot(sameMoved, series, { ...series, date: '2026-11-11' }, 'ALL')).toThrow('a d’autres horaires');
  });

  it('« Cette occurrence » from the slot of its series deletes the occurrence moved', () => {
    const moved = { ...daily, ...changedScheduleSlot(daily, slot('2026-11-03'), slot('2026-11-05', '10:00'), 'THIS') };
    const series = movedScheduleSeries(moved, { ...slot('2026-11-05', '10:00'), movedFrom: '2026-11-03' })!.series;
    expect(changedScheduleSlot(moved, series, null, 'THIS').exceptions).toEqual([{ date: '2026-11-03', kind: 'NONE', cases: [] }]);
  });

  it('moved again, or deleted, from the day it went to', () => {
    const moved = { ...daily, ...changedScheduleSlot(daily, slot('2026-11-03'), slot('2026-11-05', '10:00'), 'THIS') };
    const again = { ...moved, ...changedScheduleSlot(moved, { ...slot('2026-11-05', '10:00'), movedFrom: '2026-11-03' }, slot('2026-11-06', '10:00'), 'THIS') };
    expect(again.exceptions.map((item) => [item.date, item.startDate])).toEqual([['2026-11-03', '2026-11-06']]);
    expect(shown(again)).toEqual(['2026-11-02 09:00', '2026-11-04 09:00', '2026-11-06 10:00']);
    const deleted = { ...moved, ...changedScheduleSlot(moved, { ...slot('2026-11-05', '10:00'), movedFrom: '2026-11-03' }, null, 'THIS') };
    expect(deleted.exceptions).toEqual([{ date: '2026-11-03', kind: 'NONE', cases: [] }]);
    // Deleted, it takes no place: the series goes on to the 5th.
    expect(shown(deleted)).toEqual(['2026-11-02 09:00', '2026-11-04 09:00', '2026-11-05 09:00']);
  });
});

describe('days « supprimée » counted for the cases in force', () => {
  it('a day deleted within a period « modifiée » does not lengthen the general cases', () => {
    const own = scheduleCase({ frequency: 'DAILY' }, { times: { allDay: false, ranges: [{ start: '14:00', end: '15:00' }] } });
    const rule = schedule([scheduleCase({ weekdays: [1], count: 3 })], {
      exceptions: [scheduleException({ date: '2026-11-02', to: '2026-11-20', cases: [own] }), scheduleException({ date: '2026-11-09' })],
    });
    // Mondays 2, 9, 16 are the 3 times, within the period (its own hours); none after it.
    expect(plannedSlots([rule], '2026-11-01', '2026-12-31').filter((item) => item.start === '09:00')).toEqual([]);
    expect(plannedSlots([rule], '2026-11-21', '2026-12-31')).toEqual([]);
  });
});

describe('a series cut with a move of its day', () => {
  it('cut on its own rhythm first: no occurrence lost after a day deleted', () => {
    const slot = (date: string) => ({ date, start: '09:00', end: '12:00', allDay: false });
    const mondays = schedule([scheduleCase({ weekdays: [1], count: 3 })], { exceptions: [scheduleException({ date: '2026-11-02' })] });
    const cut = { ...mondays, ...changedScheduleSlot(mondays, slot('2026-11-16'), slot('2026-11-17'), 'FOLLOWING') };
    expect(slotDays(cut, '2026-11-01', '2026-12-31')).toEqual(['2026-11-09', '2026-11-17', '2026-11-24']);
    // Without a day deleted, the same.
    const plain = schedule([scheduleCase({ weekdays: [1], count: 3 })]);
    const plainCut = { ...plain, ...changedScheduleSlot(plain, slot('2026-11-09'), slot('2026-11-10'), 'FOLLOWING') };
    expect(slotDays(plainCut, '2026-11-01', '2026-12-31')).toEqual(['2026-11-02', '2026-11-10', '2026-11-17']);
  });
});
