import { readReminders, type ReminderFields, type ScheduleCase, type ScheduleException } from '@ordo/shared';
import { scheduleRules, type WorkSchedule } from '../api';
import { EPHEMERIDES_TITLE, schedulesTitle } from './schedule-text';

export interface ScheduleValues extends Record<string, unknown> {
  label: string;
  startDate: string;
  endDate: string | null;
  cases: ScheduleCase[];
  exceptions: ScheduleException[];
  typeId: string | null;
  ephemeris: boolean;
  /** Without kind: « Indisponible » (with one: that of its kind). */
  unavailable: boolean;
  /** Reminders of an éphéméride; a créneau has none (those kept from an éphéméride stay). */
  reminders: ReminderFields[];
}

/**
 * Input of a schedule as it is saved (its hours and exceptions kept): the values of its form, the base of a change in
 * its cells or of a copy.
 * @param {WorkSchedule} schedule Schedule.
 * @returns {ScheduleValues} Input.
 */
export const scheduleInputOf = (schedule: WorkSchedule): ScheduleValues => {
  // Its period, cases and exceptions read as everywhere else (`scheduleRules`).
  const [{ label, startDate, endDate, cases, exceptions, typeId }] = scheduleRules([schedule]);
  return { label, startDate, endDate, cases: [...cases], exceptions: [...exceptions], typeId: typeId ?? null, ephemeris: schedule.ephemeris, unavailable: schedule.unavailable, reminders: readReminders(schedule.reminders) };
};

/**
 * Words of the schedules of a nature: créneaux, or éphémérides.
 * @param {boolean} ephemeris Éphémérides.
 * @param {boolean} perso Personal workspace (its créneaux are not « de travail »).
 * @returns {object} Words.
 */
export const scheduleWords = (ephemeris: boolean, perso: boolean) =>
  ephemeris
    ? { title: EPHEMERIDES_TITLE, one: 'éphéméride', many: 'éphémérides', type: 'Éphéméride', create: 'Nouvelle éphéméride', created: 'Éphéméride créée.', copied: 'Éphéméride dupliquée.', empty: 'Aucune éphéméride.', newType: 'Nouveau type d’éphémérides' }
    : { title: schedulesTitle(perso), one: 'créneau', many: 'créneaux', type: 'Créneau', create: 'Nouveaux créneaux', created: 'Créneaux créés.', copied: 'Créneaux dupliqués.', empty: 'Aucun créneau.', newType: 'Nouveau type de créneau' };
