import type { ExceptionEntry } from '../../../components/recurrence/ExceptionsList';
import { ON_ERROR } from '../../../lib/notify';
import { useRoutineMutations, useRoutinesData, type Routine } from '../api';
import { openRoutineForm } from '../lib/open-routine-form';
import { bindsHeirs } from '@ordo/shared';
import { inheritedExceptionLine, parentExceptionAction } from '../../../components/recurrence/exceptions';
import { inheritedRoutineExceptionsOf, isInheritedException, movesOf, routineMoveLine } from '../lib/routine-format';

/** Moves restored in a draft (the repetition modal): applied with it, dropped with it. */
export interface DraftRestoredMoves {
  /** Days of the rule of the moves restored. */
  restored: readonly string[];
  /** Restores one in the draft. */
  onRestore: (from: string) => void;
}

/**
 * Link of a sub-routine to its parent, on an exception of its parent it follows and never changes: « Modifier dans la
 * routine parente » opening the parent's panel; none for a routine without a parent loaded.
 * @param {Pick<Routine, 'parentId'> | undefined} routine Routine.
 * @returns {{ label: string, onOpen: () => void } | undefined} Link.
 */
export function useParentRoutineLink(routine: Pick<Routine, 'parentId'> | undefined): { label: string; onOpen: () => void } | undefined {
  const { data } = useRoutinesData();
  const parent = routine?.parentId ? data?.routines.find((item) => item.id === routine.parentId) : undefined;
  return parent && { label: parentExceptionAction('routine'), onOpen: () => openRoutineForm({ routine: parent }) };
}

/**
 * Exceptions of a routine that are moves (occurrences cancelled, moved or with other times, those it goes by), each
 * of its own removed by « Rétablir » (`removeMove`: the occurrence goes back to its own day and times): at once, or in
 * a draft (`draft`: hidden there, removed with the save of the repetition, all or nothing: `restoredMoves` of `update`
 * / `patch`). Those it takes from its parent are shown read only, « (exception héritée) », with « Modifier dans la
 * routine parente » on those that bind it (`bindsHeirs`).
 * @param {Routine | undefined} routine Routine (none: a new one, without any).
 * @param {DraftRestoredMoves} [draft] Restored in a draft. Optional. Default = at once.
 * @returns {ExceptionEntry[]} Exceptions.
 */
export function useRoutineMoveEntries(routine: Routine | undefined, draft?: DraftRestoredMoves): ExceptionEntry[] {
  const { removeMove } = useRoutineMutations();
  const parent = useParentRoutineLink(routine);
  if (!routine) return [];
  const inherited = inheritedRoutineExceptionsOf(routine);
  return movesOf(routine)
    .filter((move) => !draft?.restored.includes(move.date))
    .map((move) =>
      isInheritedException(inherited, move)
        ? { ...inheritedExceptionLine(routineMoveLine(move)), ...(bindsHeirs(move) && parent && { parent }) }
        : {
            ...routineMoveLine(move),
            restoring: removeMove.isPending && removeMove.variables?.from === move.date,
            onRestore: () => (draft ? draft.onRestore(move.date) : removeMove.mutate({ id: routine.id, from: move.date }, ON_ERROR)),
          },
    );
}
