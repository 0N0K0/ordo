import { scheduleExceptionEnd, withScheduleDay, withSkippedOccurrences, type ScheduleException, type ScheduleHours } from '@ordo/shared';
import { casesDayAdding } from '../../../components/recurrence/exceptions';
import type { ExceptionsAdd } from '../../../components/recurrence/ExceptionsList';

/**
 * Adding an occurrence « supprimée » to cases with their exceptions (a schedule, the « Horaires » of a task) in
 * `ExceptionsList`: a day of one of the cases (`casesDayAdding`: each counted from its « Début », else from `start`)
 * that no exception covers (its own cases hold there), for every case that falls there, written as the calendar writes
 * it (`withScheduleDay`).
 * @param {ScheduleHours} hours Cases and exceptions.
 * @param {string} start First day their rhythm counts from without a « Début ».
 * @param {(exceptions: ScheduleException[], added: ScheduleException) => void} onChange Exceptions with the day « supprimée », and the one added.
 * @param {string} [minDate] First day offered. Optional. Default = `start`.
 * @returns {ExceptionsAdd} Adding.
 */
export function hoursDayAdding(hours: ScheduleHours, start: string, onChange: (exceptions: ScheduleException[], added: ScheduleException) => void, minDate = start): ExceptionsAdd {
  // Their days as the exceptions count them: the days « supprimée » take no place in a number of times.
  const ofCases = casesDayAdding(hours.cases.map((item) => withSkippedOccurrences(item, hours.exceptions)), start, () => undefined, minDate);
  return {
    ...ofCases,
    isDay: (day) => ofCases.isDay(day) && !hours.exceptions.some((exception) => exception.date <= day && day <= scheduleExceptionEnd(exception)),
    onAdd: (day) => {
      const exceptions = withScheduleDay(hours.exceptions, day);
      onChange(exceptions, exceptions.find((exception) => exception.date === day && !exception.to)!);
    },
  };
}
