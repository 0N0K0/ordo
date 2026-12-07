import { spanText, scheduleCaseLimitError, DEFAULT_RECURRENCE, lastsWeeksOrMonths, rangeShownDays, rangeDayLabel, rangeDaysKind, withRuleValues, type Recurrence, type ScheduleCase, type ScheduleException, type ScheduleTimes } from '@ordo/shared';
import { exceptionInWords, ruleChangeDetails, type ExceptionLine } from '../../../components/recurrence/exceptions';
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
 * Name of the créneaux and the éphémérides together (their table, their display in the calendar): « Créneaux de travail
 * et éphémérides », « Créneaux et éphémérides » in a personal workspace.
 * @param {boolean} perso Personal workspace.
 * @returns {string} Name.
 */
export const schedulesAndEphemeridesTitle = (perso: boolean): string => `${schedulesTitle(perso)} et ${EPHEMERIDES_TITLE.toLowerCase()}`;

/**
 * Warning of something placed during slots « Indisponible »: « Pendant « Sommeil » (indisponible). »; null when none.
 * @param {readonly string[]} names Names of the schedules « Indisponible » met (`SlotRules.unavailable`).
 * @returns {string | null} Warning.
 */
export const unavailableWarning = (names: readonly string[]): string | null =>
  names.length ? `Pendant ${names.map((name) => `« ${name} »`).join(', ')} (${plural(names.length, 'indisponible')}).` : null;

/**
 * Hours of a case in words: "journée entière", "09:00–12:30, 14:00–18:00", "22:00–06:00 le lendemain"; those choosing
 * their days with them, as the editor shows them (`rangeShownDays`; hours none of whose days fall left out): "lun., mar. :
 * 09:00–17:00 ; ven. : 09:00–12:00".
 * @param {ScheduleTimes} times Hours.
 * @param {Recurrence | null} [rule] Rule of the case (how the days of its hours are read). Optional. Default = none.
 * @returns {string} Text.
 */
export const describeScheduleTimes = (times: ScheduleTimes, rule: Recurrence | null = null) => {
  if (times.allDay) return 'journée entière';
  const kind = rangeDaysKind(rule);
  // The days shown by the editor (`rangeShownDays`); hours none of whose days fall are not told.
  // eslint-disable-next-line no-restricted-syntax -- their words, with the day of their end.
  const parts = times.ranges.flatMap((range) => {
    const days = rangeShownDays(range, rule);
    return days?.length === 0 ? [] : [{ days, span: spanText(range.start, range.end, range.days ?? 0) }];
  });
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
 * Exception of a schedule in words, the same in its summary, its list, the table and the warnings (`exceptionInWords`):
 * « Vacances du 1 au 10 août 2026 : supprimées », « Le 8 nov. 2026 : supprimée », « Le 8 nov. 2026 : modifiée (autres
 * horaires) », « Formation du 3 au 5 nov. 2026 : modifiées (autres horaires) ».
 * @param {ScheduleException} exception Exception.
 * @returns {string} Text.
 */
export const scheduleExceptionText = (exception: ScheduleException): string =>
  // « Modifiée »: moved to another day (`ruleChangeDetails`), or other hours.
  exceptionInWords(exception, exception.kind !== 'MOVED' ? [] : exception.startDate ? ruleChangeDetails({ date: exception.date, kind: 'MOVED', startDate: exception.startDate }) : ['autres horaires']);

/**
 * Exceptions kept next to some cases (a schedule, the « Horaires » of a task) in words, in the summary under them:
 * each day or period « supprimée » or « modifiée » (`scheduleExceptionText`).
 * @param {readonly ScheduleException[]} exceptions Exceptions.
 * @returns {ExceptionLine[]} Lines.
 */
export const scheduleExceptionLines = (exceptions: readonly ScheduleException[]): ExceptionLine[] =>
  exceptions.map((exception, index) => ({ key: `exception-${index}`, day: exception.date, text: scheduleExceptionText(exception) }));

/**
 * Whether cases can be applied: the rules their durations allow (`casesKeepLimits`), and the whole day when one lasts
 * weeks or months.
 * @param {readonly ScheduleCase[]} cases Cases.
 * @returns {boolean} Applicable.
 */
export const scheduleCasesApplicable = (cases: readonly ScheduleCase[]): boolean =>
  cases.every((item) => !scheduleCaseLimitError(item) && (item.times.allDay || !lastsWeeksOrMonths(item.rule?.duration)));

/**
 * Words of the deletion of schedules: those of their nature, « élément(s) » when they mix créneaux and éphémérides; the
 * risks say that the créneaux of a professional workspace leave the planned time.
 * @param {readonly { ephemeris?: boolean }[]} schedules Schedules (their nature).
 * @param {boolean} perso Personal workspace (no planned time).
 * @returns {{ noun: string, many: string, the: string, risks: (subject: string, one: boolean) => string }} Words.
 */
export function scheduleDeleteWords(schedules: readonly { ephemeris?: boolean }[], perso: boolean) {
  const natures = new Set(schedules.map((schedule) => schedule.ephemeris ?? false));
  const mixed = natures.size > 1;
  const ephemeris = !mixed && natures.has(true);
  /**
   * What the deletion takes from the planned time.
   * @param {boolean} one A single schedule.
   * @returns {string} End of the first sentence.
   */
  const planned = (one: boolean) => {
    if (perso || !natures.has(false)) return '';
    return mixed ? ' : les créneaux ne compteront plus dans le temps prévu' : ` : ${one ? 'il ne comptera' : 'ils ne compteront'} plus dans le temps prévu`;
  };
  return {
    noun: mixed ? 'élément' : ephemeris ? 'éphéméride' : 'créneau',
    many: mixed ? 'éléments' : ephemeris ? 'éphémérides' : 'créneaux',
    the: mixed ? 'l’élément' : ephemeris ? 'l’éphéméride' : 'le créneau',
    risks: (subject: string, one: boolean) =>
      `${subject} et ${one ? 'ses' : 'leurs'} exceptions seront supprimés définitivement${planned(one)}. Les autres espaces abonnés ne ${one ? 'le' : 'les'} verront plus. Les évènements ne sont pas touchés.`,
  };
}
