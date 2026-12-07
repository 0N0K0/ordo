import { beforeEach, describe, expect, it } from 'vitest';
import { formatOptionalDay } from '@ordo/shared';
import { prisma } from '../src/db';
import { remapOccurrenceRows } from '../src/services/core/occurrence-rows';
import { checklist, setSheetLinks } from '../src/services/shopping/sheets';
import { updateTimeEntry } from '../src/services/tasks/time-entries';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { calendarEventFactory, parisAt, rule, timeEntryFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// What an occurrence of an event holds once (`docs/business-rules/activities/calendar.md`, `supplies/sheets.md`): the
// link of a time with it (moved to a day the time is already on, the link moved is the same link twice, and goes), the
// checklist of a one-off event (its single occurrence, whatever day is asked).

let workspace: WorkspaceScope;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 8));
  workspace = await freshWorkspace();
});

describe('liens d’un temps avec les occurrences d’un évènement', () => {
  it('moved to an occurrence the time is already on: the link moved goes', async () => {
    const input = calendarEventFactory.build({ label: 'Atelier', startDate: '2026-11-02', startTime: '09:00', endDate: '2026-11-02', endTime: '10:00', recurrence: rule({ weekdays: [1] }), reminders: [] });
    const { id } = await runInWorkspace(workspace, () => calendarEventFactory.create(input));
    const time = await runInWorkspace(workspace, () =>
      timeEntryFactory.create({ events: [{ eventId: id, occurrenceDate: '2026-11-02' }, { eventId: id, occurrenceDate: '2026-11-09' }] } as Parameters<typeof timeEntryFactory.create>[0]),
    );
    // The occurrence of the 2nd moved to the 9th (its rows follow it).
    await runInWorkspace(workspace, () => remapOccurrenceRows('eventId', id, (date) => (date === '2026-11-02' ? '2026-11-09' : undefined)));
    const links = await runInWorkspace(workspace, () => prisma.timeEntryEvent.findMany({ where: { timeEntryId: time.id } }));
    expect(links.map((link) => formatOptionalDay(link.occurrenceDate))).toEqual(['2026-11-09']);
  });

  it('a time saved again with the same events keeps its links', async () => {
    const input = calendarEventFactory.build({ label: 'Atelier', startDate: '2026-11-02', startTime: '09:00', endDate: '2026-11-02', endTime: '10:00', recurrence: rule({ weekdays: [1] }), reminders: [] });
    const { id } = await runInWorkspace(workspace, () => calendarEventFactory.create(input));
    const events = [{ eventId: id, occurrenceDate: '2026-11-02' }];
    const time = await runInWorkspace(workspace, () => timeEntryFactory.create({ events } as Parameters<typeof timeEntryFactory.create>[0]));
    await runInWorkspace(workspace, () => updateTimeEntry(time.id, { events }));
    expect(await runInWorkspace(workspace, () => prisma.timeEntryEvent.count({ where: { timeEntryId: time.id } }))).toBe(1);
  });

  it('one checklist for a one-off event, whatever day is asked', async () => {
    const input = calendarEventFactory.build({ label: 'Déménagement', startDate: '2026-11-07', startTime: null, endDate: '2026-11-07', endTime: null, allDay: true, recurrence: null, reminders: [] });
    const { id } = await runInWorkspace(workspace, () => calendarEventFactory.create(input));
    await runInWorkspace(workspace, async () => {
      const sheet = await prisma.sheet.create({ data: { label: 'Cartons' } });
      await prisma.sheetItem.create({ data: { sheetId: sheet.id, label: 'Scotch' } });
      await setSheetLinks({ eventId: id }, [{ sheetId: sheet.id, multiplier: 1 }]);
    });
    const first = await runInWorkspace(workspace, () => checklist({ eventId: id, occurrenceDate: '2026-11-07' }));
    // Its date changed in between: the same list.
    const again = await runInWorkspace(workspace, () => checklist({ eventId: id, occurrenceDate: '2026-11-14' }));
    expect(again?.id).toBe(first?.id);
    expect(first?.occurrenceDate).toBeNull();
  });
});
