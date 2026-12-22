import { useMemo } from 'react';
import { useRoutineDayEntries } from './use-routine-day-entries';

/** Times of the day of the routines on a day: how many it shows, how many are done that day. */
export interface RoutineDayCount {
  /** Times of the day shown that day (cancelled ones aside). */
  shown: number;
  /** Those done that day. */
  done: number;
  loading: boolean;
}

/**
 * Times of the day of the routines on a day (the badge of the menu), the very ones « Ma journée » lists
 * (`useRoutineDayEntries`), cancelled occurrences not counted; and how many are done.
 * @param {string} day Day (YYYY-MM-DD).
 * @returns {RoutineDayCount} Counts.
 */
export function useRoutineDayCount(day: string): RoutineDayCount {
  const { entries, loading } = useRoutineDayEntries(day);
  return useMemo(() => {
    const slots = entries.filter((entry) => !entry.occurrence.cancelled);
    return { shown: slots.length, done: slots.filter((entry) => entry.slot.doneAt).length, loading };
  }, [entries, loading]);
}
