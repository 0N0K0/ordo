import { addDays, dayIn, PARIS_ZONE, timeIn } from '../dates/days';
import { zonedInstant } from '../dates/recurrence';
import { parisInstant } from '../dates/reminders';
import { nextConditionMoment, type SlotCondition, type SlotsOn } from './slot-conditions';
import type { ScheduleHours } from './work-schedules';

/** Event occurrence as far as being busy goes. */
export interface BusyEvent {
  label: string;
  allDay: boolean;
  /** First and last days (YYYY-MM-DD, the last one included). */
  startDate: string;
  endDate: string;
  /** Start and end instants (timed events). */
  start: string | Date;
  end: string | Date;
  /** Contributors taking part; none: « Moi ». */
  contributorIds: readonly string[];
  /** Tasks the event is about: they are done during it, it does not block them. */
  taskIds: readonly string[];
  /** Routines of a day the event is about: on that day it does not block them. Optional. */
  /** Routines it is about: the day that identifies each occurrence, and the day it shows on (another one when moved and kept apart). */
  routineLinks?: readonly { routineId: string; date: string; shownDate?: string }[];
  calledOff: boolean;
  /** « Occupé(e) »; false: it keeps nobody busy (a delivery to wait for at home, tasks doable meanwhile). */
  busy: boolean;
}

/** What is done by someone: its assignees (none: « Moi »), and the task it is, if any. */
export interface BusyItem {
  assigneeIds: readonly string[];
  /** Task (an event about it does not block it). Optional. */
  taskId?: string | null;
  /** Routine (the same). Optional. */
  routineId?: string | null;
}

/**
 * Contributors of a list, « Moi » when there are none.
 * @param {readonly string[]} ids Contributors.
 * @param {string | null} meId « Moi ».
 * @returns {string[]} Contributors.
 */
const peopleOf = (ids: readonly string[], meId: string | null) => (ids.length ? [...ids] : meId ? [meId] : []);

/**
 * Whether an event keeps the people of a task or a routine busy on a day, whatever its hours: « Occupé(e) », not called
 * off, with one of its contributors (an event without any, and an item without assignee, count as « Moi »), and not
 * about that task, nor about that routine that day. The one rule of who an event keeps busy (`blockingEvent`, the
 * blocks of a day: `dayBlocks`).
 * @param {BusyEvent} event Event occurrence.
 * @param {BusyItem} item Task or routine.
 * @param {string | null} meId « Moi ».
 * @param {string} day Day (YYYY-MM-DD, Paris).
 * @returns {boolean} It keeps them busy.
 */
export function keepsBusy(event: BusyEvent, item: BusyItem, meId: string | null, day: string): boolean {
  const people = new Set(peopleOf(item.assigneeIds, meId));
  return (
    people.size > 0 &&
    event.busy &&
    !event.calledOff &&
    !(item.taskId && event.taskIds.includes(item.taskId)) &&
    !(item.routineId && event.routineLinks?.some((link) => link.routineId === item.routineId && (link.shownDate ?? link.date) === day)) &&
    peopleOf(event.contributorIds, meId).some((id) => people.has(id))
  );
}

/**
 * Event that keeps a task or a routine from being done at a moment: one that keeps its people busy that day
 * (`keepsBusy`), at that moment (an all-day one the whole day).
 * @param {readonly BusyEvent[]} events Event occurrences around the moment.
 * @param {BusyItem} item Task or routine.
 * @param {string | null} meId « Moi ».
 * @param {Date} at Moment.
 * @param {string} day Day of the moment in Paris (YYYY-MM-DD).
 * @returns {BusyEvent | undefined} Event, if any.
 */
export function blockingEvent(events: readonly BusyEvent[], item: BusyItem, meId: string | null, at: Date, day: string): BusyEvent | undefined {
  return events.find(
    (event) =>
      keepsBusy(event, item, meId, day) &&
      (event.allDay ? event.startDate <= day && day <= event.endDate : new Date(event.start).getTime() <= at.getTime() && at.getTime() < new Date(event.end).getTime()),
  );
}

/**
 * Moment an event stops keeping someone busy: its end, or the midnight after its last day for an all-day one (in a
 * time zone).
 * @param {BusyEvent} event Event.
 * @param {string} [timeZone] Time zone of its days. Optional. Default = Paris.
 * @returns {Date} Moment.
 */
export function busyUntil(event: BusyEvent, timeZone: string = PARIS_ZONE): Date {
  if (!event.allDay) return new Date(event.end);
  return zonedInstant(addDays(event.endDate, 1), '00:00', timeZone);
}

/** Days ahead the next moment a task or a routine can be done is looked for. */
export const NEXT_ALLOWED_DAYS = 14;

/** What the next moment a task or a routine can be done is found from. */
export interface NextAllowedContext {
  /** Event occurrences of the days ahead. */
  events: readonly BusyEvent[];
  /** « Moi ». */
  meId: string | null;
  /** Time zone of the days (Paris: the app and the server find the same moment). */
  timeZone: string;
  /** Next moment its condition on calendar schedules allows from a moment on, null: none; missing: any moment. Optional. */
  nextInSlots?: (at: Date) => Date | null;
}

/**
 * Next moment, in Paris time (as the app and the server count it), a condition on calendar schedules and the own hours
 * of an item allow from a moment on, out of the slots « Indisponible » (`nextConditionMoment`): the `nextInSlots` of
 * `nextAllowedMoment`.
 * @param {SlotCondition | null | undefined} condition Condition (none: any time).
 * @param {SlotsOn} slotsOn Slots of some schedules on a day.
 * @param {ScheduleHours} [hours] Own hours of the item and their exceptions. Optional. Default = none.
 * @returns {(at: Date) => Date | null} Next moment, null: none within `NEXT_ALLOWED_DAYS`.
 */
export const nextInSlotsOf =
  (condition: SlotCondition | null | undefined, slotsOn: SlotsOn, hours?: ScheduleHours) =>
  (at: Date): Date | null => {
    const moment = nextConditionMoment(condition, slotsOn, dayIn(at, PARIS_ZONE), timeIn(at, PARIS_ZONE), NEXT_ALLOWED_DAYS, hours);
    return moment ? parisInstant(moment.date, moment.time) : null;
  };

/**
 * First moment from a moment on a task or a routine can be done (within `NEXT_ALLOWED_DAYS`): the next moment its
 * condition allows, past the events keeping its assignees busy then (a few rounds at most); null when none. The one
 * way the app and the server defer a reminder of a routine.
 * @param {BusyItem} item Task or routine.
 * @param {Date} from Moment.
 * @param {NextAllowedContext} context Events, « Moi », time zone, condition.
 * @returns {Date | null} Moment.
 */
export function nextAllowedMoment(item: BusyItem, from: Date, { events, meId, timeZone, nextInSlots }: NextAllowedContext): Date | null {
  const last = from.getTime() + NEXT_ALLOWED_DAYS * 24 * 3600_000;
  let at = from;
  for (let round = 0; round < 20; round++) {
    const candidate = nextInSlots ? nextInSlots(at) : at;
    if (!candidate || candidate.getTime() > last) return null;
    const busy = blockingEvent(events, item, meId, candidate, dayIn(candidate, timeZone));
    if (!busy) return candidate;
    at = busyUntil(busy, timeZone);
  }
  return null;
}

/**
 * Whether a task can be about an event (attached to it): its assignees and the contributors of the event have someone
 * in common, or one of the sides has nobody.
 * @param {readonly string[]} assigneeIds Assignees of the task.
 * @param {readonly string[]} contributorIds Contributors of the event.
 * @returns {boolean} It can.
 */
export const sharePeople = (assigneeIds: readonly string[], contributorIds: readonly string[]) =>
  assigneeIds.length === 0 || contributorIds.length === 0 || assigneeIds.some((id) => contributorIds.includes(id));
