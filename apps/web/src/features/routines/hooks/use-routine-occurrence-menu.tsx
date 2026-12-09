import { ArrowBendUpRightIcon, ArrowSquareOutIcon, CalendarDotsIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import type { RowAction, RowMenuEntry } from '../../../components/actions/ActionsMenu';
import { rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import { useCountdownMenuEntries } from '../../countdowns/hooks/use-saved-countdowns';
import { useRoutinesData, type Routine, type RoutineOccurrence } from '../api';
import { useRoutineRowsActions } from '../components/RoutineBulkBar';
import { addSubRoutineEntry, openRoutineForm } from '../components/open-routine-form';
import { openRoutineMove } from '../components/open-routine-move';
import { routineCountdownItem } from '../lib/routine-countdowns';
import { dueDayOf, movableOccurrence, moveTo, occurrenceBoundByParent } from '../lib/routine-format';
import { parentExceptionAction } from '../../../components/recurrence/exceptions';
import { occurrenceEntry } from '../../../components/actions/occurrence-entries';
import { useCancelOccurrence } from './use-cancel-occurrence';
import { useConvertActivity } from './use-convert-activity';
import { usePostponeRoutine } from './use-routine-move';

/** Occurrence a menu acts on: the day that identifies it, its due day, and whether it can still be moved. */
export type RoutineMenuOccurrence = Pick<RoutineOccurrence, 'date' | 'dueDate' | 'cancelled' | 'archived' | 'slots'> & Partial<Pick<RoutineOccurrence, 'movedFrom' | 'reason'>>;

/** Actions of a routine row: its main one (an icon) and those of its « … » menu. */
export interface RoutineRowMenu {
  primary: RowAction | false;
  items: RowMenuEntry[];
}

/**
 * Whether an occurrence can still be moved or cancelled: not cancelled, not of an archived routine, none of its times of
 * the day done.
 * @param {RoutineMenuOccurrence} occurrence Occurrence.
 * @returns {boolean} Movable.
 */
const movable = (occurrence: RoutineMenuOccurrence): boolean => !occurrence.cancelled && !occurrence.archived && !occurrence.slots.some((slot) => slot.done);

/**
 * Actions of a routine for one of its occurrences, the same in its table row and in a list of a day: « Modifier » (its
 * panel, on that occurrence), « Ajouter une sous-routine », « Reporter au lendemain » and « Reporter, changer l’horaire
 * ou annuler… » and « Annuler » (that occurrence, while it can be moved; « Rétablir » once cancelled, `useCancelOccurrence`), « Dupliquer », « Héritage… » (a sub-routine), « Transformer en
 * tâche », « Archiver » / « Restaurer », « Supprimer la routine », then « Lancer » its dead times for that occurrence. An
 * archived routine: « Restaurer » and « Supprimer » only. Without an occurrence, its
 * current one (the next one once ticked), as the routines table; `null`: none that day (a parent routine in a list of a
 * day without an occurrence of its own then), nothing to move. An occurrence of a sub-routine following an exception
 * of its parent (`occurrenceBoundByParent`): « Modifier dans la routine parente » instead of its changes.
 * @returns {(routine: Routine, occurrence?: RoutineMenuOccurrence | null) => RoutineRowMenu} Actions of a routine.
 */
export function useRoutineOccurrenceMenu() {
  const { data } = useRoutinesData();
  const rowActionsOf = useRoutineRowsActions();
  const postpone = usePostponeRoutine();
  const convert = useConvertActivity();
  const countdownEntries = useCountdownMenuEntries();
  const cancelOccurrence = useCancelOccurrence();
  const routines = data?.routines ?? [];
  return (routine: Routine, occurrence?: RoutineMenuOccurrence | null): RoutineRowMenu => {
    const readOnly = routine.archived;
    const rowActions = rowActionsOf([routine]);
    const canMove = occurrence === null ? false : occurrence ? movable(occurrence) : Boolean(movableOccurrence(routine));
    const date = occurrence?.date ?? null;
    // The occurrence « Annuler » / « Rétablir » act on: the one given, else the one that can be moved.
    const target = occurrence ?? (canMove ? { date: movableOccurrence(routine)!, dueDate: dueDayOf(routine, movableOccurrence(routine)!), movedFrom: moveTo(routine, movableOccurrence(routine))?.date ?? null } : null);
    const acted = target && { routineId: routine.id, date: target.date, dueDate: target.dueDate, movedFrom: target.movedFrom ?? null };
    // Following an exception of its parent: changed from its parent only, opened instead.
    const parent = target && occurrenceBoundByParent(routine, target.movedFrom ?? target.date) ? routines.find((item) => item.id === routine.parentId) : undefined;
    const changes = !readOnly && !parent;
    return {
      primary: !readOnly && { label: 'Modifier', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openRoutineForm(occurrence ? { routine, occurrenceDate: occurrence.date } : { routine }) },
      items: [
        !readOnly && addSubRoutineEntry(routine),
        !readOnly && (canMove || parent) && 'divider',
        changes && canMove && { label: 'Reporter au lendemain', icon: <ArrowBendUpRightIcon aria-hidden />, onClick: () => postpone(routine, occurrence ?? undefined) },
        changes && canMove && { label: 'Reporter, changer l’horaire ou annuler…', icon: <CalendarDotsIcon aria-hidden />, onClick: () => openRoutineMove(routine, date) },
        changes && canMove && acted && occurrenceEntry('cancel', () => cancelOccurrence.cancel(acted)),
        changes && occurrence?.cancelled && acted && occurrenceEntry('restore', () => cancelOccurrence.restore(acted)),
        !readOnly && parent && { label: parentExceptionAction('routine'), icon: <ArrowSquareOutIcon aria-hidden />, onClick: () => openRoutineForm({ routine: parent }) },
        'divider',
        !readOnly && rowMenuEntry(rowActions.duplicate),
        // A sub-routine: its fields inherited again or emptied on purpose.
        !readOnly && Boolean(routine.parentId) && rowMenuEntry(rowActions.inheritance),
        !readOnly && convert.toTask(routine, routines.some((item) => item.parentId === routine.id)),
        rowMenuEntry(rowActions.archive),
        // The routine itself, not one of its occurrences.
        rowMenuEntry({ ...rowActions.remove, label: 'Supprimer la routine' }),
        ...(readOnly ? [] : countdownEntries(routine, routineCountdownItem(routine, date ?? routine.currentDate))),
      ],
    };
  };
}
