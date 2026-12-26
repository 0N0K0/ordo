import { Group } from '@mantine/core';
import { ROUTINE_DONE_STATES } from '../lib/routine-columns';
import type { Routine } from '../api';
import { windowText } from '../lib/routine-format';
import { routineTickButtons } from '../lib/routine-tick-buttons';
import { RoutineTickButton } from './RoutineTick';

interface RoutineDoneTogglesProps {
  routine: Routine;
  /** Date of its current occurrence, as shown ("lun. 10 nov."). */
  dateLabel?: string;
  disabled?: boolean;
}

/**
 * Done state buttons of the current occurrence of a routine (`routineTickButtons`): one, or one per moment possible in
 * that occurrence (brushing teeth morning, noon and evening; the optional ones dashed), each with its own state: a
 * routine whose moments go by day (morning and evening on Monday, noon on Saturday) shows one button on Saturday, for
 * its noon moment. Each is ticked apart through the « Faite le » form (`RoutineTickButton`), its time changed from the
 * clock beside it once done. Disabled before the routine starts; none when no moment is possible in the occurrence, nor
 * for a routine that has sub-routines (a group, never ticked: its progress is read from them), nor for a draft (never
 * ticked).
 * @param {RoutineDoneTogglesProps} props Component props.
 * @returns {JSX.Element | null} Toggles.
 */
export function RoutineDoneToggles({ routine, dateLabel, disabled = false }: RoutineDoneTogglesProps) {
  if (routine.hasSubRoutines || routine.draft) return null;
  const started = routine.currentDate !== null;
  const dueDate = routine.currentDueDate ?? routine.currentDate ?? '';
  // Each ticks, unticks or changes the occurrence shown (its current one, by the day that identifies it, even when two
  // are due the same day), proposed at its time once past, else now.
  const common = { disabled: disabled || !started };
  const buttons = routineTickButtons(routine);
  if (!buttons.length) return null;
  if (buttons.length === 1) {
    const [button] = buttons;
    return (
      <RoutineTickButton
        {...common}
        tick={{ id: routine.id, date: routine.currentDate, slot: button.index }}
        label={routine.label}
        hint={!started ? 'Pas encore commencée' : dateLabel ? `${ROUTINE_DONE_STATES.toggleLabels.yes} (${dateLabel})` : undefined}
        done={button.done}
        doneAt={button.doneAt}
        optional={button.optional}
        target={{
          dueDate,
          fromTime: button.slot?.fromTime ?? null,
          dueTime: button.slot?.dueTime ?? null,
        }}
      />
    );
  }
  return (
    <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
      {buttons.map((button) => {
        const { index, done, doneAt, optional, slot } = button;
        const when = (slot && windowText(slot)) || `fois ${index + 1}`;
        return (
          <RoutineTickButton
            {...common}
            // Its rank, the number of its tick: stable.
            key={button.index}
            tick={{ id: routine.id, date: routine.currentDate, slot: index }}
            size="xs"
            label={`${routine.label}, ${when}`}
            hint={!started ? 'Pas encore commencée' : `${ROUTINE_DONE_STATES.toggleLabels.yes} (${when}${optional ? ', facultatif' : ''})`}
            done={done}
            doneAt={doneAt}
            optional={optional}
            target={{ dueDate, fromTime: slot?.fromTime ?? null, dueTime: slot?.dueTime ?? null }}
          />
        );
      })}
    </Group>
  );
}
