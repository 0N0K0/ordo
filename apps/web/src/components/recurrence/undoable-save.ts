import type { Recurrence } from '@ordo/shared';
import { notifyWithUndo, ON_ERROR, onMutationError } from '../feedback/notify';

/** Callbacks of a save (those of a mutation). */
export interface SaveCallbacks {
  onSuccess?: () => void;
  onError: (error: Error) => void;
}

/** Saves an item with another repetition (its rule, with its exceptions), followed by callbacks. */
export type RepetitionSave = (rule: Recurrence, callbacks: SaveCallbacks) => void;

/**
 * Save of a repetition changed from an occurrence (« Cette occurrence », « Celle-ci et les suivantes », « Annuler »,
 * another day…), the same for alarms, forecasts and recurring invoices: saved, then told in a toast with « Annuler »,
 * which saves back the repetition it had; a failure in an error toast.
 * @param {RepetitionSave} save Saves the item with a repetition.
 * @param {Recurrence} before Repetition it has.
 * @returns {(rule: Recurrence, done: string) => void} Save of a repetition, with its toast.
 */
export const undoableRepetitionSave =
  (save: RepetitionSave, before: Recurrence) =>
  (rule: Recurrence, done: string): void =>
    save(rule, { onError: onMutationError, onSuccess: () => notifyWithUndo(done, () => save(before, ON_ERROR)) });
