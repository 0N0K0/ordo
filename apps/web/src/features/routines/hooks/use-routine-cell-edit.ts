import { unarchived } from '../../../lib/archive';
import { useEntityCellEdit } from '../../../components/data-table/selection/bulk-edit';
import { notifySuccess, notifyWithUndo, onMutationError, ON_ERROR } from '../../../components/feedback/notify';
import { useRoutineMutations, useRoutinesData, type Routine, type RoutineBulkChanges, type RoutinePatchValues } from '../api';
import { removedLinksNote } from '../../../lib/text';
import { type RoutineColumn, routinesLabel } from '../lib/routine-cell-edit';

/**
 * Columns of the table a cell edit answers for (the due date cell edits the repetition, the time cell both times): a
 * selection of cells in one of them applies the edit to all of it.
 */
const TABLE_COLUMNS: Partial<Record<RoutineColumn, readonly string[]>> = {
  repetition: ['currentDate', 'repetition'],
  time: ['fromTime', 'dueTime'],
};

/**
 * Bulk changes of the selection, with a toast offering to undo them (the routines are put back as they were).
 * @returns {(ids: string[], changes: RoutineBulkChanges, message: string) => void} Applier.
 */
function useBulkRoutineChanges() {
  const { data } = useRoutinesData();
  const { bulkUpdate, restore } = useRoutineMutations();
  return (ids: string[], changes: RoutineBulkChanges, message: string) => {
    // Snapshot taken before the change, for the undo.
    const before: Routine[] = (data?.routines ?? []).filter((routine) => ids.includes(routine.id));
    bulkUpdate.mutate(
      { ids, changes },
      {
        // Routines moved to another project tree lose their links out of it: told, as for tasks transferred.
        onSuccess: ({ removedLinks }) => notifyWithUndo(message + removedLinksNote(removedLinks), () => restore.mutate(before, ON_ERROR)),
        onError: onMutationError,
      },
    );
  };
}

/**
 * Saves a cell edit of a routine, on the selection of its table (bulkSaver): on a cell of the column selection (or of
 * the routines checked), the change applies to every routine of it — in one bulk request when given, with its undo —,
 * otherwise to the edited routine only (an empty change leaves a routine as it is).
 * @param {Routine} routine Edited routine.
 * @param {RoutineColumn} column Edited column.
 * @returns {{ apply: (single: RoutinePatchValues | ((routine: Routine) => RoutinePatchValues), bulk?: RoutineBulkChanges) => void, count: number, targets: string[] }}
 *   Saver, the number of routines an edit would change and their ids.
 */
export function useRoutineCellEdit(routine: Routine, column: RoutineColumn) {
  const { patch } = useRoutineMutations();
  const { data } = useRoutinesData();
  const applyBulk = useBulkRoutineChanges();
  return useEntityCellEdit<Routine, RoutinePatchValues, RoutineBulkChanges>(routine, TABLE_COLUMNS[column] ?? column, {
    // Archived routines are read only: left out of the changes made on a selection.
    rows: unarchived(data?.routines ?? []),
    // Moved to another project tree: the links left out of it are removed, and told (as for a task transferred).
    save: (item, change) =>
      patch.mutate(
        { id: item.id, input: change },
        {
          ...ON_ERROR,
          onSuccess: ({ removedLinks }) => {
            if (removedLinks > 0) notifySuccess(`Routine déplacée.${removedLinksNote(removedLinks)}`);
          },
        },
      ),
    saveMany: (rows, changes) =>
      applyBulk(
        rows.map((item) => item.id),
        changes,
        `Modification appliquée à ${routinesLabel(rows.length)}.`,
      ),
    label: routinesLabel,
  });
}
