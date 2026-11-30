import type { z } from 'zod';
import { DEFAULT_RECURRENCE, occurrenceDates, recurrenceSchema, type Recurrence } from '../src/dates/recurrence';

/**
 * Fields of a test rule, with what a stored rule may still have: former paused periods, plain days as exceptions,
 * former changes of an alarm.
 */
export type RuleFields = Partial<Omit<Recurrence, 'exceptions'>> & Pick<Partial<z.input<typeof recurrenceSchema>>, 'exceptions' | 'pauses' | 'changed'>;

/**
 * Recurrence rule for a test: every week on the weekday of its first date, with some fields changed; a rule with
 * former fields (pauses, plain days, changes of an alarm) read as a stored rule is.
 * @param {RuleFields} fields Fields changed.
 * @returns {Recurrence} Rule.
 */
export const rule = (fields: RuleFields): Recurrence =>
  fields.pauses || fields.changed || fields.exceptions?.some((entry) => typeof entry === 'string')
    ? recurrenceSchema.parse({ ...DEFAULT_RECURRENCE, ...fields })
    : ({ ...DEFAULT_RECURRENCE, ...fields } as Recurrence);

/**
 * Every occurrence of a rule from its first date, over about two years (enough for the series of the tests).
 * @param {Recurrence} recurrence Rule.
 * @param {string} start First date.
 * @returns {string[]} Dates.
 */
export const allDates = (recurrence: Recurrence, start: string): string[] => occurrenceDates(recurrence, start, start, '2028-12-31');
