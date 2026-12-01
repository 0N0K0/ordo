import { addDays, DAY_MINUTES, daysBetween, dayMinute, minutesToTime, type DayInterval, type TaskSpanKind } from '@ordo/shared';

/**
 * Local date and time of a minute of a day for the calendar (a minute past midnight: on the day after).
 * @param {string} day Day (YYYY-MM-DD).
 * @param {number} minutes Minutes from its midnight.
 * @returns {string} YYYY-MM-DDTHH:MM:00.
 */
export function calendarMinute(day: string, minutes: number): string {
  const { date, time } = dayMinute(day, minutes);
  return `${date}T${time}:00`;
}

/**
 * Words of a block past the end of its range: « Dépasse la plage de 09:00–12:00 ».
 * @param {DayInterval} range Range.
 * @returns {string} Words.
 */
export const overflowWords = (range: DayInterval): string => `Dépasse la plage de ${minutesToTime(range.start % DAY_MINUTES)}–${minutesToTime(range.end % DAY_MINUTES)}`;

/**
 * Dates of a task once the block of one of its days goes to another day: by as many days (its start and its end; its
 * start only when it goes on up to a date it does not hold), or its latest acceptable date on that day.
 * @param {{ startDate: string | null, endDate: string | null }} task Task.
 * @param {TaskSpanKind | 'deadline'} part What placed the block: its span, or its latest acceptable date.
 * @param {string} from Day of the block.
 * @param {string} to Day it goes to.
 * @returns {{ startDate?: string, endDate?: string, deadline?: string }} Dates changed.
 */
export function taskDatesMoved(task: { startDate: string | null; endDate: string | null }, part: TaskSpanKind | 'deadline', from: string, to: string): { startDate?: string; endDate?: string; deadline?: string } {
  if (part === 'deadline') return { deadline: to };
  /**
   * A date moved by as many days as the block.
   * @param {string} date Date.
   * @returns {string} Date.
   */
  const shift = (date: string) => addDays(date, daysBetween(from, to));
  if (task.startDate && (part === 'open' || !task.endDate)) return { startDate: shift(task.startDate) };
  if (task.startDate && task.endDate) return { startDate: shift(task.startDate), endDate: shift(task.endDate) };
  return task.endDate ? { endDate: shift(task.endDate) } : {};
}

/**
 * Days of a span within the period shown.
 * @param {string} start First day.
 * @param {string} end Last day (included).
 * @param {{ from: string, to: string }} period Period shown.
 * @returns {string[]} Days, in order.
 */
export function daysWithin(start: string, end: string, period: { from: string; to: string }): string[] {
  const days: string[] = [];
  for (let day = start < period.from ? period.from : start; day <= end && day <= period.to; day = addDays(day, 1)) days.push(day);
  return days;
}
