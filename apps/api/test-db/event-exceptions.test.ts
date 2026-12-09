import { beforeEach, describe, expect, it } from 'vitest';
import { formatDay, type CalendarEventInput } from '@ordo/shared';
import { prisma } from '../src/db';
import { deleteCalendarEvent, eventOccurrences, updateCalendarEvent } from '../src/services/calendar/calendar-events';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { calendarEventFactory, parisAt, rule } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Exceptions of a recurring event (`docs/business-rules/activities/calendar.md`, « Portées d’un évènement récurrent »):
// « Cette occurrence », « Celle-ci et les suivantes », « Toutes », written in `CalendarEventException` (one row per
// event and day) by the services, read back by the occurrences of the agenda.

let workspace: WorkspaceScope;

/** The team meeting of the fixtures: every Monday 09:30–10:00 from Monday 2 November 2026, in the room « Salle Ada ». */
const meeting = (): CalendarEventInput =>
  calendarEventFactory.build({
    label: 'Point équipe',
    description: null,
    location: 'Salle Ada',
    links: [],
    startDate: '2026-11-02',
    startTime: '09:30',
    endDate: '2026-11-02',
    endTime: '10:00',
    recurrence: rule({ weekdays: [1] }),
    reminders: [],
  });

/**
 * Creates the meeting, in the workspace of the test.
 * @returns {Promise<{ id: string, input: CalendarEventInput }>} Event and its input.
 */
async function createMeeting(): Promise<{ id: string; input: CalendarEventInput }> {
  const input = meeting();
  const { id } = await runInWorkspace(workspace, () => calendarEventFactory.create(input));
  return { id, input };
}

/**
 * Occurrences of the agenda between two days, by their start day: their label.
 * @param {string} from First day.
 * @param {string} to Last day.
 * @returns {Promise<Record<string, string>>} Label by start day.
 */
async function labelsBetween(from: string, to: string): Promise<Record<string, string>> {
  const occurrences = await runInWorkspace(workspace, () => eventOccurrences(from, to));
  return Object.fromEntries(occurrences.map((occurrence) => [occurrence.startDate, occurrence.label]));
}

/**
 * Exception rows of an event, by the day of its rule.
 * @param {string} eventId Event.
 * @returns {Promise<object[]>} Rows.
 */
const exceptionRows = (eventId: string) => runInWorkspace(workspace, () => prisma.calendarEventException.findMany({ where: { eventId }, orderBy: { date: 'asc' } }));

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 8));
  workspace = await freshWorkspace();
});

describe('Cette occurrence (THIS)', () => {
  it('moves one occurrence to another day and hour: a row of the table, the series unchanged', async () => {
    const { id, input } = await createMeeting();
    await runInWorkspace(workspace, () =>
      updateCalendarEvent(id, { ...input, label: 'Point équipe (décalé au mardi)', startDate: '2026-11-10', startTime: '11:00', endDate: '2026-11-10', endTime: '11:30' }, 'THIS', '2026-11-09'),
    );
    const rows = await exceptionRows(id);
    expect(rows).toHaveLength(1);
    expect(formatDay(rows[0].date)).toBe('2026-11-09');
    expect(formatDay(rows[0].startDate!)).toBe('2026-11-10');
    expect(await labelsBetween('2026-11-02', '2026-11-22')).toEqual({ '2026-11-02': 'Point équipe', '2026-11-10': 'Point équipe (décalé au mardi)', '2026-11-16': 'Point équipe' });
  });

  it('changes the same occurrence twice: still one row for that day (unique per event and day)', async () => {
    const { id, input } = await createMeeting();
    await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...input, startDate: '2026-11-09', endDate: '2026-11-09', startTime: '11:00', endTime: '11:30' }, 'THIS', '2026-11-09'));
    await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...input, startDate: '2026-11-09', endDate: '2026-11-09', startTime: '14:00', endTime: '14:30' }, 'THIS', '2026-11-09'));
    const rows = await exceptionRows(id);
    expect(rows).toHaveLength(1);
    expect(rows[0].startTime).toBe('14:00');
  });

  it('refuses a field of the whole series, nothing written', async () => {
    const { id, input } = await createMeeting();
    await expect(runInWorkspace(workspace, () => updateCalendarEvent(id, { ...input, busy: false }, 'THIS', '2026-11-09'))).rejects.toThrow('Ce champ vaut pour toute la série');
    expect(await exceptionRows(id)).toHaveLength(0);
  });

  it('refuses a day that is not an occurrence of the rule', async () => {
    const { id, input } = await createMeeting();
    await expect(runInWorkspace(workspace, () => updateCalendarEvent(id, input, 'THIS', '2026-11-10'))).rejects.toThrow('Occurrence introuvable.');
  });

  it('deletes one occurrence: a row « supprimée », not shown any more', async () => {
    const { id } = await createMeeting();
    await runInWorkspace(workspace, () => deleteCalendarEvent(id, 'THIS', '2026-11-16'));
    const rows = await exceptionRows(id);
    expect(rows.map((row) => [formatDay(row.date), row.cancelled])).toEqual([['2026-11-16', true]]);
    expect(Object.keys(await labelsBetween('2026-11-09', '2026-11-22'))).toEqual(['2026-11-09']);
  });
});

describe('Celle-ci et les suivantes (FOLLOWING)', () => {
  it('ends the series the day before and starts a new one with the change', async () => {
    const { id, input } = await createMeeting();
    const next = await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...input, label: 'Point d’équipe', startDate: '2026-11-16', endDate: '2026-11-16' }, 'FOLLOWING', '2026-11-16'));
    expect(next.id).not.toBe(id);
    const before = await runInWorkspace(workspace, () => prisma.calendarEvent.findUniqueOrThrow({ where: { id } }));
    expect((before.recurrence as { until: string | null }).until).toBe('2026-11-15');
    expect(await labelsBetween('2026-11-02', '2026-11-29')).toEqual({
      '2026-11-02': 'Point équipe',
      '2026-11-09': 'Point équipe',
      '2026-11-16': 'Point d’équipe',
      '2026-11-23': 'Point d’équipe',
    });
  });

  it('takes the occurrences changed alone from the cut to the new series, leaves those before it', async () => {
    const { id, input } = await createMeeting();
    await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...input, startDate: '2026-11-09', endDate: '2026-11-09', startTime: '11:00', endTime: '11:30' }, 'THIS', '2026-11-09'));
    await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...input, startDate: '2026-11-23', endDate: '2026-11-23', startTime: '11:00', endTime: '11:30' }, 'THIS', '2026-11-23'));
    const next = await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...input, label: 'Point d’équipe', startDate: '2026-11-16', endDate: '2026-11-16' }, 'FOLLOWING', '2026-11-16'));
    expect((await exceptionRows(id)).map((row) => formatDay(row.date))).toEqual(['2026-11-09']);
    expect((await exceptionRows(next.id)).map((row) => formatDay(row.date))).toEqual(['2026-11-23']);
  });
});

describe('Celle-ci et les suivantes (FOLLOWING), une période à cheval sur la coupe', () => {
  /**
   * Creates the meeting with a period « annulée », written as its list of exceptions does.
   * @param {string} date First day.
   * @param {string} to Last day.
   * @returns {Promise<{ id: string, input: CalendarEventInput }>} Event and its input.
   */
  const meetingCalledOff = async (date: string, to: string) => {
    const input = meeting();
    const { id } = await runInWorkspace(workspace, () => calendarEventFactory.create(input, { transient: { written: [{ date, to, kind: 'CANCELLED', reason: 'Congés' }] } }));
    return { id, input };
  };

  /**
   * Exception rows of an event as days: first day, last day (none: that day only), « annulée ».
   * @param {string} id Event.
   * @returns {Promise<[string, string | null, boolean][]>} Rows.
   */
  const periods = async (id: string) => (await exceptionRows(id)).map((row) => [formatDay(row.date), row.to && formatDay(row.to), row.calledOff]);

  it('ends the period the day before the cut, a new row of the new series starting on the cut day', async () => {
    const { id, input } = await meetingCalledOff('2026-11-09', '2026-11-30');
    const next = await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...input, label: 'Point d’équipe', startDate: '2026-11-16', endDate: '2026-11-16' }, 'FOLLOWING', '2026-11-16'));
    expect(await periods(id)).toEqual([['2026-11-09', '2026-11-15', true]]);
    expect(await periods(next.id)).toEqual([['2026-11-16', '2026-11-30', true]]);
  });

  it('a part of one day left from the cut: that day, `to` null', async () => {
    const { id, input } = await meetingCalledOff('2026-11-09', '2026-11-16');
    const next = await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...input, label: 'Point d’équipe', startDate: '2026-11-16', endDate: '2026-11-16' }, 'FOLLOWING', '2026-11-16'));
    expect(await periods(id)).toEqual([['2026-11-09', '2026-11-15', true]]);
    expect(await periods(next.id)).toEqual([['2026-11-16', null, true]]);
  });
});

describe('Toutes les occurrences (ALL)', () => {
  it('moves the whole series by the days its occurrence moves, its rule and its exceptions with it', async () => {
    const { id, input } = await createMeeting();
    await runInWorkspace(workspace, () => deleteCalendarEvent(id, 'THIS', '2026-11-16'));
    await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...input, startDate: '2026-11-10', endDate: '2026-11-10' }, 'ALL', '2026-11-09'));
    const event = await runInWorkspace(workspace, () => prisma.calendarEvent.findUniqueOrThrow({ where: { id } }));
    expect(formatDay(event.startDate)).toBe('2026-11-03');
    expect((event.recurrence as { weekdays: number[] }).weekdays).toEqual([2]);
    expect((await exceptionRows(id)).map((row) => [formatDay(row.date), row.cancelled])).toEqual([['2026-11-17', true]]);
    expect(Object.keys(await labelsBetween('2026-11-02', '2026-11-29'))).toEqual(['2026-11-03', '2026-11-10', '2026-11-24']);
  });

  it('changes the label of every occurrence, and of those changed alone', async () => {
    const { id, input } = await createMeeting();
    await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...input, startDate: '2026-11-09', endDate: '2026-11-09', startTime: '11:00', endTime: '11:30' }, 'THIS', '2026-11-09'));
    await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...input, label: 'Réunion d’équipe' }, 'ALL', '2026-11-02'));
    expect(new Set(Object.values(await labelsBetween('2026-11-02', '2026-11-22')))).toEqual(new Set(['Réunion d’équipe']));
  });

  it('removes the exceptions that are no longer days of its rule: none found again later', async () => {
    const { id, input } = await createMeeting();
    await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...input, startDate: '2026-11-16', endDate: '2026-11-16', startTime: '11:00', endTime: '11:30' }, 'THIS', '2026-11-16'));
    expect(await exceptionRows(id)).toHaveLength(1);
    // Ending on 8 November: the 16th is no longer a day of the rule.
    await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...input, recurrence: rule({ weekdays: [1], until: '2026-11-08' }) }, 'ALL', '2026-11-02', true));
    expect(await exceptionRows(id)).toEqual([]);
    // Without end again: the 16th at its usual hours.
    await runInWorkspace(workspace, () => updateCalendarEvent(id, input, 'ALL', '2026-11-02', true));
    expect((await runInWorkspace(workspace, () => eventOccurrences('2026-11-16', '2026-11-16')))[0]).toMatchObject({ startTime: '09:30' });
  });
});
