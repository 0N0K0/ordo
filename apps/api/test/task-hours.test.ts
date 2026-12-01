import { DEFAULT_RECURRENCE, noTaskHours, withScheduleDay, type ScheduleCase } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { RULE_WITH_EXCEPTIONS_REFUSAL } from '../src/services/core/repetition';
import { assertHoursApart, taskHoursData } from '../src/services/tasks/task-hours';

// Mondays from Monday 2 November 2026, 09:00–12:00.
const MONDAYS: ScheduleCase = { start: null, rule: { ...DEFAULT_RECURRENCE, weekdays: [1] }, times: { allDay: false, ranges: [{ start: '09:00', end: '12:00' }] } };

describe('« Horaires » of a task written', () => {
  it('a page opened before the update (a list of cases, their exceptions in their rules) is refused', () => {
    expect(() => assertHoursApart([MONDAYS])).toThrow(RULE_WITH_EXCEPTIONS_REFUSAL);
    expect(() => assertHoursApart([])).toThrow(RULE_WITH_EXCEPTIONS_REFUSAL);
    expect(() => assertHoursApart({ cases: [MONDAYS], exceptions: [] })).not.toThrow();
    expect(() => assertHoursApart(null)).not.toThrow();
    const ruled = { ...MONDAYS, rule: { ...MONDAYS.rule!, exceptions: [{ date: '2026-11-09', kind: 'NONE' as const }] } };
    expect(() => taskHoursData({ cases: [ruled], exceptions: [] }, null)).toThrow(RULE_WITH_EXCEPTIONS_REFUSAL);
  });

  it('stored with their exceptions as those of a créneau: a day no longer one of the cases dropped; none: no hours', () => {
    expect(taskHoursData({ cases: [MONDAYS], exceptions: withScheduleDay(withScheduleDay([], '2026-11-09'), '2026-11-10') }, null)).toEqual({
      cases: [MONDAYS],
      exceptions: [{ date: '2026-11-09', kind: 'NONE', label: '', cases: [] }],
    });
    expect(taskHoursData(null, null)).toEqual(noTaskHours());
    expect(taskHoursData({ cases: [], exceptions: withScheduleDay([], '2026-11-09') }, null)).toEqual(noTaskHours());
    expect(taskHoursData(undefined, null)).toBeUndefined();
  });

  it('the days of their ranges kept to those their rule offers: none left, every day', () => {
    const stale: ScheduleCase = { ...MONDAYS, times: { allDay: false, ranges: [{ start: '09:00', end: '12:00', onWeekdays: [3] }] } };
    expect(taskHoursData({ cases: [stale], exceptions: [] }, null)).toEqual({ cases: [MONDAYS], exceptions: [] });
  });

  it('hours that come to overlap once every day are refused (« Des horaires se chevauchent. »)', () => {
    const apart: ScheduleCase = {
      ...MONDAYS,
      times: {
        allDay: false,
        ranges: [
          { start: '09:00', end: '12:00', onWeekdays: [1] },
          { start: '10:00', end: '11:00', onWeekdays: [2] },
        ],
      },
    };
    expect(() => taskHoursData({ cases: [apart], exceptions: [] }, null)).toThrow('Certains champs sont invalides.');
  });
});
