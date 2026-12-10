import { ON_ERROR, toastCallbacks } from '../../../components/feedback/notify';
import type { SaveCallbacks } from '../../../components/recurrence/undoable-save';
import { useTreasuryMutations, type ForecastEntry, type TreasuryEntry } from '../api';
import { entryPatch } from '../lib/entry-patch';
import { type EntryValues, entryValues } from '../lib/entry-values';

/**
 * Saving of fields of an entry changed in the cells of a table (or from an occurrence of a forecast): those fields
 * only (`entryPatch`), the rest of the entry kept as it is; a success toast when given, or callbacks of its own (a
 * toast with « Annuler »).
 * @returns {(entry: TreasuryEntry | ForecastEntry, change: Partial<EntryValues>, done?: string | SaveCallbacks) => void} Save.
 */
export function useEntryCellSave() {
  const { updateEntry } = useTreasuryMutations();
  return (entry: TreasuryEntry | ForecastEntry, change: Partial<EntryValues>, done?: string | SaveCallbacks) =>
    updateEntry.mutate(
      { id: entry.id, input: entryPatch(change, entryValues(entry, { status: entry.status, copy: false, accountId: entry.accountId })) },
      typeof done === 'string' ? toastCallbacks(done) : (done ?? ON_ERROR),
    );
}
