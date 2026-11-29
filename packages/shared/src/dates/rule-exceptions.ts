/* eslint-disable no-restricted-syntax -- the one reader and writer of the exceptions of a rule. */
import { z } from 'zod';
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

/** An exception of a rule, by the day of the rule it is (`date`), with its kind and, « modifiée », what it changes. */
export const ruleExceptionSchema = z.object({
  date: daySchema(),
  kind: z.enum(RULE_EXCEPTION_KINDS),
  /** « Modifiée »: day it takes place instead (none: its own). */
  startDate: daySchema().nullish(),
  /** « Modifiée »: time it takes place instead, HH:MM (none: that of its item). */
  time: timeOfDaySchema.nullish(),
  /** « Modifiée »: amount instead (a forecast; none: that of its item). */
  amount: z.number().finite().nullish(),
});
export type RuleException = z.infer<typeof ruleExceptionSchema>;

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
    const known = byDay.get(entry.date);
    if (!known || (entry.kind === 'NONE' && known.kind !== 'NONE')) byDay.set(entry.date, entry);
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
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
 * Days « rien » of a rule (no occurrence, not counted): what occurrences, counts, EXDATE, prunes and limits leave out.
 * @param {WithExceptions | null | undefined} rule Rule.
 * @returns {ReadonlySet<string>} Days.
 */
export function skippedDays(rule: WithExceptions | null | undefined): ReadonlySet<string> {
  const stored = rule?.exceptions ?? [];
  if (!stored.length && !rule?.changed?.length) return new Set();
  const known = rule?.changed?.length ? undefined : skippedCache.get(stored);
  if (known) return known;
  const days = new Set(exceptionsOfKind(rule, 'NONE').map((exception) => exception.date));
  if (!rule?.changed?.length) skippedCache.set(stored, days);
  return days;
}

/**
 * Exception of a rule on a day, if any.
 * @param {WithExceptions | null | undefined} rule Rule.
 * @param {string} day Day of the rule.
 * @returns {RuleException | undefined} Exception.
 */
export const exceptionOn = (rule: WithExceptions | null | undefined, day: string): RuleException | undefined => ruleExceptions(rule).find((exception) => exception.date === day);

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
 * Rule with an exception set on its day (replacing the one there).
 * @param {T} rule Rule.
 * @param {RuleException} exception Exception.
 * @returns {T} Rule.
 */
export const withException = <T extends WithExceptions>(rule: T, exception: RuleException): T =>
  withExceptions(rule, [...ruleExceptions(rule).filter((other) => other.date !== exception.date), exception]);

/**
 * Rule with « rien » on some days (replacing what was there).
 * @param {T} rule Rule.
 * @param {readonly string[]} days Days.
 * @returns {T} Rule.
 */
export const withSkippedDays = <T extends WithExceptions>(rule: T, days: readonly string[]): T => {
  const set = new Set(days);
  return withExceptions(rule, [...ruleExceptions(rule).filter((other) => !set.has(other.date)), ...skippedExceptions(days)]);
};

/**
 * Rule without its exception on a day (its occurrence back as the rule gives it).
 * @param {T} rule Rule.
 * @param {string} day Day.
 * @returns {T} Rule.
 */
export const withoutException = <T extends WithExceptions>(rule: T, day: string): T => withExceptions(rule, ruleExceptions(rule).filter((other) => other.date !== day));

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
