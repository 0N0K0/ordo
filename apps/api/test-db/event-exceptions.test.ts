import { beforeEach, describe, expect, it } from 'vitest';
import { formatDay, type CalendarEventInput } from '@ordo/shared';
import { prisma } from '../src/db';
import { deleteCalendarEvent, eventOccurrences, updateCalendarEvent, type EventExceptionsChange } from '../src/services/calendar/calendar-events';
import { addComment } from '../src/services/core/comments';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { calendarEventFactory, parisAt, routineFactory, rule, timeEntryFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Exceptions of a recurring event (`docs/business-rules/activities/calendar.md`, « Portées d’un évènement récurrent »):
// « Cette occurrence », « Celle-ci et les suivantes », « Toutes », written in `CalendarEventException` (one row per
// event and day) by the services, read back by the occurrences of the agenda; restored and changed from the list of
// the exceptions with the save of the series (`restoreEventException`, `changeEventException`), with what their
// occurrences hold (comments, times, routine links).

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

describe('liste des exceptions : rétablir et modifier avec l’enregistrement de la série', () => {
  /**
   * Saves the series as it is (`ALL` from its first day, no field given again: its routine links not rewritten) with
   * changes of its exceptions, as its list of exceptions does.
   * @param {string} id Event.
   * @param {CalendarEventInput} input Series as created.
   * @param {Partial<EventExceptionsChange>} exceptions Exceptions restored and changed.
   * @param {boolean} [confirmLoss] Losses confirmed. Optional. Default = false.
   * @returns {Promise<unknown>} Event saved.
   */
  const saveExceptions = (id: string, input: CalendarEventInput, exceptions: Partial<EventExceptionsChange>, confirmLoss = false) =>
    runInWorkspace(workspace, () => updateCalendarEvent(id, input, 'ALL', '2026-11-02', confirmLoss, null, { restored: [], changed: [], written: [], ...exceptions }, new Set()));

  /**
   * A routine, from Tuesday 3 November 2026.
   * @param {number[] | null} weekdays Its days of the week; none: every day.
   * @returns {Promise<string>} Routine id.
   */
  const routine = async (weekdays: number[] | null) =>
    (await runInWorkspace(workspace, () => routineFactory.create({ label: 'Préparer la salle', startDate: '2026-11-03', recurrence: weekdays ? rule({ weekdays }) : rule({ frequency: 'DAILY' }) }))).id;

  /**
   * Routine links of an event: the day of the occurrence of the routine each one points to.
   * @param {string} eventId Event.
   * @returns {Promise<string[]>} Days.
   */
  const linkDays = async (eventId: string) =>
    (await runInWorkspace(workspace, () => prisma.calendarEventRoutine.findMany({ where: { eventId }, orderBy: { date: 'asc' } }))).map((link) => formatDay(link.date));

  /**
   * Occurrences the comments and the times of an event are on.
   * @param {string} eventId Event.
   * @returns {Promise<{ comments: (string | null)[], times: (string | null)[] }>} Days.
   */
  const heldOn = async (eventId: string) =>
    runInWorkspace(workspace, async () => ({
      comments: (await prisma.comment.findMany({ where: { eventId } })).map((comment) => comment.occurrenceDate && formatDay(comment.occurrenceDate)),
      times: (await prisma.timeEntryEvent.findMany({ where: { eventId } })).map((link) => link.occurrenceDate && formatDay(link.occurrenceDate)),
    }));

  /**
   * A comment and a time on an occurrence of an event.
   * @param {string} eventId Event.
   * @param {string} date Day of its rule.
   * @returns {Promise<void>}
   */
  const commentAndTime = async (eventId: string, date: string) => {
    await runInWorkspace(workspace, () => addComment('EVENT', eventId, 'Ordre du jour', date));
    await runInWorkspace(workspace, () => timeEntryFactory.create({ events: [{ eventId, occurrenceDate: date }] } as Parameters<typeof timeEntryFactory.create>[0]));
  };

  it('restores an occurrence moved alone: back on its day and hours, its comments and times kept, its routine link moved back with it', async () => {
    const { id, input } = await createMeeting();
    const routineId = await routine(null);
    await runInWorkspace(workspace, () =>
      updateCalendarEvent(id, { ...input, startDate: '2026-11-10', endDate: '2026-11-10', startTime: '11:00', endTime: '11:30', routineLinks: [{ routineId, date: '2026-11-10' }] }, 'THIS', '2026-11-09'),
    );
    await commentAndTime(id, '2026-11-09');
    expect(await linkDays(id)).toEqual(['2026-11-10']);

    await saveExceptions(id, input, { restored: ['2026-11-09'] });
    expect(await exceptionRows(id)).toEqual([]);
    expect((await runInWorkspace(workspace, () => eventOccurrences('2026-11-09', '2026-11-10'))).map((occurrence) => [occurrence.startDate, occurrence.startTime])).toEqual([['2026-11-09', '09:30']]);
    expect(await heldOn(id)).toEqual({ comments: ['2026-11-09'], times: ['2026-11-09'] });
    expect(await linkDays(id)).toEqual(['2026-11-09']);
  });

  it('a routine link with no occurrence of its routine on the day it goes back to: lost, confirmed first, nothing changed before', async () => {
    const { id, input } = await createMeeting();
    // On Tuesdays only: none on Monday the 9th.
    const routineId = await routine([2]);
    await runInWorkspace(workspace, () =>
      updateCalendarEvent(id, { ...input, startDate: '2026-11-10', endDate: '2026-11-10', startTime: '11:00', endTime: '11:30', routineLinks: [{ routineId, date: '2026-11-10' }] }, 'THIS', '2026-11-09'),
    );

    await expect(saveExceptions(id, input, { restored: ['2026-11-09'] })).rejects.toThrow('confirmez pour continuer');
    expect((await exceptionRows(id)).map((row) => formatDay(row.date))).toEqual(['2026-11-09']);
    expect(await linkDays(id)).toEqual(['2026-11-10']);

    await saveExceptions(id, input, { restored: ['2026-11-09'] }, true);
    expect(await exceptionRows(id)).toEqual([]);
    expect(await linkDays(id)).toEqual([]);
  });

  it('restores an occurrence deleted from a series « N fois »: the last one leaves with its comment and its time, once confirmed', async () => {
    const input = { ...meeting(), recurrence: rule({ weekdays: [1], count: 4 }) };
    const { id } = await runInWorkspace(workspace, () => calendarEventFactory.create(input));
    // The 9th deleted: the series takes the 30th instead.
    await runInWorkspace(workspace, () => deleteCalendarEvent(id, 'THIS', '2026-11-09'));
    await commentAndTime(id, '2026-11-30');
    expect(Object.keys(await labelsBetween('2026-11-02', '2026-12-06'))).toEqual(['2026-11-02', '2026-11-16', '2026-11-23', '2026-11-30']);

    await expect(saveExceptions(id, input, { restored: ['2026-11-09'] })).rejects.toThrow('confirmez pour continuer');
    expect(await heldOn(id)).toEqual({ comments: ['2026-11-30'], times: ['2026-11-30'] });

    await saveExceptions(id, input, { restored: ['2026-11-09'] }, true);
    expect(await exceptionRows(id)).toEqual([]);
    expect(Object.keys(await labelsBetween('2026-11-02', '2026-12-06'))).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']);
    expect(await heldOn(id)).toEqual({ comments: [], times: [] });
  });

  it('changes an occurrence alone from the list: its label, day, hours and reason; its comments and times stay on its day, its routine link moves with it', async () => {
    const { id, input } = await createMeeting();
    const routineId = await routine(null);
    // The routine linked to the occurrence of the 16th (a link of that day only).
    await runInWorkspace(workspace, () => updateCalendarEvent(id, { ...input, startDate: '2026-11-16', endDate: '2026-11-16', routineLinks: [{ routineId, date: '2026-11-16' }] }, 'THIS', '2026-11-16'));
    await commentAndTime(id, '2026-11-16');

    const change = { date: '2026-11-16', reason: 'Salle prise', label: 'Point équipe (mardi)', allDay: false, startDate: '2026-11-17', startTime: '14:00', endDate: '2026-11-17', endTime: '14:30' };
    await saveExceptions(id, input, { changed: [change] });
    const rows = await exceptionRows(id);
    expect(rows.map((row) => [formatDay(row.date), formatDay(row.startDate!), row.startTime, row.label, row.reason])).toEqual([['2026-11-16', '2026-11-17', '14:00', 'Point équipe (mardi)', 'Salle prise']]);
    expect(await labelsBetween('2026-11-16', '2026-11-22')).toEqual({ '2026-11-17': 'Point équipe (mardi)' });
    expect(await heldOn(id)).toEqual({ comments: ['2026-11-16'], times: ['2026-11-16'] });
    expect(await linkDays(id)).toEqual(['2026-11-17']);
  });

  it('refuses to change an occurrence deleted alone; one restored in the same save is not changed', async () => {
    const { id, input } = await createMeeting();
    await runInWorkspace(workspace, () => deleteCalendarEvent(id, 'THIS', '2026-11-16'));
    const change = { date: '2026-11-16', label: 'Point équipe (mardi)', allDay: false, startDate: '2026-11-17', startTime: '14:00', endDate: '2026-11-17', endTime: '14:30' };
    await expect(saveExceptions(id, input, { changed: [change] })).rejects.toThrow('Exception introuvable.');
    expect((await exceptionRows(id)).map((row) => [formatDay(row.date), row.cancelled])).toEqual([['2026-11-16', true]]);

    await saveExceptions(id, input, { restored: ['2026-11-16'], changed: [change] });
    expect(await exceptionRows(id)).toEqual([]);
    expect(await labelsBetween('2026-11-16', '2026-11-22')).toEqual({ '2026-11-16': 'Point équipe' });
  });
});
