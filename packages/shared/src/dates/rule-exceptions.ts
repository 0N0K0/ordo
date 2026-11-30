/* eslint-disable no-restricted-syntax -- the one reader and writer of the exceptions of a rule. */
import { z } from 'zod';
import { addDays } from './days';
import { daySchema, timeOfDaySchema } from './times';

/**
 * Kinds of an exception of a rule, by the day of the rule it is: « supprimée » (`NONE`: no occurrence that day, not
 * counted), « annulée » (`CANCELLED`: kept, struck through, and not happening: an alarm does not ring), « modifiée » (`MOVED`:
 * another day, another time, another amount).
 */
export const RULE_EXCEPTION_KINDS = ['NONE', 'CANCELLED', 'MOVED'] as const;
export type RuleExceptionKind = (typeof RULE_EXCEPTION_KINDS)[number];

/** Words of the kinds of an exception, the same in every domain (events, routines, schedules, alarms, forecasts). */
export const RULE_EXCEPTION_WORDS: Record<RuleExceptionKind, string> = { NONE: 'supprimée', CANCELLED: 'annulée', MOVED: 'modifiée' };

/** Most exceptions (of every kind) a rule keeps. */
export const MAX_RULE_EXCEPTIONS = 5000;

/** Most occurrences changed alone (« annulée » or « modifiée ») a rule keeps. */
export const MAX_RULE_CHANGES = 500;

/** Most days a period of occurrences « supprimée » covers (a hundred years). */
const MAX_PERIOD_DAYS = 36_600;

/**
 * An exception, by the day of the rule it is (`date`), with its kind and, « modifiée », what it changes; « supprimée »
 * may cover a period instead (`to`: every occurrence from `date` to `to`, both included: holidays).
 */
export const ruleExceptionSchema = z.object({
  date: daySchema(),
  /** « Supprimée » over a period: its last day, included (none: that day only). */
  to: daySchema().nullish(),
  kind: z.enum(RULE_EXCEPTION_KINDS),
  /** « Modifiée »: day it takes place instead (none: its own). */
  startDate: daySchema().nullish(),
  /** « Modifiée »: time it takes place instead, HH:MM (none: that of its item). */
  time: timeOfDaySchema.nullish(),
  /** « Modifiée »: amount instead (a forecast; none: that of its item). */
  amount: z.number().finite().nullish(),
});
export type RuleException = z.infer<typeof ruleExceptionSchema>;

/**
 * Days an exception covers: its day, or every day of its period (`to`, « supprimée »), a hundred years at most.
 * @param {RuleException} exception Exception.
 * @returns {string[]} Days, in order.
 */
export function exceptionDays(exception: RuleException): string[] {
  if (!exception.to || exception.to <= exception.date) return [exception.date];
  const days: string[] = [];
  for (let day = exception.date; day <= exception.to && days.length < MAX_PERIOD_DAYS; day = addDays(day, 1)) days.push(day);
  return days;
}

/**
 * Exception moved with its series by a number of days: its day, the end of its period and the day it takes place on
 * instead.
 * @template T
 * @param {T} exception Exception (of a rule, or of a schedule).
 * @param {number} days Days moved (negative: earlier).
 * @returns {T} Exception.
 */
export const shiftedException = <T extends Pick<RuleException, 'date' | 'to' | 'startDate'>>(exception: T, days: number): T => ({
  ...exception,
  date: addDays(exception.date, days),
  ...(exception.to && { to: addDays(exception.to, days) }),
  ...(exception.startDate && { startDate: addDays(exception.startDate, days) }),
});

/**
 * Whether an exception covers a day (its day, or a day of its period).
 * @param {RuleException} exception Exception.
 * @param {string} day Day.
 * @returns {boolean} It covers it.
 */
const covers = (exception: RuleException, day: string): boolean => exception.date === day || Boolean(exception.to && exception.date <= day && day <= exception.to);

/** An exception as stored: an exception, or a plain day (rules saved before the kinds: « rien »). */
export const storedRuleExceptionSchema = z.union([daySchema(), ruleExceptionSchema]);
export type StoredRuleException = z.infer<typeof storedRuleExceptionSchema>;

/** Former occurrence changed alone of an alarm (`changed`, read only): cancelled, or moved to another day or time. */
export const legacyRuleChangeSchema = z.object({
  date: daySchema(),
  cancelled: z.boolean().optional(),
  startDate: daySchema().nullish(),
  time: timeOfDaySchema.nullish(),
});
type LegacyRuleChange = z.infer<typeof legacyRuleChangeSchema>;

/** What the reader needs of a rule: its exceptions as stored, and the former changes of an alarm. */
interface WithExceptions {
  exceptions?: readonly (StoredRuleException | RuleException)[] | null;
  changed?: readonly LegacyRuleChange[] | null;
}

/**
 * Exceptions of a rule in their stored order, plain days read as « rien » and the former changes of an alarm
 * (`changed`) read as « annulée » or « modifiée »; one per day: a « rien » wins, else the first one.
 * @param {readonly (StoredRuleException | RuleException)[]} stored Exceptions as stored.
 * @param {readonly LegacyRuleChange[]} [changed] Former changes of an alarm. Optional. Default = none.
 * @returns {RuleException[]} Exceptions, one per day, in order of their day.
 */
export function normalizedExceptions(stored: readonly (StoredRuleException | RuleException)[], changed: readonly LegacyRuleChange[] = []): RuleException[] {
  const byDay = new Map<string, RuleException>();
  const entries: RuleException[] = [
    ...stored.map((entry): RuleException => (typeof entry === 'string' ? { date: entry, kind: 'NONE' } : entry)),
    ...changed.map((change): RuleException => ({
      date: change.date,
      kind: change.cancelled ? 'CANCELLED' : 'MOVED',
      ...(change.startDate && { startDate: change.startDate }),
      ...(change.time && { time: change.time }),
    })),
  ];
  for (const entry of entries) {
    // A period apart from an exception of the day it starts on; a period of one day or less is that day.
    const period = Boolean(entry.to && entry.to > entry.date);
    const key = period ? `${entry.date}/${entry.to}` : entry.date;
    const known = byDay.get(key);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out: no period.
    const { to, ...day } = entry;
    if (!known || (entry.kind === 'NONE' && known.kind !== 'NONE')) byDay.set(key, period ? entry : day);
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date) || (a.to ?? a.date).localeCompare(b.to ?? b.date));
}

/**
 * Refuses too many exceptions: `MAX_RULE_EXCEPTIONS` in all, and `MAX_RULE_CHANGES` « annulée » or « modifiée »
 * counted apart (« 5000 exceptions au plus. », « 500 occurrences modifiées au plus. »).
 * @param {readonly (StoredRuleException | RuleException)[]} entries Exceptions.
 * @param {z.RefinementCtx} context Refinement.
 * @param {(string | number)[]} path Field of the refusal.
 * @param {number} [former] Former changes of an alarm, counted among the changes. Optional. Default = 0.
 * @returns {void}
 */
export function refineExceptionLimits(entries: readonly (StoredRuleException | RuleException)[], context: z.RefinementCtx, path: (string | number)[], former = 0): void {
  for (const message of exceptionLimitErrors(entries, former)) context.addIssue({ code: 'custom', path, message });
}

/**
 * What the limits of the exceptions refuse (`MAX_RULE_EXCEPTIONS` in all, `MAX_RULE_CHANGES` « annulée » or
 * « modifiée » counted apart): « 500 occurrences modifiées au plus. », « 5000 exceptions au plus. ».
 * @param {readonly (StoredRuleException | RuleException)[]} entries Exceptions.
 * @param {number} [former] Former changes of an alarm, counted among the changes. Optional. Default = 0.
 * @returns {string[]} Messages (none: within the limits).
 */
export function exceptionLimitErrors(entries: readonly (StoredRuleException | RuleException)[], former = 0): string[] {
  const changes = entries.filter((entry) => typeof entry !== 'string' && entry.kind !== 'NONE').length + former;
  return [
    ...(changes > MAX_RULE_CHANGES ? [`${MAX_RULE_CHANGES} occurrences modifiées au plus.`] : []),
    ...(entries.length - changes + former > MAX_RULE_EXCEPTIONS ? [`${MAX_RULE_EXCEPTIONS} exceptions au plus.`] : []),
  ];
}

/**
 * Exceptions of an item, kept with it next to its rule (an alarm, a forecast, a recurring invoice: their own
 * `exceptions`), never in the rule: the one shape they are stored and sent in. A period is « supprimée » only.
 */
export const itemExceptionsSchema = z
  .array(ruleExceptionSchema)
  .max(MAX_RULE_EXCEPTIONS + MAX_RULE_CHANGES)
  .superRefine((entries, context) => {
    refineExceptionLimits(entries, context, []);
    entries.forEach((entry, index) => {
      if (!entry.to) return;
      if (entry.kind !== 'NONE') context.addIssue({ code: 'custom', path: [index, 'to'], message: 'Seules des occurrences supprimées couvrent une période.' });
      else if (entry.to < entry.date) context.addIssue({ code: 'custom', path: [index, 'to'], message: 'La fin doit suivre le début.' });
    });
  });

/**
 * Exceptions of an item as stored (its `exceptions` column), one per day and in order, read one by one: an unreadable
 * one is left out, the others kept (the limits are checked when written, `itemExceptionsSchema`).
 * @param {unknown} value JSON value.
 * @returns {RuleException[]} Exceptions.
 */
export function storedExceptions(value: unknown): RuleException[] {
  if (!Array.isArray(value)) return [];
  return normalizedExceptions(value.flatMap((entry) => {
    const parsed = ruleExceptionSchema.safeParse(entry);
    return parsed.success && (!parsed.data.to || parsed.data.kind === 'NONE') ? [parsed.data] : [];
  }));
}

/** Exceptions read once per list (a rule is read many times by the scans). */
const readCache = new WeakMap<object, RuleException[]>();
/** Days « rien » read once per list. */
const skippedCache = new WeakMap<object, ReadonlySet<string>>();

/**
 * Exceptions of a rule, whatever their stored shape (`normalizedExceptions`): the one reader of `rule.exceptions`.
 * @param {WithExceptions | null | undefined} rule Rule (none: no exceptions).
 * @returns {readonly RuleException[]} Exceptions, one per day, in order of their day.
 */
export function ruleExceptions(rule: WithExceptions | null | undefined): readonly RuleException[] {
  const stored = rule?.exceptions ?? [];
  const changed = rule?.changed ?? [];
  if (!stored.length && !changed.length) return [];
  if (changed.length) return normalizedExceptions(stored, changed);
  const known = readCache.get(stored);
  if (known) return known;
  const read = normalizedExceptions(stored);
  readCache.set(stored, read);
  return read;
}

/**
 * Exceptions of a rule of some kinds.
 * @param {WithExceptions | null | undefined} rule Rule.
 * @param {...RuleExceptionKind} kinds Kinds kept.
 * @returns {RuleException[]} Exceptions, in order of their day.
 */
export const exceptionsOfKind = (rule: WithExceptions | null | undefined, ...kinds: RuleExceptionKind[]): RuleException[] =>
  ruleExceptions(rule).filter((exception) => kinds.includes(exception.kind));

/**
 * Days « supprimée » of a rule, those of its periods included (no occurrence, not counted): what occurrences, counts,
 * EXDATE, prunes and limits leave out. A day of a period with an exception of its own (« annulée », « modifiée ») follows
 * it, as `exceptionOn` reads it.
 * @param {WithExceptions | null | undefined} rule Rule.
 * @returns {ReadonlySet<string>} Days.
 */
export function skippedDays(rule: WithExceptions | null | undefined): ReadonlySet<string> {
  const stored = rule?.exceptions ?? [];
  if (!stored.length && !rule?.changed?.length) return new Set();
  const known = rule?.changed?.length ? undefined : skippedCache.get(stored);
  if (known) return known;
  const own = new Set(ruleExceptions(rule).filter((exception) => !exception.to && exception.kind !== 'NONE').map((exception) => exception.date));
  const days = new Set(exceptionsOfKind(rule, 'NONE').flatMap((exception) => (exception.to ? exceptionDays(exception).filter((day) => !own.has(day)) : [exception.date])));
  if (!rule?.changed?.length) skippedCache.set(stored, days);
  return days;
}

/** Days « annulée » read once per list. */
const cancelledCache = new WeakMap<object, ReadonlySet<string>>();

/**
 * Days « annulée » of a rule: shown, struck through, but not taking place, so not taking one of its number of times.
 * @param {WithExceptions | null | undefined} rule Rule.
 * @returns {ReadonlySet<string>} Days.
 */
export function cancelledDays(rule: WithExceptions | null | undefined): ReadonlySet<string> {
  const stored = rule?.exceptions ?? [];
  if (!stored.length && !rule?.changed?.length) return new Set();
  const known = rule?.changed?.length ? undefined : cancelledCache.get(stored);
  if (known) return known;
  const days = new Set(exceptionsOfKind(rule, 'CANCELLED').map((exception) => exception.date));
  if (!rule?.changed?.length) cancelledCache.set(stored, days);
  return days;
}

/**
 * Exception of a rule on a day, if any: that of the day, else a period « supprimée » covering it.
 * @param {WithExceptions | null | undefined} rule Rule.
 * @param {string} day Day of the rule.
 * @returns {RuleException | undefined} Exception.
 */
export const exceptionOn = (rule: WithExceptions | null | undefined, day: string): RuleException | undefined =>
  ruleExceptions(rule).find((exception) => exception.date === day && !exception.to) ?? ruleExceptions(rule).find((exception) => covers(exception, day));

/**
 * « Rien » exceptions on some days.
 * @param {readonly string[]} days Days.
 * @returns {RuleException[]} Exceptions.
 */
export const skippedExceptions = (days: readonly string[]): RuleException[] => days.map((date) => ({ date, kind: 'NONE' }));

/**
 * Rule with its exceptions replaced (in order of their day), its former changes gone: how every exception is written.
 * @param {T} rule Rule.
 * @param {readonly RuleException[]} exceptions Exceptions.
 * @returns {T} Rule.
 */
export function withExceptions<T extends WithExceptions>(rule: T, exceptions: readonly RuleException[]): T {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out: read into the exceptions.
  const { changed, ...rest } = rule;
  return { ...rest, exceptions: normalizedExceptions(exceptions) } as unknown as T;
}

/**
 * Whether an exception is the one of a day, or of a period (its first and last days).
 * @param {RuleException} exception Exception.
 * @param {string} day Its day (a period: its first day).
 * @param {string | null} [to] Last day of a period. Optional. Default = none: a day.
 * @returns {boolean} It is.
 */
const isExceptionOf = (exception: RuleException, day: string, to: string | null = null): boolean => exception.date === day && (exception.to ?? null) === to;

/**
 * Rule with an exception set on its day, or its period (replacing the one there).
 * @param {T} rule Rule.
 * @param {RuleException} exception Exception.
 * @returns {T} Rule.
 */
export const withException = <T extends WithExceptions>(rule: T, exception: RuleException): T =>
  withExceptions(rule, [...ruleExceptions(rule).filter((other) => !isExceptionOf(other, exception.date, exception.to ?? null)), exception]);

/**
 * Rule with « supprimée » on some days (replacing what those days had; a period stays).
 * @param {T} rule Rule.
 * @param {readonly string[]} days Days.
 * @returns {T} Rule.
 */
export const withSkippedDays = <T extends WithExceptions>(rule: T, days: readonly string[]): T => {
  const set = new Set(days);
  return withExceptions(rule, [...ruleExceptions(rule).filter((other) => Boolean(other.to) || !set.has(other.date)), ...skippedExceptions(days)]);
};

/**
 * Rule without its exception on a day, or without a period (its occurrences back as the rule gives them).
 * @param {T} rule Rule.
 * @param {string} day Day (a period: its first day).
 * @param {string | null} [to] Last day of the period removed. Optional. Default = none: the exception of the day.
 * @returns {T} Rule.
 */
export const withoutException = <T extends WithExceptions>(rule: T, day: string, to: string | null = null): T =>
  withExceptions(rule, ruleExceptions(rule).filter((other) => !isExceptionOf(other, day, to)));

/**
 * Rule without its exceptions of some kinds (all of them by default).
 * @param {T} rule Rule.
 * @param {...RuleExceptionKind} kinds Kinds removed (none given: all).
 * @returns {T} Rule.
 */
export const withoutExceptions = <T extends WithExceptions>(rule: T, ...kinds: RuleExceptionKind[]): T =>
  withExceptions(rule, kinds.length ? ruleExceptions(rule).filter((other) => !kinds.includes(other.kind)) : []);

/**
 * Rule with each exception changed (a day moved, some dropped: `null`).
 * @param {T} rule Rule.
 * @param {(exception: RuleException) => RuleException | null} change Change of one.
 * @returns {T} Rule.
 */
export const mappedExceptions = <T extends WithExceptions>(rule: T, change: (exception: RuleException) => RuleException | null): T =>
  withExceptions(
    rule,
    ruleExceptions(rule)
      .map(change)
      .filter((exception): exception is RuleException => exception !== null),
  );
