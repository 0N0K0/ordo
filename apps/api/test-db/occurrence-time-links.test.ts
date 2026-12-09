import { beforeEach, describe, expect, it } from 'vitest';
import { formatDay, formatOptionalDay, parseDay } from '@ordo/shared';
import { prisma } from '../src/db';
import { remapOccurrenceRows } from '../src/services/calendar/occurrence-rows';
import { checklist, setSheetLinks } from '../src/services/shopping/sheets';
import { updateTimeEntry } from '../src/services/tasks/time-entries';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { calendarEventFactory, parisAt, routineFactory, rule, timeEntryFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// What an occurrence of an event holds once (`docs/business-rules/activities/calendar.md`, `supplies/sheets.md`): the
// link of a time with it (moved to a day the time is already on, the link moved is the same link twice, and goes), the
// checklist of a one-off event (its single occurrence, whatever day is asked); the link of a routine with an event (one
// per occurrence of the routine and event: moved to a day that already has it, it stays where it is).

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

describe('liens d’une routine avec des évènements', () => {
  it('moved to a day that already has a link with the same event: the link stays on its day', async () => {
    const input = calendarEventFactory.build({ label: 'Atelier', startDate: '2026-11-02', startTime: '09:00', endDate: '2026-11-02', endTime: '10:00', recurrence: rule({ frequency: 'DAILY' }), reminders: [] });
    const { id: eventId } = await runInWorkspace(workspace, () => calendarEventFactory.create(input));
    const { id: routineId } = await runInWorkspace(workspace, () => routineFactory.create({ label: 'Préparer la salle', startDate: '2026-11-02', recurrence: rule({ frequency: 'DAILY' }) }));
    await runInWorkspace(workspace, () =>
      prisma.calendarEventRoutine.createMany({
        data: [
          { eventId, routineId, date: parseDay('2026-11-03') },
          { eventId, routineId, date: parseDay('2026-11-04') },
        ],
      }),
    );
    // The occurrence of the routine of the 3rd moved to the 4th (its rows follow it), where the link already is.
    await runInWorkspace(workspace, () => remapOccurrenceRows('routineId', routineId, (date) => (date === '2026-11-03' ? '2026-11-04' : undefined)));
    const links = await runInWorkspace(workspace, () => prisma.calendarEventRoutine.findMany({ where: { routineId }, orderBy: { date: 'asc' } }));
    expect(links.map((link) => formatDay(link.date))).toEqual(['2026-11-03', '2026-11-04']);
  });
});
