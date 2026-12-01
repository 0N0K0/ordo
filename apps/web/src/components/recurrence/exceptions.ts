import { dayOfMonthOf, exceptionsOfKind, occurrenceDates, RULE_EXCEPTION_WORDS, withSkippedDays, type Recurrence, type RepetitionCase, type RuleException } from '@ordo/shared';
import * as fmt from '../../lib/format';
import { monthOfDay, yearOfDay } from '../../lib/dates';
import type { ExceptionsAdd } from './ExceptionsList';

/** Kind of an occurrence deleted (« supprimée »): it does not take place, nor shows. */
export const SKIPPED_KIND = RULE_EXCEPTION_WORDS.NONE;

/** One exception of a repetition in words, the same in every summary: its day (to sort them) and its text. */
export interface ExceptionLine {
  /** Unique among the exceptions shown. */
  key: string;
  /** Day it starts (YYYY-MM-DD), to sort them. */
  day: string;
  /** A period « supprimée »: its last day (to restore it, `withoutException`). Optional. */
  to?: string | null;
  /** « 3 novembre 2026 : supprimée », « Du 3 au 12 nov. 2026 : occurrences supprimées ». */
  text: string;
}

/**
 * Text of an exception on one day: « 3 novembre 2026 : supprimée », « 4 novembre 2026 : déplacée au 6 novembre 2026 ».
 * @param {string} day Day of the occurrence (YYYY-MM-DD).
 * @param {string} kind What it is (« rien », « annulée », « autres horaires »…).
 * @returns {string} Text.
 */
export const exceptionText = (day: string, kind: string): string => `${fmt.capitalize(fmt.dayInWords(day))} : ${kind}`;

/**
 * Action on an exception of its parent an item follows and never changes, opening the parent: « Modifier dans la
 * routine parente », « Modifier dans la tâche parente ».
 * @param {'routine' | 'tâche'} item What the parent is.
 * @returns {string} Label.
 */
export const parentExceptionAction = (item: 'routine' | 'tâche'): string => `Modifier dans la ${item} parente`;

/** Words after an exception an item takes from its parent (a sub-routine, a sub-task): shown, never changed there. */
export const INHERITED_EXCEPTION_WORDS = 'exception héritée';

/**
 * An exception an item takes from its parent as a line of its list: read only (no « Rétablir »), its text followed by
 * « (exception héritée) », its key apart from its own ones.
 * @template E
 * @param {E} line Line.
 * @returns {E} Line of an inherited exception.
 */
export const inheritedExceptionLine = <E extends ExceptionLine>(line: E): E => ({ ...line, key: `inherited-${line.key}`, text: `${line.text} (${INHERITED_EXCEPTION_WORDS})` });

/**
 * Exceptions sorted by their day.
 * @template E
 * @param {readonly E[]} lines Exceptions.
 * @returns {E[]} Sorted.
 */
export const byExceptionDay = <E extends { day: string }>(lines: readonly E[]): E[] => [...lines].sort((a, b) => a.day.localeCompare(b.day));

/**
 * A period in words, its year (and month) said once, the same everywhere: « le 8 nov. 2026 », « du 1 au 10 août
 * 2026 », « du 28 oct. au 3 nov. 2026 », « du 28 déc. 2026 au 3 janv. 2027 ».
 * @param {string} from First day.
 * @param {string} to Last day, included.
 * @returns {string} Text.
 */
export function periodInWords(from: string, to: string): string {
  if (from === to) return `le ${fmt.day(from)}`;
  // eslint-disable-next-line no-restricted-syntax -- the brick the rule points to.
  if (monthOfDay(from) === monthOfDay(to)) return `du ${dayOfMonthOf(from)} au ${fmt.day(to)}`;
  return `du ${yearOfDay(from) === yearOfDay(to) ? fmt.dayShort(from) : fmt.day(from)} au ${fmt.day(to)}`;
}

/** Kind of a period of occurrences deleted. */
const SKIPPED_PERIOD_KIND = 'occurrences supprimées';

/**
 * « Supprimée » exceptions of rules (a rule, or the rules of cases): one line per day without its occurrence, one per
 * period (« Du 3 au 12 nov. 2026 : occurrences supprimées »).
 * @param {readonly (Recurrence | null | undefined)[]} rules Rules.
 * @param {string} [prefix] Start of their keys (several groups of rules in one list). Optional. Default = « rule ».
 * @returns {(ExceptionLine & { rule: number })[]} Lines, with the index of their rule (a period: its first day).
 */
export function skippedLines(rules: readonly (Recurrence | null | undefined)[], prefix = 'rule'): (ExceptionLine & { rule: number })[] {
  return rules.flatMap((rule, index) =>
    exceptionsOfKind(rule, 'NONE').map(({ date, to }) => ({
      key: `${prefix}-${index}-${date}${to ? `-${to}` : ''}`,
      day: date,
      to: to ?? null,
      text: to ? `${fmt.capitalize(periodInWords(date, to))} : ${SKIPPED_PERIOD_KIND}` : exceptionText(date, SKIPPED_KIND),
      rule: index,
    })),
  );
}

/**
 * What an occurrence of a rule changed alone is, in the words of every exceptions summary: « annulée », « déplacée au
 * ven. 6 nov. », « à 18:00 », joined by commas.
 * @param {RuleException} change Exception « annulée » or « modifiée ».
 * @returns {string} Text.
 */
export function ruleChangeKind(change: RuleException): string {
  if (change.kind === 'CANCELLED') return RULE_EXCEPTION_WORDS.CANCELLED;
  const kinds = [...(change.startDate && change.startDate !== change.date ? [`déplacée au ${fmt.weekday(change.startDate)}`] : []), ...(change.time ? [`à ${change.time}`] : [])];
  return kinds.length ? kinds.join(', ') : RULE_EXCEPTION_WORDS.MOVED;
}

/**
 * Exceptions of a rule, in words: its « rien » days, then its occurrences cancelled or changed alone.
 * @param {Recurrence | null | undefined} rule Rule.
 * @returns {ExceptionLine[]} Lines.
 */
export const ruleExceptionLines = (rule: Recurrence | null | undefined): ExceptionLine[] => [
  ...skippedLines([rule]),
  ...exceptionsOfKind(rule, 'CANCELLED', 'MOVED').map((change) => ({ key: `change-${change.date}`, day: change.date, text: exceptionText(change.date, ruleChangeKind(change)) })),
];

/**
 * Rule with a « rien » exception more (in place of what that day had): the occurrence of that day does not take place.
 * @param {Recurrence} rule Rule.
 * @param {string} day Day without its occurrence.
 * @returns {Recurrence} Rule.
 */
export const withSkipped = (rule: Recurrence, day: string): Recurrence => withSkippedDays(rule, [day]);

/**
 * Whether a day is one of a rule counted from its first day.
 * @param {Recurrence | null | undefined} rule Rule (none: never).
 * @param {string} start Its first day.
 * @param {string} day Day.
 * @returns {boolean} One of its days.
 */
const isRuleDay = (rule: Recurrence | null | undefined, start: string, day: string): boolean => Boolean(rule) && occurrenceDates(rule!, start, day, day).length > 0;

/**
 * Rules with a « rien » exception on a day, given to every rule that has that day (several cases on one day: nothing
 * that day for any of them); the others unchanged.
 * @param {readonly { rule: Recurrence | null | undefined, start: string }[]} rules Rules, each with its first day.
 * @param {string} day Day without its occurrence.
 * @returns {(Recurrence | null | undefined)[]} Rules, in the same order.
 */
export const withSkippedOn = (rules: readonly { rule: Recurrence | null | undefined; start: string }[], day: string): (Recurrence | null | undefined)[] =>
  rules.map((item) => (item.rule && isRuleDay(item.rule, item.start, day) ? withSkipped(item.rule, day) : item.rule));

/**
 * Adding a « rien » exception to rules in `ExceptionsList`: a day of any of them can be picked, and the exception goes
 * to every rule that has that day (several cases on one day: nothing that day for any of them).
 * @param {readonly { rule: Recurrence | null | undefined, start: string }[]} rules Rules, each with its first day.
 * @param {(rules: (Recurrence | null | undefined)[]) => void} onChange Rules with the exception, in the same order.
 * @param {string} minDate First day offered.
 * @returns {ExceptionsAdd} Adding.
 */
export const rulesDayAdding = (rules: readonly { rule: Recurrence | null | undefined; start: string }[], onChange: (rules: (Recurrence | null | undefined)[]) => void, minDate: string): ExceptionsAdd => ({
  isDay: (day) => rules.some((item) => isRuleDay(item.rule, item.start, day)),
  onAdd: (day) => onChange(withSkippedOn(rules, day)),
  minDate,
});

/**
 * Adding a « rien » exception to a single rule in `ExceptionsList`: only its days can be picked, from its first day.
 * @param {Recurrence} rule Rule.
 * @param {string} start Its first day.
 * @param {(rule: Recurrence) => void} onChange Rule with the exception.
 * @returns {ExceptionsAdd} Adding.
 */
export const ruleDayAdding = (rule: Recurrence, start: string, onChange: (rule: Recurrence) => void): ExceptionsAdd => rulesDayAdding([{ rule, start }], ([next]) => next && onChange(next), start);

/** Help of adding a « rien » exception to cases. */
const CASES_ADD_DESCRIPTION = 'Un jour d’un des cas : son occurrence est supprimée, pour tous les cas qui y tombent.';

/**
 * Adding a « rien » exception to cases in `ExceptionsList`: a day of any case, given to every case that has that day
 * (each counted from its « Début », else from the first day).
 * @template T
 * @param {readonly RepetitionCase<T>[]} cases Cases.
 * @param {string} start First day (of the item, or the day the hours of a task are read from).
 * @param {(cases: RepetitionCase<T>[]) => void} onChange Cases with the exception.
 * @param {string} [minDate] First day offered. Optional. Default = `start`.
 * @returns {ExceptionsAdd} Adding.
 */
export const casesDayAdding = <T>(cases: readonly RepetitionCase<T>[], start: string, onChange: (cases: RepetitionCase<T>[]) => void, minDate = start): ExceptionsAdd => ({
  ...rulesDayAdding(
    cases.map((item) => ({ rule: item.rule, start: item.start ?? start })),
    (rules) => onChange(cases.map((item, index) => ({ ...item, rule: rules[index] ?? item.rule }))),
    minDate,
  ),
  description: CASES_ADD_DESCRIPTION,
});
