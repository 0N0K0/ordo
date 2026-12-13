import { possibleSlots } from '@ordo/shared';
import type { Routine } from '../api';

/** Time of the day of the current occurrence of a routine, as the API gives it. */
type RoutineSlotState = Routine['slots'][number];

/** One done state button of the current occurrence of a routine. */
export interface RoutineTickButtonChoice {
  /** Rank of the moment it ticks (the number of its tick). */
  index: number;
  /** Its own state: the moment ticked. */
  done: boolean;
  /** When it was done (ISO); null: not done. */
  doneAt: string | null;
  /** Not needed for the occurrence to be done (shown dashed). */
  optional: boolean;
  /** Its moment; null: none given (the routine not started yet, or an occurrence without moments). */
  slot: RoutineSlotState | null;
}

/**
 * Done state buttons of the current occurrence of a routine: one per moment possible in it (`possibleSlots`), each at
 * its rank with its own state (morning and evening on Monday, noon on Saturday: one button on Saturday, ticking rank 2;
 * an optional moment left alone stays optional and to do until ticked). None when the occurrence has moments but none
 * is possible in it (its condition leaves them no window): nothing to tick. Not started yet (no current occurrence) or
 * without moments: one button at rank 0, with the state of the routine.
 * @param {Pick<Routine, 'slots' | 'currentDate' | 'done'>} routine Routine (its current occurrence, its moments, its state).
 * @returns {RoutineTickButtonChoice[]} Buttons, in order.
 */
export function routineTickButtons(routine: Pick<Routine, 'slots' | 'currentDate' | 'done'>): RoutineTickButtonChoice[] {
  const started = routine.currentDate !== null;
  if (!started || !routine.slots.length) return [{ index: 0, done: started && routine.done, doneAt: null, optional: false, slot: null }];
  return possibleSlots(routine.slots).map((slot) => ({ index: slot.index, done: slot.done, doneAt: slot.doneAt ?? null, optional: slot.optional, slot }));
}
