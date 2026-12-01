import { eventRowKind } from '@ordo/shared';
import { exceptionInWords, type ExceptionLine } from '../../../components/recurrence/exceptions';
import * as fmt from '../../../lib/format';
import type { EventException } from '../api';

/**
 * What an occurrence of a series cancelled or changed alone changes, in the words of every exceptions summary:
 * « reportée au ven. 6 nov. », else « déplacée au ven. 6 nov. », « autres horaires » (another label, place…: « modifiée »
 * alone).
 * @param {EventException} exception Exception.
 * @returns {string[]} Changes.
 */
export function eventExceptionDetails(exception: EventException): string[] {
  if (exception.cancelled) return [];
  if (exception.postponedTo) return [`reportée au ${fmt.weekday(exception.postponedTo)}`];
  return [
    ...(exception.startDate !== exception.date && !exception.to ? [`déplacée au ${fmt.weekday(exception.startDate)}`] : []),
    ...(exception.otherHours ? ['autres horaires'] : []),
  ];
}

/**
 * Occurrences of a series deleted, cancelled or changed alone (a day or a period), as exception lines
 * (`exceptionInWords`).
 * @param {readonly EventException[]} exceptions Exceptions.
 * @returns {ExceptionLine[]} Lines.
 */
export const eventExceptionLines = (exceptions: readonly EventException[]): ExceptionLine[] =>
  exceptions.map((exception) => ({
    key: `event-${exception.date}`,
    day: exception.date,
    to: exception.to,
    text: exceptionInWords({ date: exception.date, to: exception.to, kind: eventRowKind(exception), reason: exception.reason }, eventExceptionDetails(exception)),
  }));
