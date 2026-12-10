import { DEFAULT_RECURRENCE, scheduleException, scheduleSlotsOn, type Recurrence, type ScheduleCase, type WorkScheduleRule } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import type { RoutineTiming, ScheduleContext } from '../src/services/routines/routine-occurrences';
import { occurrencesOf } from '../src/services/routines/routines';

const KIND = 'kind-holiday';
const NOW = new Date('2026-12-02T10:00:00Z');
const SEVEN_DAYS = { unit: 'DAYS' as const, count: 7, day: null, month: null, week: null };

/**
 * Yearly rule on a day of a month.
 * @param {number} month Month (1–12).
 * @param {number} day Day of the month (-1: the last one).
 * @param {Recurrence['duration']} [duration=null] Duration. Optional. Default = one day.
 * @returns {Recurrence} Rule.
 */
const yearly = (month: number, day: number, duration: Recurrence['duration'] = null): Recurrence => ({ ...DEFAULT_RECURRENCE, frequency: 'YEARLY', monthlyMode: 'DAY', month, monthDay: day, duration });

/**
 * Case of whole days on a rule.
 * @param {Recurrence} rule Rule.
 * @returns {ScheduleCase} Case.
 */
const allDay = (rule: Recurrence): ScheduleCase => ({ start: null, rule, times: { allDay: true, ranges: [] } });

/**
 * Holidays every year from December 1st for 7 days; in 2026, a period from November 26th to December 2nd instead.
 */
const HOLIDAYS: WorkScheduleRule = {
  id: 'holidays',
  label: 'Vacances',
  startDate: '2025-11-01',
  endDate: null,
  cases: [allDay(yearly(12, 1, SEVEN_DAYS))],
  exceptions: [scheduleException({ date: '2026-11-26', to: '2026-12-02', cases: [allDay({ ...DEFAULT_RECURRENCE, frequency: 'DAILY' })] })],
  typeId: KIND,
  ephemeris: true,
};
const SCHEDULES: ScheduleContext = { slotsOn: scheduleSlotsOn([HOLIDAYS]) };

/**
 * 30 min any time, every year on the last day of November, opened 7 days before, during the holidays.
 * @param {Partial<Recurrence>} [rule] Changes to its rule. Optional.
 * @returns {RoutineTiming} Routine.
 */
const routine = (rule: Partial<Recurrence> = {}): RoutineTiming => ({
  startDate: new Date('2025-01-01T00:00:00Z'),
  recurrence: { ...yearly(11, -1), ...rule },
  cases: [],
  exceptions: [],
  fromTime: null,
  dueTime: null,
  scheduleIds: [],
  excludedScheduleIds: [],
  slotCondition: { type: 'group', id: 'root', combinator: 'and', children: [{ type: 'condition', id: 'c', field: 'kinds', operator: 'in', value: [KIND] }] },
  opensOn: { mode: 'BEFORE', days: 7 },
  moments: [{ fromTime: null, dueTime: null, duration: 30, optional: false }],
});

describe('a past occurrence stays due until the rule has ended', () => {
  it('next ones not doable (the holidays leave next year’s opening): the last doable one stays current', () => {
    expect(occurrencesOf(routine(), NOW, SCHEDULES)).toEqual({ current: '2026-11-30', next: null });
  });

  it('the rule has ended (until passed): no current occurrence', () => {
    expect(occurrencesOf(routine({ until: '2026-12-01' }), NOW, SCHEDULES)).toEqual({ current: null, next: null });
  });

  it('next ones doable: unchanged, the next one is next year’s', () => {
    const every = { ...HOLIDAYS, cases: [allDay(yearly(11, 26, SEVEN_DAYS))], exceptions: [] };
    expect(occurrencesOf(routine(), NOW, { slotsOn: scheduleSlotsOn([every]) })).toEqual({ current: '2026-11-30', next: '2027-11-30' });
  });
});
