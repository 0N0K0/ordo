import { routineGroupStatesOn, type RoutineGroupState } from '@ordo/shared';
import { useMemo } from 'react';
import { useRoutineOccurrences, useRoutinesData } from '../api';
import { useNow } from '../../../hooks/use-now';

/**
 * State on a day of each parent routine (a group) present that day, read from its sub-routines that count that day
 * (`routineGroupStatesOn`, now): the routines table shows today's.
 * @param {string} day Day (YYYY-MM-DD).
 * @returns {Map<string, RoutineGroupState>} States, by routine id (none while loading).
 */
export function useRoutineGroupStates(day: string): Map<string, RoutineGroupState> {
  const { data } = useRoutinesData();
  const { data: occurrences } = useRoutineOccurrences({ from: day, to: day, doneInPeriod: true });
  // Read again every minute: the end of a night no longer counts once its window has ended.
  const now = useNow(true, 60_000);
  return useMemo(() => routineGroupStatesOn(data?.routines ?? [], occurrences ?? [], day, new Date(now)), [data, occurrences, day, now]);
}
