import { beforeEach, describe, expect, it } from 'vitest';
import type { CalendarEventInput } from '@ordo/shared';
import { prisma } from '../src/db';
import { updateCalendarEvent } from '../src/services/calendar/calendar-events';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { calendarEventFactory, parisAt, routineFactory, rule } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Routine links of a day showing several occurrences of an event (`docs/business-rules/activities/calendar.md`): lost,
// and counted in the confirmation, when every one of them is lost by a change of the series.

let workspace: WorkspaceScope;

/** Every Monday 09:30–10:00 from Monday 2 November 2026. */
const MEETING: CalendarEventInput = calendarEventFactory.build({ label: 'Point équipe', startDate: '2026-11-02', startTime: '09:30', endDate: '2026-11-02', endTime: '10:00', recurrence: rule({ weekdays: [1] }), reminders: [] });

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 8));
  workspace = await freshWorkspace();
});

describe('liens de routines perdus avec plusieurs occurrences', () => {
  it('counts and takes the link of a day whose occurrences are all lost', async () => {
    const { id } = await runInWorkspace(workspace, () => calendarEventFactory.create(MEETING));
    const routineId = (await runInWorkspace(workspace, () => routineFactory.create({ label: 'Préparer la salle', startDate: '2026-11-02', recurrence: rule({ frequency: 'DAILY' }) }))).id;
    // The occurrence of 9 November moved to the 16th, kept apart: the 16th shows two occurrences.
    await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...MEETING, startDate: '2026-11-16', endDate: '2026-11-16', startTime: '11:00', endTime: '11:30' }, 'THIS', '2026-11-09'));
    await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...MEETING, startDate: '2026-11-16', endDate: '2026-11-16', routineLinks: [{ routineId, date: '2026-11-16' }] }, 'THIS', '2026-11-16'));
    expect(await runInWorkspace(workspace, () => prisma.calendarEventRoutine.count({ where: { eventId: id } }))).toBe(1);
    // Ending on 8 November: both are lost, the link with them.
    const ended = { ...MEETING, recurrence: rule({ weekdays: [1], until: '2026-11-08' }) };
    await expect(runInWorkspace(workspace, () => updateCalendarEvent(id, ended, 'ALL', '2026-11-02', false))).rejects.toThrow('confirmez pour continuer');
    await runInWorkspace(workspace, () => updateCalendarEvent(id, ended, 'ALL', '2026-11-02', true));
    expect(await runInWorkspace(workspace, () => prisma.calendarEventRoutine.count({ where: { eventId: id } }))).toBe(0);
  });
});
