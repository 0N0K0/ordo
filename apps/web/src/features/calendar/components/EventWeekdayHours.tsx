import { Group, Input, Stack, Text } from '@mantine/core';
import { firstHoursDays, rangeDayLabel, timeToMinutes, type WeekdayHours } from '@ordo/shared';
import { LabeledField } from '../../../components/inputs/LabeledField';
import { TimeSlotFields } from '../../../components/inputs/TimeSlotFields';
import { DayChips } from '../../../components/inputs/DayChips';
import { AddItemButton } from '../../../components/actions/AddItemButton';
import { RemoveButton } from '../../../components/actions/RemoveButton';

interface EventWeekdayHoursProps {
  /** Weekdays of its rule (`eventHoursOffered`). */
  days: readonly number[];
  /** First hours: those of the days no line chooses (edited with its day, above). */
  first: { startTime: string; endTime: string };
  /** Other lines. */
  value: readonly WeekdayHours[];
  /** Lines changed (given at once). */
  onChange: (value: WeekdayHours[]) => void;
  /** Lines changed by a choice (a day, a line removed): given, then committed. */
  onChoose: (value: WeekdayHours[]) => void;
  /** Called once an hour is left. Optional. */
  onCommit?: () => void;
  /** Error of a line. Optional. */
  errorOf?: (index: number) => string | undefined;
}

/**
 * « Horaires » of a weekly event on several weekdays: its first hours (those of its day, above) on the days no other
 * line chooses, then each other line, its time slot on its day (`TimeSlotFields`) and its weekdays (`DayChips`, as
 * the days of a moment of a routine), and « Ajouter des horaires ». A weekday on one line at most (« Un jour est
 * choisi deux fois. », under the line).
 * @param {EventWeekdayHoursProps} props Component props.
 * @returns {JSX.Element} Field.
 */
export function EventWeekdayHours({ days, first, value, onChange, onChoose, onCommit, errorOf }: EventWeekdayHoursProps) {
  const firstDays = firstHoursDays(days, value);
  /**
   * Changes a line.
   * @param {number} index Its index.
   * @param {Partial<WeekdayHours>} changes Changes.
   * @returns {WeekdayHours[]} Lines.
   */
  const changed = (index: number, changes: Partial<WeekdayHours>) => value.map((line, other) => (other === index ? { ...line, ...changes } : line));
  return (
    <LabeledField label="Horaires" description="Des heures différentes selon le jour de la semaine.">
      <Text size="xs">
        {first.startTime}–{first.endTime} : {firstDays.length ? firstDays.map((day) => rangeDayLabel('WEEKDAYS', day)).join(', ') : 'aucun jour'}
      </Text>
      {value.map((line, index) => (
        <Stack key={index} gap={4}>
          <Group gap={6} wrap="nowrap" align="flex-start">
            <TimeSlotFields
              name={`horaires ${index + 2}`}
              sameDay
              value={{ start: line.startTime, minutes: timeToMinutes(line.endTime) - timeToMinutes(line.startTime) }}
              onChange={(slot) => onChange(changed(index, { startTime: slot.start, endTime: slot.end.time }))}
              onCommit={onCommit}
            />
            <RemoveButton label="Retirer" size="sm" aria-label={`Retirer les horaires ${index + 2}`} onClick={() => onChoose(value.filter((_, other) => other !== index))} />
          </Group>
          <DayChips days={days} value={line.weekdays} onChange={(weekdays) => onChoose(changed(index, { weekdays }))} label={(day) => rangeDayLabel('WEEKDAYS', day)} />
          {errorOf?.(index) && <Input.Error>{errorOf(index)}</Input.Error>}
        </Stack>
      ))}
      <AddItemButton onClick={() => onChange([...value, { weekdays: [], startTime: first.startTime, endTime: first.endTime }])}>Ajouter des horaires</AddItemButton>
    </LabeledField>
  );
}
