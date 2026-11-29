import { Chip, Group } from '@mantine/core';

/**
 * Days to tick, several at once, as small chips on one line (the weekdays of a rule, the days of some hours).
 * @param {{ days: readonly number[], value: readonly number[], onChange: (value: number[]) => void, label: (day: number) => string }} props Days offered, those ticked, their change (sorted), name of a day.
 * @returns {JSX.Element} Chips.
 */
export function DayChips({ days, value, onChange, label }: { days: readonly number[]; value: readonly number[]; onChange: (value: number[]) => void; label: (day: number) => string }) {
  return (
    <Chip.Group multiple value={value.map(String)} onChange={(ticked) => onChange(ticked.map(Number).sort((a, b) => a - b))}>
      <Group gap={6}>
        {days.map((day) => (
          <Chip key={day} value={String(day)} size="xs">
            {label(day)}
          </Chip>
        ))}
      </Group>
    </Chip.Group>
  );
}
