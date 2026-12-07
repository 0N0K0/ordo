import { deleteItemsAction } from '../../../components/data-table/selection/selection-actions';
import { useActiveWorkspace } from '../../workspaces/api';
import { useWorkScheduleMutations, type WorkSchedule } from '../api';
import { scheduleDeleteWords } from '../lib/schedule-text';

/** What a deletion of a schedule needs: its id, its label, its nature. */
type DeletedSchedule = Pick<WorkSchedule, 'id' | 'label'> & { ephemeris?: boolean };

/**
 * « Supprimer » of schedules (créneaux or éphémérides, in their words), the same in their manager and in the calendar
 * (« Toutes » of an occurrence): confirmed with their risks, then deleted, the occurrences of routines they make
 * disappear confirmed too (`remove`, `withLossConfirmation`).
 * A selection mixing both natures is told as « éléments », the créneaux among them named in the risks.
 * @returns {(schedules: readonly DeletedSchedule[], clear?: () => void) => ReturnType<typeof deleteItemsAction>} Action of some schedules.
 */
export function useDeleteSchedules() {
  const { remove } = useWorkScheduleMutations();
  const { perso } = useActiveWorkspace();
  return (schedules: readonly DeletedSchedule[], clear?: () => void) => {
    const words = scheduleDeleteWords(schedules, perso);
    return deleteItemsAction([...schedules], {
      ...words,
      label: (schedule) => schedule.label,
      remove: (schedule) => remove.mutateAsync(schedule.id),
      clear,
    });
  };
}
