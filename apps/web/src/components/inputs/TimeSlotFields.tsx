import { Group, Select } from '@mantine/core';
import { TimePicker } from '@mantine/dates';
import { DAY_MINUTES, END_AFTER_START, endDayText, timeSlotDuration, minutesToTime, timeSlotEnd, timeToMinutes, type TimeSlotEnd } from '@ordo/shared';
import { useState } from 'react';
import { DurationInput } from './DurationInput';

/** A time slot: its start, its duration, and its end (the days after its start day: 0, the same day). */
export interface TimeSlotValue {
  start: string;
  minutes: number;
  end: TimeSlotEnd;
}

/** Ends offered after the start day: « le lendemain », « J+2 »… up to J+30. */
const MAX_END_DAYS = 30;

interface TimeSlotFieldsProps {
  /** Start and duration. */
  value: { start: string; minutes: number };
  /** Called with the start, the duration and the end once one of them changed (the others recomputed). */
  onChange: (value: TimeSlotValue) => void;
  /** What the slot is, in the accessible names (« cas 1 », « moment 2, cas 1 »). */
  name: string;
  /** The end on the start day only (hours of a day): no days in the duration, no day of the end. Optional. Default = false. */
  sameDay?: boolean;
  /** Called once a time or a number is left (a panel saved field by field saves then). Optional. */
  onCommit?: () => void;
  /**
   * Its duration fields shown: without them, the range is typed by its start and its end (the « Durée » of a moment of
   * a routine is another field, the time doing it takes). Optional. Default = true.
   */
  withDuration?: boolean;
  /**
   * Longest duration, in minutes (the « Horaires » of an event: 24 hours, a night ending the next day): a duration
   * typed longer, or none, is held in its field (none: its error) and not given; once the field is left, a longer one
   * is cut to it. Optional. Default = none.
   */
  maxMinutes?: number;
}

/**
 * A time slot on one line, the same everywhere: « Début [HH:MM] Durée [j] [h] [min] Fin [HH:MM] [jour] » (its duration
 * fields `DurationInput`; without them, `withDuration` false: « Début Fin [jour] »). The duration
 * and the end recompute each other, with no 24 h limit (« 22:00 » for 3 h ends « 01:00 » « le lendemain ») and no
 * locked field; changing the start keeps the duration; an end typed before the start moves to the next day. A time
 * typed is applied once its field is left (each digit typed is a change). With
 * `sameDay`, the end stays on its day: an end before the start shows « La fin doit suivre le début. » under it, once
 * a field is left.
 * @param {TimeSlotFieldsProps} props Component props.
 * @returns {JSX.Element} Fields.
 */
export function TimeSlotFields({ value, onChange, name, sameDay = false, onCommit, withDuration = true, maxMinutes }: TimeSlotFieldsProps) {
  const [left, setLeft] = useState(false);
  // A time being typed (each digit is a change: « 2 » of « 21:00 » reads 02:00): applied once its field is left.
  const [typed, setTyped] = useState<{ field: 'start' | 'end'; time: string } | null>(null);
  // A duration typed that the slot cannot take (none or longer than its longest one; on its day only, past 23:59), held
  // until the field is left.
  const [held, setHeld] = useState<number | null>(null);
  // On its day only, the end is the one typed, even before the start (its error shown).
  const end = sameDay ? { time: minutesToTime(Math.min(DAY_MINUTES - 1, Math.max(0, timeToMinutes(value.start) + value.minutes))), days: 0 } : timeSlotEnd(value.start, value.minutes);
  const invalid = (held ?? value.minutes) <= 0;
  // On its day only: the longest duration from its start, up to 23:59.
  const sameDayMinutes = DAY_MINUTES - 1 - timeToMinutes(value.start);
  /**
   * Gives a duration, its end recomputed.
   * @param {string} start Start.
   * @param {number} minutes Duration.
   * @returns {void}
   */
  const setDuration = (start: string, minutes: number) => {
    setHeld(null);
    // On its day only: up to 23:59; else up to its longest duration.
    const kept = sameDay ? Math.min(minutes, DAY_MINUTES - 1 - timeToMinutes(start)) : Math.min(minutes, maxMinutes ?? minutes);
    onChange({ start, minutes: kept, end: timeSlotEnd(start, kept) });
  };
  /**
   * Gives an end, its duration recomputed (on the same day only, with `sameDay`).
   * @param {TimeSlotEnd} next End.
   * @returns {void}
   */
  const setEnd = (next: TimeSlotEnd) => {
    if (sameDay) return onChange({ start: value.start, minutes: timeToMinutes(next.time) - timeToMinutes(value.start), end: { time: next.time, days: 0 } });
    const { minutes, days } = timeSlotDuration(value.start, next);
    // With a longest duration, none is refused under the end, not given (the same time would read as a whole day).
    if (maxMinutes !== undefined && minutes <= 0) return setHeld(0);
    if (maxMinutes !== undefined && minutes > maxMinutes) return setDuration(value.start, maxMinutes);
    onChange({ start: value.start, minutes, end: { time: next.time, days } });
  };
  /**
   * Gives a new start: the duration kept, or the end kept when it would leave its day (`sameDay`).
   * @param {string} start Start.
   * @returns {void}
   */
  const setStart = (start: string) => {
    if (!start) return;
    if (sameDay && timeSlotEnd(start, value.minutes).days > 0) return onChange({ start, minutes: timeToMinutes(end.time) - timeToMinutes(start), end: { time: end.time, days: 0 } });
    setDuration(start, value.minutes);
  };
  /**
   * Field left: its error shown from then on, and the change committed.
   * @returns {void}
   */
  const leave = () => {
    // A longer duration held: cut to the longest one (on its day only, to 23:59); none: kept with its error.
    if (held !== null && held > 0 && (held > (maxMinutes ?? Infinity) || (sameDay && held > sameDayMinutes))) setDuration(value.start, held);
    if (typed?.field === 'start') setStart(typed.time);
    if (typed?.field === 'end') setEnd({ time: typed.time, days: sameDay ? 0 : end.days });
    setTyped(null);
    setLeft(true);
    onCommit?.();
  };
  // Up to J+30 (or the day its longest duration reaches), or further to its end.
  const lastDay = maxMinutes === undefined ? MAX_END_DAYS : Math.floor((timeToMinutes(value.start) + maxMinutes) / DAY_MINUTES);
  const days = Array.from({ length: Math.max(lastDay, end.days) + 1 }, (_, index) => ({ value: String(index), label: endDayText(index) }));
  return (
    <Group gap={6} wrap="wrap" align="flex-start">
      <TimePicker size="xs" label="Début" aria-label={`Début, ${name}`} value={typed?.field === 'start' ? typed.time : value.start} onChange={(time) => time && setTyped({ field: 'start', time })} onBlur={leave} />
      {withDuration && (
        <DurationInput
          size="xs"
          name={name}
          withDays={!sameDay}
          maxHours={sameDay ? 23 : undefined}
          required
          value={held ?? value.minutes}
          onChange={(minutes) =>
            (maxMinutes !== undefined && ((minutes ?? 0) <= 0 || (minutes ?? 0) > maxMinutes)) || (sameDay && (minutes ?? 0) > sameDayMinutes) ? setHeld(minutes ?? 0) : setDuration(value.start, minutes ?? 0)
          }
          onBlur={leave}
        />
      )}
      <Group gap={4} wrap="nowrap" align="flex-end">
        <TimePicker
          size="xs"
          label="Fin"
          aria-label={`Fin, ${name}`}
          value={typed?.field === 'end' ? typed.time : end.time}
          onChange={(time) => time && setTyped({ field: 'end', time })}
          onBlur={leave}
          error={left && invalid ? END_AFTER_START : undefined}
        />
        {!sameDay && (
          <Select
            size="xs"
            w={120}
            aria-label={`Jour de la fin, ${name}`}
            variant={end.days === 0 ? 'unstyled' : 'default'}
            allowDeselect={false}
            data={days}
            value={String(end.days)}
            onChange={(day) => {
              setEnd({ time: end.time, days: Number(day ?? 0) });
              onCommit?.();
            }}
          />
        )}
      </Group>
    </Group>
  );
}
