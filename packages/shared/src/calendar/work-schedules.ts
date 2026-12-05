import { groupBy, joinedKey, sumOf } from '../core/collections';
import { minutesToTime, timeToMinutes } from '../dates/times';
import { DAY_MINUTES, type TimeSlotEnd } from '../dates/time-slot';
import { hoursLengthLimits, limitKey, limitsError, newLimitBreak, repetitionLimits, type RepetitionLimitError, type RepetitionLimits } from '../dates/repetition-limits';
import { z } from 'zod';
import { END_AFTER_START, endsAfter, requiredText, shortTextSchema, UserError } from '../core/rules';
import { addDays, daysBetween, monthOfDay, weekdayOfDate, yearOfDay } from '../dates/days';
import { hasOccurrenceAfter, hasOccurrenceBefore, lastOccurrenceTakingPlace, lastShownOccurrence, occurrenceDates, DEFAULT_RECURRENCE, isLastDayRule, movedWeekdays, ONE_DAY, proposedMovedRule, rhythmInterval, RuleChoiceRequired, ruleMovedTo, shiftedRulePieces, spanEnd, storedRhythmValue, type Duration, type Recurrence } from '../dates/recurrence';
import { caseFrom, caseSpanOn, caseSpans, caseUntil, periodCase, repetitionCaseSchema, storedRepetitionCaseSchema, type RepetitionCase } from '../dates/repetition';
import { byExceptionDays, exceptionEnd, exceptionTakenRefusal, MAX_RULE_EXCEPTIONS, refineExceptionShapes, withDayApart, ruleExceptions, ruleExceptionSchema, skippedDays, skippedExceptions, withExceptions, withoutExceptions, shiftedException, type RuleExceptionKind } from '../dates/rule-exceptions';
import { colorSchema } from '../core/workspace';
import { timeOfDaySchema, daySchema } from '../dates/times';
import { monthIndex, ordinal, shiftMonth } from '../dates/months';
import { chosenDayFalls, ISO_WEEKDAYS, NO_WEEKDAY_CHOSEN, WEEKDAY_SHORT_LABELS } from '../dates/weeks';
import { startRemindersSchema } from '../dates/reminders';
import { dayText, weekdayText } from '../dates/format';

/**
 * Hours of a case, in Paris time: from its start to its end, on its day or `days` later (« le lendemain », « J+2 »…);
 * never a zero duration.
 */
const timeRangeSchema = z
  .object({
    start: timeOfDaySchema,
    end: timeOfDaySchema,
    /** Days after its start day its end is on (none: the same day). */
    days: z.number().int().min(0).max(366).optional(),
    /** Weekdays it starts on, 1 (Monday) to 7 (none: every day of the occurrence); read for a daily or weekly rule. */
    onWeekdays: z.array(z.number().int().min(1).max(7)).max(7).optional(),
    /** Days of the occurrence it starts on, in order (1: its first day; none: every one); read for a monthly or yearly rule. */
    onDays: z.array(z.number().int().min(1).max(366)).max(366).optional(),
  })
  .refine((range) => (range.days ?? 0) > 0 || range.end > range.start, { path: ['end'], message: END_AFTER_START });
export type TimeRange = z.infer<typeof timeRangeSchema>;

/**
 * Span of the hours of a case, the one reader of their shape: start, duration (no 24 h limit) and end (time, and days
 * after its start day).
 * @param {TimeRange} range Hours.
 * @returns {{ start: string, minutes: number, end: TimeSlotEnd }} Span.
 */
export function rangeSpan(range: TimeRange): { start: string; minutes: number; end: TimeSlotEnd } {
  const days = range.days ?? 0;
  return { start: range.start, minutes: days * DAY_MINUTES + timeToMinutes(range.end) - timeToMinutes(range.start), end: { time: range.end, days } };
}

/**
 * Hours of a case from a span (`TimeSlotFields`): its start, its end and the days after its start day; the days it
 * chooses kept from the hours it replaces.
 * @param {string} start Start.
 * @param {TimeSlotEnd} end End.
 * @param {Pick<TimeRange, 'onWeekdays' | 'onDays'>} [chosen] Hours it replaces (their days). Optional. Default = every day.
 * @returns {TimeRange} Hours.
 */
export const rangeOf = (start: string, end: TimeSlotEnd, chosen: Pick<TimeRange, 'onWeekdays' | 'onDays'> = {}): TimeRange => ({
  start,
  end: end.time,
  ...(end.days > 0 && { days: end.days }),
  ...(chosen.onWeekdays?.length && { onWeekdays: chosen.onWeekdays }),
  ...(chosen.onDays?.length && { onDays: chosen.onDays }),
});

/** How the hours of a rule choose their days: weekdays (daily, weekly), or the days of an occurrence in order (monthly, yearly). */
export type RangeDaysKind = 'WEEKDAYS' | 'DAYS';

/**
 * How the hours of a rule choose their days.
 * @param {Recurrence | null | undefined} rule Rule.
 * @returns {RangeDaysKind} Kind.
 */
export const rangeDaysKind = (rule: Recurrence | null | undefined): RangeDaysKind => (rule?.frequency === 'MONTHLY' || rule?.frequency === 'YEARLY' ? 'DAYS' : 'WEEKDAYS');

/**
 * Days some hours chose, as their rule reads them (`rangeDaysKind`; those of the other kind, kept from a rule before,
 * left out), each once and in order: the one reader of `onWeekdays` / `onDays`. A day its rule no longer offers (its
 * days or its duration changed since, or a rule offering no choice) stays until the case is saved (`rangeDaysInRule`):
 * it never falls in an occurrence, and hours none of whose days fall in an occurrence are not possible in it (`rangeOn`).
 * @param {TimeRange} range Hours.
 * @param {Recurrence | null | undefined} rule Rule of their case.
 * @returns {readonly number[] | null} Days chosen; none: every day of the occurrence.
 */
export function rangeChosenDays(range: TimeRange, rule: Recurrence | null | undefined): readonly number[] | null {
  const days = rangeDaysKind(rule) === 'DAYS' ? range.onDays : range.onWeekdays;
  return days?.length ? [...new Set(days)].sort((a, b) => a - b) : null;
}

/**
 * Days of some hours as they are shown (the chips of the editor, the summary of a case): those chosen that their rule
 * offers (`rangeDayChoices`); none chosen: every day (`null`); none of them offered: none (`[]`, not possible). A rule
 * offering no choice: every day when they fall on its single day, else none; its day unknown (weekly without weekdays)
 * or days that vary: every day, as once saved (`rangeDaysInRule`).
 * @param {TimeRange} range Hours.
 * @param {Recurrence | null | undefined} rule Rule of their case.
 * @returns {readonly number[] | null} Days shown; null: every day.
 */
export function rangeShownDays(range: TimeRange, rule: Recurrence | null | undefined): readonly number[] | null {
  const chosen = rangeChosenDays(range, rule);
  if (!chosen) return null;
  const choices = rangeDayChoices(rule)?.days;
  if (choices) return chosen.filter((day) => choices.includes(day));
  const single = ruleDaysOffered(rule, null)?.days;
  if (!single?.length) return null;
  return chosen.some((day) => single.includes(day)) ? null : [];
}

/**
 * Case whose hours keep only the days its rule offers (`rangeDayChoices`), as a case is saved (its rule or its duration
 * changed since they were chosen): those of the other kind and those it no longer offers removed, never refused; none
 * left, or a rule offering no choice (a single day, days that vary), every day (no day chosen). The same as the days of
 * the moments of a routine (`momentsInOpening`).
 * @param {ScheduleCase} item Case.
 * @returns {ScheduleCase} Case.
 */
export function rangeDaysInRule(item: ScheduleCase): ScheduleCase {
  if (item.times.allDay) return item;
  const offered = rangeDayChoices(item.rule);
  const ranges = item.times.ranges.map((range) => {
    const kept = offered ? (rangeShownDays(range, item.rule) ?? []) : [];
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out: written again as kept.
    const { onWeekdays: _weekdays, onDays: _days, ...rest } = range;
    return offered && kept.length ? { ...rest, [offered.kind === 'DAYS' ? 'onDays' : 'onWeekdays']: kept } : rest;
  });
  return { ...item, times: { ...item.times, ranges } };
}

/**
 * Whether some hours start on a day of an occurrence (`chosenDayFalls`): every day without days chosen, else its
 * weekday (daily, weekly) or its place in the occurrence (monthly, yearly: 1 its first day) chosen; none of their days
 * falling in the occurrence, none of its days.
 * @param {TimeRange} range Hours.
 * @param {Recurrence | null | undefined} rule Rule of their case.
 * @param {string} day Day.
 * @param {string} occurrenceStart First day of the occurrence covering it.
 * @returns {boolean} They start that day.
 */
export function rangeOn(range: TimeRange, rule: Recurrence | null | undefined, day: string, occurrenceStart: string): boolean {
  return chosenDayFalls(rangeChosenDays(range, rule), rangeDaysKind(rule) === 'DAYS' ? daysBetween(occurrenceStart, day) + 1 : weekdayOfDate(day));
}

/**
 * Days the hours of a rule can choose among, those its rule and duration allow: the weekdays its occurrences cover
 * (daily: every one; weekly: its weekdays and the days after them its duration covers), or the days of an occurrence
 * (monthly, yearly, over several days: 1st, 2nd, 3rd…). None (no choice): a single day, or a duration up to a day, a
 * week or a month (its days vary).
 * @param {Recurrence | null | undefined} rule Rule.
 * @returns {{ kind: RangeDaysKind, days: number[] } | null} Days offered.
 */
export function rangeDayChoices(rule: Recurrence | null | undefined): { kind: RangeDaysKind; days: number[] } | null {
  const offered = ruleDaysOffered(rule, null);
  return offered && offered.days.length > 1 ? offered : null;
}

/**
 * Days the occurrences of a rule cover, as its hours choose them (`rangeDaysKind`), a single one included: every
 * weekday (daily), its weekdays (or that of its first day) and those after them its duration covers (weekly), or the
 * days of an occurrence (monthly, yearly). None: no rule, or a duration up to a day, a week or a month (its days vary).
 * @param {Recurrence | null | undefined} rule Rule.
 * @param {string | null} start First day of its rhythm (the weekday of a weekly rule without weekdays); none: unknown.
 * @returns {{ kind: RangeDaysKind, days: number[] } | null} Days.
 */
function ruleDaysOffered(rule: Recurrence | null | undefined, start: string | null): { kind: RangeDaysKind; days: number[] } | null {
  if (!rule) return null;
  const duration = rule.duration ?? ONE_DAY;
  if (duration.unit !== 'DAYS') return null;
  const kind = rangeDaysKind(rule);
  if (kind === 'DAYS') return { kind, days: Array.from({ length: duration.count }, (_, index) => index + 1) };
  if (rule.frequency === 'DAILY') return { kind, days: [...ISO_WEEKDAYS] };
  const base = rule.weekdays.length ? rule.weekdays : start ? [weekdayOfDate(start)] : [];
  const days = [...new Set(base.flatMap((weekday) => Array.from({ length: Math.min(7, duration.count) }, (_, index) => ((weekday - 1 + index) % 7) + 1)))].sort((a, b) => a - b);
  return { kind, days };
}

/**
 * Case whose hours keep only the days its rule still has (a piece cut from a case, its weekdays or duration changed):
 * the days each range chose, among those left; a range left with none goes, and the case with it when it has no
 * hours left; a range choosing all the days left chooses none (every day).
 * @param {ScheduleCase} item Case.
 * @param {string} periodStart First day of its period (the weekday of a weekly rule without weekdays).
 * @param {Recurrence | null} [chosenUnder] Rule the days of its ranges were chosen under (they are first read as it
 * reads them, `effectiveRangeDays`). Optional. Default = none: its ranges already as read.
 * @returns {ScheduleCase | null} Case, none without hours left.
 */
export function recutRangeDays(item: ScheduleCase, periodStart: string, chosenUnder?: Recurrence | null): ScheduleCase | null {
  if (item.times.allDay) return item;
  const offered = ruleDaysOffered(item.rule, item.start ?? periodStart);
  if (!offered) return item;
  const field = offered.kind === 'DAYS' ? 'onDays' : 'onWeekdays';
  const ranges = item.times.ranges.flatMap((given) => {
    const range = chosenUnder === undefined ? given : effectiveRangeDays(given, chosenUnder);
    const chosen = range[field];
    if (!chosen?.length) return [range];
    const kept = chosen.filter((day) => offered.days.includes(day));
    if (!kept.length) return [];
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out: replaced by the days kept.
    const { [field]: _left, ...rest } = range;
    return [kept.length === offered.days.length ? rest : { ...rest, [field]: kept }];
  });
  return ranges.length ? { ...item, times: { ...item.times, ranges } } : null;
}

/**
 * Hours with the days they choose as their rule reads them (`rangeChosenDays`: those of the other kind left out, each
 * once), written so before a case is cut or moved.
 * @param {TimeRange} range Hours.
 * @param {Recurrence | null | undefined} rule Rule they were chosen under.
 * @returns {TimeRange} Hours.
 */
function effectiveRangeDays(range: TimeRange, rule: Recurrence | null | undefined): TimeRange {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out: written again as read.
  const { onWeekdays: _weekdays, onDays: _days, ...rest } = range;
  const chosen = rangeChosenDays(range, rule);
  return chosen ? { ...rest, [rangeDaysKind(rule) === 'DAYS' ? 'onDays' : 'onWeekdays']: [...chosen] } : rest;
}

/**
 * Hours with their weekdays turned by a number of days (their days of an occurrence as they are).
 * @param {TimeRange} range Hours.
 * @param {number} days Days moved (negative: earlier).
 * @returns {TimeRange} Hours.
 */
const turnedRangeDays = (range: TimeRange, days: number): TimeRange =>
  range.onWeekdays?.length ? { ...range, onWeekdays: [...new Set(range.onWeekdays.map((weekday) => ((((weekday - 1 + days) % 7) + 7) % 7) + 1))].sort((a, b) => a - b) } : range;

/**
 * Name of a day hours can choose: its weekday (« lun. »), or its place in the occurrence (« 1er jour »).
 * @param {RangeDaysKind} kind How the days are chosen.
 * @param {number} day Weekday (1 Monday to 7), or place (1: the first day).
 * @returns {string} Name.
 */
export const rangeDayLabel = (kind: RangeDaysKind, day: number): string => (kind === 'DAYS' ? `${ordinal(day)} jour` : WEEKDAY_SHORT_LABELS[day - 1]);

/**
 * Whether two hours of a rule may start on the same day (neither chose its days, or they chose a day in common).
 * @param {TimeRange} a Hours.
 * @param {TimeRange} b Other hours.
 * @param {Recurrence | null | undefined} rule Rule of their case.
 * @returns {boolean} They share a day.
 */
function shareDay(a: TimeRange, b: TimeRange, rule: Recurrence | null | undefined): boolean {
  const first = rangeChosenDays(a, rule);
  const second = rangeChosenDays(b, rule);
  return !first || !second || first.some((day) => second.includes(day));
}

/**
 * Pieces of the hours of a case starting on a day, one per day they cover: its start to midnight (« 24:00 »), whole
 * days, midnight (« 00:00 ») to its end; the hours of a single day as they are.
 * @param {string} date Start day.
 * @param {TimeRange} range Hours.
 * @returns {{ date: string, start: string, end: string }[]} Pieces, by day.
 */
export function rangePieces(date: string, range: TimeRange): { date: string; start: string; end: string }[] {
  const days = range.days ?? 0;
  if (!days) return [{ date, start: range.start, end: range.end }];
  return Array.from({ length: days + 1 }, (_, index) => ({
    date: addDays(date, index),
    start: index === 0 ? range.start : '00:00',
    end: index === days ? range.end : '24:00',
  })).filter((piece) => piece.end > piece.start);
}

/**
 * Days the hours of a case cover from their start day (1: that day only; « J+2 »: 3).
 * @param {readonly TimeRange[]} ranges Hours.
 * @returns {number} Days.
 */
export const rangesDays = (ranges: readonly TimeRange[]): number => Math.max(1, ...ranges.map((range) => (range.days ?? 0) + (range.days && range.end === '00:00' ? 0 : 1)));

/**
 * Hours proposed by « Ajouter des horaires » after those of a case: 09:00–12:30 first; after a range ending the same
 * day, the afternoon (14:00–18:00 after a morning, else up to 23:59 from its end); after a range ending on a later
 * day (« 20:00–14:00 le lendemain »), from its end time on the first day (after the ranges it falls in), up to 4
 * hours and before the next range starting that day (14:00–18:00), never over another range.
 * @param {readonly TimeRange[]} ranges Hours of the case.
 * @returns {TimeRange} Hours proposed.
 */
export function nextRange(ranges: readonly TimeRange[]): TimeRange {
  const last = ranges.at(-1);
  if (!last) return { start: '09:00', end: '12:30' };
  const sameDay = { start: last.end < '13:00' ? '14:00' : last.end, end: last.end < '13:00' ? '18:00' : '23:59' };
  if (!last.days) return sameDay;
  const spans = ranges.map(rangeSpan);
  // From its end time, after the ranges of the first day it falls in.
  let start = timeToMinutes(last.end);
  for (let covering = spans.find((span) => timeToMinutes(span.start) <= start && start < timeToMinutes(span.start) + span.minutes); covering; ) {
    start = timeToMinutes(covering.start) + covering.minutes;
    if (start >= DAY_MINUTES) return sameDay;
    covering = spans.find((span) => timeToMinutes(span.start) <= start && start < timeToMinutes(span.start) + span.minutes);
  }
  const end = Math.min(start + 240, DAY_MINUTES - 1, ...spans.map((span) => timeToMinutes(span.start)).filter((other) => other > start));
  return end > start ? { start: minutesToTime(start), end: minutesToTime(end) } : sameDay;
}

/** Which days a case is on: every day of its period, weekdays (every n weeks), every n days, a day of the month
 * (every n months) or of a month of the year (every n years). */
const SCHEDULE_PATTERNS = ['DAILY', 'WEEKLY', 'EVERY_N_DAYS', 'MONTHLY', 'YEARLY'] as const;
export type SchedulePattern = (typeof SCHEDULE_PATTERNS)[number];

/**
 * Whether hours running into a later day (a night « 22:00–06:00 le lendemain ») overlap other hours starting on that
 * day (« 05:00–07:00 » the day after): the days each starts on are those it chose, else those of its rule
 * (`ruleDaysOffered`); weekdays follow each other across the week (Sunday, then Monday) only for a rule every week or
 * every day (not every two weeks, nor even or odd weeks), the days of an occurrence never run into the next one. Hours of a rule whose days vary (a duration up to
 * a day, a week, a month) or without rule: not checked.
 * @param {readonly TimeRange[]} ranges Hours of a case.
 * @param {Recurrence | null | undefined} rule Rule of the case.
 * @returns {boolean} Some overlap.
 */
function laterDayOverlaps(ranges: readonly TimeRange[], rule: Recurrence | null | undefined): boolean {
  const offered = ruleDaysOffered(rule, null);
  if (!rule || !offered?.days.length) return false;
  const wraps = offered.kind === 'WEEKDAYS' && (rule.frequency === 'DAILY' || rhythmInterval(rule) === 1);
  const startsOn = (range: TimeRange) => (rangeChosenDays(range, rule) ?? offered.days).filter((day) => offered.days.includes(day));
  /**
   * Day some days after a day, in the cycle of the rule; none out of it.
   * @param {number} day Day (weekday, or place in the occurrence).
   * @param {number} after Days after.
   * @returns {number | null} Day.
   */
  const later = (day: number, after: number): number | null => {
    if (offered.kind === 'WEEKDAYS' && wraps) return ((day - 1 + after) % 7) + 1;
    return day + after <= (offered.kind === 'WEEKDAYS' ? 7 : Math.max(...offered.days)) ? day + after : null;
  };
  return ranges.some((range) => {
    const end = timeToMinutes(range.start) + rangeSpan(range).minutes;
    const days = startsOn(range);
    for (let after = 1; end > after * DAY_MINUTES; after += 1) {
      const reached = new Set(days.map((day) => later(day, after)).filter((day): day is number => day !== null));
      if (ranges.some((other) => other !== range && end > after * DAY_MINUTES + timeToMinutes(other.start) && startsOn(other).some((day) => reached.has(day)))) return true;
      if (after >= 7) break;
    }
    return false;
  });
}

/**
 * Checks the hours of a schedule case: some time ranges unless the whole day, none overlapping another, a night
 * included over the hours of the day after (`laterDayOverlaps`).
 * @param {{ allDay: boolean, ranges: { start: string, end: string }[] }} times Hours of the case.
 * @param {z.RefinementCtx} context Refinement context.
 * @param {string[]} path Path of the hours in the case.
 * @returns {void}
 */
function refineScheduleTimes(times: { allDay: boolean; ranges: TimeRange[] }, context: z.RefinementCtx, path: string[], rule: Recurrence | null = null): void {
  if (!times.allDay && !times.ranges.length) context.addIssue({ code: 'custom', path: [...path, 'ranges'], message: 'Ajoutez des horaires, ou « Journée entière ».' });
  const sorted = [...times.ranges].sort((a, b) => a.start.localeCompare(b.start));
  // Hours over several days run until their end (« le lendemain »…); only those starting on a same day can overlap.
  const overlapping = sorted.some((range, index) =>
    sorted.slice(0, index).some((previous) => shareDay(previous, range, rule) && timeToMinutes(previous.start) + rangeSpan(previous).minutes > timeToMinutes(range.start)),
  );
  if (overlapping || laterDayOverlaps(sorted, rule)) context.addIssue({ code: 'custom', path: [...path, 'ranges'], message: 'Des horaires se chevauchent.' });
}

/**
 * A case of a schedule: on which days (every day, weekdays every n weeks, every n days) and with which hours (time
 * ranges, or the whole day). The same hours on all its days.
 */
const scheduleCaseSchema = z
  .object({
    pattern: z.enum(SCHEDULE_PATTERNS),
    /** WEEKLY: 1 (Monday) to 7 (Sunday). */
    weekdays: z.array(z.number().int().min(1).max(7)).max(7).default([]),
    /** WEEKLY: every n weeks; EVERY_N_DAYS: every n days; MONTHLY: every n months; YEARLY: every n years. */
    every: z.number().int().min(1, 'Au moins 1.').max(366, '366 au plus.').default(1),
    /**
     * MONTHLY, YEARLY: a day number (the 15th, the last day when the month has fewer), or the nth weekday; YEARLY
     * only: a week of the year (ISO number), or a whole month.
     */
    monthlyMode: z.enum(['DAY', 'WEEKDAY', 'WEEK', 'MONTH']).default('DAY'),
    monthDay: z.number().int().min(1).max(31).default(1),
    /** WEEKDAY mode: 1 to 4, or -1 for the last one of the month… */
    position: z.union([z.literal(-1), z.number().int().min(1).max(4)]).default(1),
    /** …of this weekday, 1 (Monday) to 7. */
    weekday: z.number().int().min(1).max(7).default(1),
    /** YEARLY: month, 1 to 12. */
    month: z.number().int().min(1).max(12).default(1),
    /** YEARLY, WEEK mode: ISO week number, 1 to 53 (a year without a 53rd week has none). */
    week: z.number().int().min(1).max(53).default(1),
    /** Last day of each occurrence (DAY mode: day number, and month for YEARLY), week (WEEK mode) or month (MONTH mode); none: its first one only. An end before the start ends in the next month or year. */
    toDay: z.number().int().min(1).max(31).nullable().default(null),
    toMonth: z.number().int().min(1).max(12).nullable().default(null),
    toWeek: z.number().int().min(1).max(53).nullable().default(null),
    /** Days each occurrence lasts, from its first day (weekdays, every n days, nth weekday…); 1: that day only. */
    days: z.number().int().min(1, 'Au moins 1 jour.').max(366, '366 jours au plus.').default(1),
    /** First day of the rhythm (its week for WEEKLY); none: the start of the period. */
    from: daySchema().nullable().default(null),
    allDay: z.boolean().default(false),
    ranges: z.array(timeRangeSchema).max(12, '12 tranches au plus.').default([]),
    /** First and last days it applies (none: the whole period), dates included. */
    since: daySchema().nullable().default(null),
    until: daySchema().nullable().default(null),
  })
  .superRefine((item, context) => {
    if (!endsAfter(item.since, item.until)) context.addIssue({ code: 'custom', path: ['until'], message: END_AFTER_START });
    if (item.pattern !== 'YEARLY' && (item.monthlyMode === 'WEEK' || item.monthlyMode === 'MONTH'))
      context.addIssue({ code: 'custom', path: ['monthlyMode'], message: 'Semaine ou mois : chaque année seulement.' });
    if (item.pattern === 'WEEKLY' && !item.weekdays.length) context.addIssue({ code: 'custom', path: ['weekdays'], message: NO_WEEKDAY_CHOSEN });
    refineScheduleTimes(item, context, []);
  });
/** Case of a schedule in its former form (pattern, every…), read and converted (see `scheduleCaseRepetition`). */
type LegacyScheduleCase = z.infer<typeof scheduleCaseSchema>;

/** Hours of the days of a schedule case: time ranges, or the whole day. */
const scheduleTimesSchema = z.object({
  allDay: z.boolean().default(false),
  ranges: z.array(timeRangeSchema).max(12, '12 tranches au plus.').default([]),
});
export type ScheduleTimes = z.infer<typeof scheduleTimesSchema>;

/**
 * Checks a case of a schedule: some weekdays when weekly, and its hours.
 * @param {{ rule: Recurrence | null, times: ScheduleTimes }} item Case.
 * @param {z.RefinementCtx} context Refinement context.
 * @returns {void}
 */
function refineScheduleCase(item: { rule: Recurrence | null; times: ScheduleTimes }, context: z.RefinementCtx): void {
  if (item.rule?.frequency === 'WEEKLY' && !item.rule.weekdays.length) context.addIssue({ code: 'custom', path: ['rule', 'weekdays'], message: NO_WEEKDAY_CHOSEN });
  refineScheduleTimes(item.times, context, ['times'], item.rule);
}

/** A case of a schedule: its « Début », its rule (with its end and how long each occurrence lasts) and its hours. */
const scheduleRepetitionCaseSchema = repetitionCaseSchema(scheduleTimesSchema).superRefine(refineScheduleCase);
/** The same as stored, maybe in its former form (a period, an anchor), read by `readScheduleCases`. */
const storedScheduleCaseSchema = storedRepetitionCaseSchema(scheduleTimesSchema).superRefine(refineScheduleCase);
export type ScheduleCase = RepetitionCase<ScheduleTimes>;

/** Cases a period may have (`scheduleCasesSchema`). */
const MAX_CASES = 20;

/** Cases of a period (a schedule's, an exception's, the hours of a task), 20 at most. */
export const scheduleCasesSchema = z.array(scheduleRepetitionCaseSchema).max(MAX_CASES, '20 cas au plus.');

/** Kinds an exception of a schedule may have: « supprimée » (no slot) or « modifiée » (hours of its own). */
export const SCHEDULE_EXCEPTION_KINDS = ['NONE', 'MOVED'] as const satisfies readonly RuleExceptionKind[];

/** Refusal of an occurrence « modifiée » of a schedule without hours of its own. */
const MOVED_WITHOUT_HOURS = 'Une occurrence modifiée a ses propres horaires.';
/** Refusal of an occurrence « supprimée » of a schedule with hours of its own. */
const NONE_WITH_HOURS = 'Une occurrence supprimée n’a pas d’horaires.';

/**
 * Exception of a schedule, in the common shape of the exceptions (`ruleExceptionSchema`: a day, or a period `date` →
 * `to`, and its kind), with its reason (« Congés ») and, « modifiée », the hours it has instead of the general ones (its
 * cases); « supprimée »: no slot those days. Dates included.
 */
const scheduleExceptionFields = ruleExceptionSchema.pick({ date: true, to: true, startDate: true, reason: true }).extend({ kind: z.enum(SCHEDULE_EXCEPTION_KINDS) });

const scheduleExceptionSchema = scheduleExceptionFields.extend({ cases: scheduleCasesSchema.default([]) }).superRefine((exception, context) => {
  if (exception.kind === 'MOVED' && !exception.cases.length) context.addIssue({ code: 'custom', path: ['cases'], message: MOVED_WITHOUT_HOURS });
  if (exception.kind === 'NONE' && exception.cases.length) context.addIssue({ code: 'custom', path: ['cases'], message: NONE_WITH_HOURS });
});
export type ScheduleException = z.infer<typeof scheduleExceptionSchema>;

/**
 * Exception of a schedule over a period: « modifiée » with the hours given (its cases), else « supprimée »; a period of
 * one day is that day; a day « modifiée » may take place on another day (`startDate`: its hours there, none on its own).
 * @param {{ date: string, to?: string | null, startDate?: string | null, reason?: string | null, cases?: readonly ScheduleCase[] }} period Period, day it moves to, reason and hours.
 * @returns {ScheduleException} Exception.
 */
export function scheduleException(period: { date: string; to?: string | null; startDate?: string | null; reason?: string | null; cases?: readonly ScheduleCase[] }): ScheduleException {
  const cases = [...(period.cases ?? [])];
  const days = period.to && period.to > period.date;
  return {
    date: period.date,
    ...(days && { to: period.to }),
    kind: cases.length ? 'MOVED' : 'NONE',
    // Moved to another day: an occurrence « modifiée » of a day only.
    ...(cases.length && !days && period.startDate && period.startDate !== period.date && { startDate: period.startDate }),
    ...(period.reason && { reason: period.reason }),
    cases,
  };
}

/**
 * Exceptions kept next to some cases (those of a schedule, the « Horaires » of a task), never in their rules:
 * `MAX_RULE_EXCEPTIONS` at most, in the one shape of the exceptions (`refineExceptionShapes`: one per day, its refusal
 * under the day of the second one).
 */
export const scheduleExceptionsSchema = z
  .array(scheduleExceptionSchema)
  .max(MAX_RULE_EXCEPTIONS, `${MAX_RULE_EXCEPTIONS} exceptions au plus.`)
  .superRefine((exceptions, context) => {
    refineExceptionShapes(exceptions, context);
  });

/** Planned time slots: a label, a kind, a period, its cases, and exceptions (days or periods « supprimées » or « modifiées »). */
export const workScheduleSchema = z
  .object({
    label: requiredText(),
    startDate: daySchema(),
    endDate: daySchema().nullable(),
    cases: scheduleCasesSchema.min(1, 'Ajoutez au moins un cas.'),
    exceptions: scheduleExceptionsSchema,
    /** Kind of time it plans; none: working hours (or, an éphéméride, no kind). */
    typeId: z.string().nullish(),
    /** An éphéméride, not a créneau: with a kind, that of the kind (set by the API). */
    ephemeris: z.boolean().default(false),
    /** « Indisponible »: nothing is scheduled during its slots; with a kind, that of the kind (set by the API). */
    unavailable: z.boolean().default(false),
    /** Reminders of an éphéméride, every kind; omitted: left unchanged. A créneau rings none. */
    reminders: startRemindersSchema.optional(),
  })
  .superRefine((schedule, context) => {
    if (!endsAfter(schedule.startDate, schedule.endDate)) context.addIssue({ code: 'custom', path: ['endDate'], message: END_AFTER_START });
  });
export type WorkScheduleInput = z.input<typeof workScheduleSchema>;

/**
 * Cases and the exceptions kept next to them, as a schedule holds them and the « Horaires » of a task do (no period, no
 * kind: those of a schedule are its own).
 */
export interface ScheduleHours {
  cases: readonly ScheduleCase[];
  exceptions: readonly ScheduleException[];
}

/** Stored schedule, as the functions below read it. */
export interface WorkScheduleRule extends ScheduleHours {
  id: string;
  label: string;
  startDate: string;
  endDate: string | null;
  /** Kind of time it plans; none: working hours (or, an éphéméride, no kind). */
  typeId?: string | null;
  /** An éphéméride (holidays, birthday…), not a créneau: never in the free time, the working hours nor the planned time. */
  ephemeris?: boolean;
  /**
   * « Indisponible » in the workspace the calculation runs in (its own flag, or that of its kind; of another workspace:
   * that of the subscription of this one to its kind): nothing is scheduled during its slots. Optional. Default = false.
   */
  unavailable?: boolean;
  /** Archived: gives no moment to the slot conditions. Optional. Default = false. */
  archived?: boolean;
  /** Of an archived kind: gives no moment to the slot conditions either. Optional. Default = false. */
  kindArchived?: boolean;
}

/**
 * Case of every day, the whole day: that of a new éphéméride (holidays: every day of its period).
 * @returns {ScheduleCase} Case.
 */
export const wholeDaysCase = (): ScheduleCase => ({ start: null, rule: { ...DEFAULT_RECURRENCE, frequency: 'DAILY' }, times: { allDay: true, ranges: [] } });

/** Name of an éphéméride without kind (it has no default kind, unlike the créneaux: « Travail »). */
export const UNTYPED_EPHEMERIS_LABEL = 'Éphéméride';

/**
 * The créneaux of some schedules, their éphémérides left out: what the free time, the working hours (the hint of an
 * event out of them, the planned time) count.
 * @template T
 * @param {readonly T[]} schedules Schedules.
 * @returns {T[]} Créneaux.
 */
export const slotSchedules = <T extends { ephemeris?: boolean | null }>(schedules: readonly T[]): T[] => schedules.filter((schedule) => !schedule.ephemeris);

/**
 * The schedules the slot conditions count: neither archived nor of an archived kind. The others may still
 * be named by a condition (shown « archivé »), they just give it no moment, nor take any from the free time.
 * @template T
 * @param {readonly T[]} schedules Schedules.
 * @returns {T[]} Schedules counted.
 */
export const countedSchedules = <T extends { archived?: boolean | null; kindArchived?: boolean | null }>(schedules: readonly T[]): T[] =>
  schedules.filter((schedule) => !schedule.archived && !schedule.kindArchived);

/** Planned time slot on a date. */
export interface PlannedSlot {
  date: string;
  start: string;
  end: string;
  /** The whole day ("00:00" to "24:00"). */
  allDay: boolean;
  scheduleId: string;
  /** A day of hours over several days: the day they start on and those hours (moved or changed as a whole, from their panel). Optional. */
  partOf?: { date: string; range: TimeRange };
  /** An occurrence « modifiée » moved to this day: the day of its rule, whose exception holds it. Optional. */
  movedFrom?: string;
  /** A later day of a whole-day occurrence of several days: the first day of that occurrence (shown and changed as one). Optional. */
  occurrenceStart?: string;
}

/**
 * ISO weekday of a date.
 * @param {string} date YYYY-MM-DD.
 * @returns {number} 1 (Monday) to 7 (Sunday).
 */
export function weekdayOf(date: string): number {
  return weekdayOfDate(date);
}

/**
 * Monday of the week of a date.
 * @param {string} date YYYY-MM-DD.
 * @returns {string} Monday.
 */
function mondayOf(date: string): string {
  return addDays(date, 1 - weekdayOf(date));
}

/**
 * Year an ISO week belongs to (that of its Thursday).
 * @param {string} date YYYY-MM-DD.
 * @returns {number} Year.
 */
export function isoWeekYear(date: string): number {
  return yearOfDay(addDays(date, 4 - weekdayOf(date)));
}

/**
 * Rhythm start of a case as the common repetition counts it: early enough for every occurrence the case had (those
 * counted from the start of its month, year or ISO year, or a week of its rhythm before the period), on its rhythm.
 * @param {LegacyScheduleCase} item Case.
 * @param {string} periodStart First day of its period.
 * @returns {string} Anchor.
 */
function caseAnchor(item: LegacyScheduleCase, periodStart: string): string {
  const anchor = item.from ?? periodStart;
  if (item.pattern === 'EVERY_N_DAYS') return anchor;
  if (item.pattern === 'MONTHLY') return `${monthOfDay(anchor)}-01`;
  if (item.pattern === 'YEARLY' && item.monthlyMode === 'WEEK') {
    // Monday of the first ISO week of its ISO year.
    const year = isoWeekYear(anchor);
    return mondayOf(`${year}-01-04`);
  }
  if (item.pattern === 'YEARLY') return `${yearOfDay(anchor)}-01-01`;
  // Every day, weeks: the Monday of a week of its rhythm early enough for an occurrence started before the period to
  // cover its first days.
  const monday = mondayOf(anchor);
  const earliest = mondayOf(addDays(periodStart, 1 - item.days));
  const back = Math.max(0, Math.ceil(daysBetween(earliest, monday) / 7 / item.every));
  return addDays(monday, -7 * item.every * back);
}

/**
 * Schedule case of the former form as a case of the common repetition (its rule, how long each occurrence lasts, its
 * period and hours).
 * @param {LegacyScheduleCase} item Case.
 * @param {string} periodStart First day of its period (rhythm start without `from`).
 * @returns {ScheduleCase | null} Case, none when it has no occurrence left (`periodCase`).
 */
function scheduleCaseRepetition(item: LegacyScheduleCase, periodStart: string): ScheduleCase | null {
  const base = { ...DEFAULT_RECURRENCE, interval: item.every };
  const days: Duration = { ...ONE_DAY, count: item.days };
  const toDay = (month: number | null): Duration => ({ ...ONE_DAY, unit: 'TO_DAY', day: item.toDay, month });
  let rule: Recurrence;
  let duration = days;
  switch (item.pattern) {
    case 'DAILY':
      rule = { ...base, frequency: 'DAILY', interval: 1 };
      break;
    case 'EVERY_N_DAYS':
      rule = { ...base, frequency: 'DAILY' };
      break;
    case 'WEEKLY':
      rule = { ...base, frequency: 'WEEKLY', weekdays: item.weekdays };
      break;
    case 'MONTHLY':
      rule = { ...base, frequency: 'MONTHLY', monthlyMode: item.monthlyMode === 'WEEKDAY' ? 'WEEKDAY' : 'DAY', monthDay: item.monthDay, position: item.position, weekday: item.weekday };
      if (item.monthlyMode === 'DAY' && item.toDay !== null) duration = toDay(null);
      break;
    case 'YEARLY':
      if (item.monthlyMode === 'WEEK') {
        rule = { ...base, frequency: 'YEARLY', monthlyMode: 'WEEK', week: item.week, weekday: 1 };
        duration = { ...ONE_DAY, unit: 'TO_WEEK', week: item.toWeek ?? item.week };
      } else if (item.monthlyMode === 'MONTH') {
        rule = { ...base, frequency: 'YEARLY', monthlyMode: 'DAY', month: item.month, monthDay: 1 };
        duration = { ...ONE_DAY, unit: 'TO_MONTH', month: item.toMonth ?? item.month };
      } else {
        rule = { ...base, frequency: 'YEARLY', monthlyMode: item.monthlyMode, month: item.month, monthDay: item.monthDay, position: item.position, weekday: item.weekday };
        if (item.monthlyMode === 'DAY' && item.toDay !== null) duration = toDay(item.toMonth ?? item.month);
      }
      break;
  }
  // eslint-disable-next-line no-restricted-syntax -- a case of the former form, read through periodCase.
  return periodCase({ start: null, since: item.since, until: item.until, anchor: caseAnchor(item, periodStart), rule: { ...rule, duration }, times: { allDay: item.allDay, ranges: item.ranges } }, periodStart);
}

/**
 * Whether a case is on a date (its period checked apart).
 * @param {ScheduleCase} item Case.
 * @param {string} periodStart First day of its period (rhythm start without `from`).
 * @param {string} date YYYY-MM-DD.
 * @returns {boolean} On that day.
 */
function caseOn(item: ScheduleCase, periodStart: string, date: string): boolean {
  return caseSpanOn(item, periodStart, date) !== null;
}

/**
 * Exception of a schedule a day follows, among those covering it: the one started last; on the same day, the shorter
 * one (a day changed within a longer exception).
 * @param {readonly ScheduleException[]} exceptions Exceptions.
 * @param {string} date YYYY-MM-DD.
 * @returns {ScheduleException | null} Exception, none.
 */
export function scheduleExceptionOn(exceptions: readonly ScheduleException[], date: string): ScheduleException | null {
  return (
    exceptions
      .filter((item) => item.date <= date && date <= exceptionEnd(item))
      .sort((a, b) => b.date.localeCompare(a.date) || exceptionEnd(a).localeCompare(exceptionEnd(b)))[0] ?? null
  );
}

/**
 * Whether an exception is an occurrence « modifiée » of one day (without `to`).
 * @param {ScheduleException} exception Exception.
 * @returns {boolean} Of one day.
 */
const oneDayModified = (exception: ScheduleException): boolean => exception.kind === 'MOVED' && exceptionEnd(exception) === exception.date;

/**
 * Whether a slot is one of an occurrence « modifiée » of one day on its own day (not moved to another day): changed
 * alone whatever the scope, its period holding that occurrence only.
 * @param {WorkScheduleRule} schedule Schedule.
 * @param {ScheduleSlotTime} slot Slot.
 * @returns {boolean} Of such an occurrence.
 */
function isOneOccurrence(schedule: WorkScheduleRule, slot: ScheduleSlotTime): boolean {
  const held = slot.movedFrom ? null : scheduleExceptionOn(schedule.exceptions, slot.date);
  return Boolean(held && oneDayModified(held) && !held.startDate);
}

/**
 * Exception of one day (without `to`, « supprimée » or « modifiée ») that replaces the whole occurrence starting that
 * day of some cases: the day would follow those cases without it (the general ones, or those of a period). An exception
 * on a later day of an occurrence replaces that day only.
 * @param {readonly ScheduleException[]} exceptions Exceptions of the schedule.
 * @param {ScheduleException | null} owner Exception whose cases they are, none: the general ones.
 * @param {string} day First day of the occurrence.
 * @returns {ScheduleException | null} Exception, none.
 */
function replacingException(exceptions: readonly ScheduleException[], owner: ScheduleException | null, day: string): ScheduleException | null {
  const exception = exceptions.find((item) => item !== owner && item.date === day && exceptionEnd(item) === day);
  if (!exception) return null;
  return scheduleExceptionOn(
    exceptions.filter((item) => item !== exception),
    day,
  ) === owner
    ? exception
    : null;
}

/**
 * Cases in force on a date: those of the exception covering it (the one started last, then the shorter, when several
 * do: « modifiée », its own; « supprimée », none), or else the general ones; with the first day of their period.
 * @param {WorkScheduleRule} schedule Schedule.
 * @param {string} date YYYY-MM-DD.
 * @returns {{ cases: readonly ScheduleCase[], from: string, exception: ScheduleException | null }} Cases.
 */
function casesOn(schedule: WorkScheduleRule, date: string): { cases: readonly ScheduleCase[]; from: string; exception: ScheduleException | null } {
  const exception = scheduleExceptionOn(schedule.exceptions, date);
  // « Modifiée » moved to another day: its hours are there, none on its own day.
  const cases = exception ? (exception.kind === 'MOVED' && !exception.startDate ? exception.cases : []) : schedule.cases;
  return { cases: cases.map((item) => withSkippedOccurrences(item, schedule.exceptions, exception)), from: exception ? exception.date : schedule.startDate, exception };
}

/**
 * Case as written back to its schedule: its rule of its rhythm alone (its occurrences « supprimées » are those of the
 * schedule, `withSkippedOccurrences`).
 * @param {ScheduleCase} item Case.
 * @returns {ScheduleCase} Case.
 */
const rhythmCase = (item: ScheduleCase): ScheduleCase => (item.rule && ruleExceptions(item.rule).length ? { ...item, rule: withoutExceptions(item.rule) } : item);

/** Days « supprimée » of a list of exceptions, once per list. */
const deletedCache = new WeakMap<readonly ScheduleException[], ReadonlySet<string>>();

/**
 * Days where the exception a day follows (`scheduleExceptionOn`) is « supprimée », read once per list of exceptions
 * (never changed in place), `MAX_RULE_EXCEPTIONS` days in all at most.
 * @param {readonly ScheduleException[]} exceptions Exceptions.
 * @returns {ReadonlySet<string>} Days.
 */
function deletedDaysOf(exceptions: readonly ScheduleException[]): ReadonlySet<string> {
  const known = deletedCache.get(exceptions);
  if (known) return known;
  // In the order a day follows them: the one started last, then the shorter; the first one met wins.
  const ordered = [...exceptions].sort((a, b) => b.date.localeCompare(a.date) || exceptionEnd(a).localeCompare(exceptionEnd(b)));
  const seen = new Set<string>();
  const days = new Set<string>();
  for (const exception of ordered) {
    for (let day = exception.date; day <= exceptionEnd(exception) && days.size < MAX_RULE_EXCEPTIONS; day = addDays(day, 1)) {
      if (seen.has(day)) continue;
      seen.add(day);
      if (exception.kind === 'NONE') days.add(day);
    }
  }
  deletedCache.set(exceptions, days);
  return days;
}

/** Cases read with the occurrences « supprimées » of their schedule, once per list of exceptions (never changed in place: a change is a new list). */
const skippedCache = new WeakMap<readonly ScheduleException[], Map<ScheduleException | null, WeakMap<ScheduleCase, ScheduleCase>>>();

/**
 * Case read with the occurrences « supprimées » of its schedule that do not take place: those whose every day the
 * exceptions without hours of the schedule cover, so that they take no place in its number of times (only a rule
 * limited to a number of times: any other one is not changed, the days are left out anyway, `casesOn`). The one
 * reader of the cases of a schedule (`casesOn`, `plannedSlots`, the moves, the typical weeks); written back through
 * `rhythmCase`.
 * @param {ScheduleCase} item Case.
 * @param {readonly ScheduleException[]} exceptions Exceptions of the schedule.
 * @returns {ScheduleCase} Case.
 */
export function withSkippedOccurrences(item: ScheduleCase, exceptions: readonly ScheduleException[], owner: ScheduleException | null = null): ScheduleCase {
  const { rule } = item;
  if (!rule || rule.count === null || !exceptions.some((exception) => exception.kind === 'NONE')) return item;
  const byOwner = skippedCache.get(exceptions) ?? new Map<ScheduleException | null, WeakMap<ScheduleCase, ScheduleCase>>();
  skippedCache.set(exceptions, byOwner);
  const byCase = byOwner.get(owner) ?? new WeakMap<ScheduleCase, ScheduleCase>();
  byOwner.set(owner, byCase);
  const known = byCase.get(item);
  if (known) return known;
  const none = exceptions.filter((exception) => exception.kind === 'NONE');
  // A day without slot: the exception it follows (`casesOn`) is « supprimée »; and a day its cases are in force: the
  // days of its period for those of an exception, those no exception « modifiée » covers for the general ones.
  const deleted = deletedDaysOf(exceptions);
  const moved = exceptions.filter((exception) => exception.kind === 'MOVED');
  const inForce = (day: string) =>
    owner ? owner.date <= day && day <= exceptionEnd(owner) : !moved.some((exception) => exception.date <= day && day <= exceptionEnd(exception));
  const covered = (day: string) => deleted.has(day) && inForce(day);
  const duration = rule.duration ?? ONE_DAY;
  const skipped: string[] = [];
  for (const exception of none) {
    for (let day = exception.date; day <= exceptionEnd(exception) && skipped.length < MAX_RULE_EXCEPTIONS; day = addDays(day, 1)) {
      const end = spanEnd(duration, day);
      // Its first day « supprimée » alone: the whole occurrence (`replacingException`); else every one of its days.
      let whole = covered(day);
      if (end > day && whole && replacingException(exceptions, owner, day) === exception) {
        skipped.push(day);
        continue;
      }
      for (let other = addDays(day, 1); other <= end && whole; other = addDays(other, 1)) whole = covered(other);
      if (whole) skipped.push(day);
    }
  }
  const read = skipped.length ? { ...item, rule: withExceptions(rule, [...ruleExceptions(rule), ...skippedExceptions(skipped)]) } : item;
  byCase.set(item, read);
  return read;
}

/**
 * Case limited to a number of times read as ending on its last occurrence as its schedule counts it (its occurrences
 * « supprimées » taking no place, `withSkippedOccurrences`): its number of times turned into that end, its rule of its
 * rhythm alone; any other case as it is. The days it gives back are those it skipped, its end does not move (typical
 * weeks, the days a deleted day would have).
 * @param {ScheduleCase} item Case.
 * @param {readonly ScheduleException[]} exceptions Exceptions of the schedule.
 * @param {ScheduleException | null} owner Exception whose cases it is, none: a general one.
 * @param {string} periodStart First day of its period (its rhythm counts from it without a « Début »).
 * @returns {ScheduleCase} Case.
 */
export function countedUntil(item: ScheduleCase, exceptions: readonly ScheduleException[], owner: ScheduleException | null, periodStart: string): ScheduleCase {
  if (!item.rule || item.rule.count === null) return item;
  const { rule } = withSkippedOccurrences(item, exceptions, owner);
  const start = item.start ?? periodStart;
  // No occurrence at all (every one deleted): none either, a day before its first one.
  return { ...item, rule: { ...withoutExceptions(rule!), count: null, until: lastOccurrenceTakingPlace(rule!, start) ?? addDays(start, -1) } };
}

/**
 * Planned time slots between two dates (included), by date and start.
 * @param {readonly WorkScheduleRule[]} schedules Schedules.
 * @param {string} from First date.
 * @param {string} to Last date.
 * @returns {PlannedSlot[]} Slots.
 */
export function plannedSlots(schedules: readonly WorkScheduleRule[], from: string, to: string): PlannedSlot[] {
  const result: PlannedSlot[] = [];
  for (const schedule of schedules) {
    // Hours over several days started before the first date reach into it.
    const reach = Math.max(1, ...[...schedule.cases, ...schedule.exceptions.flatMap((exception) => exception.cases)].map((item) => (item.times.allDay ? 1 : rangesDays(item.times.ranges)))) - 1;
    const scanFrom = addDays(from, -reach);
    /**
     * Days each case of a period covers between the two dates, with its hours; for an occurrence « modifiée » of one
     * day, the occurrences of its cases on the day it takes place, each from that day to its end.
     * @param {readonly ScheduleCase[]} cases Cases.
     * @param {string} periodStart First day of their period.
     * @param {ScheduleException | null} owner Exception whose cases they are, none: the general ones.
     * @param {string} [day] Day an occurrence « modifiée » of one day takes place (its own, or the one it is moved to). Optional.
     * @returns {{ days: Map<string, string>, times: ScheduleTimes, rule: Recurrence | null }[]} Cases.
     */
    const covered = (cases: readonly ScheduleCase[], periodStart: string, owner: ScheduleException | null, day?: string) =>
      cases.map((item) => {
        // Each day with the first day of its occurrence (the days its hours choose count from it).
        const days = new Map<string, string>();
        const read = withSkippedOccurrences(item, schedule.exceptions, owner);
        for (const span of day ? caseSpans(read, periodStart, day, day) : caseSpans(read, periodStart, scanFrom, to)) {
          // An occurrence of several days whose first day has an exception of its own: replaced as a whole.
          if (!day && span.end > span.start && replacingException(schedule.exceptions, owner, span.start)) continue;
          for (let other = day ?? span.start; other <= span.end; other = addDays(other, 1)) if (!days.has(other)) days.set(other, span.start);
        }
        return { days, times: item.times, rule: item.rule };
      });
    const general = covered(schedule.cases, schedule.startDate, null);
    const exceptions = new Map(
      schedule.exceptions.map((exception) => [exception, covered(exception.cases, exception.date, exception, oneDayModified(exception) && !exception.startDate ? exception.date : undefined)]),
    );
    // Occurrences « modifiée » moved to another day: their hours on that day, counted from it.
    const movedIn = schedule.exceptions.filter((exception) => exception.kind === 'MOVED' && exception.startDate).map((exception) => ({ exception, cases: covered(exception.cases, exception.startDate!, exception, exception.startDate!) }));
    const movedCases = new Map(movedIn.map((moved) => [moved.exception, moved.cases]));
    /**
     * Slots some cases give a day.
     * @param {string} date Day.
     * @param {ReturnType<typeof covered>} cases Cases, with the days they cover.
     * @param {string} [movedFrom] Day of the rule of an occurrence moved there. Optional.
     * @returns {void}
     */
    const push = (date: string, cases: ReturnType<typeof covered>, movedFrom?: string) => {
      for (const { days, times, rule } of cases) {
        const occurrenceStart = days.get(date);
        if (occurrenceStart === undefined) continue;
        if (times.allDay) {
          if (date >= from) result.push({ date, start: '00:00', end: '24:00', allDay: true, scheduleId: schedule.id, ...(movedFrom && { movedFrom }), ...(occurrenceStart !== date && { occurrenceStart }) });
          continue;
        }
        // Hours over several days: a piece each day, all of them from the period of their start day, none after its end.
        for (const range of times.ranges.filter((other) => rangeOn(other, rule, date, occurrenceStart)))
          for (const piece of rangePieces(date, range))
            if (piece.date >= from && piece.date <= to && (!schedule.endDate || piece.date <= schedule.endDate))
              result.push({ ...piece, allDay: false, scheduleId: schedule.id, ...(range.days ? { partOf: { date, range } } : {}), ...(movedFrom && { movedFrom }) });
      }
    };
    for (let date = scanFrom < schedule.startDate ? schedule.startDate : scanFrom; date <= to; date = addDays(date, 1)) {
      if (schedule.endDate && date > schedule.endDate) break;
      const { exception } = casesOn(schedule, date);
      // Moved to another day: nothing on its own day.
      if (!exception?.startDate) push(date, exception ? (exceptions.get(exception) ?? []) : general);
      for (const moved of movedIn) if (moved.exception.startDate === date) push(date, moved.cases, moved.exception.date);
    }
    // An occurrence « modifiée » of one day runs over the whole length of its cases, as an occurrence of the rule does:
    // its following days have its hours, except those another exception holds (« supprimée »: nothing; « modifiée »:
    // its own hours) and those after the end of the schedule; it takes place only within the period of the schedule.
    for (const exception of schedule.exceptions) {
      if (!oneDayModified(exception)) continue;
      const day = exception.startDate ?? exception.date;
      if (day >= to || day < schedule.startDate || (schedule.endDate && day > schedule.endDate)) continue;
      const cases = (exception.startDate ? movedCases.get(exception) : exceptions.get(exception)) ?? [];
      const last = cases.reduce((latest, { days }) => [...days.keys()].reduce((end, other) => (other > end ? other : end), latest), day);
      for (let date = addDays(day, 1) < scanFrom ? scanFrom : addDays(day, 1); date <= last && date <= to; date = addDays(date, 1)) {
        if (schedule.endDate && date > schedule.endDate) break;
        const holder = scheduleExceptionOn(schedule.exceptions, date);
        if (!holder || holder === exception) push(date, cases);
      }
    }
  }
  return result.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
}

/**
 * Exceptions of a schedule as it stores them, in order of their day, a period of one day as that day: a day « supprimée » without reason that has no
 * slot starting that day once it is taken away (its cases, its period or the exception covering it changed since) is
 * dropped, as the exceptions no longer on a day of their rule elsewhere; periods and days with a reason are kept.
 * @param {WorkScheduleRule} schedule Schedule.
 * @returns {ScheduleException[]} Exceptions.
 */
export function prunedScheduleExceptions(schedule: WorkScheduleRule): ScheduleException[] {
  // A period of one day is that day.
  const exceptions = schedule.exceptions.map((exception): ScheduleException => {
    if (!exception.to || exception.to > exception.date) return exception;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out: a day.
    const { to, ...day } = exception;
    return day;
  });
  const candidate = (exception: ScheduleException) => exception.kind === 'NONE' && !exception.to && !exception.reason;
  const candidates = exceptions.filter(candidate);
  if (!candidates.length) return [...exceptions].sort(byExceptionDays);
  // One reading over their days, every one of them taken away, the numbers of times turned into the end they have
  // with all of them (`countedUntil`): the occurrences before a day are the same without that day alone, and that day
  // takes place then only if the series reaches past it; so a slot starting there in that reading is one without that
  // day alone, and none there is none without it.
  const kept = exceptions.filter((exception) => !candidate(exception));
  const reading: WorkScheduleRule = {
    ...schedule,
    cases: schedule.cases.map((item) => countedUntil(item, schedule.exceptions, null, schedule.startDate)),
    exceptions: kept.map((exception) => {
      const owner = schedule.exceptions[exceptions.indexOf(exception)];
      return exception.cases.length ? { ...exception, cases: exception.cases.map((item) => countedUntil(item, schedule.exceptions, owner, exception.date)) } : exception;
    }),
  };
  const days = candidates.map((exception) => exception.date).sort();
  const starting = new Set(
    plannedSlots([reading], days[0], days[days.length - 1])
      .filter((slot) => !slot.partOf || slot.partOf.date === slot.date)
      .map((slot) => slot.date),
  );
  return exceptions
    .filter((exception) => !candidate(exception) || starting.has(exception.date))
    .sort(byExceptionDays);
}

/** First day the rhythm of cases out of any schedule (the « Horaires » of a task) counts from when they have no « Début »: a Monday. */
export const OWN_CASES_START = '2000-01-03';

/**
 * Cases and their exceptions out of any schedule (the « Horaires » of a task) read as a schedule without end, their
 * rhythm counted from `OWN_CASES_START` without a « Début »: what their slots (`hoursSlotsOn`) and the exceptions they
 * keep (`prunedScheduleExceptions`) are read from, the same calculations as a créneau.
 * @param {ScheduleHours} hours Cases and exceptions.
 * @returns {WorkScheduleRule} Schedule (no id, no label).
 */
export const ownHoursSchedule = (hours: ScheduleHours): WorkScheduleRule => ({ id: '', label: '', startDate: OWN_CASES_START, endDate: null, cases: hours.cases, exceptions: hours.exceptions });

/**
 * Slots some cases give a day on their own, out of any schedule (the « Horaires » of a task), their exceptions taken
 * into account (a day « supprimée »: none, and the end of the hours started the day before neither): the days and hours
 * they would give a créneau (`ownHoursSchedule`).
 * @param {ScheduleHours} hours Cases and exceptions.
 * @param {string} date YYYY-MM-DD.
 * @returns {PlannedSlot[]} Slots of that day, in order (no schedule id).
 */
export function hoursSlotsOn(hours: ScheduleHours, date: string): PlannedSlot[] {
  return plannedSlots([ownHoursSchedule(hours)], date, date);
}

/** Start of a run of consecutive days of a schedule: its first day and the start of its first slot (00:00 all day). */
export interface ScheduleRun {
  day: string;
  start: string;
}

/**
 * Runs of consecutive days of a schedule starting between two dates (included): what the reminders of an éphéméride
 * count from, each run its first day and the start of its first slot that day.
 * @param {WorkScheduleRule} schedule Schedule.
 * @param {string} from First date.
 * @param {string} to Last date.
 * @returns {ScheduleRun[]} Runs, by day.
 */
export function scheduleRuns(schedule: WorkScheduleRule, from: string, to: string): ScheduleRun[] {
  // The day before tells whether a run goes on from before `from`.
  const slots = plannedSlots([schedule], addDays(from, -1), to);
  const days = new Set(slots.map((slot) => slot.date));
  const runs: ScheduleRun[] = [];
  for (const slot of slots) {
    if (slot.date < from || days.has(addDays(slot.date, -1)) || runs.at(-1)?.day === slot.date) continue;
    // Slots are by start: the first one of the day.
    runs.push({ day: slot.date, start: slot.start });
  }
  return runs;
}

/**
 * Minutes of time slots (whole days are no planned working time: left out).
 * @param {readonly { start: string, end: string, allDay?: boolean }[]} slots Slots.
 * @returns {number} Minutes.
 */
export function slotMinutes(slots: readonly { start: string; end: string; allDay?: boolean }[]): number {
  return sumOf(
    slots.filter((slot) => !slot.allDay),
    (slot) => timeToMinutes(slot.end) - timeToMinutes(slot.start),
  );
}

/**
 * Whether a time range of a day fits within one of the planned slots of that day.
 * @param {readonly PlannedSlot[]} slots Planned slots.
 * @param {string} date YYYY-MM-DD.
 * @param {string} start HH:MM.
 * @param {string} end HH:MM.
 * @returns {boolean} Within working hours.
 */
export function withinSlots(slots: readonly PlannedSlot[], date: string, start: string, end: string): boolean {
  return slots.some((slot) => slot.date === date && slot.start <= start && end <= slot.end);
}

/**
 * Length of the hours of an occurrence, in minutes: from its earliest start to its latest end (over several days too),
 * on the day they are longest when they choose their days (each day its rule offers, the hours starting on it; hours none
 * of whose days it offers never count).
 * @param {readonly TimeRange[]} ranges Hours.
 * @param {Recurrence | null} [rule] Rule of their case (how their days are read). Optional. Default = none (weekdays).
 * @returns {number} Minutes (0 without any).
 */
export function hoursLength(ranges: readonly TimeRange[], rule: Recurrence | null = null): number {
  if (!ranges.length) return 0;
  /**
   * Length of some hours: their earliest start to their latest end.
   * @param {readonly TimeRange[]} some Hours.
   * @returns {number} Minutes.
   */
  const lengthOf = (some: readonly TimeRange[]) =>
    some.length ? Math.max(...some.map((range) => timeToMinutes(range.start) + rangeSpan(range).minutes)) - Math.min(...some.map((range) => timeToMinutes(range.start))) : 0;
  // Only the days its rule offers: hours on a day that never falls are not possible, never counted. A rule offering no
  // choice: on its single weekday or day, those starting on it; days that vary, all of them.
  const offered = rangeDayChoices(rule)?.days;
  if (!offered) {
    const single = ruleDaysOffered(rule, null)?.days;
    return lengthOf(single?.length === 1 ? ranges.filter((range) => chosenDayFalls(rangeChosenDays(range, rule), single[0])) : ranges);
  }
  const chosen = [...new Set(ranges.flatMap((range) => rangeChosenDays(range, rule) ?? []))].filter((day) => offered.includes(day));
  if (!chosen.length) return lengthOf(ranges.filter((range) => !rangeChosenDays(range, rule)));
  return Math.max(...chosen.map((day) => lengthOf(ranges.filter((range) => chosenDayFalls(rangeChosenDays(range, rule), day)))));
}

/**
 * Limits of the repetition of a case by its hours: their real length (`hoursLengthLimits`), the next occurrence
 * starting once the previous one has ended (« 22:00–06:00 le lendemain »: none; 26 h: from « Tous les 2 jours »).
 * @param {ScheduleTimes} times Hours.
 * @param {Recurrence | null} [rule] Rule of the case (how the days of its hours are read). Optional. Default = none.
 * @returns {RepetitionLimits | null} Limits.
 */
export const hoursLimits = (times: ScheduleTimes, rule: Recurrence | null = null): RepetitionLimits | null => (times.allDay ? null : hoursLengthLimits(hoursLength(times.ranges, rule)));

/**
 * Error of the rule of a case out of the limits of its duration or of its hours over several days (the duration first).
 * @param {ScheduleCase} item Case.
 * @returns {RepetitionLimitError | null} Error.
 */
export const scheduleCaseLimitError = (item: ScheduleCase): RepetitionLimitError | null => limitsError(item.rule, repetitionLimits(item.rule?.duration)) ?? limitsError(item.rule, hoursLimits(item.times, item.rule));

/**
 * What of a case its limits read: the rhythm and duration of its rule, and the length of its hours.
 * @param {ScheduleCase} item Case.
 * @returns {string} Key.
 */
export const scheduleCaseLimitKey = (item: ScheduleCase): string => joinedKey(limitKey(item.rule), String(item.times.allDay ? 0 : hoursLength(item.times.ranges, item.rule)));

/**
 * First case newly out of the limits of its duration or hours (`newLimitBreak`): one saved before stays.
 * @param {readonly ScheduleCase[]} next Cases saved.
 * @param {readonly ScheduleCase[]} [before] Cases they replace. Optional. Default = none.
 * @returns {RepetitionLimitError | null} Error.
 */
export const newScheduleLimitBreak = (next: readonly ScheduleCase[], before: readonly ScheduleCase[] = []): RepetitionLimitError | null =>
  newLimitBreak(next, before, scheduleCaseLimitError, scheduleCaseLimitKey);

/**
 * Cases stored or received (JSON), validated (invalid ones left out); those of the former forms converted (a period
 * and an anchor: `periodCase`; written in the current form on the next save).
 * @param {unknown} value Cases.
 * @param {string} periodStart First day of their period (the rhythms of the former form count from it).
 * @returns {ScheduleCase[]} Cases.
 */
export function readScheduleCases(value: unknown, periodStart: string): ScheduleCase[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    if (item && typeof item === 'object' && 'pattern' in item) {
      const legacy = scheduleCaseSchema.safeParse(item);
      const converted = legacy.success && scheduleCaseRepetition(legacy.data, periodStart);
      return converted ? [daysInHours(converted, periodStart)] : [];
    }
    // Anything of an exception left in its stored rule set aside.
    const parsed = storedScheduleCaseSchema.safeParse(item && typeof item === 'object' && 'rule' in item ? { ...item, rule: storedRhythmValue(item.rule) } : item);
    const read = parsed.success && periodCase(parsed.data, periodStart);
    return read ? [daysInHours(read, periodStart)] : [];
  });
}

/**
 * Case saved with hours and a duration of N days (each of those days at those hours), read as the days of its rule
 * extended and a one-day duration, written so on the next save: « le lundi pendant 3 jours, 09:00–17:00 » is every week
 * on Monday, Tuesday and Wednesday, 09:00–17:00 (from its first occurrence; its end the last day of its last
 * occurrence, a number of times turned into it; its « rien » days stretched as much). Only what can be written so: a
 * weekly rule (every week when its days go past Sunday, its days never overlapping, no even or odd weeks), or every day
 * without exceptions; any other one (« le 15 du mois pendant 3 jours ») is kept as it is (`hoursOverDaysKept`).
 * @param {ScheduleCase} item Case.
 * @param {string} periodStart First day of its period (its rhythm counts from it without a « Début »).
 * @returns {ScheduleCase} Case.
 */
export function daysInHours(item: ScheduleCase, periodStart: string): ScheduleCase {
  const { rule } = item;
  const length = rule?.duration?.unit === 'DAYS' ? rule.duration.count : 1;
  if (!rule || item.times.allDay || length <= 1) return item;
  // From its first occurrence: the days extended never come before it.
  const from = item.start ?? periodStart;
  const start = occurrenceDates(rule, from, from, addDays(from, 400))[0];
  if (!start) return item;
  let weekdays = rule.weekdays;
  if (rule.frequency === 'WEEKLY' && !rule.weekParity) {
    const base = rule.weekdays.length ? rule.weekdays : [weekdayOfDate(from)];
    const extended = base.flatMap((weekday) => Array.from({ length }, (_, index) => weekday + index));
    if (extended.some((weekday) => weekday > 7) && rule.interval !== 1) return item;
    weekdays = [...new Set(extended.map((weekday) => ((weekday - 1) % 7) + 1))].sort((a, b) => a - b);
    if (weekdays.length !== extended.length) return item;
  } else if (!(rule.frequency === 'DAILY' && rule.interval === 1 && !ruleExceptions(rule).length)) return item;
  // Its last occurrence (by its end or its number of times), then its last day.
  const last = lastShownOccurrence(rule, from, new Set());
  if (last === undefined) return item;
  const skipped = [...skippedDays(rule)].flatMap((day) => Array.from({ length }, (_, index) => addDays(day, index)));
  if (skipped.length > MAX_RULE_EXCEPTIONS) return item;
  return { ...item, ...(start !== from && { start }), rule: { ...withExceptions(rule, skippedExceptions(skipped)), weekdays, duration: null, until: last ? addDays(last, length - 1) : null, count: null } };
}

/**
 * Whether a case keeps hours each day of a duration longer than a day (saved before: a rule that cannot be written with
 * its days extended, `daysInHours`, or a duration up to a day, a week, a month).
 * @param {ScheduleCase} item Case (as read).
 * @returns {boolean} Kept so.
 */
export const hoursOverDaysKept = (item: ScheduleCase): boolean => {
  const duration = item.rule?.duration;
  return !item.times.allDay && !!duration && !(duration.unit === 'DAYS' && duration.count <= 1);
};

/**
 * Exceptions stored or received (JSON), validated one by one (an invalid one left out), in order of their day; the
 * cases of an occurrence « modifiée » read as those of a period (`readScheduleCases`).
 * @param {unknown} value Exceptions.
 * @returns {ScheduleException[]} Exceptions.
 */
export function readScheduleExceptions(value: unknown): ScheduleException[] {
  if (!Array.isArray(value)) return [];
  return value
    .flatMap((item: unknown) => {
      const parsed = scheduleExceptionFields.extend({ cases: z.unknown().optional() }).safeParse(item);
      if (!parsed.success || (parsed.data.to && parsed.data.to < parsed.data.date)) return [];
      const { cases: stored, kind, ...period } = parsed.data;
      // In the one shape (`scheduleException`: a period of one day is that day, only a day « modifiée » moves); hours
      // of its own all unreadable: no slot those days rather than the general ones.
      return [scheduleException({ ...period, cases: kind === 'NONE' ? [] : readScheduleCases(stored ?? [], period.date) })];
    })
    .sort(byExceptionDays);
}

/** Former format of a schedule (slots per weekday every n weeks, pauses), read to convert it. */
const legacySlotSchema = z.object({ weekday: z.number().int().min(1).max(7), start: timeOfDaySchema, end: timeOfDaySchema, allDay: z.boolean().default(false) });
const legacyPauseSchema = z.object({ from: daySchema(), to: daySchema(), label: z.string().default('') });

/**
 * Cases and exceptions of a schedule stored in the former format: the weekdays with the same hours become one
 * case (every n weeks from the first week), the pauses periods of occurrences « supprimées ».
 * @param {{ startDate: string, intervalWeeks: number, slots: unknown, pauses: unknown }} legacy Former fields.
 * @returns {{ cases: ScheduleCase[], exceptions: ScheduleException[] }} Cases and exceptions.
 */
export function fromLegacySchedule(legacy: { startDate: string; intervalWeeks: number; slots: unknown; pauses: unknown }): { cases: ScheduleCase[]; exceptions: ScheduleException[] } {
  const slots = z.array(legacySlotSchema).safeParse(legacy.slots);
  const pauses = z.array(legacyPauseSchema).safeParse(legacy.pauses);
  const byWeekday = groupBy(slots.success ? slots.data : [], (slot) => slot.weekday);
  // Weekdays with the same hours (or both whole days) make one case.
  const byHours = new Map<string, { weekdays: number[]; allDay: boolean; ranges: TimeRange[] }>();
  for (const [weekday, daySlots] of [...byWeekday].sort(([a], [b]) => a - b)) {
    const allDay = daySlots.some((slot) => slot.allDay);
    const ranges = allDay ? [] : daySlots.map(({ start, end }) => ({ start, end })).sort((a, b) => a.start.localeCompare(b.start));
    const key = allDay ? 'all' : ranges.map((range) => `${range.start}-${range.end}`).join(',');
    const group = byHours.get(key) ?? { weekdays: [] as number[], allDay, ranges: ranges as TimeRange[] };
    group.weekdays.push(weekday);
    byHours.set(key, group);
  }
  return {
    cases: [...byHours.values()].flatMap((group) => {
      const converted = scheduleCaseRepetition(
        {
          pattern: 'WEEKLY' as const,
          weekdays: group.weekdays,
          every: Math.max(1, legacy.intervalWeeks),
          from: null,
          monthlyMode: 'DAY' as const,
          monthDay: 1,
          position: 1,
          weekday: 1,
          month: 1,
          week: 1,
          toDay: null,
          toMonth: null,
          toWeek: null,
          days: 1,
          allDay: group.allDay,
          ranges: group.ranges,
          since: null,
          until: null,
        },
        legacy.startDate,
      );
      return converted ? [converted] : [];
    }),
    exceptions: (pauses.success ? pauses.data : []).filter((pause) => pause.to >= pause.from).map((pause) => scheduleException({ date: pause.from, to: pause.to, reason: pause.label })),
  };
}

/**
 * How slots show in the week and the day: their hours in the background, the whole day in the background, a thin
 * line on the left of their hours, or nothing (the bar at the top aside).
 */
const SCHEDULE_DAY_DISPLAYS = ['SLOT_BACKGROUND', 'DAY_BACKGROUND', 'SLOT_BORDER', 'NONE'] as const;
export type ScheduleDayDisplay = (typeof SCHEDULE_DAY_DISPLAYS)[number];
/** How a day with slots shows in the month: in the background, a thin line at the bottom, or nothing. */
const SCHEDULE_MONTH_DISPLAYS = ['BACKGROUND', 'BORDER', 'NONE'] as const;
export type ScheduleMonthDisplay = (typeof SCHEDULE_MONTH_DISPLAYS)[number];

/** Display of slots in the calendar. */
export interface ScheduleDisplay {
  dayDisplay: ScheduleDayDisplay;
  /** A bar at the top of the week and the day (all-day row) on each day with slots. */
  dayBar: boolean;
  monthDisplay: ScheduleMonthDisplay;
}
export const DEFAULT_SCHEDULE_DISPLAY: ScheduleDisplay = { dayDisplay: 'SLOT_BACKGROUND', dayBar: true, monthDisplay: 'BACKGROUND' };

const scheduleDisplayFields = {
  dayDisplay: z.enum(SCHEDULE_DAY_DISPLAYS),
  dayBar: z.boolean(),
  monthDisplay: z.enum(SCHEDULE_MONTH_DISPLAYS),
};

/**
 * Kind of time slots ("Travail", "Garde des enfants"…), with its color and how its slots show; a kind of éphémérides
 * (set at its creation, changed by a conversion) may be a context of the budget, shared or not
 * (`scheduleTypeContextError`).
 */
export const scheduleTypeSchema = z.object({
  label: requiredText(),
  color: colorSchema,
  ...scheduleDisplayFields,
  ephemeris: z.boolean().default(false),
  /** « Indisponible »: nothing is scheduled during the slots of its schedules. */
  unavailable: z.boolean().default(false),
  /** Its éphémérides are the periods of a context of the treasury (the kind is the context). */
  budgetContext: z.boolean().default(false),
  /** A context in every workspace of the user. */
  sharedContext: z.boolean().default(false),
});

/**
 * What refuses the budget fields of a kind: a kind of créneaux is never a context; « Partagé entre espaces » needs
 * « Sert de contexte au budget ».
 * @param {{ ephemeris: boolean, budgetContext: boolean, sharedContext: boolean }} type Kind as it would be saved.
 * @returns {{ field: 'budgetContext' | 'sharedContext', message: string } | null} Error, or none.
 */
export function scheduleTypeContextError(type: { ephemeris: boolean; budgetContext: boolean; sharedContext: boolean }): { field: 'budgetContext' | 'sharedContext'; message: string } | null {
  if (type.budgetContext && !type.ephemeris) return { field: 'budgetContext', message: 'Seul un type d’éphémérides sert de contexte au budget.' };
  if (type.sharedContext && !type.budgetContext) return { field: 'sharedContext', message: 'Seul un contexte du budget se partage entre espaces.' };
  return null;
}

/** Label of the schedules without kind, unless the workspace labels them. */
export const DEFAULT_SCHEDULE_KIND_LABEL = 'Travail';

/** Schedules without kind of a workspace: their label (empty: "Travail"), color (none: the green of working hours) and display. */
export const defaultScheduleKindSchema = z.object({
  label: shortTextSchema,
  color: colorSchema.nullable(),
  ...scheduleDisplayFields,
});
export type DefaultScheduleKindInput = z.input<typeof defaultScheduleKindSchema>;

/**
 * Birthdays of the people of a workspace in its calendar, shown as all-day events: shown or not (hidden, their
 * reminders still ring) and color (none: the gray of the éphémérides).
 */
export const birthdayLookSchema = z.object({
  shown: z.boolean(),
  color: colorSchema.nullable(),
});
export type BirthdayLookInput = z.input<typeof birthdayLookSchema>;

/** Color and display of a kind of schedules subscribed to, in the subscribing workspace; none: those of the kind. */
export const scheduleSubscriptionLookSchema = z.object({
  color: colorSchema.nullable(),
  dayDisplay: scheduleDisplayFields.dayDisplay.nullable(),
  dayBar: z.boolean().nullable(),
  monthDisplay: scheduleDisplayFields.monthDisplay.nullable(),
});
export type ScheduleSubscriptionLook = z.infer<typeof scheduleSubscriptionLookSchema>;

/**
 * Display read from stored values: unknown ones fall back to the default.
 * @param {{ dayDisplay?: string | null, dayBar?: boolean | null, monthDisplay?: string | null } | null | undefined} value Stored display.
 * @returns {ScheduleDisplay} Display.
 */
export function readScheduleDisplay(value: { dayDisplay?: string | null; dayBar?: boolean | null; monthDisplay?: string | null } | null | undefined): ScheduleDisplay {
  return {
    dayDisplay: (SCHEDULE_DAY_DISPLAYS as readonly string[]).includes(value?.dayDisplay ?? '') ? (value!.dayDisplay as ScheduleDayDisplay) : DEFAULT_SCHEDULE_DISPLAY.dayDisplay,
    dayBar: value?.dayBar ?? DEFAULT_SCHEDULE_DISPLAY.dayBar,
    monthDisplay: (SCHEDULE_MONTH_DISPLAYS as readonly string[]).includes(value?.monthDisplay ?? '') ? (value!.monthDisplay as ScheduleMonthDisplay) : DEFAULT_SCHEDULE_DISPLAY.monthDisplay,
  };
}
export type ScheduleTypeInput = z.input<typeof scheduleTypeSchema>;

/** Time slot of a schedule on a day, as moved or stretched in the calendar. */
export interface ScheduleSlotTime {
  date: string;
  start: string;
  end: string;
  allDay: boolean;
  /** Days after that day its end is on (hours over several days, kept as they are by a change of another slot). Optional. */
  days?: number;
  /** An occurrence « modifiée » moved to that day: the day of its rule (`PlannedSlot.movedFrom`), not a slot of that day. Optional. */
  movedFrom?: string;
}

/** Day and hours of a slot changed from the calendar (its panel): the end after the start, but for the whole day. */
export const scheduleSlotTimeSchema = z
  .object({ date: daySchema(), start: z.string(), end: z.string(), allDay: z.boolean() })
  .refine((slot) => slot.allDay || endsAfter(slot.start, slot.end, true), { path: ['end'], message: END_AFTER_START });

/** Words of a schedule changed from the calendar, by its nature (« créneau », or « éphéméride », feminine). */
export interface SlotWords {
  /** « Créneau » / « Éphéméride ». */
  title: string;
  /** « le créneau » / « l’éphéméride ». */
  the: string;
  /** « du créneau » / « de l’éphéméride ». */
  of: string;
  /** « au créneau » / « à l’éphéméride ». */
  to: string;
  /** « un créneau récurrent » / « une éphéméride récurrente ». */
  recurring: string;
  /** « Créneau modifié. » / « Éphéméride modifiée. ». */
  changed: string;
  /** « Ce jour est en dehors de la période du créneau. » / « … de l’éphéméride. ». */
  outside: string;
  /** « Ce sont les derniers horaires du créneau : supprimez le créneau lui-même. » / « … de l’éphéméride : supprimez l’éphéméride elle-même. ». */
  lastHours: string;
}

/**
 * Words of a schedule changed from the calendar (mode « Modifier les créneaux et éphémérides »), the same code for
 * both natures.
 * @param {boolean | undefined} ephemeris An éphéméride. Optional. Default = a créneau.
 * @returns {SlotWords} Words.
 */
export const slotWords = (ephemeris?: boolean): SlotWords =>
  ephemeris
    ? {
        title: 'Éphéméride',
        the: 'l’éphéméride',
        of: 'de l’éphéméride',
        to: 'à l’éphéméride',
        recurring: 'une éphéméride récurrente',
        changed: 'Éphéméride modifiée.',
        outside: 'Ce jour est en dehors de la période de l’éphéméride.',
        lastHours: 'Ce sont les derniers horaires de l’éphéméride : supprimez l’éphéméride elle-même.',
      }
    : {
        title: 'Créneau',
        the: 'le créneau',
        of: 'du créneau',
        to: 'au créneau',
        recurring: 'un créneau récurrent',
        changed: 'Créneau modifié.',
        outside: 'Ce jour est en dehors de la période du créneau.',
        lastHours: 'Ce sont les derniers horaires du créneau : supprimez le créneau lui-même.',
      };

/** Which slots a change of a slot applies to: that day only (an exception), it and the following ones, or all. */
type ScheduleSlotScope = 'THIS' | 'FOLLOWING' | 'ALL';

/**
 * Case holding a single slot on every day of its period (an exception of one day lists its slots so).
 * @param {ScheduleSlotTime} slot Slot.
 * @returns {ScheduleCase} Case.
 */
const singleSlotCase = (slot: ScheduleSlotTime): ScheduleCase => ({
  start: null,
  rule: { ...DEFAULT_RECURRENCE, frequency: 'DAILY' },
  times: { allDay: slot.allDay, ranges: slot.allDay ? [] : [rangeOf(slot.start, { time: slot.end, days: slot.days ?? 0 })] },
});

/**
 * Index of the case a slot of a day comes from among some cases: on that day, with those hours; -1 when none.
 * @param {readonly ScheduleCase[]} cases Cases.
 * @param {string} periodStart First day of their period.
 * @param {ScheduleSlotTime} slot Slot.
 * @returns {number} Index.
 */
const slotCaseIndex = (cases: readonly ScheduleCase[], periodStart: string, slot: ScheduleSlotTime): number =>
  cases.findIndex((item) => caseOn(item, periodStart, slot.date) && (slot.allDay ? item.times.allDay : !item.times.allDay && slotRangeIndex(item, periodStart, slot) >= 0));

/**
 * Whether the occurrence of a case covering a day starts that day and lasts several days (an exception of that day
 * replaces it as a whole, `replacingException`).
 * @param {ScheduleCase} item Case.
 * @param {string} periodStart First day of its period.
 * @param {string} date Day.
 * @returns {boolean} Starting there.
 */
const startsLongOccurrence = (item: ScheduleCase, periodStart: string, date: string): boolean => {
  const span = item.rule ? caseSpanOn(item, periodStart, date) : null;
  return Boolean(span && span.start === date && span.end > date);
};

/**
 * A case as an exception of one day keeps it: its rhythm from its own « Début » (its period start without one), its
 * rule without end (the exception reads only its occurrence on that day) nor occurrences « supprimées ».
 * @param {ScheduleCase} item Case.
 * @param {string} periodStart First day of its period.
 * @returns {ScheduleCase} Case.
 */
const occurrenceCopy = (item: ScheduleCase, periodStart: string): ScheduleCase => ({
  ...item,
  start: item.start ?? periodStart,
  rule: item.rule && { ...withoutExceptions(item.rule), count: null, until: null },
});

/**
 * Case an exception of one day writes for a slot of that day once changed: the occurrence of its case that starts that
 * day and lasts several days keeps its length, that case with the hours of the slot alone and its rhythm moved with the
 * change (`movedCase`; on the last day of the month, the rule proposed: only that occurrence is read); any other slot
 * (an occurrence of one day, a later day of a longer one): a case of that day alone (`singleSlotCase`).
 * @param {readonly ScheduleCase[]} cases Cases in force that day.
 * @param {string} periodStart First day of their period.
 * @param {ScheduleSlotTime} slot Slot of the day.
 * @param {ScheduleSlotTime} change Its new day and hours.
 * @returns {ScheduleCase} Case.
 */
function occurrenceCase(cases: readonly ScheduleCase[], periodStart: string, slot: ScheduleSlotTime, change: ScheduleSlotTime): ScheduleCase {
  const item = cases[slotCaseIndex(cases, periodStart, slot)];
  if (!item || !startsLongOccurrence(item, periodStart, slot.date)) return singleSlotCase(change);
  const own = occurrenceCopy(item, periodStart);
  const range = item.times.allDay ? undefined : item.times.ranges[slotRangeIndex(item, periodStart, slot)];
  const chosen = change.date !== slot.date && isLastDayRule(own.rule) ? proposedMovedRule(own.rule!, change.date) : null;
  return movedCase(own, periodStart, slot.date, change, null, chosen, range) ?? singleSlotCase(change);
}

/**
 * Refusal of a change of a day whose own occurrence is moved to another day: its exception would be lost.
 * @param {ScheduleException} exception Exception of that day, moved (`startDate`).
 * @returns {string} « Le 5 nov. 2026 a son horaire déplacé au jeu. 12 nov. : rétablissez-le d’abord pour y déplacer un horaire d’un jour qui en garde d’autres. »
 */
const movedAwayRefusal = (exception: ScheduleException): string =>
  `Le ${dayText(exception.date)} a son horaire déplacé au ${weekdayText(exception.startDate!)} : rétablissez-le d’abord pour y déplacer un horaire d’un jour qui en garde d’autres.`;

/**
 * Exceptions of a schedule with a day of a period standing apart (`withDayApart`): the pieces after it keep their
 * own cases counting from the period's first day (their « Début » given when they had none).
 * @param {readonly ScheduleException[]} exceptions Exceptions.
 * @param {string} date Day.
 * @returns {ScheduleException[]} Exceptions.
 */
export const scheduleDayApart = (exceptions: readonly ScheduleException[], date: string): ScheduleException[] =>
  withDayApart(exceptions, date, (piece, period) => ({ ...piece, cases: piece.cases.map((item) => (item.start ? item : { ...item, start: period.date })) }));

/**
 * Exceptions of a schedule with the occurrence of a day « modifiée » (hours given: its cases) or « supprimée » (none):
 * the one way a day is changed alone, from the calendar as from the list of its exceptions; an exception of that day
 * alone is replaced (its reason kept); a day within a period stands apart from it first (`scheduleDayApart`), keeping
 * its reason.
 * @param {readonly ScheduleException[]} given Exceptions.
 * @param {string} date Day.
 * @param {readonly ScheduleCase[]} [cases] Hours of the day. Optional. Default = none: « supprimée ».
 * @param {string | null} [startDate] Day it takes place on instead, with those hours (a move). Optional. Default = its own.
 * @returns {ScheduleException[]} Exceptions, in order of their day.
 */
export function withScheduleDay(given: readonly ScheduleException[], date: string, cases: readonly ScheduleCase[] = [], startDate: string | null = null): ScheduleException[] {
  const exceptions = scheduleDayApart(given, date);
  const own = exceptions.find((item) => item.date === date && !item.to);
  // Its own occurrence moved to another day is never lost: restored first.
  if (own?.startDate) throw new UserError(movedAwayRefusal(own));
  return [...exceptions.filter((item) => item !== own), scheduleException({ date, reason: own?.reason, cases, startDate })].sort(byExceptionDays);
}

/**
 * Slots of a schedule on a day.
 * @param {WorkScheduleRule} schedule Schedule.
 * @param {string} date Day.
 * @returns {ScheduleSlotTime[]} Slots.
 */
const daySlots = (schedule: WorkScheduleRule, date: string): ScheduleSlotTime[] =>
  plannedSlots([schedule], date, date)
    // Hours over several days: those starting that day as a whole, the others (started before) left to their day; those
    // moved there from another day left to the exception holding them.
    .filter((slot) => (!slot.partOf || slot.partOf.date === date) && !slot.movedFrom)
    .map((slot) => (slot.partOf ? { date, start: slot.partOf.range.start, end: slot.partOf.range.end, allDay: false, days: slot.partOf.range.days } : { date, start: slot.start, end: slot.end, allDay: slot.allDay }));

/**
 * Same slot (day apart).
 * @param {ScheduleSlotTime} a Slot.
 * @param {ScheduleSlotTime} b Slot.
 * @returns {boolean} Same hours.
 */
const sameHours = (a: ScheduleSlotTime, b: ScheduleSlotTime) => a.allDay === b.allDay && (a.allDay || (a.start === b.start && a.end === b.end && (a.days ?? 0) === (b.days ?? 0)));

/**
 * Cases an exception of one day writes to keep that day as it is, one slot set aside (changed or deleted): each
 * occurrence of a case starting that day and lasting several days as a whole (all its hours, those of its other days
 * too; the slot set aside taken out of it, `occurrenceCopy`), each other slot a case of that day alone
 * (`singleSlotCase`).
 * @param {WorkScheduleRule} schedule Schedule.
 * @param {string} date Day.
 * @param {ScheduleSlotTime} [without] Slot set aside. Optional. Default = none.
 * @returns {ScheduleCase[]} Cases.
 */
function dayCases(schedule: WorkScheduleRule, date: string, without?: ScheduleSlotTime): ScheduleCase[] {
  const { cases, from } = casesOn(schedule, date);
  const slots = daySlots(schedule, date);
  const index = without ? slots.findIndex((other) => sameHours(other, without)) : -1;
  if (index >= 0) slots.splice(index, 1);
  const long = cases.flatMap((item, at) => (startsLongOccurrence(item, from, date) ? [at] : []));
  const target = without ? slotCaseIndex(cases, from, without) : -1;
  const copies = long.flatMap((at) => {
    const copy = occurrenceCopy(cases[at], from);
    if (at !== target) return [copy];
    if (copy.times.allDay) return [];
    const ranges = copy.times.ranges.filter((_, other) => other !== slotRangeIndex(cases[at], from, without!));
    return ranges.length ? [{ ...copy, times: { ...copy.times, ranges } }] : [];
  });
  return [...copies, ...slots.filter((slot) => !long.includes(slotCaseIndex(cases, from, slot))).map(singleSlotCase)];
}

/**
 * Case of a slot moved from a day to another (or its hours changed), keeping the rhythm of its case: weekly on the
 * new weekday, monthly and yearly on the new day of the month, every n days and weeks counted from the new day. On the
 * last day of the month: the new rule chosen; none chosen, refused with the rule proposed for the new day
 * (`RuleChoiceRequired`).
 * @param {ScheduleCase} item Case of the slot.
 * @param {string} periodStart Start of the period of the case.
 * @param {string} date Day of the slot.
 * @param {ScheduleSlotTime} change New day and hours.
 * @param {string | null} since First day its occurrences are kept (a case split at a day); none: all of them.
 * @param {Recurrence | null} chosen New rule chosen for a rule on the last day of the month.
 * @param {TimeRange} [range] Hours the slot comes from: the days they choose go with it (weekdays turned as much as
 * the slot moves; the days of an occurrence kept), then kept to those its rule has (`recutRangeDays`). Optional.
 * Default = none (every day).
 * @returns {ScheduleCase | null} Case, none without occurrence from `since`.
 */
function movedCase(original: ScheduleCase, periodStart: string, date: string, change: ScheduleSlotTime, since: string | null, chosen: Recurrence | null, range?: TimeRange): ScheduleCase | null {
  // Cut first, on its own rhythm (its number of times counted on the days it had), then moved.
  const item = since ? caseFrom(original, since, periodStart) : original;
  if (!item) return null;
  const days = daysBetween(date, change.date);
  const own = range ? effectiveRangeDays(range, item.rule) : null;
  const chosenDays = turnedRangeDays({ start: change.start, end: change.end, ...(change.days && { days: change.days }), ...(own?.onWeekdays && { onWeekdays: own.onWeekdays }), ...(own?.onDays && { onDays: own.onDays }) }, days);
  const result = { ...item, times: { allDay: change.allDay, ranges: change.allDay ? [] : [chosenDays] } };
  // The rhythm moves from the first day of the occurrence (a slot on a later day of an occurrence of several days).
  const first = caseSpanOn(item, periodStart, date)?.start ?? date;
  const moved = movedCaseRhythm(item, periodStart, first, addDays(first, days), chosen);
  return recutRangeDays(moved ? { ...result, ...moved } : result, periodStart);
}

/**
 * « Début » and rule of a case once one of its occurrences moves from a day to another (`movedCase`).
 * @param {ScheduleCase} item Case.
 * @param {string} periodStart Start of the period of the case.
 * @param {string} date Day of the occurrence.
 * @param {string} to Its new day.
 * @param {Recurrence | null} chosen New rule chosen for a rule on the last day of the month.
 * @returns {{ start: string, rule: Recurrence } | null} « Début » and rule, none when unchanged (same day, no rule).
 */
function movedCaseRhythm(item: ScheduleCase, periodStart: string, date: string, to: string, chosen: Recurrence | null): { start: string; rule: Recurrence } | null {
  if (to === date || !item.rule) return null;
  const rule = item.rule;
  // The rhythm moves with the slot: by as many days (days, weeks), or months (months, years).
  const base = item.start ?? periodStart;
  const monthly = rule.frequency === 'MONTHLY' || rule.frequency === 'YEARLY';
  const start = monthly ? shiftMonth(base, monthIndex(to) - monthIndex(date)) : addDays(base, daysBetween(date, to));
  if (rule.frequency === 'WEEKLY') {
    // Moved into another week: its weeks go with it (even or odd weeks swapped, every n weeks from its week moved).
    const moved = movedWeekdays(rule, base, [weekdayOf(date)], daysBetween(date, to));
    return { start: moved.anchor ?? start, rule: moved.rule };
  }
  if (rule.frequency === 'DAILY') return { start, rule };
  if (isLastDayRule(rule)) {
    if (!chosen) throw new RuleChoiceRequired(proposedMovedRule(rule, to), to);
    return { start, rule: chosen };
  }
  return { start, rule: ruleMovedTo(rule, to) };
}

/**
 * Case moved with its whole period by a number of days: its « Début », the end and exceptions of
 * its rule, its weekdays, and its monthly and yearly values (those of its first day, moved). Weekly with its weeks
 * counted (every n weeks, even or odd weeks), its weekdays changing week and those that do not become two cases, each
 * on its own weeks (`shiftedRulePieces`).
 * @param {ScheduleCase} item Case.
 * @param {string} periodStart First day of its period (before the move).
 * @param {string | null} periodEnd Last day of its period (before the move), none: open.
 * @param {number} days Days moved (negative: earlier).
 * @param {Recurrence | null} chosen New rule chosen for a rule on the last day of the month (`shiftedRulePieces`).
 * @returns {ScheduleCase[]} Case, or its pieces.
 */
function shiftedCases(item: ScheduleCase, periodStart: string, periodEnd: string | null, days: number, chosen: Recurrence | null): ScheduleCase[] {
  const result: ScheduleCase = { ...item, start: item.start && addDays(item.start, days), times: { ...item.times, ranges: item.times.ranges.map((range) => turnedRangeDays(effectiveRangeDays(range, item.rule), days)) } };
  if (!item.rule) return [result];
  const needsFirst = item.rule.frequency === 'MONTHLY' || item.rule.frequency === 'YEARLY' || (item.rule.frequency === 'WEEKLY' && !item.rule.weekdays.length);
  const pieces = shiftedRulePieces(item.rule, needsFirst ? caseFirstDay(item, periodStart, periodEnd) : null, days, item.start ?? periodStart, chosen);
  // A piece counting from a day of its own keeps the occurrences from the case's « Début » moved only.
  return pieces.flatMap((piece) => {
    const moved = piece.anchor && result.start ? caseFrom({ ...result, start: piece.anchor, rule: piece.rule }, result.start, addDays(periodStart, days)) : { ...result, start: piece.anchor ?? result.start, rule: piece.rule };
    // Each piece keeps the hours of its own weekdays.
    const kept = moved && (pieces.length > 1 ? recutRangeDays(moved, addDays(periodStart, days)) : moved);
    return kept ? [kept] : [];
  });
}

/**
 * First day of a case, within a year of its start.
 * @param {ScheduleCase} item Case.
 * @param {string} periodStart First day of its period.
 * @param {string | null} periodEnd Last day of its period, none: open.
 * @returns {string | null} Day, none within a year.
 */
function caseFirstDay(item: ScheduleCase, periodStart: string, periodEnd: string | null): string | null {
  const start = item.start && item.start > periodStart ? item.start : periodStart;
  const last = [item.rule?.until ?? null, periodEnd].reduce<string>((earliest, day) => (day && day < earliest ? day : earliest), addDays(start, 366));
  for (let day = start; day <= last; day = addDays(day, 1)) if (caseOn(item, periodStart, day)) return day;
  return null;
}

/** Refusal of a schedule moved whole with several cases on the last day of the month: one new rule cannot do for all. */
export const LAST_DAY_CASES_REFUSAL = 'Plusieurs cas tombent le dernier jour du mois : changez leur règle avant de déplacer toute la période.';

/**
 * Refusal of a schedule moved whole whose cases, split by the move (only some of their weekdays changing week), would
 * be more than a period may have (`scheduleCasesSchema`).
 */
export const SPLIT_CASES_REFUSAL =
  'Décalée ainsi, la période aurait plus de 20 cas : ceux dont seuls certains jours changent de semaine deviennent deux cas. Décalez-la d’un nombre entier de semaines, ou retirez des cas avant.';

/**
 * Cases of a period moved by a number of days (`shiftedCases`), refused when the cases split by the move would be more
 * than a period may have (`SPLIT_CASES_REFUSAL`; already more before the move: left to the validation of the save).
 * @param {readonly ScheduleCase[]} cases Cases.
 * @param {string} periodStart First day of the period (before the move).
 * @param {string | null} periodEnd Last day of the period (before the move), none: open.
 * @param {number} days Days moved (negative: earlier).
 * @param {Recurrence | null} chosen New rule chosen for a case on the last day of the month.
 * @returns {ScheduleCase[]} Cases moved.
 */
function shiftedPeriodCases(cases: readonly ScheduleCase[], periodStart: string, periodEnd: string | null, days: number, chosen: Recurrence | null): ScheduleCase[] {
  const moved = cases.flatMap((item) => shiftedCases(item, periodStart, periodEnd, days, chosen));
  if (cases.length <= MAX_CASES && moved.length > MAX_CASES) throw new UserError(SPLIT_CASES_REFUSAL);
  return moved;
}

/**
 * Schedule moved with its whole period by a number of days: its start and end, its cases and its exceptions. A case on
 * the last day of the month takes the new rule chosen (refused without it, `shiftedRulePieces`); several such cases are
 * refused (`LAST_DAY_CASES_REFUSAL`); cases split by the move beyond 20 in a period too (`SPLIT_CASES_REFUSAL`).
 * @param {WorkScheduleRule} schedule Schedule.
 * @param {number} days Days moved (negative: earlier).
 * @param {Recurrence | null} chosen New rule chosen for its case on the last day of the month.
 * @returns {ChangedSchedule} Period, cases and exceptions.
 */
function shiftedSchedule(schedule: WorkScheduleRule, days: number, chosen: Recurrence | null): ChangedSchedule {
  const lastDayCases = [...schedule.cases, ...schedule.exceptions.flatMap((exception) => exception.cases)].filter((item) => isLastDayRule(item.rule));
  if (days !== 0 && lastDayCases.length > 1) throw new UserError(LAST_DAY_CASES_REFUSAL);
  /**
   * Cases read with the occurrences « supprimées » of the schedule (their number of times counted without them).
   * @param {readonly ScheduleCase[]} cases Cases.
   * @param {ScheduleException | null} owner Exception whose cases they are, none: the general ones.
   * @returns {ScheduleCase[]} Cases.
   */
  const read = (cases: readonly ScheduleCase[], owner: ScheduleException | null) => cases.map((item) => withSkippedOccurrences(item, schedule.exceptions, owner));
  return {
    startDate: addDays(schedule.startDate, days),
    endDate: schedule.endDate && addDays(schedule.endDate, days),
    cases: shiftedPeriodCases(read(schedule.cases, null), schedule.startDate, schedule.endDate, days, chosen).map(rhythmCase),
    exceptions: schedule.exceptions.map((exception) => ({
      ...shiftedException(exception, days),
      cases: shiftedPeriodCases(read(exception.cases, exception), exception.date, exceptionEnd(exception), days, chosen).map(rhythmCase),
    })),
  };
}

/** Period, cases and exceptions of a schedule once changed from the calendar. */
export interface ChangedSchedule {
  startDate: string;
  endDate: string | null;
  cases: ScheduleCase[];
  exceptions: ScheduleException[];
}

/**
 * Whether a schedule is a period of whole days (« Vacances » from 19 December to 3 January): its one case every day,
 * the whole day, from its first day to its last one, without exceptions. The calendar shows it, and changes it, as one
 * bar.
 * @param {WorkScheduleRule} schedule Schedule.
 * @returns {boolean} A period of whole days.
 */
export function isWholeDaysPeriod(schedule: WorkScheduleRule): boolean {
  const [item, ...others] = schedule.cases;
  const rule = item?.rule;
  return (
    Boolean(schedule.endDate) &&
    // Its exceptions (days deleted, other hours) shown day by day.
    !schedule.exceptions.length &&
    !others.length &&
    item.times.allDay &&
    (!item.start || item.start <= schedule.startDate) &&
    rule?.frequency === 'DAILY' &&
    rule.interval === 1 &&
    rule.until === null &&
    rule.count === null &&
    (rule.duration ?? ONE_DAY).unit === 'DAYS' &&
    (rule.duration ?? ONE_DAY).count === 1
  );
}

/**
 * A period of whole days (`isWholeDaysPeriod`) moved or stretched from the calendar to new first and last days: moved
 * as a whole when its length stays (its exceptions with it, `shiftedSchedule`), else its first or last day changed (its
 * case from the first day of the period, its exceptions out of it dropped).
 * @param {WorkScheduleRule} schedule Schedule.
 * @param {string} from New first day.
 * @param {string} to New last day.
 * @returns {ChangedSchedule} Period, cases and exceptions.
 */
export function changedWholeDaysPeriod(schedule: WorkScheduleRule, from: string, to: string): ChangedSchedule {
  if (to < from) throw new UserError(END_AFTER_START);
  const days = daysBetween(schedule.startDate, from);
  if (schedule.endDate && daysBetween(from, to) === daysBetween(schedule.startDate, schedule.endDate)) return shiftedSchedule(schedule, days, null);
  // Its case from the first day of the period (a « Début » of its own would keep the days added before it empty).
  return { startDate: from, endDate: to, cases: schedule.cases.map((item) => ({ ...item, start: null })), exceptions: schedule.exceptions.filter((exception) => exception.date >= from && exceptionEnd(exception) <= to) };
}

/** Refusal of hours overlapping others on a day. */
const HOURS_OVERLAP = 'Des horaires se chevauchent.';

/**
 * Period, cases and exceptions of a schedule once one of its slots is moved, stretched or deleted (no change) from
 * the calendar: that day only (an exception of the day with its own slots, and of the day it goes to), it and the
 * following ones (its case ends the day before, a new one follows with the change), or every day of its case. An
 * éphéméride moved to another day moves with its whole period by as many days when its period is a single day
 * (whatever the scope) or for every day (`ALL`); otherwise the day stays within the period. Refusals in the words of
 * the schedule (`slotWords`). A case on the last day of the month moved to another day takes the new rule chosen
 * (`movedRule`); none chosen, refused with the rule proposed (`RuleChoiceRequired`): the web asks it, then runs the
 * change again with it. A change of its series (« Celle-ci et les suivantes », « Toutes ») that gives a day hours
 * overlapping others it did not have is refused (« Des horaires se chevauchent. », `moreOverlaps`).
 * @param {WorkScheduleRule} given Schedule.
 * @param {ScheduleSlotTime} slot Slot changed.
 * @param {ScheduleSlotTime | null} change New day and hours (null: deleted).
 * @param {ScheduleSlotScope} scope Days changed.
 * @param {Recurrence | null} [movedRule] New rule chosen for a case on the last day of the month. Optional. Default = none.
 * @returns {ChangedSchedule} New period, cases and exceptions.
 */
export function changedScheduleSlot(given: WorkScheduleRule, slot: ScheduleSlotTime, change: ScheduleSlotTime | null, scope: ScheduleSlotScope, movedRule: Recurrence | null = null): ChangedSchedule {
  const next = slotChange(given, slot, change, scope, movedRule);
  // An occurrence « modifiée » of one day changes alone whatever the scope, as « Cette occurrence » does.
  if (scope !== 'THIS' && !isOneOccurrence(given, occurrenceFirstSlot(given, slot)?.slot ?? slot) && change && moreOverlaps(given, { ...given, ...next }, slot.date, daysBetween(slot.date, change.date))) throw new UserError(HOURS_OVERLAP);
  return next;
}

/** Days a change of a series is looked at for hours it makes overlap (about two months, from the slot changed). */
const OVERLAP_SCAN_DAYS = 62;

/**
 * Pairs of slots of a day that overlap (those starting that day, hours over several days running to their end; the
 * piece of hours started a day before, from midnight, so that a night meets the hours of the day after), each named by
 * the hours of its two slots (« 09:00–12:00|10:00–11:00 », whatever the day).
 * @param {readonly PlannedSlot[]} slots Slots of the day.
 * @returns {string[]} Pairs.
 */
function overlapPairs(slots: readonly PlannedSlot[]): string[] {
  const spans = slots.map((item) => {
    const name = item.partOf ? `${item.partOf.range.start}–${item.partOf.range.end}+${item.partOf.range.days ?? 0}` : item.allDay ? 'journée' : `${item.start}–${item.end}`;
    if (item.partOf && item.partOf.date !== item.date) return { name, start: timeToMinutes(item.start), end: item.end === '24:00' ? DAY_MINUTES : timeToMinutes(item.end) };
    const range = item.partOf?.range;
    const start = timeToMinutes(range?.start ?? (item.allDay ? '00:00' : item.start));
    return { name, start, end: start + (range ? rangeSpan(range).minutes : item.allDay ? DAY_MINUTES : (timeToMinutes(item.end) - start + DAY_MINUTES) % DAY_MINUTES || DAY_MINUTES) };
  });
  return spans.flatMap((span, index) =>
    spans
      .slice(0, index)
      .filter((other) => other.start < span.end && span.start < other.end)
      .map((other) => [other.name, span.name].sort().join('|')),
  );
}

/**
 * Number of pairs of slots of a day that overlap (`overlapPairs`).
 * @param {readonly PlannedSlot[]} slots Slots of the day.
 * @returns {number} Pairs.
 */
const overlappingPairs = (slots: readonly PlannedSlot[]): number => overlapPairs(slots).length;

/**
 * Whether a schedule once changed has more overlapping hours than before, over about two months from the day of the
 * slot changed, the days after the change read as far as it moved the slot (a series moved keeps its overlaps).
 * @param {WorkScheduleRule} before Schedule before.
 * @param {WorkScheduleRule} after Schedule after.
 * @param {string} from Day of the slot changed.
 * @param {number} shift Days the slot moved.
 * @returns {boolean} More overlaps.
 */
export function moreOverlaps(before: WorkScheduleRule, after: WorkScheduleRule, from: string, shift: number): boolean {
  /**
   * Overlapping pairs of a schedule over some days.
   * @param {WorkScheduleRule} schedule Schedule.
   * @param {string} first First day.
   * @returns {number} Pairs.
   */
  const pairs = (schedule: WorkScheduleRule, first: string) => sumOf([...groupBy(plannedSlots([schedule], first, addDays(first, OVERLAP_SCAN_DAYS)), (item) => item.date).values()], overlappingPairs);
  return pairs(after, addDays(from, shift)) > pairs(before, from);
}

/** Days a schedule is read for overlapping hours as it is saved: its whole period, four years at most (every
 * rhythm of a year, a 29 February included). */
const OVERLAP_RULE_DAYS = 4 * 366;

/**
 * Overlapping hours of a schedule over its whole period (`OVERLAP_RULE_DAYS` at most): hours of two cases, or of a
 * case and of an exception, on a same day, a night running into the next day included; each pair named by its hours
 * (`overlapPairs`), once.
 * @param {WorkScheduleRule} schedule Schedule.
 * @returns {Set<string>} Pairs.
 */
function ruleOverlaps(schedule: WorkScheduleRule): Set<string> {
  const last = addDays(schedule.startDate, OVERLAP_RULE_DAYS);
  const to = schedule.endDate && schedule.endDate < last ? schedule.endDate : last;
  return new Set([...groupBy(plannedSlots([schedule], schedule.startDate, to), (item) => item.date).values()].flatMap(overlapPairs));
}

/**
 * Whether a schedule saved has overlapping hours it did not have (`ruleOverlaps`): those it had stay, even over a
 * longer period, none is added; a new schedule has none.
 * @param {WorkScheduleRule | null} before Schedule as stored; none: a new one.
 * @param {WorkScheduleRule} after Schedule saved.
 * @returns {boolean} Overlaps added.
 */
export function moreRuleOverlaps(before: WorkScheduleRule | null, after: WorkScheduleRule): boolean {
  const had = before ? ruleOverlaps(before) : new Set<string>();
  return [...ruleOverlaps(after)].some((pair) => !had.has(pair));
}

/**
 * Period, cases and exceptions of a schedule once one of its slots is moved, stretched or deleted (no change) from
 * the calendar: that day only (an exception of the day with its own slots, and of the day it goes to), it and the
 * following ones (its case ends the day before, a new one follows with the change), or every day of its case. An
 * éphéméride moved to another day moves with its whole period by as many days when its period is a single day
 * (whatever the scope) or for every day (`ALL`); otherwise the day stays within the period. Refusals in the words of
 * the schedule (`slotWords`). A case on the last day of the month moved to another day takes the new rule chosen
 * (`movedRule`); none chosen, refused with the rule proposed (`RuleChoiceRequired`): the web asks it, then runs the
 * change again with it.
 * @param {WorkScheduleRule} given Schedule.
 * @param {ScheduleSlotTime} slot Slot changed.
 * @param {ScheduleSlotTime | null} change New day and hours (null: deleted).
 * @param {ScheduleSlotScope} scope Days changed.
 * @param {Recurrence | null} [movedRule] New rule chosen for a case on the last day of the month. Optional. Default = none.
 * @returns {ChangedSchedule} New period, cases and exceptions.
 */
function slotChange(given: WorkScheduleRule, slot: ScheduleSlotTime, change: ScheduleSlotTime | null, scope: ScheduleSlotScope, movedRule: Recurrence | null = null): ChangedSchedule {
  if (change && !change.allDay && !change.days && change.end <= change.start) throw new UserError(END_AFTER_START);
  // The days of its hours first kept to those their rule offers, as it is saved (none left: every day): a piece cut
  // from a case keeps such hours.
  const schedule = { ...given, cases: given.cases.map(rangeDaysInRule), exceptions: given.exceptions.map((exception) => ({ ...exception, cases: exception.cases.map(rangeDaysInRule) })) };
  // A following day of an occurrence « modifiée » of one day: changed from the day it takes place, as an occurrence of
  // several days is from its first day.
  const first = occurrenceFirstSlot(schedule, slot);
  if (first) return slotChange(given, first.slot, change && { ...change, date: addDays(change.date, -first.days) }, scope, movedRule);
  const words = slotWords(schedule.ephemeris);
  const period = { startDate: schedule.startDate, endDate: schedule.endDate };
  if (change && change.date !== slot.date && schedule.ephemeris && (schedule.startDate === schedule.endDate || scope === 'ALL')) {
    const moved = shiftedSchedule(schedule, daysBetween(slot.date, change.date), movedRule);
    const days = daysBetween(slot.date, change.date);
    const there = { ...slot, date: change.date, ...(slot.movedFrom && { movedFrom: addDays(slot.movedFrom, days) }) };
    return sameHours(there, change) ? moved : slotChange({ ...schedule, ...moved }, there, change, 'ALL');
  }
  if (change && (change.date < schedule.startDate || (schedule.endDate && change.date > schedule.endDate))) throw new UserError(words.outside);
  // An occurrence moved to this day from another one: its exception changes, whatever the scope (it is one occurrence).
  // « Celle-ci et les suivantes », « Toutes » from an occurrence moved to another day: its series changes from its own
  // day, computed without the exception of the move; a change keeps it as it is, a deletion takes it away with the days
  // it takes (all of them, or that day and the following ones).
  const fromSeries = scope === 'THIS' ? null : movedScheduleSeries(schedule, slot);
  if (fromSeries) {
    const { holder, without, series } = fromSeries;
    const given = change && (slot.movedFrom ? seriesChange(series, slot, change) : change);
    const next = slotChange(without, series, given, scope, movedRule);
    if (!change || !given) return next;
    // Its move follows the series by as many days, as the occurrences of an event changed alone do; dragged itself,
    // it goes where it is dropped.
    const days = daysBetween(series.date, given.date);
    const kept = slot.movedFrom
      ? scheduleException({ date: addDays(holder.date, days), reason: holder.reason, startDate: change.date, cases: [occurrenceCase(holder.cases, holder.startDate!, slot, change)] })
      : scheduleException({ ...holder, date: addDays(holder.date, days) });
    // Never written over another exception of that day, nor over its other slots: refused, nothing written.
    if (next.exceptions.some((other) => other.date <= kept.date && kept.date <= exceptionEnd(other))) throw new UserError(exceptionTakenRefusal(kept.date));
    // Counted, not compared: its series' own slot set aside once, any other slot of that day (same hours included) refuses.
    const landed = days ? daySlots({ ...schedule, ...next, exceptions: next.exceptions }, kept.date) : [];
    const own = landed.findIndex((other) => other.date === given.date && sameHours(other, given));
    if (landed.length - (own >= 0 ? 1 : 0) > 0)
      throw new UserError(`Le ${dayText(kept.date)} a d’autres horaires : l’occurrence déplacée du ${dayText(holder.date)} ne peut pas y suivre la série. Rétablissez-la d’abord.`);
    return { ...next, exceptions: [...next.exceptions, kept].sort(byExceptionDays) };
  }
  // « Cette occurrence » from the slot of its series on its own day (a panel opened on its series): the occurrence moved.
  if (scope === 'THIS' && !slot.movedFrom) {
    const away = movedScheduleSeries(schedule, slot);
    const occurrence = away && plannedSlots([schedule], away.holder.startDate!, away.holder.startDate!).find((other) => other.movedFrom === away.holder.date);
    if (occurrence) return slotChange(schedule, { date: occurrence.date, start: occurrence.start, end: occurrence.end, allDay: occurrence.allDay, movedFrom: away!.holder.date }, change, scope, movedRule);
  }
  // Told apart from the own slots of that day by the day it comes from (`movedFrom`), never by its hours.
  const holder = slot.movedFrom ? schedule.exceptions.find((exception) => exception.date === slot.movedFrom && exception.startDate === slot.date) : undefined;
  if (slot.movedFrom && !holder) throw new UserError('Horaires introuvables ce jour-là.');
  if (holder) {
    // Deleted: its occurrence « supprimée »; moved again: to its new day (back on its own day, there).
    const next = change
      ? scheduleException({ date: holder.date, reason: holder.reason, startDate: change.date, cases: [occurrenceCase(holder.cases, holder.startDate!, slot, change)] })
      : scheduleException({ date: holder.date, reason: holder.reason });
    return { ...period, cases: [...schedule.cases], exceptions: schedule.exceptions.map((exception) => (exception === holder ? next : exception)) };
  }
  // An occurrence « modifiée » of one day on its own day: one occurrence, changed as such whatever the scope.
  if (scope === 'THIS' || isOneOccurrence(schedule, slot)) {
    // The rest of the day as it is, each occurrence starting there over its whole length (`dayCases`), the slot changed
    // keeping the length of its own (`occurrenceCase`).
    const kept = dayCases(schedule, slot.date, slot);
    const { cases: inForce, from } = casesOn(schedule, slot.date);
    const changed = change && occurrenceCase(inForce, from, slot, change);
    if (changed && change!.date === slot.date) return { ...period, cases: [...schedule.cases], exceptions: withScheduleDay(schedule.exceptions, slot.date, [...kept, changed]) };
    // Nothing else left that day, moved to another day: one occurrence « modifiée », held by its own day, taking place
    // on the other one (so it keeps its place in a number of times).
    if (changed && !kept.length) return { ...period, cases: [...schedule.cases], exceptions: withScheduleDay(schedule.exceptions, slot.date, [changed], change!.date) };
    // Moved earlier with a length reaching its own day: its hours there are kept by the exception of that day (read
    // from that occurrence alone).
    const alone: WorkScheduleRule | null = changed && change!.date < slot.date ? { ...schedule, cases: [], exceptions: [scheduleException({ date: change!.date, cases: [changed] })] } : null;
    const reaching = alone ? plannedSlots([alone], slot.date, slot.date).filter((other) => !other.partOf).map(singleSlotCase) : [];
    let exceptions = withScheduleDay(schedule.exceptions, slot.date, [...kept, ...reaching]);
    if (changed) exceptions = withScheduleDay(exceptions, change!.date, [...dayCases({ ...schedule, exceptions }, change!.date), changed]);
    return { ...period, cases: [...schedule.cases], exceptions };
  }
  const { cases, from: periodStart, exception, caseIndex } = slotCase(schedule, slot);
  if (caseIndex < 0) throw new UserError('Horaires introuvables ce jour-là.');
  const item = cases[caseIndex];
  const range = slotRangeIndex(item, periodStart, slot);
  // Split only when the case had days before this one.
  let earlier = false;
  const scanStart = [item.start, periodStart, schedule.startDate].reduce<string>((latest, day) => (day && day > latest ? day : latest), periodStart);
  for (let day = scanStart; day < slot.date && !earlier; day = addDays(day, 1)) earlier = caseOn(item, periodStart, day);
  const split = scope === 'FOLLOWING' && earlier;
  const since = split ? slot.date : null;
  /**
   * A piece of the case, its occurrences kept from the day split at (all of them without split).
   * @param {ScheduleCase} piece Piece.
   * @returns {ScheduleCase | null} Piece, none without occurrence left.
   */
  const following = (piece: ScheduleCase) => (since ? caseFrom(piece, since, periodStart) : piece);
  const pieces: (ScheduleCase | null)[] = [];
  if (split) pieces.push(caseUntil(item, addDays(slot.date, -1), periodStart));
  /**
   * A piece of the case on its other days, its hours kept to the days it still has (`recutRangeDays`).
   * @param {ScheduleCase} piece Piece.
   * @returns {ScheduleCase | null} Piece, none without hours or occurrence left.
   */
  const rest = (piece: ScheduleCase) => {
    const kept = recutRangeDays(piece, periodStart, item.rule);
    return kept && following(kept);
  };
  const own = item.times.allDay ? undefined : item.times.ranges[range];
  const weekday = weekdayOf(slot.date);
  // The weekday of the rule the slot is on: that of the first day of its occurrence (one of several days).
  const ruleWeekday = weekdayOf(caseSpanOn(item, periodStart, slot.date)?.start ?? slot.date);
  // Hours on chosen weekdays of a rule without weekdays of its own (daily): only the day of the slot moves.
  const ownDays = own && item.rule?.frequency !== 'WEEKLY' && rangeDaysKind(item.rule) === 'WEEKDAYS' ? rangeChosenDays(own, item.rule) : null;
  const moved = ownDays ? { ...own!, onWeekdays: [weekday] } : own;
  // Its other hours, and this slot on its other weekdays, stay.
  if (!item.times.allDay && item.times.ranges.length > 1) pieces.push(rest({ ...item, times: { ...item.times, ranges: item.times.ranges.filter((_, index) => index !== range) } }));
  if (ownDays && ownDays.length > 1) pieces.push(rest({ ...item, times: { ...item.times, ranges: [{ ...own!, onWeekdays: ownDays.filter((day) => day !== weekday) }] } }));
  if (item.rule?.frequency === 'WEEKLY' && item.rule.weekdays.length > 1) {
    pieces.push(
      rest({
        ...item,
        rule: { ...item.rule, weekdays: item.rule.weekdays.filter((other) => other !== ruleWeekday) },
        times: { ...item.times, ranges: item.times.allDay ? [] : [item.times.ranges[range]] },
      }),
    );
  }
  if (change) pieces.push(movedCase(item, periodStart, slot.date, change, since, movedRule, moved));
  const nextCases = [...cases.slice(0, caseIndex), ...pieces.filter((piece) => piece !== null), ...cases.slice(caseIndex + 1)].map(rhythmCase);
  if (exception) {
    // Its last hours gone, the period stays, its occurrences « supprimées ».
    return { ...period, cases: [...schedule.cases], exceptions: schedule.exceptions.map((other) => (other === exception ? scheduleException({ ...other, cases: nextCases }) : other)) };
  }
  if (!nextCases.length) throw new UserError(words.lastHours);
  return { ...period, cases: nextCases, exceptions: [...schedule.exceptions] };
}

/**
 * Occurrence moved to another day, read with its series (« Celle-ci et les suivantes », « Toutes »): the exception
 * holding it, the schedule without it, and the slot of its series on its own day (`movedFrom`), what such a change
 * starts from, as the events do with an occurrence changed alone. None for any other slot.
 * @param {WorkScheduleRule} schedule Schedule.
 * @param {ScheduleSlotTime} slot Slot: an occurrence moved there (`movedFrom`), or the slot of its series on its own day.
 * @returns {{ holder: ScheduleException, without: WorkScheduleRule, series: ScheduleSlotTime } | null} Its series, none.
 */
export function movedScheduleSeries(schedule: WorkScheduleRule, slot: ScheduleSlotTime): { holder: ScheduleException; without: WorkScheduleRule; series: ScheduleSlotTime } | null {
  // A following day of an occurrence moved to another day: as from the day it arrives on.
  const first = occurrenceFirstSlot(schedule, slot);
  if (first) return movedScheduleSeries(schedule, first.slot);
  const holder = schedule.exceptions.find((exception) => exception.startDate && (slot.movedFrom ? exception.date === slot.movedFrom && exception.startDate === slot.date : exception.date === slot.date && !exception.to));
  if (!holder) return null;
  const without = { ...schedule, exceptions: schedule.exceptions.filter((exception) => exception !== holder) };
  const own = daySlots(without, holder.date);
  const series = slot.movedFrom ? own[0] : own.find((other) => sameHours(other, slot));
  return series ? { holder, without, series } : null;
}

/**
 * A change made from an occurrence moved to another day given to the slot of its series on its own day: moved by as
 * many days, its hours moved by as many minutes (changed to a whole day, or from one: those of the change).
 * @param {ScheduleSlotTime} series Slot of its series on its own day.
 * @param {ScheduleSlotTime} slot Occurrence moved.
 * @param {ScheduleSlotTime} change Its new day and hours.
 * @returns {ScheduleSlotTime} Change of the series.
 */
function seriesChange(series: ScheduleSlotTime, slot: ScheduleSlotTime, change: ScheduleSlotTime): ScheduleSlotTime {
  const date = addDays(series.date, daysBetween(slot.date, change.date));
  if (series.allDay || slot.allDay || change.allDay) return { date, start: change.start, end: change.end, allDay: change.allDay };
  const moved = (time: string, by: number) => minutesToTime(Math.min(DAY_MINUTES, Math.max(0, timeToMinutes(time) + by)));
  const start = moved(series.start, timeToMinutes(change.start) - timeToMinutes(slot.start));
  const end = moved(series.end, timeToMinutes(change.end) - timeToMinutes(slot.end));
  return start < end ? { date, start, end, allDay: false } : { date, start: change.start, end: change.end, allDay: false };
}

/**
 * A slot as it is once changed and saved (`changedScheduleSlot`), to change it again (a panel saved field by field):
 * its new day and hours, and, when it is an occurrence moved to that day, the day it comes from (`movedFrom`: moved
 * alone from its own day, or moved there before; none back on its own day, or one of the slots of that day).
 * @param {WorkScheduleRule} schedule Schedule once changed.
 * @param {ScheduleSlotTime} slot Slot before the change.
 * @param {ScheduleSlotTime} change Its new day and hours.
 * @returns {ScheduleSlotTime} Slot.
 */
export function slotOnceChanged(schedule: WorkScheduleRule, slot: ScheduleSlotTime, change: ScheduleSlotTime): ScheduleSlotTime {
  const origin = slot.movedFrom ?? slot.date;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out: told by the schedule saved.
  const { movedFrom, ...time } = change;
  const moved = origin !== change.date && plannedSlots([schedule], change.date, change.date).some((other) => other.movedFrom === origin && sameHours({ ...other, date: change.date }, change));
  return moved ? { ...time, movedFrom: origin } : time;
}

/**
 * Slot of the day an occurrence « modifiée » of one day takes place (its own, or the one it is moved to: `movedFrom`)
 * for a slot of one of its following days (`plannedSlots`) with the same hours, and the days between them; none when
 * the cases in force that day have that slot themselves, or when it starts that day.
 * @param {WorkScheduleRule} schedule Schedule.
 * @param {ScheduleSlotTime} slot Slot.
 * @returns {{ slot: ScheduleSlotTime, days: number } | null} Slot of its first day, none.
 */
function occurrenceFirstSlot(schedule: WorkScheduleRule, slot: ScheduleSlotTime): { slot: ScheduleSlotTime; days: number } | null {
  if (slot.movedFrom || slotCase(schedule, slot).caseIndex >= 0) return null;
  const held = scheduleExceptionOn(schedule.exceptions, slot.date);
  for (const exception of schedule.exceptions) {
    const day = exception.startDate ?? exception.date;
    if (!oneDayModified(exception) || day >= slot.date || (held && held !== exception)) continue;
    // Its occurrence with those hours reaches that day.
    const reaches = exception.cases.some(
      (item) => (caseSpanOn(item, day, day)?.end ?? day) >= slot.date && (slot.allDay ? item.times.allDay : item.times.ranges.some((range) => range.start === slot.start && range.end === slot.end)),
    );
    const first = reaches && plannedSlots([schedule], day, day).find((other) => !other.partOf && (exception.startDate ? other.movedFrom === exception.date : !other.movedFrom) && sameHours(other, slot));
    if (first) return { slot: { date: day, start: first.start, end: first.end, allDay: first.allDay, ...(first.movedFrom && { movedFrom: first.movedFrom }) }, days: daysBetween(day, slot.date) };
  }
  return null;
}

/**
 * Case of a schedule a slot of a day belongs to: among those in force that day (of the exception period covering it,
 * else of the schedule), the one on that day with those hours.
 * @param {WorkScheduleRule} schedule Schedule.
 * @param {ScheduleSlotTime} slot Slot.
 * @returns {{ cases: readonly ScheduleCase[], from: string, exception: ScheduleException | null, caseIndex: number }} Cases in force, first day of their period, its exception period, index of the case (-1: none).
 */
function slotCase(schedule: WorkScheduleRule, slot: ScheduleSlotTime) {
  const { cases, from, exception } = casesOn(schedule, slot.date);
  // An occurrence replaced as a whole by the exception of its first day gives that day no slot.
  const caseIndex = cases.findIndex((item) => slotCaseIndex([item], from, slot) === 0 && !replacingException(schedule.exceptions, exception, caseSpanOn(item, from, slot.date)!.start));
  return { cases, from, exception, caseIndex };
}

/**
 * Hours of a case a slot comes from: the same start and end, starting on its day (the days they choose).
 * @param {ScheduleCase} item Case.
 * @param {string} periodStart First day of its period.
 * @param {ScheduleSlotTime} slot Slot.
 * @returns {number} Index in its ranges, -1 when none.
 */
function slotRangeIndex(item: ScheduleCase, periodStart: string, slot: ScheduleSlotTime): number {
  const occurrenceStart = caseSpanOn(item, periodStart, slot.date)?.start ?? slot.date;
  return item.times.ranges.findIndex((range) => range.start === slot.start && range.end === slot.end && rangeOn(range, item.rule, slot.date, occurrenceStart));
}

/**
 * Whether « Celle-ci et les suivantes » is offered for a slot of a schedule (créneau or éphéméride): the case of that
 * day (the one « Celle-ci et les suivantes » cuts) has an occurrence before it and one after it within its period
 * (never on its first nor its last day; the other cases do not count).
 * @param {WorkScheduleRule} schedule Schedule.
 * @param {ScheduleSlotTime} slot Slot.
 * @returns {boolean} Offered.
 */
export function scheduleFollowingOffered(schedule: WorkScheduleRule, slot: ScheduleSlotTime): boolean {
  // An occurrence moved to another day: from its series on its own day.
  const fromSeries = movedScheduleSeries(schedule, slot);
  if (fromSeries) return scheduleFollowingOffered(fromSeries.without, fromSeries.series);
  // A following day of an occurrence « modifiée » of one day: as from the day it takes place.
  const first = occurrenceFirstSlot(schedule, slot);
  if (first) return scheduleFollowingOffered(schedule, first.slot);
  const { cases, from, exception, caseIndex } = slotCase(schedule, slot);
  const item = cases[caseIndex];
  if (!item?.rule) return false;
  // Within its period: its rule ends with it at the latest.
  const end = exception ? exceptionEnd(exception) : schedule.endDate;
  const rule = end !== null && (item.rule.until === null || item.rule.until > end) ? { ...item.rule, until: end } : item.rule;
  const start = item.start ?? from;
  // Out of an exception period, the days its periods cover are not shown: never « before ».
  const covered = new Set<string>();
  if (!exception)
    for (const period of schedule.exceptions) for (let day = period.date; day <= exceptionEnd(period) && day < slot.date; day = addDays(day, 1)) covered.add(day);
  return hasOccurrenceBefore(rule, start, slot.date, covered, from) && hasOccurrenceAfter(rule, start, slot.date);
}
