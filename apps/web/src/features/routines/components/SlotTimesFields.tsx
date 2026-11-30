import { Checkbox } from '@mantine/core';
import { DAY_MINUTES, momentFromSpan, momentSpan, ROUTINE_DEFAULT_MINUTES, routineSlotSchema, timeToMinutes } from '@ordo/shared';
import { useState } from 'react';
import { DurationInput } from '../../../components/inputs/DurationInput';
import { TimeSlotFields } from '../../../components/inputs/TimeSlotFields';

/** Hours of a moment of a routine: its range (start, end time, length; none: any time) and its « Durée ». */
interface SlotTimes {
  fromTime: string | null;
  dueTime: string | null;
  minutes?: number | null;
  /** « Durée »: the time doing it takes, in minutes; none: not said. Optional. */
  duration?: number | null;
}

/**
 * Hours of a moment of a routine: its range, by the same brick as every time slot (`TimeSlotFields` without its
 * duration fields: start, end and its day), read by `momentSpan` (saved with only a start or only an end: 30 min);
 * « N’importe quand » for a moment without range (the whole day); and its « Durée » (`DurationInput`), the time doing
 * it takes, apart from its range: changing one never changes the other; longer than its range, or out of 1 minute to
 * 24 hours, its error shows under it once a field is left. With `sameDay` (the hours of one day of an occurrence moved
 * or changed alone), its range on that day only, without its « Durée ».
 * @param {{ value: SlotTimes, onChange: (times: SlotTimes) => void, name: string, onBlur?: () => void, sameDay?: boolean }} props Hours, change, the moment named in the labels (« moment 2, cas 1 »), what follows leaving a field (a panel saving it), one day only. Optional `onBlur`, `sameDay`.
 * @returns {JSX.Element} Fields.
 */
export function SlotTimesFields({ value, onChange, name, onBlur, sameDay = false }: { value: SlotTimes; onChange: (times: SlotTimes) => void; name: string; onBlur?: () => void; sameDay?: boolean }) {
  const [left, setLeft] = useState(false);
  // A window of a day (`sameDay`) as it is: from 00:00 without a start, until midnight (23:59) without an end.
  const span = sameDay
    ? value.fromTime || value.dueTime
      ? { start: value.fromTime ?? '00:00', minutes: Math.min(DAY_MINUTES - 1, value.dueTime ? timeToMinutes(value.dueTime) : DAY_MINUTES) - timeToMinutes(value.fromTime ?? '00:00') }
      : null
    : momentSpan(value);
  /**
   * Hours written from a start and a duration: with the duration (`momentFromSpan`), or the hours of a day alone.
   * @param {{ start: string, minutes: number }} slot Start and duration.
   * @returns {SlotTimes} Hours.
   */
  const written = (slot: { start: string; minutes: number }): SlotTimes => {
    const { minutes, ...hours } = momentFromSpan({ fromTime: null, dueTime: null }, slot);
    return sameDay ? hours : { ...hours, minutes };
  };
  /**
   * A field left: the error of its « Durée » shown from then on, then what follows.
   * @returns {void}
   */
  const leave = () => {
    setLeft(true);
    onBlur?.();
  };
  /**
   * « N’importe quand » ticked (no range) or not (30 min from 09:00); its « Durée » kept.
   * @param {boolean} anyTime Ticked.
   * @returns {void}
   */
  const setAnyTime = (anyTime: boolean) => {
    onChange(anyTime ? { fromTime: null, dueTime: null, minutes: null } : written({ start: '09:00', minutes: ROUTINE_DEFAULT_MINUTES }));
    leave();
  };
  // Its « Durée » checked by the rule of the moments (its bounds, within its range).
  const durationError = left && !sameDay ? routineSlotSchema.safeParse({ ...value, optional: false }).error?.issues.find((issue) => issue.path[0] === 'duration')?.message : undefined;
  return (
    <>
      {span && (
        <TimeSlotFields
          name={name}
          sameDay={sameDay}
          withDuration={false}
          value={{ start: span.start, minutes: span.minutes }}
          onChange={(slot) => onChange(written(slot))}
          onCommit={leave}
        />
      )}
      <Checkbox size="xs" mt={span ? 24 : 0} label="N’importe quand" checked={!span} onChange={(event) => setAnyTime(event.currentTarget.checked)} />
      {!sameDay && <DurationInput size="xs" name={name} value={value.duration ?? null} onChange={(duration) => onChange({ ...value, duration })} onBlur={leave} error={durationError} />}
    </>
  );
}
