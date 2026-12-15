import { openFormPanel } from '../../../components/panels/panels';
import type { WorkSchedule } from '../api';
import { ScheduleForm } from './ScheduleForm';
import { WorkSchedulesManager } from './WorkSchedulesManager';
import { schedulesAndEphemeridesTitle } from '../lib/schedule-text';

/**
 * Opens the table of the créneaux and éphémérides in the side panel: from the calendar, and from the contexts of the
 * treasury filtered on the éphémérides (they are their periods).
 * @param {boolean} perso Personal workspace (its créneaux are not « de travail »).
 * @param {boolean} [ephemeridesOnly=false] Filtered on the éphémérides. Optional.
 * @returns {void}
 */
export function openSchedulesManager(perso: boolean, ephemeridesOnly = false): void {
  openFormPanel(schedulesAndEphemeridesTitle(perso), () => <WorkSchedulesManager ephemeridesOnly={ephemeridesOnly} />, 'lg');
}

/**
 * Opens the form of a schedule (créneau or éphéméride) to edit it, in the side panel: from its table, and from the
 * calendar for a period of whole days (changed as a whole, no scope to choose).
 * @param {WorkSchedule} schedule Schedule.
 * @returns {void}
 */
export function openScheduleForm(schedule: WorkSchedule): void {
  openFormPanel(`Modifier « ${schedule.label} »`, (close) => <ScheduleForm schedule={schedule} ephemeris={schedule.ephemeris} onDone={close} />, 'lg');
}
