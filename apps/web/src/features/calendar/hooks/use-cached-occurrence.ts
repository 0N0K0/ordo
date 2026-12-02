import { useCachedItem } from '../../../lib/mutation';
import { routinesKey, useRoutinesData, type RoutineOccurrence } from '../../routines/api';
import type { RoutineOccurrenceRef } from './calendar-edits';

/**
 * An occurrence of a routine opened from the calendar, as the cache holds it now (moved or changed elsewhere, ticked):
 * the occurrence of its day in the rule, wherever it is now, its time of the day, and its routine (archived elsewhere
 * while open, the opened copy would stay editable).
 * @param {RoutineOccurrenceRef} occurrence Occurrence opened.
 * @param {string | null} movedFrom Day of the rule it was moved from, if any.
 * @returns {object} `current` (the occurrence of the cache), `currentSlot` (its time of the day), `cachedRoutine` (its routine) and `routines` (the routines of the cache).
 */
export function useCachedOccurrence(occurrence: RoutineOccurrenceRef, movedFrom: string | null) {
  // Its day in the rule: the occurrence of the cache is the one of that day, wherever it is now.
  const ruleDay = movedFrom ?? occurrence.date;
  const current = useCachedItem(
    [...routinesKey, 'occurrences'],
    (items: RoutineOccurrence[]) => items,
    (item: RoutineOccurrence) => item.routineId === occurrence.routine.id && (item.movedFrom || item.date) === ruleDay,
  );
  const currentSlot = current?.slots.find((slot) => slot.index === occurrence.slot.index);
  const { data: routines } = useRoutinesData();
  const cachedRoutine = routines?.routines.find((routine) => routine.id === occurrence.routine.id);
  return { current, currentSlot, cachedRoutine, routines };
}
