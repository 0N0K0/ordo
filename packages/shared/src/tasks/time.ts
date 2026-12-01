import { z } from 'zod';
import { END_AFTER_START, endsAfter, markdownSchema, markdownTextSchema, optionalPlainText, requiredText } from '../core/rules';
import { DEFAULT_RECURRENCE, lastCountedOccurrence, occurrenceDates, recurrenceSchema, storedRepetition, zonedInstant, type Recurrence } from '../dates/recurrence';
import { dateSchema } from '../core/workspace';
import { daySchema, timeOfDaySchema } from '../dates/times';
import { addDays, dayIn, PARIS_ZONE } from '../dates/days';
import { twoDigits } from '../core/numbers';
import { parisInstant } from '../dates/reminders';
import { exceptionOn, exceptionsOfKind, itemExceptionsSchema } from '../dates/rule-exceptions';

/** What was done during a tracked time: markdown (its editor). Blank becomes null. */
export const timeDescriptionSchema = markdownSchema;

/** Longest time entry, in seconds (24 hours): typed, or of a timer, stopped on its own once reached. */
export const DURATION_MAX_SECONDS = 24 * 3600;

/** Shortest time entry added or typed, in seconds (1 minute; a timer stopped sooner keeps its seconds). */
export const DURATION_MIN_SECONDS = 60;

/** Duration of a time entry, in seconds: 1 minute to 24 hours. */
export const durationSchema = z
  .number({ error: 'Durée attendue.' })
  .int()
  .min(DURATION_MIN_SECONDS, 'Au moins 1 minute.')
  .max(DURATION_MAX_SECONDS, '24 heures maximum.');

/** A time has at least a project, a task, a routine or an event. */
export const TIME_SUBJECT_REQUIRED = 'Choisissez un projet, une tâche, une routine ou un évènement.';

/** Message of a typed duration not understood (or out of 1 minute to 24 hours). */
export const DURATION_TEXT_INVALID = 'Durée attendue : 1:30, 1h30, 90 (minutes) ou 1,5 h.';

/** A duration typed in a field (« 1:30 », « 1h30 », « 90 », « 1,5 h »: see `parseDuration`), 1 minute to 24 hours. */
export const durationTextSchema = z.string().refine((value) => parseDuration(value) !== null, DURATION_TEXT_INVALID);

/**
 * Manual time entry form: day, start time, duration ("1:30", "1h30", "90" minutes or "1,5" hours), over by now
 * (`timeEntryFutureError`). The project may be left empty when the time has a task, a routine or an event; several of
 * each.
 */
export const timeEntryFormSchema = z
  .object({
    projectId: z.string(),
    routineIds: z.array(z.string()),
    taskIds: z.array(z.string()),
    /** Events (occurrence keys) the time was spent on. */
    events: z.array(z.string()),
    description: markdownTextSchema,
    date: daySchema('La date est requise.'),
    start: timeOfDaySchema,
    duration: durationTextSchema,
  })
  .refine((values) => values.projectId !== '' || values.routineIds.length > 0 || values.taskIds.length > 0 || values.events.length > 0, {
    path: ['projectId'],
    message: TIME_SUBJECT_REQUIRED,
  })
  // Over by now: neither its start nor its end after now (day and time read in Paris).
  .superRefine((values, context) => {
    const seconds = parseDuration(values.duration);
    if (!seconds || !values.date || !values.start) return;
    const error = timeEntryFutureError(parisInstant(values.date, values.start), seconds);
    // Its end: under the duration, and under the start too (a start changed alone shows it).
    const paths = error?.field === 'duration' ? [['duration'], ['start']] : error ? [[error.field]] : [];
    for (const path of paths) context.addIssue({ code: 'custom', path, message: error!.message });
  });
export type TimeEntryFormValues = z.infer<typeof timeEntryFormSchema>;

/**
 * Parses a typed duration: "1:30", "1h30", "1 h", "45 min", "90" (minutes) or "1,5h" (hours).
 * @param {string} text Typed duration.
 * @returns {number | null} Seconds, or null when invalid or out of range (1 min to 24 h).
 */
export function parseDuration(text: string): number | null {
  const value = text.trim().toLowerCase().replace(',', '.');
  let minutes: number | null = null;
  let match: RegExpExecArray | null;
  if ((match = /^(\d{1,2}):([0-5]\d)$/.exec(value))) minutes = Number(match[1]) * 60 + Number(match[2]);
  else if ((match = /^(\d{1,2})\s*h\s*(\d{1,2})?\s*(min)?$/.exec(value))) minutes = Number(match[1]) * 60 + Number(match[2] ?? 0);
  else if ((match = /^(\d+(?:\.\d+)?)\s*h$/.exec(value))) minutes = Math.round(Number(match[1]) * 60);
  else if ((match = /^(\d+)\s*(min|mn|m)?$/.exec(value))) minutes = Number(match[1]);
  if (minutes === null || minutes < 1 || minutes > 24 * 60) return null;
  return minutes * 60;
}

/**
 * Formats a duration: "2 h 05", "45 min", "0 min".
 * @param {number} seconds Duration in seconds.
 * @returns {string} Readable duration.
 */
export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${twoDigits(minutes % 60)}`;
}

/**
 * A duration as typed in a field (read back by `parseDuration`): « 1:30 », « 0:05 ».
 * @param {number} minutes Minutes.
 * @returns {string} Text.
 */
export function durationText(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${twoDigits(minutes % 60)}`;
}

/**
 * Formats a running timer: "1:05:09".
 * @param {number} seconds Elapsed seconds.
 * @returns {string} Clock.
 */
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return `${hours}:${twoDigits(minutes)}:${twoDigits(total % 60)}`;
}

/**
 * Effective duration of a time entry (pauses excluded), live while it runs.
 * @param {object} entry Time entry.
 * @param {string} entry.startedAt Start, ISO.
 * @param {string | null} entry.endedAt End, ISO, null while running.
 * @param {string | null} entry.pausedAt Start of the current pause, ISO.
 * @param {number} entry.pausedSeconds Previous pauses, in seconds.
 * @param {number | null} entry.duration Stored duration once stopped.
 * @param {number} [now] Current time in ms. Optional. Default = Date.now().
 * @returns {number} Seconds.
 */
export function entrySeconds(entry: TimeSpanEntry, now = Date.now()): number {
  if (entry.duration !== null) return entry.duration;
  const { start, end } = entryBounds(entry, now);
  return Math.max(0, Math.floor((end - start) / 1000) - entry.pausedSeconds);
}

/**
 * Whether a timer has reached the longest time (24 hours, pauses left out): the API stops it there, its duration 24
 * hours. A paused timer that had not reached it before its pause does not get there.
 * @param {Parameters<typeof entrySeconds>[0]} entry Time entry.
 * @param {number} [now] Current time in ms. Optional. Default = Date.now().
 * @returns {boolean} 24 hours reached.
 */
export function reachedDurationMax(entry: Parameters<typeof entrySeconds>[0], now = Date.now()): boolean {
  return entrySeconds(entry, now) >= DURATION_MAX_SECONDS;
}

/**
 * Seconds of a time within a period (a day, a week): the part of its duration between the two instants, for a time
 * that crosses one of them (a timer running past midnight, started the evening before the week). Its pauses, whose
 * moments are not kept, are shared out over the whole time.
 * @param {TimeSpanEntry} entry Time.
 * @param {number} from Start of the period (ms).
 * @param {number} to End of the period (ms, excluded).
 * @param {number} [now] Current time (ms). Optional. Default = Date.now().
 * @returns {number} Seconds.
 */
export function entrySecondsWithin(entry: TimeSpanEntry, from: number, to: number, now = Date.now()): number {
  const { start, end } = entryBounds(entry, now);
  const seconds = entrySeconds(entry, now);
  if (end <= start) return start >= from && start < to ? seconds : 0;
  const overlap = Math.max(0, Math.min(end, to) - Math.max(start, from));
  return Math.round((seconds * overlap) / (end - start));
}

/**
 * Whether a time meets a period (a day): it runs during part of it (a time of no length: it starts in it), a timer
 * running until now, a paused one until its pause.
 * @param {TimeSpanEntry} entry Time.
 * @param {number} from Start of the period (ms).
 * @param {number} to End of the period (ms, excluded).
 * @param {number} [now] Current time (ms). Optional. Default = Date.now().
 * @returns {boolean} It meets it.
 */
export function entryMeets(entry: TimeSpanEntry, from: number, to: number, now = Date.now()): boolean {
  const { start, end } = entryBounds(entry, now);
  return end <= start ? start >= from && start < to : start < to && end > from;
}

/** A time as far as its moments go: its start, its end (null: running), its pause, its pauses, its duration once stopped. */
export interface TimeSpanEntry {
  startedAt: string;
  endedAt: string | null;
  pausedAt: string | null;
  pausedSeconds: number;
  duration: number | null;
}

/**
 * Start and end of a time (ms): a running timer up to now, a paused one up to its pause.
 * @param {TimeSpanEntry} entry Time.
 * @param {number} now Current time (ms).
 * @returns {{ start: number, end: number }} Bounds.
 */
function entryBounds(entry: TimeSpanEntry, now: number): { start: number; end: number } {
  return { start: Date.parse(entry.startedAt), end: entry.pausedAt ? Date.parse(entry.pausedAt) : entry.endedAt ? Date.parse(entry.endedAt) : now };
}

/** Message of a time added or changed by hand that starts after now. */
export const TIME_START_IN_FUTURE = 'Le début ne peut pas être dans le futur.';

/** Message of a time added or changed by hand that ends after now. */
export const TIME_END_IN_FUTURE = 'Un temps ne peut pas finir dans le futur.';

/**
 * What is wrong with a time added or changed by hand that is not over by now: its start after now (`start`), or its
 * end (its start and its duration) after now (`duration`); null when it ends at or before now.
 * @param {Date} startedAt Start.
 * @param {number} seconds Duration (seconds).
 * @param {number} [now] Current time (ms). Optional. Default = Date.now().
 * @returns {{ field: 'start' | 'duration', message: string } | null} Field and message, null: fine.
 */
export function timeEntryFutureError(startedAt: Date, seconds: number, now: number = Date.now()): { field: 'start' | 'duration'; message: string } | null {
  if (startedAt.getTime() > now) return { field: 'start', message: TIME_START_IN_FUTURE };
  if (startedAt.getTime() + seconds * 1000 > now) return { field: 'duration', message: TIME_END_IN_FUTURE };
  return null;
}

// --- Alarms -----------------------------------------------------------------------------------------

export const ALARM_TYPES = ['REMINDER', 'NOT_TRACKING', 'TRACKING_DURATION'] as const;
export type AlarmType = (typeof ALARM_TYPES)[number];
export const ALARM_FREQUENCIES = ['ONCE', 'DAILY', 'WEEKLY', 'MONTHLY'] as const;
export type AlarmFrequency = (typeof ALARM_FREQUENCIES)[number];

/** Alarm fields, as saved. */
export const alarmInputSchema = z
  .object({
    label: requiredText(),
    note: optionalPlainText(),
    type: z.enum(ALARM_TYPES),
    startDate: dateSchema,
    time: timeOfDaySchema.nullable(),
    frequency: z.enum(ALARM_FREQUENCIES),
    interval: z.number().int().min(1, 'Au moins 1.').max(365, '365 maximum.'),
    weekdays: z.array(z.number().int().min(1).max(7)).max(7),
    endDate: dateSchema,
    /** Repetition in the common form; none: the former fields above (ONCE: rings once). */
    recurrence: recurrenceSchema.nullable().optional(),
    /** Exceptions of its repetition, kept with the alarm (never in its rule); omitted: those it has (none for a new one). */
    exceptions: itemExceptionsSchema.optional(),
    minutes: z
      .number()
      .int()
      .min(1, 'Au moins 1 minute.')
      .max(24 * 60, '24 heures maximum.')
      .nullable(),
    projectId: z.string().nullable(),
    taskId: z.string().nullable(),
    enabled: z.boolean(),
  })
  .superRefine((alarm, context) => {
    if (alarm.type === 'TRACKING_DURATION') {
      if (alarm.minutes === null) context.addIssue({ code: 'custom', path: ['minutes'], message: 'La durée est requise.' });
      return;
    }
    if (!alarm.startDate) context.addIssue({ code: 'custom', path: ['startDate'], message: 'La date est requise.' });
    if (!alarm.time) context.addIssue({ code: 'custom', path: ['time'], message: 'L’heure est requise.' });
    if (!endsAfter(alarm.startDate, alarm.endDate)) context.addIssue({ code: 'custom', path: ['endDate'], message: END_AFTER_START });
  });
export type AlarmInput = z.input<typeof alarmInputSchema>;

/** Schedule of an alarm (REMINDER and NOT_TRACKING), in Paris time. */
interface AlarmSchedule {
  startDate: string | null;
  time: string | null;
  frequency: AlarmFrequency;
  interval: number;
  weekdays: number[];
  endDate: string | null;
  /** Repetition in the common form (its rhythm alone); none: the former fields. */
  recurrence?: unknown;
  /** Exceptions of its repetition, kept with the alarm (JSON as stored). */
  exceptions: unknown;
}

/**
 * Rule an alarm rings by: its repetition with its exceptions (`storedRepetition`), else its former fields (once: none).
 * @param {AlarmSchedule} schedule Schedule.
 * @returns {Recurrence | null} Rule.
 */
export function alarmRule(schedule: AlarmSchedule): Recurrence | null {
  const stored = storedRepetition(schedule.recurrence, schedule.exceptions);
  if (stored) return stored;
  if (schedule.frequency === 'ONCE') return null;
  return {
    ...DEFAULT_RECURRENCE,
    frequency: schedule.frequency,
    interval: Math.max(1, schedule.interval),
    weekdays: schedule.frequency === 'WEEKLY' ? schedule.weekdays : [],
    until: schedule.endDate,
  };
}

/**
 * Whether a day is a day of the schedule: a day of its rule from its first day (that day only without a rule), before
 * its changes alone.
 * @param {Recurrence | null} rule Rule.
 * @param {string} start First day.
 * @param {string} day Day.
 * @returns {boolean} A day of it.
 */
function isScheduleDay(rule: Recurrence | null, start: string, day: string): boolean {
  if (day < start) return false;
  if (!rule) return day === start;
  return occurrenceDates(rule, start, day, day).length > 0;
}

/** An occurrence of an alarm: the day of its rule it is, when it rings, and whether it is cancelled or changed alone. */
export interface AlarmOccurrence {
  /** Day of its rule (what identifies it, and its exception). */
  date: string;
  /** When it rings (Paris time): its day and time, or those it was changed to. */
  at: Date;
  /** Cancelled alone: kept, struck through, it does not ring. */
  cancelled: boolean;
  /** Changed alone: another day or another time. */
  changed: boolean;
  /** « Motif » of the exception it follows (shown with it when cancelled); null: none. */
  reason: string | null;
}

/**
 * Occurrence of an alarm on a day of its rule, as its change alone makes it (cancelled, another day or time).
 * @param {AlarmSchedule & { time: string }} schedule Schedule.
 * @param {Recurrence | null} rule Its rule.
 * @param {string} date Day of its rule.
 * @returns {AlarmOccurrence} Occurrence.
 */
function alarmOccurrenceOn(schedule: AlarmSchedule & { time: string }, rule: Recurrence | null, date: string): AlarmOccurrence {
  // A cancelled one keeps the day and time it was moved to (given back, it is there again).
  const change = exceptionOn(rule, date);
  const own = change && change.kind !== 'NONE' ? change : undefined;
  const at = zonedInstant(own?.startDate ?? date, own?.time ?? schedule.time, PARIS_ZONE);
  return { date, at, cancelled: own?.kind === 'CANCELLED', changed: Boolean(own?.kind === 'MOVED' && (own.startDate || own.time)), reason: own?.reason ?? null };
}

/**
 * Occurrences of an alarm ringing within some days (Paris time, both included), in the order they ring: the days of
 * its rule there, and those changed alone to a day there; cancelled ones too (flagged), not those moved out.
 * @param {AlarmSchedule} schedule Schedule.
 * @param {string} from First day.
 * @param {string} to Last day.
 * @returns {AlarmOccurrence[]} Occurrences.
 */
export function alarmOccurrencesBetween(schedule: AlarmSchedule, from: string, to: string): AlarmOccurrence[] {
  const { startDate, time } = schedule;
  if (!startDate || !time) return [];
  const rule = alarmRule(schedule);
  const timed = { ...schedule, time };
  const days = rule ? occurrenceDates(rule, startDate, from > startDate ? from : startDate, to) : from <= startDate && startDate <= to ? [startDate] : [];
  // Changed alone onto one of these days, from a day of its rule elsewhere.
  const movedIn = exceptionsOfKind(rule, 'CANCELLED', 'MOVED').filter((change) => change.startDate && change.startDate >= from && change.startDate <= to && !days.includes(change.date) && isScheduleDay(rule, startDate, change.date));
  return [...days, ...movedIn.map((change) => change.date)]
    .map((date) => alarmOccurrenceOn(timed, rule, date))
    .filter((occurrence) => {
      const day = dayIn(occurrence.at, PARIS_ZONE);
      return day >= from && day <= to;
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/**
 * Last occurrence of a schedule at or before a moment, looking back a limited number of days, in Paris time: the open
 * app and the server ringing outside it find the same instant and key (every hour of Ordo is a Paris
 * hour). A cancelled occurrence does not ring; one changed alone rings at its new day and time.
 * @param {AlarmSchedule} schedule Schedule.
 * @param {Date} moment Moment.
 * @param {number} [lookBackDays] Days to look back. Optional. Default = 2.
 * @returns {Date | null} Occurrence, or null.
 */
export function previousOccurrence(schedule: AlarmSchedule, moment: Date, lookBackDays = 2): Date | null {
  const today = dayIn(moment, PARIS_ZONE);
  const rings = alarmOccurrencesBetween(schedule, addDays(today, -lookBackDays), today).filter((occurrence) => !occurrence.cancelled && occurrence.at <= moment);
  return rings.at(-1)?.at ?? null;
}

/**
 * Next occurrence of a schedule ringing after a moment, within about two years, in Paris time (as
 * `previousOccurrence`): cancelled ones skipped (or taken, `withCancelled`: the next one shown), those changed alone
 * at their new day and time.
 * @param {AlarmSchedule} schedule Schedule.
 * @param {Date} moment Moment.
 * @param {boolean} [withCancelled] A cancelled one taken too. Optional. Default = false.
 * @returns {AlarmOccurrence | null} Occurrence, or null when the schedule is over.
 */
export function nextAlarmOccurrence(schedule: AlarmSchedule, moment: Date, withCancelled = false): AlarmOccurrence | null {
  const { startDate } = schedule;
  if (!startDate || !schedule.time) return null;
  const today = dayIn(moment, PARIS_ZONE);
  const first = startDate > today ? startDate : today;
  const rule = alarmRule(schedule);
  // Last day it may ring: the end of its rule (its last occurrence when counted), its first day without one, or the
  // last day an occurrence was moved to.
  const end = rule ? (rule.until ?? (rule.count !== null ? (lastCountedOccurrence(rule, startDate) ?? startDate) : null)) : startDate;
  const lastMoved = exceptionsOfKind(rule, 'CANCELLED', 'MOVED').reduce((last, change) => (change.startDate && change.startDate > last ? change.startDate : last), '');
  // Week by week, up to about two years ahead.
  for (let offset = 0; offset < 800; offset += 7) {
    const from = addDays(first, offset);
    const to = addDays(from, 6);
    const found = alarmOccurrencesBetween(schedule, from, to).find((occurrence) => (withCancelled || !occurrence.cancelled) && occurrence.at > moment);
    if (found) return found;
    if (end && to >= end && to >= lastMoved) return null;
  }
  return null;
}

/**
 * Next occurrence of a schedule after a moment (`nextAlarmOccurrence`): when it rings.
 * @param {AlarmSchedule} schedule Schedule.
 * @param {Date} moment Moment.
 * @returns {Date | null} Occurrence, or null when the schedule is over.
 */
export const nextOccurrence = (schedule: AlarmSchedule, moment: Date): Date | null => nextAlarmOccurrence(schedule, moment)?.at ?? null;
