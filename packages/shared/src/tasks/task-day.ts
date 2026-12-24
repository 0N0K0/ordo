import { addDays, dayIn } from '../dates/days';
import { parisInstant, taskRemindsOn } from '../dates/reminders';
import type { TaskStatusCategory } from './task-columns';
import { entryMeets, type TimeSpanEntry } from './time';

/**
 * Whether a task is overdue: its real « Échéance » (`dueDay`: the one it goes by, its own, else its parent's, its
 * milestone's or its first sprint's, moved back to the last day its « Horaires » allow: `taskDueDay`) is past and it is
 * not closed. The same rule everywhere: the table, the side panel, the home page, the calendar and « Ma journée ».
 * @param {{ dueDay: string | null, closed?: boolean }} task Task: its real « Échéance » (YYYY-MM-DD) and whether it is closed.
 * @param {string} today Today (YYYY-MM-DD).
 * @returns {boolean} Overdue.
 */
export function isTaskOverdue(task: { dueDay: string | null; closed?: boolean }, today: string): boolean {
  return task.dueDay !== null && task.dueDay < today && !task.closed;
}

/** Dates of a task that place it in the calendar (YYYY-MM-DD). */
export interface TaskDates {
  startDate: string | null;
  endDate: string | null;
  /** Its real « Échéance » (`taskDueDay` of the one it goes by: `effectiveTask`). */
  dueDay: string | null;
}

/**
 * How a span of a task was set: its dates (start and end, or end alone: the task is finished), or up to a date it does
 * not hold (its real « Échéance », or today): moving it then only moves its start.
 */
export type TaskSpanKind = 'dates' | 'open';

/** Span of a task in the calendar, days included. */
export interface TaskSpan {
  start: string;
  end: string;
  kind: TaskSpanKind;
}

/**
 * Where a task shows in the calendar: its span, its latest acceptable date on its own when apart from it, and
 * whether it is late (`isTaskOverdue`: latest acceptable date past, not closed).
 */
export interface TaskPlacement {
  span: TaskSpan | null;
  deadline: string | null;
  overdue: boolean;
}

/**
 * Where a task shows in the calendar, from its dates and today. « Début » and « Fin » tell when it was begun and
 * finished; a « Début » to come is the day one chose to do it:
 * - start and end (finished): every day from the one to the other;
 * - end alone (finished): that day;
 * - start without end, open: from its start (to do that day when to come, then in progress) to its real « Échéance »,
 *   or to today when later (begun, it goes on); without « Échéance », to today once begun, its start alone when to come;
 * - start without end, closed: from its start to today, its start alone when to come;
 * - latest acceptable date: that day too, unless a finished span already ends on it; past (and the task not closed): late,
 *   shown today (carried by its span when it reaches today).
 * @param {TaskDates & { closed?: boolean }} task Dates of the task, and whether it is closed.
 * @param {string} today Today (YYYY-MM-DD).
 * @returns {TaskPlacement} Span, latest acceptable date and lateness.
 */
export function taskPlacement({ startDate, endDate, dueDay: deadline, closed = false }: TaskDates & { closed?: boolean }, today: string): TaskPlacement {
  let span: TaskSpan | null = null;
  if (startDate && endDate) span = { start: startDate, end: endDate >= startDate ? endDate : startDate, kind: 'dates' };
  else if (endDate) span = { start: endDate, end: endDate, kind: 'dates' };
  else if (startDate) {
    const ends = [startDate, ...(startDate <= today ? [today] : []), ...(!closed && deadline ? [deadline] : [])];
    span = { start: startDate, end: ends.reduce((last, day) => (day > last ? day : last)), kind: 'open' };
  }
  const overdue = isTaskOverdue({ dueDay: deadline, closed }, today);
  if (overdue) {
    // Late: today, on its span when it reaches today, else on its own.
    const reachesToday = span !== null && span.start <= today && span.end >= today;
    return { span, deadline: reachesToday ? null : today, overdue };
  }
  // A span up to its « Échéance » does not hold it: its « Échéance » stays apart (moved on its own).
  return { span, deadline: deadline && (deadline !== span?.end || span.kind === 'open') ? deadline : null, overdue };
}

/**
 * First day a task is to be done from: begun (its « Début » past or today), its « Début », even before its « Ouverture »;
 * else the later of its « Ouverture » (the one it goes by) and a « Début » to come (the day one chose to do it); null:
 * neither. Before it, the task is neither shown as to do, nor doable, nor reminded.
 * @param {{ effectiveMinDate: string | null, startDate: string | null }} task Task: its « Ouverture » and its « Début » (YYYY-MM-DD).
 * @param {string} today Today in Paris (YYYY-MM-DD).
 * @returns {string | null} Day (YYYY-MM-DD); null: none.
 */
export function taskOpensOn({ effectiveMinDate, startDate }: { effectiveMinDate: string | null; startDate: string | null }, today: string): string | null {
  return startDate && (startDate <= today || !effectiveMinDate || startDate > effectiveMinDate) ? startDate : effectiveMinDate;
}

/**
 * Whether a task is to be done today: its first day to do (`taskOpensOn`) is not after today (none: always).
 * « Faisable maintenant » reads it in Paris (`NOT_OPEN` otherwise).
 * @param {{ effectiveMinDate: string | null, startDate: string | null }} task Task: its « Ouverture » and its « Début » (YYYY-MM-DD).
 * @param {string} today Today in Paris (YYYY-MM-DD).
 * @returns {boolean} To be done today.
 */
export function isTaskOpenOn(task: { effectiveMinDate: string | null; startDate: string | null }, today: string): boolean {
  const first = taskOpensOn(task, today);
  return first === null || first <= today;
}

/** Days after today a task may take its day up to: past them, no day and no alert. */
export const TASK_DAYS_AHEAD = 60;

/** Days a task may take its day on (YYYY-MM-DD, both included), and whether the last one is its « Échéance ». */
export interface TaskDaySpan {
  from: string;
  to: string;
  /** Its last day is its real « Échéance »: none of its days with time for it is an alert. */
  due: boolean;
}

/**
 * Days a task may be done on, from today up to `TASK_DAYS_AHEAD` days after it: from the first day it is to be done
 * (`taskOpensOn`; today once past) to its real « Échéance » (`dueDay`); a « Début » to come after its real « Échéance »,
 * that « Début » alone (the day one chose to do it, late or not); without first day, or with an « Ouverture » after its
 * real « Échéance », the day of its real « Échéance » alone; late (`isTaskOverdue`), today alone; a first day without « Échéance », from it to the last day ahead, with no
 * alert. None for a closed (done or cancelled), finished (a « Fin »), archived or draft task, one with no date, or one whose
 * days all fall after the last day ahead; days past it are left out, with no alert.
 * @param {{ effectiveMinDate: string | null, startDate: string | null, endDate: string | null, dueDay: string | null, closed?: boolean, archived?: boolean, draft?: boolean }} task Task: its dates (YYYY-MM-DD), closed, archived, a draft.
 * @param {string} today Today in Paris (YYYY-MM-DD).
 * @returns {TaskDaySpan | null} Its days; null: none.
 */
export function taskDaySpan(
  task: { effectiveMinDate: string | null; startDate: string | null; endDate: string | null; dueDay: string | null; closed?: boolean; archived?: boolean; draft?: boolean },
  today: string,
): TaskDaySpan | null {
  const { dueDay, endDate, closed = false, archived = false, draft = false } = task;
  const first = taskOpensOn(task, today);
  if (closed || archived || draft || endDate || (!dueDay && !first)) return null;
  const last = addDays(today, TASK_DAYS_AHEAD);
  // A « Début » to come with its first day after its « Échéance »: that day alone, late or not.
  if (dueDay && first && task.startDate !== null && task.startDate >= today && first > dueDay) return first > last ? null : { from: first, to: first, due: true };
  if (isTaskOverdue({ dueDay, closed }, today)) return { from: today, to: today, due: true };
  const opening = first && (!dueDay || first <= dueDay) ? (first < today ? today : first) : dueDay!;
  if (opening > last) return null;
  return dueDay && dueDay <= last ? { from: opening, to: dueDay, due: true } : { from: opening, to: last, due: false };
}

/**
 * Why a task shows on a day of « Ma journée », in the order they are told: late (today only), its « Échéance » is that
 * day, in progress (« en cours »: its status, or begun by its « Début »), to do (« à faire »: open and not begun),
 * done that day, cancelled that day.
 */
export const TASK_DAY_REASONS = ['late', 'due', 'inProgress', 'todo', 'done', 'cancelled'] as const;
export type TaskDayReason = (typeof TASK_DAY_REASONS)[number];

/** A task as « Ma journée » reads it. */
export interface DayTask extends TaskDates {
  /** « Ouverture » it goes by (`effectiveTask`), YYYY-MM-DD. */
  effectiveMinDate: string | null;
  /** Category of its status; null: no status. */
  statusCategory: TaskStatusCategory | null;
  /** When it was closed (done or cancelled): an instant (a Date, or an ISO text with its zone); null: open. */
  closedAt: Date | string | null;
  /** Closed as cancelled (`NOT_PLANNED`). Optional. Default = false. */
  cancelled?: boolean;
  /** Its times (chronos and times added by hand): « en cours » on a past day only with one that day. Optional. Default = none. */
  times?: readonly TimeSpanEntry[];
}

/**
 * Why a task shows on a day of « Ma journée » (`TASK_DAY_REASONS`, in that order; none: it does not show). An open
 * task: late (`isTaskOverdue`) when the day is today; due when its real « Échéance » (`dueDay`) is that day, but before
 * a « Début » to come (`taskOpensOn`); in
 * progress when its status is of the category « En cours », today, or a past day when one of its times (`entryMeets`)
 * ran that day in Paris (never a day to come; not today before a « Début » to come: not doable now), or when begun (a « Début » without « Fin »), every day from its first day
 * to do (`taskOpensOn`: begun, its « Début »; to come, it or its « Ouverture » when later) to the end of its span in the calendar
 * (`taskPlacement`: its real « Échéance », or today when later), but that first day when still to come; to do, not
 * finished (no « Fin »): with a « Début », on its first day to do when still to come (the day one chose to do it; never
 * between its « Ouverture » and it); without, from its « Ouverture » (the one it goes by) to its real
 * « Échéance » (`taskRemindsOn`; an « Ouverture » alone: never). A closed task only on the day it was closed, in Paris:
 * done, or cancelled when closed as cancelled.
 * @param {DayTask} task Task.
 * @param {string} day Day shown (YYYY-MM-DD).
 * @param {string} today Today in Paris (YYYY-MM-DD).
 * @param {number} [now] Now (ms): a running timer runs until it. Optional. Default = Date.now().
 * @returns {TaskDayReason[]} Reasons, in the order of `TASK_DAY_REASONS`.
 */
export function taskDayReasons(task: DayTask, day: string, today: string, now: number = Date.now()): TaskDayReason[] {
  if (task.closedAt !== null) {
    const closedOn = dayIn(typeof task.closedAt === 'string' ? new Date(task.closedAt) : task.closedAt);
    if (closedOn !== day) return [];
    return [task.cancelled ? 'cancelled' : 'done'];
  }
  const { span } = taskPlacement(task, today);
  const [from, to] = [parisInstant(day).getTime(), parisInstant(addDays(day, 1)).getTime()];
  // With a « Début » and no « Fin » (a span up to its « Échéance » or today): from its first day to do (`taskOpensOn`),
  // to do on it when still to come (the day one chose to do it), then in progress.
  const first = span?.kind === 'open' ? taskOpensOn(task, today) : null;
  const chosenDay = first !== null && first > today && first === day;
  const begun = first !== null && first <= day && day <= span!.end && !chosenDay;
  // Before a « Début » to come: not shown (but late today).
  const waiting = first !== null && first > today && day < first;
  const reasons: Record<Exclude<TaskDayReason, 'done' | 'cancelled'>, boolean> = {
    late: day === today && isTaskOverdue(task, today),
    due: task.dueDay === day && !waiting,
    inProgress: begun || (task.statusCategory === 'IN_PROGRESS' && ((day === today && !waiting) || (day < today && (task.times ?? []).some((time) => entryMeets(time, from, to, now))))),
    todo: task.startDate === null ? task.endDate === null && task.effectiveMinDate !== null && taskRemindsOn({ minDate: task.effectiveMinDate, deadline: task.dueDay }, day) : chosenDay,
  };
  return TASK_DAY_REASONS.filter((reason): reason is keyof typeof reasons => reason in reasons && reasons[reason as keyof typeof reasons]);
}
