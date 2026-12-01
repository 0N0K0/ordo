import {
  addDays,
  DAY_MINUTES,
  daysBetween,
  dayMinute,
  minutesToTime,
  momentRange,
  placedMinute,
  routineGroupIds,
  taskPlacement,
  taskRange,
  type DayBlockItem,
  type DayInterval,
  type MomentPart,
  type SlotsOn,
  type TaskSpanKind,
} from '@ordo/shared';
import { parisParts } from '../../../lib/dates';
import type { Routine, RoutineOccurrence } from '../../routines/api';
import { manualOrder } from '../../routines/lib/routine-format';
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

/**
 * Words of a block past the end of its range: « Dépasse la plage de 09:00–12:00 ».
 * @param {DayInterval} range Range.
 * @returns {string} Words.
 */
export const overflowWords = (range: DayInterval): string => `Dépasse la plage de ${minutesToTime(range.start % DAY_MINUTES)}–${minutesToTime(range.end % DAY_MINUTES)}`;

/**
 * Dates of a task once the block of one of its days goes to another day: by as many days (its start and its end; its
 * start only when it goes on up to a date it does not hold), or its latest acceptable date on that day.
 * @param {{ startDate: string | null, endDate: string | null }} task Task.
 * @param {TaskSpanKind | 'deadline'} part What placed the block: its span, or its latest acceptable date.
 * @param {string} from Day of the block.
 * @param {string} to Day it goes to.
 * @returns {{ startDate?: string, endDate?: string, deadline?: string }} Dates changed.
 */
export function taskDatesMoved(task: { startDate: string | null; endDate: string | null }, part: TaskSpanKind | 'deadline', from: string, to: string): { startDate?: string; endDate?: string; deadline?: string } {
  if (part === 'deadline') return { deadline: to };
  /**
   * A date moved by as many days as the block.
   * @param {string} date Date.
   * @returns {string} Date.
   */
  const shift = (date: string) => addDays(date, daysBetween(from, to));
  if (task.startDate && (part === 'open' || !task.endDate)) return { startDate: shift(task.startDate) };
  if (task.startDate && task.endDate) return { startDate: shift(task.startDate), endDate: shift(task.endDate) };
  return task.endDate ? { endDate: shift(task.endDate) } : {};
}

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
 * Days a task shows on in the agenda (`taskPlacement`): its span (from start to end, or to today), then its latest
 * acceptable date apart (today when late).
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
 * Key of the block of a task on a day.
 * @param {string} taskId Task.
 * @param {string} day Day.
 * @param {TaskSpanPart} part What places it that day.
 * @returns {string} Key.
 */
export const taskBlockKey = (taskId: string, day: string, part: TaskSpanPart): string => `task:${taskId}:${day}:${part === 'deadline' ? part : 'span'}`;

/**
 * Key of the block of a moment of an occurrence of a routine.
 * @param {string} routineId Routine.
 * @param {string} date Day that identifies its occurrence.
 * @param {number} index Moment.
 * @returns {string} Key.
 */
export const routineBlockKey = (routineId: string, date: string, index: number): string => `routine:${routineId}:${date}:${index}`;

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

/** What the routines and tasks of a period to place as blocks are read from. */
export interface DayBlockSources {
  tasks: readonly Task[];
  routines: readonly Routine[];
  occurrences: readonly RoutineOccurrence[];
  /** Priorities, in their order (common to routines and tasks). */
  priorities: readonly { id: string }[];
  slotsOn: SlotsOn;
  /** Today (YYYY-MM-DD): a late task shows today. */
  today: string;
}

/**
 * Routines and tasks of the days of a period to place as blocks (`dayBlocks`), whatever the agenda shows (its filters,
 * its kinds of items): each moment of an occurrence neither cancelled nor archived of a routine that is not a parent,
 * with a « Durée » or a range (its window from its first day, its start placed by hand); each open task not archived
 * with a « Durée » or a range (`taskRange`), on each day it shows on (`taskSpans`; its latest acceptable date within its
 * span: that block alone).
 * @param {DayBlockSources} sources Tasks, routines, occurrences, priorities, slots, today.
 * @param {{ from: string, to: string }} period Period.
 * @returns {{ day: string, item: DayBlockItem }[]} Items, each on its day.
 */
export function dayBlockItems({ tasks, routines, occurrences, priorities, slotsOn, today }: DayBlockSources, period: { from: string; to: string }): { day: string; item: DayBlockItem }[] {
  const result: { day: string; item: DayBlockItem }[] = [];
  const priorityRank = new Map(priorities.map((priority, index) => [priority.id, index]));
  /**
   * Rank of a priority in the list of the priorities.
   * @param {string | null | undefined} id Priority.
   * @returns {number | null} Rank; null: none.
   */
  const rankOf = (id: string | null | undefined) => (id ? (priorityRank.get(id) ?? null) : null);
  for (const task of tasks) {
    if (task.archived || task.closed) continue;
    const spans = taskSpans(task, today);
    const dueOn = spans.find((span) => span.part === 'deadline')?.start;
    for (const { start, end, part } of spans)
      for (const day of daysWithin(start, end, period)) {
        if (part !== 'deadline' && dueOn === day) continue;
        const windows = taskRange(task, slotsOn, day);
        if (!task.duration && !windows) continue;
        result.push({
          day,
          item: {
            key: taskBlockKey(task.id, day, part),
            kind: 'task',
            itemId: task.id,
            assigneeIds: task.assigneeIds,
            duration: task.duration ?? null,
            windows,
            priority: rankOf(task.priorityId),
            position: task.position,
            after: task.blockedByIds,
          },
        });
      }
  }
  const routineById = new Map(routines.map((routine) => [routine.id, routine]));
  const order = manualOrder(routines);
  const parents = routineGroupIds(routines);
  for (const occurrence of occurrences) {
    const routine = routineById.get(occurrence.routineId);
    if (!routine || occurrence.archived || occurrence.cancelled || parents.has(routine.id)) continue;
    // On or out of calendar schedules: its travel stays within the hours they allow.
    const travelWithin = Boolean(routine.slotCondition) || ((routine.cases as { condition?: unknown }[] | null) ?? []).some((item) => Boolean(item.condition));
    for (const slot of occurrence.slots) {
      const { range } = routineMomentDays(occurrence, slot);
      if (!slot.duration && !range) continue;
      result.push({
        day: occurrence.shownDate,
        item: {
          key: routineBlockKey(routine.id, occurrence.date, slot.index),
          kind: 'routine',
          itemId: routine.id,
          assigneeIds: routine.assigneeIds,
          duration: slot.duration ?? null,
          windows: range ? [range] : null,
          priority: rankOf(routine.priorityId),
          position: order.get(routine.id) ?? routine.position,
          after: routine.requiredIds,
          travelBefore: routine.travelBefore,
          travelAfter: routine.travelAfter,
          travelWithin,
          at: slot.at ? placedMinute(slot.at, range) : null,
        },
      });
    }
  }
  return result;
}
