import { z } from 'zod';
import { addDays, weekdayOfDate } from './days';

/** Day of the week, 1 (Monday) to 7 (Sunday). */
const weekdaySchema = z.number().int().min(1).max(7);

/** Message of a weekday chosen twice: in the days of a moment, or on two lines of hours of an event. */
export const WEEKDAY_TWICE = 'Un jour est choisi deux fois.';

/** Message of weekdays to choose with none chosen: a weekly case of a schedule, a line of hours of an event. */
export const NO_WEEKDAY_CHOSEN = 'Choisissez au moins un jour.';

/**
 * Weekdays a moment of a routine starts on (`onWeekdays`, the shape of the days of the hours of a case), 1 (Monday)
 * to 7, each once (none: every day).
 */
export const chosenWeekdaysSchema = z
  .array(weekdaySchema)
  .max(7)
  .refine((days) => new Set(days).size === days.length, WEEKDAY_TWICE);

/**
 * Whether a day is one of the days chosen, the one test of the days a moment of a routine or the hours of a case start
 * on: none chosen, every day; some chosen, only those (none of them falling in an occurrence: not possible in it).
 * @param {readonly number[] | null | undefined} chosen Days chosen (weekdays, or places in an occurrence); none: every day.
 * @param {number} day Day (its weekday, or its place in the occurrence).
 * @returns {boolean} It is one of them.
 */
export const chosenDayFalls = (chosen: readonly number[] | null | undefined, day: number): boolean => !chosen?.length || chosen.includes(day);

/**
 * Week of a workspace: the day it starts on and the day it ends on, both included. From Monday to Sunday by default;
 * the same day twice (Wednesday to Wednesday) makes weeks of 8 days, overlapping on that day; a shorter span (Monday
 * to Friday) leaves days out of any week.
 */
export const weekSpanSchema = z.object({ start: weekdaySchema, end: weekdaySchema });
export type WeekSpan = z.infer<typeof weekSpanSchema>;

export const DEFAULT_WEEK: WeekSpan = { start: 1, end: 7 };

export const WEEKDAY_LABELS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const;

/** Weekdays by their number, 1 (Monday) to 7 (Sunday). */
export const ISO_WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

/** Short names of the days of the week, Monday first: « lun. », « mar. »… */
// eslint-disable-next-line no-restricted-syntax -- the abbreviation of a weekday, not a cut text.
export const WEEKDAY_SHORT_LABELS = WEEKDAY_LABELS.map((label) => `${label.slice(0, 3)}.`);

/** Options of a choice of a day of the week, Monday (« 1 ») first, the same everywhere (repetitions, routines). */
export const weekdayOptions: { value: string; label: string }[] = WEEKDAY_LABELS.map((label, index) => ({ value: String(index + 1), label }));

/**
 * Days of a week: from its first day to its last one included (8 from a day to the same day).
 * @param {WeekSpan} week Week.
 * @returns {number} Days.
 */
export function weekLength(week: WeekSpan): number {
  const days = (week.end - week.start + 7) % 7;
  return days === 0 ? 8 : days + 1;
}

/**
 * First day of the week of a date: its latest start on or before it (with overlapping weeks, the day they share
 * belongs to the one it starts), shifted by some weeks.
 * @param {string} date YYYY-MM-DD.
 * @param {WeekSpan} [week] Week. Optional. Default = Monday to Sunday.
 * @param {number} [shift] Weeks later (negative: earlier). Optional. Default = 0.
 * @returns {string} YYYY-MM-DD.
 */
export function weekStartOf(date: string, week: WeekSpan = DEFAULT_WEEK, shift = 0): string {
  return addDays(date, -((weekdayOfDate(date) - week.start + 7) % 7) + shift * 7);
}

/**
 * First day and the day after the last one of the week of a date.
 * @param {string} date YYYY-MM-DD.
 * @param {WeekSpan} [week] Week. Optional. Default = Monday to Sunday.
 * @param {number} [shift] Weeks later (negative: earlier). Optional. Default = 0.
 * @returns {[string, string]} [first day, day after the last one].
 */
export function weekRange(date: string, week: WeekSpan = DEFAULT_WEEK, shift = 0): [string, string] {
  const start = weekStartOf(date, week, shift);
  return [start, addDays(start, weekLength(week))];
}

/**
 * Week of a workspace from its stored days (invalid ones: Monday to Sunday).
 * @param {{ weekStart: number, weekEnd: number }} workspace Workspace.
 * @returns {WeekSpan} Week.
 */
export function readWeek(workspace: { weekStart?: number | null; weekEnd?: number | null }): WeekSpan {
  const parsed = weekSpanSchema.safeParse({ start: workspace.weekStart, end: workspace.weekEnd });
  return parsed.success ? parsed.data : DEFAULT_WEEK;
}
