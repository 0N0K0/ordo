import { z } from 'zod';
import { timeToMinutes, minutesToTime } from './times';
import { addDays, weekdayOfDate } from './days';
import { WEEKDAY_SHORT_LABELS } from './weeks';

/** Minutes in a day. */
export const DAY_MINUTES = 1440;

/**
 * A duration in minutes, from 1 minute to 24 hours: a dead time, a saved timer, the « Durée » of a task or of a moment
 * of a routine (the time it takes to do it).
 */
export const durationMinutesSchema = z
  .number({ error: 'Durée attendue.' })
  .int()
  .min(1, 'Au moins 1 minute.')
  .max(DAY_MINUTES, '24 heures maximum.');

/** End of a time slot: its time of the day and the days after its start day (0: the same day). */
export interface TimeSlotEnd {
  time: string;
  days: number;
}

/**
 * End of a time slot from its start and its duration, with no 24 h limit: « 22:00 » for 3 h ends « 01:00 » the next
 * day.
 * @param {string} start Start, HH:MM.
 * @param {number} minutes Duration in minutes (0 or more).
 * @returns {TimeSlotEnd} End.
 */
export function timeSlotEnd(start: string, minutes: number): TimeSlotEnd {
  const total = timeToMinutes(start) + Math.max(0, minutes);
  return { time: minutesToTime(total % DAY_MINUTES), days: Math.floor(total / DAY_MINUTES) };
}

/**
 * Duration of a time slot from its start and its end: an end before the start on the same day moves to the next day
 * (« 22:00 » to « 01:00 » lasts 3 h); an end equal to it stays (a zero duration, refused everywhere: its error shows).
 * @param {string} start Start, HH:MM.
 * @param {TimeSlotEnd} end End.
 * @returns {{ minutes: number, days: number }} Duration in minutes, and the days of its end once moved.
 */
export function timeSlotDuration(start: string, end: TimeSlotEnd): { minutes: number; days: number } {
  const from = timeToMinutes(start);
  const to = timeToMinutes(end.time);
  const days = end.days === 0 && to < from ? 1 : end.days;
  return { minutes: days * DAY_MINUTES + to - from, days };
}

/**
 * Duration in days, hours and minutes.
 * @param {number} minutes Duration in minutes.
 * @returns {{ days: number, hours: number, minutes: number }} Parts.
 */
export function durationParts(minutes: number): { days: number; hours: number; minutes: number } {
  const total = Math.max(0, Math.round(minutes));
  return { days: Math.floor(total / DAY_MINUTES), hours: Math.floor((total % DAY_MINUTES) / 60), minutes: total % 60 };
}

/**
 * Day of the end of a time slot in words: « le jour même », « le lendemain », « J+2 »…
 * @param {number} days Days after its start day.
 * @returns {string} Text.
 */
export function endDayText(days: number): string {
  if (days <= 0) return 'le jour même';
  if (days === 1) return 'le lendemain';
  return `J+${days}`;
}

/**
 * Hours of a time slot in words, with the day of its end: « 07:30–08:00 », a night « 22:00–06:00 le lendemain », over
 * more days « 22:00 → jeu. 00:00 » (its end weekday, from its start day), or « 22:00–00:00 J+2 » without that day.
 * @param {string} start Start, HH:MM.
 * @param {string} end End time, HH:MM.
 * @param {number} days Days after its start day its end falls on.
 * @param {string | null} [startDay] Day it starts on (YYYY-MM-DD), to name the weekday of its end. Optional.
 * @returns {string} Text.
 */
export function spanText(start: string, end: string, days: number, startDay?: string | null): string {
  if (days <= 0) return `${start}–${end}`;
  if (days > 1 && startDay) return `${start} → ${WEEKDAY_SHORT_LABELS[weekdayOfDate(addDays(startDay, days)) - 1]} ${end}`;
  return `${start}–${end} ${endDayText(days)}`;
}
