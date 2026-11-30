import { ruleApart, type Recurrence } from '@ordo/shared';
import type { Alarm, AlarmInput } from '../api';
import { legacyFields } from './alarm-labels';

/**
 * Repetition of an alarm as sent: its rule's rhythm and its exceptions apart (`ruleApart`); none: once.
 * @param {Recurrence | null} rule Rule read with its exceptions (`alarmRule`).
 * @returns {Pick<AlarmInput, 'recurrence' | 'exceptions'>} Fields.
 */
export function alarmRepetitionInput(rule: Recurrence | null): Pick<AlarmInput, 'recurrence' | 'exceptions'> {
  if (!rule) return { recurrence: null, exceptions: [] };
  return ruleApart(rule);
}

/**
 * Input of an alarm as saved, with some changes: its other fields sent back unchanged; a repetition changed (read with
 * its exceptions, `alarmRule`) sends its rhythm, its exceptions apart and its former fields with it (`legacyFields`).
 * @param {Alarm} alarm Alarm.
 * @param {Partial<Alarm> & { recurrence?: Recurrence | null }} changes Changes.
 * @returns {AlarmInput} Input.
 */
export function toAlarmInput(alarm: Alarm, changes: Partial<Omit<Alarm, 'recurrence'>> & { recurrence?: Recurrence | null }): AlarmInput {
  const { label, note, type, startDate, time, frequency, interval, weekdays, endDate, minutes, projectId, taskId, enabled } = { ...alarm, ...changes };
  const repetition =
    changes.recurrence !== undefined
      ? { ...alarmRepetitionInput(changes.recurrence), ...legacyFields(changes.recurrence) }
      : { recurrence: (alarm.recurrence as AlarmInput['recurrence']) ?? null, exceptions: alarm.exceptions as AlarmInput['exceptions'] };
  return { label, note, type, startDate, time, frequency, interval, weekdays, endDate, minutes, projectId, taskId, enabled, ...repetition };
}
