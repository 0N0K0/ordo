import { describe, expect, it } from 'vitest';
import { hoursSlotsOn, scheduleException, withScheduleDay, type ScheduleCase } from '../../src/calendar/work-schedules';
import { noTaskHours, readTaskHours, storedTaskHours, taskDueDay, taskHoursSchema, TASK_HOURS_DELETED_ONLY, type TaskHours } from '../../src/tasks/task-hours';
import { effectiveTask, emptyTaskFields } from '../../src/tasks/task-inheritance';
import { isEmptyValue } from '../../src/core/inheritance';
import { taskRings } from '../../src/dates/reminder-rings';
import { addDays } from '../../src/dates/days';
import { ownHours, scheduleCase } from '../calendar/schedules';

/**
 * Days with a slot of some « Horaires » between two days (included).
 * @param {TaskHours} hours Hours.
 * @param {string} from First day.
 * @param {string} to Last day.
 * @returns {string[]} Days.
 */
function slotDays(hours: TaskHours, from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) if (hoursSlotsOn(hours, day).length) days.push(day);
  return days;
}

/**
 * « Horaires » once saved and read back, as the API stores them and every reader reads them (JSON).
 * @param {TaskHours} hours Hours saved.
 * @returns {TaskHours} Hours read.
 */
const saved = (hours: TaskHours): TaskHours => readTaskHours(JSON.parse(JSON.stringify(storedTaskHours(hours))));

// Mondays from Monday 2 November 2026, 3 times.
const THREE_MONDAYS: ScheduleCase = scheduleCase({ weekdays: [1], count: 3 }, { start: '2026-11-02' });

describe('« Horaires » of a task: exceptions next to their cases, as those of a créneau', () => {
  it('« N fois » counts only the occurrences that take place: Monday 3 times, the 9th deleted: 2, 16, 23', () => {
    const hours = ownHours([THREE_MONDAYS], withScheduleDay([], '2026-11-09'));
    expect(slotDays(hours, '2026-11-01', '2026-12-31')).toEqual(['2026-11-02', '2026-11-16', '2026-11-23']);
    expect(saved(hours).exceptions.map((item) => item.date)).toEqual(['2026-11-09']);
  });

  it('two days deleted, one at the end of the series: both kept on save', () => {
    const hours = ownHours([THREE_MONDAYS], withScheduleDay(withScheduleDay([], '2026-11-09'), '2026-11-23'));
    expect(slotDays(hours, '2026-11-01', '2026-12-31')).toEqual(['2026-11-02', '2026-11-16', '2026-11-30']);
    expect(saved(hours).exceptions.map((item) => item.date)).toEqual(['2026-11-09', '2026-11-23']);
    // A day that is no longer one of the cases is dropped on save.
    expect(saved(ownHours([THREE_MONDAYS], withScheduleDay([], '2026-11-10'))).exceptions).toEqual([]);
  });

  it('a period deleted: none of its occurrences, not counted; kept on save', () => {
    const hours = ownHours([THREE_MONDAYS], [scheduleException({ date: '2026-11-08', to: '2026-11-15', reason: 'Vacances' })]);
    expect(slotDays(hours, '2026-11-01', '2026-12-31')).toEqual(['2026-11-02', '2026-11-16', '2026-11-23']);
    expect(saved(hours).exceptions).toEqual([{ date: '2026-11-08', to: '2026-11-15', kind: 'NONE', reason: 'Vacances', cases: [] }]);
  });

  it('hours over the night (22:00–02:00): a day deleted takes away their end the next day', () => {
    const night = scheduleCase({ frequency: 'DAILY' }, { times: { allDay: false, ranges: [{ start: '22:00', end: '02:00', days: 1 }] } });
    const hours = ownHours([night], withScheduleDay([], '2026-11-04'));
    // The 4th keeps the end of the hours of the 3rd; the 5th loses that of the 4th.
    expect(hoursSlotsOn(hours, '2026-11-04').map((slot) => `${slot.start}–${slot.end}`)).toEqual(['00:00–02:00']);
    expect(hoursSlotsOn(hours, '2026-11-05').map((slot) => `${slot.start}–${slot.end}`)).toEqual(['22:00–24:00']);
    expect(hoursSlotsOn(hours, '2026-11-06').map((slot) => `${slot.start}–${slot.end}`)).toEqual(['00:00–02:00', '22:00–24:00']);
  });

  it('a period ending on its own day is read as that day; a second exception on a day is refused', () => {
    const read = readTaskHours({ cases: [THREE_MONDAYS], exceptions: [{ date: '2026-11-09', to: '2026-11-09', kind: 'NONE', cases: [] }] });
    expect(read.exceptions).toEqual([{ date: '2026-11-09', kind: 'NONE', cases: [] }]);
    const twice = ownHours([THREE_MONDAYS], [...read.exceptions, { date: '2026-11-09', to: '2026-11-09', kind: 'NONE', cases: [] }]);
    expect(taskHoursSchema.safeParse(twice).error?.issues[0]).toMatchObject({ message: 'Le 9 nov. 2026 a déjà une exception : changez-la ou choisissez d’autres jours.', path: ['exceptions', 1, 'date'] });
  });

  it('occurrences « supprimées » only: an occurrence « modifiée » is refused', () => {
    const moved = ownHours([THREE_MONDAYS], [scheduleException({ date: '2026-11-09', cases: [scheduleCase({ frequency: 'DAILY' })] })]);
    expect(taskHoursSchema.safeParse(moved).error?.issues[0]).toMatchObject({ message: TASK_HOURS_DELETED_ONLY, path: ['exceptions', 0, 'kind'] });
    expect(taskHoursSchema.safeParse(ownHours([THREE_MONDAYS], withScheduleDay([], '2026-11-09'))).success).toBe(true);
  });

  it('two saves in a row: no exception lost nor doubled', () => {
    const first = saved(ownHours([THREE_MONDAYS], withScheduleDay([], '2026-11-09')));
    const second = saved({ ...first, exceptions: withScheduleDay(first.exceptions, '2026-11-16') });
    expect(second.exceptions.map((item) => item.date)).toEqual(['2026-11-09', '2026-11-16']);
    expect(saved(second)).toEqual(second);
    // The same day deleted again: still once.
    expect(withScheduleDay(second.exceptions, '2026-11-09').map((item) => item.date)).toEqual(['2026-11-09', '2026-11-16']);
  });
});

describe('« Horaires » inherited: their exceptions with them', () => {
  // Doable Monday to Friday, Friday 27 November deleted; Sunday 29 November 2026.
  const parentHours = ownHours([scheduleCase({ weekdays: [1, 2, 3, 4, 5] })], withScheduleDay([], '2026-11-27'));
  /**
   * A task of a test.
   * @param {string} id Id.
   * @param {object} fields Fields.
   * @returns {object} Task.
   */
  const task = (id: string, fields: Record<string, unknown>) =>
    ({ id, parentId: null, projectId: 'p', inheritedFields: [], assigneeIds: [], beneficiaryIds: [], beneficiaryRelationIds: [], slotCondition: null, hours: ownHours([]), location: null, locationLat: null, locationLon: null, priorityId: null, milestoneId: null, sprintIds: [], minDate: null, deadline: null, ...fields }) as never;

  it('a sub-task sees the exceptions of its parent: its real « Échéance » skips the day deleted', () => {
    const parent = task('parent', { hours: parentHours });
    const child = task('child', { parentId: 'parent', inheritedFields: ['HOURS'], deadline: '2026-11-29' });
    const context = { tasks: new Map([['parent', parent], ['child', child]]), milestones: new Map(), projects: new Map(), sprints: new Map() } as never;
    const effective = effectiveTask(child, context);
    expect(readTaskHours(effective.hours).exceptions.map((item) => item.date)).toEqual(['2026-11-27']);
    expect(effective.dueDay).toBe('2026-11-26');
    expect(taskDueDay('2026-11-29', effective.hours)).toBe('2026-11-26');
  });

  it('a sub-task inheriting them sees the exceptions of its parent plus its own; its cases stay those of its parent', () => {
    const parent = task('parent', { hours: parentHours });
    const child = task('child', { parentId: 'parent', inheritedFields: ['HOURS'], deadline: '2026-11-29', hours: { cases: [], exceptions: withScheduleDay([], '2026-11-26') } });
    const context = { tasks: new Map([['parent', parent], ['child', child]]), milestones: new Map(), projects: new Map(), sprints: new Map() } as never;
    const effective = effectiveTask(child, context);
    const hours = readTaskHours(effective.hours);
    expect(hours.cases).toEqual(readTaskHours(parentHours).cases);
    expect(hours.exceptions.map((item) => item.date)).toEqual(['2026-11-26', '2026-11-27']);
    expect(effective.dueDay).toBe('2026-11-25');
  });

  it('the same days in both: those of its parent win (a period of its own cut around them, one exception a day)', () => {
    const parent = task('parent', { hours: ownHours([scheduleCase({ weekdays: [1, 2, 3, 4, 5] })], [{ date: '2026-11-25', kind: 'NONE', reason: 'Fermé', cases: [] }]) });
    const child = task('child', { parentId: 'parent', inheritedFields: ['HOURS'], hours: { cases: [], exceptions: [{ date: '2026-11-23', to: '2026-11-27', kind: 'NONE', cases: [], reason: 'Congés' }] } });
    const context = { tasks: new Map([['parent', parent], ['child', child]]), milestones: new Map(), projects: new Map(), sprints: new Map() } as never;
    const read = readTaskHours(effectiveTask(child, context).hours);
    expect(read.exceptions.map((item) => [item.date, item.to ?? null, item.reason])).toEqual([
      ['2026-11-23', '2026-11-24', 'Congés'],
      ['2026-11-25', null, 'Fermé'],
      ['2026-11-26', '2026-11-27', 'Congés'],
    ]);
    expect(taskHoursSchema.shape.exceptions.safeParse(read.exceptions).success).toBe(true);
  });

  it('a sub-task not inheriting them has its own only', () => {
    const parent = task('parent', { hours: parentHours });
    const child = task('child', { parentId: 'parent', inheritedFields: [], hours: ownHours([scheduleCase({ weekdays: [1, 2, 3, 4, 5] })], withScheduleDay([], '2026-11-26')) });
    const context = { tasks: new Map([['parent', parent], ['child', child]]), milestones: new Map(), projects: new Map(), sprints: new Map() } as never;
    expect(readTaskHours(effectiveTask(child, context).hours).exceptions.map((item) => item.date)).toEqual(['2026-11-26']);
  });

  it('a reminder « À HH:MM » does not ring on a day deleted', () => {
    const rings = taskRings(
      [{ id: 't', label: 'Tâche', closed: false, archived: false, startDate: null, effectiveMinDate: '2026-11-26', effectiveDeadline: '2026-11-30', hours: parentHours, reminders: [{ before: null, at: '08:00' }] }],
      new Date('2026-11-26T06:00:00Z'),
      4,
    );
    expect(rings.map((ring) => ring.key).sort()).toEqual(['task:t:2026-11-26:at:08:00', 'task:t:2026-11-30:at:08:00']);
  });
});

describe('« Horaires » without cases: empty, as an empty list was', () => {
  it('no case nor exception is empty; a case, or an object without key, is not', () => {
    expect(isEmptyValue(noTaskHours())).toBe(true);
    expect(isEmptyValue(ownHours([THREE_MONDAYS]))).toBe(false);
    expect(isEmptyValue({})).toBe(false);
    expect(isEmptyValue(new Date())).toBe(false);
  });

  it('a top-level task without hours inherits them once placed under a parent', () => {
    const base = { id: 't', parentId: null, projectId: 'p', inheritedFields: [], assigneeIds: [], beneficiaryIds: [], beneficiaryRelationIds: [], slotCondition: null, location: null, locationLat: null, locationLon: null, priorityId: null, milestoneId: null, sprintIds: [], minDate: null, deadline: null };
    expect(emptyTaskFields({ ...base, hours: noTaskHours() } as never)).toContain('HOURS');
    expect(emptyTaskFields({ ...base, hours: ownHours([THREE_MONDAYS]) } as never)).not.toContain('HOURS');
  });
});
