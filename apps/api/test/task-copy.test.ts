import { DEFAULT_RECURRENCE } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { copiedTaskValues } from '../src/services/tasks/task-copy';

describe('copy of a task', () => {
  it('keeps its « Durée », and none when it has none', () => {
    const task = {
      description: null,
      projectId: null,
      statusId: null,
      priorityId: null,
      typeId: null,
      effort: null,
      duration: 45,
      startDate: null,
      endDate: null,
      deadline: null,
      minDate: null,
      location: null,
      locationLat: null,
      locationLon: null,
      links: [],
      reminders: [],
      deadTimes: [],
      slotCondition: { op: 'AND', children: [] },
      hours: { cases: [], exceptions: [] },
    };
    expect(copiedTaskValues(task).duration).toBe(45);
    expect(copiedTaskValues({ ...task, duration: null }).duration).toBeNull();
    // Its « Horaires »: the days of their ranges kept to those their rule offers (Monday only: none left, every day).
    const mondays = { start: null, rule: { ...DEFAULT_RECURRENCE, weekdays: [1] }, times: { allDay: false, ranges: [{ start: '09:00', end: '12:00', onWeekdays: [3] }] } };
    expect(copiedTaskValues({ ...task, hours: { cases: [mondays], exceptions: [] } }).hours).toEqual({ cases: [{ ...mondays, times: { allDay: false, ranges: [{ start: '09:00', end: '12:00' }] } }], exceptions: [] });
  });
});
