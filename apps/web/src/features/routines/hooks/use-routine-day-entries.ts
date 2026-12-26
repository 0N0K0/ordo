import { itemWindowsOn, readSlotCondition, routineDayEntries, type RoutineDayEntry } from '@ordo/shared';
import { useMemo } from 'react';
import { useToday } from '../../../hooks/use-now';
import { parisDay } from '../../../lib/dates';
import { useSlotRules } from '../../calendar/hooks/use-slot-rules';
import { useRoutineOccurrences, useRoutinesData, type Routine, type RoutineOccurrence } from '../api';

/** Times of the day of the routines on a day, as « Ma journée » lists them. */
export interface RoutineDayEntries {
  /** Times of the day (`routineDayEntries`), cancelled occurrences included. */
  entries: RoutineDayEntry<Routine, RoutineOccurrence>[];
  loading: boolean;
  /** The occurrences could not be read (the times of the day are then unknown, not none). */
  failed: boolean;
}

/**
 * Times of the day of the routines on a day, the very ones « Ma journée » lists (`routineDayEntries`: each one done
 * that day, each one not done yet open that day and allowed by its condition that day, today the late ones within the
 * hours allowed today; neither archived routines nor parent routines, seen through their sub-routines), its filters
 * aside.
 * @param {string} day Day (YYYY-MM-DD).
 * @param {Date} [now] Now: the late routines are those late at this instant, today its day. Optional. Default = now, at each read.
 * @param {boolean} [enabled] Read. Optional. Default = true.
 * @returns {RoutineDayEntries} Times of the day.
 */
export function useRoutineDayEntries(day: string, now?: Date, enabled = true): RoutineDayEntries {
  const { data: routinesData } = useRoutinesData();
  const { data: occurrences, isPending, isError } = useRoutineOccurrences({ from: day, to: day, dayList: true }, enabled);
  const { slotsOn } = useSlotRules();
  const clockToday = useToday();
  // Today read from the instant given, as its late routines: never another day for a moment at midnight.
  const today = now ? parisDay(now) : clockToday;
  return useMemo(
    () => ({
      entries: routineDayEntries(routinesData?.routines ?? [], occurrences ?? [], day, {
        today,
        now,
        allowedToday: (routine) => itemWindowsOn(readSlotCondition(routine.slotCondition), slotsOn, today),
      }),
      loading: isPending || !routinesData,
      failed: isError,
    }),
    [routinesData, occurrences, day, today, now, slotsOn, isPending, isError],
  );
}
