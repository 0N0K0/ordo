import { useCachedItem } from '../../../api/mutation';
import { routinesKey, useRoutinesData, type RoutineOccurrence } from '../../routines/api';
import { followedOccurrence, type FollowedOccurrence } from '../lib/followed-occurrence';
import type { RoutineOccurrenceRef } from './calendar-edits';

/**
 * An occurrence of a routine opened from the calendar, as the cache holds it now (moved or changed elsewhere, ticked):
 * the occurrence of its day in the rule, wherever it is now, or, once a save from its panel moved it, the one it went
 * to (`followedOccurrence`); its time of the day, and its routine (archived elsewhere while open, the opened copy
 * would stay editable).
 * @param {RoutineOccurrenceRef} occurrence Occurrence opened.
 * @param {string | null} movedFrom Day of the rule it was moved from, if any.
 * @param {FollowedOccurrence | null} [followed] Where the last save from its panel left it. Optional. Default = none.
 * @returns {object} `current` (the occurrence of the cache), `currentSlot` (its time of the day), `date` and `slot` (the day that identifies it and its rank, from the same source: a tick while the cache does not hold it goes there), `cachedRoutine` (its routine) and `routines` (the routines of the cache).
 */
export function useCachedOccurrence(occurrence: RoutineOccurrenceRef, movedFrom: string | null, followed: FollowedOccurrence | null = null) {
  const { matches, date, slot } = followedOccurrence({ routineId: occurrence.routine.id, date: occurrence.date, slot: occurrence.slot.index }, movedFrom, followed);
  const current = useCachedItem([...routinesKey, 'occurrences'], (items: RoutineOccurrence[]) => items, matches);
  const currentSlot = current?.slots.find((item) => item.index === slot);
  const { data: routines } = useRoutinesData();
  const cachedRoutine = routines?.routines.find((routine) => routine.id === occurrence.routine.id);
  return { current, currentSlot, date, slot, cachedRoutine, routines };
}
