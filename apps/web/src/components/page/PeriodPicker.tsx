import { Button, Popover, Stack, Text, Tooltip } from '@mantine/core';
import { DatePicker, MonthPicker, YearPicker } from '@mantine/dates';
import type { CalendarScale } from '@ordo/shared';
import { useState } from 'react';
import { parisTodayDays } from '../inputs/date-fields';

/** Name of the period cut on one line (compact). */
const TRUNCATED = { label: { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } } as const;

interface PeriodPickerProps {
  /** Name of the period shown (« Décembre 2026 », « Du 11 juin au 9 sept. 2026 »). */
  label: string;
  /** What is picked: a month (a quarter by one of its months), a year, or a day. */
  scale: CalendarScale | 'day';
  /** Day the picker shows (YYYY-MM-DD): the first day of a month, quarter or year, or the day picked. */
  day: string;
  /** Called with the day picked (the first day of a month or a year, or the day). */
  onChange: (day: string) => void;
  /** What the day picked is, above the calendar (« Dernier jour de la période »). Optional. */
  caption?: string;
  /** Small, in a card: no minimum width, the name cut with its whole text in a tooltip. Optional. Default = false. */
  compact?: boolean;
  /** Element whose period is chosen (a chart): its name in the hidden label. Optional. */
  item?: string;
}

/**
 * Period shown in a `PeriodNav`, chosen from it: its name as a small discreet button opening a month, year or day
 * picker; the picker closes once a value is picked.
 * @param {PeriodPickerProps} props Component props.
 * @returns {JSX.Element} Picker.
 */
export function PeriodPicker({ label, scale, day, onChange, caption, compact = false, item }: PeriodPickerProps) {
  const [opened, setOpened] = useState(false);
  /**
   * Gives the day picked and closes the picker.
   * @param {string | null} value Day picked.
   * @returns {void}
   */
  const pick = (value: string | null) => {
    if (value) onChange(value);
    setOpened(false);
  };
  return (
    <Popover opened={opened} onChange={setOpened} position="bottom" shadow="md" withArrow>
      <Popover.Target>
        <Tooltip label={label} disabled={!compact || opened} openDelay={300}>
          {/* eslint-disable-next-line no-restricted-syntax -- a period picker showing its value (no icon), small and discreet like a field. */}
          <Button size="xs" variant="subtle" color="gray" miw={compact ? undefined : 150} maw={compact ? '12rem' : undefined} styles={compact ? TRUNCATED : undefined}
            onClick={() => setOpened((open) => !open)}
            aria-label={`Choisir la période${item ? ` de « ${item} »` : ''} (${label})`}
          >
            {label}
          </Button>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          {caption && (
            <Text size="xs" c="dimmed">
              {caption}
            </Text>
          )}
          {scale === 'year' ? (
            <YearPicker value={day} onChange={pick} />
          ) : scale === 'day' ? (
            <DatePicker value={day} defaultDate={day} onChange={pick} getDayProps={parisTodayDays()} />
          ) : (
            // A quarter is chosen by one of its months.
            <MonthPicker value={day} onChange={pick} />
          )}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
