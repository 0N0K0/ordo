import { parisToday } from '../../../lib/dates';
import { ruleApart, type AlarmType, type Recurrence } from '@ordo/shared';
import type { Alarm, AlarmInput, AlarmPatch } from '../api';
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

/** Fields of the panel of an alarm, as its form holds them. */
export interface AlarmPanelValues {
  label: string;
  note: string;
  type: AlarmType;
  startDate: string | null;
  time: string | null;
  recurrence: Recurrence | null;
  minutes: number | null;
  projectId: string | null;
  taskId: string | null;
  enabled: boolean;
}

/**
 * Patch of an alarm from the fields of its panel changed: only those fields, its repetition with its exceptions and
 * the former fields of its rule; an empty note is none. Another type takes the fields it needs as the form shows them
 * (its minutes; its date and time).
 * @param {Partial<AlarmPanelValues>} changes Fields changed.
 * @param {Alarm} saved Alarm as saved.
 * @returns {AlarmPatch} Patch.
 */
export function alarmPatch(changes: Partial<AlarmPanelValues>, saved: Pick<Alarm, 'minutes' | 'startDate' | 'time'>): AlarmPatch {
  const { recurrence, note, ...rest } = changes;
  const { type } = changes;
  return {
    ...rest,
    ...(note !== undefined && { note: note || null }),
    ...(recurrence !== undefined && { ...alarmRepetitionInput(recurrence), ...legacyFields(recurrence) }),
    ...(type === 'TRACKING_DURATION' && changes.minutes === undefined && { minutes: saved.minutes ?? 50 }),
    ...(type !== undefined && type !== 'TRACKING_DURATION' && { startDate: changes.startDate ?? saved.startDate ?? parisToday(), time: changes.time ?? saved.time ?? '09:00' }),
  } as AlarmPatch;
}

