import { Group, Text } from '@mantine/core';
import { possibleSlots } from '@ordo/shared';
import { useToday } from '../../../hooks/use-now';
import * as fmt from '../../../lib/format';
import { RoutineTickButton } from '../../routines/components/RoutineTick';
import { ROUTINE_DONE_STATES } from '../../routines/lib/routine-columns';
import { doneAtText, windowText } from '../../routines/lib/routine-format';
import type { RoutineOccurrenceRef } from '../hooks/calendar-edits';
import { useCachedOccurrence } from '../hooks/use-cached-occurrence';
import type { FollowedOccurrence } from '../lib/followed-occurrence';

/**
 * State button of the time of the day of an occurrence of a routine opened from the calendar (its panel, its preview),
 * followed by its state: « Faite le 5 nov. à 08:12 », « À faire » or « Pas encore ouverte ». A click ticks it (« Faite
 * le »), the clock changes its time, a click on the ticked button unticks it (`RoutineTickButton`); disabled before its
 * first day, and for a routine with sub-routines. Read from the occurrence of the cache (ticked elsewhere too).
 * @param {{ occurrence: RoutineOccurrenceRef, movedFrom: string | null, followed?: FollowedOccurrence | null }} props Occurrence, the day of the rule it was moved from (if any), and where a save from its panel left it (optional).
 * @returns {JSX.Element} Button and state.
 */
export function RoutineOccurrenceTick({ occurrence, movedFrom, followed = null }: { occurrence: RoutineOccurrenceRef; movedFrom: string | null; followed?: FollowedOccurrence | null }) {
  const { current, currentSlot, date, slot, cachedRoutine } = useCachedOccurrence(occurrence, movedFrom, followed);
  // Ticked from its first day (« Ouverture »).
  const opened = (current?.startDate ?? occurrence.dueDate) <= useToday();
  return (
    <Group gap="xs" wrap="nowrap">
      <RoutineTickButton
        tick={{ id: occurrence.routine.id, date: current?.date ?? date, slot }}
        label={possibleSlots(current?.slots ?? []).length > 1 ? `${occurrence.routine.label}, ${windowText(occurrence.slot) || `fois ${occurrence.slot.index + 1}`}` : occurrence.routine.label}
        hint={opened ? ROUTINE_DONE_STATES.toggleLabels.yes : 'Pas encore ouverte'}
        done={Boolean(currentSlot?.done)}
        doneAt={currentSlot?.doneAt ?? null}
        optional={currentSlot?.optional}
        // Its tick is read from the occurrence of the cache: none there (being reloaded), nothing to tick from.
        disabled={!opened || !currentSlot || Boolean(cachedRoutine?.hasSubRoutines)}
        target={{ dueDate: current?.dueDate ?? occurrence.dueDate, fromTime: currentSlot?.fromTime ?? occurrence.slot.fromTime, dueTime: currentSlot?.dueTime ?? occurrence.slot.dueTime }}
      />
      <Text size="sm">{currentSlot?.doneAt ? fmt.capitalize(doneAtText(currentSlot.doneAt)) : opened ? 'À faire' : 'Pas encore ouverte'}</Text>
    </Group>
  );
}
