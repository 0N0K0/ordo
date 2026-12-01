import { z } from 'zod';
import { daysBetween, weekdayOfDate } from '../dates/days';
import { timeOfDaySchema, timeToMinutes } from '../dates/times';
import { DAY_MINUTES } from '../dates/time-slot';
import { chosenWeekdaysSchema, ISO_WEEKDAYS, NO_WEEKDAY_CHOSEN, WEEKDAY_LABELS } from '../dates/weeks';

/**
 * Other hours of an event on some weekdays (« Horaires »), after its first ones (its `startTime` and `endTime`, those of
 * the days no other line chooses): its weekdays, 1 (Monday) to 7, at least one, and its start and end (Paris time); an
 * end not after the start is on the next day (a night, « 22:00–01:00 »; the same time: 24 hours), as the nights of the
 * moments of a routine.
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
  recurrence?: { frequency: string; weekdays?: readonly number[] | null; interval?: number; weekParity?: string | null } | null;
}

/** Hours of a day of an event: its start, its end, and the days from its start to its end (null: those of the event). */
export interface DayHours {
  startTime: string | null;
  endTime: string | null;
  endDays: number | null;
}

/**
 * Days from the start of a line of hours to its end: 1 when its end is not after its start (a night), else 0.
 * @param {{ startTime: string, endTime: string }} line Line.
 * @returns {number} Days.
 */
export const lineEndDays = (line: { startTime: string; endTime: string }): number => (timeToMinutes(line.endTime) <= timeToMinutes(line.startTime) ? 1 : 0);

/**
 * Minutes of a line of hours, from its start to its end (a night up to the next day; the same time: 24 hours).
 * @param {{ startTime: string, endTime: string }} line Line.
 * @returns {number} Minutes.
 */
export const lineMinutes = (line: { startTime: string; endTime: string }): number => timeToMinutes(line.endTime) - timeToMinutes(line.startTime) + lineEndDays(line) * DAY_MINUTES;

/**
 * Index of the line of other hours choosing the weekday of a day; none: -1 (its first hours).
 * @param {EventHours} event Event.
 * @param {string} date Day (YYYY-MM-DD).
 * @returns {number} Index, or -1.
 */
export function weekdayLineAt(event: EventHours, date: string): number {
  const weekday = weekdayOfDate(date);
  return event.weekdayHours?.findIndex((line) => line.weekdays.includes(weekday)) ?? -1;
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
 * Weekdays an event can give other hours to (« Horaires »): with hours, ending the same day or the next one, repeated
 * every week (or every n weeks, or on even or odd weeks) on two weekdays at least, these weekdays; else none (all day,
 * ending later, another frequency, a single weekday).
 * @param {EventHoursFrame} event Event.
 * @returns {number[] | null} Weekdays, in order; none: no hours by weekday.
 */
export function eventHoursOffered(event: EventHoursFrame): number[] | null {
  const rule = event.recurrence;
  if (event.allDay || daysBetween(event.startDate, event.endDate) > 1 || rule?.frequency !== 'WEEKLY') return null;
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
 * Hours of an occurrence of an event on a day of its rule: those of the line choosing its weekday (its end the next
 * day for a night, `endDays`), else its first ones (`endDays` null: the days of the event); none all day.
 * @param {EventHours} event Event.
 * @param {string} date Day of its rule (YYYY-MM-DD).
 * @returns {DayHours} Hours.
 */
export function eventHoursOn(event: EventHours, date: string): DayHours {
  if (event.allDay) return { startTime: null, endTime: null, endDays: null };
  const line = event.weekdayHours?.[weekdayLineAt(event, date)];
  return line ? { startTime: line.startTime, endTime: line.endTime, endDays: lineEndDays(line) } : { startTime: event.startTime, endTime: event.endTime, endDays: null };
}

/**
 * Hours of an event as it is saved: the weekdays of its other lines kept to those offered (`eventHoursOffered`), a
 * line left without a day by them removed (a line not choosing any day yet stays: the input refuses it); its first
 * hours left without a day (each weekday chosen on another line), the first other line choosing some becomes them.
 * None offered any more (a single weekday left, another frequency, no repetition, ending later): no other line, its
 * hours those of its remaining weekday (the single one of a weekly rule, else that of its `startDate`, the day of the
 * occurrence edited; `eventHoursOn`). A line that becomes the first hours gives its days too (`endDays`: the next day
 * for a night). Never refused.
 * @param {EventHours & EventHoursFrame} event Event.
 * @returns {{ startTime: string | null, endTime: string | null, endDays: number, weekdayHours: WeekdayHours[] }} Hours, and the days from its start to its end.
 */
export function eventHoursKept(event: EventHours & EventHoursFrame): { startTime: string | null; endTime: string | null; endDays: number; weekdayHours: WeekdayHours[] } {
  const offered = eventHoursOffered(event);
  const own = { startTime: event.startTime, endTime: event.endTime, endDays: daysBetween(event.startDate, event.endDate) };
  /**
   * A line as the first hours.
   * @param {WeekdayHours} line Line.
   * @returns {{ startTime: string, endTime: string, endDays: number }} Hours.
   */
  const firstOf = (line: WeekdayHours) => ({ startTime: line.startTime, endTime: line.endTime, endDays: lineEndDays(line) });
  if (!offered) {
    const rule = event.recurrence;
    const single = rule?.frequency === 'WEEKLY' && rule.weekdays?.length === 1 ? rule.weekdays[0] : weekdayOfDate(event.startDate);
    const line = event.allDay ? undefined : event.weekdayHours?.find((item) => item.weekdays.includes(single));
    return { ...(line ? firstOf(line) : own), weekdayHours: [] };
  }
  const lines = (event.weekdayHours ?? []).flatMap((line) => {
    if (!line.weekdays.length) return [line];
    const weekdays = line.weekdays.filter((day) => offered.includes(day));
    // Unchanged: the same line (a form keeps its fields).
    if (weekdays.length === line.weekdays.length) return [line];
    return weekdays.length ? [{ ...line, weekdays }] : [];
  });
  const promoted = lines.findIndex((line) => line.weekdays.length);
  if (promoted >= 0 && !firstHoursDays(offered, lines).length) return { ...firstOf(lines[promoted]), weekdayHours: lines.filter((_, index) => index !== promoted) };
  return { ...own, weekdayHours: lines };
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
 * Hours of an event changed on one day of its rule: the line choosing its weekday takes them (a night when its end is
 * not after its start; the days of the event unchanged), else its first hours (the other lines unchanged; the caller
 * gives their days).
 * @param {T} event Event.
 * @param {string} date Day of its rule (YYYY-MM-DD).
 * @param {{ startTime: string | null, endTime: string | null }} hours New hours of that day.
 * @returns {T} Event.
 */
export function withHoursOn<T extends EventHours>(event: T, date: string, hours: { startTime: string | null; endTime: string | null }): T {
  const at = weekdayLineAt(event, date);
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

/** Hours of a weekday of an event in an overlap of its « Horaires »: the weekday, its start and its end. */
export interface WeekdayHoursSpan {
  weekday: number;
  startTime: string;
  endTime: string;
}

/**
 * Overlaps of the « Horaires » of an event: a day whose hours end after those of the next weekday of its rule start
 * (a night on Thursday 22:00–01:00 and Friday 00:30–02:00); Sunday to Monday only every week. Told, never refused.
 * @param {EventHours & EventHoursFrame} event Event.
 * @returns {[WeekdayHoursSpan, WeekdayHoursSpan][]} Pairs of days, in the order of the week.
 */
export function weekdayHoursOverlaps(event: EventHours & EventHoursFrame): [WeekdayHoursSpan, WeekdayHoursSpan][] {
  const offered = eventHoursOffered(event);
  if (!offered || !event.weekdayHours?.length || !event.startTime || !event.endTime) return [];
  const span = daysBetween(event.startDate, event.endDate);
  const rule = event.recurrence;
  const everyWeek = (rule?.interval ?? 1) === 1 && !rule?.weekParity;
  /**
   * Hours of a weekday, and the minutes from its midnight to its end.
   * @param {number} weekday Weekday.
   * @returns {{ hours: WeekdayHoursSpan, start: number, end: number }} Hours.
   */
  const hoursOf = (weekday: number) => {
    const line = event.weekdayHours!.find((item) => item.weekdays.includes(weekday));
    const startTime = line ? line.startTime : event.startTime!;
    const endTime = line ? line.endTime : event.endTime!;
    const days = line ? lineEndDays(line) : span;
    return { hours: { weekday, startTime, endTime }, start: timeToMinutes(startTime), end: days * DAY_MINUTES + timeToMinutes(endTime) };
  };
  return offered.flatMap((weekday): [WeekdayHoursSpan, WeekdayHoursSpan][] => {
    const next = (weekday % 7) + 1;
    if (!offered.includes(next) || (next === 1 && !everyWeek)) return [];
    const day = hoursOf(weekday);
    const after = hoursOf(next);
    return day.end > DAY_MINUTES + after.start ? [[day.hours, after.hours]] : [];
  });
}

/**
 * Warning of overlapping « Horaires » (`weekdayHoursOverlaps`): « Des horaires se chevauchent : le jeudi 22:00–01:00
 * et le vendredi 00:30–02:00. »; null without any.
 * @param {readonly [WeekdayHoursSpan, WeekdayHoursSpan][]} overlaps Overlaps.
 * @returns {string | null} Message.
 */
export function weekdayHoursOverlapWarning(overlaps: readonly [WeekdayHoursSpan, WeekdayHoursSpan][]): string | null {
  if (!overlaps.length) return null;
  const text = (hours: WeekdayHoursSpan) => `le ${WEEKDAY_LABELS[hours.weekday - 1]} ${hours.startTime}–${hours.endTime}`;
  return `Des horaires se chevauchent : ${overlaps.map(([day, next]) => `${text(day)} et ${text(next)}`).join(' ; ')}.`;
}
