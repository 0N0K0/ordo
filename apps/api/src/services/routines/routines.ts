import { forgetFilterValues } from '../workspaces/saved-filters';
import {
  atInWindow,
  conditionWithReference,
  routineFieldsGiven,
  DAY_MINUTES,
  timeToMinutes,
  addDays,
  timeOfDaySchema,
  inheritedExceptionRefusal,
  newOnBoundDays,
  ownExceptionsBeside,
  caseStart,
  changedList,
  crossedWeeks,
  dayTakenByExceptions,
  daysBetween,
  movedWeekdays,
  weeksChange,
  dayIn,
  daySchema,
  formatDay,
  isUnderOrSelf,
  mapById,
  exceptionLimitErrors,
  occurrenceChanges,
  exceptionEnd,
  exceptionKey,
  exceptionOverlapError,
  withDayApart,
  writtenFromList,
  normalizedExceptions,
  ruleApart,
  ruleExceptions,
  withExceptions,
  withoutExceptions,
  mergedAway,
  movedFrom,
  movedOccurrences,
  moveKey,
  designatesOccurrence,
  followedOccurrence,
  mergeRefusal,
  occurrenceDueDay,
  occurrenceDates,
  ruleEndedBefore,
  parseDay,
  previousMove,
  reaches,
  groupBy,
  readOpens,
  momentsInOpening,
  momentDaysInherited,
  momentsDone,
  momentsRequired,
  momentPossible,
  momentWithHours,
  momentDurationFits,
  formatDuration,
  type Recurrence,
  type RoutineBulkChanges as SharedBulkChanges,
  type RoutineCase,
  routineCasesOn,
  weekdayOfDate,
  routineCaseSpans,
  routineCaseMomentsOn,
  shiftedRoutineRule,
  earlierCases,
  shiftedRoutinePiece,
  cutRoutineBefore,
  shiftedDates,
  type RoutineInput,
  type RoutineInheritableField,
  type InheritingRoutine,
  emptyRoutineFields,
  ROUTINE_INHERITED_COLUMNS,
  effectiveRoutineTiming,
  inheritsTiming,
  OPENS_MISFIT,
  opensMisfits,
  routineRuleLimitError,
  occurrenceEnd,
  type TimeWindow,
  ROUTINE_INHERITABLE_FIELDS,
  routineBulkValues,
  timingHeirs,
  marksInherited,
  type RoutineException,
  exceptionDay,
  previousException,
  type RoutineMoveJoin,
  routineExceptionSchema,
  type RoutineMoveTimes,
  routineBulkDoneAt,
  routineMoveTimesSchema,
  routineSchema,
  type RoutineSlot,
  routineSlotSchema,
  type SlotCondition,
  weekdayOf,
  withMove,
  withMovedTimes,
  joinedKey,
  lastTicked,
  normalizedReminders,
  REMINDER_LOOKAHEAD_DAYS,
  readReminders,
  reminderDaysAhead,
  readDeadTimes,
  storedDeadTimes,
  conditionKinds,
  conditionScheduleIds,
  foreignSlotKindWorkspace,
  conditionCitesBirthdays,
  type RemindedRoutineSlot,
  reminderKey,
  reminderKindOf,
  routineHasHours,
  prunedExceptions,
  TREE_LOOP_MESSAGE,
  LINK_LOOP_MESSAGE,
} from '@ordo/shared';
import { deleteTreeItems, subtreeIds, topmostIds, type TreeItemRows } from '../core/trees';
import { refuseTimeSpent, releaseSubjectTime } from '../tasks/time-entries';
import { inTransaction, prisma, unscopedPrisma } from '../../db';
import { currentWorkspaceId, runInWorkspace } from '../../workspace-context';
import { assertBeneficiaries } from '../core/beneficiaries';
import { atPosition, BY_POSITION, moveBefore, nextPositionIn } from '../core/ordering';
import { Prisma, type Routine } from '../../generated/prisma/client';
import { usableCategoryIds } from '../categories/usable';
import { clientError, fieldError, notFound, orNotFound, parseInput, rethrowTimeout } from '../../graphql/errors';
import { scheduleRule } from '../calendar/work-schedules';
import { assertConditionSchedules, citesReference, conditionReplaced, hasUnavailableSlots, type ConditionReference, type ScheduleChange, type ScheduleEdit } from '../calendar/slot-conditions';
import type { PeopleChangeSettler } from '../calendar/birthdays';
import { assertProjectContributors, followProject } from '../people/contributors';
import { PARIS, parisToday } from '../../today';
import { allChecked, assertAllExist, assertExists, findOrNotFound } from '../core/lookup';
import { undoOnFailure } from '../core/undo';
import { archiveTree, BULK_ARCHIVE_TIMEOUT_ERROR, assertActive, assertNoneArchived, assertNotArchived, type CascadeRows, refuseArchived, findActive } from '../core/archive';
import { assertParentAllows, draftsAlongAgain, draftsOffTheirParent, NOT_DRAFT, refuseDraftsArchived, type DraftWrites } from '../core/drafts';
import { CATEGORY_ID, categoryIdsOf, connectIds, CONTRIBUTOR_ID, contributorIdsOf, idsChanged, linkedIds, linkRows, orderedPair, RELATION_ID, relationIdsOf, relinkRows, replaceLinkedRow } from '../core/relations';
import { linkedSavedCountdowns } from '../tasks/saved-countdowns';
import { loadProjectRootOf, outsideMovedTree, type ProjectRootOf } from '../projects/project-tree';
import { checkLinkedDocuments, LINKED_DOCUMENTS_SELECT, linkedDocumentIds } from '../projects/linked-documents';
import { toJson } from '../core/json';
import { readLinks } from '../core/links';
import { storedLocation } from '../core/geo';
import { placeLegacyComments, restoreComments, type CommentSnapshot, type GoneCommentOccurrences } from '../core/comments';
import { assertLossConfirmed, type AfterSave, type LostOccurrences } from '../core/occurrence-rows';
import { deleteGoneOccurrenceRows, lostOccurrences, occurrenceRowIds, putOccurrenceRows, remapOccurrenceRows } from '../calendar/occurrence-rows';
import { deleteMergedShoppingLinkNotes, mergedShoppingLinkNotes, noteMergedShoppingLinks, restoreMergedShoppingLinks, shoppingLinksMerged } from '../shopping/list-routines';
import {
  constrains,
  occurrenceSlots,
  isLiveMove,
  liveExceptions,
  loadScheduleContext,
  LOOK_DAYS,
  momentWindows,
  NEAR_DAYS,
  NO_SCHEDULES,
  occurrenceSpansBetween,
  routineReach,
  occurrenceTiming,
  remember,
  ruleSpans,
  storedCases,
  storedCaseRhythms,
  storedRhythm,
  storedCondition,
  storedMoments,
  storedRoutineExceptions,
  storedRule,
  type RoutineDaySlot,
  type RoutineOccurrenceSpan,
  type RoutineSpan,
  type RoutineTick,
  type RoutineTiming,
  type ScheduleContext,
  ticksOf,
  hasSubRoutines,
  LATEST_CHECKS,
  withinWindows,
  momentEndOn,
  sameRoutineTiming,
  assertTimingReadable,
} from './routine-occurrences';
import { changedRoutineInheritance, clearedRoutineInput, effectiveRoutineOf, freezeRoutineInheritance, inheritEqualRoutineValues, loadRoutineInheritance, assertNotBoundByParent, ownExceptionsData, parentExceptions, syncInheritedRoutineProjects, type StoredInheritingRoutine } from './routine-inheritance';
import { assertRhythmsOnly } from '../core/repetition';
import { PERSON_WORDS } from '../people/members';

/**
 * Current and next occurrences of a routine today (by due day): the current one is the oldest started on or before
 * today whose due day is not past (several started at once: an « Ouverture » of the day before on a daily rule), else
 * the last started; the next one the one after it (the first starting after today when none is current); then its exceptions (occurrences moved to another day or deleted).
 * Each is given by the day that identifies it (`moveKey`). Two due the same day (one moved there and kept apart): the
 * current one is the first not done yet, in the order of their days (the last once both are done), as its ticks tell
 * when the routine comes with its latest ones (`checks`, with those of its occurrences kept apart: `ticksOf`); else the
 * first. To take a tick away, the current one among them is the one ticked last (by when it was done: the one a tick
 * was just given to).
 * At an instant (now by default), an earlier occurrence whose last window still runs (a night due Monday, on Tuesday
 * 03:00) and that is not done stays the current one; the one opened that day is then the next one. On a day given
 * alone, the occurrences of that day.
 * @param {RoutineTiming & { checks?: readonly RoutineTick[] }} routine Routine (with its latest ticks, optional).
 * @param {string | Date} [at] Instant, or a day alone. Optional. Default = now.
 * @param {ScheduleContext} [schedules] Schedules. Optional. Default = none.
 * @param {boolean} [unticking] For a tick taken away. Optional. Default = false.
 * @returns {{ current: string | null, next: string | null }} Occurrences.
 */
export function occurrencesOf(
  given: RoutineTiming & { checks?: readonly RoutineTick[] },
  at: string | Date = new Date(),
  schedules: ScheduleContext = NO_SCHEDULES,
  unticking = false,
): { current: string | null; next: string | null } {
  // An archived routine has nothing due: nothing computed.
  if (given.archivedAt) return { current: null, next: null };
  const routine = occurrenceTiming(given, schedules);
  const checks = ticksOf(given, schedules);
  const now = typeof at === 'string' ? null : at;
  const today = typeof at === 'string' ? at : dayIn(at, PARIS);
  // To the minute: the fields of a request read the same.
  const minute = now ? String(Math.floor(now.getTime() / 60_000)) : '';
  return remember(routine, schedules, joinedKey('occurrences', today, minute, checks ? 'ticks' : '', unticking ? 'untick' : ''), () => {
    const start = formatDay(routine.startDate);
    /**
     * Occurrences of the rule alone around a day: looked for close to it first, further when none is there.
     * @param {string} day Day.
     * @returns {{ current: string | null, next: string | null }} Due days.
     */
    const compute = (day: string) => {
      const around = (days: number) => {
        const spans = ruleSpans(routine, addDays(day, -days), addDays(day, days), schedules);
        // Started ones overlapping (an « Ouverture » reaching the day before the next one is due): the oldest not past
        // its due day, else the last started; the next one is the one after it.
        const started = spans.filter((span) => span.start <= day);
        const current = started.find((span) => span.end >= day) ?? started.at(-1);
        const next = current ? spans[spans.indexOf(current) + 1] : spans.find((span) => span.start > day);
        return { current: current?.end ?? null, next: next?.end ?? null };
      };
      let found = around(NEAR_DAYS);
      // None close (a monthly or yearly rule, a pause…), unless the routine starts within those days: further.
      if (found.next === null || (found.current === null && start < addDays(day, -NEAR_DAYS))) found = around(LOOK_DAYS);
      // Once the rule has ended (no day of it after this one, doable or not), a past last occurrence is no longer due;
      // next ones its condition leaves no moment to keep the last doable one due.
      const ended = () => ruleSpans(routine, addDays(day, 1), addDays(day, LOOK_DAYS), schedules, true).length === 0;
      if (found.next === null && found.current !== null && found.current < day && ended()) found = { ...found, current: null };
      return found;
    };
    // Several due the same day: the first not done yet (their ticks), else the last; to take a tick away, the one ticked last.
    const ticks = checks?.map((check) => ({ date: formatDay(check.date), doneAt: check.doneAt?.getTime() })) ?? [];
    const pick = (dates: string[]) =>
      checks ? ((unticking ? lastTicked(dates, ticks) : undefined) ?? dates.find((date) => !occurrenceDone(routine, date, checks, schedules)) ?? dates.at(-1)!) : dates[0];
    const exceptions = liveExceptions(routine, schedules);
    const found = movedOccurrences(compute, exceptions, today, pick);
    if (!now || !found.current) return found;
    // An earlier one still running (its last window not ended) and not done stays current, the earliest first; to take
    // a tick away, the one ticked last.
    for (let back = routineReach(routine); back >= 1; back -= 1) {
      const earlier = movedOccurrences(compute, exceptions, addDays(today, -back), pick).current;
      if (!earlier || earlier >= found.current || occurrenceEndOf(routine, earlier, schedules).lateFrom.getTime() <= now.getTime()) continue;
      if (unticking) return { current: lastTicked([earlier, found.current], ticks) ?? found.current, next: found.next };
      if (checks && occurrenceDone(routine, earlier, checks, schedules)) continue;
      return { current: earlier, next: found.current };
    }
    return found;
  });
}

/**
 * Last day and instant an occurrence of a routine is late from (`occurrenceEnd`, Paris time): the end of the last of
 * its windows allowed (its condition, the slots « Indisponible »), from its real due day to the last day its moments
 * reach (« 08:00–09:00 »: 09:00; a night due Monday: Tuesday 06:00; a moved one with other hours: those hours, no
 * night after them); without any, the midnight after its real due day; on the « quand » it goes by (inherited too:
 * `occurrenceTiming`, which gives a routine already read as it goes back as it is).
 * @param {RoutineTiming} given Routine.
 * @param {string} date Day that identifies the occurrence.
 * @param {ScheduleContext} [schedules] Schedules. Optional. Default = none.
 * @param {RoutineSpan} [known] Its span when already found. Optional. Default = looked for.
 * @returns {{ last: string, lateFrom: Date }} Last day with a window, and the instant it is late from.
 */
export function occurrenceEndOf(given: RoutineTiming, date: string, schedules: ScheduleContext = NO_SCHEDULES, known?: RoutineSpan): { last: string; lateFrom: Date } {
  const routine = occurrenceTiming(given, schedules);
  return remember(routine, schedules, `end|${date}`, () => {
    const span = known ?? occurrenceOn(routine, date, schedules);
    const realDue = span?.due ?? span?.end ?? occurrenceDueDay(liveExceptions(routine, schedules), date);
    const slots = slotsOf(routine, date, schedules).map((slot) => ({ ...slot, done: false }));
    const days: { day: string; windows: TimeWindow[] }[] = [];
    for (let day = realDue; day <= (span?.last ?? realDue); day = addDays(day, 1)) days.push({ day, windows: slotsOnDay(routine, date, day, slots, schedules).flatMap((slot) => slot.windows) });
    return occurrenceEnd(realDue, days);
  });
}

/**
 * Whether an occurrence is done (`momentsDone`): at least one of its times of the day ticked, and each required one.
 * @param {RoutineTiming} routine Routine.
 * @param {string} date Occurrence (the day that identifies it).
 * @param {readonly { date: Date, slot: number }[]} checks Ticks of the routine.
 * @param {ScheduleContext} schedules Schedules.
 * @returns {boolean} Done.
 */
function occurrenceDone(routine: RoutineTiming, date: string, checks: readonly { date: Date; slot: number }[], schedules: ScheduleContext): boolean {
  const ticked = new Set(checks.filter((check) => formatDay(check.date) === date).map((check) => check.slot));
  const slots = slotsOf(routine, date, schedules);
  return momentsDone(slots, (index) => ticked.has(index));
}

/**
 * Occurrences of a routine overlapping a period (both days included), by the days that identify them (`moveKey`), in
 * the order of their due days.
 * @param {RoutineTiming} routine Routine.
 * @param {string} from First day.
 * @param {string} to Last day.
 * @param {ScheduleContext} [schedules] Schedules. Optional. Default = none.
 * @returns {string[]} Days, in order.
 */
export function occurrencesBetween(routine: RoutineTiming, from: string, to: string, schedules: ScheduleContext = NO_SCHEDULES): string[] {
  return occurrenceSpansBetween(routine, from, to, schedules).map((span) => span.date);
}

/**
 * Occurrence of a routine identified by a day (`moveKey`), if it has it: its span, on its due day.
 * @param {RoutineTiming} routine Routine.
 * @param {string} date Day that identifies it.
 * @param {ScheduleContext} [schedules] Schedules. Optional. Default = none.
 * @returns {RoutineOccurrenceSpan | undefined} Occurrence.
 */
export function occurrenceOn(routine: RoutineTiming, date: string, schedules: ScheduleContext = NO_SCHEDULES): RoutineOccurrenceSpan | undefined {
  const due = occurrenceDueDay(liveExceptions(occurrenceTiming(routine, schedules), schedules), date);
  return occurrenceSpansBetween(routine, due, due, schedules).find((span) => span.date === date);
}

/**
 * Due day of the occurrence of a routine identified by a day (the day it was moved to when kept apart, else itself).
 * @param {RoutineTiming} routine Routine.
 * @param {string} date Day that identifies it.
 * @param {ScheduleContext} [schedules] Schedules. Optional. Default = none.
 * @returns {string} Due day.
 */
export const occurrenceDueDayOf = (routine: RoutineTiming, date: string, schedules: ScheduleContext = NO_SCHEDULES): string =>
  occurrenceDueDay(liveExceptions(occurrenceTiming(routine, schedules), schedules), date);

/**
 * Whether a routine has the occurrence identified by a day (`moveKey`).
 * @param {RoutineTiming} routine Routine.
 * @param {string} date Day that identifies it.
 * @param {ScheduleContext} [schedules] Schedules. Optional. Default = none.
 * @returns {boolean} It has it.
 */
export const hasOccurrence = (routine: RoutineTiming, date: string, schedules: ScheduleContext = NO_SCHEDULES): boolean => occurrenceOn(routine, date, schedules) !== undefined;

/**
 * Day an occurrence shows on: its due day once past, today while it runs, its first day before.
 * @param {RoutineSpan} span Occurrence.
 * @param {string} today Today.
 * @returns {string} Day.
 */
export const shownDay = (span: RoutineSpan, today: string) => (span.end < today ? span.end : span.start <= today ? today : span.start);

/**
 * First occurrence of a routine (looked for over ten years from its start; exceptions included), by due day.
 * @param {RoutineTiming} routine Routine.
 * @param {ScheduleContext} [schedules] Schedules. Optional. Default = none.
 * @returns {string | null} Day, null without any.
 */
export function firstOccurrence(given: RoutineTiming, schedules: ScheduleContext = NO_SCHEDULES): string | null {
  const routine = occurrenceTiming(given, schedules);
  return remember(routine, schedules, 'first', () => firstOccurrenceOf(routine, schedules));
}

/**
 * First occurrence of a routine: within its first days, else year by year (over ten years).
 * @param {RoutineTiming} routine Routine with its schedule.
 * @param {ScheduleContext} schedules Schedules.
 * @returns {string | null} Day, null without any.
 */
function firstOccurrenceOf(routine: RoutineTiming, schedules: ScheduleContext): string | null {
  let from = formatDay(routine.startDate);
  const [soon] = occurrencesBetween(routine, from, addDays(from, NEAR_DAYS), schedules);
  if (soon) return soon;
  for (let year = 0; year < 10; year += 1) {
    const to = addDays(from, 365);
    const [first] = occurrencesBetween(routine, from, to, schedules);
    if (first) return first;
    from = addDays(to, 1);
  }
  return null;
}

/**
 * Last occurrence of a routine due on or before a day (looked for year by year, over ten years back; exceptions included).
 * @param {RoutineTiming} routine Routine.
 * @param {string} day Day.
 * @param {ScheduleContext} [schedules] Schedules. Optional. Default = none.
 * @returns {string | null} Day, null without any.
 */
export function lastOccurrenceBefore(given: RoutineTiming, day: string, schedules: ScheduleContext = NO_SCHEDULES): string | null {
  const routine = occurrenceTiming(given, schedules);
  const start = formatDay(routine.startDate);
  let to = day;
  for (let year = 0; year < 10 && to >= start; year += 1) {
    const from = addDays(to, -365);
    const last = occurrencesBetween(routine, from, to, schedules).filter((due) => due <= day).at(-1);
    if (last) return last;
    to = addDays(from, -1);
  }
  return null;
}

/**
 * Times of the day of a routine on an occurrence (by due day of its rule): each of its moments at its rank, with its
 * hours on the day it shows (today while it runs), else on the first day of its opening it is allowed on
 * (`occurrenceSlots`).
 * @param {RoutineTiming} routine Routine.
 * @param {string} due Due day of the occurrence.
 * @param {ScheduleContext} schedules Schedules.
 * @param {string} today Today.
 * @returns {RoutineDaySlot[]} Times, one per moment.
 */
function ruleSlotsOn(routine: RoutineTiming, due: string, schedules: ScheduleContext, today = parisToday()): RoutineDaySlot[] {
  const span = ruleSpans(routine, due, due, schedules).find((item) => item.end === due) ?? { start: due, end: due };
  const shown = shownDay(span, today);
  const days = [shown];
  for (let day = span.start; day <= span.end; day = addDays(day, 1)) if (day !== shown) days.push(day);
  return occurrenceSlots(routine, due, days, schedules);
}

/**
 * Times of the day of a routine on an occurrence: those of its rule on its own due day (a moved occurrence keeps
 * them, on the day it goes to), with those its exception changes.
 * @param {RoutineTiming} routine Routine.
 * @param {string | null} occurrence Due day of the occurrence.
 * @param {ScheduleContext} [schedules] Schedules. Optional. Default = none.
 * @returns {RoutineDaySlot[]} Times, one per moment at its rank (the number of its ticks); none: no occurrence.
 */
export function slotsOf(given: RoutineTiming, occurrence: string | null, schedules: ScheduleContext = NO_SCHEDULES): RoutineDaySlot[] {
  if (!occurrence) return [];
  const routine = occurrenceTiming(given, schedules);
  return remember(routine, schedules, `slots|${occurrence}`, () => slotsOn(routine, occurrence, schedules));
}

/** Occurrence of a routine its reminders ring for. */
export interface RoutineReminderOccurrence {
  /** Day that identifies the occurrence: its due day, or the day of its rule when moved and kept apart. */
  date: string;
  /** Its real due day (the last day of it that its condition allows a moment on): the day of its reminders from the end. */
  dueDate: string;
  /** Its first day (« Ouverture »). */
  day: string;
  /**
   * First day of its opening its condition allows one of its required times of the day not ticked on (`firstShownDay`): the day
   * its reminders counted from the opening ring on or count from (« À HH:MM », « N jours avant », « avant » the start or
   * the end of the opening); null: none (those do not ring).
   */
  firstDay: string | null;
  /** Its required times of the day not ticked (an optional one never rings) allowed on `firstDay`, with their hours that day (those « avant » the opening ring for). */
  openingSlots: RemindedRoutineSlot[];
  /**
   * Its required times of the day not ticked (an optional one never rings) allowed on its real due day, with their hours that day (« dès », « jusqu'à »): the
   * shared `routineSlotAnchors` gives the moments its reminders « N min avant » its due day count from.
   */
  slots: RemindedRoutineSlot[];
}

/**
 * Time of the day of an occurrence as its reminders read it on a day: its rank and its hours that day (those of the
 * windows starting that day); one running past midnight (a night « 22:00–06:00 », `momentEndOn`) ends with its window,
 * the day after (`endDays`): its reminders « avant » the end count from 06:00 the next day. Its key stays its rank.
 * @param {RoutineDaySlot & { index: number }} slot Time of the day.
 * @returns {RemindedRoutineSlot} Time of the day.
 */
const remindedSlot = ({ index, fromTime, dueTime, endDays, endTime }: RoutineDaySlot & { index: number }): RemindedRoutineSlot =>
  // Ending at a midnight: 00:00 the day after.
  endDays ? { slot: index, fromTime, dueTime: endTime ?? '00:00', endDays: endTime ? endDays : endDays + 1 } : { slot: index, fromTime, dueTime };

/**
 * Occurrences the reminders of a routine ring for: its current one while not done and its next one (a reminder up to 24
 * hours before may ring before it opens), each with its first day (« Ouverture »), the first day of its opening it
 * shows on (`firstShownDay`), and its required times of the day not ticked (an optional one never rings), with their hours (a time without any hour too: from
 * 00:00 to midnight).
 * With reminders « N jours avant » (`ahead` days at most), also the later occurrences that open within those days.
 * An archived routine has none (no occurrence), nor a routine that has sub-routines neither archived nor drafts (a group: its
 * sub-routines ring theirs, at the times they inherit from it).
 * @param {RoutineTiming & { checks: { date: Date, slot: number }[] }} routine Routine with its latest checks.
 * @param {ScheduleContext} [schedules] Schedules. Optional. Default = none.
 * @param {number} [ahead] Most days before of its reminders « N jours avant ». Optional. Default = 0.
 * @returns {RoutineReminderOccurrence[]} Occurrences.
 */
export function reminderOccurrences(routine: RoutineTiming & { checks: { date: Date; slot: number }[] }, schedules: ScheduleContext = NO_SCHEDULES, ahead = 0): RoutineReminderOccurrence[] {
  if (hasSubRoutines(routine.id, schedules)) return [];
  const { current, next } = occurrencesOf(routine, undefined, schedules);
  const today = parisToday();
  const last = addDays(today, ahead);
  // Later occurrences opening within the days of the reminders « N jours avant ».
  const later =
    ahead > 0 && next
      ? occurrenceSpansBetween(routine, addDays(next, 1), addDays(last, REMINDER_LOOKAHEAD_DAYS), schedules)
          .filter((span) => span.start <= last)
          .map((span) => span.date)
      : [];
  // Each occurrence once: one kept apart, due after the day of its rule, overlaps the later days too.
  return [...new Set([current, next, ...later])].flatMap((due) => {
    if (!due) return [];
    // Its own ticks, whichever it is (at 03:00 the next one may be ticked already).
    const ticked = new Set((ticksOf(routine, schedules) ?? []).filter((check) => formatDay(check.date) === due).map((check) => check.slot));
    const slots = slotsOf(routine, due, schedules);
    // A done occurrence (`momentsDone`: one time at least ticked, and every required one) rings no more; one without a
    // time of the day it must do (`momentsRequired`: optional ones only) never rings.
    if (!momentsRequired(slots) || momentsDone(slots, (index) => ticked.has(index))) return [];
    const span: RoutineSpan = occurrenceOn(routine, due, schedules) ?? { start: due, end: due };
    // Its times of the day still to ring: neither ticked nor optional (an optional one never rings).
    const open = slots.flatMap((slot, index) => (ticked.has(index) || slot.optional ? [] : [{ ...slot, index, done: false }]));
    const first = firstShownDay(routine, due, span, open, schedules);
    // Its real due day, with the times of the day allowed that day (at their hours that day).
    const dueDay = span.due ?? span.end;
    return [
      {
        date: due,
        dueDate: dueDay,
        day: span.start,
        firstDay: first?.day ?? null,
        slots: slotsOnDay(routine, due, dueDay, open, schedules)
          .filter((slot) => slot.windows.length)
          .map(remindedSlot),
        openingSlots: first?.slots.map(remindedSlot) ?? [],
      },
    ];
  });
}

/**
 * A routine as its reminders are planned (`routineRings`, the same for the app and the server): its reminders read, its
 * current occurrence, the occurrences they ring for (`reminderOccurrences`, with those of its « N jours avant »), and
 * the times of the day of its current one possible in it (one possible on no day of it is never reminded).
 * @template {Routine & { checks: RoutineTick[] }} R
 * @param {R} routine Routine with its latest ticks (`LATEST_CHECKS`).
 * @param {ScheduleContext} [schedules] Schedules. Optional. Default = none.
 * @returns {object} The routine, with what its reminders are planned from.
 */
export function remindedRoutine<R extends Routine & { checks: RoutineTick[] }>(routine: R, schedules: ScheduleContext = NO_SCHEDULES) {
  const reminders = readReminders(routine.reminders);
  const currentDate = occurrencesOf(routine, undefined, schedules).current;
  return {
    ...routine,
    archived: false,
    reminders,
    currentDate,
    reminderOccurrences: reminderOccurrences(routine, schedules, reminderDaysAhead(reminders)),
    slots: slotsOf(routine, currentDate, schedules)
      .map((slot, index) => ({ index, ...slot }))
      .filter(momentPossible),
  };
}

/**
 * Where an occurrence of a routine comes from: the day of its rule, its due day, and its exception moving it to a day
 * (none: not moved).
 * @param {readonly RoutineException[]} exceptions Exceptions that apply (`liveExceptions`).
 * @param {string} occurrence Day that identifies the occurrence.
 * @returns {{ date: string, due: string, move: RoutineException | undefined }} Origin.
 */
function occurrenceOrigin(exceptions: readonly RoutineException[], occurrence: string): { date: string; due: string; move: RoutineException | undefined } {
  const date = movedFrom(exceptions, occurrence);
  return { date, due: occurrenceDueDay(exceptions, occurrence), move: exceptions.find((item) => item.date === date && exceptionDay(item) !== null && moveKey(item) === occurrence) };
}

/**
 * Times of the day of an occurrence of a routine as one of the days it is open shows them (the list of a day: « Ma
 * journée », the badge of the menu): those of the occurrence (`slotsOf`, their ranks kept), each kept to the hours its
 * condition on calendar schedules allows that day, out of the slots « Indisponible » (several windows where slots cut
 * it); one without any window that day, not ticked, has none (`windows` empty: neither listed nor counted that day, but
 * still to do for the occurrence to be done); a ticked one stays as it is (it shows on the day it was done). An
 * occurrence moved keeps its own on its new day, and on the days after it, the end of the windows started that day.
 * @param {RoutineTiming} given Routine.
 * @param {string} occurrence Day that identifies the occurrence.
 * @param {string} day Day shown.
 * @param {readonly S[]} slots Its times of the day (`slotsOf`), with their ticks.
 * @param {ScheduleContext} [schedules] Schedules. Optional. Default = none.
 * @returns {S[]} Times of the day that day.
 */
export function slotsOnDay<S extends RoutineDaySlot & { done: boolean }>(given: RoutineTiming, occurrence: string, day: string, slots: readonly S[], schedules: ScheduleContext = NO_SCHEDULES): S[] {
  const routine = occurrenceTiming(given, schedules);
  const { date, due, move } = occurrenceOrigin(liveExceptions(routine, schedules), occurrence);
  const moved = Boolean(move) || date !== due;
  // Moved: its own on its new day; the days after, the end of its windows started that day.
  if (moved && day === due) return [...slots];
  const windows = momentWindows(routine, date, day, schedules, moved ? due : undefined);
  return slots.map((slot) => {
    if (slot.done) return slot;
    const { moment, windows: allowed = [], starts = null } = windows[slot.moment] ?? {};
    // Moved, the days after its new day: only the end of a window started that day (none for hours its exception changed).
    if (!moment || !allowed.length || (moved && !slot.endDays)) return { ...slot, windows: [], endDays: null, endTime: null, windowsOn: null };
    const within = withinWindows(slot, allowed);
    return { ...within, ...momentEndOn(moment, within, starts, day), windowsOn: day };
  });
}

/**
 * First day of the opening of an occurrence of a routine some of the times of the day given can be done on
 * (`slotsOnDay`; for its reminders: its required ones not ticked), with those times that day (their hours that day).
 * @param {RoutineTiming} routine Routine.
 * @param {string} occurrence Day that identifies the occurrence.
 * @param {RoutineSpan} span Occurrence: its first day to its due day.
 * @param {readonly S[]} slots Its times of the day (`slotsOf`), with their ranks.
 * @param {ScheduleContext} [schedules] Schedules. Optional. Default = none.
 * @returns {{ day: string, slots: S[] } | null} Day and times allowed that day; null: none.
 */
function firstShownDay<S extends RoutineDaySlot & { done: boolean; index: number }>(
  routine: RoutineTiming,
  occurrence: string,
  span: RoutineSpan,
  slots: readonly S[],
  schedules: ScheduleContext = NO_SCHEDULES,
): { day: string; slots: S[] } | null {
  for (let day = span.start; day <= span.end; day = addDays(day, 1)) {
    const allowed = slotsOnDay(routine, occurrence, day, slots, schedules).filter((slot) => slot.windows.length);
    if (allowed.length) return { day, slots: allowed };
  }
  return null;
}

/**
 * Times of the day of a routine on an occurrence, computed.
 * @param {RoutineTiming} routine Routine.
 * @param {string} occurrence Due day of the occurrence.
 * @param {ScheduleContext} schedules Schedules.
 * @returns {RoutineDaySlot[]} Times.
 */
function slotsOn(routine: RoutineTiming, occurrence: string, schedules: ScheduleContext): RoutineDaySlot[] {
  const { date, due, move } = occurrenceOrigin(liveExceptions(routine, schedules), occurrence);
  const base = date === due ? ruleSlotsOn(routine, date, schedules) : occurrenceSlots(routine, date, [due], schedules, due);
  return withMovedTimes(base, move?.times ?? null).map((slot, index) =>
    slot.fromTime === base[index]?.fromTime && slot.dueTime === base[index]?.dueTime ? slot : { ...slot, windows: [{ fromTime: slot.fromTime, dueTime: slot.dueTime }], endDays: null, endTime: null, windowsOn: null },
  );
}

// Routines --------------------------------------------------------------------------------------------------------

/**
 * Routines related to a routine (« Relative à », both ways).
 * @param {{ relationsA: { routineBId: string }[], relationsB: { routineAId: string }[] }} routine Routine with its relations.
 * @returns {string[]} Ids.
 */
const relatedOf = (routine: { relationsA: { routineBId: string }[]; relationsB: { routineAId: string }[] }) => [
  ...routine.relationsA.map((relation) => relation.routineBId),
  ...routine.relationsB.map((relation) => relation.routineAId),
];

/** Relations of a routine, as loaded for `relatedOf`. */
const RELATIONS = { relationsA: { select: { routineBId: true } }, relationsB: { select: { routineAId: true } } } as const;

/**
 * Keeps the links of a routine (required or related routines) inside its project tree, as those of a task: a link newly
 * given to a routine of another tree is refused; one it had already stays while its tree does not change, and is
 * dropped when it moves to another tree (as a task transferred).
 * @param {string[]} ids Routines linked.
 * @param {readonly string[]} previous Those it had (an undo moving it back to another tree: all those given).
 * @param {boolean} moved Its project tree changes.
 * @param {(id: string) => boolean} outside Whether a routine is out of its new tree.
 * @param {string} field Field of the error.
 * @param {boolean} withProject It has a project (for the message).
 * @returns {string[]} Links kept.
 */
function keptInTree(ids: string[], previous: readonly string[], moved: boolean, outside: (id: string) => boolean, field: string, withProject: boolean): string[] {
  if (ids.some((other) => outside(other) && !previous.includes(other))) {
    throw fieldError(field, withProject ? 'Les routines liées doivent appartenir au même projet ou à l’un de ses sous-projets.' : 'Une routine sans projet ne se lie qu’à des routines sans projet.');
  }
  return moved ? ids.filter((other) => !outside(other)) : ids;
}

/** How a routine is saved, beyond its input. */
export interface RoutineSaveOptions {
  /**
   * Undo giving back former values: archived ones accepted, reminders « avant » given back to a routine without hours
   * accepted (they were stored before), links and documents out of the tree of the project it moves back to dropped
   * instead of refused. Every other check is made. Optional. Default = false.
   */
  restoring?: boolean;
  /**
   * Undo only: it was a draft along with the parent it is given back under, and is so again when both still are drafts
   * (`draftsAlongAgain`). Optional. Default = false.
   */
  draftByCascade?: boolean;
  /**
   * Routines moved to its new project along with it (a selection changed at once): counted in that project, so the
   * links with them stay, as in a transfer of tasks. Optional. Default = none.
   */
  movedWith?: readonly string[];
  /**
   * Occurrences its new rule makes disappear, with comments, started checklists or links with events, confirmed (`assertLossConfirmed`): false
   * refuses while some would be lost, true deletes those comments, checklists and links with events once it is saved. Optional. Default = not checked (internal changes).
   */
  confirmLoss?: boolean;
  /**
   * Routine a new one is a copy of: the former links of that routine out of the project tree of the copy (kept by it
   * until it moves) are left out of the copy instead of refused. Optional. Default = not a copy.
   */
  copyOf?: string | null;
  /**
   * Its dependencies were checked for loops already, against the final state of the whole selection saved with it
   * (`assertNoDependencyLoop`): not checked again against the routines as they are now. Optional. Default = checked.
   */
  loopsChecked?: boolean;
  /** Fields emptied on purpose (« Vider »): its exceptions emptied, all of them (`savedExceptions`). Optional. Default = none. */
  clear?: readonly RoutineInheritableField[] | null;
  /**
   * Fields of the input a patch touches (`patchRoutine`: those given, and those of the fields made inherited again or
   * emptied): only what they touch is read again and checked (the routines and projects of the workspace for its
   * parent, project and links; their inheritance for its « quand »; its exceptions), the other fields being as stored.
   * Optional. Default = every field (a whole routine saved).
   */
  touched?: ReadonlySet<string>;
  /**
   * Saved as a sub-routine following its parent to another project (`followInheritedProject`): the stored projects of
   * the routines inheriting theirs are synced by the parent, once all of them are saved (a sub-routine saved later
   * still has its former project, so its links out of the new tree are cut too). Optional. Default = synced after it.
   */
  followingParent?: boolean;
}

/** Fields of the input that move a routine in its trees (parent, project, links to other routines, documents of projects). */
const TREE_KEYS = ['parentId', 'projectId', 'requiredIds', 'relatedIds', 'projectResourceIds'] as const;

/** Fields of the input of its « quand »: its occurrences, those of its sub-routines and its exceptions follow them. */
const WHEN_KEYS = ['parentId', 'startDate', 'recurrence', 'cases', 'moments', 'fromTime', 'dueTime', 'slotCondition', 'opensOn', 'exceptions', 'scheduleIds', 'excludedScheduleIds'] as const;

/**
 * Whether a save touches one of some fields of the input (every one for a whole routine saved).
 * @param {Pick<RoutineSaveOptions, 'touched'>} options Save options.
 * @param {readonly string[]} keys Fields.
 * @returns {boolean} One of them touched.
 */
const touches = ({ touched }: Pick<RoutineSaveOptions, 'touched'>, keys: readonly string[]): boolean => !touched || keys.some((key) => touched.has(key));

/**
 * Fields of the input a patch touches: those given, the columns of the fields it makes inherited again or empties, and
 * those the patch changes along with them (`patchedInput`: cases dropped by a repetition of its own, moments kept to
 * its days…).
 * @param {Partial<RoutineInput>} changes Fields given.
 * @param {RoutineInheritanceChange} inheritance Fields made inherited again, emptied.
 * @param {RoutineInput} current Routine as stored (`inputOf`).
 * @param {RoutineInput} input Routine once patched (`patchedInput`).
 * @returns {Set<string>} Fields.
 */
export function patchTouched(changes: Partial<RoutineInput>, { inherit, clear }: RoutineInheritanceChange, current: RoutineInput, input: RoutineInput): Set<string> {
  const fields = [...(inherit ?? []), ...(clear ?? [])];
  return new Set([
    ...Object.keys(changes).filter((key) => changes[key as keyof RoutineInput] !== undefined),
    ...fields.flatMap((field) => (ROUTINE_INHERITED_COLUMNS[field] ?? []) as string[]),
    ...(Object.keys(input) as (keyof RoutineInput)[]).filter((key) => JSON.stringify(input[key] ?? null) !== JSON.stringify(current[key] ?? null)),
  ]);
}

/** Id given to a routine not created yet, to compute what it inherits. */
const UNSAVED_ID = 'unsaved';

/**
 * Timing of a routine as an input gives it (`timingOf`): its parent and inherited list those of the input.
 * @param {ReturnType<typeof routineSchema.parse>} data Routine (validated input).
 * @param {string} [id] Routine edited. Optional. Default = a routine not created yet.
 * @returns {RoutineTiming & { id: string }} Timing.
 */
function timingFromInput(data: ReturnType<typeof routineSchema.parse>, id?: string): RoutineTiming & { id: string } {
  return { ...timingOf({ exceptions: [] } as unknown as Routine, data), id: id ?? UNSAVED_ID };
}

/**
 * Conditions on calendar schedules of a routine: that of its rule and those of its cases.
 * @param {Pick<RoutineTiming, 'slotCondition' | 'scheduleIds' | 'excludedScheduleIds' | 'cases' | 'startDate'>} routine Routine.
 * @returns {(SlotCondition | null)[]} Conditions.
 */
const conditionsOf = (routine: Pick<RoutineTiming, 'slotCondition' | 'scheduleIds' | 'excludedScheduleIds' | 'cases' | 'startDate'>) => [
  storedCondition(routine),
  ...storedCaseRhythms(routine).map((item) => item.condition),
];

/**
 * Whether the « Ouverture » of the rule of a routine does not fit the repetition it has (`opensMisfits`).
 * @param {RoutineTiming} routine Routine.
 * @returns {boolean} It does not fit.
 */
const opensMisfitOf = (routine: RoutineTiming) => opensMisfits({ opensOn: readOpens(routine.opensOn), cases: storedCases(routine), recurrence: storedRule(routine) });

/**
 * First error of the repetition of a routine out of the limits of its durations and « Ouverture » (its rule, or one of
 * its cases: `routineRuleLimitError`), with the field it goes under; none when it keeps them.
 * @param {Pick<RoutineTiming, 'recurrence' | 'scheduleIds' | 'slotCondition' | 'opensOn' | 'cases' | 'startDate'>} routine Routine.
 * @returns {{ field: string, message: string } | null} Error.
 */
function repetitionLimitOf(routine: Pick<RoutineTiming, 'recurrence' | 'scheduleIds' | 'slotCondition' | 'opensOn' | 'cases' | 'startDate'>): { field: string; message: string } | null {
  const cases = storedCaseRhythms(routine);
  if (!cases.length) {
    const error = routineRuleLimitError(storedRhythm(routine), readOpens(routine.opensOn));
    return error && { field: 'recurrence', message: error.message };
  }
  for (const item of cases) {
    const error = routineRuleLimitError(item.recurrence, readOpens(item.opens));
    if (error) return { field: 'cases', message: error.message };
  }
  return null;
}

/** Refusal of a change of a moment an occurrence does not have. */
const MOMENT_NOT_FOUND = 'Moment introuvable ce jour-là.';

/** Refusal of a reminder « avant » of a routine without any hour. */
const HOURLESS_REMINDERS = 'Sans heure « dès » ni « jusqu’à » (ni créneau), une routine n’a que des rappels à une heure : le jour J ou quelques jours avant.';

/** What the checks of a routine read of the whole workspace, loaded once for routines saved together. */
interface RoutineLoads {
  /** Every routine, with its parent, project and the routines it requires. */
  all: RoutineLinksRow[];
  /** Root project of each project. */
  rootOf: ProjectRootOf;
  /** Every routine as its inheritance reads it (`loadRoutineInheritance`). */
  inheritance: Map<string, StoredInheritingRoutine>;
}

/** A routine with its parent, project and the routines it requires (parent and dependency loops, project trees). */
interface RoutineLinksRow {
  id: string;
  parentId: string | null;
  projectId: string | null;
  requires: { requiredId: string }[];
}

/**
 * Every routine with its parent, project and the routines it requires.
 * @returns {Promise<RoutineLinksRow[]>} Routines.
 */
const loadRoutineLinks = (): Promise<RoutineLinksRow[]> => prisma.routine.findMany({ select: { id: true, parentId: true, projectId: true, requires: { select: { requiredId: true } } } });

/**
 * Loads what the checks of routines saved together read of the whole workspace, at once (`RoutineLoads`).
 * @returns {Promise<RoutineLoads>} Loads.
 */
async function loadRoutineChecks(): Promise<RoutineLoads> {
  const [all, rootOf, inheritance] = await Promise.all([loadRoutineLinks(), loadProjectRootOf(), loadRoutineInheritance()]);
  return { all, rootOf, inheritance };
}

/** Links of a routine as stored, to write only those a save changes. */
type StoredRoutineLinks = Pick<
  ReturnType<typeof routineSchema.parse>,
  'categoryIds' | 'assigneeIds' | 'beneficiaryIds' | 'beneficiaryRelationIds' | 'requiredIds' | 'relatedIds' | 'libraryDocumentIds' | 'projectResourceIds'
>;

/**
 * Validates a routine and what it points to: category, priority, type, parent (not itself nor one of its
 * sub-routines), project, assignees, required routines (no cycle) and related ones (both in its project tree). Its
 * independent checks run at once (`allChecked`); what they read of the whole workspace is loaded once (given by
 * routines saved together, `loads`).
 * @param {RoutineInput} input Routine.
 * @param {string} [id] Routine edited. Optional.
 * @param {RoutineSaveOptions & { loads?: RoutineLoads }} [options] Undo, routines moved along, routine copied, loads. Optional.
 * @returns {Promise<ReturnType<typeof routineSchema.parse> & { droppedLinks: number, inheritance: Map<string, StoredInheritingRoutine> | null, rootOf: ProjectRootOf, all: RoutineLinksRow[], stored: StoredRoutineLinks | null }>}
 * Routine, with the links it loses moving to another project tree, the routines its inheritance was read from (none
 * when it inherits nothing of its « quand »), the root projects, the routines of the workspace, and its links as stored.
 */
async function parseRoutine(input: RoutineInput, id?: string, { restoring = false, movedWith = [], copyOf = null, loopsChecked = false, loads, touched, draft = false }: RoutineSaveOptions & { loads?: RoutineLoads; draft?: boolean } = {}) {
  // A patch of fields that move it in no tree, nor change its « quand », reads neither the routines and projects of the
  // workspace nor their inheritance (its other fields are as stored, checked when they were saved).
  const inTrees = Boolean(copyOf) || touches({ touched }, TREE_KEYS);
  const inTime = touches({ touched }, WHEN_KEYS);
  // Its « quand » as it goes is read for it, and for its reminders « avant » (the hours they need are those it follows).
  const readsTime = touches({ touched }, [...WHEN_KEYS, 'reminders']);
  const data = parseInput(routineSchema, input);
  // A page opened before the exceptions were kept apart sends them in its rules: refused rather than lost.
  assertRhythmsOnly([data.recurrence, ...data.cases.map((item) => item.recurrence)]);
  data.assigneeIds = [...new Set(data.assigneeIds)];
  data.beneficiaryIds = [...new Set(data.beneficiaryIds)];
  data.beneficiaryRelationIds = [...new Set(data.beneficiaryRelationIds)];
  data.categoryIds = [...new Set(data.categoryIds)];
  data.requiredIds = [...new Set(data.requiredIds)];
  data.relatedIds = [...new Set(data.relatedIds)];
  // The former schedules (sent by former clients) become its condition; its cases have theirs.
  if (!data.slotCondition) data.slotCondition = storedCondition({ slotCondition: null, scheduleIds: data.scheduleIds, excludedScheduleIds: data.excludedScheduleIds });
  // The routine as it is, the routines of the workspace and its project trees: read at once.
  const [current, all, rootOf] = await Promise.all([
    id
      ? prisma.routine.findUnique({
          where: { id },
          select: {
            categories: CATEGORY_ID,
            slotCondition: true,
            cases: true,
            startDate: true,
            recurrence: true,
            opensOn: true,
            scheduleIds: true,
            excludedScheduleIds: true,
            parentId: true,
            draft: true,
            projectId: true,
            priorityId: true,
            typeId: true,
            assignees: CONTRIBUTOR_ID,
            beneficiaries: CONTRIBUTOR_ID,
            beneficiaryRelations: RELATION_ID,
            requires: { select: { requiredId: true } },
            reminders: true,
            inheritedFields: true,
            ...LINKED_DOCUMENTS_SELECT,
            ...RELATIONS,
          },
        })
      : null,
    loads?.all ?? (inTrees ? loadRoutineLinks() : []),
    loads?.rootOf ?? (inTrees ? loadProjectRootOf() : () => null),
  ]);
  // Fields it inherits: those given, else those it had; none without parent. Its project inherited is
  // stored too: that of its parent.
  // A copy under the same parent inherits what its routine inherits (every field copied).
  const copied = copyOf && !data.inheritedFields ? await prisma.routine.findUnique({ where: { id: copyOf }, select: { parentId: true, inheritedFields: true } }) : null;
  const kept = current?.parentId ? current.inheritedFields : copied && copied.parentId === data.parentId ? copied.inheritedFields : [];
  const inheritedFields = data.parentId ? (data.inheritedFields ?? (kept as RoutineInheritableField[])) : [];
  data.inheritedFields = inheritedFields;
  const inherits = (field: RoutineInheritableField) => inheritedFields.includes(field);
  // Out of the trees (a patch moving it nowhere), its project stored is already its parent's.
  if (data.parentId && inherits('PROJECT') && inTrees) {
    const parentId = data.parentId;
    const parent = all.find((routine) => routine.id === parentId);
    if (!parent) throw notFound('Routine parente', 'parentId');
    data.projectId = parent.projectId;
  }
  // Its « quand » and its condition checked as they go: those it inherits are those of the routine it goes by, before
  // the change as after it.
  const routines =
    readsTime && (inheritsTiming({ id: id ?? UNSAVED_ID, parentId: data.parentId, inheritedFields }) || (id && current && inheritsTiming({ id, ...current })))
      ? (loads?.inheritance ?? (await loadRoutineInheritance()))
      : null;
  const next = routines ? effectiveRoutineTiming(timingFromInput(data, id), routines) : timingFromInput(data, id);
  const stored = id ? routines?.get(id) : undefined;
  const wasTiming = stored && routines ? effectiveRoutineTiming(stored, routines) : null;
  const was = wasTiming ?? current;
  const rule = storedRule(next);
  if (inTime && rule?.until && rule.until < formatDay(next.startDate)) throw fieldError('recurrence', 'La fin de la répétition doit suivre la date de début.');
  // Its own « Ouverture » fits the repetition it goes by (an inherited one, its parent's, is checked there); one that no
  // longer fits after a change of its parent stays.
  if (routines && !inherits('OPENS_ON') && opensMisfitOf(next) && !(wasTiming && opensMisfitOf(wasTiming))) throw fieldError('opensOn', OPENS_MISFIT);
  // The repetition it goes by keeps the limits of its durations and « Ouverture », checked on what it follows: its cases
  // (each with its « Ouverture »), else its rule with the « Ouverture » of the routine, its own or inherited (an own rule
  // under an inherited « Ouverture », or the reverse, is checked here); both inherited, they are its parent's, checked
  // there. One saved before them that breaks them stays, as an undo or a copy of it.
  const parentLimits = storedCaseRhythms(next).length ? inherits('CASES') : inherits('RECURRENCE') && inherits('OPENS_ON');
  const limit = restoring || copyOf || parentLimits ? null : repetitionLimitOf(next);
  if (limit && (!was || !repetitionLimitOf(was))) throw fieldError(limit.field, limit.message);
  // Undo: everything counts as kept.
  const keptCategoryIds = restoring ? data.categoryIds : categoryIdsOf(current?.categories ?? []);
  // Only the conditions it sets itself: one it inherits is its parent's, already checked there (restoring the inheritance
  // of a condition that cites an archived créneau chooses nothing).
  const ownConditions = conditionsOf({
    ...next,
    ...(inherits('SLOT_CONDITION') && { slotCondition: null, scheduleIds: [], excludedScheduleIds: [] }),
    ...(inherits('CASES') && { cases: [] }),
  });
  // Of a project: its contributors only (those already assigned stay).
  const assigned = contributorIdsOf(current?.assignees ?? []);
  const keptRequiredIds = restoring ? data.requiredIds : (current?.requires.map((dependency) => dependency.requiredId) ?? []);
  const keptRelatedIds = restoring ? data.relatedIds : current ? relatedOf(current) : [];
  // Each check reads what it points to on its own: all at once, the refusal of the first one in this order.
  /**
   * Whether the save touches one of these fields (a patch: the others are as stored, checked when they were saved).
   * @param {...string} keys Fields.
   * @returns {boolean} Touched.
   */
  const given = (...keys: string[]) => touches({ touched }, keys);
  await allChecked(
    [
      given('categoryIds') && usableCategoryIds('ROUTINES', data.categoryIds, { keep: keptCategoryIds, field: 'categoryIds' }),
      inTime && assertConditionSchedules(ownConditions, restoring || (was ? conditionsOf(was) : [])),
      given('projectId', 'parentId') && assertActive(prisma.project, data.projectId, 'Projet', { keep: restoring ? data.projectId : current?.projectId, field: 'projectId', missingField: 'projectId' }),
      // Priority and type (the lists of the tasks): an archived one is no longer given, the one it has stays;
      // inherited, the priority is its parent's (its own, unused, is not checked).
      given('priorityId') && !inherits('PRIORITY') && assertActive(prisma.taskPriority, data.priorityId, 'Priorité', { keep: restoring ? data.priorityId : current?.priorityId, field: 'priorityId', missingField: 'priorityId' }),
      given('typeId') && assertActive(prisma.taskType, data.typeId, 'Type', { keep: restoring ? data.typeId : current?.typeId, field: 'typeId', missingField: 'typeId' }),
      given('assigneeIds') && assertAllExist(prisma.contributor, data.assigneeIds, PERSON_WORDS.assignee, { field: 'assigneeIds' }),
      // Archived beneficiaries, parent and required routines: no longer chosen, those already there stay.
      // A patch making them inherited again: its own (kept, unused) are not read again.
      given('beneficiaryIds', 'beneficiaryRelationIds') &&
        !(touched && inherits('BENEFICIARIES')) &&
        assertBeneficiaries(
          { contributorIds: data.beneficiaryIds, relationIds: data.beneficiaryRelationIds },
          { keep: restoring ? 'all' : { contributorIds: current ? contributorIdsOf(current.beneficiaries) : undefined, relationIds: current ? relationIdsOf(current.beneficiaryRelations) : undefined } },
        ),
      given('parentId') && !restoring && assertNotArchived('routine', data.parentId, { keep: current?.parentId, field: 'parentId' }),
      // An active routine never under a draft.
      given('parentId') && assertParentAllows('routine', data.parentId, current?.draft ?? draft, { keep: current?.parentId, field: 'parentId' }),
      given('requiredIds') && assertNoneArchived('routine', data.requiredIds, { keep: keptRequiredIds, field: 'requiredIds' }),
      given('relatedIds') && assertNoneArchived('routine', data.relatedIds, { keep: keptRelatedIds, field: 'relatedIds' }),
      // Inherited, they are its parent's (its own, unused, are not checked).
      given('assigneeIds', 'projectId', 'parentId') && !inherits('ASSIGNEES') && assertProjectContributors(data.projectId ?? null, data.assigneeIds, assigned, 'assigneeIds', restoring),
    ].filter((check): check is Promise<void> => check !== false),
  );
  // A window alone (former clients, imports): its single moment.
  if (!data.moments.length && !data.cases.length && (data.fromTime || data.dueTime)) data.moments = [{ fromTime: data.fromTime, dueTime: data.dueTime, optional: false }];
  // With cases, their days, times and conditions; else its rule, moments and condition. The former fields are dropped.
  if (data.cases.length) Object.assign(data, { moments: [], slotCondition: null });
  Object.assign(data, {
    scheduleIds: [],
    excludedScheduleIds: [],
    scheduleId: null,
    scheduleAnchor: null,
    fromTime: data.moments[0]?.fromTime ?? null,
    dueTime: data.moments[0]?.dueTime ?? null,
  });

  const known = new Set(all.map((routine) => routine.id));
  if (data.parentId && inTrees) {
    if (!known.has(data.parentId)) throw notFound('Routine parente', 'parentId');
    if (id && isUnderOrSelf(new Map(all.map((routine) => [routine.id, routine.parentId])), data.parentId, id)) {
      throw fieldError('parentId', TREE_LOOP_MESSAGE);
    }
  }
  if (inTrees && data.requiredIds.some((requiredId) => !known.has(requiredId))) throw notFound('Routine', 'requiredIds');
  if (id && data.requiredIds.includes(id)) throw fieldError('requiredIds', 'Une routine ne peut pas dépendre d’elle-même.');
  if (id && data.requiredIds.length && !loopsChecked) {
    // No cycle: none of the required routines may (indirectly) require this one.
    const requires = new Map(all.map((routine) => [routine.id, routine.requires.map((dependency) => dependency.requiredId)]));
    if (reaches((current) => requires.get(current) ?? [], data.requiredIds, id)) throw fieldError('requiredIds', LINK_LOOP_MESSAGE);
  }
  if (inTrees && data.relatedIds.some((relatedId) => !known.has(relatedId))) throw notFound('Routine', 'relatedIds');
  if (id && data.relatedIds.includes(id)) throw fieldError('relatedIds', 'Une routine ne peut pas être liée à elle-même.');
  // Links inside its project tree (none: with the routines of no project), those moved along counted in it.
  const outsideSet = outsideMovedTree(rootOf, all, movedWith, data.projectId ?? null);
  const outside = (other: string) => outsideSet.has(other);
  // A copy leaves out the former links of its routine out of its tree, as a routine moved loses its own.
  const source = copyOf ? await inputOf(copyOf) : null;
  // Without any hour, no reminder « avant »: those it already had (or its copy) stay stored, never rung.
  if (!restoring && given('reminders', ...WHEN_KEYS) && !routineHasHours({ moments: storedMoments(next), slotCondition: storedCondition(next), cases: storedCases(next) })) {
    const kept = new Set(readReminders(current?.reminders ?? source?.reminders ?? []).map(reminderKey));
    if (data.reminders.some((reminder) => reminderKindOf(reminder) === 'before' && !kept.has(reminderKey(reminder)))) throw fieldError('reminders', HOURLESS_REMINDERS);
  }
  const moved = source !== null || (current !== null && rootOf(current.projectId) !== rootOf(data.projectId ?? null));
  /**
   * Links that may be out of its tree: those given, for an undo moving it back to another tree (dropped there, not
   * refused); else those it has already.
   * @param {string[]} given Links given.
   * @param {string[]} had Links it has.
   * @returns {readonly string[]} Links accepted out of its tree.
   */
  const treeKept = (given: string[], had: string[]): readonly string[] => (restoring && moved ? given : had);
  const linked = data.requiredIds.length + data.relatedIds.length;
  if (inTrees) data.requiredIds = keptInTree(data.requiredIds, source?.requiredIds ?? treeKept(data.requiredIds, current?.requires.map((dependency) => dependency.requiredId) ?? []), moved, outside, 'requiredIds', Boolean(data.projectId));
  if (inTrees) data.relatedIds = keptInTree(data.relatedIds, source?.relatedIds ?? treeKept(data.relatedIds, current ? relatedOf(current) : []), moved, outside, 'relatedIds', Boolean(data.projectId));
  // Documents of projects of its tree too (not inherited: those of the project it goes by).
  const resources = data.projectResourceIds.length;
  const keptResourceIds = source?.projectResourceIds ?? treeKept(data.projectResourceIds, linkedIds(current?.projectResources, 'resourceId'));
  if (inTrees || given('libraryDocumentIds')) data.projectResourceIds = (await checkLinkedDocuments(data, { projectId: data.projectId ?? null, previous: keptResourceIds, moved, rootOf })) ?? [];
  const storedLinks: StoredRoutineLinks | null = current && {
    categoryIds: categoryIdsOf(current.categories),
    assigneeIds: assigned,
    beneficiaryIds: contributorIdsOf(current.beneficiaries),
    beneficiaryRelationIds: relationIdsOf(current.beneficiaryRelations),
    requiredIds: current.requires.map((dependency) => dependency.requiredId),
    relatedIds: relatedOf(current),
    ...linkedDocumentIds(current),
  };
  // Links dropped as it moves to another tree (told to the user, as for a task transferred).
  return { ...data, droppedLinks: linked - data.requiredIds.length - data.relatedIds.length + resources - data.projectResourceIds.length, inheritance: routines, rootOf, all, stored: storedLinks };
}

/**
 * Saves the related routines of a routine (« Relative à »): its relations become those given.
 * @param {Prisma.TransactionClient} tx Transaction.
 * @param {string} id Routine.
 * @param {readonly string[]} relatedIds Routines related to it.
 * @returns {Promise<void>}
 */
async function saveRelations(tx: Prisma.TransactionClient, id: string, relatedIds: readonly string[]): Promise<void> {
  await tx.routineRelation.deleteMany({ where: { OR: [{ routineAId: id }, { routineBId: id }] } });
  if (!relatedIds.length) return;
  await tx.routineRelation.createMany({
    data: relatedIds.map((other) => {
      const [routineAId, routineBId] = orderedPair(id, other);
      return { routineAId, routineBId };
    }),
    skipDuplicates: true,
  });
}

/**
 * Prisma data of a validated routine.
 * @param {ReturnType<typeof routineSchema.parse>} data Routine.
 * @returns {object} Scalar fields.
 */
const scalars = (data: ReturnType<typeof routineSchema.parse>) => ({
  label: data.label,
  description: data.description,
  priorityId: data.priorityId,
  typeId: data.typeId,
  parentId: data.parentId,
  startDate: parseDay(data.startDate),
  // Its rhythm alone: its exceptions are kept apart, in `exceptions`.
  recurrence: toJson(ruleApart(data.recurrence).recurrence),
  fromTime: data.fromTime,
  dueTime: data.dueTime,
  scheduleId: data.scheduleId,
  scheduleAnchor: data.scheduleAnchor,
  scheduleIds: data.scheduleIds,
  excludedScheduleIds: data.excludedScheduleIds,
  moments: data.moments,
  slotCondition: data.slotCondition ? toJson(data.slotCondition) : Prisma.DbNull,
  reminders: toJson(normalizedReminders(data.reminders)),
  deadTimes: toJson(storedDeadTimes(data.deadTimes)),
  opensOn: data.opensOn ?? Prisma.DbNull,
  cases: toJson(data.cases.map((item) => ({ ...item, recurrence: ruleApart(item.recurrence).recurrence }))),
  ...storedLocation(data),
  links: toJson(data.links),
  travelBefore: data.travelBefore,
  travelAfter: data.travelAfter,
  projectId: data.projectId,
  inheritedFields: data.inheritedFields ?? [],
});

/** Fields of the input each column of a routine is written from, when it is not its own name. */
const SCALAR_SOURCES: Partial<Record<string, readonly string[]>> = {
  fromTime: ['moments', 'fromTime', 'dueTime', 'cases'],
  dueTime: ['moments', 'fromTime', 'dueTime', 'cases'],
  moments: ['moments', 'fromTime', 'dueTime', 'cases'],
  slotCondition: ['slotCondition', 'cases', 'scheduleIds', 'excludedScheduleIds'],
  scheduleId: WHEN_KEYS,
  scheduleAnchor: WHEN_KEYS,
  scheduleIds: WHEN_KEYS,
  excludedScheduleIds: WHEN_KEYS,
  locationLat: ['location', 'locationLat', 'locationLon'],
  locationLon: ['location', 'locationLat', 'locationLon'],
  location: ['location', 'locationLat', 'locationLon'],
  projectId: ['projectId', 'parentId'],
};

/**
 * Columns of a routine written by a save: all of them for a whole routine; for a patch, those of the fields it touches,
 * with its inherited list.
 * @param {ReturnType<typeof routineSchema.parse>} data Routine checked.
 * @param {Pick<RoutineSaveOptions, 'touched'>} options Save options.
 * @returns {object} Columns.
 */
const writtenScalars = (data: ReturnType<typeof routineSchema.parse>, options: Pick<RoutineSaveOptions, 'touched'>) =>
  Object.fromEntries(Object.entries(scalars(data)).filter(([key]) => key === 'inheritedFields' || touches(options, SCALAR_SOURCES[key] ?? [key])));

/**
 * Creates a routine, last of the global manual order, active or a draft (checked the same; an active one is refused
 * under a draft); a copy of a routine leaves out its former links out of the project tree of the copy.
 * @param {RoutineInput} input Routine.
 * @param {string | null} [copyOf] Routine it is a copy of. Optional. Default = not a copy.
 * @param {boolean} [draft] Created as a draft. Optional. Default = active.
 * @returns {Promise<Routine>} Routine.
 */
export async function createRoutine(input: RoutineInput, copyOf: string | null = null, draft = false): Promise<Routine> {
  // An archived routine is read only: restored first, then copied.
  await assertNotArchived('routine', copyOf);
  const routine = await insertRoutine(input, copyOf, { draft, draftByCascade: false });
  // A sub-routine given its parent's values: those fields inherited.
  if (routine.parentId && (await inheritEqualRoutineValues([routine.id])).has(routine.id)) return prisma.routine.findUniqueOrThrow({ where: { id: routine.id } });
  return routine;
}

/**
 * Saves a new routine, at the end of the list (a copy of a sub-routine archived alone included), active or a draft.
 * @param {RoutineInput} input Routine.
 * @param {string | null} copyOf Routine it is a copy of, or null.
 * @param {{ draft: boolean, draftByCascade: boolean }} [state] A draft, along with its parent or not. Optional. Default = active.
 * @returns {Promise<Routine>} Routine.
 */
async function insertRoutine(input: RoutineInput, copyOf: string | null, state: { draft: boolean; draftByCascade: boolean } = { ...NOT_DRAFT, draftByCascade: false }): Promise<Routine> {
  // A copy takes the « quand » of its source (and of its parents): a part of it unreadable would be left out.
  const source = copyOf ? await prisma.routine.findUnique({ where: { id: copyOf }, select: { parentId: true, cases: true, moments: true, exceptions: true } }) : null;
  if (source) assertTimingReadable(source, ...(await ancestorTimings(source.parentId)));
  const data = await parseRoutine(input, undefined, { copyOf, draft: state.draft });
  const position = await nextPositionIn('routine');
  const exceptions = await savedExceptions(null, data);
  return prisma.$transaction(async (tx) => {
    const routine = await tx.routine.create({
      data: {
        ...scalars(data),
        ...state,
        exceptions: toJson(exceptions),
        position,
        assignees: linkRows('contributorId', data.assigneeIds),
        beneficiaries: linkRows('contributorId', data.beneficiaryIds),
        beneficiaryRelations: linkRows('relationId', data.beneficiaryRelationIds),
        categories: linkRows('categoryId', data.categoryIds),
        libraryDocuments: { connect: connectIds(data.libraryDocumentIds) },
        projectResources: linkRows('resourceId', data.projectResourceIds),
        // A copy keeps the saved timers of the routine copied.
        ...(copyOf && { savedCountdowns: await linkedSavedCountdowns('ROUTINE', copyOf, tx) }),
      },
    });
    if (data.requiredIds.length) await tx.routineDependency.createMany({ data: data.requiredIds.map((requiredId) => ({ routineId: routine.id, requiredId })) });
    await saveRelations(tx, routine.id, data.relatedIds);
    return routine;
  });
}

/**
 * Copies the sub-routines of a routine under another one (its copy), their own sub-routines too, in their order; a
 * dependency on a routine copied with them points to its copy, and a former link out of the project tree of a
 * sub-routine is not copied (the copy is made without it rather than refused). The copies inherit what their sources
 * inherit, and a value equal to the one they would inherit (`inheritEqualRoutineValues`).
 * @param {string} fromId Routine copied.
 * @param {string} toId Its copy.
 * @returns {Promise<string[]>} Copies, in their order (each after its parent).
 */
export async function copySubRoutines(fromId: string, toId: string): Promise<string[]> {
  await assertNotArchived('routine', toId);
  // Not under itself or one of its sub-routines: the copies would be copied again, without end.
  if (toId === fromId || (await subtreeIds('routine', fromId, false)).includes(toId)) throw fieldError('toId', 'Les sous-routines ne se copient pas sous la routine elle-même ni sous l’une d’elles.');
  const copies = new Map<string, string>([[fromId, toId]]);
  // Copies that are drafts, the routine copied under first.
  const drafts = new Set((await prisma.routine.findMany({ where: { id: toId, draft: true }, select: { id: true } })).map((routine) => routine.id));
  const queue: string[] = [fromId];
  while (queue.length) {
    const source = queue.shift()!;
    const children = await prisma.routine.findMany({ where: { parentId: source }, orderBy: BY_POSITION, select: { id: true, draft: true, draftByCascade: true } });
    for (const child of children) {
      // A copy of a draft on its own is one; under a draft, a copy is a draft along with it.
      const own = child.draft && !child.draftByCascade;
      const parentDraft = drafts.has(copies.get(source)!);
      // Former links out of the project tree of a routine (kept until it moves) are not copied: the copy obeys the rule.
      const copy = await insertRoutine({ ...(await inputOf(child.id)), parentId: copies.get(source)! }, child.id, { draft: own || parentDraft, draftByCascade: !own && parentDraft });
      if (copy.draft) drafts.add(copy.id);
      copies.set(child.id, copy.id);
      queue.push(child.id);
    }
  }
  // Dependencies and relations within the copied routines: on their copies.
  for (const [sourceId, copyId] of copies) {
    if (sourceId === fromId) continue;
    const { requiredIds, relatedIds } = await inputOf(copyId);
    if ([...requiredIds, ...relatedIds].some((id) => copies.has(id))) {
      await patchRoutine(copyId, { requiredIds: requiredIds.map((id) => copies.get(id) ?? id), relatedIds: relatedIds.map((id) => copies.get(id) ?? id) });
    }
  }
  // A value of a copy equal to its parent's: that field inherited.
  const copied = [...copies.values()].filter((id) => id !== toId);
  await inheritEqualRoutineValues(copied);
  return copied;
}

/** Writes of the routines archived or restored, made drafts or active in cascade (`archiveTree`, `draftTree`). */
export const ROUTINE_CASCADE_ROWS: CascadeRows<Routine> = {
  writeMany: (where, data) => prisma.routine.updateMany({ where, data }),
  writeOne: (id, data) => prisma.routine.update({ where: { id }, data }),
};

/**
 * Loads a routine or throws NOT_FOUND.
 * @param {string} id Routine id.
 * @returns {Promise<Routine>} Routine.
 */
function findRoutine(id: string): Promise<Routine> {
  return findOrNotFound(prisma.routine, id, 'Routine');
}

/**
 * Input of a routine as it will be saved once its parent changes: made top-level, what it inherited becomes its own
 * (whatever the input holds for those fields); placed under a parent after the fact, its empty fields inherit, as at
 * its creation. Unchanged otherwise.
 * @param {Routine} found Routine as it is.
 * @param {RoutineInput} given Input.
 * @returns {Promise<{ input: RoutineInput, unparented: boolean }>} Input, and whether it is made top-level.
 */
async function reparentedInput(found: Routine, given: RoutineInput): Promise<{ input: RoutineInput; unparented: boolean }> {
  const unparented = found.parentId !== null && !given.parentId;
  if (unparented) {
    // What it inherits is copied into it: a part of its parents unreadable would be lost.
    assertTimingReadable(...(await ancestorTimings(found.parentId)));
    return { input: { ...given, ...(await inheritedInputOf(found.id)), inheritedFields: [] }, unparented };
  }
  const adopted = found.parentId === null && given.parentId ? emptyRoutineFields(given as unknown as InheritingRoutine) : [];
  if (!adopted.length) return { input: given, unparented };
  return { input: { ...given, inheritedFields: ROUTINE_INHERITABLE_FIELDS.filter((field) => adopted.includes(field) || new Set(given.inheritedFields ?? []).has(field)) }, unparented };
}

/**
 * Stored « quand » of the parents of a routine, from its parent up (what it inherits is read from them).
 * @param {string | null} parentId Its parent (none: no parent).
 * @returns {Promise<Pick<Routine, 'cases' | 'moments' | 'exceptions'>[]>} Parents' stored cases, moments and exceptions.
 */
async function ancestorTimings(parentId: string | null): Promise<Pick<Routine, 'cases' | 'moments' | 'exceptions'>[]> {
  const timings: Pick<Routine, 'cases' | 'moments' | 'exceptions'>[] = [];
  const seen = new Set<string>();
  for (let id = parentId; id && !seen.has(id); ) {
    seen.add(id);
    const parent = await prisma.routine.findUnique({ where: { id }, select: { parentId: true, cases: true, moments: true, exceptions: true } });
    if (!parent) break;
    timings.push(parent);
    id = parent.parentId;
  }
  return timings;
}

/**
 * Updates a routine (its ticked occurrences stay). Moved to another project tree, it loses its links with the routines
 * left out of it (dependencies both ways, relations), as a task transferred; those moved along keep theirs.
 * @param {string} id Routine id.
 * @param {RoutineInput} input Routine.
 * @param {RoutineSaveOptions} [options] Undo (archived values given back accepted), routines moved along. Optional.
 * @returns {Promise<number>} Links removed because they left its project tree.
 */
export async function updateRoutine(id: string, given: RoutineInput, options: Omit<RoutineSaveOptions, 'copyOf'> = {}): Promise<number> {
  const found = await findActive(prisma.routine, id, 'Routine');
  const { input, unparented } = await reparentedInput(found, given);
  const removed = unparented
    ? // Put back if the change is refused.
      await undoOnFailure(async () => savedRoutine(await findRoutine(id), input, options), await freezeRoutineInheritance([id]))
    : await savedRoutine(found, input, options);
  // The whole routine given (a patch checks what it gives, `patchRoutine`): a value now its parent's, or for its
  // sub-routines theirs, inherited.
  if (!options.touched) await inheritEqualRoutineValues([id]);
  // Given back under the parent it was a draft along with: so again.
  if (options.restoring && options.draftByCascade) await draftsAlongAgain(ROUTINE_CASCADE_ROWS, [id]);
  // Its « quand » changed (its exceptions with it, or the days they apply to): notes of merges no longer there deleted.
  if (touches(options, [...WHEN_KEYS, 'parentId'])) await pruneMergedShoppingLinks();
  return removed;
}

/**
 * Occurrences « supprimées » of a routine still days of its rule or of one of its cases (`prunedExceptions`, read with
 * its other exceptions: those « annulées » take no place in a number of times); the others dropped.
 * @param {ReturnType<typeof routineSchema.parse>} data Routine (its rhythms).
 * @param {readonly RoutineException[]} deleted Its occurrences « supprimées ».
 * @param {readonly RoutineException[]} changes Its occurrences « annulées » and « modifiées ».
 * @returns {RoutineException[]} Occurrences « supprimées » kept.
 */
function deletedStillDays(data: ReturnType<typeof routineSchema.parse>, deleted: readonly RoutineException[], changes: readonly RoutineException[]): RoutineException[] {
  if (!deleted.length) return [];
  const all = [...changes, ...deleted];
  const key = (exception: Pick<RoutineException, 'date' | 'to'>) => joinedKey(exception.date, exception.to ?? '');
  const rules = data.cases.length ? data.cases.map((item) => ({ rule: item.recurrence, start: caseStart(item, data.startDate) })) : [{ rule: data.recurrence, start: data.startDate }];
  const kept = new Set(rules.flatMap(({ rule, start }) => ruleExceptions(prunedExceptions(withExceptions(rule, all), start)).filter((exception) => exception.kind === 'NONE').map(key)));
  return deleted.filter((exception) => kept.has(key(exception)));
}

/**
 * Exceptions of a routine once saved with a change of it, its own ones (`exceptions`; while it inherits its parent's, they
 * add to them): its occurrences « supprimées » given replace those it had (none given: kept), and those no longer days
 * of its rule or cases are dropped (`deletedStillDays`; not while it inherits its first time, repetition or cases: its
 * own values may be former ones); its occurrences « annulées » and « modifiées » are those it had (made its own from
 * its parent's: those it went by), with those written from the list of its exceptions (`writtenFromList`: a day or a
 * period cancelled or with other times, with its reason) replacing those of the same day or period; the others are
 * written by their own actions, except an undo (`restoring`) giving them back as they were, and « Vider » emptying
 * them all.
 * @param {Routine | null} current Routine now (none: a new one, a copy: its occurrences « supprimées » given).
 * @param {ReturnType<typeof routineSchema.parse>} data Routine as saved.
 * @param {Pick<RoutineSaveOptions, 'restoring' | 'clear'> & { inheritance?: ReadonlyMap<string, StoredInheritingRoutine> | null }} [options] Undo, fields emptied, routines already loaded for the change. Optional.
 * @returns {Promise<RoutineException[]>} Its own exceptions to save.
 */
async function savedExceptions(
  current: Routine | null,
  data: ReturnType<typeof routineSchema.parse>,
  options: Pick<RoutineSaveOptions, 'restoring' | 'clear'> & { inheritance?: ReadonlyMap<string, StoredInheritingRoutine> | null } = {},
): Promise<RoutineException[]> {
  const inherits = (field: RoutineInheritableField) => marksInherited({ parentId: data.parentId, inheritedFields: data.inheritedFields ?? [] }, field);
  if (options.clear?.includes('EXCEPTIONS')) return [];
  // Made its own now: those it went by (its parent's with its own: its own ones given are among them); else its own ones.
  const madeOwn = Boolean(current && !inherits('EXCEPTIONS') && marksInherited(current, 'EXCEPTIONS'));
  const byId = madeOwn || inherits('EXCEPTIONS') ? (options.inheritance ?? (await loadRoutineInheritance())) : undefined;
  const wentBy = madeOwn ? effectiveRoutineOf(byId!, current!.id)?.routine.exceptions : current?.exceptions;
  const before = storedRoutineExceptions(wentBy ?? []);
  const given = madeOwn && !options.restoring ? undefined : data.exceptions;
  const parent = inherits('EXCEPTIONS') ? await parentExceptions({ parentId: data.parentId ?? null, inheritedFields: data.inheritedFields ?? [] }, byId) : null;
  // Written from the list of its exceptions: its occurrences « annulées » or « modifiées » (other times) of a day or a
  // period, never moved, merged nor kept apart (those are written by their own actions).
  const listed = given && !options.restoring ? occurrenceChanges(given).filter(writtenFromList) : [];
  // Inheriting those of its parent: one of its own given anew on a day an exception of its parent binds is refused.
  if (current && given && parent && !options.restoring && newOnBoundDays(parent.exceptions, before, [...given.filter((exception) => exception.kind === 'NONE'), ...listed])) {
    throw clientError('BAD_USER_INPUT', inheritedExceptionRefusal('routine', parent.label));
  }
  // Those given replace those of the same day or period written so; the others stay (removed by `restoredExceptions`).
  const replaced = new Set(listed.map(exceptionKey));
  const deleted = (given ?? before).filter((exception) => exception.kind === 'NONE');
  // A day « supprimée » takes the place of what that day had (a day of a period standing apart from it).
  const deletedDays = deleted.filter((exception) => exceptionEnd(exception) === exception.date).map((exception) => exception.date);
  const changes = deletedDays.reduce<RoutineException[]>(
    (list, day) => withDayApart(list, day).filter((exception) => exception.date !== day || exceptionEnd(exception) > day),
    given && options.restoring ? occurrenceChanges(given) : [...occurrenceChanges(before).filter((exception) => !(writtenFromList(exception) && replaced.has(exceptionKey(exception)))), ...listed],
  );
  const kept = inherits('START_DATE') || inherits('RECURRENCE') || inherits('CASES') ? deleted : deletedStillDays(data, deleted, changes);
  const own = [...changes, ...kept].sort((a, b) => a.date.localeCompare(b.date));
  // One exception per day, those written by its actions included.
  const overlap = exceptionOverlapError(own);
  if (overlap) throw clientError('BAD_USER_INPUT', overlap.message);
  // Inheriting them again: those it had that copy its parent's, or sit on days its parent binds, go (they would never
  // be read, or win over its parent's hours of a day for good).
  const inheritedAgain = Boolean(current && parent && !options.restoring && !marksInherited(current, 'EXCEPTIONS'));
  return inheritedAgain ? ownExceptionsBeside(parent!.exceptions, own) : own;
}

/** A routine checked for a save (`checkedRoutine`): its data and its own exceptions once saved. */
interface CheckedRoutine {
  current: Routine;
  data: Awaited<ReturnType<typeof parseRoutine>>;
  exceptions: RoutineException[];
}

/**
 * Checks the changes of a routine (`parseRoutine`) and computes its own exceptions once saved (`savedExceptions`), the
 * routines its inheritance reads loaded once for both.
 * @param {Routine} current Routine as it is (made top-level: its inheritance already made its own).
 * @param {RoutineInput} input Routine.
 * @param {Omit<RoutineSaveOptions, 'copyOf'> & { loads?: RoutineLoads }} options Save options, loads of routines saved together.
 * @returns {Promise<CheckedRoutine>} Routine checked.
 */
async function checkedRoutine(current: Routine, input: RoutineInput, options: Omit<RoutineSaveOptions, 'copyOf'> & { loads?: RoutineLoads }): Promise<CheckedRoutine> {
  const data = await parseRoutine(input, current.id, options);
  // Its exceptions follow its « quand » and its parent: a patch touching neither keeps them as they are.
  const exceptions = touches(options, WHEN_KEYS) ? await savedExceptions(current, data, { ...options, inheritance: data.inheritance ?? options.loads?.inheritance }) : (current.exceptions as unknown as RoutineException[]);
  return { current, data, exceptions };
}

/**
 * Timing of a checked routine once saved, when the change touches its occurrences (`sameRoutineTiming`); none when it
 * leaves them as they are (a label, people, categories, links): nothing of its occurrences, nor of those of its
 * sub-routines, to check.
 * @param {CheckedRoutine} checked Routine checked.
 * @returns {Routine | null} Timing once saved, or none.
 */
function changedTiming({ current, data, exceptions }: CheckedRoutine): Routine | null {
  const next = timingOf(current, data, exceptions);
  return sameRoutineTiming(current, next) ? null : next;
}

/**
 * Writes a checked routine: its fields, its own exceptions, and only the links that change (each list rewritten is a
 * deletion and an insertion in the base); then the assignees follow it into a new project, and its sub-routines
 * inheriting its project follow it.
 * @param {CheckedRoutine} checked Routine checked.
 * @param {Pick<RoutineSaveOptions, 'movedWith' | 'touched' | 'followingParent'>} options Routines moved along, fields a patch touches (only their columns written), saved following its parent.
 * @returns {Promise<number>} Links removed because they left its project tree.
 */
async function writtenRoutine({ current, data, exceptions }: CheckedRoutine, options: Pick<RoutineSaveOptions, 'movedWith' | 'touched' | 'followingParent'>): Promise<number> {
  const { id } = current;
  // Its « quand » rewritten: a stored part unreadable would be lost.
  if (touches(options, WHEN_KEYS)) assertTimingReadable(current);
  const stored = data.stored;
  /**
   * Whether a list of links of the routine changes (every one for a routine not loaded).
   * @param {keyof StoredRoutineLinks} key List.
   * @returns {boolean} Changed.
   */
  const changed = (key: keyof StoredRoutineLinks) => !stored || idsChanged(stored[key], data[key]);
  /**
   * Prisma write of a list of links, when it changes.
   * @param {keyof StoredRoutineLinks} key List.
   * @returns {{ set: { id: string }[] } | undefined} Write.
   */
  const linksSet = (key: keyof StoredRoutineLinks) => (changed(key) ? { set: connectIds(data[key]) } : undefined);
  const outside = outsideTree(data.rootOf, data.all, id, current.projectId, data.projectId ?? null, options.movedWith);
  const waiting = await prisma.$transaction(async (tx) => {
    if (changed('requiredIds')) {
      await tx.routineDependency.deleteMany({ where: { routineId: id } });
      if (data.requiredIds.length) await tx.routineDependency.createMany({ data: data.requiredIds.map((requiredId) => ({ routineId: id, requiredId })) });
    }
    // Those waiting for it out of its new tree no longer do.
    const dropped = outside.length ? (await tx.routineDependency.deleteMany({ where: { requiredId: id, routineId: { in: outside } } })).count : 0;
    if (changed('relatedIds')) await saveRelations(tx, id, data.relatedIds);
    await tx.routine.update({
      where: { id },
      data: {
        ...writtenScalars(data, options),
        // Its own exceptions (`savedExceptions`), when the save touches them.
        ...(touches(options, WHEN_KEYS) && { exceptions: toJson(exceptions) }),
        assignees: changed('assigneeIds') ? relinkRows('contributorId', data.assigneeIds) : undefined,
        beneficiaries: changed('beneficiaryIds') ? relinkRows('contributorId', data.beneficiaryIds) : undefined,
        beneficiaryRelations: changed('beneficiaryRelationIds') ? relinkRows('relationId', data.beneficiaryRelationIds) : undefined,
        categories: changed('categoryIds') ? relinkRows('categoryId', data.categoryIds) : undefined,
        libraryDocuments: linksSet('libraryDocumentIds'),
        projectResources: changed('projectResourceIds') ? relinkRows('resourceId', data.projectResourceIds) : undefined,
      },
    });
    return dropped;
  });
  // A draft along with a parent it leaves: a draft on its own.
  if (current.draftByCascade && data.parentId !== undefined && (data.parentId ?? null) !== current.parentId) await draftsOffTheirParent(ROUTINE_CASCADE_ROWS, [id]);
  // A new project: the assignees follow the routine into it (its sub-routines keep theirs); inherited, they are its
  // parent's, attached with it.
  if (!marksInherited({ parentId: data.parentId, inheritedFields: data.inheritedFields ?? [] }, 'ASSIGNEES')) await followProject(current.projectId, data.projectId ?? null, data.assigneeIds);
  // Its sub-routines inheriting the project follow it, as it does.
  const followed = current.projectId !== (data.projectId ?? null) ? await followInheritedProject(id, options.movedWith ?? [], !options.followingParent) : 0;
  return data.droppedLinks + waiting + followed;
}


/**
 * Checks and saves the changes of a routine (`updateRoutine`). Its occurrences and those of the sub-routines going by
 * its « quand » are checked only when the change touches them (`changedTiming`): asked once for them all, their
 * comments deleted once it is saved. Put in another project, its sub-routines inheriting it move along
 * (`projectFollowers`): its links with them stay.
 * @param {Routine} current Routine as it is (made top-level: its inheritance already made its own).
 * @param {RoutineInput} input Routine.
 * @param {Omit<RoutineSaveOptions, 'copyOf'>} given Save options.
 * @returns {Promise<number>} Links removed because they left its project tree.
 */
async function savedRoutine(current: Routine, input: RoutineInput, given: Omit<RoutineSaveOptions, 'copyOf'>): Promise<number> {
  // Another project, or another parent (its project inherited from it): its sub-routines inheriting it move along,
  // their links with it kept.
  const followers = (input.projectId ?? null) !== current.projectId || (input.parentId ?? null) !== current.parentId ? await projectFollowers(current.id) : [];
  const options = followers.length ? { ...given, movedWith: [...new Set([...(given.movedWith ?? []), ...followers])] } : given;
  const checked = await checkedRoutine(current, input, options);
  const next = options.confirmLoss !== undefined ? changedTiming(checked) : null;
  const losses = next ? (await occurrenceChange([next])).losses : [];
  assertLossConfirmed(losses, options.confirmLoss);
  const removed = await writtenRoutine(checked, options);
  for (const lost of losses) await lost.settle();
  return removed;
}

/**
 * Sub-routines of a routine that inherit its project, and theirs in turn: they follow it to another project.
 * @param {string} id Routine.
 * @returns {Promise<string[]>} Ids.
 */
async function projectFollowers(id: string): Promise<string[]> {
  const found: string[] = [];
  for (let parents = [id]; parents.length; ) {
    parents = (await prisma.routine.findMany({ where: { parentId: { in: parents }, inheritedFields: { has: 'PROJECT' } }, select: { id: true } })).map((child) => child.id);
    found.push(...parents);
  }
  return found;
}

/**
 * After a routine changed project: its sub-routines inheriting the project get the same treatment as a routine moved
 * to it: their own assignees attached to it, their links out of its project tree cut (those moved
 * along, `projectFollowers`, keep theirs; a sub-routine with a project of its own does not move), theirs in turn; archived ones (read only) just follow (`syncInheritedRoutineProjects`,
 * once every one is saved: each is checked with the project it had).
 * @param {string} id Routine whose project changed.
 * @param {readonly string[]} movedWith Routines moved along with it.
 * @param {boolean} sync Stored projects synced at the end (false for a sub-routine following its parent: the parent syncs them).
 * @returns {Promise<number>} Links removed because they left the project tree.
 */
async function followInheritedProject(id: string, movedWith: readonly string[], sync: boolean): Promise<number> {
  const children = await prisma.routine.findMany({ where: { parentId: id, archivedAt: null, inheritedFields: { has: 'PROJECT' } }, orderBy: BY_POSITION, select: { id: true } });
  // Moved together: it and its sub-routines following it; those with a project of their own stay behind.
  const moved = [...new Set([...movedWith, id, ...(await projectFollowers(id))])];
  let dropped = 0;
  for (const child of children) dropped += await updateRoutine(child.id, await inputOf(child.id), { movedWith: moved, followingParent: true });
  if (sync) await syncInheritedRoutineProjects();
  return dropped;
}

/**
 * Timing of a routine once saved with new fields (as `parseRoutine` gives them), its exceptions given or kept; its
 * parent and inherited list those of the input when given (the fields it inherits then are its parent's).
 * @param {Routine} current Routine now.
 * @param {Pick<RoutineInput, 'startDate' | 'recurrence' | 'cases' | 'moments' | 'slotCondition' | 'opensOn' | 'fromTime' | 'dueTime' | 'parentId' | 'inheritedFields' | 'exceptions'>} input New fields.
 * @param {unknown} [exceptions] Its exceptions then. Optional. Default = those of the input, else those it has.
 * @returns {Routine} Routine as it will be (to compute its occurrences).
 */
function timingOf(
  current: Routine,
  input: Pick<RoutineInput, 'startDate' | 'recurrence' | 'cases' | 'moments' | 'slotCondition' | 'opensOn' | 'fromTime' | 'dueTime' | 'parentId' | 'inheritedFields' | 'exceptions'>,
  exceptions: unknown = input.exceptions ?? current.exceptions,
): Routine {
  const json = (value: unknown) => value as Routine['cases'];
  const cases = input.cases ?? [];
  return {
    ...current,
    archivedAt: null,
    startDate: parseDay(input.startDate),
    recurrence: json(input.recurrence),
    cases: json(cases),
    moments: json(cases.length ? [] : input.moments),
    slotCondition: cases.length ? null : json(input.slotCondition ?? null),
    opensOn: json(input.opensOn ?? null),
    fromTime: input.fromTime ?? null,
    dueTime: input.dueTime ?? null,
    scheduleIds: [],
    excludedScheduleIds: [],
    exceptions: json(exceptions),
    parentId: input.parentId === undefined ? current.parentId : input.parentId,
    inheritedFields: input.inheritedFields ?? current.inheritedFields,
  };
}

/** What a change of the « quand » of routines does to their occurrences and to those of the sub-routines going by it. */
interface OccurrenceChange {
  /** Comments, checklists and links with events of the occurrences that disappear, routine by routine (asked once for all: `assertLossConfirmed`). */
  losses: LostOccurrences[];
  /** Moves the comments of the occurrence moved by the change, on the sub-routines it moves too. */
  follow: () => Promise<void>;
  /** Sub-routines whose occurrence moves along. */
  following: string[];
  /**
   * Sub-routines whose occurrence the change takes off its day without bringing it to its new day (merged there into an
   * occurrence they do not have): it would disappear.
   */
  stranded: string[];
}

/**
 * What a change of the rule of routines takes: the comments, checklists and links with events of their occurrences that disappear with it (an
 * occurrence now that the new rule does not have), and of those of every sub-routine going by their « quand » or
 * condition (inherited, up the chain), whose occurrences change with them; a routine's times are not on its
 * occurrences. An occurrence moved by the change keeps its comments: on the routines changed, and on the sub-routines
 * it moves along (`follow`). Refused when one of those sub-routines has ticked it (its ticks would stay behind, as for
 * a routine ticked on that occurrence).
 * @param {readonly Routine[]} nexts Routines once changed (`timingOf`).
 * @param {{ from: string, to: string | null }} [moved] Occurrence moved by the change (its day now, its new day). Optional.
 * @returns {Promise<OccurrenceChange>} Comments lost, their deletion, the comments following the occurrence moved.
 */
async function occurrenceChange(nexts: readonly Routine[], moved?: { from: string; to: string | null }): Promise<OccurrenceChange> {
  const before = await loadScheduleContext();
  const stored = before.routines!;
  const changed = new Map(nexts.map((next) => [next.id, next]));
  const afterRoutines = new Map(stored);
  for (const next of nexts) afterRoutines.set(next.id, { ...stored.get(next.id)!, ...next });
  const after: ScheduleContext = { ...before, memo: new Map(), routines: afterRoutines };
  const ids = [...new Set([...timingHeirs([...changed.keys()], stored), ...timingHeirs([...changed.keys()], afterRoutines)])].filter((id) => stored.has(id));
  const on = (routine: Routine, schedules: ScheduleContext, day: string) => hasOccurrence(routine, day, schedules);
  // Identified by a day, cancelled or not (a cancelled occurrence keeps its rows on the day of its rule).
  const held = (routine: Routine, schedules: ScheduleContext, day: string) => {
    const due = occurrenceDueDayOf(routine, day, schedules);
    return occurrenceSpansBetween(routine, due, due, schedules, true).some((span) => span.date === day);
  };
  const following: string[] = [];
  const stranded: string[] = [];
  const losses = await Promise.all(
    ids.map((id) => {
      // A routine changed is computed as active (its occurrences after an undo of its archiving); a sub-routine as it is.
      const now = changed.has(id) ? { ...stored.get(id)!, archivedAt: null } : stored.get(id)!;
      const then = changed.get(id) ?? afterRoutines.get(id)!;
      const fate =
        moved && !changed.has(id)
          ? followedOccurrence(
              { before: () => held(now, before, moved.from), afterOnDay: () => held(then, after, moved.from), afterOnNewDay: () => held(then, after, moved.to!) },
              moved.to,
            )
          : 'STAYS';
      const follows = moved !== undefined && (changed.has(id) || fate === 'FOLLOWS');
      if (fate === 'FOLLOWS') following.push(id);
      if (fate === 'STRANDED') stranded.push(id);
      return lostOccurrences('routineId', id, (day) => !(follows && day === moved!.from) && on(now, before, day) && !on(then, after, day));
    }),
  );
  if (moved && following.length && (await prisma.routineCheck.count({ where: { routineId: { in: following }, date: parseDay(moved.from) } }))) {
    throw clientError('BAD_USER_INPUT', 'Une sous-routine a déjà coché cette occurrence : décochez-la pour la déplacer, l’annuler ou la rétablir.');
  }
  return {
    losses,
    following,
    stranded,
    follow: async () => {
      if (moved) for (const id of following) await followOccurrence(id, moved.from, moved.to);
    },
  };
}

/**
 * Before a change of the calendar schedules of the workspace (one created, changed, archived, restored or deleted, a
 * kind archived, restored or set « Indisponible », a subscription to a kind of another workspace set « Indisponible »)
 * or of its people (a birthday changed, moved or gone: birth date, archiving, link of a relation to a contributor,
 * creation, deletion), the occurrences of the routines that it makes disappear (their condition, or the slots
 * « Indisponible », no longer leave them any moment; those ticked stay) lose their comments, checklists and links with events, as with a change of their
 * rule. Without `confirmLoss: true` while some would be lost, nothing changes
 * (CONFIRMATION_REQUIRED, asked once for all the routines); confirmed, those are deleted once the change is
 * saved (the caller runs what it returns after its save: a save refused loses nothing). Only the routines of
 * the workspace are looked at (not archived, with a condition or cases; every one when slots « Indisponible » may
 * count), and, for a change of schedules, those of the other workspaces naming them or setting a kind of this
 * workspace « Indisponible ».
 * @param {ScheduleEdit} edit Schedules and people of the workspace once changed.
 * @param {boolean} [confirmLoss] Loss confirmed (true), to confirm (false). Optional. Default = no question.
 * @returns {Promise<AfterSave>} Deletion of those comments, to run once the change is saved.
 */
export async function settleScheduleChange(edit: ScheduleEdit, confirmLoss?: boolean): Promise<AfterSave> {
  const change: ScheduleChange = { workspaceId: currentWorkspaceId(), ...edit };
  // Here: every routine following schedules (the free time counts them all); only those naming birthdays for a change
  // of the people alone. Elsewhere: those naming one of these schedules, or a kind of this workspace (birthdays are
  // never named elsewhere).
  // Slots « Indisponible » before or after: the routines without condition count too.
  const schedulesChange = Boolean(edit.apply || edit.subscription);
  const unavailable =
    schedulesChange &&
    (Boolean(edit.subscription?.unavailable) ||
      (edit.apply ? edit.apply((await prisma.workSchedule.findMany({ include: { type: { select: { archivedAt: true } } } })).map(scheduleRule)).some((rule) => rule.unavailable && !rule.archived) : false) ||
      (await hasUnavailableSlots()));
  const here = await routinesLosing(change, schedulesChange ? () => true : conditionCitesBirthdays, unavailable);
  const own = edit.apply ? new Set((await prisma.workSchedule.findMany({ select: { id: true } })).map((schedule) => schedule.id)) : null;
  const others = own ? await unscopedPrisma.workspace.findMany({ where: { id: { not: change.workspaceId } }, select: { id: true, kind: true } }) : [];
  const elsewhere = await Promise.all(
    others.map((workspace) =>
      runInWorkspace(workspace, async () => {
        // A kind of this workspace « Indisponible » there: every routine there counts.
        const unavailableThere = (await prisma.workScheduleSubscription.count({ where: { sourceWorkspaceId: change.workspaceId, unavailable: true } })) > 0;
        const lost = await routinesLosing(
          change,
          (condition) => conditionScheduleIds(condition).some((id) => own!.has(id)) || conditionKinds(condition).some((kind) => foreignSlotKindWorkspace(kind) === change.workspaceId),
          unavailableThere,
        );
        // Its deletions run in its workspace.
        return lost.map((item) => ({ ...item, settle: () => runInWorkspace(workspace, item.settle) }));
      }),
    ),
  );
  const losses = [...here, ...elsewhere.flat()];
  assertLossConfirmed(losses, confirmLoss);
  return async () => {
    for (const lost of losses) await lost.settle();
  };
}

/**
 * Settling of a change of the people (`settleScheduleChange`): the mutations of contributors and relations
 * give it to their services.
 * @param {boolean | null} [confirmLoss] Loss confirmed. Optional. Default = to confirm.
 * @returns {PeopleChangeSettler} Settler.
 */
export const peopleSettler =
  (confirmLoss?: boolean | null): PeopleChangeSettler =>
  (people) =>
    settleScheduleChange({ people }, confirmLoss ?? false);

/**
 * What a change of schedules takes from the routines of the current workspace whose conditions are concerned (every
 * routine when slots « Indisponible » count): the comments of their occurrences it makes disappear.
 * @param {ScheduleChange} change Schedules once changed.
 * @param {(condition: SlotCondition) => boolean} concerned Whether a condition (of a routine or a case) is concerned.
 * @param {boolean} [every] Every routine, condition or not (slots « Indisponible » before or after). Optional. Default = false.
 * @returns {Promise<LostOccurrences[]>} Losses, by routine.
 */
async function routinesLosing(change: ScheduleChange, concerned: (condition: SlotCondition) => boolean, every = false): Promise<LostOccurrences[]> {
  const [before, after] = await Promise.all([loadScheduleContext(), loadScheduleContext(change)]);
  // Its conditions as it goes: those of its parent when it inherits them.
  const conditionsOf = (stored: Routine) => {
    const routine = occurrenceTiming(stored, before);
    return storedCases(routine).length ? storedCases(routine).map((item) => item.condition) : [storedCondition(routine)];
  };
  const following = (await prisma.routine.findMany({ where: { archivedAt: null } })).filter(
    (routine) => every || conditionsOf(routine).some((condition): condition is SlotCondition => constrains(condition) && concerned(condition!)),
  );
  if (!following.length) return [];
  await placeLegacyRoutineComments(following.map((routine) => routine.id));
  const on = (routine: Routine, schedules: ScheduleContext, day: string) => hasOccurrence(routine, day, schedules);
  return Promise.all(following.map((routine) => lostOccurrences('routineId', routine.id, (day) => on(routine, before, day) && !on(routine, after, day))));
}

/**
 * Routines out of the project tree a routine moves to (none when its tree does not change), those moved along aside.
 * @param {ProjectRootOf} rootOf Root project of each project.
 * @param {readonly { id: string, projectId: string | null }[]} others Routines of the workspace.
 * @param {string} id Routine.
 * @param {string | null} from Its project now.
 * @param {string | null} to Its new project.
 * @param {readonly string[]} [movedWith] Routines moved to it along with it. Optional. Default = none.
 * @returns {string[]} Ids.
 */
function outsideTree(rootOf: ProjectRootOf, others: readonly { id: string; projectId: string | null }[], id: string, from: string | null, to: string | null, movedWith: readonly string[] = []): string[] {
  if (rootOf(from) === rootOf(to)) return [];
  return [...outsideMovedTree(rootOf, others, [id, ...movedWith], to)];
}

/** People, categories, links of a routine to other routines and its documents, as its input (and its conversion into a task) reads them. */
export const ROUTINE_LINKS = {
  assignees: CONTRIBUTOR_ID,
  beneficiaries: CONTRIBUTOR_ID,
  beneficiaryRelations: RELATION_ID,
  categories: CATEGORY_ID,
  requires: { select: { requiredId: true } },
  ...RELATIONS,
  ...LINKED_DOCUMENTS_SELECT,
} as const;

/** A routine with its links, as its input reads it (`ROUTINE_LINKS`). */
type RoutineWithLinks = Prisma.RoutineGetPayload<{ include: typeof ROUTINE_LINKS }>;

/**
 * Current form of a routine as an input.
 * @param {string} id Routine id.
 * @returns {Promise<RoutineInput>} Input.
 */
async function inputOf(id: string): Promise<RoutineInput> {
  return storedInput(await orNotFound(prisma.routine.findUnique({ where: { id }, include: ROUTINE_LINKS }), 'Routine'));
}

/**
 * Form of a routine loaded with its links as an input (`inputOf`; several routines read at once).
 * @param {RoutineWithLinks} routine Routine.
 * @returns {RoutineInput} Input.
 */
function storedInput(routine: RoutineWithLinks): RoutineInput {
  return {
    label: routine.label,
    description: routine.description,
    categoryIds: categoryIdsOf(routine.categories),
    priorityId: routine.priorityId,
    typeId: routine.typeId,
    parentId: routine.parentId,
    startDate: formatDay(routine.startDate),
    recurrence: storedRhythm(routine) ?? (routine.recurrence as RoutineInput['recurrence']),
    fromTime: routine.fromTime,
    dueTime: routine.dueTime,
    scheduleId: null,
    scheduleAnchor: null,
    scheduleIds: [],
    excludedScheduleIds: [],
    slotCondition: storedCondition(routine),
    moments: storedMoments(routine),
    reminders: readReminders(routine.reminders),
    deadTimes: readDeadTimes(routine.deadTimes),
    opensOn: readOpens(routine.opensOn),
    cases: storedCaseRhythms(routine),
    location: routine.location,
    locationLat: routine.locationLat,
    locationLon: routine.locationLon,
    links: readLinks(routine.links),
    travelBefore: routine.travelBefore,
    travelAfter: routine.travelAfter,
    projectId: routine.projectId,
    assigneeIds: contributorIdsOf(routine.assignees),
    beneficiaryIds: contributorIdsOf(routine.beneficiaries),
    beneficiaryRelationIds: relationIdsOf(routine.beneficiaryRelations),
    requiredIds: routine.requires.map((dependency) => dependency.requiredId),
    relatedIds: relatedOf(routine),
    ...linkedDocumentIds(routine),
    inheritedFields: routine.inheritedFields as RoutineInheritableField[],
    // Its occurrences « supprimées » go with it (a copy takes them); its other exceptions stay as they are.
    exceptions: storedRoutineExceptions(routine.exceptions),
  };
}

/**
 * Values a routine goes by for the fields it inherits, as its input holds them: those of the routine
 * it takes each from, up the chain.
 * @param {string} id Routine id.
 * @returns {Promise<Partial<RoutineInput>>} Input values of its inherited fields.
 */
async function inheritedInputOf(id: string): Promise<Partial<RoutineInput>> {
  const effective = effectiveRoutineOf(await loadRoutineInheritance(), id);
  if (!effective) return {};
  const routine: StoredInheritingRoutine = effective.routine;
  const has = (field: RoutineInheritableField) => marksInherited(routine, field);
  return {
    ...(has('PROJECT') && { projectId: routine.projectId }),
    ...(has('ASSIGNEES') && { assigneeIds: routine.assigneeIds }),
    ...(has('BENEFICIARIES') && { beneficiaryIds: routine.beneficiaryIds, beneficiaryRelationIds: routine.beneficiaryRelationIds }),
    ...(has('CATEGORIES') && { categoryIds: routine.categoryIds }),
    ...(has('PRIORITY') && { priorityId: routine.priorityId }),
    ...(has('SLOT_CONDITION') && { slotCondition: storedCondition(routine) }),
    ...(has('OPENS_ON') && { opensOn: readOpens(routine.opensOn) }),
    ...(has('LOCATION') && { location: routine.location, locationLat: routine.locationLat, locationLon: routine.locationLon }),
    ...(has('START_DATE') && { startDate: formatDay(routine.startDate) }),
    ...(has('RECURRENCE') && { recurrence: storedRhythm(routine) ?? (routine.recurrence as RoutineInput['recurrence']) }),
    ...(has('CASES') && { cases: storedCaseRhythms(routine) }),
    ...(has('MOMENTS') && { moments: storedMoments(routine), fromTime: routine.fromTime, dueTime: routine.dueTime }),
    ...(has('EXCEPTIONS') && { exceptions: storedRoutineExceptions(routine.exceptions) }),
  };
}

/**
 * First time of the day of a routine following its rule, as it goes (its parent's when it inherits its moments: its
 * window, for inline edits).
 * @param {string} id Routine id.
 * @returns {Promise<RoutineSlot>} Moment.
 */
export async function momentOf(id: string): Promise<RoutineSlot> {
  const routine = effectiveRoutineOf(await loadRoutineInheritance(), id)?.routine ?? (await findRoutine(id));
  return storedMoments(routine)[0] ?? { fromTime: null, dueTime: null, optional: false };
}

/**
 * Current form of a routine as an input, with some fields changed.
 * @param {string} id Routine id.
 * @param {Partial<RoutineInput>} changes Changes.
 * @param {Pick<RoutineSaveOptions, 'confirmLoss'>} [options] Occurrences made to disappear confirmed. Optional.
 * @returns {Promise<number>} Links removed because they left its project tree.
 */
export async function patchRoutine(id: string, changes: Partial<RoutineInput>, options: Pick<RoutineSaveOptions, 'confirmLoss'> & RoutineInheritanceChange = {}): Promise<number> {
  const current = await inputOf(id);
  const input = patchedInput(current, changes, options);
  // Emptied on purpose: a sub-routine only (its exceptions with them). Only what the patch touches is read, checked and
  // written.
  const removed = await updateRoutine(id, input, { confirmLoss: options.confirmLoss, clear: input.parentId ? options.clear : undefined, touched: patchTouched(changes, options, current, input) });
  // A value given, emptied or another parent: a value now its parent's (or, for its sub-routines, theirs) inherited.
  if (routineFieldsGiven(changes).length || options.clear?.length || changes.parentId !== undefined) await inheritEqualRoutineValues([id]);
  return removed;
}

/**
 * Input of a routine with some fields changed (`patchRoutine`), its inheritance with them.
 * @param {RoutineInput} current Its current form as an input (`inputOf`).
 * @param {Partial<RoutineInput>} changes Changes.
 * @param {RoutineInheritanceChange} [inheritance] Fields made inherited again or emptied on purpose. Optional.
 * @returns {RoutineInput} Input.
 */
export function patchedInput(current: RoutineInput, changes: Partial<RoutineInput>, { inherit, clear }: RoutineInheritanceChange = {}): RoutineInput {
  // A repetition of its own: it no longer follows cases (its own ones may be former values while it inherited them).
  const changed = { ...current, ...(changes.recurrence !== undefined && changes.cases === undefined && { cases: [] }), ...changes };
  const hasParent = Boolean(changed.parentId);
  // Emptied on purpose: a sub-routine only (a routine without parent is left as it is); refused for any routine on a
  // field never emptied.
  const cleared = clearedRoutineInput(clear);
  const patched = { ...changed, ...(hasParent && cleared) };
  // A field given a value or emptied is its own; those set to inherit again are inherited.
  const inheritedFields = changedRoutineInheritance(current.inheritedFields ?? [], { inherit, clear, input: changes, hasParent });
  return withMomentsInOpening({ ...patched, inheritedFields });
}

/**
 * Input of a routine whose moments (of its rule, of each case) keep only the days their occurrences can fall on
 * (`momentsInOpening`): a change of some of its fields (its repetition moved from an occurrence, its « Ouverture » or
 * repetition changed alone, in bulk too) never leaves a moment on days it no longer covers. Those of its rule only
 * without cases; none when they are read with an inherited field (`momentDaysInherited`: its own values may be former ones).
 * @param {RoutineInput} input Input.
 * @returns {RoutineInput} Input.
 */
export function withMomentsInOpening(input: RoutineInput): RoutineInput {
  if (momentDaysInherited(input)) return input;
  return {
    ...input,
    ...(input.moments && !input.cases?.length && { moments: momentsInOpening(input.moments, input.recurrence, readOpens(input.opensOn)) }),
    ...(input.cases && { cases: input.cases.map((item) => ({ ...item, slots: momentsInOpening(item.slots, item.recurrence, readOpens(item.opens)) })) }),
  };
}

/** Fields of routines made inherited again (« Rétablir l'héritage ») or emptied on purpose (« Vider »). */
export interface RoutineInheritanceChange {
  inherit?: RoutineInheritableField[] | null;
  clear?: RoutineInheritableField[] | null;
}

/** Same changes for several routines, their repetition as GraphQL gives it (JSON, checked by the routine schema). */
export type RoutineBulkChanges = Omit<SharedBulkChanges, 'recurrence' | 'cases' | 'moments' | 'slotCondition' | 'opensOn'> &
  Partial<Record<'recurrence' | 'cases' | 'moments' | 'slotCondition' | 'opensOn', unknown>>;

/**
 * Input of one routine of a selection changed at once (`bulkUpdateRoutines`): the same changes given to each; lists
 * inherited added to and removed from those it goes by, now its own; never depending on or related to itself. The
 * fields made inherited again (« Rétablir l'héritage ») or emptied on purpose (« Vider ») apply to a sub-routine only:
 * a routine without parent (once the change made) is left as it is for them.
 * @param {RoutineInput} current Its current form as an input (`storedInput`).
 * @param {{ categoryIds: readonly string[], assigneeIds: readonly string[] } | undefined} goesBy Its lists as it goes (`effectiveRoutine`).
 * @param {RoutineBulkChanges} changes Changes.
 * @param {string} id Routine.
 * @param {readonly string[]} [selection] Routines changed at once. Optional. Default = this one alone.
 * @returns {RoutineInput} Input.
 */
export function bulkRoutineInput(
  current: RoutineInput,
  goesBy: { categoryIds: readonly string[]; assigneeIds: readonly string[] } | undefined,
  changes: RoutineBulkChanges,
  id: string,
  selection: readonly string[] = [id],
): RoutineInput {
  // « Relative à » is both ways: a routine of the selection added (or removed) as related is so with every other one
  // of the selection, which writes its relations after this one and must keep the pair.
  const added = [...(changes.addRelatedIds ?? []), ...(changes.addRelatedIds?.includes(id) ? selection : [])];
  const removed = [...(changes.removeRelatedIds ?? []), ...(changes.removeRelatedIds?.includes(id) ? selection : [])];
  const hasParent = Boolean(changes.parentId !== undefined ? changes.parentId : current.parentId);
  // Refused for any routine (a first time or a repetition never emptied), even one left as it is.
  const cleared = clearedRoutineInput(changes.clearFields);
  const input: RoutineInput = {
    ...current,
    categoryIds: changedList([...(goesBy?.categoryIds ?? current.categoryIds)], changes.addCategoryIds, changes.removeCategoryIds),
    assigneeIds: changedList([...(goesBy?.assigneeIds ?? current.assigneeIds)], changes.addAssigneeIds, changes.removeAssigneeIds),
    // A routine never depends on itself, even when the selection does.
    requiredIds: changedList(current.requiredIds, changes.addRequiredIds, changes.removeRequiredIds).filter((requiredId) => requiredId !== id),
    // Nor is it related to itself.
    relatedIds: changedList(current.relatedIds, added, removed).filter((relatedId) => relatedId !== id),
    ...routineBulkValues(changes),
    // Put under another parent (or none): its inheritance follows, as for one routine (`updateRoutine`).
    ...(changes.parentId !== undefined && { parentId: changes.parentId }),
    // A repetition of its own: it no longer follows its cases.
    ...(changes.recurrence !== undefined && { cases: [] }),
    // Times of its own: a single moment.
    ...((changes.fromTime !== undefined || changes.dueTime !== undefined) && {
      moments: [
        {
          fromTime: changes.fromTime !== undefined ? changes.fromTime : (current.fromTime ?? null),
          dueTime: changes.dueTime !== undefined ? changes.dueTime : (current.dueTime ?? null),
          optional: false,
        },
      ],
    }),
    ...(changes.fromTime !== undefined && { fromTime: changes.fromTime }),
    ...(changes.dueTime !== undefined && { dueTime: changes.dueTime }),
    ...(changes.startDate !== undefined && { startDate: changes.startDate }),
    ...(changes.recurrence !== undefined && { recurrence: changes.recurrence as RoutineInput['recurrence'] }),
    ...(changes.cases !== undefined && { cases: changes.cases as RoutineInput['cases'] }),
    ...(changes.moments !== undefined && { moments: changes.moments as RoutineInput['moments'] }),
    ...(changes.slotCondition !== undefined && { slotCondition: changes.slotCondition as RoutineInput['slotCondition'] }),
    ...(changes.opensOn !== undefined && { opensOn: changes.opensOn as RoutineInput['opensOn'] }),
    ...(hasParent && cleared),
    inheritedFields: changedRoutineInheritance(current.inheritedFields ?? [], { inherit: changes.inheritFields, clear: changes.clearFields, input: changes, hasParent }),
  };
  return withMomentsInOpening(input);
}

/**
 * Applies the same changes to several routines (`bulkRoutineInput`); every routine is checked before any is saved.
 * The routines, what their checks read of the workspace (their inheritance, project trees, links) are read once for
 * all of them, their checks run at once, and their occurrences (with those of the sub-routines going by them) are
 * checked once, only for those whose « quand » changes. Put under another parent (or none), each is then saved as one
 * routine (`updateRoutine`: its inheritance made its own first).
 * @param {string[]} ids Routine ids.
 * @param {RoutineBulkChanges} changes Changes.
 * @param {boolean} [confirmLoss] Occurrences made to disappear, with comments, confirmed (`RoutineSaveOptions`). Optional.
 * @returns {Promise<number>} Links removed because they left the project tree of their routine.
 */
export async function bulkUpdateRoutines(ids: string[], changes: RoutineBulkChanges, confirmLoss?: boolean): Promise<number> {
  // Archived ones are read only: nothing changed when the selection has one.
  await assertNoneArchived('routine', ids);
  const unique = [...new Set(ids)];
  const [loads, rows] = await Promise.all([loadRoutineChecks(), prisma.routine.findMany({ where: { id: { in: unique } }, include: ROUTINE_LINKS })]);
  const byId = mapById(rows);
  const inputs = unique.map((id) => {
    const row = byId.get(id);
    if (!row) throw notFound('Routine');
    return { row, input: bulkRoutineInput(storedInput(row), effectiveRoutineOf(loads.inheritance, id)?.routine, changes, id, unique) };
  });
  // A new project for all: they move together, the links between them stay (as a transfer of tasks).
  // Another project or parent: the selection and the sub-routines inheriting it move along, their links with them kept.
  const moving = changes.projectId !== undefined || changes.parentId !== undefined;
  const movedWith = moving ? [...new Set([...unique, ...(await Promise.all(unique.map(projectFollowers))).flat()])] : [];
  // « Vider » on a sub-routine only (`bulkRoutineInput`): its exceptions emptied with it.
  const clearOf = (input: RoutineInput) => (input.parentId ? changes.clearFields : undefined);
  // Put under another parent or in another project (its sub-routines inheriting the project follow it, their links
  // with the others with them), or a selection holding a routine and one of its sub-routines (what one inherits depends
  // on the other as it is written): each saved in turn, its routine read again as the routines before it left it.
  if (changes.parentId !== undefined || changes.projectId !== undefined || nestsRoutines(unique, new Map(loads.all.map((routine) => [routine.id, routine.parentId])))) {
    return routinesOneByOne(inputs, { movedWith, loads, clearOf }, confirmLoss);
  }
  // Loops checked below, against the final state of the whole selection.
  const checked = await allChecked(inputs.map(({ row, input }) => checkedRoutine(row, input, { movedWith, loopsChecked: true, loads, clear: clearOf(input) })));
  // No loop once the whole selection is saved (each routine with the dependencies the others will have).
  await assertNoDependencyLoop(new Map(checked.map((item) => [item.current.id, item.data.requiredIds])));
  // Asked once for the whole selection and the sub-routines going by them, before any is saved.
  const nexts = confirmLoss !== undefined ? checked.flatMap((item) => changedTiming(item) ?? []) : [];
  const losses = nexts.length ? (await occurrenceChange(nexts)).losses : [];
  assertLossConfirmed(losses, confirmLoss);
  let removed = 0;
  for (const item of checked) removed += await writtenRoutine(item, { movedWith });
  for (const lost of losses) await lost.settle();
  // A value given or emptied: a value now their parent's (or, for their sub-routines, theirs) inherited.
  if (routineFieldsGiven(changes).length || changes.clearFields?.length) await inheritEqualRoutineValues(unique);
  return removed;
}

/**
 * Whether a selection holds a routine and one of its sub-routines (at any depth).
 * @param {readonly string[]} ids Routines selected.
 * @param {ReadonlyMap<string, string | null>} parentOf Parent of each routine of the workspace.
 * @returns {boolean} Nested.
 */
export function nestsRoutines(ids: readonly string[], parentOf: ReadonlyMap<string, string | null>): boolean {
  return ids.some((id) => ids.some((other) => other !== id && isUnderOrSelf(parentOf, id, other)));
}

/**
 * Saves routines of a selection one by one, each as one routine (`updateRoutine`: read again as the routines saved
 * before it left it; made top-level, what it inherited becomes its own first), once all are checked as they will be
 * saved and the occurrences they make disappear confirmed for them all: a selection put under another parent (or
 * none), or holding a routine and one of its sub-routines.
 * @param {{ row: Routine, input: RoutineInput }[]} inputs Routines and their inputs.
 * @param {{ movedWith: readonly string[], loads: RoutineLoads, clearOf: (input: RoutineInput) => RoutineInheritableField[] | null | undefined }} options Routines moved along, loads, fields emptied of each.
 * @param {boolean} [confirmLoss] Occurrences made to disappear, with comments, confirmed. Optional.
 * @returns {Promise<number>} Links removed because they left the project tree of their routine.
 */
async function routinesOneByOne(
  inputs: { row: Routine; input: RoutineInput }[],
  { movedWith, loads, clearOf }: { movedWith: readonly string[]; loads: RoutineLoads; clearOf: (input: RoutineInput) => RoutineInheritableField[] | null | undefined },
  confirmLoss?: boolean,
): Promise<number> {
  const nexts: Routine[] = [];
  const required = new Map<string, readonly string[]>();
  for (const { row, input } of inputs) {
    // Checked as it will be saved: its inheritance changes first (`updateRoutine`).
    const ready = (await reparentedInput(row, input)).input;
    // Loops checked below, against the final state of the whole selection.
    const data = await parseRoutine(ready, row.id, { movedWith, loopsChecked: true, loads });
    required.set(row.id, data.requiredIds);
    if (confirmLoss === undefined) continue;
    nexts.push(timingOf(row, data));
  }
  // No loop once the whole selection is saved (each routine with the dependencies the others will have).
  await assertNoDependencyLoop(required);
  // Asked once for the whole selection and the sub-routines going by them, before any is saved.
  if (nexts.length) assertLossConfirmed((await occurrenceChange(nexts)).losses, confirmLoss);
  let removed = 0;
  for (const { row, input } of inputs) removed += await updateRoutine(row.id, input, { movedWith, loopsChecked: true, clear: clearOf(input), ...(confirmLoss !== undefined && { confirmLoss: true }) });
  return removed;
}

/**
 * Refuses dependencies that form a loop once routines take new ones (the others keeping theirs), nothing saved.
 * @param {ReadonlyMap<string, readonly string[]>} changed Routines changed and the routines each will depend on.
 * @returns {Promise<void>}
 */
async function assertNoDependencyLoop(changed: ReadonlyMap<string, readonly string[]>): Promise<void> {
  const requires = groupBy(await prisma.routineDependency.findMany({ select: { routineId: true, requiredId: true } }), (link) => link.routineId);
  const next = (id: string) => changed.get(id) ?? (requires.get(id) ?? []).map((link) => link.requiredId);
  for (const [id, requiredIds] of changed) {
    if (requiredIds.length && reaches(next, [...requiredIds], id)) throw fieldError('requiredIds', LINK_LOOP_MESSAGE);
  }
}

/** Writes of the draft state of the routines, with their sub-routines. */
export const ROUTINES_DRAFT_WRITES = { ROUTINE: ROUTINE_CASCADE_ROWS } satisfies Partial<DraftWrites>;

/**
 * Archives or restores routines (an archived one is no longer due), each with its sub-routines, as the tasks: archiving
 * archives its active sub-routines along; restoring restores those archived along and its archived parents (alone).
 * Each must exist (an id given twice counts once); archiving keeps the date of those archived already, and is refused, before anything changes, when one is a draft; in one transaction (restored under a draft, one with time spent refuses them all).
 * @param {string[]} ids Routine ids.
 * @param {boolean} archived Target state.
 * @returns {Promise<number>} Number of routines given that changed state (their sub-routines aside).
 */
export async function bulkSetRoutinesArchived(ids: string[], archived: boolean): Promise<number> {
  const unique = [...new Set(ids)];
  await assertAllExist(prisma.routine, unique, 'Routine');
  if (!unique.length) return 0;
  const changed = await prisma.routine.count({ where: { id: { in: unique }, archivedAt: archived ? null : { not: null } } });
  // One under another one of the selection goes with it; a draft refuses it all, before anything changes.
  const topmost = await topmostIds('routine', unique);
  if (archived) await refuseDraftsArchived('ROUTINE', topmost);
  // Restored under a draft: as drafts along with it, never one with time spent; a refusal leaves them all as they were.
  await inTransaction(async () => {
    for (const id of topmost) await archiveTree<Routine>('routine', ROUTINE_CASCADE_ROWS, id, archived, 'Routine', (ids) => refuseTimeSpent('routine', ids));
  }).catch((error: unknown) => rethrowTimeout(error, BULK_ARCHIVE_TIMEOUT_ERROR));
  return changed;
}

/** Deletion of routines whose transaction ran out of time (rolled back). */
const ROUTINES_DELETE_TIMEOUT_ERROR = 'La suppression a pris trop de temps : rien n’a été supprimé. Réessayez avec moins de routines.';

/** Writes of the routines deleted (`deleteTreeItems`). */
const ROUTINE_TREE_ROWS: TreeItemRows = {
  liftChildren: (id, parentId) => prisma.routine.updateMany({ where: { parentId: id }, data: { parentId } }),
  removeOne: (id) => prisma.routine.delete({ where: { id } }),
  removeAll: (ids) => prisma.routine.deleteMany({ where: { id: { in: ids } } }),
  forget: (ids) => forgetFilterValues(ids),
  lifted: (ids) => draftsOffTheirParent(ROUTINE_CASCADE_ROWS, ids),
};

/**
 * Deletes routines: each with its sub-routines, or alone (its sub-routines then go one level up). Their ticks,
 * dependencies, relations, lists and checklists go with them; their tracked time stays (without them), but the times
 * they leave with nothing attached (no project, task, other routine or event; not billed) are deleted with them, and
 * their ids leave the saved filters, in one transaction. Ids missing are skipped.
 * @param {string[]} ids Routine ids.
 * @param {boolean} deleteSubRoutines Their sub-routines are deleted too (else moved up a level).
 * @returns {Promise<number>} Number of routines given that were deleted.
 */
export async function bulkDeleteRoutines(ids: string[], deleteSubRoutines: boolean): Promise<number> {
  const count = await prisma.routine.count({ where: { id: { in: [...new Set(ids)] } } });
  await deleteTreeItems('routine', ROUTINE_TREE_ROWS, ids, deleteSubRoutines, async (gone) => {
    // Sub-routines left by their deleted parent keep, as their own, what they inherited.
    await freezeRoutineInheritance((await prisma.routine.findMany({ where: { parentId: { in: gone }, id: { notIn: gone } }, select: { id: true } })).map((routine) => routine.id));
    await releaseSubjectTime({ routineIds: gone });
  }).catch((error: unknown) => rethrowTimeout(error, ROUTINES_DELETE_TIMEOUT_ERROR));
  return count;
}

/**
 * Moves a routine (not an archived one) in the global manual order, just before another routine (or at the end), and
 * optionally under another parent (not an archived one); its categories may change with it (moved from a category to
 * another). Placing relative to a neighbour works the same in a filtered view, its parent hidden.
 * @param {string} id Routine moved.
 * @param {string | null} beforeId Routine to place it before, or null for the end.
 * @param {string | null} [parentId] New parent, null for a top-level routine; undefined keeps the parent. Optional.
 * @param {string[] | null} [categoryIds] New categories. Optional. Default = unchanged.
 * @param {boolean} [confirmLoss] Occurrences a new parent makes disappear (its « quand » inherited), with comments,
 * confirmed, as in the panel (`RoutineSaveOptions`): unconfirmed, nothing moves. Optional. Default = false.
 * @returns {Promise<void>}
 */
export async function moveRoutine(id: string, beforeId: string | null, parentId?: string | null, categoryIds: string[] | null = null, confirmLoss = false): Promise<void> {
  const routine = await findActive(prisma.routine, id, 'Routine');
  // The neighbour first: nothing is changed when it is unknown. The parent is checked (exists, not archived, no loop)
  // by the regular update.
  if (beforeId && beforeId !== id) await assertExists(prisma.routine, beforeId, 'Routine');
  const reparent = parentId !== undefined && parentId !== routine.parentId;
  if (reparent || categoryIds) await patchRoutine(id, { ...(reparent && { parentId }), ...(categoryIds && { categoryIds }) }, { confirmLoss });
  await moveBefore('routine', (item, position) => prisma.routine.update(atPosition(item, position)), id, beforeId, 'Routine');
}

/**
 * Whether an occurrence of a routine has opened by a day: due on or before it, or opened (« Ouverture ») on or
 * before it while due later.
 * @param {Routine} routine Routine.
 * @param {string} occurrence Occurrence (its due day).
 * @param {string} today Day.
 * @param {ScheduleContext} schedules Schedules.
 * @returns {boolean} Opened.
 */
function hasOpened(routine: Routine, occurrence: string, today: string, schedules: ScheduleContext): boolean {
  const span = occurrenceOn(routine, occurrence, schedules);
  const due = span?.end ?? occurrence;
  return due <= today || (span !== undefined && span.start <= today);
}

/** Refusal of a day given that designates no occurrence of the routine. */
export const NO_OCCURRENCE = 'Cette routine n’a pas d’occurrence ce jour-là.';

/**
 * Checks that a time of the day of an occurrence of a routine can be ticked or unticked, nothing written.
 * @param {Routine & { checks?: readonly RoutineTick[] }} routine Routine (with its latest ticks: the current occurrence among two due the same day).
 * @param {ScheduleContext} slots Schedules.
 * @param {string | null} [date] Occurrence date. Optional. Default = the current occurrence.
 * @param {number | null} [slot] Time of the day (index). Optional. Default = 0.
 * @param {Date | null} [doneAt] When it was done (never in the future). Optional.
 * @param {boolean} [ticking] Ticked (true) or unticked. Optional. Default = true.
 * @returns {{ occurrence: string, index: number }} Occurrence and time of the day.
 */
function checkableOccurrence(routine: Routine & { checks?: readonly RoutineTick[] }, slots: ScheduleContext, date?: string | null, slot?: number | null, doneAt?: Date | null, ticking = true): { occurrence: string; index: number } {
  refuseArchived(routine);
  // The occurrence current when it was done (« faite à 03:00 » ticked at 23:00: the night started the evening before),
  // else now.
  const occurrence = date ?? occurrencesOf(routine, (ticking && doneAt) || new Date(), slots, !ticking).current;
  if (!occurrence) throw clientError('BAD_USER_INPUT', 'Cette routine n’a pas encore commencé.');
  // A tick is always taken away (nothing else to check: an untick that finds none changes nothing).
  if (!ticking) return { occurrence, index: slot ?? 0 };
  // A day given is one of its occurrences (not called off, not before its start, on its rule or moved there).
  if (date && !hasOccurrence(routine, date, slots)) throw clientError('BAD_USER_INPUT', NO_OCCURRENCE);
  // During its « Ouverture » an occurrence due later is ticked like the one due today.
  if (!hasOpened(routine, occurrence, parisToday(), slots)) throw clientError('BAD_USER_INPUT', 'Une occurrence à venir ne peut pas être cochée.');
  const index = slot ?? 0;
  if (index < 0 || index >= Math.max(1, slotsOf(routine, occurrence, slots).length)) throw clientError('BAD_USER_INPUT', MOMENT_NOT_FOUND);
  if (doneAt && doneAt.getTime() > Date.now()) throw fieldError('doneAt', 'Une routine ne peut pas être faite dans le futur.', 'Heure à venir.');
  return { occurrence, index };
}

/**
 * Prisma write ticking or unticking a time of the day of an occurrence.
 * @param {string} id Routine id.
 * @param {boolean} done Target state.
 * @param {string} occurrence Occurrence date.
 * @param {number} index Time of the day.
 * @param {Date | null} [doneAt] When it was done. Optional. Default = now.
 * @returns {Prisma.PrismaPromise<unknown>} Write.
 */
function checkWrite(id: string, done: boolean, occurrence: string, index: number, doneAt?: Date | null): Prisma.PrismaPromise<unknown> {
  const date = parseDay(occurrence);
  // When it was done: now, unless given (ticked after the fact).
  if (done) return prisma.routineCheck.upsert({ where: { routineId_date_slot: { routineId: id, date, slot: index } }, create: { routineId: id, date, slot: index, ...(doneAt && { doneAt }) }, update: doneAt ? { doneAt } : {} });
  return prisma.routineCheck.deleteMany({ where: { routineId: id, date, slot: index } });
}

/** Refusal of a tick by hand on a routine that has sub-routines (a group, never ticked). */
const PARENT_TICK = 'Une routine qui a des sous-routines ne se coche pas : cochez ses sous-routines.';

/** Refusal of a tick by hand on a draft routine (it counts nowhere: no occurrence). */
export const DRAFT_TICK_MESSAGE = 'Brouillon : rendez-le actif pour le cocher.';

/**
 * Ticks or unticks a time of the day of an occurrence of a routine (by default the first time of its current one).
 * An occurrence can be ticked from its first day (« Ouverture »), even due later. A draft is not ticked
 * (`DRAFT_TICK_MESSAGE`).
 * @param {string} id Routine id.
 * @param {boolean} done Target state.
 * @param {string | null} [date] Occurrence date. Optional. Default = the current occurrence.
 * @param {number | null} [slot] Time of the day (index). Optional. Default = 0.
 * @param {Date | null} [doneAt] When it was done (ticked after the fact; never in the future). Optional. Default = now.
 * @returns {Promise<string>} Occurrence date.
 */
export async function setRoutineDone(id: string, done: boolean, date?: string | null, slot?: number | null, doneAt?: Date | null): Promise<string> {
  const [routine, slots, checks] = await Promise.all([findActive(prisma.routine, id, 'Routine'), loadScheduleContext(), prisma.routineCheck.findMany({ where: { routineId: id }, ...LATEST_CHECKS })]);
  if (routine.draft) throw clientError('BAD_USER_INPUT', DRAFT_TICK_MESSAGE);
  // A parent is a group of its sub-routines: never ticked (its ticks of before stay, not shown).
  if (hasSubRoutines(id, slots)) throw clientError('BAD_USER_INPUT', PARENT_TICK);
  const { occurrence, index } = checkableOccurrence({ ...routine, checks }, slots, date, slot, doneAt, done);
  await checkWrite(id, done, occurrence, index, doneAt);
  return occurrence;
}

/**
 * Ticks or unticks the current occurrence of several routines (those not started yet, the archived ones and the
 * drafts are left aside), or the
 * occurrence given for each (`dates`, the day that identifies it: the one a screen shows, and the one an « Annuler »
 * puts back); all are checked before the first is written, then written together. Ticked « Faites le » a day, each time
 * of the day not ticked yet is done that day at its scheduled time (`routineBulkDoneAt`: its « jusqu’à », else its
 * « dès »; without any, now today and noon another day; never later than now), else now; one already ticked keeps the
 * time it was done at.
 * @param {string[]} ids Routine ids.
 * @param {boolean} done Target state.
 * @param {string | null} [doneOn] Day they were done (YYYY-MM-DD, not after today); ticking only. Optional. Default = now.
 * @param {string[] | null} [dates] Occurrence of each routine (same order as `ids`). Optional. Default = the current one of each (unticking: the one ticked last of two due the same day).
 * @param {{ id: string, slot: number, doneAt: Date }[] | null} [ticks] Ticking: only these times of the day, each at the
 * time it was done (the « Annuler » of an untick gives back those it unticked, `doneOn` aside). Optional. Default = every
 * time of the day of each occurrence.
 * @returns {Promise<number>} Number of routines changed.
 */
export async function bulkSetRoutinesDone(
  ids: string[],
  done: boolean,
  doneOn: string | null = null,
  dates: string[] | null = null,
  ticks: { id: string; slot: number; doneAt: Date }[] | null = null,
): Promise<number> {
  const today = parisToday();
  if (done && doneOn && doneOn > today) throw fieldError('doneOn', 'Une routine ne peut pas être faite dans le futur.', 'Jour à venir.');
  if (dates && dates.length !== ids.length) throw clientError('BAD_USER_INPUT', 'Une occurrence par routine.');
  const dateOf = new Map(dates ? ids.map((id, index) => [id, dates[index]]) : []);
  // The times of the day given, with when each was done.
  const given = done && ticks ? new Map(ticks.map((tick) => [`${tick.id}:${tick.slot}`, tick.doneAt])) : null;
  const now = new Date();
  const context = await loadScheduleContext();
  const writes: { id: string; occurrence: string; index: number; doneAt: Date | null }[] = [];
  let count = 0;
  // An archived routine is read only, a draft counts nowhere: neither ticked, both left aside.
  for (const routine of await prisma.routine.findMany({ where: { id: { in: ids }, archivedAt: null, ...NOT_DRAFT }, include: { checks: LATEST_CHECKS } })) {
    // A parent is a group of its sub-routines: never ticked, left aside.
    if (hasSubRoutines(routine.id, context)) continue;
    // Unticked without a day given: the occurrence last ticked among two due the same day. Now: the one still running
    // (a night due the day before, until its end) first.
    const current = dateOf.get(routine.id) ?? occurrencesOf(routine, now, context, !done).current;
    if (!current) continue;
    // Ticked already: kept as it is, with the time it was done at.
    const ticked = new Set((ticksOf(routine, context) ?? []).filter((check) => formatDay(check.date) === current).map((check) => check.slot));
    // Every time of the day, or none of them.
    const daySlots = slotsOf(routine, current, context);
    for (let slot = 0; slot < Math.max(1, daySlots.length); slot += 1) {
      if (done && ticked.has(slot)) continue;
      // A moment possible on no day of the occurrence does not count: not ticked with the others.
      if (done && !given && daySlots[slot] && !momentPossible(daySlots[slot])) continue;
      const at = given?.get(`${routine.id}:${slot}`);
      if (given && !at) continue;
      const doneAt = at ?? (done && doneOn ? routineBulkDoneAt(doneOn, daySlots[slot] ?? { fromTime: null, dueTime: null }, now) : null);
      writes.push({ id: routine.id, doneAt, ...checkableOccurrence(routine, context, current, slot, doneAt, done) });
    }
    count += 1;
  }
  await prisma.$transaction(writes.map((write) => checkWrite(write.id, done, write.occurrence, write.index, write.doneAt)));
  return count;
}

/**
 * Refuses to move or change an occurrence of a routine that is ticked (one of its times of the day); a routine that has
 * sub-routines neither archived nor drafts is never ticked (its ticks of before are not read).
 * @param {string} id Routine id.
 * @param {string} date Occurrence (the day that identifies it: its day, or the day of its rule when kept apart).
 * @param {'déplacer' | 'changer'} verb What is refused, in the message.
 * @returns {Promise<void>}
 */
async function assertNotTicked(id: string, date: string, verb: 'déplacer' | 'changer'): Promise<void> {
  if (await prisma.routine.count({ where: { parentId: id, archivedAt: null, ...NOT_DRAFT } })) return;
  if (await prisma.routineCheck.count({ where: { routineId: id, date: parseDay(date) } })) {
    throw clientError('BAD_USER_INPUT', `Cette occurrence est déjà cochée : décochez-la pour la ${verb}.`);
  }
}

/** What becomes of an occurrence moved onto a day that has its own: both kept apart, or merged into one. */
export type SameDayChoice = 'KEEP_BOTH' | 'MERGE';

/** Exceptions of a routine as a write reads them: those that apply (`liveExceptions`), and those ignored, kept as they are. */
interface WriteExceptions {
  live: RoutineException[];
  dead: RoutineException[];
}

/**
 * Exceptions of a routine for a write: it reads and changes those that apply only (one left by a change of the rule
 * is neither changed nor taken for the occurrence of its day), and keeps the others as they are; the days written
 * stand apart from their periods first (`withDayApart`), a period « annulée » or « modifiée » applying whole.
 * @param {RoutineTiming} routine Routine (its « quand » as it goes).
 * @param {ScheduleContext} schedules Schedules.
 * @param {readonly string[]} [days] Days written (an occurrence changed, the day it goes to). Optional. Default = none.
 * @returns {WriteExceptions} Exceptions.
 */
function writeExceptions(routine: RoutineTiming, schedules: ScheduleContext, days: readonly string[] = []): WriteExceptions {
  const stored = days.reduce<RoutineException[]>((list, day) => withDayApart(list, day), storedRoutineExceptions(routine.exceptions));
  const live = occurrenceChanges(stored).filter((move) => exceptionEnd(move) > move.date || isLiveMove(routine, schedules, move));
  const kept = new Set(live);
  // Its occurrences « supprimées » and the exceptions ignored are kept as they are.
  return { live, dead: stored.filter((move) => !kept.has(move)) };
}

/**
 * Exceptions to save: those changed, with those ignored kept as they were.
 * @param {readonly RoutineException[]} dead Exceptions ignored.
 * @param {readonly RoutineException[]} exceptions Exceptions that apply, changed.
 * @returns {RoutineException[]} Exceptions, by day of the rule.
 */
const withDead = (dead: readonly RoutineException[], exceptions: readonly RoutineException[]): RoutineException[] => [...dead, ...exceptions].sort((a, b) => a.date.localeCompare(b.date));

/**
 * Refuses exceptions past the common limits (`exceptionLimitErrors`: 5000 in all, 500 « annulée » or « modifiée »).
 * @param {readonly RoutineException[]} exceptions Exceptions to save.
 * @returns {void}
 */
function assertExceptionLimits(exceptions: readonly RoutineException[]): void {
  const [message] = exceptionLimitErrors(exceptions);
  if (message) throw clientError('BAD_USER_INPUT', message);
}

/**
 * Whether a day identifies another occurrence of a routine than the one coming from a day of its rule (its ticks,
 * comments, checklist and links with events are on that day): one moved there, one kept apart or cancelled from it,
 * or the occurrence of its rule there while it stays on it, or one merged from it into another occurrence (the day of
 * its rule stays its own until the merge is undone; not the day it went into) (`dayTakenByExceptions`).
 * @param {RoutineTiming} routine Routine (its « quand » as it goes).
 * @param {ScheduleContext} schedules Schedules.
 * @param {readonly RoutineException[]} exceptions Exceptions that apply.
 * @param {string} from Day of the rule of the occurrence looked at.
 * @param {string} day Day.
 * @returns {boolean} Taken by another one.
 */
function identifiesAnother(routine: RoutineTiming, schedules: ScheduleContext, exceptions: readonly RoutineException[], from: string, day: string): boolean {
  return dayTakenByExceptions(exceptions, from, day) ?? ruleSpans(routine, day, day, schedules, true).some((span) => span.end === day);
}

/**
 * Refuses a write on an occurrence (move, change, cancel) given by a day that no longer designates one (`NO_OCCURRENCE`):
 * its exception took it away (merged into another occurrence, moved to another day: a stale tab), or neither an
 * exception nor its rule has it that day (its doability aside: a day of its rule left without a moment still counts).
 * @param {RoutineTiming} routine Routine (its « quand » as it goes).
 * @param {ScheduleContext} schedules Schedules.
 * @param {readonly RoutineException[]} exceptions Exceptions that apply.
 * @param {string} date Day given (the day that identifies the occurrence).
 * @returns {void}
 */
function assertDesignated(routine: RoutineTiming, schedules: ScheduleContext, exceptions: readonly RoutineException[], date: string): void {
  if (!designatesOccurrence(exceptions, date, (day) => ruleSpans(routine, day, day, schedules, true).some((span) => span.end === day))) throw clientError('BAD_USER_INPUT', NO_OCCURRENCE);
}

/** Refusal of a move that would give an occurrence the day another one is identified by. */
const ORIGIN_TAKEN = 'Une autre occurrence a été déplacée sur son jour d’origine : elle ne peut que fusionner avec celle de ce jour.';

/** Refusal of an occurrence put back on its day (or cancelled) while another one moved there is identified by it. */
const BACK_TAKEN = 'Une autre occurrence a été déplacée sur son jour d’origine : déplacez-la d’abord.';

/**
 * How an occurrence moved to a day is identified there (`RoutineMoveJoin`): by that day, or kept apart (by the day of
 * its rule), or merged into the occurrence of that day. Onto a day that already has another occurrence of the
 * routine, the choice is asked (unanswered: CONFIRMATION_REQUIRED, extension `lost.merge`, nothing moves): both kept
 * apart (`KEEP_BOTH`), or merged into one (`MERGE`: the occurrence of that day, with its own days and times, takes the
 * comments, checklist and links of the one moved). Onto a day free but identifying another occurrence (one moved away
 * from it and kept apart, one cancelled there), it is kept apart without a question. Two occurrences never share a
 * day that identifies them: when both its new day and the day of its rule identify others, the move is refused; back
 * on its own day while another one moved there is identified by it, refused too.
 * @param {RoutineTiming} routine Routine as it goes, before the move.
 * @param {ScheduleContext} schedules Schedules.
 * @param {readonly RoutineException[]} exceptions Exceptions that apply (`writeExceptions`).
 * @param {string} date Occurrence moved (the day that identifies it).
 * @param {string | null} to Its new day (null: called off).
 * @param {SameDayChoice} [choice] Answer to the question. Optional. Default = not answered.
 * @returns {RoutineMoveJoin} How it is identified.
 */
function sameDayJoin(routine: RoutineTiming, schedules: ScheduleContext, exceptions: readonly RoutineException[], date: string, to: string | null, choice?: SameDayChoice): RoutineMoveJoin {
  const from = movedFrom(exceptions, date);
  // Called off: identified by the day of its rule, as when back on it.
  if (!to || to === from) {
    if (date !== from && identifiesAnother(routine, schedules, exceptions, from, from)) throw clientError('BAD_USER_INPUT', BACK_TAKEN);
    return 'OWN';
  }
  // Already on that day (its times changed): as it is.
  const current = exceptions.find((move) => move.date === from);
  if (current && exceptionDay(current) === to) return current.apart ? 'APART' : 'OWN';
  const others = occurrenceSpansBetween(routine, to, to, schedules).filter((span) => span.end === to && span.date !== date);
  const originTaken = identifiesAnother(routine, schedules, exceptions, from, from);
  if (!others.length) {
    if (!identifiesAnother(routine, schedules, exceptions, from, to)) return 'OWN';
    if (originTaken) {
      // The day of an occurrence merged into another one stays its own until the merge is undone.
      const reason = mergedAway(exceptions, to) ? 'Ce jour reste celui d’une occurrence fusionnée avec une autre et son jour d’origine désigne déjà une autre occurrence' : 'Ce jour et son jour d’origine désignent déjà d’autres occurrences';
      throw clientError('BAD_USER_INPUT', `${reason} : choisissez un autre jour.`);
    }
    return 'APART';
  }
  if (!choice) throw clientError('CONFIRMATION_REQUIRED', 'Ce jour a déjà son occurrence : choisissez de garder les deux ou de les fusionner.', { lost: { merge: to } });
  if (choice === 'MERGE') {
    // Only with the occurrence that day identifies (not with one kept apart there).
    if (!others.some((span) => span.date === to)) throw clientError('BAD_USER_INPUT', 'Cette occurrence ne peut pas être fusionnée avec celle de ce jour : gardez les deux.');
    return 'MERGED';
  }
  if (originTaken) throw clientError('BAD_USER_INPUT', ORIGIN_TAKEN);
  return 'APART';
}

/**
 * Moves an occurrence of a routine to another day (postponed or brought forward) and / or other times: an exception
 * to its rule. Back to its own day and times, the exception is removed. A ticked occurrence is not moved.
 * @param {string} id Routine id.
 * @param {string} date Occurrence (the day that identifies it: its day, or the day of its rule when kept apart).
 * @param {string} to New day (its day: other times only).
 * @param {RoutineMoveTimes} [times] Times of each of its times of the day (null: those of its rule); none given: those it had kept. Optional.
 * @param {SameDayChoice} [sameDay] Onto a day that has its own occurrence: both kept apart, or merged (unanswered: CONFIRMATION_REQUIRED, nothing moves; `sameDayJoin`). Optional.
 * @returns {Promise<string>} Day that identifies the occurrence now (its new day, or the day of its rule when kept apart).
 */
export async function moveRoutineOccurrence(id: string, date: string, to: string, times?: RoutineMoveTimes, sameDay?: SameDayChoice): Promise<string> {
  const found = await findActive(prisma.routine, id, 'Routine');
  await placeLegacyRoutineComments([id]);
  await assertNotTicked(id, date, 'déplacer');
  const schedules = await loadScheduleContext();
  // Its « quand » as it goes: its exceptions, inherited, are the base of its own from then on.
  const routine = occurrenceTiming(found, schedules);
  const { live: stored, dead } = writeExceptions(routine, schedules, [date, to]);
  assertDesignated(routine, schedules, stored, date);
  // One following an exception of its parent: only its parent changes it.
  await assertNotBoundByParent(found, movedFrom(stored, date));
  let changed: RoutineMoveTimes | undefined;
  if (times !== undefined) {
    // Only the times that differ from those of its rule are kept.
    const parsed = parseInput(routineMoveTimesSchema, times);
    const base = ruleSlotsOn(routine, movedFrom(stored, date), schedules);
    const slots = base.length ? base : [{ fromTime: null, dueTime: null }];
    for (const [index, item] of (parsed ?? []).entries()) {
      if (!item) continue;
      parseInput(routineSlotSchema, { ...item, optional: false });
      assertAtInWindow(item.at, withLength(item, slots[index]));
    }
    changed = slots.map((slot, index) => {
      const value = parsed?.[index] ?? null;
      return value && (value.fromTime !== slot.fromTime || value.dueTime !== slot.dueTime || value.at) ? value : null;
    });
  }
  // Checked from the day it is on now.
  const from = occurrenceDueDay(stored, date);
  const day = parseInput(daySchema(), to);
  parseInput(routineExceptionSchema, { date: from, kind: 'MOVED', ...(day !== from && { startDate: day }), times: changed?.some(Boolean) ? changed : null });
  if (day < formatDay(routine.startDate)) throw fieldError('to', 'La routine n’a pas encore commencé ce jour-là.');
  const exceptions = withMove(stored, date, day, changed, sameDayJoin(routine, schedules, stored, date, day, sameDay));
  assertExceptionLimits(withDead(dead, exceptions));
  return saveExceptions(found, { before: stored, exceptions, dead }, date);
}

/**
 * Range of a moment as given, with the length of the moment of its rule that day when it has the same start and end
 * (`minutes`, over several days too; a window running into a later day: up to its end then, `endDays`, `endTime`).
 * @param {{ fromTime: string | null, dueTime: string | null }} window Hours given.
 * @param {Pick<RoutineDaySlot, 'fromTime' | 'dueTime' | 'minutes' | 'endDays' | 'endTime'> | undefined} ruled Moment of its rule that day.
 * @returns {{ fromTime: string | null, dueTime: string | null, minutes: number | null }} Range.
 */
function withLength(window: { fromTime: string | null; dueTime: string | null }, ruled: Pick<RoutineDaySlot, 'fromTime' | 'dueTime' | 'minutes' | 'endDays' | 'endTime'> | undefined) {
  // The same moment: the same start, and its end that day (a day of a moment over several days ends at midnight: its last end).
  const sameEnd = ruled && (ruled.dueTime === window.dueTime || (ruled.dueTime === null && (ruled.endTime ?? null) === window.dueTime));
  if (!ruled || !window.fromTime || ruled.fromTime !== window.fromTime || !sameEnd) return { ...window, minutes: null };
  const runs = ruled.endDays ? ruled.endDays * DAY_MINUTES + (ruled.endTime ? timeToMinutes(ruled.endTime) : 0) - timeToMinutes(window.fromTime) : null;
  return { fromTime: window.fromTime, dueTime: window.dueTime, minutes: ruled.minutes ?? runs };
}

/**
 * Refuses the start of a block placed by hand (`at`) out of the range of its moment (`atInWindow`).
 * @param {string | null | undefined} at Start of the block (HH:MM); none: nothing to check.
 * @param {{ fromTime: string | null, dueTime: string | null, minutes: number | null }} window Range of the moment.
 * @returns {void}
 * @throws {GraphQLError} Out of the range.
 */
function assertAtInWindow(at: string | null | undefined, window: { fromTime: string | null; dueTime: string | null; minutes: number | null }): void {
  if (at && !atInWindow(at, window)) throw fieldError('at', 'L’heure du bloc doit tomber dans la plage du moment.');
}

/**
 * Saves exceptions given on a routine (`ownExceptionsData`: its own ones, inherited ones kept while it inherits them); the ticks aside, the rows of the
 * occurrence moved (comments, checklist, links with events) follow it to the day that identifies it now (cancelled:
 * the day of its rule; merged: the occurrence it went into, the rows it brought noted on its exception), on it and on
 * the sub-routines taking its exceptions (theirs move with it).
 * @param {Routine} routine Routine (stored).
 * @param {{ before: readonly RoutineException[], exceptions: readonly RoutineException[], dead?: readonly RoutineException[] }} exceptions Its exceptions that apply as it went (inherited ones included), and now; those ignored, kept.
 * @param {string} date Occurrence moved (the day that identified it).
 * @returns {Promise<string>} Day that identifies it now.
 */
async function saveExceptions(routine: Routine, { before, exceptions, dead = [] }: { before: readonly RoutineException[]; exceptions: readonly RoutineException[]; dead?: readonly RoutineException[] }, date: string): Promise<string> {
  // Its exceptions rewritten: a stored part unreadable would be lost.
  assertTimingReadable(routine);
  const from = movedFrom(before, date);
  const move = exceptions.find((item) => item.date === from);
  // Back on its day, or cancelled: the day of its rule.
  const key = move ? moveKey(move) : from;
  const moved = { from: date, to: key };
  const draft = await ownExceptionsData(routine, withDead(dead, exceptions));
  // Cancelled too: the sub-routines taking its exceptions have their rows back on the day of its rule with it.
  const { follow, following, stranded } = await occurrenceChange([{ ...routine, ...draft, exceptions: draft.exceptions as Routine['exceptions'] }], moved);
  // Merged into another occurrence: the rows it brings are noted, to give them back if the merge is undone.
  const prior = before.find((item) => item.date === from);
  const merging = move?.merged && !prior?.merged;
  // A sub-routine taking its exceptions without an occurrence on that day would lose its own (and its rows); more rows
  // than a merge notes could not be given back.
  const strandedRefusal = merging ? mergeRefusal(stranded.length) : null;
  if (strandedRefusal) throw clientError('BAD_USER_INPUT', strandedRefusal);
  const mergedRows = merging ? await occurrenceRowIds('routineId', [routine.id, ...following], date) : [];
  // Its links with shopping lists the day it goes to has already: dropped by the merge, noted to be made again if it is
  // undone (`ShoppingListRoutineMerge`), counted by the refusal.
  const mergedShoppingLinks = merging ? await shoppingLinksMerged([routine.id, ...following], date, key) : [];
  const rowsRefusal = merging ? mergeRefusal(0, mergedRows.length, mergedShoppingLinks.length) : null;
  if (rowsRefusal) throw clientError('BAD_USER_INPUT', rowsRefusal);
  await noteMergedShoppingLinks(mergedShoppingLinks, from);
  // Cancelled or merged: the exception it had before is kept, given back when that is undone.
  const previous = move && previousMove(prior, move);
  const saved = exceptions.map((item) => (item === move && (merging || previous) ? { ...item, ...(merging && { mergedRows }), ...(previous && { previous }) } : item));
  await prisma.routine.update({ where: { id: routine.id }, data: await ownExceptionsData(routine, withDead(dead, saved)) });
  await followOccurrence(routine.id, moved.from, moved.to);
  await follow();
  // An exception now its parent's (or, for its sub-routines, theirs): left out, inherited.
  await inheritEqualRoutineValues([routine.id]);
  await pruneMergedShoppingLinks();
  return key;
}

/**
 * Places the comments of routines written before they were on occurrences on the occurrence current on
 * the day each was written (Paris time; none: the next one; none either, its repetition ended: the last one; else the
 * first one, else the first day of the routine), and
 * saves them there. Archived routines are computed as if they were not.
 * @param {readonly string[]} ids Routines read.
 * @returns {Promise<void>}
 */
export async function placeLegacyRoutineComments(ids: readonly string[]): Promise<void> {
  await placeLegacyComments('ROUTINE', ids, async (routineIds) => {
    const routines = mapById(await prisma.routine.findMany({ where: { id: { in: routineIds } } }));
    const schedules = await loadScheduleContext();
    return (routineId, createdAt) => {
      const found = routines.get(routineId);
      if (!found) return null;
      const routine = { ...found, archivedAt: null };
      const day = dayIn(createdAt, PARIS);
      const { current, next } = occurrencesOf(routine, day, schedules);
      // Written after its repetition ended: its last occurrence.
      return current ?? next ?? lastOccurrenceBefore(routine, day, schedules) ?? firstOccurrence(routine, schedules) ?? formatDay(routine.startDate);
    };
  });
}

/**
 * Deletes the notes of links with shopping lists dropped by merges (`ShoppingListRoutineMerge`) whose merge is no
 * longer there: the routine has no merged occurrence of that day among the exceptions it goes by (its own, or its
 * parent's it follows), its exceptions changed or removed another way than by undoing the merge. Run after each write
 * of the exceptions of routines; nothing read without any note.
 * @returns {Promise<void>}
 */
export async function pruneMergedShoppingLinks(): Promise<void> {
  const notes = await mergedShoppingLinkNotes();
  if (!notes.length) return;
  const schedules = await loadScheduleContext();
  const routines = mapById(await prisma.routine.findMany({ where: { id: { in: [...new Set(notes.map((note) => note.routineId))] } } }));
  const merged = new Map<string, Set<string>>();
  for (const routine of routines.values()) {
    merged.set(routine.id, new Set(liveExceptions(occurrenceTiming(routine, schedules), schedules).flatMap((item) => (item.merged ? [item.date] : []))));
  }
  await deleteMergedShoppingLinkNotes(notes.filter((note) => !merged.get(note.routineId)?.has(note.date)).map((note) => note.id));
}

/**
 * Comments of an occurrence of a routine moved to another day: they follow it.
 * @param {string} id Routine id.
 * @param {string} date Day it was on.
 * @param {string | null} to Day it is on now (null: none, left).
 * @returns {Promise<void>}
 */
async function followOccurrence(id: string, date: string, to: string | null): Promise<void> {
  if (to && to !== date) await remapOccurrenceRows('routineId', id, (day) => (day === date ? to : undefined));
}

/** What deleting an occurrence of a routine did: the comments deleted with it alone. */
export interface RoutineOccurrenceDeletion {
  comments: CommentSnapshot[];
}

/**
 * Exception given back when a cancel or a merge is undone: the one the occurrence had before (`previous`), kept apart
 * when the day it was moved to now identifies another occurrence (as any occurrence moved onto such a day).
 * @param {RoutineTiming} routine Routine (its « quand » as it goes).
 * @param {ScheduleContext} schedules Schedules.
 * @param {readonly RoutineException[]} exceptions Exceptions that apply.
 * @param {RoutineException} move Exception of the cancel or the merge.
 * @returns {RoutineException | null} Exception (null: none, the occurrence goes back to its own day).
 */
function restoredMove(routine: RoutineTiming, schedules: ScheduleContext, exceptions: readonly RoutineException[], move: RoutineException): RoutineException | null {
  const restored = previousException(move);
  if (!restored?.startDate) return restored;
  if (!restored.apart && identifiesAnother(routine, schedules, exceptions, move.date, restored.startDate)) return { ...restored, apart: true };
  return restored;
}

/**
 * Removes an exception of a routine: the occurrence goes back to its own day; after its deletion (« Annuler »), with
 * the comments deleted with it. Merged into another occurrence, it comes back with the rows it brought there only (the
 * other occurrence keeps its own). Undoing a cancel or a merge (`undo`), the occurrence comes back as it was before:
 * the exception it had then (moved, kept apart, other times) and its rows on the day that identifies it. An exception
 * left by a change of the rule only goes (no occurrence moves). Refused while another occurrence moved onto its day is
 * identified by it.
 * @param {string} id Routine id.
 * @param {string} from Day of the rule the occurrence was moved from.
 * @param {readonly CommentSnapshot[]} [comments] Comments deleted with the occurrence, given back on it. Optional. Default = none.
 * @param {boolean} [undo] Undo of a cancel or a merge: its former exception given back. Optional. Default = removed.
 * @param {string | null} [to] Last day of a period removed whole (from the list of its exceptions). Optional. Default =
 * the exception of that day (a day of a period stands apart from it first).
 * @returns {Promise<void>}
 */
export async function removeRoutineException(id: string, from: string, comments: readonly CommentSnapshot[] = [], undo = false, to: string | null = null): Promise<void> {
  const found = await findActive(prisma.routine, id, 'Routine');
  // Its exceptions rewritten: a stored part unreadable would be lost.
  assertTimingReadable(found);
  await placeLegacyRoutineComments([id]);
  const schedules = await loadScheduleContext();
  // Its exceptions as it goes (its parent's, inherited): those left are its own.
  const routine = occurrenceTiming(found, schedules);
  const { live: exceptions, dead } = writeExceptions(routine, schedules, to ? [] : [from]);
  const move = exceptions.find((item) => item.date === from && (item.to ?? null) === to);
  if (!move) {
    // An exception ignored (left by a change of the rule) goes alone: an occurrence « supprimée » that day stays.
    const ignored = (item: RoutineException) => item.date === from && item.kind !== 'NONE';
    if (dead.some(ignored)) await prisma.routine.update({ where: { id }, data: await ownExceptionsData(found, withDead(dead.filter((item) => !ignored(item)), exceptions)) });
    return;
  }
  // The day that identifies it: the day it went to (the day of its rule when kept apart, or cancelled); the one it
  // comes back to: the day of its rule, or the one its former exception gives.
  const key = moveKey(move);
  const restored = undo ? restoredMove(routine, schedules, exceptions, move) : null;
  const target = restored ? moveKey(restored) : from;
  if (key !== target && identifiesAnother(routine, schedules, exceptions, from, target)) throw clientError('BAD_USER_INPUT', BACK_TAKEN);
  const next = withDead([], [...exceptions.filter((item) => item.date !== from), ...(restored ? [restored] : [])]);
  if (move.merged) {
    await prisma.routine.update({ where: { id }, data: await ownExceptionsData(found, withDead(dead, next)) });
    await putOccurrenceRows('routineId', move.mergedRows ?? [], target);
    await restoreMergedShoppingLinks(await subtreeIds('routine', id), from, target);
    // Its sub-routines settled with its exceptions.
    await inheritEqualRoutineValues([id]);
  } else {
    // Ticked on the day it went to, it stays there: a ticked occurrence is not moved.
    if (key !== from) await assertNotTicked(id, key, 'déplacer');
    await saveExceptions(found, { before: exceptions, exceptions: next, dead }, key);
  }
  await restoreComments('ROUTINE', id, target, comments);
  await pruneMergedShoppingLinks();
}

/**
 * Restores exceptions of a routine (`removeRoutineException`, one after the other) and saves a change of it, all or
 * nothing (`inTransaction`): a refusal (a loss not confirmed, a move that cannot be restored) or a failure restores
 * none of them and saves nothing.
 * @param {string} id Routine id.
 * @param {readonly string[]} froms Keys of the exceptions restored (`exceptionKey`: a day of the rule, or a period « first/last »; none: the change only).
 * @param {() => Promise<T>} save The change (`updateRoutine`, `patchRoutine`).
 * @returns {Promise<T>} What the change gives.
 */
export function withRestoredExceptions<T>(id: string, froms: readonly string[], save: () => Promise<T>): Promise<T> {
  if (!froms.length) return save();
  return inTransaction(async () => {
    // A period by its key (`exceptionKey`: « first/last »), removed whole.
    for (const key of froms) {
      const [from, to] = key.split('/');
      await removeRoutineException(id, parseInput(daySchema(), from), [], false, to ? parseInput(daySchema(), to) : null);
    }
    return save();
  });
}

/** Which occurrences a change applies to: this one (an exception), it and the following ones, or all. */
type RoutineScope = 'THIS' | 'FOLLOWING' | 'ALL';

/**
 * Rule ending before a date (`ruleEndedBefore`); without occurrence before it, a single one left (a count), or up to
 * the day before.
 * @param {Recurrence} rule Rule.
 * @param {string} start First day it counts from.
 * @param {string} date First occurrence left out.
 * @returns {Recurrence} Rule.
 */
const endedBefore = (rule: Recurrence, start: string, date: string): Recurrence =>
  ruleEndedBefore(rule, start, date) ?? (rule.count !== null ? { ...rule, count: 1 } : { ...rule, until: addDays(date, -1) });

/** A piece of the rule of a routine going on from an occurrence moved: its rule (with its end) and the day it counts from (none: as before). */
interface ShiftedPiece {
  recurrence: Recurrence;
  from: string | null;
}

/**
 * Rule going on from an occurrence moved to another day (`shiftedRoutineRule`), as one piece or two. Weekly with its weeks
 * counted (every n weeks, even or odd weeks), the weekday of the occurrence moved into a week counted otherwise takes
 * its weeks along: it becomes a piece of its own (its even or odd weeks swapped, its rhythm counted from its first
 * day moved: `movedWeekdays`), its other weekdays another one on their former weeks (from the occurrence when split);
 * a number of occurrences then becomes the day of the last one (moved for the weekday moved), so that the pieces keep
 * the same occurrences together. A rule without weekdays moves its rhythm with the occurrence. The end and exceptions
 * of a piece whose occurrences all move move with them (`shiftedDates`), those of the weekdays that stay do not.
 * @param {Recurrence} rule Rule.
 * @param {string} start First day it counts from.
 * @param {string} date Occurrence.
 * @param {string} to New day.
 * @param {boolean} split The rule goes on from the occurrence (the former one ends before it).
 * @param {Recurrence | null} chosen New rule chosen for a rule on the last day of the month (`shiftedRoutineRule`).
 * @returns {ShiftedPiece[]} Pieces.
 */
function shiftedPieces(rule: Recurrence, start: string, date: string, to: string, split: boolean, chosen: Recurrence | null): ShiftedPiece[] {
  const days = daysBetween(date, to);
  const weekday = weekdayOf(date);
  if (rule.frequency !== 'WEEKLY' || !weeksChange(rule, crossedWeeks(weekday, days))) {
    // Listed weekdays: as much earlier when its first one moves before its first day; one weekday alone: exact.
    const { recurrence, start: first } = shiftedRoutinePiece(rule, start, date, to, split, chosen);
    return [
      {
        recurrence,
        from: split || first === start ? null : first,
      },
    ];
  }
  const others = rule.weekdays.filter((day) => day !== weekday);
  // Its occurrences left (counted) and its excluded dates from the occurrence (cut), nothing moved yet.
  let base = shiftedRoutineRule(rule, start, date, date, split);
  if (others.length && base.count !== null) {
    const last = occurrenceDates(rule, start, start, addDays(start, 36_600)).at(-1);
    if (last) base = { ...base, count: null, until: last };
  }
  const moved = movedWeekdays(shiftedDates(base, days), split ? date : start, [weekday], days);
  const pieces: ShiftedPiece[] = others.length ? [{ recurrence: { ...base, weekdays: others }, from: split ? date : null }] : [];
  return [...pieces, { recurrence: moved.rule, from: moved.anchor }];
}

/**
 * Whether a rule has occurrences before a date.
 * @param {Recurrence} rule Rule.
 * @param {string} start First day it counts from.
 * @param {string} date Day.
 * @returns {boolean} Some before.
 */
const hasBefore = (rule: Recurrence, start: string, date: string) => date > start && occurrenceDates(rule, start, start, addDays(date, -1)).length > 0;

/**
 * Loads a routine with what its occurrences are computed from, and checks an occurrence of it can change: not archived, not ticked.
 * @param {string} id Routine id.
 * @param {string} date Occurrence (the day that identifies it: its day, or the day of its rule when kept apart).
 * @returns {Promise<Routine & { schedule: WorkSchedule | null }>} Routine.
 */
async function changeableOccurrence(id: string, date: string) {
  const routine = await findActive(prisma.routine, id, 'Routine');
  await assertNotTicked(id, date, 'changer');
  return routine;
}

/**
 * Moment of a rule (or of a case) with new hours of a day from the calendar (`momentWithHours`: over several days, its
 * length kept); refused when its range becomes shorter than its « Durée » (« La durée de la routine (30 min) dépasse la
 * nouvelle plage : changez la durée dans la routine. »), nothing saved.
 * @param {RoutineSlot} moment Moment.
 * @param {{ fromTime: string | null, dueTime: string | null }} window New hours.
 * @returns {RoutineSlot} Moment.
 */
export function hoursChanged(moment: RoutineSlot, window: { fromTime: string | null; dueTime: string | null }): RoutineSlot {
  const changed = momentWithHours(moment, window);
  if (changed.duration && !momentDurationFits(changed)) {
    throw clientError('BAD_USER_INPUT', `La durée de la routine (${formatDuration(changed.duration * 60)}) dépasse la nouvelle plage : changez la durée dans la routine.`);
  }
  return changed;
}

/**
 * Changes of the repetition of a routine computed from its rule and cases read with its exceptions (`storedRule`,
 * `storedCases`), as saved: their rules their rhythm alone, and its exceptions then: those kept (« annulées »,
 * « modifiées », and ignored ones), with the occurrences « supprimées » the rules hold (moved with them), one per day.
 * @param {Partial<RoutineInput>} changes Changes (their rules with exceptions).
 * @param {readonly RoutineException[]} kept Exceptions kept.
 * @param {string} start First time of the routine (unless the changes give another one).
 * @returns {{ changes: Partial<RoutineInput>, exceptions: RoutineException[] }} Changes with rules of their rhythm alone, and exceptions.
 */
export function rhythmChanges(changes: Partial<RoutineInput>, kept: readonly RoutineException[], start: string): { changes: Partial<RoutineInput>; exceptions: RoutineException[] } {
  const first = changes.startDate ?? start;
  // Those still days of the rule holding them (a rule cut before a day leaves those after it).
  const rules = [
    ...(changes.recurrence ? [{ rule: changes.recurrence as Recurrence, start: first }] : []),
    ...(changes.cases ?? []).map((item) => ({ rule: item.recurrence as Recurrence, start: caseStart(item, first) })),
  ];
  const held = rules.flatMap((item) => ruleExceptions(prunedExceptions(item.rule, item.start)).filter((exception) => exception.kind === 'NONE'));
  // One per day (a period apart), as every list of exceptions is read.
  const deleted = normalizedExceptions([...kept.filter((item) => item.kind === 'NONE'), ...held]).map(({ date, to }): RoutineException => ({ date, ...(to && { to }), kind: 'NONE', times: null }));
  return {
    changes: {
      ...changes,
      ...(changes.recurrence && { recurrence: withoutExceptions(changes.recurrence as Recurrence) }),
      ...(changes.cases && { cases: changes.cases.map((item) => ({ ...item, recurrence: withoutExceptions(item.recurrence as Recurrence) })) }),
    },
    exceptions: [...occurrenceChanges(kept), ...deleted].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

/** Occurrence of the moment changed from the calendar (`changeRoutineOccurrence`), what its panel follows. */
export interface RoutineOccurrenceChanged {
  /** Day that identifies its occurrence now. */
  date: string;
  /** Its rank in that occurrence; null: not one of it (merged into another occurrence, or not found): nothing to follow. */
  slot: number | null;
}

/**
 * Occurrence of the moment changed, once moved « Toutes » or « Celle-ci et les suivantes » to a day: that day's, unless a
 * kept exception takes it elsewhere: moved, identified where it went (`moveKey`); merged into another occurrence, or
 * « supprimée » or « annulée » there (no day, or no occurrence of its own), no rank (`null`: nothing to follow).
 * @param {readonly RoutineException[]} exceptions Exceptions saved.
 * @param {string} to Its new day.
 * @param {number | null} slot Its rank in the occurrence of that day.
 * @returns {RoutineOccurrenceChanged} Day that identifies it and its rank.
 */
export function changedOccurrenceOn(exceptions: readonly RoutineException[], to: string, slot: number | null): RoutineOccurrenceChanged {
  const away = exceptions.find((move) => move.date === to && (exceptionDay(move) !== move.date || move.merged));
  if (!away) return { date: to, slot };
  return { date: moveKey(away), slot: away.merged || exceptionDay(away) === null ? null : slot };
}

/** Cases of a routine once one of them is moved from an occurrence (`movedOccurrenceCases`). */
export interface MovedOccurrenceCases {
  /** First time of the routine (earlier when the case moved before it). */
  startDate: string;
  /** Cases, the moved one replaced by its pieces. */
  cases: RoutineCase[];
  /** The case moved, as it was (one of the cases given). */
  moved: RoutineCase;
  /** Place of the moment moved in its case. */
  position: number;
  /** Places of its pieces in `cases`: from the first, up to the one after the last. */
  pieces: [number, number];
  /**
   * The only weekday whose occurrences move (a weekly case on several weekdays moves the day of the occurrence alone);
   * null: every occurrence of it moves.
   */
  shiftedWeekday: number | null;
  /** Another case is still due on the day the occurrence comes from: its rows (comments, checklist, links) stay there. */
  originKept: boolean;
}

/** Refusal of a move that would bring an occurrence « supprimée » of the moved case onto a day of another case. */
export const DELETED_ONTO_OTHER_CASE = 'Une occurrence supprimée de ce moment tomberait sur un jour d’un autre cas : retirez d’abord cette suppression.';

/** Refusal of a move that would bring the moved case onto a coming day another case's deletion holds. */
export const OTHER_DELETED_ONTO_MOVED = 'Une occurrence supprimée d’un autre cas tomberait sur ce moment : retirez d’abord cette suppression.';

/**
 * A case read on its rhythm alone (a day « supprimée » is still one of its days).
 * @param {T} item Case.
 * @returns {T} Case.
 */
const caseRhythm = <T extends RoutineCase>(item: T): T => ({ ...item, recurrence: withoutExceptions(item.recurrence) });

/**
 * Days of a period (a day alone: that day).
 * @param {{ date: string, to?: string | null }} exception Exception.
 * @returns {string[]} Days.
 */
const exceptionDays = (exception: { date: string; to?: string | null }): string[] => {
  const days: string[] = [];
  for (let day = exception.date; day <= (exception.to ?? exception.date); day = addDays(day, 1)) days.push(day);
  return days;
};

/**
 * Cases of a routine once an occurrence is moved « Celle-ci et les suivantes » (`FOLLOWING`) or « Toutes » (`ALL`)
 * from the calendar: only the case of the moment moved shifts (on a day due by several cases, the others stay as they
 * are), on its own, never compared with the others; its moment takes its new hours. `FOLLOWING`: the case ends before
 * the occurrence and goes on, shifted, from it. Moved before the first time of the routine: it starts as much earlier,
 * its other cases where they were (`earlierCases`). Its occurrences « supprimées » on days it shares with another case
 * stay on their day (the other cases hold them), never moved with it; one of a day it had alone moves with it, refused
 * when it would land on a day of another case (`DELETED_ONTO_OTHER_CASE`: the deletion would take that case's too); a
 * deletion of a range is kept whole when every day of it the case is due on is one it has alone. Moved onto a coming day
 * (from `today` on) another case's deletion holds, refused (`OTHER_DELETED_ONTO_MOVED`: that deletion would take the moved
 * moment too).
 * @param {readonly RoutineCase[]} cases Cases (with their exceptions, as read: `storedCases`).
 * @param {string} start First time of the routine.
 * @param {string} origin Day of the rule of the occurrence.
 * @param {string} to New day.
 * @param {number} moment Rank of the moment moved in the occurrence (`routineCaseMomentsOn`).
 * @param {RoutineSlot} window Its new hours on a day.
 * @param {'FOLLOWING' | 'ALL'} scope Occurrences moved.
 * @param {Recurrence | null} [movedRule] New rule of a case on the last day of the month moved, chosen by the user. Optional. Default = none.
 * @param {string | null} [today] First coming day, for the deletions of the other cases. Optional. Default = every day.
 * @returns {MovedOccurrenceCases} First time, cases, the case and the place of the moment moved, the places of its
 * pieces, and whether the day of the occurrence is still due by another case.
 */
export function movedOccurrenceCases(
  cases: readonly RoutineCase[],
  start: string,
  origin: string,
  to: string,
  moment: number,
  window: RoutineSlot,
  scope: 'FOLLOWING' | 'ALL',
  movedRule: Recurrence | null = null,
  today: string | null = null,
): MovedOccurrenceCases {
  // The moment moved: the case it comes from, at its position there.
  const changed = routineCaseMomentsOn(cases, start, origin).find((entry) => entry.rank === moment);
  if (!changed) throw clientError('BAD_USER_INPUT', MOMENT_NOT_FOUND);
  const { item: stored, position } = changed;
  const index = cases.indexOf(stored);
  const others = cases.filter((other) => other !== stored).map(caseRhythm);
  /**
   * Whether another case is due on a day (by its rhythm).
   * @param {string} day Day.
   * @returns {boolean} Due.
   */
  const othersOn = (day: string) => routineCasesOn(others, start, day).length > 0;
  // Its occurrences « supprimées » it moves with it: those of the days it has alone (those it shares stay on their day,
  // held by the other cases; those of the days of other cases are theirs). A range whose days it is due on are all its
  // own is kept whole; otherwise its days it has alone, one by one.
  const ownRhythm = [caseRhythm(stored)];
  const dueOwn = (day: string) => routineCasesOn(ownRhythm, start, day).length > 0;
  const exceptions = ruleExceptions(stored.recurrence).flatMap((exception) => {
    if (exception.kind !== 'NONE') return [exception];
    const due = exceptionDays(exception).filter(dueOwn);
    if (due.every((day) => !othersOn(day))) return due.length ? [exception] : [];
    return due.filter((day) => !othersOn(day)).map((day) => ({ date: day, kind: 'NONE' as const }));
  });
  const item = { ...stored, recurrence: withExceptions(withoutExceptions(stored.recurrence), exceptions) };
  const own = caseStart(item, start);
  const delta = daysBetween(origin, to);
  // New hours of a day (`momentWithHours`: over several days, its duration kept).
  const slots = item.slots.map((other, place) => (place === position ? hoursChanged(other, window) : other));
  const split = scope === 'FOLLOWING' && hasBefore(item.recurrence, own, origin);
  // Its rule (with its end) as the piece gives it.
  const pieceCase = (piece: ShiftedPiece, from: string | null) => ({ ...item, from, recurrence: piece.recurrence, slots });
  let pieces: RoutineCase[];
  if (split) {
    pieces = [
      { ...item, recurrence: cutRoutineBefore(item.recurrence, own, origin, to) ?? endedBefore(item.recurrence, own, origin) },
      ...shiftedPieces(item.recurrence, own, origin, to, true, movedRule).map((piece) => pieceCase(piece, piece.from ?? to)),
    ];
  } else {
    // Weekly on listed days: the weekday changes; else its repetition counts from as much later or earlier (its own day
    // never before the routine's first time, as it counted).
    const listed = item.recurrence.frequency === 'WEEKLY' && item.recurrence.weekdays.length > 0;
    const from = delta === 0 || listed ? item.from && own : addDays(own, delta);
    pieces = shiftedPieces(item.recurrence, own, origin, to, false, movedRule).map((piece) => pieceCase(piece, piece.from ?? from));
  }
  // A deletion moved with it onto a day of another case would delete that case's occurrence too (read on the days the
  // piece is due on).
  const lands = pieces.some((piece) => {
    const pieceDue = [caseRhythm(piece)];
    return ruleExceptions(prunedExceptions(piece.recurrence, caseStart(piece, start))).some(
      (exception) => exception.kind === 'NONE' && exceptionDays(exception).some((day) => routineCasesOn(pieceDue, start, day).length > 0 && othersOn(day)),
    );
  });
  if (lands) throw clientError('BAD_USER_INPUT', DELETED_ONTO_OTHER_CASE);
  // A coming day another case's deletion holds, which the moved case joins: that deletion would take it too.
  const piecesDue = pieces.map(caseRhythm);
  const joined = cases
    .filter((other) => other !== stored)
    .some((other) =>
      ruleExceptions(prunedExceptions(other.recurrence, caseStart(other, start))).some(
        (exception) =>
          exception.kind === 'NONE' &&
          exceptionDays(exception).some((day) => (!today || day >= today) && !dueOwn(day) && routineCasesOn(piecesDue, start, day).length > 0),
      ),
    );
  if (joined) throw clientError('BAD_USER_INPUT', OTHER_DELETED_ONTO_MOVED);
  // Moved before its first time: the routine starts as much earlier, its other cases where they were.
  return {
    ...earlierCases([...cases.slice(0, index), ...pieces, ...cases.slice(index + 1)], new Set(split ? pieces.slice(1) : pieces), start),
    moved: stored,
    position,
    pieces: [index, index + pieces.length],
    shiftedWeekday: stored.recurrence.frequency === 'WEEKLY' && stored.recurrence.weekdays.length > 1 ? weekdayOfDate(origin) : null,
    originKept: routineCasesOn(cases, start, origin).some((other) => other !== stored),
  };
}

/** Moments of the days of a routine before and after one of its cases is moved, each named by its case and its place there. */
interface MovedDays {
  /** Moments of a day before the move (`moved:0`: the first moment of the moved case; `1:0`: of the second case). */
  before: (day: string) => string[];
  /** Moments of a day after the move, named alike (every piece of the moved case named `moved`). */
  after: (day: string) => string[];
  /** The moved case is due that day before or after the move (the only days a move changes). */
  touches: (day: string) => boolean;
  /** Another case is due that day (the same before and after: they stay as they are). */
  shared: (day: string) => boolean;
  /**
   * The move changes the moved case's occurrence of that day: one of its occurrences leaves it (every one of a case that
   * moves as a whole, the moved weekday's of a weekly case on several weekdays), or it joins a day it was not due on.
   */
  affected: (day: string) => boolean;
}

/**
 * Moments of the days of a routine before and after one of its cases is moved (`movedOccurrenceCases`), read on the
 * rhythms of the cases (a day « supprimée » is still one of their days), each named by its case and its place there.
 * With a period, the days due of every case are read once over it (`routineCaseSpans`), otherwise day by day.
 * @param {readonly RoutineCase[]} cases Cases before the move.
 * @param {string} start First time before the move.
 * @param {MovedOccurrenceCases} shifted The move.
 * @param {[string, string]} [period] First and last days read. Optional. Default = each day asked.
 * @returns {MovedDays} Moments before and after.
 */
function movedDays(cases: readonly RoutineCase[], start: string, shifted: MovedOccurrenceCases, period?: [string, string]): MovedDays {
  const [from, to] = shifted.pieces;
  const before = cases.map(caseRhythm);
  const after = shifted.cases.map(caseRhythm);
  const movedIndex = cases.indexOf(shifted.moved);
  const nameBefore = (place: number) => (place === movedIndex ? 'moved' : String(place));
  const nameAfter = (place: number) => (place >= from && place < to ? 'moved' : String(place < from ? place : place - (to - from) + 1));
  /**
   * Places of the cases due on a day, in order: read once over the period, else day by day.
   * @param {RoutineCase[]} list Cases.
   * @param {string} first First time.
   * @returns {(day: string) => number[]} Places.
   */
  const dueOn = (list: RoutineCase[], first: string): ((day: string) => number[]) => {
    if (!period) return (day) => routineCasesOn(list, first, day).map((item) => list.indexOf(item));
    const byDay = new Map<string, number[]>();
    list.forEach((item, place) => {
      for (const span of routineCaseSpans(item, first, period[0], period[1])) if (span.end >= period[0] && span.end <= period[1]) byDay.set(span.end, [...(byDay.get(span.end) ?? []), place]);
    });
    return (day) => byDay.get(day) ?? [];
  };
  /**
   * Names of the moments of a day.
   * @param {RoutineCase[]} list Cases.
   * @param {(day: string) => number[]} due Places of the cases due on a day.
   * @param {(place: number) => string} name Name of a case by its place.
   * @returns {(day: string) => string[]} Names.
   */
  const named = (list: RoutineCase[], due: (day: string) => number[], name: (place: number) => string) => (day: string) =>
    due(day).flatMap((place) => list[place].slots.map((_, position) => `${name(place)}:${position}`));
  const dueBefore = dueOn(before, start);
  const dueAfter = dueOn(after, shifted.startDate);
  const movedBefore = (day: string) => dueBefore(day).includes(movedIndex);
  const movedAfter = (day: string) => dueAfter(day).some((place) => place >= from && place < to);
  return {
    before: named(before, dueBefore, nameBefore),
    after: named(after, dueAfter, nameAfter),
    touches: (day) => movedBefore(day) || movedAfter(day),
    shared: (day) => dueBefore(day).some((place) => place !== movedIndex),
    affected: (day) => (movedBefore(day) ? shifted.shiftedWeekday === null || weekdayOfDate(day) === shifted.shiftedWeekday : movedAfter(day)),
  };
}

/**
 * Whether a name of a moment (`movedDays`) is one of the moved case.
 * @param {string} name Name.
 * @returns {boolean} Of the moved case.
 */
const ofMovedCase = (name: string) => name.startsWith('moved:');

/** A moment ticked: the day of the rule of its occurrence (`movedFrom` of a moved one), and its rank there. */
export interface RuleTick {
  day: string;
  slot: number;
}

/**
 * Whether moving a case would change what existing ticks mean, on a day ticked touched by the move (the moved case leaves
 * or joins it) and shared with another case: a moment ticked would become another one (its case or its place at that
 * rank changes: a dinner ticked at rank 1 would become the lunch, or nothing), or the day gains a moment not ticked (a
 * day done would be to do again). A day only the moved case is due on keeps its ticks. The days due are read once over
 * the days ticked.
 * @param {readonly RoutineCase[]} cases Cases before the move.
 * @param {string} start First time before the move.
 * @param {MovedOccurrenceCases} shifted The move (`movedOccurrenceCases`).
 * @param {readonly RuleTick[]} ticks Moments ticked.
 * @returns {boolean} Some tick would change meaning.
 */
export function ticksMeaningChanged(cases: readonly RoutineCase[], start: string, shifted: MovedOccurrenceCases, ticks: readonly RuleTick[]): boolean {
  if (!ticks.length) return false;
  const sorted = ticks.map((tick) => tick.day).sort();
  const days = movedDays(cases, start, shifted, [sorted[0], sorted.at(-1)!]);
  const byDay = groupBy(ticks, (tick) => tick.day);
  return [...byDay].some(([day, ticked]) => {
    if (!days.touches(day) || !days.shared(day)) return false;
    const was = days.before(day);
    const is = days.after(day);
    return ticked.some((tick) => was[tick.slot] !== is[tick.slot]) || is.some((name) => !was.includes(name));
  });
}

/** Refusal of « Toutes » when it would change what existing ticks mean (`ticksMeaningChanged`). */
export const TICKS_MEANING_REFUSAL = 'Des occurrences passées sont déjà cochées : utilisez « Celle-ci et les suivantes ».';

/** Refusal of « Celle-ci et les suivantes » when it would change what ticks of following occurrences mean. */
export const FOLLOWING_TICKS_REFUSAL = 'Des occurrences suivantes sont déjà cochées : déplacez-les d’abord une à une.';

/**
 * Exceptions of a routine kept once one of its cases is moved « Toutes » or « Celle-ci et les suivantes »
 * (`movedOccurrenceCases`): those the move keeps anyway (`kept`: before the cut, or « Toutes » on the same day); with
 * one case, those only, as for a rule moved. Otherwise also those of days whose occurrence of the moved case the move
 * leaves as it is (not due there before nor after, or its other weekdays when only one weekday of a weekly case
 * exceptions: `affected`; the other cases stay as they are), and those of days it shares with other cases, their times
 * following the moments of the other cases (the moved case's entries taken out, the others at their new ranks; nothing
 * changed left for an exception « modifiée » on its day: dropped). Those of the day of the occurrence moved, and of days
 * whose occurrence of the moved case is the only one there and moves (a daily case moved by a day: every day), go (they
 * no longer match), as for a rule moved, « supprimées » ones too (the moved case holds its own in its rule).
 * @param {readonly RoutineException[]} exceptions Exceptions (the ignored ones too).
 * @param {readonly RoutineCase[]} cases Cases before the move (with their exceptions, as read: `storedCases`).
 * @param {string} start First time of the routine.
 * @param {MovedOccurrenceCases} shifted The move.
 * @param {(move: RoutineException) => boolean} kept Exceptions the move keeps whatever the case.
 * @param {string} origin Day of the rule of the occurrence moved.
 * @returns {RoutineException[]} Exceptions kept.
 */
export function exceptionsKeptWithCase(
  exceptions: readonly RoutineException[],
  cases: readonly RoutineCase[],
  start: string,
  shifted: MovedOccurrenceCases,
  kept: (move: RoutineException) => boolean,
  origin: string,
): RoutineException[] {
  // One case: as a rule moved.
  if (cases.length < 2) return exceptions.filter(kept);
  const days = movedDays(cases, start, shifted);
  return exceptions.flatMap((move) => {
    if (kept(move)) return [move];
    const affected = exceptionDays(move).filter((each) => days.affected(each));
    if (!affected.length) return [move];
    // The occurrence moved, or a day the moved case has alone: it goes with it.
    if (move.date === origin || affected.some((each) => !days.shared(each))) return [];
    if (!move.times) return [move];
    const [day] = affected;
    const was = days.before(day);
    // Each moment of the other cases keeps its times, at its new rank; those of the moved case are left out.
    const times = days.after(day).map((name) => {
      const rank = was.indexOf(name);
      return !ofMovedCase(name) && rank >= 0 ? (move.times?.[rank] ?? null) : null;
    });
    const left = times.some(Boolean) ? times.slice(0, times.length - [...times].reverse().findIndex(Boolean)) : null;
    // Nothing changed left on its own day: no exception.
    if (!left && move.kind === 'MOVED' && !(move.startDate && move.startDate !== move.date)) return [];
    return [{ ...move, times: left }];
  });
}

/**
 * Rank of the moment moved in the occurrence of its new day, once its case is moved (`movedOccurrenceCases`): other
 * cases due that day may come before it.
 * @param {MovedOccurrenceCases} shifted The move.
 * @param {string} to New day.
 * @returns {number | null} Rank; null: not found.
 */
export function movedMomentRank(shifted: MovedOccurrenceCases, to: string): number | null {
  const [from, until] = shifted.pieces;
  const entry = routineCaseMomentsOn(shifted.cases, shifted.startDate, to).find((each) => {
    const place = shifted.cases.indexOf(each.item);
    return place >= from && place < until && each.position === shifted.position;
  });
  return entry?.rank ?? null;
}

/**
 * Changes an occurrence of a routine from the calendar: its day and the times of one of its times of the day. For this
 * occurrence alone (an exception), for it and the following ones (the repetition ends before it, a case follows with
 * the change), or for all (its repetition and times change; moved by as much as the occurrence). A routine following a
 * calendar schedule only changes one occurrence at a time (the schedule holds its days and times).
 * @param {string} id Routine id.
 * @param {string} date Occurrence (the day that identifies it: its day, or the day of its rule when kept apart).
 * @param {RoutineScope} scope Occurrences changed.
 * @param {string} to New day.
 * @param {number} slot Time of the day changed (index).
 * @param {{ fromTime: string | null, dueTime: string | null, at?: string | null }} times Its new times; with `at` (this
 * occurrence only, read with `THIS` alone): the start of its block placed by hand in its range (HH:MM).
 * @param {boolean} [confirmLoss] Other occurrences made to disappear, with comments, confirmed. Optional.
 * @param {SameDayChoice} [sameDay] This occurrence alone onto a day that has its own: both kept apart, or merged
 * (unanswered: CONFIRMATION_REQUIRED, nothing changes; `sameDayJoin`). Optional.
 * @param {Recurrence | null} [movedRule] New rule of a rule (or of a case) on the last day of the month moved to another
 * day, chosen by the user; none there: refused with the rule proposed (RULE_CHOICE_REQUIRED, `shiftedRoutineRule`).
 * Optional.
 * @returns {Promise<RoutineOccurrenceChanged>} The day that identifies the occurrence of the moment changed now (its new
 * day, or the day of its rule when kept apart) and its rank there (another case due on its new day may come first).
 */
export async function changeRoutineOccurrence(
  id: string,
  date: string,
  scope: RoutineScope,
  to: string,
  slot: number,
  times: { fromTime: string | null; dueTime: string | null; at?: string | null },
  confirmLoss?: boolean,
  sameDay?: SameDayChoice,
  movedRule: Recurrence | null = null,
): Promise<RoutineOccurrenceChanged> {
  const found = await changeableOccurrence(id, date);
  // Its exceptions (and, for the following ones, its « quand ») rewritten: a stored part unreadable would be lost.
  assertTimingReadable(found);
  await placeLegacyRoutineComments([id]);
  const schedules = await loadScheduleContext();
  // Its « quand » as it goes (its parent's, inherited): what the change starts from, its own from then on.
  const routine = occurrenceTiming(found, schedules);
  const start = formatDay(routine.startDate);
  const parsedTo = parseInput(daySchema(), to);
  const window = parseInput(routineSlotSchema, { fromTime: times.fromTime, dueTime: times.dueTime, optional: false });
  if (parsedTo < start) throw fieldError('to', 'La routine n’a pas encore commencé ce jour-là.');
  const { live: exceptions, dead } = writeExceptions(routine, schedules, [date, parsedTo]);
  assertDesignated(routine, schedules, exceptions, date);
  const origin = movedFrom(exceptions, date);
  // One following an exception of its parent: only its parent changes it.
  await assertNotBoundByParent(found, origin);
  const base = ruleSlotsOn(routine, origin, schedules);
  if (slot < 0 || slot >= Math.max(1, base.length)) throw clientError('BAD_USER_INPUT', MOMENT_NOT_FOUND);
  if (scope === 'THIS') assertAtInWindow(times.at ? parseInput(timeOfDaySchema, times.at) : null, withLength(window, base[slot]));
  const cases = storedCases(routine);
  const rule = storedRule(routine);

  if (scope === 'THIS') {
    const current = exceptions.find((move) => move.date === origin)?.times ?? null;
    const slots = base.length ? base : [{ fromTime: null, dueTime: null, optional: false }];
    const changed = slots.map((item, index) => {
      // The start of its block placed by hand stays with its range (which stays as it is).
      const value = index === slot ? { fromTime: window.fromTime, dueTime: window.dueTime, ...(times.at && { at: parseInput(timeOfDaySchema, times.at) }) } : (current?.[index] ?? null);
      return value && (value.fromTime !== item.fromTime || value.dueTime !== item.dueTime || value.at) ? value : null;
    });
    // Onto a day that has its own occurrence: both kept apart, or merged, as answered.
    const join = sameDayJoin(routine, schedules, exceptions, date, parsedTo, sameDay);
    const next = withMove(exceptions, date, parsedTo, changed, join);
    assertExceptionLimits(withDead(dead, next));
    const saved = await saveExceptions(found, { before: exceptions, exceptions: next, dead }, date);
    // Merged into the occurrence of its new day: its moment is not one of that occurrence (none to follow).
    return { date: saved, slot: join === 'MERGED' ? null : slot };
  }
  const delta = daysBetween(origin, parsedTo);
  // The moment of its rule (or of its case) it is: its rank among those of that day may differ.
  const moment = base[slot]?.moment ?? slot;
  // The exceptions of the occurrences changed no longer match (those ignored alike).
  // Inheriting those of its parent: its own ones only (those of its parent stay as they are).
  const ownExceptions = marksInherited(found, 'EXCEPTIONS') ? storedRoutineExceptions(found.exceptions) : withDead(dead, exceptions);
  /**
   * Whether an exception stays whatever exceptions: before the cut, or every one when « Toutes » keeps the day.
   * @param {RoutineException} move Exception.
   * @returns {boolean} It stays.
   */
  const keeps = (move: RoutineException) => (scope === 'ALL' ? delta === 0 : move.date < origin);
  let keptExceptions = ownExceptions.filter(keeps);
  let changes: Partial<RoutineInput>;
  // The occurrence's rows (comments, checklist, links) follow it, unless another case is still due on its day.
  let rowsFollow = true;
  // Rank of the moment changed in the occurrence of its new day.
  let movedSlot: number | null = slot;

  if (cases.length) {
    const shifted = movedOccurrenceCases(cases, start, origin, parsedTo, moment, window, scope, movedRule, parisToday());
    rowsFollow = !shifted.originKept;
    movedSlot = movedMomentRank(shifted, parsedTo);
    // Never a change of what existing ticks mean: « Toutes » on any day ticked, « Celle-ci et les suivantes » on those
    // from the occurrence on, or from its new day when it goes earlier (each read on the day of its rule).
    if (delta !== 0 || scope === 'FOLLOWING') {
      const from = origin < parsedTo ? origin : parsedTo;
      const ticked = await prisma.routineCheck.findMany({ where: { routineId: id }, distinct: ['date', 'slot'], select: { date: true, slot: true } });
      const ruleTicks = ticked.map((tick) => ({ day: movedFrom(exceptions, formatDay(tick.date)), slot: tick.slot })).filter((tick) => scope === 'ALL' || tick.day >= from);
      if (ticksMeaningChanged(cases, start, shifted, ruleTicks)) throw clientError('BAD_USER_INPUT', scope === 'ALL' ? TICKS_MEANING_REFUSAL : FOLLOWING_TICKS_REFUSAL);
    }
    // The other cases stay as they are, with the exceptions of their days.
    keptExceptions = exceptionsKeptWithCase(ownExceptions, cases, start, shifted, keeps, origin);
    changes = { cases: shifted.cases, ...(shifted.startDate !== start && { startDate: shifted.startDate }) };
  } else {
    if (!rule) throw clientError('BAD_USER_INPUT', 'Cette routine n’a pas de répétition.');
    // Its moments, the one changed with its new times.
    const own = storedMoments(routine);
    const changedMoments = (own.length ? own : [{ fromTime: null, dueTime: null, optional: false }]).map((item, index) =>
      index === moment ? hoursChanged(item, window) : item,
    );
    // Cases its repetition becomes keep its condition and its « Ouverture » (a routine with cases holds them on its cases).
    const kept = { condition: storedCondition(routine), opens: readOpens(routine.opensOn) };
    if (scope === 'FOLLOWING' && hasBefore(rule, start, origin)) {
      // Its repetition becomes cases: the former one up to the occurrence, the new one (or its pieces) from it.
      changes = {
        cases: [
          { from: null, recurrence: cutRoutineBefore(rule, start, origin, parsedTo) ?? endedBefore(rule, start, origin), slots: storedMoments(routine), ...kept },
          ...shiftedPieces(rule, start, origin, parsedTo, true, movedRule).map((piece) => ({ from: piece.from ?? parsedTo, recurrence: piece.recurrence, slots: changedMoments, ...kept })),
        ],
        slotCondition: null,
        opensOn: null,
      };
    } else {
      const listed = rule.frequency === 'WEEKLY' && rule.weekdays.length > 0;
      const pieces = shiftedPieces(rule, start, origin, parsedTo, false, movedRule);
      if (pieces.length === 1) {
        const startDate = pieces[0].from ?? (delta === 0 || listed ? start : addDays(start, delta));
        changes = { startDate, recurrence: pieces[0].recurrence, moments: changedMoments, cases: [] };
      } else {
        // Its weekdays on weeks of their own: its repetition becomes a case for each (one moved before its first time:
        // the routine starts as much earlier, the other one where it was).
        const made = pieces.map((piece) => ({ from: piece.from, recurrence: piece.recurrence, slots: changedMoments, ...kept }));
        const earlier = earlierCases(made, new Set(made), start);
        changes = { cases: earlier.cases, ...(earlier.startDate !== start && { startDate: earlier.startDate }), slotCondition: null, opensOn: null };
      }
    }
  }
  // The other occurrences the new rule no longer has lose their comments, once confirmed (the one changed keeps its
  // own), on it and on the sub-routines going by its « quand ». The fields changed are its own, its exceptions written
  // as any exception written on it (`ownExceptionsData`).
  const current = await inputOf(id);
  // Its occurrences « supprimées » go with the rules that hold them (moved with them); its other exceptions kept.
  const saved = rhythmChanges(changes, keptExceptions, start);
  // Its deletions moved with a case may be written day by day.
  if (cases.length) assertExceptionLimits(withDead(dead, saved.exceptions));
  const written = await ownExceptionsData({ ...found, inheritedFields: changedRoutineInheritance(current.inheritedFields ?? [], { input: changes, hasParent: Boolean(current.parentId) }) }, saved.exceptions, true);
  const change = await occurrenceChange(
    [timingOf(found, { ...current, ...saved.changes, inheritedFields: written.inheritedFields as RoutineInheritableField[] }, written.exceptions)],
    rowsFollow ? { from: date, to: parsedTo } : undefined,
  );
  assertLossConfirmed(change.losses, confirmLoss);
  await patchRoutine(id, saved.changes);
  await prisma.routine.update({ where: { id }, data: written });
  // Their comments are deleted once it is saved.
  for (const lost of change.losses) await lost.settle();
  // The occurrence changed keeps its comments (those of the other occurrences stay on their days), on the sub-routines it
  // moves too; another case still due on its day keeps them there.
  if (rowsFollow) await followOccurrence(id, date, parsedTo);
  await change.follow();
  // A kept exception moving the occurrence of its new day elsewhere: identified where it went.
  return changedOccurrenceOn(saved.exceptions, parsedTo, movedSlot);
}

/**
 * Occurrences whose comments « Supprimer celle-ci et les suivantes » deletes: those identified from the occurrence on,
 * but those that stay (moved before the cut, from a day of the rule before it, or due before it), and those going
 * that are identified before it (moved earlier from a day of the rule from the cut on).
 * @param {RoutineTiming} routine Routine (its « quand » as it goes).
 * @param {ScheduleContext} schedules Schedules.
 * @param {readonly RoutineException[]} exceptions Exceptions that apply.
 * @param {string} date Occurrence the deletion starts at (the day that identifies it).
 * @returns {GoneCommentOccurrences[]} Occurrences whose comments go.
 */
function followingGone(routine: RoutineTiming & { id: string }, schedules: ScheduleContext, exceptions: readonly RoutineException[], date: string): GoneCommentOccurrences[] {
  const origin = movedFrom(exceptions, date);
  const movedDays = new Set(exceptions.map((move) => move.date));
  // Kept: occurrences of the rule before the cut not moved, and the exceptions of the days before it.
  const ruled = origin > date ? ruleSpans(routine, date, addDays(origin, -1), schedules, true).map((span) => span.end).filter((day) => !movedDays.has(day)) : [];
  const except = [...new Set([...ruled, ...exceptions.filter((move) => move.date < origin && !move.merged).map(moveKey)])].filter((day) => day >= date);
  const earlier = exceptions.filter((move) => move.date >= origin && !move.merged && moveKey(move) < date).map((move) => ({ id: routine.id, on: moveKey(move) }));
  // Postponed past days of its rule: those days, from the cut on, go too (not moved: still identified there).
  const skipped = origin < date ? ruleSpans(routine, addDays(origin, 1), addDays(date, -1), schedules, true).map((span) => span.end).filter((day) => day > origin && day < date && !movedDays.has(day)) : [];
  return [{ id: routine.id, from: date, except }, ...earlier, ...skipped.map((on) => ({ id: routine.id, on }))];
}

/**
 * Repetition of a routine once « Supprimer celle-ci et les suivantes » ends it before an occurrence: its cases that
 * have occurrences before it, each ending before it, or its rule ending before it; null when nothing comes before (the
 * routine is archived instead).
 * @param {RoutineTiming} routine Routine (its « quand » as it goes).
 * @param {string} origin Day of the rule of the occurrence the deletion starts at.
 * @returns {Partial<RoutineInput> | null} Changes of its repetition, or null.
 */
function followingCut(routine: RoutineTiming, origin: string): Partial<RoutineInput> | null {
  const start = formatDay(routine.startDate);
  const cases = storedCases(routine);
  if (cases.length) {
    const kept = cases
      .filter((item) => hasBefore(item.recurrence, caseStart(item, start), origin))
      .map((item) => ({ ...item, recurrence: endedBefore(item.recurrence, caseStart(item, start), origin) }));
    return kept.length ? { cases: kept } : null;
  }
  const rule = storedRule(routine);
  return rule && hasBefore(rule, start, origin) ? { recurrence: endedBefore(rule, start, origin) } : null;
}

/**
 * Occurrences of a routine whose comments « Supprimer celle-ci et les suivantes » from an occurrence deletes, to count
 * them before: those of `followingGone`, and, when its repetition ends before it, those that disappear
 * with that change, on it and on the sub-routines going by its « quand » (as `patchRoutine` deletes them: the days of
 * its rule between the day it comes from and the day of an occurrence postponed past it, those of the sub-routines).
 * @param {string} id Routine id.
 * @param {string} date Occurrence the deletion starts at (the day that identifies it).
 * @returns {Promise<GoneCommentOccurrences[]>} Occurrences whose comments go (one may be named twice).
 */
export async function followingOccurrencesGone(id: string, date: string): Promise<GoneCommentOccurrences[]> {
  const schedules = await loadScheduleContext();
  const found = await findRoutine(id);
  const routine = occurrenceTiming(found, schedules);
  const exceptions = writeExceptions(routine, schedules).live;
  const gone = followingGone(routine, schedules, exceptions, date);
  const cut = followingCut(routine, movedFrom(exceptions, date));
  if (!cut) return gone;
  const { losses } = await occurrenceChange([timingOf(found, patchedInput(await inputOf(id), rhythmChanges(cut, [], formatDay(routine.startDate)).changes))]);
  return [...gone, ...losses.flatMap((loss) => loss.occurrences)];
}

/** Refusal of deleting an occurrence and the following ones when nothing comes before: the routine itself is deleted. */
const NOTHING_BEFORE_REFUSAL = 'Aucune occurrence avant celle-ci : supprimez la routine elle-même.';

/**
 * Cancels an occurrence of a routine from the calendar: this one alone (an exception: it stays shown, struck through,
 * with its comments), or deletes it and the following ones (its repetitions end before it, their
 * comments, checklists and links with events deleted; refused when nothing comes before: the routine itself is deleted). Ticked occurrences keep their ticks.
 * @param {string} id Routine id.
 * @param {string} date Occurrence (the day that identifies it: its day, or the day of its rule when kept apart).
 * @param {'THIS' | 'FOLLOWING'} scope Occurrences deleted.
 * @returns {Promise<RoutineOccurrenceDeletion>} The comments deleted with this occurrence alone (THIS), for « Annuler ».
 */
export async function deleteRoutineOccurrence(id: string, date: string, scope: 'THIS' | 'FOLLOWING'): Promise<RoutineOccurrenceDeletion> {
  const found = await changeableOccurrence(id, date);
  // Its exceptions (and, for the following ones, its « quand ») rewritten: a stored part unreadable would be lost.
  assertTimingReadable(found);
  const schedules = await loadScheduleContext();
  // Its « quand » as it goes (its parent's, inherited): what the deletion starts from, its own from then on.
  const routine = occurrenceTiming(found, schedules);
  const { live: exceptions, dead } = writeExceptions(routine, schedules, [date]);
  assertDesignated(routine, schedules, exceptions, date);
  // One following an exception of its parent: only its parent changes it.
  await assertNotBoundByParent(found, movedFrom(exceptions, date));
  // Cancelled, it stays shown struck through on the day of its rule, with its comments (moved there with it):
  // « Annuler » removes the exception.
  if (scope === 'THIS') {
    await placeLegacyRoutineComments([id]);
    const next = withMove(exceptions, date, null, undefined, sameDayJoin(routine, schedules, exceptions, date, null));
    assertExceptionLimits(withDead(dead, next));
    await saveExceptions(found, { before: exceptions, exceptions: next, dead }, date);
    return { comments: [] };
  }
  const origin = movedFrom(exceptions, date);
  const cut = followingCut(routine, origin);
  // Nothing before it: deleting is never archiving, the routine itself is deleted (`deleteRoutines`); refused before any write.
  if (!cut) throw clientError('BAD_USER_INPUT', NOTHING_BEFORE_REFUSAL);
  // The following ones go, with their comments (those written before placed first), checklists and links with events,
  // deleted once it is saved; an occurrence that stays (one from before moved after the cut) keeps its own.
  await placeLegacyRoutineComments([id]);
  const dropComments = () => deleteGoneOccurrenceRows({ routines: followingGone(routine, schedules, exceptions, date) });
  // Inheriting those of its parent: its own ones only (those of its parent stay as they are).
  const pastExceptions = marksInherited(found, 'EXCEPTIONS') ? storedRoutineExceptions(found.exceptions).filter((move) => move.kind === 'NONE' || move.date < origin) : withDead(dead, exceptions.filter((move) => move.date < origin));
  // The sub-routines going by its repetition lose those occurrences too, with their comments (the deletion is confirmed).
  const saved = rhythmChanges(cut, pastExceptions, formatDay(routine.startDate));
  await patchRoutine(id, saved.changes, { confirmLoss: true });
  await prisma.routine.update({ where: { id }, data: await ownExceptionsData(await findRoutine(id), saved.exceptions, true) });
  await dropComments();
  await pruneMergedShoppingLinks();
  return { comments: [] };
}

/**
 * Gives the routines a relation is a beneficiary of its contributor instead (a relation become a member), in the
 * transaction of its caller; each keeps its time of last change.
 * @param {string} relationId Relation replaced.
 * @param {string} contributorId Its contributor.
 * @returns {Promise<void>}
 */
export async function replaceRelationInRoutines(relationId: string, contributorId: string): Promise<void> {
  await replaceLinkedRow(
    { field: 'beneficiaryRelations', key: 'relationId', id: relationId },
    { field: 'beneficiaries', key: 'contributorId', id: contributorId },
    { rows: (where) => prisma.routine.findMany({ where, select: { id: true, updatedAt: true } }), write: (id, data) => prisma.routine.update({ where: { id }, data }) },
  );
}

/**
 * Stored cases of a routine with a reference replaced in their conditions (`conditionWithReference`), to write;
 * undefined when they do not cite it (left as they are).
 * @param {unknown} cases Stored cases.
 * @param {ConditionReference} reference Reference replaced and the one given instead.
 * @returns {Prisma.InputJsonValue | undefined} Cases to write, or nothing.
 */
function casesReplaced(cases: unknown, reference: ConditionReference): Prisma.InputJsonValue | undefined {
  if (!citesReference(cases, reference)) return undefined;
  return toJson(
    Array.isArray(cases)
      ? cases.map((item: unknown) => (item && typeof item === 'object' ? { ...item, condition: conditionWithReference((item as { condition?: unknown }).condition ?? null, reference.from, reference.to) } : item))
      : cases,
  );
}

/**
 * Replaces a reference among the schedules of the slot conditions of the routines of the workspace, theirs and those
 * of their cases, by another (`replaceConditionReference`): only the routines citing it are written.
 * @param {ConditionReference} reference Reference replaced and the one given instead.
 * @returns {Promise<void>}
 */
export async function replaceRoutineSlotConditionReference(reference: ConditionReference): Promise<void> {
  const routines = await prisma.routine.findMany({ select: { id: true, slotCondition: true, cases: true } });
  for (const routine of routines) {
    const slotCondition = conditionReplaced(routine.slotCondition, reference);
    const cases = casesReplaced(routine.cases, reference);
    if (slotCondition !== undefined || cases !== undefined) await prisma.routine.update({ where: { id: routine.id }, data: { slotCondition, cases } });
  }
}

