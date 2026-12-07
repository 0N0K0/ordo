import { describe, expect, it } from 'vitest';
import { WHOLE_DAYS_ERROR, workScheduleSchema } from '../../src/calendar/work-schedules';
import { scheduleCase } from './schedules';

describe('durée en semaines ou en mois', () => {
  const weeks = { unit: 'WEEKS' as const, count: 2, day: null, month: null, week: null };
  const input = (times: { allDay: boolean; ranges: { start: string; end: string }[] }) => ({
    label: 'Vacances',
    startDate: '2026-11-02',
    endDate: null,
    cases: [scheduleCase({ frequency: 'YEARLY', duration: weeks }, { times })],
    exceptions: [],
  });

  it('refuses hours (its occurrences are whole days): the hours stay, their error said', () => {
    const parsed = workScheduleSchema.safeParse(input({ allDay: false, ranges: [{ start: '09:00', end: '12:00' }] }));
    expect(parsed.error?.issues.map((issue) => issue.message)).toContain(WHOLE_DAYS_ERROR);
    expect(workScheduleSchema.safeParse(input({ allDay: true, ranges: [] })).success).toBe(true);
  });
});

describe('« Horaires » d’une tâche sur une durée en semaines', () => {
  it('refuses hours too, as a créneau', async () => {
    const { taskHoursSchema } = await import('../../src/tasks/task-hours');
    const weeks = { unit: 'WEEKS' as const, count: 2, day: null, month: null, week: null };
    const hours = (allDay: boolean) => ({ cases: [scheduleCase({ frequency: 'YEARLY', duration: weeks }, { times: { allDay, ranges: allDay ? [] : [{ start: '09:00', end: '12:00' }] } })], exceptions: [] });
    expect(taskHoursSchema.safeParse(hours(false)).error?.issues.map((issue) => issue.message)).toContain(WHOLE_DAYS_ERROR);
    expect(taskHoursSchema.safeParse(hours(true)).success).toBe(true);
  });
});
