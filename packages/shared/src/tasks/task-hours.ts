import { ruleCountsFromDay } from '../dates/recurrence';
import { lastAllowedDay } from '../dates/days';
import { z } from 'zod';
import { hoursSlotsOn, OWN_CASES_START, ownHoursSchedule, prunedScheduleExceptions, refineWholeDays, rangeDaysInRule, readScheduleCases, readScheduleExceptions, scheduleCasesSchema, scheduleExceptionsSchema, type ScheduleCase, type ScheduleHours } from '../calendar/work-schedules';

/** Message of a case of the « Horaires » of a task whose rhythm counts from a day not chosen. */
export const HOURS_START_REQUIRED = 'Choisissez son début : le rythme compte depuis ce jour.';

/**
 * Whether a case of the « Horaires » of a task needs its « Début » (the day its rhythm counts from, `start`): its rule
 * counts from a day (`ruleCountsFromDay`). A task has no first day of its own to count from.
 * @param {Pick<ScheduleCase, 'rule'>} item Case.
 * @returns {boolean} It needs one.
 */
export const hoursCaseNeedsStart = (item: Pick<ScheduleCase, 'rule'>): boolean => ruleCountsFromDay(item.rule);

/** Refusal of an exception of the « Horaires » of a task other than occurrences « supprimées »: never in the agenda, they are not moved. */
export const TASK_HOURS_DELETED_ONLY = 'Les horaires d’une tâche n’ont que des occurrences supprimées.';

/**
 * « Horaires » of a task: when it can be done, as cases of days and hours shaped as those of a créneau (20 at most, the
 * same checks and messages: hours or « Journée entière », no overlap…), each case whose rhythm counts from a day with
 * that day chosen (`hoursCaseNeedsStart`), and their exceptions next to them in the shape of those of a créneau
 * (`scheduleExceptionsSchema`: one per day), occurrences « supprimées » only (`TASK_HOURS_DELETED_ONLY`); no case: any
 * time. Never shown in the agenda.
 */
export const taskHoursSchema = z.object({
  cases: scheduleCasesSchema.superRefine((cases, context) => {
    cases.forEach((item, index) => {
      if (hoursCaseNeedsStart(item) && !item.start) context.addIssue({ code: 'custom', path: [index, 'start'], message: HOURS_START_REQUIRED });
    });
    refineWholeDays(cases, context, []);
  }),
  exceptions: scheduleExceptionsSchema.superRefine((exceptions, context) =>
    exceptions.forEach((exception, index) => {
      if (exception.kind !== 'NONE') context.addIssue({ code: 'custom', path: [index, 'kind'], message: TASK_HOURS_DELETED_ONLY });
    }),
  ),
});
export type TaskHours = z.infer<typeof taskHoursSchema>;

/**
 * No « Horaires »: any time.
 * @returns {TaskHours} Hours.
 */
export const noTaskHours = (): TaskHours => ({ cases: [], exceptions: [] });

/**
 * Hours of a task stored or received (JSON `{ cases, exceptions }`), validated one by one as those of a créneau
 * (`readScheduleCases`, `readScheduleExceptions`: an invalid one left out); anything else: none (any time).
 * @param {unknown} value Hours.
 * @returns {TaskHours} Cases and exceptions.
 */
export function readTaskHours(value: unknown): TaskHours {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return noTaskHours();
  const { cases, exceptions } = value as { cases?: unknown; exceptions?: unknown };
  return { cases: readScheduleCases(cases, OWN_CASES_START), exceptions: readScheduleExceptions(exceptions) };
}

/**
 * « Horaires » of a task as stored: their cases, the days of their hours kept to those their rule offers
 * (`rangeDaysInRule`: none left, every day), and their exceptions as those of a créneau keep them
 * (`prunedScheduleExceptions`: a day « supprimée » that no longer has slots without it is dropped); no case: none at all.
 * @param {ScheduleHours} hours Hours saved.
 * @returns {TaskHours} Hours.
 */
export function storedTaskHours(hours: ScheduleHours): TaskHours {
  if (!hours.cases.length) return noTaskHours();
  const cases = hours.cases.map(rangeDaysInRule);
  return { cases, exceptions: prunedScheduleExceptions(ownHoursSchedule({ ...hours, cases })) };
}

/**
 * Whether the « Horaires » of a task allow a day: a slot of them that day (`hoursSlotsOn`, their exceptions taken into
 * account); without any case, every day.
 * @param {ScheduleHours} hours Hours (`readTaskHours`).
 * @param {string} day Day (YYYY-MM-DD).
 * @returns {boolean} Allowed.
 */
export const hoursAllowDay = (hours: ScheduleHours, day: string): boolean => !hours.cases.length || hoursSlotsOn(hours, day).length > 0;

/**
 * Real « Échéance » of a task: the last day on or before its « Échéance » (the one it goes by) that its « Horaires »
 * allow (due on a Sunday, doable Monday to Friday: the Friday; a day « supprimée »: the day before); its « Échéance »
 * without hours; null without « Échéance », or when no day within a year before it is allowed (its « Échéance » is not
 * taken then).
 * @param {string | null | undefined} deadline « Échéance » it goes by (YYYY-MM-DD).
 * @param {unknown} hours Its « Horaires » (stored, received, or read).
 * @returns {string | null} Day.
 */
export function taskDueDay(deadline: string | null | undefined, hours: unknown): string | null {
  if (!deadline) return null;
  const read = readTaskHours(hours);
  return read.cases.length ? lastAllowedDay((day) => hoursAllowDay(read, day), deadline) : deadline;
}
