import { spanText, scheduleCaseLimitError, DEFAULT_RECURRENCE, lastsWeeksOrMonths, rangeChosenDays, rangeDayLabel, rangeDaysKind, withRuleValues, type Recurrence, type ScheduleCase, type ScheduleException, type ScheduleTimes } from '@ordo/shared';
import { describeCase } from '../../../components/recurrence/describe-recurrence';
import * as fmt from '../../../lib/format';
import { plural } from '../../../lib/text';

/**
 * Name of the work schedules, everywhere: « Créneaux de travail » in a pro workspace, « Créneaux » in a personal one.
 * @param {boolean} perso A personal workspace.
 * @returns {string} Name.
 */
// eslint-disable-next-line no-restricted-syntax -- the brick the rule points to.
export const schedulesTitle = (perso: boolean): string => (perso ? 'Créneaux' : 'Créneaux de travail');

/** Title of the éphémérides (holidays, birthdays…), apart from the créneaux. */
export const EPHEMERIDES_TITLE = 'Éphémérides';

/**
 * Warning of something placed during slots « Indisponible »: « Pendant « Sommeil » (indisponible). »; null when none.
 * @param {readonly string[]} names Names of the schedules « Indisponible » met (`SlotRules.unavailable`).
 * @returns {string | null} Warning.
 */
export const unavailableWarning = (names: readonly string[]): string | null =>
  names.length ? `Pendant ${names.map((name) => `« ${name} »`).join(', ')} (${plural(names.length, 'indisponible')}).` : null;

/**
 * Hours of a case in words: "journée entière", "09:00–12:30, 14:00–18:00", "22:00–06:00 le lendemain"; those choosing
 * their days with them: "lun., mar. : 09:00–17:00 ; ven. : 09:00–12:00".
 * @param {ScheduleTimes} times Hours.
 * @param {Recurrence | null} [rule] Rule of the case (how the days of its hours are read). Optional. Default = none.
 * @returns {string} Text.
 */
export const describeScheduleTimes = (times: ScheduleTimes, rule: Recurrence | null = null) => {
  if (times.allDay) return 'journée entière';
  const kind = rangeDaysKind(rule);
  // eslint-disable-next-line no-restricted-syntax -- their words, with the day of their end.
  const parts = times.ranges.map((range) => ({ days: rangeChosenDays(range, rule), span: spanText(range.start, range.end, range.days ?? 0) }));
  return parts.map(({ days, span }) => (days ? `${days.map((day) => rangeDayLabel(kind, day)).join(', ')} : ${span}` : span)).join(parts.some((part) => part.days) ? ' ; ' : ', ');
};

/** New hours: 9:00–17:00. */
export const defaultScheduleTimes = (): ScheduleTimes => ({ allDay: false, ranges: [{ start: '09:00', end: '17:00' }] });

/**
 * New case: weekdays Monday to Friday, 9:00–17:00.
 * @param {string} start First day of its period.
 * @returns {ScheduleCase} Case.
 */
export function newScheduleCase(start: string): ScheduleCase {
  return { start: null, rule: withRuleValues({ ...DEFAULT_RECURRENCE, weekdays: [1, 2, 3, 4, 5] }, start), times: defaultScheduleTimes() };
}

/**
 * Days and hours of a case in words: "Toutes les semaines du lundi au vendredi · 09:00–12:30, 14:00–18:00".
 * @param {ScheduleCase} item Case.
 * @param {string} start First day of its period.
 * @returns {string} Text.
 */
export const describeScheduleCase = (item: ScheduleCase, start: string) =>
  fmt.capitalize(describeCase(item, start, { times: { describe: describeScheduleTimes, empty: defaultScheduleTimes, render: () => null } }));

/**
 * Period of an exception in words.
 * @param {ScheduleException} exception Exception.
 * @returns {string} "le 12 nov. 2026" or "du 1 août 2026 au 15 août 2026".
 */
export const exceptionPeriod = (exception: ScheduleException) => (exception.from === exception.to ? `le ${fmt.day(exception.from)}` : `du ${fmt.day(exception.from)} au ${fmt.day(exception.to)}`);

/**
 * Whether cases can be applied: the rules their durations allow (`casesKeepLimits`), and the whole day when one lasts
 * weeks or months.
 * @param {readonly ScheduleCase[]} cases Cases.
 * @returns {boolean} Applicable.
 */
export const scheduleCasesApplicable = (cases: readonly ScheduleCase[]): boolean =>
  cases.every((item) => !scheduleCaseLimitError(item) && (item.times.allDay || !lastsWeeksOrMonths(item.rule?.duration)));
