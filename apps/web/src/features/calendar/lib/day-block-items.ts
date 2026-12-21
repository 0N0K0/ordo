import {
  addDays,
  DAY_MINUTES,
  daysBetween,
  dayMinute,
  isTaskOverdue,
  minutesToTime,
  momentDoneDay,
  momentRange,
  itemWindowsOn,
  placedMinute,
  readSlotCondition,
  readTaskHours,
  routineDayEntries,
  windowMinutes,
  routineGroupIds,
  routineMomentShown,
  taskDaySpan,
  taskPlacement,
  taskRange,
  type DayBlockItem,
  type DayInterval,
  type MomentPart,
  type PeriodTask,
  type SlotsOn,
  type TaskSpanKind,
  type TimeWindow,
} from '@ordo/shared';
import { taggedKey } from '../../../lib/tagged-key';
import { parisParts } from '../../../lib/dates';
import type { Routine, RoutineOccurrence } from '../../routines/api';
import { manualOrder, momentsWithoutHours } from '../../routines/lib/routine-format';
import type { Task } from '../../tasks/api';

/**
 * Local date and time of a minute of a day for the calendar (a minute past midnight: on the day after).
 * @param {string} day Day (YYYY-MM-DD).
 * @param {number} minutes Minutes from its midnight.
 * @returns {string} YYYY-MM-DDTHH:MM:00.
 */
export function calendarMinute(day: string, minutes: number): string {
  const { date, time } = dayMinute(day, minutes);
  return `${date}T${time}:00`;
}

/** Minutes a block with no length (an item without « Durée » placed in the free zones) is drawn over: a line. */
const LINE_MINUTES = 1;

/**
 * End a block is drawn to: its end, a line for one with no length (`LINE_MINUTES`; the calendar draws an event ending
 * at its start an hour long).
 * @param {{ start: number, end: number }} block Block, in minutes.
 * @returns {number} End, in minutes.
 */
export const drawnEnd = (block: { start: number; end: number }): number => Math.max(block.end, block.start + LINE_MINUTES);

/**
 * Words of a block past the end of its range: « Dépasse la plage de 09:00–12:00 »; of a task without range past the
 * free time of the day: « Dépasse le temps libre du jour ».
 * @param {DayInterval | null} range Range; null: none.
 * @returns {string} Words.
 */
export const overflowWords = (range: DayInterval | null): string =>
  range ? `Dépasse la plage de ${minutesToTime(range.start % DAY_MINUTES)}–${minutesToTime(range.end % DAY_MINUTES)}` : 'Dépasse le temps libre du jour';

/**
 * Dates of a task once its block goes to another day (it is done that day): that day becomes its « Ouverture », and its
 * « Échéance » too when after its real one (`dueDay`; a task without « Échéance » keeps none); only the dates changed.
 * @param {{ minDate: string | null, deadline: string | null, dueDay: string | null }} task Task: its own dates, its real « Échéance ».
 * @param {string} to Day its block goes to.
 * @returns {{ minDate?: string, deadline?: string }} Dates changed.
 */
export const taskDayMoved = (task: { minDate: string | null; deadline: string | null; dueDay: string | null }, to: string): { minDate?: string; deadline?: string } => ({
  ...(task.minDate !== to && { minDate: to }),
  ...(task.dueDay && to > task.dueDay && task.deadline !== to && { deadline: to }),
});

/**
 * Days of a span within the period shown.
 * @param {string} start First day.
 * @param {string} end Last day (included).
 * @param {{ from: string, to: string }} period Period shown.
 * @returns {string[]} Days, in order.
 */
export function daysWithin(start: string, end: string, period: { from: string; to: string }): string[] {
  const days: string[] = [];
  for (let day = start < period.from ? period.from : start; day <= end && day <= period.to; day = addDays(day, 1)) days.push(day);
  return days;
}

/** What places a task on a day: its span, or its latest acceptable date. */
export type TaskSpanPart = TaskSpanKind | 'deadline';

/** Days a task shows on in the agenda: its span or its latest acceptable date, late or not. */
export interface TaskShownSpan {
  start: string;
  end: string;
  part: TaskSpanPart;
  late: boolean;
}

/**
 * Days a task shows on in the agenda (`taskPlacement`): its span (finished: from start to end; begun or to begin: from
 * its start to its real « Échéance », or to today), then its latest acceptable date apart (today when late).
 * @param {Task} task Task.
 * @param {string} today Today (YYYY-MM-DD).
 * @returns {TaskShownSpan[]} Spans.
 */
export function taskSpans(task: Task, today: string): TaskShownSpan[] {
  const { span, deadline, overdue } = taskPlacement(task, today);
  return [
    ...(span ? [{ start: span.start, end: span.end, part: span.kind as TaskSpanPart, late: overdue && !deadline }] : []),
    ...(deadline ? [{ start: deadline, end: deadline, part: 'deadline' as const, late: overdue }] : []),
  ];
}

/**
 * Key of the block of a task (it has one at most).
 * @param {string} taskId Task.
 * @returns {string} Key.
 */
export const taskBlockKey = (taskId: string): string => taggedKey('task', taskId);

/**
 * Key of the block of a moment of an occurrence of a routine (on another day than the one its occurrence shows on: that
 * day too, an occurrence open several days).
 * @param {string} routineId Routine.
 * @param {string} date Day that identifies its occurrence.
 * @param {number} index Moment.
 * @param {string | null} [on] Day it shows on, when not the day its occurrence shows on. Optional. Default = none.
 * @returns {string} Key.
 */
export const routineBlockKey = (routineId: string, date: string, index: number, on: string | null = null): string => `routine:${routineId}:${date}:${index}${on ? `:${on}` : ''}`;

/** A moment of an occurrence of a routine, as the agenda reads it. */
type OccurrenceMoment = RoutineOccurrence['slots'][number];

/** The one moment of an occurrence without any: at any time. */
const ANY_TIME_MOMENT: OccurrenceMoment = {
  index: 0,
  fromTime: null,
  dueTime: null,
  optional: false,
  done: false,
  doneAt: null,
  windows: [{ fromTime: null, dueTime: null }],
  possible: true,
  endDays: null,
  endTime: null,
  duration: null,
  at: null,
  windowsOn: null,
};

/**
 * Moments of an occurrence of a routine the agenda shows (its events and its blocks), each at its rank: those
 * `routineMomentShown` keeps, as « Ma journée » (done, or possible in the occurrence); a moment possible on no day of
 * the occurrence and not done (its days or its condition leave it no window: the moment of Saturday in the occurrence
 * of Tuesday) is never shown, cancelled or not. An occurrence without moment: one moment at any time.
 * @param {Pick<RoutineOccurrence, 'slots'>} occurrence Occurrence.
 * @returns {OccurrenceMoment[]} Moments, in order.
 */
export function agendaRoutineMoments(occurrence: Pick<RoutineOccurrence, 'slots'>): OccurrenceMoment[] {
  return occurrence.slots.length ? occurrence.slots.filter(routineMomentShown) : [ANY_TIME_MOMENT];
}

/** A moment of an occurrence of a routine on a day the agenda shows it on. */
export interface ShownMoment {
  /** Day it shows on. */
  day: string;
  /** The moment, its windows those of that day. */
  slot: OccurrenceMoment;
  /** Another day than the one its occurrence shows on (`shownDate`): an occurrence open several days. */
  apart: boolean;
}

/**
 * Days the agenda shows the moments of an occurrence of a routine on (`agendaRoutineMoments`), as « Ma journée »: an
 * occurrence open several days (`days`), each moment not done on each of its days that allows it, its windows of that
 * day (« Faire les courses », open from Wednesday to Sunday, the moment A on Wednesday, the moment B on Saturday and
 * Sunday); else each moment not done on the day its occurrence shows on (`shownDate`). A moment done shows on the day it
 * was done (`momentDoneDay`), whichever day that is, even out of the period read (then not shown in it). A cancelled
 * occurrence shows whole on its day, its moments done too (as « Ma journée »).
 * @param {Pick<RoutineOccurrence, 'slots' | 'shownDate' | 'days' | 'cancelled'>} occurrence Occurrence.
 * @returns {ShownMoment[]} Moments, each on its days.
 */
export function agendaMomentDays(occurrence: Pick<RoutineOccurrence, 'slots' | 'shownDate' | 'days' | 'cancelled'>): ShownMoment[] {
  const moments = agendaRoutineMoments(occurrence);
  const days = occurrence.days ?? [];
  /**
   * A moment on a day.
   * @param {string} day Day.
   * @param {OccurrenceMoment} slot Moment.
   * @returns {ShownMoment} Moment shown.
   */
  const on = (day: string, slot: OccurrenceMoment): ShownMoment => ({ day, slot, apart: day !== occurrence.shownDate });
  return moments.flatMap((slot) => {
    if (occurrence.cancelled || (!slot.done && !days.length)) return [on(occurrence.shownDate, slot)];
    if (slot.done) return [on(slot.doneAt ? momentDoneDay(slot.doneAt) : occurrence.shownDate, slot)];
    return days.flatMap(({ date, slots }) => {
      const daySlot = slots.find((other) => other.index === slot.index);
      // A day with the end of a night started the day before only: drawn from that day.
      const own = Array.isArray(daySlot?.windows) && (daySlot.windows as { carried?: boolean }[]).some((window) => !window.carried);
      return own ? [on(date, daySlot!)] : [];
    });
  });
}

/** A moment of an occurrence of a routine, as far as its days go. */
type MomentSlot = Pick<RoutineOccurrence['slots'][number], 'fromTime' | 'dueTime' | 'windows' | 'endDays' | 'endTime'>;

/** A day of the window of a moment of a routine in the agenda: its day, and whether it is its last one. */
export interface MomentDay extends MomentPart {
  on: string;
  last: boolean;
}

/**
 * Days of the window of a moment of an occurrence of a routine in the agenda, and its range from its first day
 * (`momentRange`): its first window starting the day it shows on (free time cut by slots: the first part); one running
 * past midnight (a night « 22:00–06:00 », `endDays`) until midnight, then the end of its window on each day after, kept
 * to the windows they allow (its last day, the end of its last window allowed).
 * @param {RoutineOccurrence} occurrence Occurrence.
 * @param {MomentSlot} slot Moment.
 * @returns {{ parts: MomentDay[], range: DayInterval | null }} Days, the first one first, and its range.
 */
export function routineMomentDays(occurrence: Pick<RoutineOccurrence, 'shownDate' | 'lastDate' | 'lateFrom'>, slot: MomentSlot): { parts: MomentDay[]; range: DayInterval | null } {
  const day = occurrence.shownDate;
  // No window (not given, or a moment done then made impossible by a change of its routine): its own hours.
  const windows = Array.isArray(slot.windows) ? (slot.windows as { fromTime: string | null; dueTime: string | null; carried?: boolean }[]) : [];
  const own = windows.find((window) => !window.carried) ?? windows[0] ?? { fromTime: slot.fromTime, dueTime: slot.dueTime };
  const limit = parisParts(occurrence.lateFrom);
  const after = own.dueTime === null ? Math.min(slot.endDays ?? 0, Math.max(0, daysBetween(day, occurrence.lastDate))) : 0;
  /**
   * End of its window on a day after, up to the end of its last window allowed.
   * @param {string} on Day.
   * @param {string | null} end End (HH:MM; null: midnight).
   * @returns {string | null} End.
   */
  const endOn = (on: string, end: string | null) => (limit.date === on && limit.time !== '00:00' && (end === null || limit.time < end) ? limit.time : end);
  // Going on past midnight: its window that day from its start (00:00 at the latest).
  const first = after ? { fromTime: own.fromTime ?? '00:00', dueTime: null } : own;
  const parts: MomentDay[] = [
    { on: day, window: first, part: 0, last: after === 0, whole: after > 0 },
    ...Array.from({ length: after }, (_, index) => ({
      on: addDays(day, index + 1),
      window: { fromTime: '00:00', dueTime: endOn(addDays(day, index + 1), index + 1 === after && after === slot.endDays ? (slot.endTime ?? null) : null) },
      part: index + 1,
      last: index + 1 === after,
      whole: true,
    })),
  ];
  return { parts, range: momentRange(parts) };
}

/**
 * Rank of a priority in the list of the priorities (common to routines and tasks).
 * @param {readonly { id: string }[]} priorities Priorities, in their order.
 * @returns {(id: string | null | undefined) => number | null} Rank of a priority; null: none.
 */
export function priorityRanks(priorities: readonly { id: string }[]): (id: string | null | undefined) => number | null {
  const rank = new Map(priorities.map((priority, index) => [priority.id, index]));
  return (id) => (id ? (rank.get(id) ?? null) : null);
}

/**
 * Tasks looking for a day as blocks (`periodBlocks`), whatever the agenda shows (its filters, its kinds of items): each
 * task with its days (`taskDaySpan`: open, not finished, not archived, from its « Ouverture », or its « Début » when
 * after it, to its real « Échéance »; late: today), those where it has a « Durée » or a range (`taskRange`; a day its
 * range leaves no window is left out), placed once on the first with time for it. One without « Horaires », or late,
 * is placed in the free zones of its day (`anytime`, by priority, late, real « Échéance »). A task without « Durée »
 * nor range has none, unless late, nor one of others (assigned, not to « Moi »).
 * @param {{ tasks: readonly Task[], priorities: readonly { id: string }[], meId: string | null, slotsOn: SlotsOn, today: string }} sources Tasks, priorities (in their order), « Moi », slots, today (a task takes its day from it on).
 * @returns {PeriodTask[]} Tasks with their days.
 */
export function dayBlockTasks({
  tasks,
  priorities,
  meId,
  slotsOn,
  today,
}: {
  tasks: readonly Task[];
  priorities: readonly { id: string }[];
  meId: string | null;
  slotsOn: SlotsOn;
  today: string;
}): PeriodTask[] {
  const rankOf = priorityRanks(priorities);
  const placed: PeriodTask[] = [];
  for (const task of tasks) {
    // Of « Moi », or of nobody (those of others are neither placed nor alerts).
    if (task.assigneeIds.length && !(meId && task.assigneeIds.includes(meId))) continue;
    const span = taskDaySpan(task, today);
    if (!span) continue;
    // Late (today only), or without « Horaires » (« N’importe quand »): in the free zones of its day.
    const late = isTaskOverdue({ dueDay: task.dueDay ?? null, closed: task.closed }, today);
    const anytime = late || !readTaskHours(task.hours).cases.length;
    const days: PeriodTask['days'][number][] = [];
    for (let day = span.from; day <= span.to; day = addDays(day, 1)) {
      const windows = taskRange(task, slotsOn, day);
      if ((task.duration || windows || late) && windows?.length !== 0) days.push({ day, windows });
    }
    if (!days.length) continue;
    placed.push({
      due: span.due,
      days,
      item: {
        key: taskBlockKey(task.id),
        kind: 'task',
        itemId: task.id,
        assigneeIds: task.assigneeIds,
        duration: task.duration ?? null,
        windows: null,
        priority: rankOf(task.priorityId),
        position: task.position,
        after: task.blockedByIds,
        anytime,
        late,
        dueDate: task.dueDay ?? null,
      },
    });
  }
  return placed;
}

/**
 * Days the tasks looking for a day read (`dayBlockTasks`): from the day before today (its night running past midnight)
 * to the last day of these tasks; null: none.
 * @param {readonly PeriodTask[]} tasks Tasks with their days.
 * @param {string} today Today (YYYY-MM-DD).
 * @returns {{ from: string, to: string } | null} Days, both included.
 */
export function taskDaysRange(tasks: readonly PeriodTask[], today: string): { from: string; to: string } | null {
  let to: string | null = null;
  for (const task of tasks) {
    const last = task.days[task.days.length - 1].day;
    if (to === null || last > to) to = last;
  }
  return to === null ? null : { from: addDays(today, -1), to };
}

/**
 * Windows of a moment of a routine in minutes, those carried from a day before left out (none left: not that day);
 * null: the whole day (none given, or a single one without hours).
 * @param {unknown} windows Windows (`[{ fromTime, dueTime, carried? }]`).
 * @returns {DayInterval[] | null} Windows, in order.
 */
function zoneWindows(windows: unknown): DayInterval[] | null {
  if (!Array.isArray(windows)) return null;
  const own = (windows as (TimeWindow & { carried?: boolean })[]).filter((window) => !window.carried);
  if (own.length === 1 && own[0].fromTime === null && own[0].dueTime === null) return null;
  return own.map(windowMinutes);
}

/** A moment of a routine late now, today in the free zones (`lateRoutineMoments`). */
export interface LateRoutineMoment {
  routine: Routine;
  /** Its current occurrence (the day that identifies it, its due day). */
  date: string;
  dueDate: string;
  slot: Routine['slots'][number];
  /** Windows it can be done in today (its condition, the slots « Indisponible »); null: the whole day. */
  windows: DayInterval[] | null;
}

/**
 * Key of the block of a moment of a routine late now, today (its occurrence keeps its own on its days).
 * @param {string} routineId Routine.
 * @param {string} date Day that identifies its occurrence.
 * @param {number} index Moment.
 * @returns {string} Key.
 */
export const lateRoutineBlockKey = (routineId: string, date: string, index: number): string => `routine-late:${routineId}:${date}:${index}`;

/**
 * Moments of the routines late now, today, as « Ma journée » lists them (`routineDayEntries`): of the current
 * occurrence past due, not done, not optional, possible, within the windows its condition and the slots
 * « Indisponible » allow today (none: left out); neither parent nor archived routines.
 * @param {{ routines: readonly Routine[], today: string, now: Date, slotsOn: SlotsOn }} sources Routines, today, now, slots.
 * @returns {LateRoutineMoment[]} Moments.
 */
export function lateRoutineMoments({ routines, today, now, slotsOn }: { routines: readonly Routine[]; today: string; now: Date; slotsOn: SlotsOn }): LateRoutineMoment[] {
  const entries = routineDayEntries(routines, [], today, { today, now, allowedToday: (routine) => itemWindowsOn(readSlotCondition(routine.slotCondition), slotsOn, today) });
  return entries.flatMap(({ routine, occurrence, slot, late, windows }) =>
    late ? [{ routine, date: occurrence.date, dueDate: occurrence.dueDate, slot: slot as Routine['slots'][number], windows: zoneWindows(windows) }] : [],
  );
}

/**
 * Whether a moment of an occurrence is late today, shown apart (`lateRoutineMoments`): on that day, its occurrence
 * leaves it out, as « Ma journée » (not done).
 * @param {readonly LateRoutineMoment[]} late Moments late now.
 * @returns {(routineId: string, date: string, index: number) => boolean} Late today.
 */
export function lateMoment(late: readonly LateRoutineMoment[]): (routineId: string, date: string, index: number) => boolean {
  const keys = new Set(late.map((moment) => lateRoutineBlockKey(moment.routine.id, moment.date, moment.slot.index)));
  return (routineId, date, index) => keys.has(lateRoutineBlockKey(routineId, date, index));
}

/**
 * Routines to place as blocks (`periodBlocks`), whatever the agenda shows: each moment possible
 * (`agendaRoutineMoments`) of an occurrence neither cancelled nor archived of a routine that is not a parent, with a
 * « Durée » or a range (its window from its first day, its start placed by hand), on each of its days
 * (`agendaMomentDays`: an occurrence open several days, each moment on its own days); a moment of a routine
 * without hours of its own (« N’importe quand », `momentsWithoutHours`) in the free zones of its windows, with or
 * without « Durée » (`anytime`); and today the moments of the routines late now (`lateRoutineMoments`), in the free
 * zones (their occurrence leaves them out that day, `lateMoment`).
 * @param {{ routines: readonly Routine[], occurrences: readonly RoutineOccurrence[], priorities: readonly { id: string }[], late?: readonly LateRoutineMoment[], today?: string }} sources Routines, occurrences, priorities (in their order), the moments late now and today (none: no late moment).
 * @returns {{ day: string, item: DayBlockItem }[]} Moments, each on its day.
 */
export function dayBlockRoutines({
  routines,
  occurrences,
  priorities,
  late = [],
  today,
}: {
  routines: readonly Routine[];
  occurrences: readonly RoutineOccurrence[];
  priorities: readonly { id: string }[];
  late?: readonly LateRoutineMoment[];
  today?: string;
}): { day: string; item: DayBlockItem }[] {
  const rankOf = priorityRanks(priorities);
  const entries: { day: string; item: DayBlockItem }[] = [];
  const routineById = new Map(routines.map((routine) => [routine.id, routine]));
  const order = manualOrder(routines);
  const parents = routineGroupIds(routines);
  const isLate = lateMoment(late);
  // « N’importe quand », read once per routine.
  const anyTime = new Map<string, boolean>();
  /**
   * Whether a routine has no hours of its own (`momentsWithoutHours`), read once.
   * @param {Routine} routine Routine.
   * @returns {boolean} Without hours.
   */
  const withoutHours = (routine: Routine): boolean => {
    if (!anyTime.has(routine.id)) anyTime.set(routine.id, momentsWithoutHours(routine));
    return anyTime.get(routine.id)!;
  };
  /**
   * The fields of a routine its blocks share.
   * @param {Routine} routine Routine.
   * @returns {Pick<DayBlockItem, 'kind' | 'itemId' | 'assigneeIds' | 'priority' | 'position' | 'after' | 'travelBefore' | 'travelAfter'>} Fields.
   */
  const routineFields = (routine: Routine) => ({
    kind: 'routine' as const,
    itemId: routine.id,
    assigneeIds: routine.assigneeIds,
    priority: rankOf(routine.priorityId),
    position: order.get(routine.id) ?? routine.position,
    after: routine.requiredIds,
    travelBefore: routine.travelBefore,
    travelAfter: routine.travelAfter,
  });
  for (const occurrence of occurrences) {
    const routine = routineById.get(occurrence.routineId);
    if (!routine || occurrence.archived || occurrence.cancelled || parents.has(routine.id)) continue;
    // On or out of calendar schedules: its travel stays within the hours they allow.
    const travelWithin = Boolean(routine.slotCondition) || ((routine.cases as { condition?: unknown }[] | null) ?? []).some((item) => Boolean(item.condition));
    const anytime = withoutHours(routine);
    for (const { day, slot, apart } of agendaMomentDays(occurrence)) {
      // Late now: today apart, in the free zones.
      if (day === today && !slot.done && isLate(routine.id, occurrence.date, slot.index)) continue;
      const { range } = routineMomentDays({ ...occurrence, shownDate: day }, slot);
      if (!anytime && !slot.duration && !range) continue;
      entries.push({
        day,
        item: {
          ...routineFields(routine),
          key: routineBlockKey(routine.id, occurrence.date, slot.index, apart ? day : null),
          duration: slot.duration ?? null,
          windows: anytime ? zoneWindows(slot.windows) : range ? [range] : null,
          travelWithin,
          // Placed by hand: on the day its occurrence shows on.
          at: slot.at && !apart ? placedMinute(slot.at, range) : null,
          ...(anytime && { anytime, dueDate: occurrence.dueDate }),
        },
      });
    }
  }
  for (const moment of today ? late : []) {
    entries.push({
      day: today!,
      item: {
        ...routineFields(moment.routine),
        key: lateRoutineBlockKey(moment.routine.id, moment.date, moment.slot.index),
        duration: moment.slot.duration ?? null,
        windows: moment.windows,
        anytime: true,
        late: true,
        dueDate: moment.dueDate,
      },
    });
  }
  return entries;
}
