import { Checkbox } from '@mantine/core';
import { DAY_MINUTES, momentFromSpan, momentSpan, ROUTINE_DEFAULT_MINUTES, timeToMinutes } from '@ordo/shared';
import { TimeSlotFields } from '../../../components/inputs/TimeSlotFields';

/** Hours of a moment of a routine: its start, its end time and its duration (none: any time). */
interface SlotTimes {
  fromTime: string | null;
  dueTime: string | null;
  minutes?: number | null;
}

/**
 * Hours of a moment of a routine, the same brick as every time slot (`TimeSlotFields`: start, duration in days, hours,
 * minutes, end and its day), read by `momentSpan` (saved with only a start or only an end: 30 min); « N’importe
 * quand » for a moment without hours (the whole day). With `sameDay` (the hours of one day of an occurrence moved or
 * changed alone), on that day only.
 * @param {{ value: SlotTimes, onChange: (times: SlotTimes) => void, name: string, onBlur?: () => void, sameDay?: boolean }} props Hours, change, the moment named in the labels (« moment 2, cas 1 »), what follows leaving a field (a panel saving it), one day only. Optional `onBlur`, `sameDay`.
 * @returns {JSX.Element} Fields.
 */
export function SlotTimesFields({ value, onChange, name, onBlur, sameDay = false }: { value: SlotTimes; onChange: (times: SlotTimes) => void; name: string; onBlur?: () => void; sameDay?: boolean }) {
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
   * « N’importe quand » ticked (no hours) or not (30 min from 09:00).
   * @param {boolean} anyTime Ticked.
   * @returns {void}
   */
  const setAnyTime = (anyTime: boolean) => {
    onChange(anyTime ? { fromTime: null, dueTime: null, minutes: null } : written({ start: '09:00', minutes: ROUTINE_DEFAULT_MINUTES }));
    onBlur?.();
  };
  return (
    <>
      {span && (
        <TimeSlotFields
          name={name}
          sameDay={sameDay}
          value={{ start: span.start, minutes: span.minutes }}
          onChange={(slot) => onChange(written(slot))}
          onCommit={onBlur}
        />
      )}
      <Checkbox size="xs" mt={span ? 24 : 0} label="N’importe quand" checked={!span} onChange={(event) => setAnyTime(event.currentTarget.checked)} />
    </>
  );
}
