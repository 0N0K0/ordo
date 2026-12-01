import { z } from 'zod';
import { weekdayOfDate } from '../dates/days';
import { timeOfDaySchema } from '../dates/times';
import { chosenWeekdaysSchema, ISO_WEEKDAYS, NO_WEEKDAY_CHOSEN } from '../dates/weeks';

/**
 * Other hours of an event on some weekdays (« Horaires »), after its first ones (its `startTime` and `endTime`, those of
 * the days no other line chooses): its weekdays, 1 (Monday) to 7, at least one, and its start and end on the same day
 * (Paris time).
 */
export const weekdayHoursSchema = z.object({
  weekdays: chosenWeekdaysSchema.min(1, NO_WEEKDAY_CHOSEN),
  startTime: timeOfDaySchema,
  endTime: timeOfDaySchema,
});
export type WeekdayHours = z.infer<typeof weekdayHoursSchema>;

/** Hours of an event: its first ones, and its other ones on some weekdays. */
export interface EventHours {
  allDay: boolean;
  startTime: string | null;
  endTime: string | null;
  /** Other hours on some weekdays; none: its hours every day. Optional. */
  weekdayHours?: readonly WeekdayHours[] | null;
}

/** What tells whether an event offers hours by weekday: its days, hours and rule. */
export interface EventHoursFrame {
  allDay: boolean;
  startDate: string;
  endDate: string;
  recurrence?: { frequency: string; weekdays?: readonly number[] | null } | null;
}

/**
 * Other hours by weekday of an event as stored (JSON): those of the stored shape; anything else, none.
 * @param {unknown} stored Stored value.
 * @returns {WeekdayHours[]} Lines.
 */
export function readWeekdayHours(stored: unknown): WeekdayHours[] {
  const parsed = z.array(weekdayHoursSchema).safeParse(stored);
  return parsed.success ? parsed.data : [];
}

/**
 * Weekdays an event can give other hours to (« Horaires »): with hours, on a single day, repeated every week (or every
 * n weeks, or on even or odd weeks) on two weekdays at least, these weekdays; else none (all day, over several days,
 * another frequency, a single weekday).
 * @param {EventHoursFrame} event Event.
 * @returns {number[] | null} Weekdays, in order; none: no hours by weekday.
 */
export function eventHoursOffered(event: EventHoursFrame): number[] | null {
  const rule = event.recurrence;
  if (event.allDay || event.startDate !== event.endDate || rule?.frequency !== 'WEEKLY') return null;
  const days = ISO_WEEKDAYS.filter((day) => rule.weekdays?.includes(day));
  return days.length >= 2 ? days : null;
}

/**
 * Weekdays of the first hours of an event (its `startTime` and `endTime`): those offered that no other line chooses.
 * @param {readonly number[]} offered Weekdays offered (`eventHoursOffered`).
 * @param {readonly WeekdayHours[]} lines Other lines.
 * @returns {number[]} Weekdays, in order.
 */
export const firstHoursDays = (offered: readonly number[], lines: readonly WeekdayHours[]): number[] => offered.filter((day) => !lines.some((line) => line.weekdays.includes(day)));

/**
 * Hours of an occurrence of an event on a day of its rule: those of the line choosing its weekday, else its first
 * ones; none all day.
 * @param {EventHours} event Event.
 * @param {string} date Day of its rule (YYYY-MM-DD).
 * @returns {{ startTime: string | null, endTime: string | null }} Hours.
 */
export function eventHoursOn(event: EventHours, date: string): { startTime: string | null; endTime: string | null } {
  if (event.allDay) return { startTime: null, endTime: null };
  const weekday = weekdayOfDate(date);
  const line = event.weekdayHours?.find((item) => item.weekdays.includes(weekday));
  return line ? { startTime: line.startTime, endTime: line.endTime } : { startTime: event.startTime, endTime: event.endTime };
}

/**
 * Hours of an event as it is saved: the weekdays of its other lines kept to those offered (`eventHoursOffered`), a
 * line left without a day by them removed (a line not choosing any day yet stays: the input refuses it); its first
 * hours left without a day (each weekday chosen on another line), the first other line choosing some becomes them.
 * None offered any more (a single weekday left, another frequency, no repetition, several days): no other line, its
 * hours those of its remaining weekday (the single one of a weekly rule, else that of its `startDate`, the day of the
 * occurrence edited; `eventHoursOn`).
 * Never refused.
 * @param {EventHours & EventHoursFrame} event Event.
 * @returns {{ startTime: string | null, endTime: string | null, weekdayHours: WeekdayHours[] }} Hours.
 */
export function eventHoursKept(event: EventHours & EventHoursFrame): { startTime: string | null; endTime: string | null; weekdayHours: WeekdayHours[] } {
  const offered = eventHoursOffered(event);
  if (!offered) {
    const rule = event.recurrence;
    const single = rule?.frequency === 'WEEKLY' && rule.weekdays?.length === 1 ? rule.weekdays[0] : weekdayOfDate(event.startDate);
    const line = event.allDay ? undefined : event.weekdayHours?.find((item) => item.weekdays.includes(single));
    return { startTime: line ? line.startTime : event.startTime, endTime: line ? line.endTime : event.endTime, weekdayHours: [] };
  }
  const lines = (event.weekdayHours ?? []).flatMap((line) => {
    if (!line.weekdays.length) return [line];
    const weekdays = line.weekdays.filter((day) => offered.includes(day));
    return weekdays.length ? [{ ...line, weekdays }] : [];
  });
  const promoted = lines.findIndex((line) => line.weekdays.length);
  if (promoted >= 0 && !firstHoursDays(offered, lines).length) {
    const first = lines[promoted];
    return { startTime: first.startTime, endTime: first.endTime, weekdayHours: lines.filter((_, index) => index !== promoted) };
  }
  return { startTime: event.startTime, endTime: event.endTime, weekdayHours: lines };
}

/**
 * Other hours by weekday of a series moved by some days: each weekday moved as much (its rule turns the same way).
 * @param {readonly WeekdayHours[] | null | undefined} lines Lines.
 * @param {number} shift Days moved (negative: earlier).
 * @returns {WeekdayHours[]} Lines.
 */
export const shiftedWeekdayHours = (lines: readonly WeekdayHours[] | null | undefined, shift: number): WeekdayHours[] =>
  (lines ?? []).map((line) => ({ ...line, weekdays: line.weekdays.map((day) => ((((day - 1 + shift) % 7) + 7) % 7) + 1).sort((a, b) => a - b) }));

/**
 * Hours of an event changed on one day of its rule: the line choosing its weekday takes them, else its first hours (the
 * other lines unchanged).
 * @param {T} event Event.
 * @param {string} date Day of its rule (YYYY-MM-DD).
 * @param {{ startTime: string | null, endTime: string | null }} hours New hours of that day.
 * @returns {T} Event.
 */
export function withHoursOn<T extends EventHours>(event: T, date: string, hours: { startTime: string | null; endTime: string | null }): T {
  const weekday = weekdayOfDate(date);
  const at = event.weekdayHours?.findIndex((line) => line.weekdays.includes(weekday)) ?? -1;
  if (at < 0 || !hours.startTime || !hours.endTime) return { ...event, ...hours };
  const { startTime, endTime } = hours;
  return { ...event, weekdayHours: event.weekdayHours!.map((line, index) => (index === at ? { ...line, startTime, endTime } : line)) };
}

/**
 * Index of the first line of other hours choosing a weekday already chosen by an earlier line (`WEEKDAY_TWICE`);
 * none: -1.
 * @param {readonly WeekdayHours[]} lines Lines.
 * @returns {number} Index, or -1.
 */
export function weekdayTwiceAt(lines: readonly WeekdayHours[]): number {
  const seen = new Set<number>();
  return lines.findIndex((line) => {
    const twice = line.weekdays.some((day) => seen.has(day));
    line.weekdays.forEach((day) => seen.add(day));
    return twice;
  });
}
