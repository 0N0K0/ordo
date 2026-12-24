import {
  addDays,
  caseSpans,
  conditionConstrains,
  conditionWindows,
  effectiveRoutineTiming,
  formatDay,
  groupBy,
  joinedKey,
  moveKey,
  opensReach,
  parseDay,
  readOpens,
  readSlotCondition,
  type Recurrence,
  type RoutineCase,
  routineCasesOn,
  type RoutineOpens,
  readRoutineCases,
  routineCaseSpans,
  type RoutineException,
  routineExceptionSchema,
  casesWithExceptions,
  exceptionDay,
  changesByDay,
  withExceptions,
  withoutExceptions,
  routineOpeningDay,
  type RoutineSlot,
  storedRoutineSlotSchema,
  readStoredList,
  unreadableRoutineCases,
  type SlotCondition,
  type SlotsOn,
  storedRecurrence,
  type TimeWindow,
  windowsAllowed,
  momentDayWindows,
  movedMoments,
  occurrenceLastDay,
  momentReach,
  momentWindowEnd,
  type MomentWindow,
  marksInherited,
  ROUTINE_TIMING_FIELDS,
} from '@ordo/shared';
import { clientError } from '../../graphql/errors';
import { isDeepStrictEqual } from 'node:util';
import { prisma } from '../../db';
import { Prisma, type Routine } from '../../generated/prisma/client';
import { archivedOn } from '../core/archive';
import { hasUnavailableSlots, loadSlotsOn, type ScheduleChange } from '../calendar/slot-conditions';
import { loadRoutineInheritance, type StoredInheritingRoutine } from './routine-inheritance';

/**
 * Routine with what its occurrences are computed from; with its parent and inherited list, the fields of its « quand »
 * and its condition it inherits are those of the routine it goes by (`occurrenceTiming`).
 */
export type RoutineTiming = Pick<Routine, 'startDate' | 'recurrence' | 'cases' | 'exceptions' | 'fromTime' | 'dueTime' | 'scheduleIds' | 'excludedScheduleIds' | 'moments' | 'slotCondition'> &
  Partial<Pick<Routine, 'opensOn' | 'archivedAt' | 'id' | 'parentId' | 'inheritedFields'>>;

/** Calendar schedules of the workspace, for the routines following them or done out of them. */
export interface ScheduleContext {
  /** Slots of some schedules (by id or kind) on a day. */
  slotsOn: SlotsOn;
  /** What was computed for the routines of the request, by routine and computation. Optional. */
  memo?: Map<string, unknown>;
  /**
   * Occurrences with at least one time of the day ticked (`joinedKey(routine, due day)`): one its condition no longer
   * leaves any moment to is still there. Optional. Default = none.
   */
  checked?: ReadonlySet<string>;
  /**
   * Routines of the workspace by id, whose « quand » and condition the sub-routines inheriting them go by. Optional.
   * Default = each routine computed on its own columns.
   */
  routines?: ReadonlyMap<string, StoredInheritingRoutine>;
  /**
   * Ticks of the occurrences kept apart, by routine: identified by the day of their rule, maybe long before the latest
   * ticks a routine is loaded with. Optional. Default = none.
   */
  apartTicks?: ReadonlyMap<string, readonly RoutineTick[]>;
}

/**
 * Latest ticks of a routine, as it is loaded with them to tell its current occurrence (with those of its occurrences
 * kept apart, from the context: `ticksOf`).
 */
export const LATEST_CHECKS = { orderBy: { date: 'desc' }, take: 20, select: { date: true, slot: true, doneAt: true } } as const;

/** A time of the day of an occurrence ticked, by the day that identifies the occurrence, and when it was done (optional). */
export interface RoutineTick {
  date: Date;
  slot: number;
  doneAt?: Date;
}

/** Without schedules: no slot anywhere. */
export const NO_SCHEDULES: ScheduleContext = { slotsOn: () => [] };

/**
 * Occurrences ticked (at least one time of the day) of the routines whose occurrences depend on calendar schedules
 * (a condition, or cases; every routine when slots « Indisponible » may count): those stay even when their condition,
 * or the slots « Indisponible », no longer leave them any moment.
 * @param {boolean} every Of every routine.
 * @returns {Promise<Set<string>>} `joinedKey(routine, due day)`.
 */
async function loadCheckedOccurrences(every: boolean): Promise<Set<string>> {
  const checks = await prisma.routineCheck.findMany({
    where: every
      ? {}
      : {
          routine: {
            OR: [
              { slotCondition: { not: Prisma.DbNull } },
              { NOT: { cases: { equals: [] } } },
              { scheduleIds: { isEmpty: false } },
              { excludedScheduleIds: { isEmpty: false } },
              // Its condition or cases may be its parent's.
              { inheritedFields: { hasSome: ['SLOT_CONDITION', 'CASES'] } },
            ],
          },
        },
    distinct: ['routineId', 'date'],
    select: { routineId: true, date: true },
  });
  return new Set(checks.map((check) => joinedKey(check.routineId, formatDay(check.date))));
}

/**
 * Schedules of the current workspace, loaded once, the slots of each day computed when first asked, with the
 * occurrences ticked of the routines following them, and the routines whose « quand » sub-routines inherit.
 * @param {ScheduleChange} [change] The schedules of a workspace (this one or another one of the user) as a change
 * would leave them (to compare the occurrences before and after it). Optional. Default = as they are.
 * @returns {Promise<ScheduleContext>} Context.
 */
export async function loadScheduleContext(change?: ScheduleChange): Promise<ScheduleContext> {
  // A change may set slots « Indisponible »: every ticked occurrence then counts.
  const every = Boolean(change) || (await hasUnavailableSlots());
  const [slotsOn, checked, routines] = await Promise.all([loadSlotsOn(undefined, change), loadCheckedOccurrences(every), loadRoutineInheritance()]);
  return { memo: new Map(), slotsOn, checked, routines, apartTicks: await loadApartTicks(routines) };
}

/**
 * Ticks of the occurrences kept apart of the routines (their own exceptions, or their parent's when they inherit
 * them), by routine.
 * @param {ReadonlyMap<string, StoredInheritingRoutine>} routines Routines of the workspace.
 * @returns {Promise<Map<string, RoutineTick[]>>} Ticks.
 */
async function loadApartTicks(routines: ReadonlyMap<string, StoredInheritingRoutine>): Promise<Map<string, RoutineTick[]>> {
  const wanted = [...routines.values()].flatMap((routine) =>
    storedRoutineExceptions(effectiveRoutineTiming(routine, routines).exceptions)
      .filter((move) => move.apart && exceptionDay(move))
      .map((move) => ({ routineId: routine.id, date: parseDay(move.date) })),
  );
  if (!wanted.length) return new Map();
  const ticks = await prisma.routineCheck.findMany({ where: { OR: wanted }, select: { routineId: true, date: true, slot: true, doneAt: true } });
  return new Map([...groupBy(ticks, (tick) => tick.routineId)].map(([id, list]) => [id, list.map(({ date, slot, doneAt }) => ({ date, slot, doneAt }))]));
}

/** Key of the routines that have sub-routines neither archived nor drafts, in the memo of a context. */
const GROUPS_MEMO = 'routine-groups';

/**
 * Whether a routine has sub-routines neither archived nor drafts (among the routines of the context): a group of them and their
 * template, never ticked (its ticks of before are not read), never late, ringing no reminder of its own.
 * @param {string | undefined} id Routine id.
 * @param {ScheduleContext} context Schedules (with the routines of the workspace).
 * @returns {boolean} It has some.
 */
export function hasSubRoutines(id: string | undefined, context: ScheduleContext): boolean {
  if (!id || !context.routines) return false;
  let groups = context.memo?.get(GROUPS_MEMO) as Set<string> | undefined;
  if (!groups) {
    groups = new Set([...context.routines.values()].flatMap((item) => (item.parentId && !item.archivedAt && !item.draft ? [item.parentId] : [])));
    context.memo?.set(GROUPS_MEMO, groups);
  }
  return groups.has(id);
}

/**
 * Ticks of a routine its occurrences are told done from: those it is loaded with (its latest ones), and those of its
 * occurrences kept apart (`apartTicks` of the context), each once.
 * @param {{ id?: string, checks?: readonly RoutineTick[] }} routine Routine (without ticks: none asked).
 * @param {ScheduleContext} schedules Schedules.
 * @returns {readonly RoutineTick[] | undefined} Ticks (undefined: none asked).
 */
export function ticksOf(routine: { id?: string; checks?: readonly RoutineTick[] }, schedules: ScheduleContext): readonly RoutineTick[] | undefined {
  // A group is never ticked: its ticks of before, kept, are not read.
  if (routine.checks && hasSubRoutines(routine.id, schedules)) return [];
  const apart = routine.id ? schedules.apartTicks?.get(routine.id) : undefined;
  if (!routine.checks || !apart?.length) return routine.checks;
  const key = (tick: RoutineTick) => joinedKey(formatDay(tick.date), tick.slot);
  const known = new Set(routine.checks.map(key));
  return [...routine.checks, ...apart.filter((tick) => !known.has(key(tick)))];
}

/**
 * Routine as its occurrences go (`effectiveRoutineTiming`): the fields of its « quand » and its condition it inherits
 * taken from the routine it goes by, among the routines of the context; itself when it inherits none of them.
 * @param {T} routine Routine (stored, or as a change would leave it).
 * @param {ScheduleContext} schedules Schedules, with the routines of the workspace.
 * @returns {T} Routine.
 */
export function occurrenceTiming<T extends RoutineTiming>(routine: T, schedules: ScheduleContext): T {
  return schedules.routines ? effectiveRoutineTiming(routine, schedules.routines) : routine;
}

/**
 * Condition on calendar schedules of a routine following its rule: its own, else the one of its former form (on one
 * of the schedules it followed, and out of those it was done out of); null: any time.
 * @param {Pick<RoutineTiming, 'slotCondition' | 'scheduleIds' | 'excludedScheduleIds'>} routine Routine.
 * @returns {SlotCondition | null} Condition.
 */
export function storedCondition(routine: Pick<RoutineTiming, 'slotCondition' | 'scheduleIds' | 'excludedScheduleIds'>): SlotCondition | null {
  const own = readSlotCondition(routine.slotCondition);
  if (own) return own;
  const children: SlotCondition['children'] = [
    ...(routine.scheduleIds.length ? [{ type: 'condition' as const, id: 'on', field: 'schedules' as const, operator: 'in', value: routine.scheduleIds }] : []),
    ...(routine.excludedScheduleIds.length ? [{ type: 'condition' as const, id: 'out', field: 'schedules' as const, operator: 'notIn', value: routine.excludedScheduleIds }] : []),
  ];
  return children.length ? { type: 'group', id: 'root', combinator: 'and', children } : null;
}

/**
 * Rule of a routine as stored, its rhythm alone (anything of an exception left in it is not read): its own; every day
 * for one following schedules saved before conditions (their slots were its days). What its input holds.
 * @param {Pick<RoutineTiming, 'recurrence' | 'scheduleIds' | 'slotCondition'>} routine Routine.
 * @returns {Recurrence | null} Rule.
 */
export function storedRhythm(routine: Pick<RoutineTiming, 'recurrence' | 'scheduleIds' | 'slotCondition'>): Recurrence | null {
  // A routine has no duration of its own: its moments say when it is possible (one saved before is left out).
  const stored = storedRecurrence(routine.recurrence);
  const rule = stored && { ...withoutExceptions(stored), duration: null };
  if (routine.scheduleIds.length && routine.slotCondition === null && rule) return { ...rule, frequency: 'DAILY', interval: 1, weekdays: [], weekParity: null, parityInterval: null, weekdayParity: null, duration: null };
  return rule;
}

/** Exceptions of a routine read once per stored list (its rule and cases are read many times by the scans). */
const exceptionsRead = new WeakMap<object, RoutineException[]>();

/**
 * Exceptions of a routine as its rule and its cases are read with them (`storedRule`, `storedCases`): those of
 * `storedRoutineExceptions`, the one reader of its column, read once per stored list.
 * @param {Pick<RoutineTiming, 'exceptions'>} routine Routine.
 * @returns {RoutineException[]} Exceptions.
 */
function ruleExceptionsOf(routine: Pick<RoutineTiming, 'exceptions'>): RoutineException[] {
  const stored = routine.exceptions;
  if (!stored || typeof stored !== 'object') return storedRoutineExceptions(stored);
  const known = exceptionsRead.get(stored);
  if (known) return known;
  const read = storedRoutineExceptions(stored);
  exceptionsRead.set(stored, read);
  return read;
}

/**
 * Rule of a routine read with its exceptions (`storedRepetition`: its rhythm, `storedRhythm`, with the exceptions of
 * its `exceptions`): its occurrences « supprimées » left out, those « annulées » shown but taking no place in a number of
 * times. What every reader of its occurrences gets.
 * @param {Pick<RoutineTiming, 'recurrence' | 'scheduleIds' | 'slotCondition' | 'exceptions'>} routine Routine.
 * @returns {Recurrence | null} Rule.
 */
export function storedRule(routine: Pick<RoutineTiming, 'recurrence' | 'scheduleIds' | 'slotCondition' | 'exceptions'>): Recurrence | null {
  const rule = storedRhythm(routine);
  return rule && withExceptions(rule, ruleExceptionsOf(routine));
}

/**
 * Whether a condition constrains the hours.
 * @param {SlotCondition | null | undefined} condition Condition.
 * @returns {boolean} Some.
 */
export const constrains = (condition: SlotCondition | null | undefined) => conditionConstrains(condition);

/** Days looked at before and after a day to find the occurrences around it (a year and a little more). */
export const LOOK_DAYS = 400;
/** Days looked at first (enough for the daily and weekly rules): the longer look only when they hold none. */
export const NEAR_DAYS = 35;

/** What was computed for a routine, by its schedules (a request loads them once): its occurrences, times… */
const memo = new WeakMap<object, WeakMap<ScheduleContext, Map<string, unknown>>>();

/**
 * Result computed once for a routine row and its schedules (the fields of a routine in a request ask the same).
 * @template T
 * @param {object} routine Routine row.
 * @param {ScheduleContext} schedules Schedules.
 * @param {string} key What is computed, with its arguments.
 * @param {() => T} run Computation.
 * @returns {T} Result.
 */
export function remember<T>(routine: object, schedules: ScheduleContext, key: string, run: () => T): T {
  // In a request: by routine id (its fields may get rows of their own).
  const id = (routine as { id?: unknown }).id;
  if (schedules.memo && typeof id === 'string') {
    const own = joinedKey(id, key);
    if (!schedules.memo.has(own)) schedules.memo.set(own, run());
    return schedules.memo.get(own) as T;
  }
  let bySchedules = memo.get(routine);
  if (!bySchedules) memo.set(routine, (bySchedules = new WeakMap()));
  let results = bySchedules.get(schedules);
  if (!results) bySchedules.set(schedules, (results = new Map()));
  if (!results.has(key)) results.set(key, run());
  return results.get(key) as T;
}

/** Time of the day of an occurrence, with the windows it can be done in (one, or several where slots cut it). */
export interface RoutineDaySlot extends RoutineSlot {
  windows: TimeWindow[];
  /** Rank of the moment of its rule (or of its case) it comes from. */
  moment: number;
  /**
   * Its window starting that day running past midnight (a night): days after that day it ends on (`momentEndOn`);
   * null: that day. Optional. Default = null.
   */
  endDays?: number | null;
  /** Time it ends then (HH:MM; null: midnight). Optional. Default = null. */
  endTime?: string | null;
  /** Start of its block placed by hand in the calendar (HH:MM, its exception); none: chained. Optional. */
  at?: string;
  /** Day its windows are those of (`occurrenceSlots`: the first day looked at that allows it); none: not read for a day. Optional. */
  windowsOn?: string | null;
}

/** Occurrence of a routine: from its first day to its due (last) day. */
export interface RoutineSpan {
  start: string;
  end: string;
  /**
   * Its real due day: the last day of it that its condition allows a time of the day on (`end` when that day does, or
   * moved); what late, « Ma journée », the agenda and the reminders of its due day read. Optional. Default = `end`.
   */
  due?: string;
  /**
   * Last day it can be done on: its due day, or the day the last window of one of its moments started on its due day
   * ends (a night due Monday: Tuesday). Optional. Default = `end`.
   */
  last?: string;
}

/** Occurrence of a routine with the day that identifies it (its ticks, comments…): its due day, or the day of its rule when kept apart. */
export interface RoutineOccurrenceSpan extends RoutineSpan {
  date: string;
  /** Cancelled (an exception without a day): shown struck through. */
  cancelled?: boolean;
  /** « Motif » of the exception it follows (cancelled or with other times), shown with it. */
  reason?: string | null;
}

/**
 * Stored cases of a routine as read (`readRoutineCases`: a former last day of a case in the end of its rule), their
 * rules their rhythm alone: what its input holds.
 * @param {Pick<RoutineTiming, 'cases' | 'startDate'>} routine Routine.
 * @returns {RoutineCase[]} Cases.
 */
export const storedCaseRhythms = (routine: Pick<RoutineTiming, 'cases' | 'startDate'>): RoutineCase[] =>
  readRoutineCases(routine.cases, formatDay(routine.startDate)).map((item) => ({ ...item, recurrence: { ...withoutExceptions(item.recurrence), duration: null } }));

/**
 * Cases of a routine read with its exceptions (`casesWithExceptions`): what every reader of its occurrences gets.
 * @param {Pick<RoutineTiming, 'cases' | 'startDate' | 'exceptions'>} routine Routine.
 * @returns {RoutineCase[]} Cases.
 */
export const storedCases = (routine: Pick<RoutineTiming, 'cases' | 'startDate' | 'exceptions'>): RoutineCase[] => casesWithExceptions(storedCaseRhythms(routine), ruleExceptionsOf(routine));

/**
 * Stored moments of a routine readable one by one (`storedRoutineSlotSchema`: the checks of a save apply to the writes
 * only): an unreadable one left out, the others kept.
 * @param {unknown} value Stored JSON.
 * @returns {RoutineSlot[]} Moments read.
 */
const readMoments = (value: unknown): RoutineSlot[] => readStoredList(storedRoutineSlotSchema, value);

/**
 * Times of the day of a routine following its rule: its moments (read one by one), else its former window.
 * @param {RoutineTiming} routine Routine.
 * @returns {RoutineSlot[]} Moments.
 */
export function storedMoments(routine: RoutineTiming): RoutineSlot[] {
  const moments = readMoments(routine.moments);
  if (moments.length) return moments;
  return [{ fromTime: routine.fromTime, dueTime: routine.dueTime, optional: false }];
}

/**
 * Number of the stored parts of the « quand » of a routine that cannot be read (left out by their readers): its cases,
 * its moments, its exceptions. A save of them is refused while there is one (`UNREADABLE_TIMING`), not to lose it.
 * @param {Pick<RoutineTiming, 'cases' | 'moments' | 'exceptions'>} routine Routine as stored.
 * @returns {number} Unreadable parts.
 */
export function unreadableTiming(routine: Pick<RoutineTiming, 'cases' | 'moments' | 'exceptions'>): number {
  // A stored value that is not a list counts as one unreadable part (nothing at all: none).
  const count = (value: unknown, read: number) => (Array.isArray(value) ? value.length - read : value === null || value === undefined ? 0 : 1);
  return unreadableRoutineCases(routine.cases) + count(routine.moments, readMoments(routine.moments).length) + count(routine.exceptions, storedRoutineExceptions(routine.exceptions).length);
}

/** Refusal of a save of the « quand » of a routine of which a stored part cannot be read (`unreadableTiming`). */
export const UNREADABLE_TIMING = 'Une partie enregistrée de la répétition de cette routine (un cas, un moment ou une exception) est illisible : rien n’a été modifié, pour ne pas la perdre.';

/**
 * Refuses a write that rewrites, copies or converts the « quand » of routines of which a stored part cannot be read
 * (`unreadableTiming`): it would be lost.
 * @param {...Pick<RoutineTiming, 'cases' | 'moments' | 'exceptions'>} routines Routines as stored (the one written, those it takes from).
 * @returns {void}
 */
export function assertTimingReadable(...routines: Pick<RoutineTiming, 'cases' | 'moments' | 'exceptions'>[]): void {
  if (routines.some((routine) => unreadableTiming(routine))) throw clientError('BAD_USER_INPUT', UNREADABLE_TIMING);
}

/**
 * Stored exceptions of a routine (`exceptions`), every kind, read one by one: an unreadable one is left out, the others kept.
 * @param {unknown} value Stored JSON.
 * @returns {RoutineException[]} Exceptions, by day of the rule.
 */
export function storedRoutineExceptions(value: unknown): RoutineException[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const parsed = routineExceptionSchema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

/**
 * What the occurrences of a routine are computed from, as its readers read it (its first time, rule and exceptions,
 * cases, moments, condition, « Ouverture »), with its parent and the fields of its « quand » it inherits: two routines
 * reading the same have the same occurrences, whatever the order of the keys of their stored JSON.
 * @param {RoutineTiming} routine Routine.
 * @returns {object} Timing, as plain data.
 */
function timingRead(routine: RoutineTiming): object {
  const read = {
    startDate: formatDay(routine.startDate),
    rule: storedRule(routine),
    cases: storedCases(routine),
    moments: storedMoments(routine),
    condition: storedCondition(routine),
    opens: readOpens(routine.opensOn ?? null),
    exceptions: storedRoutineExceptions(routine.exceptions),
    parentId: routine.parentId ?? null,
    inherited: ROUTINE_TIMING_FIELDS.filter((field) => marksInherited({ parentId: routine.parentId ?? null, inheritedFields: routine.inheritedFields ?? [] }, field)),
  };
  // Keys left undefined are not stored: dropped as JSON drops them.
  return JSON.parse(JSON.stringify(read)) as object;
}

/**
 * Whether a change leaves the occurrences of a routine as they are: same first time, repetition, exceptions, cases,
 * moments, condition and « Ouverture », same parent and same fields of its « quand » inherited (a label, people,
 * categories or links changed). Its occurrences, and those of the sub-routines going by it, then need no new check.
 * @param {RoutineTiming} before Routine as stored.
 * @param {RoutineTiming} after Routine as it will be saved (`timingOf`).
 * @returns {boolean} Same occurrences.
 */
export const sameRoutineTiming = (before: RoutineTiming, after: RoutineTiming): boolean => isDeepStrictEqual(timingRead(before), timingRead(after));

/**
 * Part of an occurrence of a routine coming from its rule, or from one of its cases due that day: its moments, with
 * the condition on calendar schedules, the « Ouverture » and the frequency they go by.
 */
interface OccurrencePiece {
  moments: RoutineSlot[];
  condition: SlotCondition | null;
  opens: RoutineOpens | null;
  frequency: Recurrence['frequency'];
}

/**
 * Parts of an occurrence of a routine: its rule; with cases, each case due that day (`routineCasesOn`), in the order of
 * the cases (several cases due the same day add up: the occurrence has the moments of each, each moment going by its
 * own case's condition and « Ouverture »).
 * @param {RoutineTiming} routine Routine (its « quand » as it goes).
 * @param {string} due Due day of the occurrence by its rule (its cases).
 * @returns {OccurrencePiece[]} Parts, in order; none: no case is due that day.
 */
function occurrencePieces(routine: RoutineTiming, due: string): OccurrencePiece[] {
  const cases = storedCases(routine);
  if (!cases.length) return [{ moments: storedMoments(routine), condition: storedCondition(routine), opens: readOpens(routine.opensOn), frequency: storedRule(routine)?.frequency ?? 'DAILY' }];
  return routineCasesOn(cases, formatDay(routine.startDate), due).map((item) => ({ moments: item.slots, condition: item.condition ?? null, opens: item.opens ?? null, frequency: item.recurrence.frequency }));
}

/**
 * Moments of an occurrence of a routine, at their ranks (the numbers of their ticks): those of its rule; with cases,
 * those of each case due that day, the first case's first (`routineCaseMomentsOn`).
 * @param {RoutineTiming} routine Routine (its « quand » as it goes).
 * @param {string} due Due day of the occurrence by its rule (its cases).
 * @returns {RoutineSlot[]} Moments.
 */
export function occurrenceMoments(routine: RoutineTiming, due: string): RoutineSlot[] {
  return occurrencePieces(routine, due).flatMap((piece) => piece.moments);
}

/**
 * Most days after its due day a window of a moment of a routine may reach (its rule and all its cases; a night: 1).
 * @param {RoutineTiming} routine Routine (its « quand » as it goes).
 * @returns {number} Days.
 */
export function routineReach(routine: RoutineTiming): number {
  const cases = storedCases(routine);
  const moments = cases.length ? cases.flatMap((item) => item.slots) : storedMoments(routine);
  return Math.max(0, ...moments.map(momentReach));
}

/**
 * Every moment of an occurrence of a routine (of its rule, or of each case due that day: `occurrencePieces`), in order,
 * with the windows of a day it can be done in: those its moment makes possible that day (`momentDayWindows`: each window
 * of the moment starting on a day of the occurrence, from the « Ouverture » of its rule or case, in full, also on the
 * days after its due day it reaches; an occurrence moved, `on`: the windows starting on its new day alone, for the
 * moments possible on its days of origin whatever their weekdays, `movedMoments`), kept to the hours the condition on
 * calendar schedules of its rule or case allows that day, out of the slots « Indisponible » (several windows where
 * slots cut it; none: not that day).
 * @param {RoutineTiming} routine Routine.
 * @param {string} due Due day of the occurrence by its rule (its cases).
 * @param {string} day Day.
 * @param {ScheduleContext} schedules Schedules.
 * @param {string} [on] Day it was moved to (its only day). Optional. Default = not moved.
 * @returns {{ moment: RoutineSlot, windows: MomentWindow[] }[]} Moments and their windows that day.
 */
export function momentWindows(routine: RoutineTiming, due: string, day: string, schedules: ScheduleContext, on?: string): { moment: RoutineSlot; windows: MomentWindow[]; starts: [string, string] | null }[] {
  const start = formatDay(routine.startDate);
  const pieces = occurrencePieces(routine, due);
  // The first day of each part: its « Ouverture » before its due day, not before the first time of the routine.
  const opens = pieces.map((piece) => routineOpeningDay(due, piece.opens, piece.frequency, start));
  // Moved: the moments possible on its days of origin, whatever their weekdays (`movedMoments`), over all its parts.
  const moved = on ? movedMoments(pieces.flatMap((piece) => piece.moments), pieces.flatMap((piece, index) => piece.moments.map(() => opens[index])), due) : null;
  // The occurrence opens with the first of its parts to open.
  const occurrenceOpen = opens.reduce((earliest, open) => (open < earliest ? open : earliest), due);
  const inOccurrence = day >= occurrenceOpen && day <= occurrenceLastDay(pieces.flatMap((piece) => piece.moments), due);
  let rank = 0;
  return pieces.flatMap((piece, index) => {
    const open = opens[index];
    // A day of the occurrence before the « Ouverture » of this part: its moments are not doable yet.
    if (!on && inOccurrence && day < open) {
      return piece.moments.map((stored) => {
        rank += 1;
        return { moment: stored, starts: null, windows: [] };
      });
    }
    const allowed = conditionWindows(piece.condition, (query) => schedules.slotsOn(query, day));
    // Moved: its new day alone (with the end of its windows on the days after). Else from its first day to its due day,
    // also on the days after it the windows of one of its parts reach (each moment kept to its own reach by
    // `momentDayWindows`); a day out of the occurrence (one of its ticks was done on): that day alone.
    const inside = inOccurrence && day >= open;
    const [first, last] = on ? [on, on] : inside ? [open, due] : [day, day];
    // Kept to the hours allowed, each part marked as the end of a window started the day before when it is; `starts`:
    // one of its windows starts that day (merged with those of the days before or not).
    const starts: [string, string] | null = day >= first && day <= last ? [first, last] : null;
    return piece.moments.map((stored) => {
      const moment = moved ? moved[rank] : stored;
      rank += 1;
      return {
        moment: moment ?? stored,
        starts,
        windows: moment ? momentDayWindows(moment, first, last, day).flatMap((window) => windowsAllowed(window, allowed).map((part): MomentWindow => (window.carried ? { ...part, carried: true } : part))) : [],
      };
    });
  });
}

/**
 * Time of the day kept to some windows: its hours from the start of the first to the end of the last of those starting
 * that day (the end of a night started the day before apart, `carried`), all of them in `windows`.
 * @param {T} slot Time of the day.
 * @param {TimeWindow[]} windows Windows it can be done in (at least one).
 * @returns {T & { windows: TimeWindow[] }} Time of the day with its windows.
 */
export const withinWindows = <T extends Pick<RoutineSlot, 'fromTime' | 'dueTime'>>(slot: T, windows: TimeWindow[]): T & { windows: TimeWindow[] } => {
  // The end of a window started the day before (a night) is apart from those starting this day: never one window
  // from the first to the last (00:00–06:00 and 22:00–midnight).
  const starting = windows.filter((window) => !(window as MomentWindow).carried);
  const own = starting.length ? starting : windows;
  return { ...slot, fromTime: own[0].fromTime, dueTime: own.at(-1)!.dueTime, windows };
};

/**
 * End of the window a moment starts on a day when it runs past midnight (a night « 22:00–06:00 »: the next day,
 * 06:00; « 08:30 for 2 days 3 h 30 » started Thursday, merged with those of the days before: Saturday 12:00): read only
 * when one of its windows starts that day (`starts`, `momentWindows`) and its hours that day run to midnight; the end of
 * the window merged with those of the other days (`momentWindowEnd`).
 * @param {RoutineSlot} moment Moment.
 * @param {Pick<RoutineSlot, 'dueTime'>} slot Its time of the day that day (`withinWindows`).
 * @param {[string, string] | null} starts First and due days of the occurrence when one of its windows starts that day; null: none.
 * @param {string} day Day.
 * @returns {{ endDays: number | null, endTime: string | null }} Days after that day its end is on, and its time there (null: midnight); none: `endDays` null.
 */
export function momentEndOn(moment: RoutineSlot, slot: Pick<RoutineSlot, 'dueTime'>, starts: [string, string] | null, day: string): { endDays: number | null; endTime: string | null } {
  const end = starts && slot.dueTime === null ? momentWindowEnd(moment, starts[0], starts[1], day) : null;
  return end ?? { endDays: null, endTime: null };
}

/**
 * Times of the day of an occurrence of a routine on one of its days: those of its rule (or of its case), kept to the
 * hours its condition on calendar schedules allows that day, out of the slots « Indisponible » (several windows where
 * slots cut them).
 * @param {RoutineTiming} routine Routine.
 * @param {string} due Due day of the occurrence (its case).
 * @param {string} day Day.
 * @param {ScheduleContext} schedules Schedules.
 * @param {string} [on] Day it was moved to (its only day, `momentWindows`). Optional. Default = not moved.
 * @returns {RoutineDaySlot[]} Times (none: not doable that day).
 */
export function dayMoments(routine: RoutineTiming, due: string, day: string, schedules: ScheduleContext, on?: string): RoutineDaySlot[] {
  return momentWindows(routine, due, day, schedules, on).flatMap(({ moment, windows, starts }, index) => {
    if (!windows.length) return [];
    const slot = withinWindows(moment, windows);
    return [{ ...slot, ...momentEndOn(moment, slot, starts, day), moment: index }];
  });
}

/**
 * Every moment of an occurrence of a routine, at its rank (the number its ticks keep): with its times of the day on the
 * first of some days it is allowed on (`dayMoments`), that day told (`windowsOn`); allowed on none of them, with its
 * own hours and no window.
 * @param {RoutineTiming} routine Routine.
 * @param {string} due Due day of the occurrence by its rule (its case).
 * @param {readonly string[]} days Days looked at, in order.
 * @param {ScheduleContext} schedules Schedules.
 * @param {string} [on] Day it was moved to (its only day, `momentWindows`). Optional. Default = not moved.
 * @returns {RoutineDaySlot[]} Times, one per moment, in order.
 */
export function occurrenceSlots(routine: RoutineTiming, due: string, days: readonly string[], schedules: ScheduleContext, on?: string): RoutineDaySlot[] {
  const moments = occurrenceMoments(routine, due);
  const found = new Map<number, RoutineDaySlot>();
  for (const day of days) {
    if (found.size === moments.length) break;
    for (const slot of dayMoments(routine, due, day, schedules, on)) if (!found.has(slot.moment)) found.set(slot.moment, { ...slot, windowsOn: day });
  }
  return moments.map((moment, index) => found.get(index) ?? { ...moment, windows: [], moment: index, endDays: null, endTime: null });
}

/**
 * Last day of an occurrence (from its due day back to its first day) with a time of the day its condition and the days
 * of its moments allow, out of the slots « Indisponible » (a day without condition, moment on some days only, nor slot
 * « Indisponible » always has one): its real due day.
 * @param {RoutineTiming} routine Routine.
 * @param {RoutineSpan} span Occurrence.
 * @param {ScheduleContext} schedules Schedules.
 * @returns {string | null} Day; null: no day has one (not doable).
 */
function lastDoableDay(routine: RoutineTiming, span: RoutineSpan, schedules: ScheduleContext): string | null {
  const cases = storedCases(routine);
  const moments = cases.length ? cases.flatMap((item) => item.slots) : storedMoments(routine);
  const limited = (cases.length ? cases.some((item) => constrains(item.condition)) : constrains(storedCondition(routine))) || moments.some((moment) => Boolean(moment.onWeekdays?.length));
  for (let day = span.end; day >= span.start; day = addDays(day, -1)) {
    if (!limited && !schedules.slotsOn({ unavailable: true }, day).length) return day;
    if (dayMoments(routine, span.end, day, schedules).length) return day;
  }
  return null;
}

/**
 * Occurrences of the rule, cases or schedules of a routine (its exceptions aside) overlapping a period, the doable
 * ones: each from its first day (its « Ouverture ») to its due day.
 * @param {RoutineTiming} routine Routine.
 * @param {string} from First day.
 * @param {string} to Last day.
 * @param {ScheduleContext} schedules Schedules.
 * @param {boolean} [pattern=false] Every day of its rule or cases, doable or not (its condition left aside). Optional.
 * @returns {RoutineSpan[]} Occurrences, by due day.
 */
export function ruleSpans(routine: RoutineTiming, from: string, to: string, schedules: ScheduleContext, pattern = false): RoutineSpan[] {
  const start = formatDay(routine.startDate);
  const first = from < start ? start : from;
  if (first > to) return [];
  const spans = new Map<string, RoutineSpan>();
  const cases = storedCases(routine);
  const reach = routineReach(routine);
  const rule = cases.length ? null : storedRule(routine);
  // Its cases, else its rule: each with its « Ouverture ».
  const sources = cases.length
    ? cases.map((item) => ({ frequency: item.recurrence.frequency, opens: item.opens, spans: (last: string) => routineCaseSpans(item, start, first, last) }))
    : rule
      ? [{ frequency: rule.frequency, opens: readOpens(routine.opensOn), spans: (last: string) => caseSpans({ start: null, rule, times: null }, start, first, last) }]
      : [];
  for (const { frequency, opens, spans: spansTo } of sources) {
    // An occurrence opening (« Ouverture ») within the period may be due after it.
    for (const span of spansTo(addDays(to, opensReach(opens)))) {
      const firstDay = routineOpeningDay(span.end, opens, frequency, start);
      const known = spans.get(span.end);
      // A day due in several cases is one occurrence, with the moments of each: it opens with the first of them to open.
      if (firstDay <= to && span.end >= first && (!known || firstDay < known.start)) {
        // Its last day: its due day, or the day its windows reach (read only when some moment reaches past a day).
        spans.set(span.end, { start: firstDay, end: span.end, last: known?.last ?? (reach ? occurrenceLastDay(occurrenceMoments(routine, span.end), span.end) : span.end) });
      }
    }
  }
  // One its condition leaves no moment to is not scheduled, unless already done (a time of the day ticked); each with
  // its real due day (the last day of it with a moment allowed).
  const ticked = (span: RoutineSpan) => routine.id !== undefined && Boolean(schedules.checked?.has(joinedKey(routine.id, span.end)));
  return [...spans.values()]
    .flatMap((span) => {
      if (pattern) return [span];
      const last = lastDoableDay(routine, span, schedules);
      return last || ticked(span) ? [{ ...span, due: last ?? span.end }] : [];
    })
    .sort((a, b) => a.end.localeCompare(b.end));
}

/**
 * Whether an exception of a day of a routine still applies: its day is one of its rule (or of its cases), doable there
 * or not (`liveExceptions`).
 * @param {RoutineTiming} routine Routine (its « quand » as it goes).
 * @param {ScheduleContext} schedules Schedules.
 * @param {RoutineException} move Exception of a day.
 * @returns {boolean} It applies.
 */
export const isLiveMove = (routine: RoutineTiming, schedules: ScheduleContext, move: RoutineException): boolean =>
  ruleSpans(routine, move.date, move.date, schedules, true).some((span) => span.end === move.date);

/**
 * Exceptions of a routine that still apply: those whose day is one of its rule (or of its cases), doable there or not
 * (an occurrence moved away keeps its exception when its day of origin no longer has a moment: a slot removed). An
 * exception left by a change of the rule (its day no longer due) is ignored: it neither removes nor adds an
 * occurrence; the writes read them alike (and keep the ignored ones as they are). A period « annulée » or « modifiée »
 * is read day by day (`changesByDay`).
 * @param {RoutineTiming} routine Routine (its « quand » as it goes).
 * @param {ScheduleContext} schedules Schedules.
 * @returns {RoutineException[]} Exceptions changing an occurrence alone (« annulée », « modifiée ») that apply, one per day.
 */
export function liveExceptions(routine: RoutineTiming, schedules: ScheduleContext): RoutineException[] {
  return remember(routine, schedules, 'liveExceptions', () => changesByDay(storedRoutineExceptions(routine.exceptions)).filter((move) => isLiveMove(routine, schedules, move)));
}


/**
 * Occurrences of a routine overlapping a period (both days included), by due day: those of its rule, cases or
 * schedules, without those moved away or cancelled (unless asked: then flagged), with those moved in (a day long);
 * one moved onto a day that has its own and kept apart is there besides it, identified by the day of its rule. An
 * archived routine keeps those started (opened) before the day it was archived, even due after it; none starting on
 * or after it.
 * @param {RoutineTiming} routine Routine.
 * @param {string} from First day.
 * @param {string} to Last day.
 * @param {ScheduleContext} [schedules] Schedules. Optional. Default = none.
 * @param {boolean} [withCancelled] The occurrences cancelled are kept, flagged (shown struck through). Optional. Default = left out.
 * @returns {(RoutineSpan & { cancelled?: boolean })[]} Occurrences, by due day.
 */
export function occurrenceSpansBetween(
  given: RoutineTiming,
  from: string,
  to: string,
  schedules: ScheduleContext = NO_SCHEDULES,
  withCancelled = false,
): RoutineOccurrenceSpan[] {
  const routine = occurrenceTiming(given, schedules);
  const archived = archivedOn(routine);
  const last = archived && archived <= to ? addDays(archived, -1) : to;
  if (last < from) return [];
  // By the day that identifies each occurrence: those moved away (merged into another, cancelled) leave their day
  // first, then those moved come in (one moved onto a day another one left is not taken away with it).
  // Those due before the period whose windows reach into it (a night due the day before) too.
  const reach = routineReach(routine);
  const rule = new Map<string, RoutineOccurrenceSpan>(ruleSpans(routine, addDays(from, -reach), last, schedules).map((span) => [span.end, { ...span, date: span.end }]));
  const spans = new Map(rule);
  const exceptions = liveExceptions(routine, schedules);
  for (const move of exceptions) spans.delete(move.date);
  for (const move of exceptions) {
    // Merged into the occurrence of its new day: that one stays as it is.
    if (move.merged) continue;
    const key = moveKey(move);
    const span = rule.get(move.date);
    // Moved: its new day, with the end of its windows on the days after.
    const to = exceptionDay(move);
    const reached = to && reach ? occurrenceLastDay(occurrenceMoments(routine, move.date), to) : to;
    if (to && reached && reached >= from && to <= last) spans.set(key, { start: to, end: to, last: reached, date: key, reason: move.reason ?? null });
    else if (!to && withCancelled && span) spans.set(move.date, { ...span, cancelled: true, reason: move.reason ?? null });
  }
  // Archived: those started (opened) before the day it was archived stay, even due after it.
  return [...spans.values()]
    .filter((span) => (span.last ?? span.end) >= from && (!archived || span.start < archived))
    .sort((a, b) => a.end.localeCompare(b.end) || a.date.localeCompare(b.date));
}
