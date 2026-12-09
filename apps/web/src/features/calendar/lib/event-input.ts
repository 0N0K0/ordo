import { linkInputs } from '../../../lib/links';
import { unarchived } from '../../../lib/archive';
import {
  addDays,
  type CalendarEventInput,
  DAY_MINUTES,
  daysBetween,
  eventHoursOn,
  eventRowFlags,
  weekdayLineAt,
  eventRuleExceptions,
  type EventExceptionRow,
  minutesToTime,
  occurrenceKey,
  readOccurrenceKey,
  type Recurrence,
  shiftedRoutineLinks,
  storedRecurrence,
  timeToMinutes,
  withExceptions,
  withHoursOn,
} from '@ordo/shared';
import type { CalendarEventPatch, CalendarEventScope, EventExceptionsChange, EventOccurrence } from '../api';

/** A routine done during an event, on one of its days. */
interface RoutineLink {
  routineId: string;
  date: string;
}

/**
 * Key of a routine link, the value of its option (« routineId|date »).
 * @param {RoutineLink} link Routine and day.
 * @returns {string} Key.
 */
export const routineLinkKey = (link: RoutineLink): string => occurrenceKey(link.routineId, link.date);

/**
 * Routine link of a key made by `routineLinkKey`.
 * @param {string} key Key.
 * @returns {RoutineLink} Routine and day.
 */
export function routineLinkOf(key: string): RoutineLink {
  const { id, date } = readOccurrenceKey(key);
  return { routineId: id, date: date ?? '' };
}

/**
 * Fields of an occurrence, as the input of a change: its own days and hours, the other hours by weekday of its series
 * (a field of the series).
 * @param {EventOccurrence} occurrence Occurrence.
 * @returns {CalendarEventInput} Input.
 */
export function occurrenceInput(occurrence: EventOccurrence): CalendarEventInput {
  return {
    label: occurrence.label,
    description: occurrence.description ?? '',
    location: occurrence.location ?? '',
    locationLat: occurrence.locationLat ?? null,
    locationLon: occurrence.locationLon ?? null,
    links: linkInputs(occurrence.links),
    allDay: occurrence.allDay,
    startDate: occurrence.startDate,
    startTime: occurrence.startTime,
    endDate: occurrence.endDate,
    endTime: occurrence.endTime,
    weekdayHours: occurrence.seriesHours.weekdayHours,
    recurrence: storedRecurrence(occurrence.recurrence),
    reminders: occurrence.reminders,
    travelBefore: occurrence.travelBefore,
    travelAfter: occurrence.travelAfter,
    projectId: occurrence.projectId,
    calendarId: occurrence.calendarId,
    busy: occurrence.busy,
    contributorIds: occurrence.contributorIds,
    relationIds: occurrence.relationIds,
    beneficiaryIds: occurrence.beneficiaryIds,
    beneficiaryRelationIds: occurrence.beneficiaryRelationIds,
    categoryIds: occurrence.categoryIds,
    taskIds: occurrence.taskIds,
    libraryDocumentIds: occurrence.libraryDocumentIds,
    projectResourceIds: occurrence.projectResourceIds,
    // The day each occurrence shows on: they move with the event from it (`withDays`).
    routineLinks: occurrence.routineLinks.map(({ routineId, date, shownDate }) => ({ routineId, date, shownDate })),
  };
}

/**
 * Fields of an occurrence as « Toutes les occurrences » and « Celle-ci et les suivantes » edit them: the hours of its
 * series (`seriesHours`: its first hours and its other hours by weekday); an occurrence changed on its own gives those
 * of its series on its date (never its own label, place, hours or day), its routine links moved with it to its day in
 * the series; another one, its own.
 * @param {EventOccurrence} occurrence Occurrence.
 * @returns {CalendarEventInput} Input.
 */
export function seriesInput(occurrence: EventOccurrence): CalendarEventInput {
  const own = occurrenceInput(occurrence);
  const hours = { startTime: occurrence.seriesHours.startTime, endTime: occurrence.seriesHours.endTime };
  const { series } = occurrence;
  if (!series) return { ...own, ...hours };
  const fields: CalendarEventInput = {
    ...own,
    ...hours,
    label: series.label,
    description: series.description ?? '',
    location: series.location ?? '',
    locationLat: series.locationLat ?? null,
    locationLon: series.locationLon ?? null,
    links: linkInputs(series.links),
    allDay: series.allDay,
    travelBefore: series.travelBefore,
    travelAfter: series.travelAfter,
  };
  return withDays(fields, series.startDate, series.endDate);
}

/**
 * Event input moved to other days: its routine links move with it, as many days later or earlier from the day each
 * occurrence shows on (`shownDate`, else the day that identifies it; the API links the occurrence of that routine shown
 * that day, none there: the link is dropped), those then out of its days are left out.
 * @param {CalendarEventInput} input Input.
 * @param {string} startDate New first day.
 * @param {string} endDate New last day.
 * @returns {CalendarEventInput} Input.
 */
export function withDays(input: CalendarEventInput, startDate: string, endDate: string): CalendarEventInput {
  const shift = daysBetween(input.startDate, startDate);
  // Kept apart (identified by the day of its rule): the API finds the occurrence shown on its new day.
  return { ...input, startDate, endDate, routineLinks: shiftedRoutineLinks(input.routineLinks ?? [], shift, startDate, endDate) };
}

/**
 * Minutes from a moment to another one.
 * @param {string} fromDay First day (YYYY-MM-DD).
 * @param {string} fromTime First time (HH:MM).
 * @param {string} toDay Second day.
 * @param {string} toTime Second time.
 * @returns {number} Minutes (negative: earlier).
 */
const minutesBetween = (fromDay: string, fromTime: string, toDay: string, toTime: string): number => daysBetween(fromDay, toDay) * 1440 + timeToMinutes(toTime) - timeToMinutes(fromTime);

/**
 * Moment moved by minutes, its day following when it crosses midnight.
 * @param {string} day Day (YYYY-MM-DD).
 * @param {string} time Time (HH:MM).
 * @param {number} minutes Minutes moved.
 * @returns {{ date: string, time: string }} Moment.
 */
function movedBy(day: string, time: string, minutes: number): { date: string; time: string } {
  const total = timeToMinutes(time) + minutes;
  const days = Math.floor(total / 1440);
  return { date: addDays(day, days), time: minutesToTime(total - days * 1440) };
}

/**
 * Change of the days and hours of an occurrence held to 24 hours at most from its start (the most a line of
 * « Horaires » takes: a night ends the next day): a longer one ends 24 hours after its start, never refused.
 * @param {EventOccurrence} occurrence Occurrence.
 * @param {Partial<CalendarEventInput>} change Fields changed.
 * @returns {Partial<CalendarEventInput>} Change.
 */
function withinDay(occurrence: EventOccurrence, change: Partial<CalendarEventInput>): Partial<CalendarEventInput> {
  const { startTime, endTime } = change;
  if (!startTime || !endTime) return change;
  const startDate = change.startDate ?? occurrence.startDate;
  if (minutesBetween(startDate, startTime, change.endDate ?? occurrence.endDate, endTime) <= DAY_MINUTES) return change;
  const end = movedBy(startDate, startTime, DAY_MINUTES);
  return { ...change, endDate: end.date, endTime: end.time };
}

/**
 * Input of a change of an occurrence for the occurrences asked: itself (`THIS`, its own fields), or with its series
 * (`seriesInput`); new days given are those of the occurrence as shown, the series moving by as many days from its
 * day in it, its routine links with it (`withDays`). New hours go to the hours of its weekday in its series
 * (`withHoursOn`: the line of other hours choosing it, else its first hours). An occurrence changed on its own,
 * dragged or resized with its series, moves the series by its own move only: the series keeps its hours that day,
 * moved by as many minutes. With « Horaires », a change with its series lasts 24 hours at most (`withinDay`).
 * @param {EventOccurrence} occurrence Occurrence edited.
 * @param {CalendarEventScope} scope Occurrences changed.
 * @param {Partial<CalendarEventInput>} [change] Fields changed. Optional. Default = none.
 * @returns {CalendarEventInput} Input.
 */
export function scopedInput(occurrence: EventOccurrence, scope: CalendarEventScope, change: Partial<CalendarEventInput> = {}): CalendarEventInput {
  const base = scope === 'THIS' ? occurrenceInput(occurrence) : seriesInput(occurrence);
  const lined = scope !== 'THIS' && !base.allDay && !change.allDay && (base.weekdayHours?.length ?? 0) > 0;
  const { startDate, endDate, startTime, endTime, ...rest } = lined ? withinDay(occurrence, change) : change;
  // The day of its rule: the hours of its weekday in its series are those changed (a one-off event, its own).
  const ruleDay = scope === 'THIS' ? null : occurrence.occurrenceDate;
  const span = daysBetween(base.startDate, base.endDate);
  /**
   * Input with the hours given, on its weekday in its series: the line of « Horaires » of that weekday takes them (a
   * night when its end is not after its start), the days of the series keeping their length.
   * @param {CalendarEventInput} input Input.
   * @param {{ startTime?: string | null, endTime?: string | null }} hours Hours given (none: unchanged).
   * @returns {CalendarEventInput} Input.
   */
  const timedAs = (input: CalendarEventInput, hours: { startTime?: string | null; endTime?: string | null }): CalendarEventInput => {
    if (hours.startTime === undefined && hours.endTime === undefined) return input;
    // One not given stays as it is that day.
    const now = ruleDay ? eventHoursOn(input, ruleDay) : input;
    const given = { startTime: hours.startTime === undefined ? now.startTime : hours.startTime, endTime: hours.endTime === undefined ? now.endTime : hours.endTime };
    if (!ruleDay || input.allDay) return { ...input, ...given };
    const timed = withHoursOn(input, ruleDay, given);
    return weekdayLineAt(input, ruleDay) >= 0 ? withDays(timed, timed.startDate, addDays(timed.startDate, span)) : timed;
  };
  const dayHours = ruleDay ? eventHoursOn(base, ruleDay) : { ...base, endDays: null };
  const timed = startTime && endTime && occurrence.startTime && occurrence.endTime && dayHours.startTime && dayHours.endTime;
  if (scope !== 'THIS' && occurrence.series && timed && !change.allDay) {
    const start = movedBy(base.startDate, dayHours.startTime!, minutesBetween(occurrence.startDate, occurrence.startTime!, startDate ?? occurrence.startDate, startTime));
    const end = movedBy(addDays(base.startDate, dayHours.endDays ?? span), dayHours.endTime!, minutesBetween(occurrence.endDate, occurrence.endTime!, endDate ?? occurrence.endDate, endTime));
    return timedAs({ ...withDays(base, start.date, end.date < start.date ? start.date : end.date), ...rest }, { startTime: start.time, endTime: end.time });
  }
  if (startDate === undefined && endDate === undefined) return timedAs({ ...base, ...rest }, { startTime, endTime });
  const start = startDate ?? occurrence.startDate;
  const firstDay = addDays(base.startDate, daysBetween(occurrence.startDate, start));
  const lastDay = addDays(firstDay, Math.max(0, daysBetween(start, endDate ?? occurrence.endDate)));
  return timedAs({ ...withDays(base, firstDay, lastDay), ...rest }, { startTime, endTime });
}

/** Days and times of a new event: all day without a start time. */
export interface NewEventPeriod {
  startDate: string;
  endDate: string;
  /** HH:MM; none: all day. */
  startTime?: string | null;
  endTime?: string | null;
}

/**
 * Fields of a new event on a period picked (a day, a time span): in the first calendar shown (not archived, not hidden),
 * all day when no time is given.
 * @param {readonly { id: string, archived?: boolean | null }[]} calendars Calendars of the workspace, in their order.
 * @param {ReadonlySet<string>} hidden Ids of the calendars hidden.
 * @param {NewEventPeriod} period Days and times.
 * @returns {Partial<CalendarEventInput>} Defaults of the event form.
 */
export function newEventDefaults(calendars: readonly { id: string; archived?: boolean | null }[], hidden: ReadonlySet<string>, period: NewEventPeriod): Partial<CalendarEventInput> {
  const calendarId = unarchived(calendars).find((calendar) => !hidden.has(calendar.id))?.id ?? null;
  const allDay = !period.startTime;
  return {
    calendarId,
    allDay,
    startDate: period.startDate,
    startTime: allDay ? null : (period.startTime ?? null),
    endDate: period.endDate,
    endTime: allDay ? null : (period.endTime ?? null),
  };
}

/**
 * Rule of a series read with the exceptions of its table (`eventRuleExceptions`) as they are once those sent with a
 * save are applied (restored ones left out, written ones replacing the one starting on their day): what the API moves or cuts on that save, and what the list of its exceptions offers.
 * @param {Recurrence} rule Rule (its rhythm).
 * @param {readonly EventExceptionRow[]} rows Exceptions of its table, before the save.
 * @param {EventExceptionsChange | null} change Exceptions sent with the save (none: none).
 * @returns {Recurrence} Rule with its exceptions.
 */
export function withTableExceptions(rule: Recurrence, rows: readonly EventExceptionRow[], change: EventExceptionsChange | null): Recurrence {
  const restored = new Set(change?.restored ?? []);
  const written = (change?.written ?? []).map((item): EventExceptionRow => ({ date: item.date, to: item.to, reason: item.reason, ...eventRowFlags(item.kind) }));
  const replaced = new Set(written.map((row) => row.date));
  return withExceptions(rule, eventRuleExceptions([...rows.filter((row) => !restored.has(row.date) && !replaced.has(row.date)), ...written]));
}

/** Fields of an event a patch does not take: its repetition and its hours by weekday, saved whole for a scope. */
const SERIES_FIELDS = ['recurrence', 'weekdayHours'] as const;

/**
 * Change of an event sent as a patch (`patchCalendarEvent`), the fields changed only: a one-off event (no occurrence
 * date) whose repetition is not given. Null otherwise: an occurrence of a series, or a repetition given, is saved whole
 * for its scope (`scopedInput`).
 * @param {EventOccurrence} occurrence Occurrence edited.
 * @param {Partial<CalendarEventInput>} change Fields changed.
 * @returns {CalendarEventPatch | null} Patch, or null.
 */
export function oneOffEventPatch(occurrence: Pick<EventOccurrence, 'occurrenceDate'>, change: Partial<CalendarEventInput>): CalendarEventPatch | null {
  if (occurrence.occurrenceDate || SERIES_FIELDS.some((field) => field in change)) return null;
  return change as CalendarEventPatch;
}
