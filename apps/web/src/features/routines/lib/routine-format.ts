import {
  byPosition,
  childrenByParent,
  spanText,
  momentSpan,
  DAILY_RECURRENCE,
  mapById,
  moveKey,
  pathOf,
  type Recurrence,
  recurrenceSchema,
  type RoutineCase,
  readSlotCondition,
  type RoutineException,
  type RoutineMoveTimes,
  type RuleException,
  exceptionDay,
  occurrenceChanges,
  changesByDay,
  writtenFromList,
  withExceptions,
  type RoutineSlot,
  type SlotCondition,
  routineSchedule,
  routineLateAt,
  routineStateAt,
  stateLateFrom,
  windowText,
  momentWeekdaysOffered,
  rangeDayLabel,
  readOpens,
  type RoutineOpens,
  type RoutineState,
  marksInherited,
  exceptionKey,
  isOwnException,
  boundByParent,
  withOwnExceptions,
  possibleSlots,
  type MomentHours,
} from '@ordo/shared';
import { describeRecurrence } from '../../../components/recurrence/describe-recurrence';
import { describeSlotCondition } from '../../calendar/lib/slot-condition-text';
import { exceptionInWords, inheritedExceptionLine, skippedLines, type ExceptionLine } from '../../../components/recurrence/exceptions';

import { treeOptions, type TreeOption } from '../../../components/tree/tree-select';
import type { Routine, RoutineOccurrence } from '../api';
import { routineRow } from './routine-inheritance';
import type { TaskContext } from '../../tasks/hooks/use-task-context';
import { inProjectTree } from '../../tasks/lib/task-links';
import * as fmt from '../../../lib/format';
import { parisParts } from '../../../lib/dates';
import type { RoutineDayEntry, RoutineDayRoutine, RoutineDoneAt, RoutineTickOccurrence } from '@ordo/shared';

/** Rule of a new routine: every day (`DAILY_RECURRENCE`, also that of a task turned into a routine). */
export const DAILY: Recurrence = DAILY_RECURRENCE;

/**
 * Stored rule of a routine, or null when invalid.
 * @param {Routine} routine Routine.
 * @returns {Recurrence | null} Rule.
 */
export function ruleOf(routine: Pick<Routine, 'recurrence'>): Recurrence | null {
  const parsed = recurrenceSchema.safeParse(routine.recurrence);
  return parsed.success ? parsed.data : null;
}

/**
 * Whether a routine has times of its own to show and change (« À partir de », « Avant »): a single rule with one
 * moment at most, neither cases nor a condition on schedules.
 * @param {Routine} routine Routine.
 * @returns {boolean} Times of its own.
 */
export const hasOwnTimes = (routine: Routine): boolean => !routine.slotCondition && !(routine.cases as unknown[] | null)?.length && ((routine.moments as unknown[] | null) ?? []).length <= 1;

/**
 * Whether no moment of a routine has hours of its own (« N’importe quand »: those of its rule and of its cases, as it
 * goes by them, `routineRow`; `momentSpan` none): its times of a day then come from its condition on calendar schedules
 * only.
 * @param {Routine} routine Routine.
 * @returns {boolean} Without hours.
 */
export function momentsWithoutHours(routine: Routine): boolean {
  const row = routineRow(routine);
  const moments = (row.moments as MomentHours[] | null) ?? [];
  const cases = (row.cases as { slots?: MomentHours[] }[] | null) ?? [];
  return [...moments, ...cases.flatMap((item) => item.slots ?? [])].every((moment) => momentSpan(moment) === null);
}

/** Rows of one moment of a routine (`momentRow`): their times are those of that moment. */
const momentRows = new WeakSet<Routine>();

/**
 * A routine as one of its moments shows it (the block of that moment in the agenda): its times are those of the moment.
 * @param {Routine} routine Routine.
 * @param {{ fromTime: string | null, dueTime: string | null }} hours Hours of the moment, as shown.
 * @returns {Routine} Row.
 */
export function momentRow(routine: Routine, { fromTime, dueTime }: { fromTime: string | null; dueTime: string | null }): Routine {
  const row = { ...routine, fromTime, dueTime };
  momentRows.add(row);
  return row;
}

/**
 * « À partir de » or « Avant » of a routine in words: its time; without times of its own, why (« Selon les créneaux »,
 * « Selon les cas », « Plusieurs moments »); the row of one moment (`momentRow`), that moment's.
 * @param {Routine} routine Routine.
 * @param {'fromTime' | 'dueTime'} field Time.
 * @returns {string} Text.
 */
export function timeOfDayText(routine: Routine, field: 'fromTime' | 'dueTime'): string {
  if (momentRows.has(routine) || hasOwnTimes(routine)) return routine[field] ?? '';
  return routine.slotCondition ? 'Selon les créneaux' : (routine.cases as unknown[] | null)?.length ? 'Selon les cas' : 'Plusieurs moments';
}

/**
 * Whether the current occurrence of a routine is ticked; never a routine that has sub-routines (a group, never ticked:
 * its ticks of before, kept, are not read).
 * @param {Routine} routine Routine.
 * @returns {boolean} Done.
 */
export const isDone = (routine: Routine) => routine.done && !routine.hasSubRoutines;

/**
 * When a time of the day of a routine was done, in words: « faite le 5 nov. à 08:12 ».
 * @param {string} doneAt Instant (ISO).
 * @returns {string} Text.
 */
export const doneAtText = (doneAt: string): string => `faite le ${fmt.dayShort(doneAt)} à ${fmt.time(doneAt)}`;

/**
 * Day and time a time of the day was done at, in Paris: what « Faite le » shows to change it.
 * @param {string} doneAt Instant (ISO).
 * @returns {RoutineDoneAt} Day and time.
 */
export const doneAtParts = (doneAt: string): RoutineDoneAt => {
  const { date, time } = parisParts(doneAt);
  return { day: date, time };
};

/**
 * State of a routine now (`routineStateAt`): late once the last window of its current occurrence has ended (a night
 * due Monday: from Tuesday 06:00), « à faire » while its current occurrence is due, even when its slots or its
 * assignees do not allow it at this instant (« Faisable maintenant » tells that). A routine that has sub-routines (a
 * group) is never to do itself, nor late: « à venir » (its progress is read from its sub-routines). One whose current
 * occurrence has no time of the day it must do (`stateLateFrom`: its moments all optional) is never late: « à faire »
 * until one is ticked.
 * @param {Routine} routine Routine.
 * @param {Date} [now] Now. Optional. Default = now.
 * @returns {RoutineState} State.
 */
export const currentRoutineState = (routine: Routine, now = new Date()): RoutineState => {
  if (routine.hasSubRoutines) return 'upcoming';
  return routineStateAt(routine.currentDate, stateLateFrom(routine.currentLateFrom, routine.slots), isDone(routine), now);
};

/**
 * Routines with a time of the day still to do among those a day lists (`routineDayEntries`, « Ma journée »): not done,
 * its occurrence not cancelled; today, the routines of the day of the home page (« Routines du jour »), whatever the
 * state of their current occurrence (one done whose next occurrence is already open is there).
 * @param {readonly RoutineDayEntry[]} entries Times of the day of the day.
 * @returns {Map<string, RoutineDayEntry<R, O>['occurrence']>} Their routines' ids, each with the occurrence it has one to do in (its current one when it
 * has one there, else the first listed: the next one already open).
 */
export function routinesToDo<R extends RoutineDayRoutine, O extends RoutineTickOccurrence>(entries: readonly RoutineDayEntry<R, O>[]): Map<string, RoutineDayEntry<R, O>['occurrence']> {
  const toDo = new Map<string, RoutineDayEntry<R, O>['occurrence']>();
  for (const { routine, occurrence, slot } of entries) {
    if (slot.doneAt || occurrence.cancelled) continue;
    if (!toDo.has(routine.id) || occurrence.date === routine.currentDate) toDo.set(routine.id, occurrence);
  }
  return toDo;
}

/**
 * A routine as one of its occurrences shows it, when it is not its current one (the next one already open, its current
 * one done: « Routines du jour »): its buttons tick that occurrence, its hours and its schedule are those of its times
 * of the day, as « Ma journée » shows them.
 * @param {Routine} routine Routine.
 * @param {{ date: string, dueDate: string, lateFrom?: unknown, slots: readonly unknown[] } | undefined} occurrence Occurrence (`routinesToDo`); none or its current one: the routine as it is.
 * @returns {Routine} Routine.
 */
export function routineAtOccurrence(routine: Routine, occurrence: { date: string; dueDate: string; lateFrom?: unknown; slots: readonly unknown[] } | undefined): Routine {
  if (!occurrence || occurrence.date === routine.currentDate) return routine;
  const { date, dueDate, lateFrom, slots } = occurrence as Pick<RoutineOccurrence, 'date' | 'dueDate' | 'lateFrom' | 'slots'>;
  return { ...routine, currentDate: date, currentDueDate: dueDate, currentLateFrom: lateFrom, slots: slots as Routine['slots'], done: false };
}

/**
 * What the « Échéance » cell of a routine shows now: its state (`currentRoutineState`), and, due, whether it is greyed
 * because its slots or its assignees do not allow it at this instant (`busy`: it still shows the next thing to do).
 * @param {Routine} routine Routine.
 * @param {boolean} doable Its slots and its assignees allow it now.
 * @param {Date} [now] Now. Optional. Default = now.
 * @returns {{ state: RoutineState, busy: boolean }} State and greyed.
 */
export const routineCellState = (routine: Routine, doable: boolean, now = new Date()): { state: RoutineState; busy: boolean } => {
  const state = currentRoutineState(routine, now);
  return { state, busy: state === 'due' && !doable };
};

/**
 * When the current occurrence of a routine runs until once its due day is over, its last window still running (a
 * night due Monday, on Tuesday before 06:00: « 06:00 »; « 08:30 for 2 days 3 h 30 » due Thursday, on Friday: « sam. 30
 * nov. 12:00 »): its badge says « Jusqu’à … ». None on its due day or before, nor once its last window has ended.
 * @param {Routine} routine Routine.
 * @param {string} today Today (Paris).
 * @param {Date} [now] Now. Optional. Default = now.
 * @returns {string | null} Time (HH:MM, Paris), with its day when it is not today; null: none.
 */
export const runningUntil = (routine: Routine, today: string, now = new Date()): string | null => {
  if (!routine.currentLateFrom || !routine.currentDueDate || routine.currentDueDate === today || routineLateAt(routine.currentLateFrom, isDone(routine), now)) return null;
  const { date, time } = parisParts(routine.currentLateFrom);
  return date === today ? time : `${fmt.weekday(date)} ${time}`;
};

/**
 * Options of a select of routines, as their tree (sub-routines under their parent, in manual order): those offered, and
 * their parents greyed out when not offered.
 * @param {readonly Routine[]} routines Routines.
 * @param {(routine: Routine) => boolean} [offered] Routines that can be chosen. Optional. Default = all.
 * @param {(routine: Routine) => string} [label] Name of a routine. Optional. Default = its title.
 * @returns {TreeOption[]} Options.
 */
export function routineTreeOptions(routines: readonly Routine[], offered: (routine: Routine) => boolean = () => true, label: (routine: Routine) => string = (routine) => routine.label): TreeOption[] {
  const byId = mapById(routines);
  return treeOptions(
    [...routines].sort(byPosition).map((routine) => ({ id: routine.id, parentId: routine.parentId ?? null, label: label(routine) })),
    (id) => {
      const routine = byId.get(id);
      return routine !== undefined && offered(routine);
    },
  );
}

/**
 * Routines a routine can be linked to (« Dépend de », « Bloque », « Relative à »), as the tasks: not itself, not
 * archived, in its project tree (those without project with those without project); those already linked stay offered.
 * @param {Pick<TaskContext, 'rootOf'>} context Task context (its project trees).
 * @param {string | null} projectId Project of the routine.
 * @param {string | null} selfId The routine (none: a new one).
 * @param {readonly string[]} [linked] Routines linked already. Optional. Default = none.
 * @returns {(other: Routine) => boolean} Whether a routine is offered.
 */
export function linkableRoutine(context: Pick<TaskContext, 'rootOf'>, projectId: string | null, selfId: string | null, linked: readonly string[] = []): (other: Routine) => boolean {
  const inTree = inProjectTree(context, projectId);
  return (other) => linked.includes(other.id) || (other.id !== selfId && !other.archived && inTree(other.projectId ?? null));
}

/**
 * Routines a routine blocks (« Bloque »): those that depend on it.
 * @param {readonly Routine[]} routines Routines.
 * @param {string} id The routine.
 * @returns {string[]} Ids of the routines waiting for it.
 */
export const blockedRoutineIds = (routines: readonly Routine[], id: string): string[] => routines.filter((other) => other.requiredIds.includes(id)).map((other) => other.id);

/**
 * Full path of a routine: the titles of its parent routines, then its own (« Linge › Étendre »).
 * @param {Routine} routine Routine.
 * @param {ReadonlyMap<string, Routine>} byId Routines by id.
 * @returns {string} Path.
 */
export function routinePath(routine: Routine, byId: ReadonlyMap<string, Routine>): string {
  return pathOf(new Map([...byId, [routine.id, routine]]), routine.id, (item) => item.label);
}

/**
 * Required routines of a routine still to do for their current occurrence ("étendre le linge" waits for "laver le linge");
 * a routine that has sub-routines (a group, never ticked) is not waited for.
 * @param {Routine} routine Routine.
 * @param {Map<string, Routine>} byId Routines by id.
 * @returns {Routine[]} Routines it waits for.
 */
export function waitingFor(routine: Routine, byId: Map<string, Routine>): Routine[] {
  return routine.requiredIds.flatMap((id) => {
    const required = byId.get(id);
    // A group is never ticked: nothing to wait for.
    return required && !required.archived && !required.hasSubRoutines && required.currentDate !== null && !isDone(required) ? [required] : [];
  });
}

/**
 * Times of the day an exception « modifiée » of a routine shows, one per moment of its day (of its rule, or of the cases
 * due that day): those it changes, the others their own (an exception stores none after the last one it changes); a
 * day without moment: one, any time.
 * @param {RoutineMoveTimes} times Times of the exception (by moment; null: those of the moment).
 * @param {readonly RoutineSlot[]} moments Moments of its day.
 * @returns {NonNullable<RoutineMoveTimes>} Times, one per moment.
 */
export const exceptionMomentTimes = (times: RoutineMoveTimes, moments: readonly RoutineSlot[]): NonNullable<RoutineMoveTimes> =>
  (moments.length ? moments : [{ fromTime: null, dueTime: null }]).map((slot, index) => times?.[index] ?? { fromTime: slot.fromTime, dueTime: slot.dueTime });

/** Window of a moment of a routine on a day (HH:MM; `fromTime` null: from midnight, `dueTime` null: until midnight). */
interface DayWindow {
  fromTime: string | null;
  dueTime: string | null;
}

/** Moments of the current occurrence of a routine at an hour of the day it shows (today): what « Échéance » tells. */
export interface MomentsAtHour {
  /** End of the window of the first moment to do whose windows of the day are all over, not ticked (HH:MM); null: none. */
  missedAfter: string | null;
  /** Window of the next moment to do (the one running, else the first to open); null: none left that day. */
  next: DayWindow | null;
}

/** Nothing read at an hour: the occurrence does not show today's moments. */
const NO_MOMENTS_AT_HOUR: MomentsAtHour = { missedAfter: null, next: null };

/**
 * Moments of the current occurrence of a routine at an instant, read only when the windows of its moments (`slots`)
 * are those of that day: an occurrence due that day, shown that day (nothing otherwise: one due a later day, one late
 * since a day before, none current). Among its required moments not ticked, possible, with windows that day (a moment
 * allowed another day of its opening only, `windowsOn`, does not count), the first
 * whose windows are all over (« Après 14:00 ») and the next one to do: the one whose window runs, else the first to open
 * (lunch 12:00–14:00 and dinner 19:00–21:00: at 08:57 lunch; at 15:00, lunch unticked missed and dinner next). A
 * window running past midnight (a night) is never over that day.
 * @param {Pick<Routine, 'slots' | 'currentDate' | 'currentDueDate'>} routine Routine (its current occurrence and its moments).
 * @param {Date} [now] Instant. Optional. Default = now.
 * @returns {MomentsAtHour} Moment missed and next one.
 */
export function momentsAtHour(routine: Pick<Routine, 'slots' | 'currentDate' | 'currentDueDate'>, now: Date = new Date()): MomentsAtHour {
  const { date: today, time: hour } = parisParts(now);
  if (!routine.currentDate || routine.currentDueDate !== today) return NO_MOMENTS_AT_HOUR;
  let missedAfter: string | null = null;
  let next: DayWindow | null = null;
  for (const slot of possibleSlots(routine.slots)) {
    const windows = Array.isArray(slot.windows) ? (slot.windows as DayWindow[]) : [];
    // A moment allowed another day of its opening only (its windows those of that day) does not count today.
    if (slot.done || slot.optional || !windows.length || (slot.windowsOn && slot.windowsOn !== today)) continue;
    // A window is over once its end has passed (no end: until midnight, never over that day).
    const coming = windows.find((window) => window.dueTime === null || window.dueTime > hour);
    if (!coming) {
      missedAfter ??= windows.at(-1)!.dueTime;
      continue;
    }
    if (!next || (coming.fromTime ?? '00:00') < (next.fromTime ?? '00:00')) next = { fromTime: coming.fromTime, dueTime: coming.dueTime };
  }
  return { missedAfter, next };
}

/**
 * Time window of a routine on its current (or next) occurrence: due today, that of the next moment to do at an instant
 * (`momentsAtHour`: the one running, else the first to open), else that of its time of the day to come as the API gives
 * it (its own times, or those of its calendar schedule).
 * @param {Routine} routine Routine.
 * @param {Date} [now] Instant. Optional. Default = now.
 * @returns {{ fromTime: string | null, dueTime: string | null }} Window.
 */
export const windowOf = (routine: Routine, now: Date = new Date()): DayWindow => momentsAtHour(routine, now).next ?? { fromTime: routine.windowFrom, dueTime: routine.windowTo };

/**
 * When to leave and when back for a routine, from its window (that of its next moment to do: `windowOf`), travel times
 * and time to spend on it.
 * @param {Routine} routine Routine.
 * @param {Date} [now] Instant. Optional. Default = now.
 * @returns {{ leaveAt: string | null, backAt: string | null, backDays: number }} Times, and the days after its start day it is back on.
 */
export const scheduleOf = (routine: Routine, now?: Date) => routineSchedule({ moment: windowOf(routine, now), travelBefore: routine.travelBefore, travelAfter: routine.travelAfter });

/** Window as words (« 8:20–8:30 », « avant 8:30 »): the shared brick, also used by the rings pushed by the API. */
export { windowText };

/**
 * A moment as text, from its span (`momentSpan`): "07:30–08:00", "22:00–06:00 le lendemain", "dans la journée" without hours.
 * @param {RoutineSlot} moment Moment.
 * @returns {string} Text.
 */
export function momentText(moment: RoutineSlot): string {
  const span = momentSpan(moment);
  if (!span) return 'dans la journée';
  return spanText(span.start, span.end.time, span.end.days);
}

/**
 * Moments as text: "07:30–08:00, 12:00–14:00 (facultatif)"; when the occurrences can fall on several weekdays, each with the weekdays
 * it starts on among those offered, as the hours of a case: "mer. : 09:00–12:00 ; sam., dim. : 14:00–17:00".
 * @param {readonly RoutineSlot[]} moments Moments.
 * @param {readonly number[] | null} [offered] Weekdays its occurrences can fall on (`momentWeekdaysOffered`). Optional. Default = none: a single weekday.
 * @returns {string} Text.
 */
export function describeMoments(moments: readonly RoutineSlot[], offered: readonly number[] | null = null): string {
  const parts = moments.map((moment) => ({
    days: offered ? (moment.onWeekdays ?? []).filter((day) => offered.includes(day)) : [],
    text: `${momentText(moment)}${moment.optional ? ' (facultatif)' : ''}`,
  }));
  return parts.map(({ days, text }) => (days.length ? `${days.map((day) => rangeDayLabel('WEEKDAYS', day)).join(', ')} : ${text}` : text)).join(parts.some((part) => part.days.length) ? ' ; ' : ', ');
}

/**
 * Repetition and times of a routine case in words: "Tous les jours · avant 08:00, 12:00–14:00, dès 20:00 (facultatif)".
 * @param {RoutineCase} item Case.
 * @param {string} start First date of the routine.
 * @returns {string} Description.
 */
export function describeRoutineCase(item: RoutineCase, start: string): string {
  return `${describeRecurrence(item.recurrence, item.from && item.from > start ? item.from : start)} · ${describeMoments(item.slots, momentWeekdaysOffered(item.recurrence, readOpens(item.opens)))}${item.from && item.from > start ? ` · dès le ${fmt.day(item.from)}` : ''}`;
}

/**
 * Repetition of a routine in words, a line each: its cases one under the other, or its rule (with its moments when
 * given) and its condition on calendar schedules; nothing without a rule.
 * @param {{ startDate: string, cases: readonly RoutineCase[], recurrence: Recurrence | null, slotCondition: SlotCondition | null, moments?: readonly RoutineSlot[], opensOn?: RoutineOpens | null }} value Repetition (its « Ouverture »: the days of its moments shown). Optional `moments`, `opensOn`.
 * @param {Map<string, string>} names Names of the calendar schedules.
 * @returns {string[]} Lines.
 */
export function routineRepetitionLines(
  value: { startDate: string; cases: readonly RoutineCase[]; recurrence: Recurrence | null; slotCondition: SlotCondition | null; moments?: readonly RoutineSlot[]; opensOn?: RoutineOpens | null },
  names: Map<string, string>,
): string[] {
  if (value.cases.length) return value.cases.map((item) => describeRoutineCase(item, value.startDate));
  if (!value.recurrence) return [];
  return [[describeRecurrence(value.recurrence, value.startDate), value.moments && describeMoments(value.moments, momentWeekdaysOffered(value.recurrence, value.opensOn ?? null)), describeSlotCondition(value.slotCondition, names)].filter(Boolean).join(' · ')];
}

/**
 * Repetition of a routine in words, the same under its title in the table and in its read preview: its rule (with its
 * condition on calendar schedules), or its cases one under the other (`routineRepetitionLines`).
 * @param {Routine} routine Routine.
 * @param {Map<string, string>} names Names of the calendar schedules.
 * @returns {string[]} Lines.
 */
export function routineRepetitionWords(routine: Routine, names: Map<string, string>): string[] {
  return routineRepetitionLines({ startDate: routine.startDate, cases: routine.cases as RoutineCase[], recurrence: ruleOf(routine), slotCondition: readSlotCondition(routine.slotCondition) }, names);
}

/**
 * Exceptions of a routine in the common shape, every kind: those it goes by (`effective`: its parent's with its own
 * when it inherits them, none when emptied on purpose), as its occurrences are computed.
 * @param {Pick<Routine, 'exceptions' | 'effective'>} routine Routine.
 * @returns {RoutineException[]} Exceptions, by day of the rule.
 */
export const routineExceptionsOf = (routine: Pick<Routine, 'exceptions' | 'effective'>): RoutineException[] =>
  // eslint-disable-next-line no-restricted-syntax -- the exceptions it goes by: its row keeps its own ones (`routineRow`).
  ((routine.effective.exceptions ?? routine.exceptions) as RoutineException[] | null) ?? [];

/**
 * Own exceptions of a routine (`exceptions`): those it writes; while it inherits its parent's, those it adds to them (its
 * own winning on a day both have one).
 * @param {Pick<Routine, 'exceptions'>} routine Routine.
 * @returns {RoutineException[]} Exceptions, by day of the rule.
 */
export const ownRoutineExceptionsOf = (routine: Pick<Routine, 'exceptions'>): RoutineException[] => (routine.exceptions as RoutineException[] | null) ?? [];

/**
 * Exceptions a routine takes from its parent (it inherits them, `EXCEPTIONS`): those it goes by that are not its own
 * (`isOwnException`); none
 * otherwise. Shown, never changed on it.
 * @param {Pick<Routine, 'exceptions' | 'effective' | 'parentId' | 'inheritedFields'>} routine Routine.
 * @returns {RoutineException[]} Exceptions, by day of the rule.
 */
export function inheritedRoutineExceptionsOf(routine: Pick<Routine, 'exceptions' | 'effective' | 'parentId' | 'inheritedFields'>): RoutineException[] {
  if (!marksInherited(routine, 'EXCEPTIONS')) return [];
  const own = ownRoutineExceptionsOf(routine);
  return routineExceptionsOf(routine).filter((exception) => !isOwnException(own, exception));
}

/**
 * Exceptions of a routine that change an occurrence alone: occurrences « annulées » or « modifiées » (moved to another
 * day, other times, merged), those it goes by (`routineExceptionsOf`).
 * @param {Pick<Routine, 'exceptions' | 'effective'>} routine Routine.
 * @returns {RoutineException[]} Exceptions, by day of the rule.
 */
export const occurrenceChangesOf = (routine: Pick<Routine, 'exceptions' | 'effective'>): RoutineException[] => occurrenceChanges(routineExceptionsOf(routine));

/**
 * Exception cancelling an occurrence of a routine (« annulée », of the day or of a period covering it), those it goes
 * by: shown with its reason on the occurrence.
 * @param {Pick<Routine, 'exceptions' | 'effective'>} routine Routine.
 * @param {string | null} date Occurrence (the day of its rule); none: none.
 * @returns {RoutineException | undefined} Exception.
 */
export const cancelledOn = (routine: Pick<Routine, 'exceptions' | 'effective'>, date: string | null): RoutineException | undefined =>
  date ? changesByDay(routineExceptionsOf(routine)).find((exception) => exception.kind === 'CANCELLED' && exception.date === date) : undefined;

/**
 * Own exceptions of a routine its list of exceptions edits (`ownRoutineExceptionsOf`): its occurrences « supprimées »,
 * and those « annulées » or « modifiées » (other times) of a day or a period written so (`writtenFromList`); those it
 * inherits shown apart (`inheritedDeletedOf`), those written by the actions on an occurrence (moved, merged…) too.
 * @param {Pick<Routine, 'exceptions'>} routine Routine.
 * @returns {RoutineException[]} Exceptions.
 */
export const listedOf = (routine: Pick<Routine, 'exceptions'>): RoutineException[] => ownRoutineExceptionsOf(routine).filter((exception) => exception.kind === 'NONE' || writtenFromList(exception));

/**
 * Keys of the exceptions « annulées » or « modifiées » of the list of a routine (`listedOf`) taken out of it (or moved
 * to other days) while it was edited: restored with the save (`restoredExceptions`), those given replacing the others. Only
 * those the edit started from: one written meanwhile elsewhere (the calendar) stays.
 * @param {readonly RoutineException[]} before Its exceptions of its list the edit started from.
 * @param {readonly RoutineException[]} listed Its exceptions of its list, as edited.
 * @returns {string[]} Keys (`exceptionKey`).
 */
export function restoredListed(before: readonly RoutineException[], listed: readonly RoutineException[]): string[] {
  const kept = new Set(listed.map(exceptionKey));
  return before.filter((exception) => exception.kind !== 'NONE' && !kept.has(exceptionKey(exception))).map(exceptionKey);
}

/**
 * Occurrences « supprimées » a routine takes from its parent (`inheritedRoutineExceptionsOf`).
 * @param {Pick<Routine, 'exceptions' | 'effective' | 'parentId' | 'inheritedFields'>} routine Routine.
 * @returns {RoutineException[]} Exceptions « supprimée ».
 */
export const inheritedDeletedOf = (routine: Pick<Routine, 'exceptions' | 'effective' | 'parentId' | 'inheritedFields'>): RoutineException[] =>
  inheritedRoutineExceptionsOf(routine).filter((exception) => exception.kind === 'NONE');

/**
 * Routine with its own exceptions of its list replaced (`listedOf`, as the API saves them: those written by the
 * actions on an occurrence kept), and the exceptions it goes by with them (inheriting its parent's: those plus its
 * own, `withOwnExceptions`).
 * @template R
 * @param {R} routine Routine (as the API gives it).
 * @param {readonly RoutineException[]} listed Its own exceptions of its list.
 * @returns {Pick<R, 'exceptions' | 'effective'>} Its exceptions.
 */
export function withOwnListed<R extends Pick<Routine, 'exceptions' | 'effective' | 'parentId' | 'inheritedFields'>>(routine: R, listed: readonly RoutineException[]): Pick<R, 'exceptions' | 'effective'> {
  const own = [...occurrenceChanges(ownRoutineExceptionsOf(routine)).filter((exception) => !writtenFromList(exception)), ...listed].sort((a, b) => a.date.localeCompare(b.date));
  const goneBy = marksInherited(routine, 'EXCEPTIONS') ? withOwnExceptions(inheritedRoutineExceptionsOf(routine), own) : own;
  return { exceptions: own, effective: { ...routine.effective, exceptions: goneBy } } as Pick<R, 'exceptions' | 'effective'>;
}

/**
 * Whether the occurrence of a day of the rule of a sub-routine follows an exception of its parent binding it
 * (`boundByParent`: « supprimée », « annulée », moved to another day): only its parent changes it, its actions open
 * the parent instead.
 * @param {Pick<Routine, 'exceptions' | 'effective' | 'parentId' | 'inheritedFields'>} routine Routine.
 * @param {string} day Day of the rule of the occurrence.
 * @returns {boolean} Bound.
 */
export const occurrenceBoundByParent = (routine: Pick<Routine, 'exceptions' | 'effective' | 'parentId' | 'inheritedFields'>, day: string): boolean =>
  boundByParent(inheritedRoutineExceptionsOf(routine), day);

/**
 * Whether an exception of a routine is one it takes from its parent (`inheritedRoutineExceptionsOf`).
 * @param {readonly RoutineException[]} inherited Its inherited exceptions.
 * @param {RuleException} exception Exception.
 * @returns {boolean} Inherited.
 */
export const isInheritedException = (inherited: readonly RoutineException[], exception: RuleException): boolean =>
  inherited.some((item) => exceptionKey(item) === exceptionKey(exception));

/**
 * What the times of an exception change: « autres horaires » (its ranges), and « bloc à 10:00 » for each block placed by
 * hand in its range in the calendar (`at`, its range kept).
 * @param {RoutineException['times']} times Times of the exception.
 * @returns {string[]} Changes.
 */
const timesDetails = (times: RoutineException['times']): string[] => {
  const changed = (times ?? []).filter((item) => item !== null);
  return [...(changed.some((item) => !item.at) ? ['autres horaires'] : []), ...changed.flatMap((item) => (item.at ? [`bloc à ${item.at}`] : []))];
};

/**
 * What an exception « modifiée » of a routine changes: « autres horaires », « bloc à 10:00 », « fusionnée avec celle du
 * ven. 13 nov. », « reportée au ven. 13 nov. », « à part de celle du jour »; none « annulée ».
 * @param {RoutineException} move Exception (« annulée » or « modifiée »).
 * @returns {string[]} Changes.
 */
export function routineMoveDetails(move: RoutineException): string[] {
  const to = exceptionDay(move);
  if (to === null) return [];
  if (to === move.date) return timesDetails(move.times);
  if (move.merged) return [`fusionnée avec celle du ${fmt.weekday(to)}`];
  return [`${to > move.date ? 'reportée' : 'avancée'} au ${fmt.weekday(to)}`, ...timesDetails(move.times), ...(move.apart ? ['à part de celle du jour'] : [])];
}

/**
 * An exception « annulée » or « modifiée » of a routine as an exception line (`exceptionInWords`): « Le 13 nov. 2026 :
 * annulée », « Sortie du 3 au 5 août 2026 : modifiées (autres horaires) ».
 * @param {RoutineException} move Exception.
 * @returns {ExceptionLine} Line.
 */
export const routineMoveLine = (move: RoutineException): ExceptionLine => ({ key: `move-${exceptionKey(move)}`, day: move.date, to: move.to ?? null, text: exceptionInWords(move, routineMoveDetails(move)) });

/**
 * Occurrences « supprimées » of a routine as exception lines (`skippedLines`: a day, or a period).
 * @param {readonly RuleException[]} deleted Occurrences « supprimées ».
 * @returns {ExceptionLine[]} Lines.
 */
export const deletedLines = (deleted: readonly RuleException[]): ExceptionLine[] =>
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- one list: the index of its rule is always 0.
  skippedLines([withExceptions(DAILY, deleted)], 'deleted').map(({ rule, ...line }) => line);

/**
 * Exceptions of a routine in words: those written by the actions on its occurrences (moved, merged… those it goes by),
 * and those of its list as edited (`listedOf`: « supprimées », « annulées » or with other times, a day or a period);
 * those it takes from its parent followed by « (exception héritée) ».
 * @param {Pick<Routine, 'exceptions' | 'effective' | 'parentId' | 'inheritedFields'> | undefined} routine Routine (none: a new one, without exceptions).
 * @param {readonly RoutineException[]} listed Its own exceptions of its list, as edited.
 * @returns {ExceptionLine[]} Lines.
 */
export function routineExceptionLines(routine: Pick<Routine, 'exceptions' | 'effective' | 'parentId' | 'inheritedFields'> | undefined, listed: readonly RoutineException[]): ExceptionLine[] {
  const inherited = routine ? inheritedRoutineExceptionsOf(routine) : [];
  return [
    ...(routine ? occurrenceChangesOf(routine) : []).flatMap((move) => (isInheritedException(inherited, move) ? [inheritedExceptionLine(routineMoveLine(move))] : writtenFromList(move) ? [] : [routineMoveLine(move)])),
    ...deletedLines(listed.filter((exception) => exception.kind === 'NONE')),
    ...listed.filter((exception) => exception.kind !== 'NONE').map(routineMoveLine),
    ...deletedLines(inherited.filter((exception) => exception.kind === 'NONE')).map(inheritedExceptionLine),
  ];
}

/**
 * Occurrence of a routine open in its panel when none is chosen (its comments are those of it): the
 * current one, else the next one, else the first one (a routine whose repetition has ended).
 * @param {Pick<Routine, 'currentDate' | 'nextDate' | 'firstDate'>} routine Routine.
 * @returns {string | null} Day of the occurrence, null without any.
 */
export const panelOccurrence = (routine: Pick<Routine, 'currentDate' | 'nextDate' | 'firstDate'>): string | null =>
  routine.currentDate || routine.nextDate || routine.firstDate || null;

/**
 * Occurrence a move applies to: the current one while nothing of it is ticked, else the next one; none for a draft
 * (it has no occurrence: its exceptions are prepared in its form).
 * @param {Routine} routine Routine.
 * @returns {string | null} Day of the occurrence, null without any.
 */
export function movableOccurrence(routine: Routine): string | null {
  if (routine.draft) return null;
  if (routine.currentDate && !routine.slots.some((slot) => slot.done)) return routine.currentDate;
  return routine.nextDate;
}

/**
 * Exception that brought an occurrence to its day from another one, if any.
 * @param {Routine} routine Routine.
 * @param {string | null} date Occurrence (the day that identifies it: `moveKey`).
 * @returns {RoutineException | undefined} Exception « modifiée » that moved it there.
 */
export const moveTo = (routine: Routine, date: string | null): RoutineException | undefined =>
  date
    ? occurrenceChangesOf(routine).find((move) => {
        const to = exceptionDay(move);
        return to !== null && to !== move.date && !move.merged && moveKey(move) === date;
      })
    : undefined;

/**
 * Due day of the current or next occurrence of a routine, from the day that identifies it (another one only when it
 * was moved onto a day that has its own and kept apart); another day is given back as it is.
 * @param {Pick<Routine, 'currentDate' | 'currentDueDate' | 'nextDate' | 'nextDueDate'>} routine Routine.
 * @param {string} date Occurrence (the day that identifies it).
 * @returns {string} Due day.
 */
export const dueDayOf = (routine: Pick<Routine, 'currentDate' | 'currentDueDate' | 'nextDate' | 'nextDueDate'>, date: string): string =>
  (date === routine.currentDate ? routine.currentDueDate : date === routine.nextDate ? routine.nextDueDate : null) ?? date;

/**
 * Due day by its rule of the current or next occurrence of a routine (before its condition moves it back; the day an
 * undo of a move goes back to), from the day that identifies it: `currentRuleDueDate` / `nextRuleDueDate`, else that day.
 * @param {Pick<Routine, 'currentDate' | 'currentRuleDueDate' | 'nextDate' | 'nextRuleDueDate'>} routine Routine.
 * @param {string} date Day that identifies the occurrence.
 * @returns {string} Due day by its rule.
 */
export const ruleDueDayOf = (routine: Pick<Routine, 'currentDate' | 'currentRuleDueDate' | 'nextDate' | 'nextRuleDueDate'>, date: string): string =>
  (date === routine.currentDate ? routine.currentRuleDueDate : date === routine.nextDate ? routine.nextRuleDueDate : null) ?? date;

/**
 * Manual order of the routines, as their list shows it: each under its parent routine, siblings by their position.
 * @param {readonly { id: string, parentId: string | null, position: number }[]} routines Routines.
 * @returns {Map<string, number>} Rank of each routine.
 */
export function manualOrder(routines: readonly { id: string; parentId: string | null; position: number }[]): Map<string, number> {
  // A routine whose parent is missing comes at the top level.
  const children = childrenByParent(routines);
  const rank = new Map<string, number>();
  /**
   * Ranks the routines under a parent, depth first.
   * @param {string | null} parent Parent.
   * @returns {void}
   */
  const visit = (parent: string | null) => {
    for (const child of [...(children.get(parent) ?? [])].sort(byPosition)) {
      if (rank.has(child.id)) continue;
      rank.set(child.id, rank.size);
      visit(child.id);
    }
  };
  visit(null);
  return rank;
}

/** Why the real due day of an occurrence differs from that of its rule (the tooltip of `RealDueDate`). */
export const ROUTINE_DUE_SHIFT_REASON = 'hors créneaux';

/** Name of the warning of an occurrence without a real due day (none of its days allows a moment). */
export const NO_ROUTINE_DUE_DAY = 'Aucun jour possible selon ses créneaux';

/**
 * Colour of a routine (it has none of its own), the same in the agenda and in « Ma journée »: that of its first
 * category with one, else that of its project; null: none (the caller's neutral colour).
 * @param {{ categoryIds: readonly string[], projectId?: string | null }} routine Routine.
 * @param {ReadonlyMap<string, { color?: string | null }>} categoryById Categories of the routines.
 * @param {ReadonlyMap<string, { color?: string | null }>} projectById Projects.
 * @returns {string | null} Colour.
 */
export function routineColor(
  routine: { categoryIds: readonly string[]; projectId?: string | null },
  categoryById: ReadonlyMap<string, { color?: string | null }>,
  projectById: ReadonlyMap<string, { color?: string | null }>,
): string | null {
  const category = routine.categoryIds.map((id) => categoryById.get(id)?.color).find(Boolean);
  return category ?? (routine.projectId ? projectById.get(routine.projectId)?.color : null) ?? null;
}
