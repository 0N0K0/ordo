import { addDays, DEFAULT_RECURRENCE, scheduleException, scheduleSlotsOn, type Recurrence, type ScheduleCase, type WorkScheduleRule } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import type { RoutineTiming, ScheduleContext } from '../src/services/routines/routine-occurrences';
import { hasOccurrence, occurrencesOf } from '../src/services/routines/routines';

const KIND = 'kind-holiday';

/**
 * Yearly case of whole days over some days, its rhythm from the first day of its period.
 * @param {number} days Its length in days.
 * @returns {ScheduleCase} Case.
 */
const yearly = (days: number): ScheduleCase => ({
  start: null,
  rule: { ...DEFAULT_RECURRENCE, frequency: 'YEARLY', monthlyMode: 'DAY', duration: { unit: 'DAYS', count: days, day: null, month: null, week: null } },
  times: { allDay: true, ranges: [] },
});

/**
 * Holidays every year from December 1st for 7 days; in 2026, an occurrence « modifiée » of November 26th lasting some days.
 * @param {number} days Length of the occurrence « modifiée ».
 * @returns {WorkScheduleRule} Éphéméride.
 */
const holidays = (days: number): WorkScheduleRule => ({
  id: 'holidays',
  label: 'Vacances',
  startDate: '2025-12-01',
  endDate: null,
  cases: [yearly(7)],
  exceptions: [scheduleException({ date: '2026-11-26', cases: [yearly(days)] })],
  typeId: KIND,
  ephemeris: true,
});

/**
 * 30 min any time during the holidays, on a rule.
 * @param {Partial<Recurrence>} rule Its rule.
 * @returns {RoutineTiming} Routine.
 */
const routine = (rule: Partial<Recurrence>): RoutineTiming => ({
  startDate: new Date('2025-01-01T00:00:00Z'),
  recurrence: { ...DEFAULT_RECURRENCE, ...rule },
  cases: [],
  exceptions: [],
  fromTime: null,
  dueTime: null,
  scheduleIds: [],
  excludedScheduleIds: [],
  slotCondition: { type: 'group', id: 'root', combinator: 'and', children: [{ type: 'condition', id: 'c', field: 'kinds', operator: 'in', value: [KIND] }] },
  opensOn: null,
  moments: [{ fromTime: null, dueTime: null, duration: 30, optional: false }],
});

/**
 * Schedules of a routine context.
 * @param {WorkScheduleRule} rule Schedule.
 * @returns {ScheduleContext} Context.
 */
const context = (rule: WorkScheduleRule): ScheduleContext => ({ slotsOn: scheduleSlotsOn([rule]) });

describe('an occurrence « modifiée » of one day lasting several days, for the routines', () => {
  it('its following days allow the routines that follow it', () => {
    const daily = routine({ frequency: 'DAILY' });
    expect(hasOccurrence(daily, '2026-11-30', context(holidays(7)))).toBe(true);
    expect(hasOccurrence(daily, '2026-11-30', context(holidays(1)))).toBe(false);
    // The last day of November during the holidays: due that day.
    const lastOfNovember = routine({ frequency: 'YEARLY', monthlyMode: 'DAY', month: 11, monthDay: -1 });
    expect(occurrencesOf(lastOfNovember, '2026-11-30', context(holidays(7))).current).toBe('2026-11-30');
  });

  it('made longer, it takes no occurrence away (nothing to confirm); made shorter, it takes its following days away', () => {
    const daily = routine({ frequency: 'DAILY' });
    const days = Array.from({ length: 30 }, (_, index) => addDays('2026-11-15', index));
    // What a change of schedules confirms: the days with an occurrence before and none after (`settleScheduleChange`).
    const lost = (before: WorkScheduleRule, after: WorkScheduleRule) => days.filter((day) => hasOccurrence(daily, day, context(before)) && !hasOccurrence(daily, day, context(after)));
    expect(lost(holidays(1), holidays(7))).toEqual([]);
    expect(lost(holidays(7), holidays(1))).toEqual(['2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30']);
  });

  it('the first day of an occurrence of the rule « supprimée »: the whole occurrence lost (to confirm); a later day: that day alone', () => {
    const daily = routine({ frequency: 'DAILY' });
    const days = Array.from({ length: 10 }, (_, index) => addDays('2027-11-29', index));
    const lost = (exceptions: WorkScheduleRule['exceptions']) => days.filter((day) => hasOccurrence(daily, day, context(holidays(1))) && !hasOccurrence(daily, day, context({ ...holidays(1), exceptions })));
    const none = (date: string) => scheduleException({ date });
    expect(lost([none('2027-12-01')])).toEqual(days.slice(2, 9));
    expect(lost([none('2027-12-03')])).toEqual(['2027-12-03']);
  });
});
