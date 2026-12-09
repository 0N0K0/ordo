import type { RoutineOccurrence } from '../../routines/api';

/** Occurrence of a time of the day as a save from its panel left it: the day that identifies it, its rank there. */
export interface FollowedOccurrence {
  date: string;
  slot: number;
}

/**
 * Which occurrence of the cache a panel opened from the calendar shows, and its time of the day: before any save, the
 * occurrence of its day in the rule (wherever it is now, moved elsewhere too) and the time of the day opened; once a
 * save moved it (`followed`, as the API gives it back), the occurrence identified by its new day and its rank there.
 * Never the day it came from once moved: another case still due there would show another moment at that rank.
 * @param {{ routineId: string, date: string, slot: number }} opened Occurrence opened: its routine, the day that identifies it, its rank.
 * @param {string | null} movedFrom Day of the rule it was moved from when opened, if any.
 * @param {FollowedOccurrence | null} followed Where the last save left it; null: none yet.
 * @returns {{ matches: (item: RoutineOccurrence) => boolean, date: string, slot: number }} Occurrence of the cache it is, the day that identifies it (where a tick goes while the cache does not hold it), and its rank: both from the same source.
 */
export function followedOccurrence(
  opened: { routineId: string; date: string; slot: number },
  movedFrom: string | null,
  followed: FollowedOccurrence | null,
): { matches: (item: Pick<RoutineOccurrence, 'routineId' | 'date' | 'movedFrom'>) => boolean; date: string; slot: number } {
  if (followed) return { matches: (item) => item.routineId === opened.routineId && item.date === followed.date, date: followed.date, slot: followed.slot };
  // Its day in the rule: the occurrence of the cache is the one of that day, wherever it is now.
  const ruleDay = movedFrom ?? opened.date;
  return { matches: (item) => item.routineId === opened.routineId && (item.movedFrom || item.date) === ruleDay, date: opened.date, slot: opened.slot };
}
