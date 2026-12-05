import { dayInMonth, dayOfMonthOf, daysInMonth, lastDayOfMonth } from './months';
import { z } from 'zod';
import { addDays, DAY_MS, formatDay, isoWeek, isoWeekday, isoWeekHasParity, isoWeeksInYear, isoYear, monthOfYear, parseDay, WEEK_PARITIES, weekdayOfDate, yearOfDay, type WeekParity } from './days';
import { daySchema } from './times';
import {
  notTakingPlaceDays,
  exceptionDays,
  exceptionOn,
  legacyRuleChangeSchema,
  mappedExceptions,
  MAX_RULE_CHANGES,
  MAX_RULE_EXCEPTIONS,
  normalizedExceptions,
  shiftedException,
  refineExceptionLimits,
  ruleExceptions,
  skippedDays,
  skippedExceptions,
  storedExceptions,
  storedRuleExceptionSchema,
  withExceptions,
  withoutExceptions,
  type RuleException,
  type RuleExceptionKind,
} from './rule-exceptions';
import { endAfter, UserError } from '../core/rules';
import { groupBy } from '../core/collections';

export const RECURRENCE_FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

/**
 * How long each occurrence of a repetition lasts, from its first day: days, weeks (to the end of the last one), months
 * (to the end of the last one), or up to a day of the month (and of a month of the year), a week of the year or a month
 * of the year (the next one when it comes before).
 */
export const DURATION_UNITS = ['DAYS', 'WEEKS', 'MONTHS', 'TO_DAY', 'TO_WEEK', 'TO_MONTH'] as const;
export type DurationUnit = (typeof DURATION_UNITS)[number];

/** Day number of the last day of the month, whatever its length (31, 30, 29 or 28): rules, durations, « Ouverture ». */
export const LAST_DAY = -1;

/** A day of the month (1 to 31), or -1 its last day (`LAST_DAY`: the 31st, 30th, 29th or 28th). */
export const monthDaySchema = z.union([z.literal(-1), z.number().int().min(1).max(31)]);

const occurrenceDurationSchema = z.object({
  unit: z.enum(DURATION_UNITS).default('DAYS'),
  /** DAYS, WEEKS, MONTHS: how many. */
  count: z.number().int().min(1, 'Au moins 1.').max(366, '366 au plus.').default(1),
  /** TO_DAY: last day number (the last day of a shorter month), or -1 the last day of the month (`LAST_DAY`). */
  day: monthDaySchema.nullable().default(null),
  /** TO_DAY: its month (none: the same month, or the next one); TO_MONTH: last month. */
  month: z.number().int().min(1).max(12).nullable().default(null),
  /** TO_WEEK: last ISO week. */
  week: z.number().int().min(1).max(53).nullable().default(null),
});
export type Duration = z.infer<typeof occurrenceDurationSchema>;

/** A single day. */
export const ONE_DAY: Duration = { unit: 'DAYS', count: 1, day: null, month: null, week: null };

/** Days of an occurrence, both included. */
export interface Span {
  start: string;
  end: string;
}

/**
 * Sunday ending the ISO week of a given number in the ISO year of a date, or of the next ISO year when that week
 * comes before the date's.
 * @param {string} date YYYY-MM-DD.
 * @param {number} week ISO week number.
 * @returns {string} Sunday.
 */
function endOfIsoWeek(date: string, week: number): string {
  const sunday = addDays(date, 7 - weekdayOfDate(date));
  for (let candidate = sunday, scanned = 0; scanned < 60; candidate = addDays(candidate, 7), scanned += 1) {
    if (isoWeek(candidate) === week) return candidate;
  }
  return sunday;
}

/**
 * Last day of an occurrence started on a date.
 * @param {Duration} duration Duration.
 * @param {string} start First day.
 * @returns {string} Last day, included.
 */
export function spanEnd(duration: Duration, start: string): string {
  const year = yearOfDay(start);
  const month = monthOfYear(start);
  switch (duration.unit) {
    case 'DAYS':
      return addDays(start, duration.count - 1);
    case 'WEEKS':
      return addDays(start, 7 - weekdayOfDate(start) + 7 * (duration.count - 1));
    case 'MONTHS': {
      // 1 month: to the end of the first day's month (as 1 week: to the end of its week).
      const last = month - 1 + duration.count - 1;
      return dayInMonth(year + Math.floor(last / 12), (last % 12) + 1, 31);
    }
    case 'TO_DAY': {
      // The last day of the month: the 31st, kept within the month.
      const day = duration.day === LAST_DAY ? 31 : (duration.day ?? dayOfMonthOf(start));
      if (duration.month !== null) {
        const end = dayInMonth(year, duration.month, day);
        return end >= start ? end : dayInMonth(year + 1, duration.month, day);
      }
      const end = dayInMonth(year, month, day);
      return end >= start ? end : dayInMonth(month === 12 ? year + 1 : year, (month % 12) + 1, day);
    }
    case 'TO_WEEK':
      return endOfIsoWeek(start, duration.week ?? 1);
    case 'TO_MONTH': {
      const to = duration.month ?? month;
      return dayInMonth(to >= month ? year : year + 1, to, 31);
    }
  }
}

/**
 * Longest an occurrence can last, in days (how far back an occurrence covering a day may have started).
 * @param {Duration} duration Duration.
 * @returns {number} Days.
 */
export function maxSpanDays(duration: Duration): number {
  switch (duration.unit) {
    case 'DAYS':
      return duration.count;
    case 'WEEKS':
      return 7 * duration.count;
    case 'MONTHS':
      return 31 * duration.count;
    default:
      return 372;
  }
}

/** Refusal of a number of even or odd weeks on a rule that has none. */
export const PARITY_INTERVAL_REFUSAL = 'Toutes les n semaines paires ou impaires : choisissez d’abord les semaines paires ou impaires.';
/** Refusal of an even or odd week of the month outside a monthly rule by weekday. */
export const WEEKDAY_PARITY_REFUSAL = 'Une semaine paire ou impaire du mois va seulement avec « Un jour de semaine du mois », chaque mois.';
/** Refusal of a 4th even or odd week of the month: a month has 3 of them at most. */
export const FOURTH_PARITY_WEEK_REFUSAL = 'Un mois n’a jamais de 4e semaine paire ou impaire : choisissez la 1re, la 2e, la 3e ou la dernière.';

/** Former paused period of a rule (dates included), read to turn it into exceptions. */
const legacyPauseSchema = z.object({ from: daySchema(), to: daySchema() }).refine(...endAfter('from', 'to'));

/**
 * Whether a day may be an occurrence of a rule whatever its first date: its listed weekdays, and its chosen day of the
 * month, weekday, month and week. Narrows the days of a former pause turned into exceptions.
 * @param {{ frequency: RecurrenceFrequency, weekdays: number[], monthlyMode: string, monthDay?: number | null, weekday?: number | null, month?: number | null, week?: number | null }} rule Rule.
 * @param {string} day YYYY-MM-DD.
 * @returns {boolean} It may be.
 */
function mayOccurOn(
  rule: { frequency: RecurrenceFrequency; weekdays: number[]; monthlyMode: string; monthDay?: number | null; weekday?: number | null; month?: number | null; week?: number | null },
  day: string,
): boolean {
  if (rule.frequency === 'WEEKLY') return !rule.weekdays.length || rule.weekdays.includes(weekdayOfDate(day));
  if (rule.frequency === 'DAILY') return true;
  // Yearly by a weekday of an ISO week: its week and weekday, when chosen.
  if (rule.frequency === 'YEARLY' && rule.monthlyMode === 'WEEK') return (!rule.week || isoWeek(day) === rule.week) && (!rule.weekday || weekdayOfDate(day) === rule.weekday);
  if (rule.frequency === 'YEARLY' && rule.month && monthOfYear(day) !== rule.month) return false;
  // By a weekday of the month: that weekday, when chosen.
  if (rule.monthlyMode === 'WEEKDAY') return !rule.weekday || weekdayOfDate(day) === rule.weekday;
  // By a day number (any other mode): that day, when chosen.
  if (!rule.monthDay) return true;
  const last = daysInMonth(yearOfDay(day), monthOfYear(day));
  return dayOfMonthOf(day) === (rule.monthDay === LAST_DAY ? last : Math.min(rule.monthDay, last));
}

/**
 * Exceptions of a rule with the days of its former pauses added (those that may be occurrences, `mayOccurOn`), in
 * order, `MAX_RULE_EXCEPTIONS` at most: past that, the last paused days are left out (they occur again).
 * @param {Parameters<typeof mayOccurOn>[0] & { exceptions: readonly RuleException[], until: string | null }} rule Rule (its end bounds the days).
 * @param {readonly { from: string, to: string }[]} pauses Former pauses.
 * @returns {RuleException[]} Exceptions.
 */
function withPausedDays(rule: Parameters<typeof mayOccurOn>[0] & { exceptions: readonly RuleException[]; until: string | null }, pauses: readonly { from: string; to: string }[]): RuleException[] {
  // eslint-disable-next-line no-restricted-syntax -- the reader itself.
  const taken = new Set(rule.exceptions.map((exception) => exception.date));
  const added: string[] = [];
  // « Rien » counted alone (an occurrence changed alone does not count).
  // eslint-disable-next-line no-restricted-syntax -- the reader itself.
  const skipped = rule.exceptions.filter((exception) => exception.kind === 'NONE').length;
  for (const pause of [...pauses].sort((a, b) => a.from.localeCompare(b.from))) {
    // Past the end of the rule, no occurrence to take away.
    const to = rule.until && rule.until < pause.to ? rule.until : pause.to;
    for (let day = pause.from; day <= to && skipped + added.length < MAX_RULE_EXCEPTIONS; day = addDays(day, 1)) {
      if (!taken.has(day) && mayOccurOn(rule, day)) {
        taken.add(day);
        added.push(day);
      }
    }
  }
  // eslint-disable-next-line no-restricted-syntax -- the reader itself.
  return normalizedExceptions([...rule.exceptions, ...skippedExceptions(added)]);
}

/**
 * Repetition of an event or a task, computed on calendar dates (from its first date).
 * Its exceptions (days without their occurrence) do not occur, and do not count in `count`.
 */
export const recurrenceSchema = z
  .object({
    frequency: z.enum(RECURRENCE_FREQUENCIES),
    /** Every n days / weeks / months / years. */
    interval: z.number().int().min(1, 'Au moins 1.').max(999, '999 maximum.'),
    /** Weekly: days, 1 (Monday) to 7 (Sunday); empty: the weekday of the first date. */
    weekdays: z.array(z.number().int().min(1).max(7)).max(7),
    /** Weekly: only on even or odd ISO weeks (instead of every n weeks, `interval` then unused); null: every n weeks. */
    weekParity: z.enum(WEEK_PARITIES).nullable().default(null),
    /**
     * Weekly on even or odd weeks: one of those weeks out of n, counted from the first one of the series (the week of
     * its first date, or the next one when it has not that parity); none: every one of them.
     */
    parityInterval: z.number().int().min(1, 'Au moins 1.').max(999, '999 maximum.').nullish(),
    /**
     * Weekly on even or odd weeks, moved with its occurrences by a number of weeks (negative: earlier): its weeks are
     * its former ones moved as much, counted in their order (`weekParity` is the parity they have outside the weeks
     * around a week 53, swapped for an odd number); none: its weeks as they are.
     */
    parityShift: z.number().int().nullish(),
    /**
     * Monthly and yearly: same day number (the 14th), or same weekday of the month (the 2nd Tuesday, the first Saturday
     * of April); yearly only: same weekday of the same ISO week (the Monday of week 51).
     */
    monthlyMode: z.enum(['DAY', 'WEEKDAY', 'WEEK']),
    /**
     * Values of the monthly and yearly modes, chosen (prefilled from the first date); none: those of the first date
     * (rules saved before they could be chosen). DAY: the day number (the last day of a shorter month), or -1 the last
     * day of every month (`LAST_DAY`: the 31st, 30th, 29th or 28th), and the month (yearly); WEEKDAY: the nth (1 to 4,
     * -1 the last) weekday, and the month (yearly); WEEK: the weekday of the ISO week.
     */
    monthDay: monthDaySchema.nullish(),
    position: z.union([z.literal(-1), z.number().int().min(1).max(4)]).nullish(),
    weekday: z.number().int().min(1).max(7).nullish(),
    month: z.number().int().min(1).max(12).nullish(),
    week: z.number().int().min(1).max(53).nullish(),
    /**
     * Monthly by weekday: the nth (1 to 3, -1 the last) of that weekday among those of the even or odd ISO weeks of
     * the month (« le mardi de la 1re semaine paire »); none: among all of them.
     */
    weekdayParity: z.enum(WEEK_PARITIES).nullish(),
    /** Last date, included. */
    until: daySchema().nullable(),
    /** Number of occurrences that take place (those deleted or cancelled take none). */
    count: z.number().int().min(1, 'Au moins 1.').max(9999, '9 999 maximum.').nullable(),
    /**
     * Exceptions, one per day of the rule: « rien », « annulée » or « modifiée » (`ruleExceptionSchema`); a plain day
     * (saved before the kinds) is « rien ». Read through `ruleExceptions` / `skippedDays`, never by hand.
     */
    exceptions: z
      .array(storedRuleExceptionSchema)
      .max(MAX_RULE_EXCEPTIONS + MAX_RULE_CHANGES)
      .default([]),
    /** Former occurrences of an alarm changed alone (read only): turned into exceptions, never written again. */
    changed: z.array(legacyRuleChangeSchema).max(MAX_RULE_CHANGES).optional(),
    /** How long each occurrence lasts from its first day (none: a day, or the length of the event). */
    duration: occurrenceDurationSchema.nullish(),
    /** Former paused periods (read only): turned into exceptions, never written again. */
    pauses: z.array(legacyPauseSchema).max(100).optional(),
  })
  .refine((rule) => rule.until === null || rule.count === null, 'Choisissez une date de fin ou un nombre d’occurrences.')
  .superRefine((rule, context) => {
    // « Rien » and changed alone counted apart (the former changes of an alarm among the latter).
    // eslint-disable-next-line no-restricted-syntax -- the reader itself.
    refineExceptionLimits(rule.exceptions, context, ['exceptions'], rule.changed?.length ?? 0);
    if ((rule.parityInterval ?? 1) > 1 && !(rule.frequency === 'WEEKLY' && rule.weekParity)) {
      context.addIssue({ code: 'custom', path: ['parityInterval'], message: PARITY_INTERVAL_REFUSAL });
    }
    if (!rule.weekdayParity) return;
    if (rule.frequency !== 'MONTHLY' || rule.monthlyMode !== 'WEEKDAY') context.addIssue({ code: 'custom', path: ['weekdayParity'], message: WEEKDAY_PARITY_REFUSAL });
    else if (rule.position === 4) context.addIssue({ code: 'custom', path: ['position'], message: FOURTH_PARITY_WEEK_REFUSAL });
  })
  .transform(({ pauses, changed, ...stored }) => {
    const rule = { ...stored, exceptions: normalizedExceptions(stored.exceptions, changed) };
    // eslint-disable-next-line no-restricted-syntax -- the reader itself.
    return pauses?.length ? { ...rule, exceptions: withPausedDays(rule, pauses) } : rule;
  });
export type Recurrence = z.output<typeof recurrenceSchema>;

/**
 * Whether a rule repeats on the last day of the month (monthly), or of its month (yearly).
 * @param {Recurrence | null | undefined} rule Rule.
 * @returns {boolean} On the last day.
 */
export const isLastDayRule = (rule: Recurrence | null | undefined): boolean =>
  Boolean(rule && (rule.frequency === 'MONTHLY' || rule.frequency === 'YEARLY') && rule.monthlyMode === 'DAY' && rule.monthDay === LAST_DAY);

/** Refusal of a rule on the last day of the month moved without its new rule: not decided for the user. */
export const LAST_DAY_MOVE_REFUSAL = 'Cette répétition tombe le dernier jour du mois : choisissez sa nouvelle règle pour la déplacer.';

/**
 * Validated recurrence rule stored in JSON, or null (none, or invalid).
 * @param {unknown} value JSON value.
 * @returns {Recurrence | null} Rule.
 */
export function storedRecurrence(value: unknown): Recurrence | null {
  const parsed = recurrenceSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** A rule as an item stores it: its rhythm alone (frequency, days, end), its exceptions kept apart with the item. */
export type StoredRhythm = Omit<Recurrence, 'exceptions'>;

/** Repetitions read (`storedRepetition`), by their stored rule and their stored exceptions (or `NO_EXCEPTIONS`). */
const repetitionsRead = new WeakMap<object, WeakMap<object, Recurrence | null>>();

/** Key of a repetition read without exceptions stored (none, or not an object). */
const NO_EXCEPTIONS = {};

/**
 * Repetition of an item that keeps its exceptions apart (an alarm, a forecast, a recurring invoice): its rule as
 * stored (its rhythm alone) read with the exceptions of the item, what every reader of its occurrences gets. Anything
 * of an exception left in the stored rule is not read.
 * @param {unknown} recurrence Rule as stored (JSON).
 * @param {unknown} exceptions Exceptions of the item as stored (JSON).
 * @returns {Recurrence | null} Rule with its exceptions, none without a rule.
 */
export function storedRepetition(recurrence: unknown, exceptions: unknown): Recurrence | null {
  // Read once per stored rule and exceptions (the same row read again: its days « supprimés », « annulés » kept).
  const known = typeof recurrence === 'object' && recurrence !== null ? repetitionsRead.get(recurrence) : undefined;
  const key = typeof exceptions === 'object' && exceptions !== null ? exceptions : NO_EXCEPTIONS;
  if (known?.has(key)) return known.get(key)!;
  const rule = storedRecurrence(recurrence);
  const read = rule && withExceptions(rule, storedExceptions(exceptions));
  if (typeof recurrence === 'object' && recurrence !== null) {
    const byExceptions = known ?? new WeakMap<object, Recurrence | null>();
    byExceptions.set(key, read);
    repetitionsRead.set(recurrence, byExceptions);
  }
  return read;
}


/**
 * A rule read with its exceptions (`storedRepetition`) split back as an item that keeps them apart sends them: its
 * rhythm alone, and its exceptions.
 * @param {Recurrence} rule Rule with its exceptions.
 * @returns {{ recurrence: StoredRhythm, exceptions: RuleException[] }} Rule and exceptions.
 */
export function ruleApart(rule: Recurrence): { recurrence: StoredRhythm; exceptions: RuleException[] } {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out: exceptions are kept apart.
  const { exceptions, ...rhythm } = rule;
  return { recurrence: rhythm, exceptions: [...ruleExceptions(rule)] };
}

/**
 * A rule and the exceptions of its item as the item stores them (`storedRepetition` reads them back): the rule's
 * rhythm alone, and its exceptions still days of it (`prunedExceptions`). Anything of an exception sent in the rule
 * is left out.
 * @param {Recurrence} rule Rule (its rhythm).
 * @param {readonly RuleException[]} exceptions Exceptions of the item.
 * @param {string} start First day it counts from.
 * @returns {{ recurrence: StoredRhythm, exceptions: RuleException[] }} Rule and exceptions to store.
 */
export const repetitionApart = (rule: Recurrence, exceptions: readonly RuleException[], start: string): { recurrence: StoredRhythm; exceptions: RuleException[] } =>
  ruleApart(prunedExceptions(withExceptions(rule, exceptions), start));

/**
 * Whether the occurrences of a rule depend on the day it counts from: every n days / weeks / months / years (n > 1),
 * every n even or odd weeks (n > 1), or a number of occurrences.
 * @param {Recurrence | null} rule Rule (none: a single occurrence).
 * @returns {boolean} It counts from a day.
 */
export const ruleCountsFromDay = (rule: Recurrence | null): boolean =>
  Boolean(rule && ((rule.frequency === 'WEEKLY' && rule.weekParity ? (rule.parityInterval ?? 1) > 1 : rule.interval > 1) || rule.count !== null));

/**
 * Periods (days, weeks, months, years) after which the rhythm of a rule comes back: its interval; weekly on even or
 * odd weeks, two weeks per week of that parity (about: a year of 53 weeks has two odd weeks in a row). Sizes the
 * scans that look for an occurrence.
 * @param {Recurrence} rule Rule.
 * @returns {number} Periods.
 */
export const rhythmInterval = (rule: Recurrence): number => (rule.frequency === 'WEEKLY' && rule.weekParity ? 2 * (rule.parityInterval ?? 1) : rule.interval);

/** Default rule for a first date: every week on its weekday. */
export const DEFAULT_RECURRENCE: Recurrence = {
  frequency: 'WEEKLY',
  interval: 1,
  weekdays: [],
  weekParity: null,
  monthlyMode: 'DAY',
  until: null,
  count: null,
  exceptions: [],
};

/** Every day: the rule of a new routine (and of a task turned into a routine). */
export const DAILY_RECURRENCE: Recurrence = { ...DEFAULT_RECURRENCE, frequency: 'DAILY' };

/**
 * ISO week number of a date (1 to 53; the week of January 4th is the first one).
 * @param {Date} date UTC date.
 * @returns {number} Week number.
 */
function weekOfYear(date: Date): number {
  return isoWeek(formatDay(date));
}

/**
 * Weekday of the month of a date: 1 to 4, or -1 when it is the last one of the month.
 * @param {Date} date UTC date.
 * @returns {number} Position.
 */
function weekdayPosition(date: Date): number {
  if (date.getUTCDate() + 7 > daysInMonth(date.getUTCFullYear(), date.getUTCMonth() + 1)) return -1;
  return Math.ceil(date.getUTCDate() / 7);
}

/**
 * The other parity: odd for even, even for odd.
 * @param {WeekParity} parity Parity.
 * @returns {WeekParity} Other parity.
 */
const otherParity = (parity: WeekParity): WeekParity => (parity === 'EVEN' ? 'ODD' : 'EVEN');

/**
 * Weeks of a parity counted in half the weeks of an ISO year up to a week: even weeks 2, 4…; odd weeks 1, 3…
 * @param {number} weeks Last week counted (52 or 53: the whole year).
 * @param {WeekParity} parity Parity.
 * @returns {number} Weeks.
 */
const weeksOfParity = (weeks: number, parity: WeekParity): number => (parity === 'EVEN' ? Math.floor(weeks / 2) : Math.ceil(weeks / 2));

/**
 * Weeks of a parity from the first ISO week of an ISO year up to the week of a date, that week included.
 * @param {string} date YYYY-MM-DD.
 * @param {WeekParity} parity Parity.
 * @param {number} fromYear ISO year counted from (that of the date or before).
 * @returns {number} Weeks.
 */
function parityWeeksUpTo(date: string, parity: WeekParity, fromYear: number): number {
  let count = 0;
  for (let year = fromYear; year < isoYear(date); year += 1) count += weeksOfParity(isoWeeksInYear(year), parity);
  return count + weeksOfParity(isoWeek(date), parity);
}

/**
 * Weeks of a parity from the first one of a series (the week of its first date, or the next one when it has not that
 * parity) to the week of a date of that parity: 0 for that first one, 1 for the next one of that parity… (week 53 and
 * week 1 both odd follow each other).
 * @param {string} start First date of the series.
 * @param {string} date Date, in a week of that parity, not before the week of the first date.
 * @param {WeekParity} parity Parity.
 * @returns {number} Weeks.
 */
function parityWeeksSince(start: string, date: string, parity: WeekParity): number {
  const from = isoYear(start);
  const first = parityWeeksUpTo(start, parity, from) + (isoWeekHasParity(start, parity) ? 0 : 1);
  return parityWeeksUpTo(date, parity, from) - first;
}

/**
 * Same weekdays as a date in its month lying in ISO weeks of a parity, in order.
 * @param {string} date YYYY-MM-DD.
 * @param {WeekParity} parity Parity.
 * @returns {string[]} Days (2 or 3).
 */
function parityWeekdaysOfMonth(date: string, parity: WeekParity): string[] {
  const days: string[] = [];
  const lastDay = daysInMonth(yearOfDay(date), monthOfYear(date));
  for (let day = ((dayOfMonthOf(date) - 1) % 7) + 1; day <= lastDay; day += 7) {
    const candidate = dayInMonth(yearOfDay(date), monthOfYear(date), day);
    if (isoWeekHasParity(candidate, parity)) days.push(candidate);
  }
  return days;
}

/**
 * Position of a date among the same weekdays of its month in ISO weeks of a parity: 1 to 3, or -1 when it is the last
 * one; null when its week has not that parity.
 * @param {string} date YYYY-MM-DD.
 * @param {WeekParity} parity Parity.
 * @returns {number | null} Position.
 */
function parityWeekdayPosition(date: string, parity: WeekParity): -1 | 1 | 2 | 3 | null {
  const days = parityWeekdaysOfMonth(date, parity);
  const index = days.indexOf(date);
  if (index < 0) return null;
  return index === days.length - 1 ? -1 : ((index + 1) as 1 | 2 | 3);
}

/**
 * Whether a date is the nth (1 to 3, -1 the last) of its weekday in its month among those of ISO weeks of a parity;
 * a month without an nth one has none.
 * @param {string} date YYYY-MM-DD.
 * @param {WeekParity} parity Parity.
 * @param {number} position 1 to 3, or -1.
 * @returns {boolean} That day.
 */
function isParityWeekday(date: string, parity: WeekParity, position: number): boolean {
  const days = parityWeekdaysOfMonth(date, parity);
  return position === -1 ? days.at(-1) === date : days[position - 1] === date;
}

/**
 * Whether a date is the day of its month a monthly or yearly rule asks for: its day number (the last day of a shorter
 * month), or its nth (or last) weekday; chosen, or else those of the first date.
 * @param {Recurrence} rule Rule.
 * @param {Date} start First date.
 * @param {Date} day Candidate date.
 * @returns {boolean} That day.
 */
function dayOfMonthMatches(rule: Recurrence, start: Date, day: Date): boolean {
  const lastDay = daysInMonth(day.getUTCFullYear(), day.getUTCMonth() + 1);
  if (rule.monthlyMode === 'WEEKDAY') {
    if (isoWeekday(day) !== (rule.weekday ?? isoWeekday(start))) return false;
    // Among the weekdays of the even or odd weeks of the month (monthly only).
    if (rule.weekdayParity && rule.frequency === 'MONTHLY') return isParityWeekday(formatDay(day), rule.weekdayParity, ruleValues(rule, formatDay(start)).position);
    // Not chosen: the position of the first date (-1 when it was the last one of its month).
    if (rule.position === null || rule.position === undefined) return weekdayPosition(day) === weekdayPosition(start);
    return rule.position === -1 ? day.getUTCDate() + 7 > lastDay : Math.ceil(day.getUTCDate() / 7) === rule.position;
  }
  const wanted = rule.monthDay ?? start.getUTCDate();
  // The last day of every month; a day missing from a month (the 31st…) occurs on its last day.
  return day.getUTCDate() === (wanted === LAST_DAY ? lastDay : Math.min(wanted, lastDay));
}

/**
 * Whether the rule would occur on a date, before the end conditions and exceptions.
 * @param {Recurrence} rule Rule.
 * @param {Date} start First date.
 * @param {Date} day Candidate date.
 * @returns {boolean} True when it matches the pattern.
 */
function matches(rule: Recurrence, start: Date, day: Date): boolean {
  const days = Math.round((day.getTime() - start.getTime()) / DAY_MS);
  if (days < 0) return false;
  switch (rule.frequency) {
    case 'DAILY':
      return days % rule.interval === 0;
    case 'WEEKLY': {
      const weekdays = rule.weekdays.length ? rule.weekdays : [isoWeekday(start)];
      const startMonday = start.getTime() - (isoWeekday(start) - 1) * DAY_MS;
      if (!weekdays.includes(isoWeekday(day))) return false;
      // Even or odd weeks of the year (`interval` unused): every one, or one out of n from the first one of the series;
      // moved by some weeks, those of its former weeks (the days as many weeks before).
      if (rule.weekParity) {
        const shift = rule.parityShift ?? 0;
        const date = addDays(formatDay(day), -7 * shift);
        const parity = Math.abs(shift) % 2 === 1 ? otherParity(rule.weekParity) : rule.weekParity;
        if (!isoWeekHasParity(date, parity)) return false;
        const every = rule.parityInterval ?? 1;
        return every === 1 || parityWeeksSince(addDays(formatDay(start), -7 * shift), date, parity) % every === 0;
      }
      const weeks = Math.floor(Math.round((day.getTime() - startMonday) / DAY_MS) / 7);
      return weeks % rule.interval === 0;
    }
    case 'MONTHLY': {
      const months = (day.getUTCFullYear() - start.getUTCFullYear()) * 12 + day.getUTCMonth() - start.getUTCMonth();
      if (months % rule.interval !== 0) return false;
      return dayOfMonthMatches(rule, start, day);
    }
    case 'YEARLY': {
      if (rule.monthlyMode === 'WEEK') {
        // A weekday of an ISO week, counted in ISO years (those of their Thursday).
        const years = isoYear(formatDay(day)) - isoYear(formatDay(start));
        return years >= 0 && years % rule.interval === 0 && isoWeekday(day) === (rule.weekday ?? isoWeekday(start)) && weekOfYear(day) === (rule.week ?? weekOfYear(start));
      }
      const years = day.getUTCFullYear() - start.getUTCFullYear();
      if (years % rule.interval !== 0 || day.getUTCMonth() + 1 !== (rule.month ?? start.getUTCMonth() + 1)) return false;
      return dayOfMonthMatches(rule, start, day);
    }
  }
}

/**
 * Dates on which a rule occurs between two dates (included), from its first date.
 * @param {Recurrence} rule Rule.
 * @param {string} start First date (always an occurrence, unless it has an exception).
 * @param {string} from Range start.
 * @param {string} to Range end, included.
 * @returns {string[]} Dates, in order.
 */
export function occurrenceDates(rule: Recurrence, start: string, from: string, to: string): string[] {
  const first = parseDay(start);
  const last = rule.until && rule.until < to ? rule.until : to;
  const exceptions = skippedDays(rule);
  const cancelled = notTakingPlaceDays(rule);
  // Past its last one that takes place, a series still shows its cancelled ones: up to the last of them.
  const lastCancelled = [...cancelled].reduce((latest, day) => (day > latest && matches(rule, first, parseDay(day)) ? day : latest), '');
  const result: string[] = [];
  let counted = 0;
  // Counted occurrences start at the first date, so the scan does too when a count is set.
  const scanFrom = rule.count !== null || from < start ? start : from;
  for (let time = parseDay(scanFrom).getTime(); time <= parseDay(last).getTime(); time += DAY_MS) {
    const day = new Date(time);
    if (!matches(rule, first, day)) continue;
    const date = formatDay(day);
    if (exceptions.has(date)) continue;
    // « N fois »: N that take place; one cancelled is shown but takes none of them, always shown, even after the last
    // one that takes place.
    if (rule.count !== null && counted >= rule.count) {
      if (date > lastCancelled) break;
      if (!cancelled.has(date)) continue;
    }
    if (!cancelled.has(date)) counted += 1;
    if (date >= from) result.push(date);
  }
  return result;
}

/**
 * Dates on which a rule occurs and takes place between two dates (included): its occurrences without those
 * « annulées » (`notTakingPlaceDays`): what a forecast expects.
 * @param {Recurrence} rule Rule.
 * @param {string} start First date.
 * @param {string} from Range start.
 * @param {string} to Range end, included.
 * @returns {string[]} Dates, in order.
 */
export function takingPlaceDates(rule: Recurrence, start: string, from: string, to: string): string[] {
  const cancelled = notTakingPlaceDays(rule);
  return occurrenceDates(rule, start, from, to).filter((day) => !cancelled.has(day));
}

/** An occurrence of a rule where it is placed: the day of its rule (what identifies it) and the day it falls on. */
export interface PlacedOccurrence {
  /** Day of its rule (the day of its exception). */
  date: string;
  /** Day it falls on: its own, or the one it was changed to alone (`startDate` of its exception). */
  day: string;
}

/**
 * Day an occurrence of a rule falls on: the one its exception « modifiée » (or « annulée » after being moved) gives,
 * else its own.
 * @param {Recurrence} rule Rule.
 * @param {string} date Day of the rule.
 * @returns {string} Day.
 */
const placedDay = (rule: Recurrence, date: string): string => {
  const own = exceptionOn(rule, date);
  return own && own.kind !== 'NONE' && own.startDate ? own.startDate : date;
};

/**
 * Occurrences of a rule falling within some days (both included), by the day they fall on: the days of the rule there
 * not moved out, and those of days of the rule elsewhere moved alone to one of them; « annulées » included (an alarm
 * shows them), « supprimées » not. In the order of the days they fall on, then of their rule.
 * @param {Recurrence} rule Rule.
 * @param {string} start First date.
 * @param {string} from First day.
 * @param {string} to Last day, included.
 * @returns {PlacedOccurrence[]} Occurrences.
 */
export function placedOccurrences(rule: Recurrence, start: string, from: string, to: string): PlacedOccurrence[] {
  const own = occurrenceDates(rule, start, from < start ? start : from, to);
  const ownDays = new Set(own);
  // Moved alone onto one of these days, from a day of its rule elsewhere.
  const movedIn = ruleExceptions(rule).filter(
    (change) => change.kind !== 'NONE' && change.startDate && change.startDate >= from && change.startDate <= to && !ownDays.has(change.date) && change.date >= start && occurrenceDates(rule, start, change.date, change.date).length > 0,
  );
  return [...own, ...movedIn.map((change) => change.date)]
    .map((date) => ({ date, day: placedDay(rule, date) }))
    .filter((occurrence) => occurrence.day >= from && occurrence.day <= to)
    .sort((a, b) => a.day.localeCompare(b.day) || a.date.localeCompare(b.date));
}

/**
 * Last occurrence of a rule limited to a number of occurrences, as it counts them (its exceptions not counted; its
 * cancelled ones after its last one that takes place, still shown, included): the day its series ends, to keep the
 * same occurrences once the rule changes (its count turned into an end).
 * @param {Recurrence} rule Rule (with a count; without one, its last occurrence within a hundred years).
 * @param {string} start First date (where the count starts).
 * @returns {string | undefined} Last occurrence, none when it has none.
 */
export function lastCountedOccurrence(rule: Recurrence, start: string): string | undefined {
  return occurrenceDates(rule, start, start, addDays(start, 36_600)).at(-1);
}

/**
 * Last occurrence of a rule limited to a number of occurrences that takes place (its cancelled ones after it, still
 * shown, left out): the day its count is reached.
 * @param {Recurrence} rule Rule (with a count; without one, its last one within a hundred years).
 * @param {string} start First date (where the count starts).
 * @returns {string | undefined} Last occurrence taking place, none when it has none.
 */
export function lastOccurrenceTakingPlace(rule: Recurrence, start: string): string | undefined {
  const cancelled = notTakingPlaceDays(rule);
  return occurrenceDates(rule, start, start, addDays(start, 36_600)).filter((day) => !cancelled.has(day)).at(-1);
}

/**
 * Last occurrence of a rule shown, cancelled ones included: its end date, or its last occurrence within a hundred
 * years (a count: after its last one that takes place, its cancelled ones still shown).
 * @param {Recurrence} rule Rule (with an end).
 * @param {string} start First date.
 * @returns {string | undefined} Last day, none when it has none.
 */
function lastOccurrenceShown(rule: Recurrence, start: string): string | undefined {
  return rule.until ?? lastCountedOccurrence(rule, start);
}

/**
 * Rule whose monthly and yearly values are those of a day (its day of the month, weekday, position, month, week).
 * @param {Recurrence} rule Rule.
 * @param {string} to Day.
 * @returns {Recurrence} Rule.
 */
function valuesOfDay(rule: Recurrence, to: string): Recurrence {
  const day = dayOfMonthOf(to);
  const lastDay = daysInMonth(yearOfDay(to), monthOfYear(to));
  const values = { monthDay: day, weekday: weekdayOfDate(to), month: monthOfYear(to), week: isoWeek(to) };
  if (rule.weekdayParity) {
    // Even or odd week of the month: that of the new day, and its place among them.
    const weekdayParity: WeekParity = isoWeekHasParity(to, 'EVEN') ? 'EVEN' : 'ODD';
    const place = parityWeekdayPosition(to, weekdayParity) ?? 1;
    // The last one stays the last one; another rank keeps its number.
    const position = place === -1 && rule.position !== -1 ? (parityWeekdaysOfMonth(to, weekdayParity).length as 2 | 3) : place;
    return { ...rule, ...values, weekdayParity, position };
  }
  const position = day + 7 > lastDay && (rule.position === -1 || day > 28) ? -1 : (Math.ceil(day / 7) as 1 | 2 | 3 | 4);
  return { ...rule, ...values, position };
}

/**
 * Rule whose monthly and yearly values are those of a new day (its day of the month, weekday, position, month, week).
 * A rule on the last day of the month is refused (`LAST_DAY_MOVE_REFUSAL`): not every month has the same length, its
 * new rule is chosen by the user (`proposedMovedRule`), never decided here.
 * @param {Recurrence} rule Rule.
 * @param {string} to New day.
 * @returns {Recurrence} Rule.
 */
export function ruleMovedTo(rule: Recurrence, to: string): Recurrence {
  if (isLastDayRule(rule)) throw new UserError(LAST_DAY_MOVE_REFUSAL);
  return valuesOfDay(rule, to);
}

/**
 * Same occurrences as a rule, but on the 31st instead of the last day of the month (the 31st falls on the last day of
 * a shorter month): a rule on the last day moved as any other to propose its new rule (`proposedMovedRule`).
 * @param {Recurrence} rule Rule.
 * @returns {Recurrence} Rule (itself when not on the last day).
 */
export const lastDayStandIn = (rule: Recurrence): Recurrence => (isLastDayRule(rule) ? { ...rule, monthDay: 31 } : rule);

/**
 * Rule proposed for a rule on the last day of the month once moved (the user chooses it in a form): the rule moved as
 * another would be (from `lastDayStandIn`), on the values of the day the occurrence goes to; that day the last of its
 * month, on the last day of the month again.
 * @param {Recurrence} moved Rule moved (its end, exceptions, number of occurrences).
 * @param {string} to Day the occurrence goes to.
 * @returns {Recurrence} Rule proposed.
 */
export function proposedMovedRule(moved: Recurrence, to: string): Recurrence {
  const values = valuesOfDay(moved, to);
  return lastDayOfMonth(to) === to ? { ...values, monthDay: LAST_DAY } : values;
}

/**
 * Refusal of a move of a rule on the last day of the month without its new rule, with the rule proposed (`proposedMovedRule`)
 * and the day it is shown from: the web asks the new rule in a form, then runs the move again with it.
 */
export class RuleChoiceRequired extends UserError {
  /** Rule proposed. */
  readonly proposal: Recurrence;
  /** Day the form shows the rule from (the occurrence moved, on its new day). */
  readonly start: string;
  /**
   * Refusal with the rule proposed.
   * @param {Recurrence} proposal Rule proposed.
   * @param {string} start Day the form shows the rule from.
   */
  constructor(proposal: Recurrence, start: string) {
    super(LAST_DAY_MOVE_REFUSAL);
    this.name = 'RuleChoiceRequired';
    this.proposal = proposal;
    this.start = start;
  }
}

/**
 * Weeks a weekday moves by when moved by a number of days (past Sunday: the next week; before Monday: the previous one).
 * @param {number} weekday 1 (Monday) to 7 (Sunday).
 * @param {number} days Days moved (negative: earlier).
 * @returns {number} Weeks (negative: earlier).
 */
export const crossedWeeks = (weekday: number, days: number): number => Math.floor((weekday - 1 + days) / 7);

/**
 * Whether a weekly rule moved into another week by a number of weeks counts its weeks otherwise: any number of weeks
 * for the even or odd weeks (its weeks move with it, in their order: past a week 53, followed by week 1 odd too, they
 * are not those of the same parity), a number that is not a multiple of n for every n weeks.
 * @param {Recurrence} rule Rule.
 * @param {number} weeks Weeks moved.
 * @returns {boolean} Its weeks change.
 */
export const weeksChange = (rule: Recurrence, weeks: number): boolean =>
  rule.frequency === 'WEEKLY' && (rule.weekParity ? weeks !== 0 : rule.interval > 1 && weeks % rule.interval !== 0);

/** Rule of a piece of a repetition, with the day its rhythm counts from (none: that of the repetition, moved as much). */
export interface RulePiece {
  rule: Recurrence;
  anchor: string | null;
}

/**
 * Pattern of a rule: its rhythm alone, without end, number of occurrences nor exceptions (its days of the rule).
 * @param {Recurrence} rule Rule.
 * @returns {Recurrence} Pattern.
 */
export const rulePattern = (rule: Recurrence): Recurrence => ({ ...withoutExceptions(rule), until: null, count: null });

/**
 * Rule without its « rien » exceptions that are no longer days of it (its rule or its first day changed): those on a
 * day its pattern does not have, before its first day, or after its end (its end date, or its last occurrence when
 * counted). What every repetition saves.
 * @param {Recurrence} rule Rule.
 * @param {string} start First day it counts from.
 * @returns {Recurrence} Rule (the same when all are kept).
 */
export function prunedExceptions(rule: Recurrence, start: string): Recurrence {
  const exceptions = ruleExceptions(rule);
  if (!exceptions.length) return rule;
  // Within a hundred years of its first day: an exception further is no day of it.
  const limit = addDays(start, 36_600);
  const latest = exceptions.reduce((day, exception) => ((exception.to ?? exception.date) > day ? (exception.to ?? exception.date) : day), exceptions[0].date);
  const last = rule.until ?? (rule.count !== null ? lastOccurrenceTakingPlace(rule, start) : undefined) ?? latest;
  const end = last < limit ? last : limit;
  // A count: its cancelled ones after its last that takes place are still shown, still days of it.
  const shown = rule.until === null && rule.count !== null ? (lastOccurrenceShown(rule, start) ?? end) : end;
  const scanEnd = shown > end && shown < limit ? shown : end;
  const from = exceptions[0].date > start ? exceptions[0].date : start;
  const days = new Set(from > scanEnd ? [] : occurrenceDates(rulePattern(rule), start, from, scanEnd));
  /**
   * Whether a day is still one of the rule for an exception of a kind.
   * @param {string} day Day.
   * @param {RuleExceptionKind} kind Kind of the exception.
   * @returns {boolean} Still one.
   */
  const ruleDay = (day: string, kind: RuleExceptionKind): boolean => days.has(day) && (day <= end || kind === 'CANCELLED');
  // Every kind stays while it is a day of the rule, once (`ruleExceptions`: a « rien » wins); a period while it
  // covers one.
  const kept = exceptions.filter((exception) => (exception.to ? exceptionDays(exception).some((day) => ruleDay(day, exception.kind)) : ruleDay(exception.date, exception.kind)));
  // eslint-disable-next-line no-restricted-syntax -- the reader itself.
  if (kept.length === exceptions.length && rule.exceptions.length === exceptions.length && rule.exceptions.every((entry) => typeof entry !== 'string')) return rule;
  return withExceptions(rule, kept);
}

/**
 * Rule with its end and exceptions moved by a number of days.
 * @param {Recurrence} rule Rule.
 * @param {number} days Days moved (negative: earlier).
 * @returns {Recurrence} Rule.
 */
export const shiftedDates = (rule: Recurrence, days: number): Recurrence => ({
  ...mappedExceptions(rule, (exception) => shiftedException(exception, days)),
  until: rule.until && addDays(rule.until, days),
});

/**
 * Weekly rule kept to some of its weekdays, all moving into the same week, moved by a number of days: those weekdays
 * turned, even or odd weeks moved with them in their order (`parityShift`; their parity swapped when they change week
 * an odd number of times), and the day its rhythm counts from
 * (every n weeks) moved with them: the first of those weekdays on its rhythm from the anchor, moved (its week goes with
 * them). Its end and exceptions are left as given.
 * @param {Recurrence} rule Rule (its weeks before the move).
 * @param {string | null} anchor Day its rhythm counts from before the move; null: not wanted (no anchor returned).
 * @param {readonly number[]} weekdays Its weekdays that move (all of them, or the weekday of a rule without weekdays).
 * @param {number} days Days moved (negative: earlier).
 * @returns {RulePiece} Rule and the day its rhythm counts from after the move.
 */
export function movedWeekdays(rule: Recurrence, anchor: string | null, weekdays: readonly number[], days: number): RulePiece {
  const crossed = weekdays.length ? crossedWeeks(weekdays[0], days) : Math.floor(days / 7);
  const weekParity = rule.weekParity && Math.abs(crossed) % 2 === 1 ? otherParity(rule.weekParity) : rule.weekParity;
  // Even or odd weeks: its former weeks moved as many weeks, in their order (`parityShift`).
  const turned: Recurrence = {
    ...rule,
    weekParity,
    ...(rule.weekParity && { parityShift: (rule.parityShift ?? 0) + crossed || null }),
    weekdays: rule.weekdays.length ? weekdays.map((weekday) => ((((weekday - 1 + days) % 7) + 7) % 7) + 1).sort((a, b) => a - b) : [],
  };
  if (anchor === null) return { rule: turned, anchor: null };
  const pattern: Recurrence = { ...rulePattern(rule), weekdays: weekdays.length ? [...weekdays] : rule.weekdays };
  // Its rhythm and two weeks more (a year of 53 weeks has two odd weeks in a row).
  const first = occurrenceDates(pattern, anchor, anchor, addDays(anchor, 7 * rhythmInterval(rule) + 20))[0] ?? anchor;
  return { rule: turned, anchor: addDays(first, days) };
}

/**
 * Rule moved with its whole series by a number of days, so that it still falls on its days: its end and exceptions,
 * its weekdays, and its monthly and yearly values (those of its first occurrence, moved). Weekly, its days
 * all change week together, or its weeks are not counted (every week): `shiftedRulePieces` splits the others.
 * @param {Recurrence} rule Rule.
 * @param {string | null} first First occurrence before the move (its monthly and yearly values, and the weekday of a
 * weekly rule without weekdays); null: not looked for (daily rules and weekly ones with weekdays do not need it).
 * @param {number} days Days moved (negative: earlier).
 * @returns {Recurrence} Rule.
 */
function shiftedRecurrence(rule: Recurrence, first: string | null, days: number): Recurrence {
  if (days === 0) return rule;
  const moved = shiftedDates(rule, days);
  if (rule.frequency === 'DAILY') return moved;
  if (rule.frequency === 'WEEKLY') return movedWeekdays(moved, null, rule.weekdays.length ? rule.weekdays : first ? [weekdayOfDate(first)] : [], days).rule;
  return first ? ruleMovedTo(moved, addDays(first, days)) : moved;
}

/**
 * Rule of a repetition moved with its whole series by a number of days (`shiftedRecurrence`), as one piece or several:
 * weekly with its weeks counted (every n weeks, even or odd weeks), the weekdays changing week apart from those that do
 * not, each piece on its own weeks (`movedWeekdays`: its own even or odd weeks, its own day its rhythm counts from).
 * Split, a number of occurrences becomes the day of the last one, moved, so that the pieces keep the same occurrences
 * together. On the last day of the month, its new rule is the one chosen (`chosen`, one piece); none chosen, refused
 * with the rule proposed (`RuleChoiceRequired`, `proposedMovedRule` for the day an occurrence goes to).
 * @param {Recurrence} rule Rule.
 * @param {string | null} first First occurrence before the move (see `shiftedRecurrence`).
 * @param {number} days Days moved (negative: earlier).
 * @param {string} anchor Day its rhythm counts from before the move.
 * @param {Recurrence | null} [chosen] New rule chosen for a rule on the last day of the month. Optional. Default = none.
 * @param {string} [to] Day the occurrence moved goes to (the rule proposed takes its values). Optional. Default = the
 * first occurrence (else the anchor), moved.
 * @returns {RulePiece[]} Pieces (one or two); an anchor only when the rhythm needs one other than the former one moved.
 */
export function shiftedRulePieces(rule: Recurrence, first: string | null, days: number, anchor: string, chosen: Recurrence | null = null, to?: string): RulePiece[] {
  if (days !== 0 && isLastDayRule(rule)) {
    if (chosen) return [{ rule: chosen, anchor: null }];
    const day = to ?? addDays(first ?? anchor, days);
    throw new RuleChoiceRequired(proposedMovedRule(shiftedRecurrence(lastDayStandIn(rule), first, days), day), day);
  }
  if (days === 0 || rule.frequency !== 'WEEKLY' || (rule.interval === 1 && !rule.weekParity)) return [{ rule: shiftedRecurrence(rule, first, days), anchor: null }];
  const own = rule.weekdays.length ? rule.weekdays : [weekdayOfDate(first ?? anchor)];
  const groups = [...groupBy(own, (weekday) => crossedWeeks(weekday, days)).values()];
  let moved = shiftedDates(rule, days);
  if (groups.length > 1 && rule.count !== null) {
    const last = lastOccurrenceTakingPlace(rule, anchor);
    if (last) moved = { ...moved, count: null, until: addDays(last, days) };
  }
  return groups.map((group) => movedWeekdays(moved, anchor, group, days));
}

/** A series of events once moved: its rule and its first day. */
export interface MovedSeries {
  rule: Recurrence;
  start: string;
}

/**
 * Whether a series has a day of its rule at all: one without end always has; one with an end date, a day of its rule
 * from its first day to that date. Its exceptions do not count: they can be given back later.
 * @param {MovedSeries} series Series.
 * @returns {boolean} It has one.
 */
const hasOccurrence = (series: MovedSeries): boolean =>
  series.rule.until === null || occurrenceDates(withoutExceptions(series.rule), series.start, series.start, series.rule.until).length > 0;

/**
 * Series of events a series becomes once moved (`shiftedRulePieces`): one (from its first day, moved), or, weekly with its weeks counted and only
 * some of its weekdays changing week, one per group of weekdays, each from its own first day; a group left with no
 * occurrence (its first day after the end of the series) makes none.
 * @param {Recurrence} rule Rule.
 * @param {string} start Day its rhythm counts from before the move (an occurrence).
 * @param {string | null} first First occurrence before the move (see `shiftedRecurrence`).
 * @param {number} days Days moved (negative: earlier).
 * @param {Recurrence | null} chosen New rule chosen for a rule on the last day of the month (see `shiftedRulePieces`).
 * @param {string} to Day the occurrence moved goes to.
 * @returns {MovedSeries[]} Series, in order of their first day (one at least).
 */
function movedSeries(rule: Recurrence, start: string, first: string | null, days: number, chosen: Recurrence | null, to: string): MovedSeries[] {
  const pieces = shiftedRulePieces(rule, first, days, start, chosen, to);
  if (pieces.length === 1) return [{ rule: pieces[0].rule, start: addDays(start, days) }];
  const series = pieces.map((piece) => ({ rule: piece.rule, start: piece.anchor ?? addDays(start, days) })).sort((a, b) => (a.start < b.start ? -1 : 1));
  const kept = series.filter(hasOccurrence);
  return kept.length ? kept : series.slice(0, 1);
}

/**
 * Series of the new part of a cut (« Celle-ci et les suivantes »): the rule given, moved from the occurrence by the
 * days it moved (`movedSeries`, one series per group of weekdays changing week apart); its number of occurrences, when
 * left as the series had it, reduced by those before the cut (one at least). On the last day of the month and moved:
 * the new rule chosen as it is (refused without it, see `shiftedRulePieces`).
 * @param {Recurrence} rule Rule given.
 * @param {Recurrence} before Rule of the series before the cut.
 * @param {string} seriesStart First day of the series.
 * @param {string} date Occurrence the cut starts at.
 * @param {number} days Days the occurrence moved.
 * @param {Recurrence | null} [chosen] New rule chosen for a rule on the last day of the month. Optional. Default = none.
 * @returns {MovedSeries[]} New series.
 */
export function cutSeries(rule: Recurrence, before: Recurrence, seriesStart: string, date: string, days: number, chosen: Recurrence | null = null): MovedSeries[] {
  const counted = rule.count === null || rule.count !== before.count ? rule : { ...rule, count: Math.max(1, rule.count - occurrencesBefore(before, seriesStart, date)) };
  return movedSeries(counted, date, date, days, chosen, addDays(date, days));
}

/**
 * Series a series moved by a number of days from its first date becomes (`movedSeries`, its first occurrence looked for
 * over a year and a month). On the last day of the month: the new rule chosen as it is (refused without it, the rule
 * proposed taking the values of the day the occurrence moved goes to, see `shiftedRulePieces`).
 * @param {Recurrence} rule Rule.
 * @param {string} start First date of the series before the move.
 * @param {number} days Days moved (negative: earlier).
 * @param {Recurrence | null} [chosen] New rule chosen for a rule on the last day of the month. Optional. Default = none.
 * @param {string} [to] Day the occurrence moved goes to. Optional. Default = the first occurrence, moved.
 * @returns {MovedSeries[]} Series.
 */
export function shiftedSeries(rule: Recurrence, start: string, days: number, chosen: Recurrence | null = null, to?: string): MovedSeries[] {
  const first = occurrenceDates(rule, start, start, addDays(start, 400))[0] ?? start;
  return movedSeries(rule, start, first, days, chosen, to ?? addDays(first, days));
}

/**
 * The series, among those a series became, that holds a day: the one of its weekday (the first one when none holds it).
 * @param {readonly MovedSeries[]} series Series (one at least).
 * @param {string} day Day.
 * @returns {MovedSeries} Series.
 */
export function seriesOn(series: readonly MovedSeries[], day: string): MovedSeries {
  const weekday = weekdayOfDate(day);
  return series.find((item) => item.rule.frequency === 'WEEKLY' && item.rule.weekdays.includes(weekday)) ?? series[0];
}

/**
 * The series, among those a series became once moved, that has an occurrence starting on a day or within the days
 * before it an occurrence lasts; none when none has (an occurrence lost by the move: what it holds goes with it).
 * @param {readonly S[]} series Series.
 * @param {string} day Day, once moved.
 * @param {number} [span=0] Days an occurrence lasts after its first. Optional. Default = 0 (the day an occurrence starts).
 * @returns {S | undefined} Series, none.
 */
export function seriesHolding<S extends MovedSeries>(series: readonly S[], day: string, span = 0): S | undefined {
  return series.find((item) => occurrenceDates(item.rule, item.start, addDays(day, -span), day).length > 0);
}

/**
 * Number of occurrences taking place before a date (for the count of a series split at that date): those cancelled
 * take none of its number of times.
 * @param {Recurrence} rule Rule.
 * @param {string} start First date.
 * @param {string} date Split date (excluded).
 * @returns {number} Occurrences.
 */
export function occurrencesBefore(rule: Recurrence, start: string, date: string): number {
  if (date <= start) return 0;
  const cancelled = notTakingPlaceDays(rule);
  return occurrenceDates({ ...rule, count: null }, start, start, addDays(date, -1)).filter((day) => !cancelled.has(day)).length;
}

/**
 * Whether a rule has an occurrence after a day (« Celle-ci et les suivantes » is offered only then: never on its last
 * occurrence). Without an end, always; with an end date or a count, an occurrence after that day up to its end
 * (its « rien » exceptions left out).
 * @param {Recurrence | null | undefined} rule Rule (none: a single occurrence, none after).
 * @param {string} start First date (where its rhythm and count start).
 * @param {string} day Occurrence (the day of its rule).
 * @returns {boolean} An occurrence after it.
 */
export function hasOccurrenceAfter(rule: Recurrence | null | undefined, start: string, day: string): boolean {
  if (!rule) return false;
  if (rule.until === null && rule.count === null) return true;
  const end = lastOccurrenceShown(rule, start);
  return end !== undefined && end > day && occurrenceDates(rule, start, addDays(day, 1), end).length > 0;
}

/**
 * Whether a rule has an occurrence before a day, from its first date (« Celle-ci et les suivantes » is offered only
 * then: never on its first occurrence, where it is « Toutes »), its « rien » exceptions and the days deleted alone left
 * out.
 * @param {Recurrence | null | undefined} rule Rule (none: a single occurrence, none before).
 * @param {string} start First date (where its rhythm and count start).
 * @param {string} day Occurrence (the day of its rule).
 * @param {ReadonlySet<string>} [deleted] Days of the rule whose occurrence was deleted alone. Optional. Default = none.
 * @param {string} [from] First day shown (a period that starts later). Optional. Default = start.
 * @returns {boolean} An occurrence before it.
 */
export function hasOccurrenceBefore(rule: Recurrence | null | undefined, start: string, day: string, deleted: ReadonlySet<string> = new Set(), from = start): boolean {
  if (!rule || day <= from) return false;
  return occurrenceDates(rule, start, from < start ? start : from, addDays(day, -1)).some((date) => !deleted.has(date));
}

/**
 * Whether « Celle-ci et les suivantes » is offered from an occurrence of a rule: neither its first nor its last one
 * (from either, it would be « Toutes » or « Cette occurrence »).
 * @param {Recurrence | null | undefined} rule Rule.
 * @param {string} start First date.
 * @param {string} day Occurrence (the day of its rule).
 * @returns {boolean} Offered.
 */
export const followingScopeOffered = (rule: Recurrence | null | undefined, start: string, day: string): boolean => hasOccurrenceBefore(rule, start, day) && hasOccurrenceAfter(rule, start, day);

/**
 * First occurrence of a rule still shown (the days deleted one by one left out), the day of its rule; undefined when
 * none is left.
 * @param {Recurrence} rule Rule.
 * @param {string} start First date.
 * @param {ReadonlySet<string>} [deleted] Days of the rule whose occurrence was deleted alone, apart from its exceptions. Optional. Default = none.
 * @returns {string | undefined} First day shown.
 */
export function firstShownOccurrence(rule: Recurrence, start: string, deleted: ReadonlySet<string> = new Set()): string | undefined {
  // Scanned a year at a time (a series may start with many days deleted alone).
  const end = rule.until === null && rule.count === null ? addDays(start, 36_600) : lastOccurrenceShown(rule, start);
  if (!end) return undefined;
  for (let from = start; from <= end; from = addDays(from, 366)) {
    const to = addDays(from, 365) < end ? addDays(from, 365) : end;
    const found = occurrenceDates(rule, start, from, to).find((date) => !deleted.has(date));
    if (found) return found;
  }
  return undefined;
}

/**
 * Last occurrence of a rule still shown (a day of its rule, the days deleted one by one left out), the day of its rule;
 * null without an end (it goes on), undefined when none is left.
 * @param {Recurrence} rule Rule.
 * @param {string} start First date.
 * @param {ReadonlySet<string>} [deleted] Days of the rule whose occurrence was deleted alone, apart from its exceptions. Optional. Default = none.
 * @returns {string | null | undefined} Last day shown.
 */
export function lastShownOccurrence(rule: Recurrence, start: string, deleted: ReadonlySet<string> = new Set()): string | null | undefined {
  if (rule.until === null && rule.count === null) return null;
  // One scan up to its end (a count: within a hundred years, as `lastCountedOccurrence`).
  return occurrenceDates(rule, start, start, rule.until ?? addDays(start, 36_600))
    .filter((day) => !deleted.has(day))
    .at(-1);
}

/**
 * Whether one of several rules (the cases of an item) has an occurrence after a day.
 * @param {readonly { rule: Recurrence | null | undefined, start: string }[]} rules Rules, each with its first day.
 * @param {string} day Occurrence.
 * @returns {boolean} An occurrence after it.
 */
export const anyOccurrenceAfter = (rules: readonly { rule: Recurrence | null | undefined; start: string }[], day: string): boolean => rules.some((item) => hasOccurrenceAfter(item.rule, item.start, day));

/**
 * Whether one of several rules (the cases of an item) has an occurrence before a day.
 * @param {readonly { rule: Recurrence | null | undefined, start: string }[]} rules Rules, each with its first day.
 * @param {string} day Occurrence.
 * @param {string} [from] First day shown (the first day of the item, when a rule counts from earlier). Optional. Default = the start of each rule.
 * @returns {boolean} An occurrence before it.
 */
export const anyOccurrenceBefore = (rules: readonly { rule: Recurrence | null | undefined; start: string }[], day: string, from?: string): boolean =>
  rules.some((item) => hasOccurrenceBefore(item.rule, item.start, day, undefined, from && from > item.start ? from : item.start));

/**
 * Rule whose series ends before a date, the occurrences before it unchanged, cancelled ones included (still shown after
 * its last one that takes place): its count kept, reduced to those taking place before that date; else (none taking
 * place before it) its end date, the day before at the latest. Its exceptions from that date on are left out (a
 * cancelled one there would still be shown after its last one).
 * @param {Recurrence} rule Rule.
 * @param {string} start First date (where its rhythm and count start).
 * @param {string} date First day left out.
 * @returns {Recurrence | null} Rule, none when it has no occurrence before that date.
 */
export function ruleEndedBefore(rule: Recurrence, start: string, date: string): Recurrence | null {
  const shown = date > start ? occurrenceDates(rule, start, start, addDays(date, -1)) : [];
  if (!shown.length) return null;
  const before = Math.min(occurrencesBefore(rule, start, date), rule.count ?? Infinity);
  const kept = mappedExceptions(rule, (exception) => (exception.date < date ? exception : null));
  if (rule.count !== null && before >= 1) return { ...kept, count: before };
  const last = addDays(date, -1);
  return { ...kept, count: null, until: rule.until && rule.until < last ? rule.until : last };
}

/**
 * Rule of an item whose occurrences can be moved alone to another day (an alarm, a recurring invoice) cut before one
 * of them (« Celle-ci et les suivantes »): its series ends before it (`ruleEndedBefore`), and an earlier occurrence moved
 * to that day or after goes with the following ones: it becomes « supprimée », and the series then ends the day before
 * (its count would otherwise take one more occurrence after the cut).
 * @param {Recurrence} rule Rule.
 * @param {string} start First date.
 * @param {string} date First day of the rule left out.
 * @returns {Recurrence | null} Rule, none when it has no occurrence before that date.
 */
export function ruleCutBefore(rule: Recurrence, start: string, date: string): Recurrence | null {
  const cut = ruleEndedBefore(rule, start, date);
  if (!cut) return null;
  const movedAfter = (change: RuleException) => change.kind !== 'NONE' && Boolean(change.startDate) && change.startDate! >= date;
  if (!ruleExceptions(cut).some(movedAfter)) return cut;
  const ended = mappedExceptions(cut, (change) => (movedAfter(change) ? { date: change.date, kind: 'NONE', reason: change.reason } : change));
  const last = addDays(date, -1);
  const kept = { ...ended, count: null, until: ended.until && ended.until < last ? ended.until : last };
  // Every occurrence before it moved after it: nothing left.
  return occurrenceDates(kept, start, start, last).length ? kept : null;
}

/**
 * Rule counted from a day, its occurrences kept from a later day only: it then starts on its first occurrence from
 * that day, its monthly and yearly values and its weekday (weekly without weekdays) those of the day it counted
 * from, its count reduced by the occurrences before. Every n days, weeks, months or years still count from a day of
 * their rhythm.
 * The nth weekday of a month left unset stays so (its first occurrence has the same rank: a 4th one that is the last
 * stays the last).
 * @param {Recurrence} rule Rule.
 * @param {string} rhythmStart Day its rhythm and count start.
 * @param {string} since First day its occurrences are kept.
 * @param {boolean} [covering] An occurrence started before `since` and lasting up to it is kept (from its own first
 * day). Optional. Default = false: occurrences starting from `since` only.
 * @returns {{ start: string, rule: Recurrence } | null} Its new first day and rule, none without occurrence from `since`.
 */
export function ruleStartedFrom(rule: Recurrence, rhythmStart: string, since: string, covering = false): { start: string; rule: Recurrence } | null {
  if (since <= rhythmStart) return { start: rhythmStart, rule };
  const duration = rule.duration ?? ONE_DAY;
  const earliest = covering ? addDays(since, 1 - maxSpanDays(duration)) : since;
  const from = earliest < rhythmStart ? rhythmStart : earliest;
  const scanEnd = addDays(since, Math.min(36_600, 3_660 * Math.max(1, rhythmInterval(rule))));
  const last = rule.until && rule.until < scanEnd ? rule.until : scanEnd;
  let first: string | undefined;
  // By windows of a year: the scan stops at the first occurrence.
  for (let window = from; !first && window <= last; window = addDays(window, 366)) {
    const end = addDays(window, 365);
    first = occurrenceDates(rule, rhythmStart, window, end < last ? end : last).find((day) => spanEnd(duration, day) >= since);
  }
  if (!first) return null;
  const weekdays = rule.frequency === 'WEEKLY' && !rule.weekdays.length ? [weekdayOfDate(rhythmStart)] : rule.weekdays;
  const count = rule.count === null ? null : rule.count - occurrencesBefore(rule, rhythmStart, first);
  return { start: first, rule: { ...withRuleValues(rule, rhythmStart), position: rule.position, weekdays, count } };
}

/** Formats of the parts of a date in a time zone, one per zone (building one costs far more than using it). */
const zonePartsFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * Format of the parts of a date (year to second, 24 h) in a time zone, built once per zone.
 * @param {string} timeZone IANA time zone.
 * @returns {Intl.DateTimeFormat} Format.
 */
function zonePartsFormat(timeZone: string): Intl.DateTimeFormat {
  let format = zonePartsFormats.get(timeZone);
  if (!format) {
    // eslint-disable-next-line no-restricted-syntax -- the parts of a time zone, not a display format.
    format = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    zonePartsFormats.set(timeZone, format);
  }
  return format;
}

/**
 * Offset of a time zone at an instant, in minutes (Paris in winter: 60).
 * @param {number} time Instant in ms.
 * @param {string} timeZone IANA time zone.
 * @returns {number} Offset.
 */
function zoneOffset(time: number, timeZone: string): number {
  const parts = zonePartsFormat(timeZone).formatToParts(new Date(time));
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const local = Date.UTC(value('year'), value('month') - 1, value('day'), value('hour'), value('minute'), value('second'));
  return Math.round((local - Math.floor(time / 1000) * 1000) / 60_000);
}

/**
 * Instant of a local date and time in a time zone.
 * @param {string} date Calendar date.
 * @param {string} time HH:MM.
 * @param {string} timeZone IANA time zone.
 * @returns {Date} Instant.
 */
export function zonedInstant(date: string, time: string, timeZone: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  const guess = parseDay(date).getTime() + (hours * 60 + minutes) * 60_000;
  const first = guess - zoneOffset(guess, timeZone) * 60_000;
  // Second pass: the offset may differ at the corrected instant (daylight saving change).
  return new Date(guess - zoneOffset(first, timeZone) * 60_000);
}

/** Values of the monthly and yearly modes of a rule, chosen or those of its first date. */
interface RuleValues {
  monthDay: number;
  position: -1 | 1 | 2 | 3 | 4;
  weekday: number;
  month: number;
  week: number;
}

/**
 * Values of the monthly and yearly modes a rule uses: those chosen, else those of its first date.
 * @param {Recurrence} rule Rule.
 * @param {string} start First date.
 * @returns {RuleValues} Values.
 */
export function ruleValues(rule: Recurrence, start: string): RuleValues {
  const day = parseDay(start);
  // Not chosen: the position of the first date, among the weekdays of the even or odd weeks of its month (monthly).
  const parity = rule.weekdayParity && rule.frequency === 'MONTHLY' ? rule.weekdayParity : null;
  const position = (parity ? (parityWeekdayPosition(start, parity) ?? 1) : weekdayPosition(day)) as RuleValues['position'];
  return {
    monthDay: rule.monthDay ?? day.getUTCDate(),
    position: (rule.position ?? position) as RuleValues['position'],
    weekday: rule.weekday ?? isoWeekday(day),
    month: rule.month ?? day.getUTCMonth() + 1,
    week: rule.week ?? weekOfYear(day),
  };
}

/**
 * Rule with its monthly and yearly values chosen (those of its first date when not yet).
 * @param {Recurrence} rule Rule.
 * @param {string} start First date.
 * @returns {Recurrence} Rule.
 */
export function withRuleValues(rule: Recurrence, start: string): Recurrence {
  return { ...rule, ...ruleValues(rule, start) };
}
