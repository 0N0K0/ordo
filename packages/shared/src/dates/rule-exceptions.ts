/* eslint-disable no-restricted-syntax -- the one reader and writer of the exceptions of a rule. */
import { z } from 'zod';
import { shortTextSchema } from '../core/rules';
import { addDays } from './days';
import { dayText } from './format';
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
 * An exception, by the day of the rule it is (`date`), with its kind, its reason (« Fermeture ») and, « modifiée », what
 * it changes; it may cover a period instead (`to`: every occurrence from `date` to `to`, both included: holidays), of
 * any kind, never moved to another day (`startDate`: an occurrence « modifiée » of a day only).
 */
export const ruleExceptionSchema = z.object({
  date: daySchema(),
  /** Over a period: its last day, included (none: that day only). */
  to: daySchema().nullish(),
  kind: z.enum(RULE_EXCEPTION_KINDS),
  /** « Motif »: why (« Fermeture », « Congés »), shown with it; none: no reason. */
  reason: shortTextSchema.nullish(),
  /** « Modifiée » of a day: day it takes place instead (none: its own). */
  startDate: daySchema().nullish(),
  /** « Modifiée »: time it takes place instead, HH:MM (none: that of its item). */
  time: timeOfDaySchema.nullish(),
  /** « Modifiée »: amount instead (a forecast; none: that of its item). */
  amount: z.number().finite().nullish(),
  /** « Modifiée »: month a deferred debit card debits it instead, YYYY-MM (a forecast on a card; none: that its forecast gives). */
  debitMonth: z.string().regex(/^\d{4}-\d{2}$/, 'Mois invalide.').nullish(),
});
export type RuleException = z.infer<typeof ruleExceptionSchema>;

/** Refusal of a period, or an occurrence « supprimée » or « annulée », moved to another day. */
export const MOVED_DAY_ONLY = 'Seule une occurrence modifiée d’un jour se déplace à un autre jour.';

/**
 * Refusal of an exception on a day that already has one (one exception per day): « Le 5 août 2026 a déjà une exception :
 * changez-la ou choisissez d’autres jours. ».
 * @param {string} day First day both cover.
 * @returns {string} Message.
 */
export const exceptionTakenRefusal = (day: string): string => `Le ${dayText(day)} a déjà une exception : changez-la ou choisissez d’autres jours.`;

/** An exception as the merge of inherited and own ones reads it: its day, or its period. */
export type DatedException = { date: string; to?: string | null };

/**
 * Key of an exception among those of an item: its day, or its period (a period of one day is that day). The one key
 * telling an exception of an item from another (its own ones from those it inherits).
 * @param {DatedException} exception Exception.
 * @returns {string} Key.
 */
export const exceptionKey = (exception: DatedException): string => (exception.to && exception.to > exception.date ? `${exception.date}/${exception.to}` : exception.date);

/**
 * Last day an exception covers: that of its period, else its day.
 * @param {DatedException} exception Exception.
 * @returns {string} Day, included.
 */
export const exceptionEnd = (exception: DatedException): string => (exception.to && exception.to > exception.date ? exception.to : exception.date);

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


/** What the reader needs of a rule: the exceptions it is read with. */
interface WithExceptions {
  exceptions?: readonly RuleException[] | null;
}

/**
 * Exceptions in their order, one per day (or period): a « rien » wins, else the first one.
 * @param {readonly RuleException[]} stored Exceptions as stored.
 * @returns {RuleException[]} Exceptions, one per day, in order of their day.
 */
export function normalizedExceptions(stored: readonly RuleException[]): RuleException[] {
  const byDay = new Map<string, RuleException>();
  for (const entry of stored) {
    // A period apart from an exception of the day it starts on; a period of one day or less is that day.
    const period = Boolean(entry.to && entry.to > entry.date);
    const key = exceptionKey(entry);
    const known = byDay.get(key);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out: no period.
    const { to, ...day } = entry;
    // An exception already in its shape stays the same object (a list edited keeps its cards).
    if (!known || (entry.kind === 'NONE' && known.kind !== 'NONE')) byDay.set(key, period || !('to' in entry) ? entry : day);
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date) || (a.to ?? a.date).localeCompare(b.to ?? b.date));
}

/**
 * Refuses too many exceptions: `MAX_RULE_EXCEPTIONS` in all, and `MAX_RULE_CHANGES` « annulée » or « modifiée »
 * counted apart (« 5000 exceptions au plus. », « 500 occurrences modifiées au plus. »).
 * @param {readonly RuleException[]} entries Exceptions.
 * @param {z.RefinementCtx} context Refinement.
 * @param {(string | number)[]} path Field of the refusal.
 * @returns {void}
 */
export function refineExceptionLimits(entries: readonly RuleException[], context: z.RefinementCtx, path: (string | number)[]): void {
  for (const message of exceptionLimitErrors(entries)) context.addIssue({ code: 'custom', path, message });
}

/**
 * What the limits of the exceptions refuse (`MAX_RULE_EXCEPTIONS` in all, `MAX_RULE_CHANGES` « annulée » or
 * « modifiée » counted apart): « 500 occurrences modifiées au plus. », « 5000 exceptions au plus. ».
 * @param {readonly RuleException[]} entries Exceptions.
 * @returns {string[]} Messages (none: within the limits).
 */
export function exceptionLimitErrors(entries: readonly RuleException[]): string[] {
  const changes = entries.filter((entry) => entry.kind !== 'NONE').length;
  return [
    ...(changes > MAX_RULE_CHANGES ? [`${MAX_RULE_CHANGES} occurrences modifiées au plus.`] : []),
    ...(entries.length - changes > MAX_RULE_EXCEPTIONS ? [`${MAX_RULE_EXCEPTIONS} exceptions au plus.`] : []),
  ];
}

/**
 * Whether two exceptions share a day (their days or periods overlap).
 * @param {DatedException} a Exception.
 * @param {DatedException} b Other one.
 * @returns {boolean} They overlap.
 */
const overlapping = (a: DatedException, b: DatedException): boolean => a.date <= exceptionEnd(b) && b.date <= exceptionEnd(a);

/**
 * First exception sharing a day with one before it (one exception per day: a day, or a period, never on the days of
 * another), with its refusal on the first day both cover (`exceptionTakenRefusal`): checked on save and shown in the
 * list of exceptions under it.
 * @param {readonly DatedException[]} exceptions Exceptions, in the order they are given.
 * @returns {{ index: number, message: string } | null} Exception refused and its refusal, none.
 */
export function exceptionOverlapError(exceptions: readonly DatedException[]): { index: number; message: string } | null {
  for (const [index, exception] of exceptions.entries()) {
    const taken = exceptions.slice(0, index).filter((other) => overlapping(other, exception));
    // The first day shared with one of them.
    if (taken.length) return { index, message: exceptionTakenRefusal(taken.map((other) => (other.date > exception.date ? other.date : exception.date)).sort()[0]) };
  }
  return null;
}

/**
 * Refuses exceptions out of their one shape: a period ending before it starts (« La fin doit suivre le début. »), one
 * moved to another day over a period or without being « modifiée » (`MOVED_DAY_ONLY`), one on a day that already has
 * one (`exceptionTakenRefusal`, under the day of the second one).
 * @param {readonly (DatedException & { kind: string, startDate?: string | null })[]} entries Exceptions.
 * @param {z.RefinementCtx} context Refinement.
 * @returns {void}
 */
export function refineExceptionShapes(entries: readonly (DatedException & { kind: string; startDate?: string | null })[], context: z.RefinementCtx): void {
  entries.forEach((entry, index) => {
    if (entry.to && entry.to < entry.date) context.addIssue({ code: 'custom', path: [index, 'to'], message: 'La fin doit suivre le début.' });
    if (entry.startDate && (entry.kind !== 'MOVED' || exceptionEnd(entry) > entry.date)) context.addIssue({ code: 'custom', path: [index, 'startDate'], message: MOVED_DAY_ONLY });
  });
  const taken = exceptionOverlapError(entries);
  if (taken) context.addIssue({ code: 'custom', path: [taken.index, 'date'], message: taken.message });
}

/**
 * Exceptions of an item, kept with it next to its rule (an alarm, a forecast, a recurring invoice: their own
 * `exceptions`), never in the rule: the one shape they are stored and sent in (`refineExceptionShapes`).
 */
export const itemExceptionsSchema = z
  .array(ruleExceptionSchema)
  .max(MAX_RULE_EXCEPTIONS + MAX_RULE_CHANGES)
  .superRefine((entries, context) => {
    refineExceptionLimits(entries, context, []);
    refineExceptionShapes(entries, context);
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
    // Never moved to another day over a period.
    return parsed.success && !(parsed.data.startDate && exceptionEnd(parsed.data) > parsed.data.date) ? [parsed.data] : [];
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
  if (!stored.length) return [];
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
  if (!stored.length) return new Set();
  const known = skippedCache.get(stored);
  if (known) return known;
  const own = new Set(ruleExceptions(rule).filter((exception) => !exception.to && exception.kind !== 'NONE').map((exception) => exception.date));
  const days = new Set(exceptionsOfKind(rule, 'NONE').flatMap((exception) => (exception.to ? exceptionDays(exception).filter((day) => !own.has(day)) : [exception.date])));
  skippedCache.set(stored, days);
  return days;
}

/** Days not taking place read once per list. */
const notTakingPlaceCache = new WeakMap<object, ReadonlySet<string>>();

/**
 * Whether an exception keeps its occurrence shown on the day of its rule while it does not take place there on its
 * own: « annulée », or merged into another occurrence (`merged`, a routine: it goes into that one).
 * @param {RuleException & { merged?: boolean }} exception Exception.
 * @returns {boolean} Not taking place on its own.
 */
const takesNoPlace = (exception: RuleException & { merged?: boolean }): boolean => exception.kind === 'CANCELLED' || (exception.kind === 'MOVED' && exception.merged === true);

/**
 * Days of a rule whose occurrence does not take place on its own: « annulée » (shown, struck through; every day of a
 * period), or merged into another occurrence (`merged`): neither takes one of its number of times, the series goes on
 * as much.
 * @param {WithExceptions | null | undefined} rule Rule.
 * @returns {ReadonlySet<string>} Days.
 */
export function notTakingPlaceDays(rule: WithExceptions | null | undefined): ReadonlySet<string> {
  const stored = rule?.exceptions ?? [];
  if (!stored.length) return new Set();
  const known = notTakingPlaceCache.get(stored);
  if (known) return known;
  const days = new Set(ruleExceptions(rule).filter(takesNoPlace).flatMap(exceptionDays));
  notTakingPlaceCache.set(stored, days);
  return days;
}

/**
 * Exceptions stored (JSON) as the merge of inherited and own ones reads them, unread otherwise: those with a day (each
 * is read later by the reader of its domain, an unreadable one left out there).
 * @param {unknown} value JSON value.
 * @returns {DatedException[]} Exceptions.
 */
export const datedExceptions = (value: unknown): DatedException[] =>
  Array.isArray(value) ? value.filter((entry): entry is DatedException => Boolean(entry) && typeof entry === 'object' && typeof (entry as { date?: unknown }).date === 'string') : [];


/**
 * Inherited exception without the days an item's own ones cover: none left, the same, or its period cut around them
 * (each piece a period, or a day when one day long).
 * @template T
 * @param {T} exception Inherited exception.
 * @param {readonly DatedException[]} own Own exceptions, by their first day.
 * @returns {T[]} What is left of it.
 */
function uncoveredPieces<T extends DatedException>(exception: T, own: readonly DatedException[]): T[] {
  const end = exceptionEnd(exception);
  const overlapping = own.filter((item) => item.date <= end && exceptionEnd(item) >= exception.date);
  if (!overlapping.length) return [exception];
  const pieces: T[] = [];
  /**
   * Piece of the inherited exception from one day to another.
   * @param {string} from First day.
   * @param {string} to Last day.
   * @returns {T} Piece.
   */
  const piece = (from: string, to: string): T => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out: a piece of one day is that day.
    const { to: _period, ...day } = exception;
    return (to > from ? { ...exception, date: from, to } : { ...day, date: from }) as T;
  };
  let cursor = exception.date;
  for (const item of overlapping) {
    if (item.date > cursor) pieces.push(piece(cursor, addDays(item.date, -1)));
    const after = addDays(exceptionEnd(item), 1);
    if (after > cursor) cursor = after;
  }
  if (cursor <= end) pieces.push(piece(cursor, end));
  return pieces;
}

/**
 * Whether an exception of a parent binds the items inheriting it: it takes the occurrence away from its day
 * (« supprimée », « annulée », « modifiée » to another day). One changing only its time, its amount or its hours
 * (« modifiée » on its own day) gives way on that day to one of the item's own.
 * @param {DatedException & { kind?: string, startDate?: string | null }} exception Exception.
 * @returns {boolean} Binding.
 */
export const bindsHeirs = (exception: DatedException & { kind?: string; startDate?: string | null }): boolean =>
  exception.kind !== 'MOVED' || Boolean(exception.startDate && exception.startDate !== exception.date);

/**
 * Order of exceptions: by their day, then their last day (every list of exceptions of an item or a schedule).
 * @param {DatedException} a Exception.
 * @param {DatedException} b Other one.
 * @returns {number} Order.
 */
export const byExceptionDays = (a: DatedException, b: DatedException): number => a.date.localeCompare(b.date) || exceptionEnd(a).localeCompare(exceptionEnd(b));

/**
 * Exceptions of an item that inherits those of its parent and has its own: the parent's (those it goes by, up the
 * chain) plus its own. On a day both have one, the parent's wins when it binds it (`bindsHeirs`: « supprimée »,
 * « annulée », moved to another day; a period of its own cut around it): the item never changes those; one of the
 * parent's changing only the time of its day gives way to the item's own that day. The one merge of inherited and own
 * exceptions (routines that inherit their exceptions, the « Horaires » of a sub-task).
 * @template T
 * @param {readonly T[]} inherited Exceptions inherited.
 * @param {readonly T[]} own Its own exceptions.
 * @returns {T[]} Exceptions it goes by, in order of their day (the inherited list itself without own ones).
 */
export function withOwnExceptions<T extends DatedException>(inherited: readonly T[], own: readonly T[]): T[] {
  if (!own.length) return inherited as T[];
  const binding = inherited.filter(bindsHeirs).sort(byExceptionDays);
  const mine = own.flatMap((exception) => uncoveredPieces(exception, binding)).sort(byExceptionDays);
  const yielding = inherited.filter((exception) => !bindsHeirs(exception)).flatMap((exception) => uncoveredPieces(exception, mine));
  return [...binding, ...mine, ...yielding].sort(byExceptionDays);
}

/**
 * Value as JSON with its keys in order, a value left out the same as none (`null`): two exceptions with the same
 * values compare equal whatever order their keys were written in.
 * @param {unknown} value Value.
 * @returns {string} Text.
 */
const orderedJson = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).filter(([, entry]) => entry !== undefined && entry !== null).sort(([a], [b]) => a.localeCompare(b))) : item,
  );


/**
 * Whether an exception an item goes by is one of its own, or a piece of one (cut around a day of its parent): one of
 * its own with the same values covers it. Those it goes by that are not are its parent's.
 * @param {readonly DatedException[]} own Its own exceptions.
 * @param {DatedException} exception Exception it goes by.
 * @returns {boolean} Its own.
 */
export const isOwnException = (own: readonly DatedException[], exception: DatedException): boolean =>
  own.some((item) => item.date <= exception.date && exceptionEnd(exception) <= exceptionEnd(item) && orderedJson({ ...item, date: null, to: null }) === orderedJson({ ...exception, date: null, to: null }));

/**
 * Own exceptions of a sub-item for a field combined with its parent's (the exceptions of a routine, those of the
 * « Horaires » of a task), set against those it would inherit, day by day: inherited, an own one identical to its
 * parent's on the same day (same day or period, same values) is left out when what it goes by stays the same (another
 * exception of its parent overlapping it would show otherwise); not inherited, own exceptions all identical to its
 * parent's (none extra, none missing) make the field inherited, without own ones. An exception keeping the rows of a
 * merge (`mergedRows`, `previous`) stays its own.
 * @template T
 * @param {boolean} inherits The field is inherited.
 * @param {readonly T[]} inherited Exceptions it would inherit (its parent's, as they go).
 * @param {readonly T[]} own Its own exceptions.
 * @returns {{ inherit: boolean, own: T[] | null }} Whether to make the field inherited, and its own exceptions when they change (null: unchanged).
 */
export function settledOwnExceptions<T extends DatedException>(inherits: boolean, inherited: readonly T[], own: readonly T[]): { inherit: boolean; own: T[] | null } {
  const identical = (exception: T) => inherited.some((item) => orderedJson(item) === orderedJson(exception));
  // An exception keeping the rows of a merge (to give them back) stays its own.
  const holdsRows = (exception: T) => 'mergedRows' in exception || 'previous' in exception;
  if (inherits) {
    // Left out only when what it goes by stays the same (another exception of its parent overlapping it would show).
    const shown = (list: readonly T[]) => orderedJson(withOwnExceptions(inherited, list));
    let kept = [...own];
    for (const exception of own) {
      if (!identical(exception) || holdsRows(exception)) continue;
      const without = kept.filter((item) => item !== exception);
      if (shown(without) === shown(kept)) kept = without;
    }
    return { inherit: false, own: kept.length === own.length ? null : kept };
  }
  // The same exceptions, each as many times (none extra, none missing).
  const sorted = (list: readonly T[]) => list.map((item) => orderedJson(item)).sort();
  const same = !own.some(holdsRows) && orderedJson(sorted(own)) === orderedJson(sorted(inherited));
  return same ? { inherit: true, own: own.length ? [] : null } : { inherit: false, own: null };
}

/**
 * Own exceptions of an item that inherits those of its parent, on the days the binding ones of its parent leave free
 * (`bindsHeirs`: a period of its own cut around them), those equal to one of its parent left out: what a change of its whole rhythm keeps of its own ones
 * (« cette occurrence et les suivantes », « toutes »), never touching those of its parent.
 * @template T
 * @param {readonly T[]} inherited Exceptions of its parent.
 * @param {readonly T[]} own Exceptions it would have.
 * @returns {T[]} Its own exceptions.
 */
export function ownExceptionsBeside<T extends DatedException>(inherited: readonly T[], own: readonly T[]): T[] {
  const binding = inherited.filter(bindsHeirs).sort(byExceptionDays);
  return own.filter((exception) => !inherited.some((item) => orderedJson(item) === orderedJson(exception))).flatMap((exception) => uncoveredPieces(exception, binding));
}

/**
 * Whether an exception of a parent binding its heirs (`bindsHeirs`) covers a day: the occurrence of that day of an
 * heir follows it, only the parent changes it.
 * @param {readonly DatedException[]} inherited Exceptions of the parent.
 * @param {string} day Day of the rule.
 * @returns {boolean} Bound.
 */
export const boundByParent = (inherited: readonly DatedException[], day: string): boolean => inherited.some((item) => bindsHeirs(item) && item.date <= day && day <= exceptionEnd(item));

/**
 * Whether exceptions given as its own by an item inheriting those of its parent put a new one (not among those it had,
 * `known`) on a day an exception of its parent binds (`boundByParent`): refused, only its parent changes those days.
 * @param {readonly DatedException[]} inherited Exceptions of its parent.
 * @param {readonly DatedException[]} known Its own exceptions before.
 * @param {readonly (DatedException & { kind?: string })[]} given Its own exceptions given.
 * @returns {boolean} One put on a bound day.
 */
export function newOnBoundDays(inherited: readonly DatedException[], known: readonly DatedException[], given: readonly DatedException[]): boolean {
  const had = new Set(known.map(exceptionKey));
  return given.some((exception) => !had.has(exceptionKey(exception)) && inherited.some((item) => bindsHeirs(item) && overlapping(item, exception)));
}

/**
 * Whether one of some exceptions covers all the days of an exception (its day, or its period).
 * @param {readonly DatedException[]} list Exceptions.
 * @param {DatedException} exception Exception.
 * @returns {boolean} Covered.
 */
export const coveredBy = (list: readonly DatedException[], exception: DatedException): boolean =>
  list.some((item) => item.date <= exception.date && exceptionEnd(exception) <= exceptionEnd(item));

/**
 * Refusal of a change an item inheriting the exceptions of its parent makes to one of them: « Cette occurrence suit une
 * exception de la routine parente « Rituel du coucher » : changez-la depuis la routine parente. ».
 * @param {'routine' | 'tâche'} item What the parent is.
 * @param {string} label Its label.
 * @returns {string} Message.
 */
export const inheritedExceptionRefusal = (item: 'routine' | 'tâche', label: string): string =>
  `Cette occurrence suit une exception de la ${item} parente « ${label} » : changez-la depuis la ${item} parente.`;

/**
 * Own exceptions of an item that inherits those of its parent (`inherited`), once those it goes by are `after` (a write
 * reads and changes those it goes by): its own ones kept as long as what shows of them is unchanged (a period of its
 * own cut around a day of its parent stays whole), each one added or changed its own (one changing only the time of a
 * day of its parent replaces it that day; one of its own removed there gives it back). None (null) when the change
 * touches an exception of its parent that binds it (`bindsHeirs`: removed, changed, or one written on its days), or
 * removes one of its parent changing only the hours of a day without one of its own there: only its parent changes
 * them.
 * @template T
 * @param {readonly T[]} inherited Exceptions of its parent (as its parent goes by them).
 * @param {readonly T[]} after Exceptions it goes by once changed.
 * @param {readonly T[]} [own] Its own exceptions before the change. Optional. Default = none.
 * @returns {T[] | null} Its own exceptions; null: an exception of its parent touched.
 */
export function ownExceptionsAfter<T extends DatedException>(inherited: readonly T[], after: readonly T[], own: readonly T[] = []): T[] | null {
  const now = new Map(after.map((exception) => [exceptionKey(exception), exception]));
  const same = (a: DatedException | undefined, b: DatedException) => a !== undefined && orderedJson(a) === orderedJson(b);
  const shownAsIs = (exception: DatedException) => same(now.get(exceptionKey(exception)), exception);
  const binding = inherited.filter(bindsHeirs).sort(byExceptionDays);
  const yielding = inherited.filter((exception) => !bindsHeirs(exception));
  if (!binding.every(shownAsIs)) return null;
  // Its own ones whose pieces shown are all still there, unchanged.
  const kept = own.filter((exception) => uncoveredPieces(exception, binding).every(shownAsIs));
  const keptPieces = kept.flatMap((exception) => uncoveredPieces(exception, binding));
  const shown = new Set([...binding, ...keptPieces].map(exceptionKey));
  const added = after.filter((exception) => !shown.has(exceptionKey(exception)) && !yielding.some((item) => same(item, exception)));
  if (added.some((exception) => binding.some((item) => overlapping(item, exception)))) return null;
  const mine = [...keptPieces, ...added];
  // One changing only the hours of a day of its parent: shown, replaced by one of its own, or back once its own there
  // is removed.
  const covered = (item: T) => mine.some((exception) => overlapping(exception, item)) || own.some((exception) => overlapping(exception, item));
  if (!yielding.every((item) => shownAsIs(item) || covered(item))) return null;
  return [...kept, ...added].sort(byExceptionDays);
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
 * Exception of a rule as it applies on a day: that of the day, or that of a period covering it read as that day's
 * (`to` left out): what a change of that occurrence alone starts from (`withException` stands it apart from its period).
 * @param {WithExceptions | null | undefined} rule Rule.
 * @param {string} day Day of the rule.
 * @returns {RuleException | undefined} Exception.
 */
export function dayExceptionOn(rule: WithExceptions | null | undefined, day: string): RuleException | undefined {
  const found = exceptionOn(rule, day);
  if (!found?.to) return found;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out: that day alone.
  const { to, ...alone } = found;
  return { ...alone, date: day };
}

/**
 * Amount an occurrence « modifiée » of a rule takes instead of that of its item (a forecast), its own or that of a
 * period covering it; none: that of its item.
 * @param {WithExceptions | null | undefined} rule Rule.
 * @param {string} day Day of the rule.
 * @returns {number | null} Amount.
 */
export function changedAmountOn(rule: WithExceptions | null | undefined, day: string): number | null {
  const found = exceptionOn(rule, day);
  return found?.kind === 'MOVED' && found.amount !== null && found.amount !== undefined ? found.amount : null;
}

/**
 * « Rien » exceptions on some days.
 * @param {readonly string[]} days Days.
 * @returns {RuleException[]} Exceptions.
 */
export const skippedExceptions = (days: readonly string[]): RuleException[] => days.map((date) => ({ date, kind: 'NONE' }));

/**
 * Rule with its exceptions replaced (in order of their day): how every exception is written.
 * @param {T} rule Rule.
 * @param {readonly RuleException[]} exceptions Exceptions.
 * @returns {T} Rule.
 */
export function withExceptions<T extends WithExceptions>(rule: T, exceptions: readonly RuleException[]): T {
  return { ...rule, exceptions: normalizedExceptions(exceptions) };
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
 * Exceptions with a day of a period standing apart: the period covering it cut into what is before, that day alone
 * (with the period's kind, reason and change) and what is after; the others as they are. What a change of one
 * occurrence within a period (from the calendar, « Ma journée ») starts from: one exception per day, that day's own.
 * @template T
 * @param {readonly T[]} exceptions Exceptions.
 * @param {string} day Day.
 * @param {(piece: T, period: T) => T} [piece] Each piece once cut, from its period (a schedule's cases keep counting from
 * the period's first day). Optional. Default = as cut.
 * @returns {T[]} Exceptions, in the same order (a period cut: its pieces in its place).
 */
export function withDayApart<T extends DatedException>(exceptions: readonly T[], day: string, piece: (piece: T, period: T) => T = (item) => item): T[] {
  return exceptions.flatMap((exception) => {
    if (!(exception.to && exception.to > exception.date && exception.date <= day && day <= exception.to)) return [exception];
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out: that day alone.
    const { to, ...alone } = exception;
    return [...uncoveredPieces(exception, [{ date: day }]), { ...alone, date: day } as T].sort(byExceptionDays).map((item) => (item.date === exception.date ? item : piece(item, exception)));
  });
}

/**
 * Exceptions of an item cut at a day (its series split there, « Celle-ci et les suivantes »): `before`, those of the days
 * before it, a period reaching it ending the day before (a period of one day left: that day, `to` null); `after`,
 * those from it, a period reaching it from before starting on it (one day left: that day, `to` null).
 * @template T
 * @param {readonly T[]} exceptions Exceptions.
 * @param {string} day First day of the part after.
 * @returns {{ before: T[], after: T[] }} The two parts, in the same order.
 */
export function exceptionsCutAt<T extends DatedException>(exceptions: readonly T[], day: string): { before: T[]; after: T[] } {
  const last = addDays(day, -1);
  const before: T[] = [];
  const after: T[] = [];
  for (const exception of exceptions) {
    if (exception.date >= day) after.push(exception);
    else if (!exception.to || exception.to < day) before.push(exception);
    else {
      before.push({ ...exception, to: last > exception.date ? last : null });
      after.push({ ...exception, date: day, to: exception.to > day ? exception.to : null });
    }
  }
  return { before, after };
}

/**
 * Exceptions read day by day: each period of occurrences « annulées » or « modifiées » as one exception per day (its
 * kind, reason and change, without `to`); days and periods « supprimées » as they are. What reads the occurrence of
 * a day among those changed alone (a routine's exceptions).
 * @template T
 * @param {readonly T[]} exceptions Exceptions.
 * @returns {T[]} Exceptions, in order of their day.
 */
export function perDayExceptions<T extends DatedException & { kind: string }>(exceptions: readonly T[]): T[] {
  if (!exceptions.some((exception) => exception.kind !== 'NONE' && exceptionEnd(exception) > exception.date)) return [...exceptions];
  return exceptions
    .flatMap((exception) => {
      if (exception.kind === 'NONE' || exceptionEnd(exception) === exception.date) return [exception];
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out: one per day.
      const { to, ...alone } = exception;
      return exceptionDays(exception as unknown as RuleException).map((date) => ({ ...alone, date }) as T);
    })
    .sort(byExceptionDays);
}

/**
 * Rule with an exception set on its day, or its period, replacing the one there; a day within a period of another one
 * stands apart from it first (`withDayApart`), the rest of the period kept.
 * @param {T} rule Rule.
 * @param {RuleException} exception Exception.
 * @returns {T} Rule.
 */
export const withException = <T extends WithExceptions>(rule: T, exception: RuleException): T => {
  const others = exception.to && exception.to > exception.date ? ruleExceptions(rule) : withDayApart(ruleExceptions(rule), exception.date);
  return withExceptions(rule, [...others.filter((other) => !isExceptionOf(other, exception.date, exception.to ?? null)), exception]);
};

/**
 * Rule with « supprimée » on some days, replacing what those days had (a day of a period of another kind stands apart
 * from it; one within a period « supprimée » already is).
 * @param {T} rule Rule.
 * @param {readonly string[]} days Days.
 * @returns {T} Rule.
 */
export const withSkippedDays = <T extends WithExceptions>(rule: T, days: readonly string[]): T => {
  const added = days.filter((day) => !(exceptionOn(rule, day)?.kind === 'NONE' && exceptionOn(rule, day)?.to));
  const set = new Set(added);
  const apart = added.reduce<RuleException[]>((list, day) => withDayApart(list, day), [...ruleExceptions(rule)]);
  return withExceptions(rule, [...apart.filter((other) => Boolean(other.to) || !set.has(other.date)), ...skippedExceptions(added)]);
};

/**
 * Rule without its exception on a day, or without a period (its occurrences back as the rule gives them); a day within
 * a period stands apart from it first (`withDayApart`), the rest of the period kept.
 * @param {T} rule Rule.
 * @param {string} day Day (a period: its first day).
 * @param {string | null} [to] Last day of the period removed. Optional. Default = none: the exception of the day.
 * @returns {T} Rule.
 */
export const withoutException = <T extends WithExceptions>(rule: T, day: string, to: string | null = null): T =>
  withExceptions(rule, (to ? ruleExceptions(rule) : withDayApart(ruleExceptions(rule), day)).filter((other) => !isExceptionOf(other, day, to)));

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

/**
 * Stored list with the exceptions left out by a settlement (`settledOwnExceptions`) removed, the others as stored
 * (an entry unreadable, without a day, kept).
 * @param {unknown} stored List as stored.
 * @param {readonly object[]} read Its exceptions read (the same objects).
 * @param {readonly object[]} kept Those kept.
 * @returns {unknown[]} List to store.
 */
export function keptEntries(stored: unknown, read: readonly object[], kept: readonly object[]): unknown[] {
  const removed = new Set(read.filter((entry) => !kept.includes(entry)));
  return (Array.isArray(stored) ? stored : []).filter((entry) => !removed.has(entry));
}
