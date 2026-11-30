import type { ScheduleCase, ScheduleException, WorkScheduleRule } from '../../src/calendar/work-schedules';
import type { TaskHours } from '../../src/tasks/task-hours';
import { rule, type RuleFields } from '../rules';

/**
 * Schedule case for a test: weekly rule given, 09:00–12:00 (or whole days), no « Début ».
 * @param {RuleFields} fields Fields of its rule (former pauses read as exceptions).
 * @param {Partial<ScheduleCase>} [other] Other fields of the case. Optional.
 * @returns {ScheduleCase} Case.
 */
export const scheduleCase = (fields: RuleFields, other: Partial<ScheduleCase> = {}): ScheduleCase => ({
  start: null,
  rule: rule(fields),
  times: { allDay: false, ranges: [{ start: '09:00', end: '12:00' }] },
  ...other,
});

/**
 * Schedule for a test, from 2026-11-02 (a Monday), without end nor exceptions.
 * @param {ScheduleCase[]} cases Cases.
 * @param {Partial<WorkScheduleRule>} [other] Other fields. Optional.
 * @returns {WorkScheduleRule} Schedule.
 */
export const schedule = (cases: ScheduleCase[], other: Partial<WorkScheduleRule> = {}): WorkScheduleRule => ({
  id: 's',
  label: 'Travail',
  startDate: '2026-11-02',
  endDate: null,
  cases,
  exceptions: [],
  ...other,
});

/**
 * « Horaires » of a task for a test: some cases, and their exceptions.
 * @param {ScheduleCase[]} cases Cases.
 * @param {ScheduleException[]} [exceptions] Exceptions. Optional. Default = none.
 * @returns {TaskHours} Hours.
 */
export const ownHours = (cases: ScheduleCase[], exceptions: ScheduleException[] = []): TaskHours => ({ cases, exceptions });
