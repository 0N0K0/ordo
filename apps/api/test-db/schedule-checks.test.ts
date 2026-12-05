import { beforeEach, describe, expect, it } from 'vitest';
import { updateWorkSchedule } from '../src/services/calendar/work-schedules';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, rule, taskFactory, workScheduleFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Checks of the API on schedules and conditions (`docs/business-rules/activities/calendar.md`): hours of two cases
// overlapping on a day of their rule, however far, and the schedules kept out of the free time.

let workspace: WorkspaceScope;

/**
 * Condition « hors de tous les créneaux sauf … ».
 * @param {string[]} ids Schedules kept out.
 * @returns {object} Condition.
 */
const freeTimeBut = (ids: string[]) => ({ type: 'group' as const, id: 'g', combinator: 'and' as const, children: [{ type: 'condition' as const, id: 'c', field: 'freeTime' as const, operator: 'notIn' as const, value: ids }] });

/** Every Monday 09:00–12:00. */
const MONDAYS = { start: null, rule: rule({ weekdays: [1] }), times: { allDay: false, ranges: [{ start: '09:00', end: '12:00' }] } };

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 8));
  workspace = await freshWorkspace();
});

describe('chevauchements entre les cas d’un créneau', () => {
  it('refuses a case whose hours overlap those of another on a day far ahead, nothing saved', async () => {
    const schedule = await runInWorkspace(workspace, () => workScheduleFactory.create({ label: 'Travail', startDate: '2026-11-02', cases: [MONDAYS] }));
    // 7 June 2027 is a Monday: 11:00–13:00 that day overlaps 09:00–12:00.
    const yearly = { start: '2027-06-07', rule: rule({ frequency: 'YEARLY' }), times: { allDay: false, ranges: [{ start: '11:00', end: '13:00' }] } };
    await expect(runInWorkspace(workspace, () => updateWorkSchedule(schedule.id, { cases: [MONDAYS, yearly] }))).rejects.toThrow('Des horaires se chevauchent.');
    const later = { ...yearly, times: { allDay: false, ranges: [{ start: '12:00', end: '13:00' }] } };
    await expect(runInWorkspace(workspace, () => updateWorkSchedule(schedule.id, { cases: [MONDAYS, later] }))).resolves.toBeTruthy();
  });

  it('refuses a new schedule whose night runs into the hours of another case', async () => {
    const sundayNight = { start: null, rule: rule({ weekdays: [7] }), times: { allDay: false, ranges: [{ start: '22:00', end: '10:00', days: 1 }] } };
    await expect(runInWorkspace(workspace, () => workScheduleFactory.create({ label: 'Garde', startDate: '2026-11-02', cases: [MONDAYS, sundayNight] }))).rejects.toThrow('Des horaires se chevauchent.');
  });
});

describe('temps libre', () => {
  it('keeps out of it schedules of the workspace only, never an éphéméride', async () => {
    const own = await runInWorkspace(workspace, () => workScheduleFactory.create({ label: 'Travail', startDate: '2026-11-02', cases: [MONDAYS] }));
    const ephemeris = await runInWorkspace(workspace, () => workScheduleFactory.create({ label: 'Vacances', startDate: '2026-12-19', endDate: '2027-01-03', cases: [MONDAYS], ephemeris: true }));
    await expect(runInWorkspace(workspace, () => taskFactory.create({ label: 'Lire', slotCondition: freeTimeBut([own.id]) }))).resolves.toBeTruthy();
    await expect(runInWorkspace(workspace, () => taskFactory.create({ label: 'Ranger', slotCondition: freeTimeBut([ephemeris.id]) }))).rejects.toThrow('Le temps libre ne peut garder que des créneaux de cet espace.');
  });
});
