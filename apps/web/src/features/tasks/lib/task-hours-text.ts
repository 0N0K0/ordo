import type { ScheduleHours } from '@ordo/shared';
import { describeScheduleCase } from '../../calendar/lib/schedule-text';

/**
 * « Horaires » of a task in words, a line per case (« Toutes les semaines du lundi au vendredi · 09:00–12:00,
 * 14:00–17:00 »; their exceptions are summed up apart); none: no line.
 * @param {ScheduleHours} hours Hours.
 * @param {string} start Day their rules are told from (YYYY-MM-DD).
 * @returns {string[]} Lines.
 */
export const taskHoursLines = (hours: ScheduleHours, start: string): string[] => hours.cases.map((item) => describeScheduleCase(item, start));

/**
 * « Horaires » of a task as one short text (its cases separated by « ; »), as its column filters, sorts and exports
 * them (its cell shows a case a line); none: empty.
 * @param {ScheduleHours} hours Hours.
 * @param {string} start Day their rules are told from (YYYY-MM-DD).
 * @returns {string} Text.
 */
export const taskHoursText = (hours: ScheduleHours, start: string): string => taskHoursLines(hours, start).join(' ; ');
