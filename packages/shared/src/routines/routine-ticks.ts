import { dayIn, parisParts } from '../dates/days';
import { parisInstant } from '../dates/reminders';
import { windowsAllowed, type TimeWindow } from '../calendar/slot-conditions';
import { routineLateAt } from './routines';

/** Day (YYYY-MM-DD) and time (HH:MM) in Paris a time of the day of a routine was (or is said to be) done at. */
export interface RoutineDoneAt {
  day: string;
  time: string;
}

/** A time of the day of an occurrence to tick, as a « Faite le » form reads it. */
export interface RoutineTickTarget {
  /** Due day of its occurrence (YYYY-MM-DD). */
  dueDate: string;
  /** Its « dès » (HH:MM); null: none. */
  fromTime: string | null;
  /** Its « jusqu’à » (HH:MM); null: none. */
  dueTime: string | null;
}

/**
 * Day and time a « Faite le » form proposes to tick a time of the day of an occurrence: when it is scheduled (its
 * « jusqu’à », else its « dès ») on its due day, or on the day it is ticked from (a past day shown in « Ma journée »),
 * once that is past; else now, or the day it is ticked from at the time of now when that day is already past. Every day
 * and time is read in Paris.
 * @param {RoutineTickTarget} target Time of the day to tick.
 * @param {Date} now Now.
 * @param {string | null} [day] Day it is ticked from (a past day shown in « Ma journée »); null: its due day. Optional. Default = null.
 * @returns {RoutineDoneAt} Day and time proposed.
 */
export function routineTickPrefill({ dueDate, fromTime, dueTime }: RoutineTickTarget, now: Date, day: string | null = null): RoutineDoneAt {
  const current = parisParts(now);
  const target = day ?? dueDate;
  const scheduled = dueTime ?? fromTime;
  if (scheduled && parisInstant(target, scheduled).getTime() <= now.getTime()) return { day: target, time: scheduled };
  if (day && day < current.date) return { day, time: current.time };
  return { day: current.date, time: current.time };
}

/** An occurrence as a list of a day (« Ma journée », the badge of the menu) places it. */
export interface RoutineDayOccurrence {
  /** First day it can be done (its « Ouverture »), YYYY-MM-DD. */
  startDate: string;
  /** Due day, YYYY-MM-DD. */
  dueDate: string;
  /**
   * Last day it can be done on: its due day, or the day the last window of its moments started on its due day ends (a
   * night due Monday: Tuesday, with the end of the night). Optional. Default = `dueDate`.
   */
  lastDate?: string | null;
  /** Instant it is late from (the end of its last window allowed). Optional. Default = none: open all its last day. */
  lateFrom?: Date | string | null;
  /** Cancelled: not due, never shown by this rule. Optional. Default = false. */
  cancelled?: boolean;
}

/**
 * Last day an occurrence can be done on (`lastDate`, else its due day).
 * @param {Pick<RoutineDayOccurrence, 'dueDate' | 'lastDate'>} occurrence Occurrence.
 * @returns {string} Day (YYYY-MM-DD).
 */
const lastDayOf = (occurrence: Pick<RoutineDayOccurrence, 'dueDate' | 'lastDate'>): string => occurrence.lastDate ?? occurrence.dueDate;

/**
 * Whether the opening of an occurrence is over on a day: a day after its due day, once its last window has ended
 * (`lateFrom` at `now`: the end of a night runs on the next morning). « Ma journée » and the routines of the day of
 * the home page no longer show it (one never late, without a time of the day it must do, too).
 * @param {{ dueDate: string, lateFrom?: Date | string | null }} occurrence Its due day and the instant its last window ends.
 * @param {string} day Day (YYYY-MM-DD).
 * @param {Date} now Now.
 * @returns {boolean} Over.
 */
export const openingOver = (occurrence: { dueDate: string; lateFrom?: Date | string | null }, day: string, now: Date): boolean =>
  day > occurrence.dueDate && routineLateAt(occurrence.lateFrom, false, now);

/**
 * Whether an occurrence not done is open on a day: from its first day to its last day (`lastDate`), the days after its
 * due day (the end of a night) only until its last window has ended (`openingOver`).
 * @param {Pick<RoutineDayOccurrence, 'startDate' | 'dueDate' | 'lastDate' | 'lateFrom'>} occurrence Occurrence.
 * @param {string} day Day (YYYY-MM-DD).
 * @param {Date} now Now.
 * @returns {boolean} Open that day.
 */
export const openOn = (occurrence: Pick<RoutineDayOccurrence, 'startDate' | 'dueDate' | 'lastDate' | 'lateFrom'>, day: string, now: Date): boolean =>
  occurrence.startDate <= day && day <= lastDayOf(occurrence) && !openingOver(occurrence, day, now);

/**
 * Day (in Paris) a time of the day done shows on, wherever its occurrence is: the day it was done (« Ma journée », the
 * agenda).
 * @param {Date | string} doneAt When it was done (its tick).
 * @returns {string} Day (YYYY-MM-DD).
 */
export const momentDoneDay = (doneAt: Date | string): string => dayIn(typeof doneAt === 'string' ? new Date(doneAt) : doneAt);

/**
 * Whether a time of the day of an occurrence shows on a day (« Ma journée », the badge of the menu): once done, on the
 * day it was done (in Paris), whichever day that is; not done yet, on each day it is open, from its first day to its
 * last day (`lastDate`: the end of a night the day after its due day); never when the occurrence is cancelled.
 * @param {RoutineDayOccurrence} occurrence Occurrence.
 * @param {Date | string | null} doneAt When the time of the day was done (its tick); null: not done.
 * @param {string} day Day (YYYY-MM-DD).
 * @param {Date} [now] Now: the end of a night shows until its last window has ended. Optional. Default = now.
 * @returns {boolean} It shows that day.
 */
export function routineSlotShownOn(occurrence: RoutineDayOccurrence, doneAt: Date | string | null, day: string, now: Date = new Date()): boolean {
  if (occurrence.cancelled) return false;
  if (doneAt) return momentDoneDay(doneAt) === day;
  return openOn(occurrence, day, now);
}

/** Time of the day given to a time of the day ticked on a day without a time of its own, when that day is not today. */
export const ROUTINE_BULK_DEFAULT_TIME = '12:00';

/**
 * When a time of the day ticked in bulk « Faites le » a day was done: that day at its scheduled time (its
 * « jusqu’à », else its « dès »); without any, now on today and noon (`ROUTINE_BULK_DEFAULT_TIME`) another day; never
 * later than now (a time still to come is now). Every day and time is read in Paris.
 * @param {string} day Day chosen (YYYY-MM-DD).
 * @param {{ fromTime: string | null, dueTime: string | null }} slot Its times that day.
 * @param {Date} now Now.
 * @returns {Date} When it was done.
 */
export function routineBulkDoneAt(day: string, { fromTime, dueTime }: { fromTime: string | null; dueTime: string | null }, now: Date): Date {
  const scheduled = dueTime ?? fromTime;
  const at = scheduled ? parisInstant(day, scheduled) : day === parisParts(now).date ? now : parisInstant(day, ROUTINE_BULK_DEFAULT_TIME);
  return at.getTime() > now.getTime() ? now : at;
}

/** A routine as its groups read it: its parent, archived or not, a draft or not. */
export interface RoutineGroupMember {
  id: string;
  parentId: string | null;
  archived: boolean;
  /** A draft: it counts nowhere (neither in a day nor in its group). Optional. Default = false. */
  draft?: boolean;
}

/**
 * Routines that are groups: those with at least one sub-routine neither archived nor a draft. A group (a « parente »)
 * is a template its sub-routines follow, never a thing to do: never ticked, never late, its state of a day read from its
 * sub-routines (`routineGroupStatesOn`). Without any such sub-routine, a routine is an ordinary one again.
 * @param {readonly RoutineGroupMember[]} routines Routines of the workspace.
 * @returns {Set<string>} Ids of the groups.
 */
export function routineGroupIds(routines: readonly RoutineGroupMember[]): Set<string> {
  return new Set(routines.flatMap((routine) => (routine.parentId && !routine.archived && !routine.draft ? [routine.parentId] : [])));
}

/** A time of the day of an occurrence, as its tick reads it. */
export interface RoutineTickSlot {
  /** Its rank among the times of the day of the occurrence (0 first). */
  index: number;
  /** Not needed for the occurrence to be done. */
  optional: boolean;
  /** When it was ticked; null: not ticked. Optional. Default = null. */
  doneAt?: Date | string | null;
  /** Its « dès » (HH:MM). Optional. Default = null. */
  fromTime?: string | null;
  /** Its « jusqu’à » (HH:MM). Optional. Default = null. */
  dueTime?: string | null;
  /**
   * Windows it can be done in that day ([{ fromTime, dueTime }]); empty: its condition allows none that day (neither
   * listed nor counted that day, still to do for its occurrence to be done). Optional. Default = allowed.
   */
  windows?: unknown;
  /**
   * Possible on some day of its occurrence (`momentPossible` over the occurrence: its days, its condition); false: it
   * does not count, never required (its `windows` then read for a day). Optional. Default = possible.
   */
  possible?: boolean;
}

/**
 * Whether a time of the day can be done on the day its occurrence is read for (`windows` not empty).
 * @param {RoutineTickSlot} slot Time of the day.
 * @returns {boolean} Allowed that day.
 */
const allowedThatDay = (slot: { windows?: unknown }): boolean => !Array.isArray(slot.windows) || slot.windows.length > 0;

/**
 * Whether a time of the day of an occurrence is shown (« Ma journée » on a day, the agenda, the times of the occurrence
 * to change): done (it stays where it was done, even made impossible by a later change of the routine), or with a
 * window (`windows` not empty: the day read, else some day of the occurrence). A moment possible on no day of its
 * occurrence (the moment of Saturday in the occurrence of Tuesday) is never shown, cancelled or not.
 * @param {{ doneAt?: Date | string | null, windows?: unknown }} slot Time of the day.
 * @returns {boolean} Shown.
 */
export const routineMomentShown = (slot: { doneAt?: Date | string | null; windows?: unknown }): boolean => Boolean(slot.doneAt) || allowedThatDay(slot);

/** An occurrence of a routine with its times of the day and their ticks. */
export interface RoutineTickOccurrence extends RoutineDayOccurrence {
  routineId: string;
  /** Day that identifies it (YYYY-MM-DD). */
  date: string;
  slots: readonly RoutineTickSlot[];
  /** Of an archived routine (read only). Optional. Default = false. */
  archived?: boolean;
}

/**
 * Whether a time of the day of an occurrence is possible on some day of it (`windows` not empty; not given: possible).
 * @param {{ windows?: unknown }} slot Time of the day.
 * @returns {boolean} Possible.
 */
export const momentPossible = (slot: { windows?: unknown }): boolean => !Array.isArray(slot.windows) || slot.windows.length > 0;

/**
 * Times of the day of an occurrence possible in it (`possible` not false: possible on some day of it), each at its rank:
 * those that get a check. A moment of a day of the week its occurrence does not fall on (morning and evening on Monday,
 * noon on Saturday: the Saturday occurrence) is left out, as a case not due that day has none.
 * @template {{ possible?: boolean }} S
 * @param {readonly S[]} slots Times of the day of the occurrence, at their ranks.
 * @returns {S[]} Those possible in it, in order.
 */
export function possibleSlots<S extends { possible?: boolean }>(slots: readonly S[]): S[] {
  // eslint-disable-next-line no-restricted-syntax -- the one pick of the moments possible in an occurrence.
  return slots.filter((slot) => slot.possible !== false);
}

/**
 * Whether the times of the day of an occurrence are done, the one test of « faite »: at least one of them ticked, and
 * each required one ticked (an occurrence whose only moments are optional or impossible is done once one is ticked); a
 * moment possible on no day of the occurrence (`windows` empty: its condition or its days leave it none) does not count,
 * never required, never late, never reminded.
 * @param {readonly { optional: boolean, windows?: unknown }[]} slots Times of the day of the occurrence, at their ranks.
 * @param {(index: number) => boolean} ticked Whether the time at a rank is ticked.
 * @returns {boolean} Done.
 */
export function momentsDone(slots: readonly { optional: boolean; windows?: unknown }[], ticked: (index: number) => boolean): boolean {
  // eslint-disable-next-line no-restricted-syntax -- the one test of « faite ».
  return slots.some((_slot, index) => ticked(index)) && slots.every((slot, index) => ticked(index) || slot.optional || !momentPossible(slot));
}

/**
 * Whether an occurrence has a time of the day it must do: one neither optional nor possible on no day of it
 * (`momentPossible`). Without any (its moments all optional, or only optional ones possible), it is never late and
 * rings no reminder: it stays « À faire » until one is ticked (« Faite »).
 * @param {readonly { optional: boolean, windows?: unknown }[]} slots Times of the day of the occurrence, their windows those of the whole occurrence (not of one day).
 * @returns {boolean} A required time of the day.
 */
export const momentsRequired = (slots: readonly { optional: boolean; windows?: unknown }[]): boolean => slots.some((slot) => !slot.optional && momentPossible(slot));

/**
 * Instant an occurrence is late from, as its state reads it (`routineLateAt`, `routineStateAt`): none when it has no
 * time of the day it must do (`momentsRequired`: never late).
 * @param {Date | string | null | undefined} lateFrom Instant its last window ends (`occurrenceEnd`).
 * @param {readonly { optional: boolean, windows?: unknown }[]} slots Times of the day of the occurrence.
 * @returns {Date | string | null} Instant; null: never late.
 */
export const stateLateFrom = (lateFrom: Date | string | null | undefined, slots: readonly { optional: boolean; windows?: unknown }[]): Date | string | null =>
  lateFrom != null && momentsRequired(slots) ? lateFrom : null;

/**
 * Required times of the day of an occurrence (none: nothing to do): neither optional nor impossible in the occurrence
 * (`possible` false: possible on no day of it, it does not count).
 * @param {readonly RoutineTickSlot[]} slots Times of the day of the occurrence.
 * @returns {RoutineTickSlot[]} Required times of the day.
 */
function requiredSlots(slots: readonly RoutineTickSlot[]): RoutineTickSlot[] {
  return possibleSlots(slots).filter((slot) => !slot.optional);
}

/**
 * Day (in Paris) a time of the day was ticked; null: not ticked.
 * @param {RoutineTickSlot} slot Time of the day.
 * @returns {string | null} Day (YYYY-MM-DD).
 */
const tickDay = (slot: RoutineTickSlot): string | null => (slot.doneAt ? momentDoneDay(slot.doneAt) : null);

/**
 * Day (in Paris) an occurrence was done: the day of the last of its required times of the day ticked, once all are
 * (`requiredSlots`: those possible in the occurrence);
 * ticked before its first day (« Ouverture »), its first day.
 * @param {Pick<RoutineTickOccurrence, 'startDate' | 'slots'>} occurrence Occurrence, with its ticks.
 * @returns {string | null} Day (YYYY-MM-DD); null: not done, or without any required time of the day.
 */
export function routineDoneDay({ startDate, slots }: Pick<RoutineTickOccurrence, 'startDate' | 'slots'>): string | null {
  const days = requiredSlots(slots).map(tickDay);
  if (!days.length || days.some((day) => !day)) return null;
  const last = (days as string[]).sort().pop() as string;
  return last < startDate ? startDate : last;
}

/**
 * Whether an occurrence of a sub-routine counts for its group on a day: not done yet, on each day it is open, from its
 * first day (« Ouverture ») to its last day (`lastDate`: the end of a night the day after its due day), both included;
 * once done, on the day it was done only (`routineDoneDay`; neither the days of its window before, nor those after);
 * never when it is cancelled, nor without any required time of the day its condition allows that day (nothing to do
 * then; `windows` empty). The days after its due day, it no longer counts once late (`lateFrom` at `now`); on its
 * due day it counts all day.
 * @param {Pick<RoutineTickOccurrence, 'startDate' | 'dueDate' | 'lastDate' | 'lateFrom' | 'cancelled' | 'slots'>} occurrence Occurrence, with its ticks.
 * @param {string} day Day (YYYY-MM-DD).
 * @param {Date} [now] Now: the end of a night shows until its last window has ended. Optional. Default = now.
 * @returns {boolean} It counts that day.
 */
export function routineCountsOn(occurrence: Pick<RoutineTickOccurrence, 'startDate' | 'dueDate' | 'lastDate' | 'lateFrom' | 'cancelled' | 'slots'>, day: string, now: Date = new Date()): boolean {
  if (occurrence.cancelled || !openOn(occurrence, day, now) || !requiredSlots(occurrence.slots).some(allowedThatDay)) return false;
  const doneDay = routineDoneDay(occurrence);
  return doneDay === null || doneDay === day;
}

/**
 * Whether a time of the day of an occurrence is listed on a day (« Ma journée », the badge of the menu): a cancelled
 * occurrence on its due day; else once done, on the day it was done, not done yet on each day it is open (`routineSlotShownOn`);
 * cancelled or not, only when its condition allows it that day (`windows` not empty) or it is done: the same moments
 * as before its cancel, never one possible on no day of the occurrence.
 * @param {RoutineTickOccurrence} occurrence Occurrence.
 * @param {RoutineTickSlot} slot Time of the day.
 * @param {string} day Day (YYYY-MM-DD).
 * @param {Date} [now] Now: the end of a night shows until its last window has ended. Optional. Default = now.
 * @returns {boolean} Listed that day.
 */
export function routineSlotListedOn(occurrence: Pick<RoutineTickOccurrence, 'startDate' | 'dueDate' | 'lastDate' | 'lateFrom' | 'cancelled'>, slot: RoutineTickSlot, day: string, now: Date = new Date()): boolean {
  const shown = occurrence.cancelled ? occurrence.dueDate === day : routineSlotShownOn(occurrence, slot.doneAt ?? null, day, now);
  return shown && routineMomentShown(slot);
}

/** A moment of a group on a day: moment `index` of its sub-routines that count that day (`routineCountsOn`). */
export interface RoutineGroupMoment {
  index: number;
  /** Hours of the moment, those of the first sub-routine counting that day having it. */
  fromTime: string | null;
  dueTime: string | null;
  /** Ticked, that day or before, by every sub-routine counting that day having it as a required moment. */
  done: boolean;
}

/**
 * State of a group on a day, read from its sub-routines that count that day (`routineCountsOn`), present also through
 * the optional moments of its sub-routines listed that day.
 */
export interface RoutineGroupState {
  /**
   * Sub-routines that count that day (`routineCountsOn`; neither archived nor drafts; a sub-routine that is a group itself: one of
   * its own counting); 0: present through optional moments only (no progress).
   */
  counted: number;
  /** Those done (« 2/3 »: done / counted). */
  done: number;
  /**
   * Every sub-routine counting that day is done (none counting: each occurrence present through its optional moments
   * listed that day is done that day, on the whole occurrence: `momentsDone` of its times ticked that day or before).
   */
  complete: boolean;
  /** Its moments that day, by rank (required moments of its sub-routines only). */
  moments: RoutineGroupMoment[];
}

/** State of a member of a group on a day: whether it counts (else present through optional moments), done, and its moments. */
interface MemberState {
  counted: boolean;
  complete: boolean;
  moments: Map<number, RoutineGroupMoment>;
}

/**
 * Adds a required moment of a member to the moments of a group: done only when every member having it did it.
 * @param {Map<number, RoutineGroupMoment>} moments Moments gathered.
 * @param {RoutineGroupMoment} moment Moment of a member.
 * @returns {void}
 */
function gather(moments: Map<number, RoutineGroupMoment>, moment: RoutineGroupMoment): void {
  const known = moments.get(moment.index);
  moments.set(moment.index, known ? { ...known, done: known.done && moment.done } : { ...moment });
}

/**
 * Whether an occurrence is done on a day, read on the whole occurrence (`momentsDone`, as the table of the routines):
 * one of its times of the day ticked that day or before (one made impossible since by a change of its routine too),
 * and every required one possible in it (`possible`, on any day of the occurrence) ticked that day or before; a time
 * ticked later does not count that day.
 * @param {RoutineTickOccurrence} occurrence Occurrence.
 * @param {string} day Day (YYYY-MM-DD).
 * @returns {boolean} Done that day.
 */
function doneBy(occurrence: RoutineTickOccurrence, day: string): boolean {
  const { slots } = occurrence;
  // Possible on some day of the occurrence (`possibleSlots`), not by its windows of that day (a list of a day).
  const possible = new Set(possibleSlots(slots));
  return momentsDone(
    slots.map((slot) => ({ optional: slot.optional, windows: possible.has(slot) ? undefined : [] })),
    (index) => {
      const ticked = tickDay(slots[index]);
      return ticked !== null && ticked <= day;
    },
  );
}

/**
 * State on a day of every group (`routineGroupIds`) present that day, computed from its sub-routines, never stored:
 * - a sub-routine counts when it is neither archived nor a draft and one of its occurrences counts that day (`routineCountsOn`: not
 *   done, open that day (`openOn`: from its « Ouverture » to its last day, the end of a night until its last window
 *   has ended); done, on the day it was done only; a sub-routine that
 *   is a group itself: present that day); the others do not count;
 * - a group is present on a day when at least one of its sub-routines counts, or has an optional moment listed that
 *   day (`routineSlotListedOn`; it then goes under it, without counting) (absent from the map otherwise);
 * - a sub-routine is done when every required moment of each of its occurrences counting that day is ticked, that day
 *   or before (a moment ticked later: not done that day), optional moments aside, and those possible on no day of the
 *   occurrence (`possible` false: they do not count); a group when all those that count
 *   are (progress: done / counted); a group present through optional moments only, once each occurrence there is done
 *   that day, read on the whole occurrence (`doneBy`: `momentsDone` of its times ticked that day or before);
 * - moment M of a group is done when moment M of every sub-routine that counts and has M as a required moment is.
 * @param {readonly RoutineGroupMember[]} routines Routines of the workspace.
 * @param {readonly RoutineTickOccurrence[]} occurrences Their occurrences around that day, with their ticks.
 * @param {string} day Day (YYYY-MM-DD).
 * @param {Date} [now] Now: the end of a night shows until its last window has ended. Optional. Default = now.
 * @returns {Map<string, RoutineGroupState>} State of each group present that day, by id.
 */
export function routineGroupStatesOn(routines: readonly RoutineGroupMember[], occurrences: readonly RoutineTickOccurrence[], day: string, now: Date = new Date()): Map<string, RoutineGroupState> {
  const groups = routineGroupIds(routines);
  const children = new Map<string, RoutineGroupMember[]>();
  for (const routine of routines) if (routine.parentId && !routine.archived && !routine.draft) children.set(routine.parentId, [...(children.get(routine.parentId) ?? []), routine]);
  const countedOf = new Map<string, RoutineTickOccurrence[]>();
  // Routines with an optional moment listed that day (under their parent, without counting): whether each of those
  // occurrences is done that day, read on the whole occurrence as everywhere (`doneBy`).
  const optional = new Map<string, boolean>();
  for (const occurrence of occurrences) {
    const listed = occurrence.cancelled ? [] : occurrence.slots.filter((slot) => slot.optional && routineSlotListedOn(occurrence, slot, day, now));
    if (listed.length) optional.set(occurrence.routineId, (optional.get(occurrence.routineId) ?? true) && doneBy(occurrence, day));
    if (!routineCountsOn(occurrence, day, now)) continue;
    countedOf.set(occurrence.routineId, [...(countedOf.get(occurrence.routineId) ?? []), occurrence]);
  }
  const states = new Map<string, RoutineGroupState>();
  const memo = new Map<string, MemberState | null>();
  /**
   * State of a routine that day as a member of its group; null when it is not there (no occurrence counting nor optional moment listed, or a group absent).
   * @param {string} id Routine id.
   * @param {Set<string>} seen Groups being computed (a loop stops).
   * @returns {MemberState | null} State.
   */
  const stateOf = (id: string, seen: Set<string>): MemberState | null => {
    if (memo.has(id)) return memo.get(id) ?? null;
    if (seen.has(id)) return null;
    let state: MemberState | null = null;
    if (groups.has(id)) {
      const members = (children.get(id) ?? []).flatMap((child) => {
        const member = stateOf(child.id, new Set([...seen, id]));
        return member ? [member] : [];
      });
      if (members.length) {
        const counting = members.filter((member) => member.counted);
        const moments = new Map<number, RoutineGroupMoment>();
        for (const member of counting) for (const moment of member.moments.values()) gather(moments, moment);
        const done = counting.filter((member) => member.complete).length;
        // Present through optional moments only: done once each of them is (`doneBy`: read on the whole occurrence).
        const complete = counting.length ? done === counting.length : members.every((member) => member.complete);
        states.set(id, { counted: counting.length, done, complete, moments: [...moments.values()].sort((a, b) => a.index - b.index) });
        state = { counted: counting.length > 0, complete, moments };
      }
    } else {
      const counted = countedOf.get(id) ?? [];
      if (counted.length) {
        const moments = new Map<number, RoutineGroupMoment>();
        for (const occurrence of counted) {
          for (const slot of requiredSlots(occurrence.slots)) {
            const ticked = tickDay(slot);
            gather(moments, { index: slot.index, fromTime: slot.fromTime ?? null, dueTime: slot.dueTime ?? null, done: ticked !== null && ticked <= day });
          }
        }
        state = { counted: true, complete: [...moments.values()].every((moment) => moment.done), moments };
      } else if (optional.has(id)) state = { counted: false, complete: optional.get(id)!, moments: new Map() };
    }
    memo.set(id, state);
    return state;
  };
  for (const id of groups) stateOf(id, new Set());
  return states;
}

/** A routine as the list of a day reads it: its tree, its current occurrence and its times of the day. */
export interface RoutineDayRoutine<S extends RoutineTickSlot = RoutineTickSlot> extends RoutineGroupMember {
  /** Current occurrence (the day that identifies it); null: none. */
  currentDate: string | null;
  /** Due day of its current occurrence; null: none. */
  currentDueDate: string | null;
  /** Instant its current occurrence is late from (`occurrenceLateFrom`); null: none. Optional. Default = none. */
  currentLateFrom?: Date | string | null;
  /** Its current occurrence is done. */
  done: boolean;
  /** Times of the day of its current occurrence. */
  slots: readonly S[];
}

/** Current occurrence of a late routine, as the list of a day shows it. */
export interface RoutineLateOccurrence<S extends RoutineTickSlot = RoutineTickSlot> {
  routineId: string;
  date: string;
  dueDate: string;
  /** Last day it can be done on. Optional. Default = `dueDate`. */
  lastDate?: string | null;
  /** Instant it is late from. Optional. Default = none. */
  lateFrom?: Date | string | null;
  startDate: string;
  cancelled: false;
  archived: false;
  slots: S[];
}

/** A time of the day of an occurrence of a routine shown on a day. */
export interface RoutineDayEntry<R extends RoutineDayRoutine, O extends RoutineTickOccurrence> {
  routine: R;
  occurrence: O | RoutineLateOccurrence<R['slots'][number]>;
  slot: O['slots'][number] | R['slots'][number];
  /** Late: today, its current occurrence past due. */
  late: boolean;
  /** Windows it is placed by (a late one: those allowed today); null: its own. */
  windows: TimeWindow[] | null;
}

/** What the list of a day keeps of the routines. */
export interface RoutineDayOptions<R> {
  /** Today (YYYY-MM-DD). */
  today: string;
  /** Now: the late routines are those late at this instant (`routineLateAt`). Optional. Default = now. */
  now?: Date;
  /** Routines shown (a filter). Optional. Default = all. */
  shown?: (routine: R) => boolean;
  /**
   * Windows a late routine can be done in today (`itemWindowsOn`: its condition, the slots « Indisponible »); null: any
   * time. Optional. Default = no late routine listed.
   */
  allowedToday?: (routine: R) => TimeWindow[] | null;
}

/**
 * Times of the day of the routines a day shows (« Ma journée », the badge of the menu), each once: every time of the
 * day of an occurrence open that day (`routineSlotShownOn`: done, on the day it was done; not done, only when its
 * condition allows it that day: `windows` not empty), a cancelled occurrence on its due day; today, the required times
 * of the day not done of the current occurrence of a routine late now (`routineLateAt`: its last window ended),
 * kept to the hours `allowedToday` allows (none: not listed). Neither an archived routine (nor an archived
 * occurrence), nor a draft, nor a group (`routineGroupIds`: seen through its sub-routines).
 * @param {readonly R[]} routines Routines of the workspace.
 * @param {readonly O[]} occurrences Their occurrences around that day.
 * @param {string} day Day (YYYY-MM-DD).
 * @param {RoutineDayOptions<R>} options Today, the routines shown, the windows of the late ones.
 * @returns {RoutineDayEntry<R, O>[]} Times of the day, those of the occurrences first.
 */
export function routineDayEntries<R extends RoutineDayRoutine, O extends RoutineTickOccurrence>(
  routines: readonly R[],
  occurrences: readonly O[],
  day: string,
  { today, now = new Date(), shown = () => true, allowedToday }: RoutineDayOptions<R>,
): RoutineDayEntry<R, O>[] {
  const groups = routineGroupIds(routines);
  const byId = new Map(routines.map((routine) => [routine.id, routine]));
  const listed = (routine: R | undefined): routine is R => routine !== undefined && !routine.archived && !routine.draft && !groups.has(routine.id) && shown(routine);
  const entries: RoutineDayEntry<R, O>[] = [];
  const keys = new Set<string>();
  /**
   * Adds a time of the day once.
   * @param {RoutineDayEntry<R, O>} entry Time of the day.
   * @returns {void}
   */
  const add = (entry: RoutineDayEntry<R, O>) => {
    const key = `${entry.routine.id}:${entry.occurrence.date}:${entry.slot.index}`;
    if (keys.has(key)) return;
    keys.add(key);
    entries.push(entry);
  };
  // Today, the moments not done of the current occurrence of a routine late now are listed as late below (the end of
  // a night once past), not here.
  const lateNow = (routine: R) => day === today && Boolean(allowedToday) && routineLateAt(stateLateFrom(routine.currentLateFrom, routine.slots), routine.done, now);
  for (const occurrence of occurrences) {
    const routine = byId.get(occurrence.routineId);
    if (!listed(routine) || occurrence.archived) continue;
    const late = occurrence.date === routine.currentDate && !occurrence.cancelled && lateNow(routine);
    for (const slot of occurrence.slots) {
      // Its required moments not done: late, below; those done stay on the day they were done, its optional ones stay
      // here (never late).
      if (late && !slot.doneAt && !slot.optional) continue;
      if (routineSlotListedOn(occurrence, slot, day, now)) add({ routine, occurrence, slot, late: false, windows: null });
    }
  }
  if (day !== today || !allowedToday) return entries;
  for (const routine of routines) {
    // Late at this instant (a night due the day before: once it has ended), the one test of « En retard ».
    if (!listed(routine) || !routine.currentDate || !routine.currentDueDate || !lateNow(routine)) continue;
    const occurrence: RoutineLateOccurrence<R['slots'][number]> = {
      routineId: routine.id,
      date: routine.currentDate,
      dueDate: routine.currentDueDate,
      lateFrom: routine.currentLateFrom ?? null,
      startDate: routine.currentDate,
      cancelled: false,
      archived: false,
      slots: [...routine.slots],
    };
    const allowed = allowedToday(routine);
    for (const slot of routine.slots) {
      // A moment possible no day of its occurrence does not count: never late.
      if (slot.doneAt || slot.optional || !momentPossible(slot)) continue;
      const windows = windowsAllowed({ fromTime: slot.fromTime ?? null, dueTime: slot.dueTime ?? null }, allowed);
      if (windows.length) add({ routine, occurrence, slot, late: true, windows });
    }
  }
  return entries;
}
