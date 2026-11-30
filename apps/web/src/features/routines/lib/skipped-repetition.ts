import { anyOccurrenceAfter, anyOccurrenceBefore, storedRepetition, withExceptions, type RoutineCase } from '@ordo/shared';
import type { Routine, RoutinePatchValues } from '../api';
import { deletedOf, routineExceptionsOf } from './routine-format';

/**
 * Exceptions of a routine with an occurrence « supprimée » more (« Supprimer » « Cette occurrence »), on the day of its
 * rule (with cases: for every case that falls there): its occurrences « supprimées » as sent (`moves`, in the common
 * shape), those it goes by included (they become its own, as any exception written on it); its other exceptions stay.
 * @param {Routine} routine Routine.
 * @param {string} day Day of the rule of the occurrence.
 * @returns {RoutinePatchValues} Change to save (`patch`).
 */
export function skippedRepetition(routine: Routine, day: string): RoutinePatchValues {
  return { moves: [...deletedOf(routine).filter((exception) => exception.to || exception.date !== day), { date: day, kind: 'NONE', times: null }] };
}

/**
 * Whether « Celle-ci et les suivantes » is offered for an occurrence of a routine: its rule, or one of its cases, read
 * with its exceptions (`storedRepetition`), has an occurrence before it, and one an occurrence after it (never on its
 * first nor its last one).
 * @param {Routine} routine Routine (its repetition as it goes: `effective`).
 * @param {string} day Day of the rule of the occurrence.
 * @returns {boolean} Offered.
 */
export function routineFollowingOffered(routine: Routine, day: string): boolean {
  const { effective } = routine;
  const startDate = effective.startDate ?? routine.startDate;
  const exceptions = routineExceptionsOf(routine);
  const cases = (effective.cases as RoutineCase[] | null) ?? [];
  const rules = cases.length
    ? cases.map((item) => ({ rule: withExceptions(item.recurrence, exceptions), start: item.from ?? startDate }))
    : [{ rule: storedRepetition(effective.recurrence, exceptions), start: startDate }];
  // Its occurrences are shown from its first time on, whatever day a case counts from.
  return anyOccurrenceBefore(rules, day, startDate) && anyOccurrenceAfter(rules, day);
}
