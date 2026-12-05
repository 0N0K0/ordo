import { beforeEach, describe, expect, it } from 'vitest';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { calendarEventFactory, parisAt, routineFactory, rule } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Routines linked to an event (`docs/business-rules/activities/calendar.md`): on a day of the event, the day after
// its first day included when the « Horaires » of that day are a night.

let workspace: WorkspaceScope;
let routineId: string;

/** Every day 09:00–10:00, a night on Thursdays (22:00–01:00), from Monday 2 November 2026. */
const NIGHTLY = {
  label: 'Garde de nuit',
  startDate: '2026-11-05',
  endDate: '2026-11-05',
  startTime: '09:00',
  endTime: '10:00',
  recurrence: rule({ frequency: 'DAILY' }),
  weekdayHours: [{ weekdays: [4], startTime: '22:00', endTime: '01:00' }],
};

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 8));
  workspace = await freshWorkspace();
  routineId = (await runInWorkspace(workspace, () => routineFactory.create({ label: 'Faire la ronde', startDate: '2026-11-02', recurrence: rule({ frequency: 'DAILY' }) }))).id;
});

describe('routines rattachées à un évènement', () => {
  it('takes a routine of the day after a night of the event', async () => {
    const event = await runInWorkspace(workspace, () => calendarEventFactory.create({ ...NIGHTLY, routineLinks: [{ routineId, date: '2026-11-06' }] }));
    expect(event.id).toBeTruthy();
  });

  it('refuses a routine of a day after its hours', async () => {
    await expect(runInWorkspace(workspace, () => calendarEventFactory.create({ ...NIGHTLY, startDate: '2026-11-04', endDate: '2026-11-04', routineLinks: [{ routineId, date: '2026-11-05' }] }))).rejects.toThrow('Une routine rattachée doit l’être un jour de l’évènement.');
  });
});
