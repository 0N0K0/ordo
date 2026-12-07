import { Group, Input, Stack, Text } from '@mantine/core';
import { DAY_MINUTES, firstHoursDays, lineMinutes, rangeDayLabel, type TimeSlotEnd, type WeekdayHours } from '@ordo/shared';
import { LabeledField } from '../../../components/inputs/LabeledField';
import { TimeSlotFields } from '../../../components/inputs/TimeSlotFields';
import { DayChips } from '../../../components/inputs/DayChips';
import { AddItemButton } from '../../../components/actions/AddItemButton';
import { RemoveButton } from '../../../components/actions/RemoveButton';
import { NoticeAlert } from '../../../components/feedback/NoticeAlert';
import { useItemKeys } from '../../../hooks/use-item-keys';

/** First hours of an event: those of the days no other line chooses. */
interface FirstHours {
  startTime: string;
  endTime: string;
  /** Minutes from its start to its end (a night up to the next day). */
  minutes: number;
}

interface EventWeekdayHoursProps {
  /** Weekdays of its rule (`eventHoursOffered`). */
  days: readonly number[];
  /** First hours. */
  first: FirstHours;
  /** First hours changed: their start, duration and end (the next day for a night). */
  onFirstChange: (slot: { start: string; minutes: number; end: TimeSlotEnd }) => void;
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
  /** Warning of overlapping hours (`weekdayHoursOverlapWarning`), shown, never blocking. Optional. */
  warning?: string | null;
}

/**
 * « Horaires » of a weekly event on several weekdays: its first hours on the days no other line chooses (their time
 * slot, and their days), then each other line, its time slot (`TimeSlotFields`, 24 hours at most: a night ends the
 * next day) and its weekdays (`DayChips`, as the days of a moment of a routine), and « Ajouter des horaires ». Each
 * line is told by a stable key (`useItemKeys`), never its position. A weekday on one line at most (« Un jour est
 * choisi deux fois. », under the line); hours overlapping from a day to the next are told under the list, never refused.
 * @param {EventWeekdayHoursProps} props Component props.
 * @returns {JSX.Element} Field.
 */
export function EventWeekdayHours({ days, first, onFirstChange, value, onChange, onChoose, onCommit, errorOf, warning }: EventWeekdayHoursProps) {
  const { keyOf, keysOf } = useItemKeys<WeekdayHours>();
  const keys = keysOf(value);
  const firstDays = firstHoursDays(days, value);
  /**
   * A line changed into another one, its key kept.
   * @param {WeekdayHours} from Line.
   * @param {WeekdayHours} to Line changed.
   * @returns {WeekdayHours} Line changed.
   */
  const keep = (from: WeekdayHours, to: WeekdayHours): WeekdayHours => {
    keyOf(to, from);
    return to;
  };
  /**
   * Changes a line, its key kept.
   * @param {number} index Its index.
   * @param {Partial<WeekdayHours>} changes Changes.
   * @returns {WeekdayHours[]} Lines.
   */
  const changed = (index: number, changes: Partial<WeekdayHours>) => value.map((line, other) => (other === index ? keep(line, { ...line, ...changes }) : line));
  return (
    <LabeledField label="Horaires" description="Des heures différentes selon le jour de la semaine ; une fin avant le début finit le lendemain.">
      <Stack gap={4}>
        <TimeSlotFields name="horaires 1" maxMinutes={DAY_MINUTES} value={{ start: first.startTime, minutes: first.minutes }} onChange={onFirstChange} onCommit={onCommit} />
        <Text size="xs" c="dimmed">
          {firstDays.length ? firstDays.map((day) => rangeDayLabel('WEEKDAYS', day)).join(', ') : 'Aucun jour'} : les jours qu’aucune autre ligne ne choisit.
        </Text>
      </Stack>
      {value.map((line, index) => (
        <Stack key={keys[index]} gap={4}>
          <Group gap={6} wrap="nowrap" align="flex-start">
            <TimeSlotFields
              name={`horaires ${index + 2}`}
              maxMinutes={DAY_MINUTES}
              value={{ start: line.startTime, minutes: lineMinutes(line) }}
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
      {warning && (
        <NoticeAlert kind="warning" py="xs">
          {warning}
        </NoticeAlert>
      )}
    </LabeledField>
  );
}

