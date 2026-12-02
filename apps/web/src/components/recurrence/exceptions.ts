import { dayOfMonthOf, exceptionEnd, occurrenceDates, ruleExceptions, RULE_EXCEPTION_WORDS, withSkippedDays, type Recurrence, type RepetitionCase, type RuleException, type RuleExceptionKind } from '@ordo/shared';
import * as fmt from '../../lib/format';
import { monthOfDay, yearOfDay } from '../../lib/dates';
import type { ExceptionsAdd } from './ExceptionsList';
import type { PeriodExceptionChange } from './PeriodExceptions';

/** One exception of a repetition in words, the same in every summary: its day (to sort them) and its text. */
export interface ExceptionLine {
  /** Unique among the exceptions shown. */
  key: string;
  /** Day it starts (YYYY-MM-DD), to sort them. */
  day: string;
  /** A period: its last day (to restore it, `withoutException`). Optional. */
  to?: string | null;
  /** « Le 3 nov. 2026 : supprimée », « Fermeture du 1 au 10 août 2026 : supprimées » (`exceptionInWords`). */
  text: string;
  /**
   * Changed elsewhere, never here (an exception of its parent the item follows, an occurrence of a forecast realized by
   * an actual entry): its action opening that place (« Modifier dans la routine parente », « Ouvrir le mouvement »),
   * instead of « Rétablir » in the list, its text a link in the summary. Optional.
   */
  opens?: { label: string; onOpen: () => void };
}

/** What an exception is in words: its days, its kind, its reason. */
export interface WordedException {
  date: string;
  to?: string | null;
  kind: RuleExceptionKind;
  reason?: string | null;
}

/**
 * An exception in words, the same in every list and summary: its reason and its days (`periodInWords`), then its kind
 * in the words of every exception (`RULE_EXCEPTION_WORDS`, in the plural over a period) and what it changes:
 * « Le 8 nov. 2026 : supprimée », « Fermeture du 1 au 10 août 2026 : supprimées », « Le 4 nov. 2026 : modifiée
 * (déplacée au ven. 6 nov., à 18:00) », « Formation du 3 au 5 nov. 2026 : modifiées (autres horaires) ».
 * @param {WordedException} exception Exception.
 * @param {readonly string[]} [details] What it changes (« autres horaires », « à 18:00 »…). Optional. Default = none.
 * @returns {string} Text.
 */
export function exceptionInWords(exception: WordedException, details: readonly string[] = []): string {
  const end = exceptionEnd(exception);
  const period = periodInWords(exception.date, end);
  const kind = `${RULE_EXCEPTION_WORDS[exception.kind]}${end > exception.date ? 's' : ''}${details.length ? ` (${details.join(', ')})` : ''}`;
  return `${exception.reason ? `${exception.reason} ${period}` : fmt.capitalize(period)} : ${kind}`;
}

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

/**
 * Exceptions « supprimée » of rules (a rule, or the rules of cases), in words (`exceptionInWords`): a day or a period
 * each.
 * @param {readonly (Recurrence | null | undefined)[]} rules Rules.
 * @param {string} [prefix] Start of their keys (several groups of rules in one list). Optional. Default = « rule ».
 * @returns {(ExceptionLine & { rule: number })[]} Lines, with the index of their rule (a period: its first day).
 */
export function skippedLines(rules: readonly (Recurrence | null | undefined)[], prefix = 'rule'): (ExceptionLine & { rule: number })[] {
  return rules.flatMap((rule, index) =>
    ruleExceptions(rule)
      .filter((exception) => exception.kind === 'NONE')
      .map((exception) => ({ key: `${prefix}-${index}-${exception.date}${exception.to ? `-${exception.to}` : ''}`, day: exception.date, to: exception.to ?? null, text: exceptionInWords(exception), rule: index })),
  );
}

/**
 * What an exception « modifiée » of a rule changes, in the words of every exceptions summary: « déplacée au ven.
 * 6 nov. », « à 18:00 », « 120,00 € ».
 * @param {RuleException} change Exception.
 * @returns {string[]} Changes (none: « modifiée » alone).
 */
export const ruleChangeDetails = (change: RuleException): string[] =>
  change.kind !== 'MOVED'
    ? []
    : [
        ...(change.startDate && change.startDate !== change.date ? [`déplacée au ${fmt.weekday(change.startDate)}`] : []),
        ...(change.time ? [`à ${change.time}`] : []),
        ...(change.amount !== null && change.amount !== undefined ? [fmt.money(change.amount)] : []),
      ];

/**
 * Exceptions of a rule, in words (`exceptionInWords`): every kind, a day or a period each, with what it changes.
 * @param {Recurrence | null | undefined} rule Rule.
 * @returns {ExceptionLine[]} Lines.
 */
export const ruleExceptionLines = (rule: Recurrence | null | undefined): ExceptionLine[] =>
  ruleExceptions(rule).map((exception) => ({ key: `rule-${exception.date}${exception.to ? `-${exception.to}` : ''}`, day: exception.date, to: exception.to ?? null, text: exceptionInWords(exception, ruleChangeDetails(exception)) }));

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
export const isRuleDay = (rule: Recurrence | null | undefined, start: string, day: string): boolean => Boolean(rule) && occurrenceDates(rule!, start, day, day).length > 0;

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

/**
 * Kinds offered in the card of an exception: those of the item; with « modifiée » on a single day only (a recurring
 * invoice: another issue date), a period is not offered « modifiée », unless it is so already (shown, to be changed to
 * another kind).
 * @param {readonly RuleExceptionKind[]} kinds Kinds of the item.
 * @param {{ date: string, to?: string | null, kind: RuleExceptionKind }} exception Exception of the card.
 * @param {boolean} movedOnDayOnly « Modifiée » on a single day only.
 * @returns {readonly RuleExceptionKind[]} Kinds offered.
 */
export function cardKinds(kinds: readonly RuleExceptionKind[], exception: { date: string; to?: string | null; kind: RuleExceptionKind }, movedOnDayOnly: boolean): readonly RuleExceptionKind[] {
  if (!movedOnDayOnly || exceptionEnd(exception) === exception.date) return kinds;
  return kinds.filter((kind) => kind !== 'MOVED' || exception.kind === 'MOVED');
}

/**
 * Exception of a rule once changed in its card (`PeriodExceptions`): its period, kind or reason; « supprimée » or
 * « annulée » without what « modifiée » changes; over a period, never moved to another day.
 * @param {RuleException} exception Exception.
 * @param {PeriodExceptionChange} changes Changes.
 * @returns {RuleException} Exception.
 */
export function changedRuleException(exception: RuleException, changes: PeriodExceptionChange): RuleException {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- set again below, when it has one.
  const { to: _to, startDate, time, amount, ...rest } = { ...exception, ...changes };
  const to = 'to' in changes ? changes.to : exception.to;
  const period = Boolean(to && to > rest.date);
  return {
    ...rest,
    ...(period && { to }),
    ...(rest.kind === 'MOVED' && { ...(!period && startDate && { startDate }), ...(time && { time }), ...(amount !== null && amount !== undefined && { amount }) }),
  };
}

/**
 * Name of an occurrence cancelled with the reason of its exception, as the calendar shows it (struck through): « Cours
 * de piano · Fermeture »; its name alone otherwise.
 * @param {string} label Name of the occurrence.
 * @param {boolean} cancelled Cancelled.
 * @param {string | null | undefined} reason « Motif » of its exception.
 * @returns {string} Name.
 */
export const cancelledTitle = (label: string, cancelled: boolean, reason: string | null | undefined): string => (cancelled && reason ? `${label} · ${reason}` : label);
