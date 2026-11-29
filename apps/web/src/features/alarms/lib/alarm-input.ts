import type { Recurrence } from '@ordo/shared';
import type { Alarm, AlarmInput } from '../api';
import { legacyFields } from './alarm-labels';

/**
 * Input of an alarm as saved, with some changes: its other fields sent back unchanged; a repetition changed sends its
 * former fields with it (`legacyFields`).
 * @param {Alarm} alarm Alarm.
 * @param {Partial<Alarm> & { recurrence?: Recurrence | null }} changes Changes.
 * @returns {AlarmInput} Input.
 */
export function toAlarmInput(alarm: Alarm, changes: Partial<Omit<Alarm, 'recurrence'>> & { recurrence?: Recurrence | null }): AlarmInput {
  const { label, note, type, startDate, time, frequency, interval, weekdays, endDate, minutes, projectId, taskId, enabled } = { ...alarm, ...changes };
  const recurrence = changes.recurrence !== undefined ? changes.recurrence : ((alarm.recurrence as Recurrence | null | undefined) ?? null);
  return {
    label,
    note,
    type,
    startDate,
    time,
    frequency,
    interval,
    weekdays,
    endDate,
    minutes,
    projectId,
    taskId,
    enabled,
    recurrence,
    ...(changes.recurrence !== undefined && legacyFields(changes.recurrence)),
  };
}

