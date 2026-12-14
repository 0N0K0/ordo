import { Group, Input, Text, type MantineSize } from '@mantine/core';
import { NumberField } from './NumberField';
import { DAY_MINUTES } from '@ordo/shared';
import { useId, type ReactNode } from 'react';

interface DurationInputProps {
  /** Minutes; null: none (its fields empty). */
  value: number | null;
  /** Called with the minutes at each change; null once emptied (unless `required`). */
  onChange: (minutes: number | null) => void;
  /** Called once one of its fields is left. Optional. */
  onBlur?: () => void;
  /** Called once one of its fields is focused (a form following it). Optional. */
  onFocus?: () => void;
  /** Label above its fields. Optional. Default = « Durée ». */
  label?: string;
  /** What the duration is of, in the accessible names (« moment 2, cas 1 »). Optional. */
  name?: string;
  /** A field for the days too (a time slot over several days). Optional. Default = false. */
  withDays?: boolean;
  /** Most hours in its hours field. Optional. Default = 999 with days, else 24. */
  maxHours?: number;
  /** Never empty: emptied fields count as 0. Optional. Default = false. */
  required?: boolean;
  /** Error under its fields. Optional. */
  error?: ReactNode;
  /** Size of its fields. Optional. Default = the theme's. */
  size?: MantineSize;
  /** Read only. Optional. Default = false. */
  readOnly?: boolean;
}

/**
 * A duration, the same field everywhere: « Durée [j] [h] [min] », one number per part (the days only `withDays`), its
 * label above them and its error under them. Each change gives the minutes; with every part emptied, none (null),
 * unless `required`.
 * @param {DurationInputProps} props Component props.
 * @returns {JSX.Element} Field.
 */
export function DurationInput({ value, onChange, onBlur, onFocus, label = 'Durée', name, withDays = false, maxHours, required = false, error, size, readOnly = false }: DurationInputProps) {
  const id = useId();
  const total = value === null ? null : Math.max(0, Math.round(value));
  const days = total === null || !withDays ? 0 : Math.floor(total / DAY_MINUTES);
  const hours = total === null ? 0 : Math.floor((total - days * DAY_MINUTES) / 60);
  const minutes = total === null ? 0 : total % 60;
  /**
   * Accessible name of one of its fields: « Durée en heures, moment 1, cas 1 ».
   * @param {string} part Part (« jours », « heures », « minutes »).
   * @returns {string} Name.
   */
  const named = (part: string) => `${label} en ${part}${name ? `, ${name}` : ''}`;
  /**
   * Gives one part of the duration: none once every part is emptied (unless required).
   * @param {'days' | 'hours' | 'minutes'} part Part.
   * @param {number | string} amount Its new amount (« » emptied).
   * @returns {void}
   */
  const setPart = (part: 'days' | 'hours' | 'minutes', amount: number | string) => {
    const typed = amount === '' ? null : Math.max(0, Number(amount) || 0);
    const next = { days, hours, minutes, [part]: typed ?? 0 };
    const sum = next.days * DAY_MINUTES + next.hours * 60 + next.minutes;
    onChange(typed === null && sum === 0 && !required ? null : sum);
  };
  const common = { size, allowDecimal: false, min: 0, readOnly, error: Boolean(error), onBlur, onFocus };
  return (
    <Input.Wrapper labelElement="div" label={label} labelProps={{ id }} error={error} size={size}>
      <Group gap={4} wrap="nowrap" role="group" aria-labelledby={id}>
        {withDays && (
          <NumberField {...common} w={64} aria-label={named('jours')} rightSection={<Text size="xs">j</Text>} max={366} value={total === null ? '' : days} onChange={(amount) => setPart('days', amount)} />
        )}
        <NumberField
          {...common}
          w={64}
          aria-label={named('heures')}
          rightSection={<Text size="xs">h</Text>}
          max={maxHours ?? (withDays ? 999 : 24)}
          value={total === null ? '' : hours}
          onChange={(amount) => setPart('hours', amount)}
        />
        {/* eslint-disable-next-line no-restricted-syntax -- DurationInput itself. */}
        <NumberField {...common} w={72} aria-label={named('minutes')} rightSection={<Text size="xs">min</Text>} max={59} step={5} value={total === null ? '' : minutes} onChange={(amount) => setPart('minutes', amount)} />
      </Group>
    </Input.Wrapper>
  );
}
