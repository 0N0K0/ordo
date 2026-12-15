import type { z } from 'zod';
import { calendarViewConfigSchema, type BlockFieldsPatch } from './calendar-views';

/**
 * Settings of the page « Ma journée » of a user in a workspace, as sent and as stored: those of a view of the agenda
 * that a list of the day uses, read and checked the same way (`calendarViewConfigSchema`): the kinds of items shown
 * (tasks, routines, créneaux and éphémérides with the birthdays, deliveries), the calendars and schedules left out, the filter
 * of each kind of items and the fields shown under the label of the events, tasks and routines (« Compléments
 * d’information », its own, not those of the agenda). Unknown keys (the settings of an older page) are dropped; a field missing or invalid takes its
 * default.
 */
export const myDaySettingsSchema = calendarViewConfigSchema.pick({
  tasks: true,
  routines: true,
  schedules: true,
  deliveries: true,
  hiddenCalendarIds: true,
  hiddenScheduleIds: true,
  filters: true,
  blockFields: true,
});

/**
 * Settings of the page « Ma journée » of a user in a workspace: one set, saved on the server, the same in every tab and
 * device. Filters of the page, not rules: what the day holds is told by `taskDayReasons` and `myDayRows`.
 */
export type MyDaySettings = z.infer<typeof myDaySettingsSchema>;

/**
 * Settings of « Ma journée » read from a stored value: the defaults for what is missing or invalid (tasks, routines,
 * créneaux and éphémérides, deliveries shown, nothing left out, no filter, no field under the labels), unknown keys dropped, as a view of the agenda is read.
 * @param {unknown} value Stored JSON (null: none chosen).
 * @returns {MyDaySettings} Settings.
 */
export function readMyDaySettings(value: unknown): MyDaySettings {
  const stored = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return myDaySettingsSchema.parse(stored);
}

/**
 * Change of the settings of « Ma journée »: the fields changed (a field omitted keeps its value), the fields under the
 * labels kind by kind (`blockFields`: only the kinds sent, the others kept), so that two tabs changing two kinds keep
 * both.
 */
export type MyDaySettingsPatch = Partial<Omit<MyDaySettings, 'blockFields'>> & { blockFields?: BlockFieldsPatch };

/**
 * Settings of « Ma journée » once a change is applied: the fields sent over the others, the kinds of `blockFields` sent
 * over the others.
 * @param {MyDaySettings} settings Settings.
 * @param {MyDaySettingsPatch} patch Change.
 * @returns {MyDaySettings} Settings changed.
 */
export function patchedMyDaySettings(settings: MyDaySettings, patch: MyDaySettingsPatch): MyDaySettings {
  const { blockFields, ...fields } = patch;
  return { ...settings, ...fields, ...(blockFields && { blockFields: { ...settings.blockFields, ...blockFields } }) };
}

/**
 * What a change replaced, read from the settings before it: the fields it sent, the kinds of `blockFields` it sent
 * (to put back after a failed save, the others left as they are).
 * @param {MyDaySettings} before Settings before the change.
 * @param {MyDaySettingsPatch} patch Change.
 * @returns {MyDaySettingsPatch} Change putting them back.
 */
export function myDaySettingsBefore(before: MyDaySettings, patch: MyDaySettingsPatch): MyDaySettingsPatch {
  const back: Record<string, unknown> = {};
  for (const field of Object.keys(patch) as (keyof MyDaySettings)[]) {
    back[field] = field === 'blockFields' ? Object.fromEntries(Object.keys(patch.blockFields ?? {}).map((kind) => [kind, before.blockFields[kind as keyof MyDaySettings['blockFields']]])) : before[field];
  }
  return back as MyDaySettingsPatch;
}
