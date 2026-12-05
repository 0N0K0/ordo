import { DEFAULT_RECURRENCE, occurrenceDates, type Recurrence } from '../src/dates/recurrence';
import { addDays, weekdayOfDate } from '../src/dates/days';
import { normalizedExceptions, skippedExceptions } from '../src/dates/rule-exceptions';

/** Fields of a test rule, and periods of days off: each day of them the rule may fall on « supprimé ». */
export type RuleFields = Partial<Recurrence> & { daysOff?: readonly { from: string; to: string }[] };

/**
 * Recurrence rule for a test: every week on the weekday of its first date, with some fields changed (its exceptions,
 * those of its item, read in order of their day), and the days off it may fall on « supprimés » (5000 at most).
 * @param {RuleFields} fields Fields changed, and days off.
 * @returns {Recurrence} Rule.
 */
export const rule = ({ daysOff = [], ...fields }: RuleFields): Recurrence => {
  const read = { ...DEFAULT_RECURRENCE, ...fields };
  // A day it may fall on, whatever its first date: daily, or one of its weekdays (weekly).
  const mayFall = (day: string) => read.frequency === 'DAILY' || (read.frequency === 'WEEKLY' && (!read.weekdays.length || read.weekdays.includes(weekdayOfDate(day))));
  const off: string[] = [];
  for (const { from, to } of daysOff) {
    const last = read.until && read.until < to ? read.until : to;
    for (let day = from; day <= last; day = addDays(day, 1)) if (mayFall(day)) off.push(day);
  }
  return { ...read, exceptions: normalizedExceptions([...(fields.exceptions ?? []), ...skippedExceptions(off.slice(0, 5000))]) };
};

/**
 * Every occurrence of a rule from its first date, over about two years (enough for the series of the tests).
 * @param {Recurrence} recurrence Rule.
 * @param {string} start First date.
 * @returns {string[]} Dates.
 */
export const allDates = (recurrence: Recurrence, start: string): string[] => occurrenceDates(recurrence, start, start, '2028-12-31');
