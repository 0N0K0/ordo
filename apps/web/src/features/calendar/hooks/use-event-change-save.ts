import type { CalendarEventInput } from '@ordo/shared';
import { useCalendarEventMutations, type CalendarEventScope, type EventOccurrence } from '../api';
import { oneOffEventPatch, scopedInput } from '../lib/event-input';

/** What follows a save of an event change. */
interface EventSaveCallbacks {
  onSuccess?: () => void;
  onError?: (error: Error) => void;
}

/**
 * Saving of a change of an event outside its panel (a cell, a drag in the agenda, its reminders): a one-off event
 * sends the fields changed only (`patchCalendarEvent`); an occurrence of a series, or a repetition given, is saved
 * whole for the scope chosen (`updateCalendarEvent`).
 * @returns {{ save: (occurrence: EventOccurrence, scope: CalendarEventScope, change: Partial<CalendarEventInput>, callbacks?: EventSaveCallbacks) => void, saving: boolean }} Saver, and whether a save runs.
 */
export function useEventChangeSave() {
  const { update, patch } = useCalendarEventMutations();
  /**
   * Saves a change of an event.
   * @param {EventOccurrence} occurrence Occurrence edited.
   * @param {CalendarEventScope} scope Occurrences changed (a series).
   * @param {Partial<CalendarEventInput>} change Fields changed.
   * @param {EventSaveCallbacks} [callbacks] What follows. Optional.
   * @returns {void}
   */
  const save = (occurrence: EventOccurrence, scope: CalendarEventScope, change: Partial<CalendarEventInput>, callbacks: EventSaveCallbacks = {}) => {
    const oneOff = oneOffEventPatch(occurrence, change);
    if (oneOff) patch.mutate({ id: occurrence.eventId, input: oneOff }, callbacks);
    else update.mutate({ id: occurrence.eventId, scope, occurrenceDate: occurrence.occurrenceDate, input: scopedInput(occurrence, scope, change) }, callbacks);
  };
  return { save, saving: update.isPending || patch.isPending };
}
