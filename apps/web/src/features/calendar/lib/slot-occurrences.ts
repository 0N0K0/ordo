import type { PlannedSlot } from '@ordo/shared';

/**
 * Occurrence a slot of a day belongs to when it may run over several days: a whole-day one by its first day
 * (`occurrenceStart`, else its own day), hours over several days by their start; none for the hours of a single day.
 * @param {PlannedSlot} slot Slot.
 * @returns {string | null} Key (its schedule, its day moved from, its first day and hours).
 */
export function slotOccurrenceKey(slot: PlannedSlot): string | null {
  // A whole-day occurrence moved to another day: its first day only says where it comes from (`movedFrom`).
  if (slot.allDay) return `${slot.scheduleId}::${slot.occurrenceStart ?? slot.date}`;
  return slot.partOf ? `${slot.scheduleId}:${slot.movedFrom ?? ''}:${slot.partOf.date}:${slot.partOf.range.start}:${slot.partOf.range.end}:${slot.partOf.range.days ?? 0}` : null;
}
