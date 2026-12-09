import type { ExceptionEntry } from '../../../components/recurrence/ExceptionsList';
import { ON_ERROR } from '../../../components/feedback/notify';
import { useRoutineMutations, useRoutinesData, type Routine } from '../api';
import { openRoutineForm } from '../components/open-routine-form';
import { bindsHeirs, exceptionKey, writtenFromList } from '@ordo/shared';
import { inheritedExceptionLine, parentExceptionAction } from '../../../components/recurrence/exceptions';
import { inheritedRoutineExceptionsOf, isInheritedException, occurrenceChangesOf, routineMoveLine } from '../lib/routine-format';

/** Moves restored in a draft (the repetition modal): applied with it, dropped with it. */
export interface DraftRestoredExceptions {
  /** Keys of the exceptions restored (`exceptionKey`: a day of the rule, or a period). */
  restored: readonly string[];
  /** Restores one in the draft (by its key). */
  onRestore: (key: string) => void;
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
 * Exceptions of a routine that change occurrences (occurrences cancelled, moved or with other times, a day or a period, those it
 * goes by), each of its own removed by « Rétablir » (`removeException`: the occurrence goes back to its own day and times; a
 * period whole): at once, or in a draft (`draft`: hidden there, removed with the save of the repetition, all or
 * nothing: `restoredExceptions` of `update` / `patch`; its own ones the list of its exceptions writes, `writtenFromList`,
 * are edited there instead, not given here). Those it takes from its parent are shown read only, « (exception
 * héritée) », with « Modifier dans la routine parente » on those that bind it (`bindsHeirs`).
 * @param {Routine | undefined} routine Routine (none: a new one, without any).
 * @param {DraftRestoredExceptions} [draft] Restored in a draft. Optional. Default = at once.
 * @returns {ExceptionEntry[]} Exceptions.
 */
export function useRoutineMoveEntries(routine: Routine | undefined, draft?: DraftRestoredExceptions): ExceptionEntry[] {
  const { removeException } = useRoutineMutations();
  const parent = useParentRoutineLink(routine);
  if (!routine) return [];
  const inherited = inheritedRoutineExceptionsOf(routine);
  return occurrenceChangesOf(routine)
    .filter((move) => !draft?.restored.includes(exceptionKey(move)))
    .flatMap((move) => {
      if (isInheritedException(inherited, move)) return [{ ...inheritedExceptionLine(routineMoveLine(move)), ...(bindsHeirs(move) && parent && { opens: parent }) }];
      // Its own ones of its list: edited in the list of the repetition modal.
      if (draft && writtenFromList(move)) return [];
      return [
        {
          ...routineMoveLine(move),
          restoring: removeException.isPending && removeException.variables?.from === move.date,
          onRestore: () => (draft ? draft.onRestore(exceptionKey(move)) : removeException.mutate({ id: routine.id, from: move.date, to: move.to ?? null }, ON_ERROR)),
        },
      ];
    });
}
