import { blockingEvent, DEFAULT_RECURRENCE, eventRings, occurrenceDates, parseDay, type Recurrence } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import type { CalendarEventException } from '../src/generated/prisma/client';
import { eventRule, exceptionRowOn, toOccurrence, type EventWithRelations } from '../src/services/calendar/calendar-events';
import { eventLines, type ExportedEvent } from '../src/services/calendar/calendar-ics';

/** Monday and Thursday every week. */
const MON_THU: Recurrence = { ...DEFAULT_RECURRENCE, frequency: 'WEEKLY', weekdays: [1, 4] };

/**
 * Row of the table of the exceptions of an event.
 * @param {string} date Day of its rule.
 * @param {Partial<CalendarEventException>} fields Its own fields.
 * @returns {CalendarEventException} Row.
 */
const exception = (date: string, fields: Partial<CalendarEventException>): CalendarEventException => ({
  id: `x-${date}`,
  eventId: 'ev',
  date: parseDay(date),
  to: null,
  reason: null,
  cancelled: false,
  calledOff: false,
  label: null,
  description: null,
  location: null,
  locationLat: null,
  locationLon: null,
  links: null,
  allDay: null,
  startDate: null,
  startTime: null,
  endDate: null,
  endTime: null,
  travelBefore: null,
  travelAfter: null,
  workspaceId: 'w',
  ...fields,
});

/**
 * A course from Monday 2 November 2026, on Monday 18:00–19:00 and Thursday 19:00–20:30, with the rows of its table.
 * @param {CalendarEventException[]} exceptions Rows.
 * @param {Partial<EventWithRelations>} [fields] Other fields. Optional.
 * @returns {ExportedEvent} Event.
 */
const course = (exceptions: CalendarEventException[], fields: Partial<EventWithRelations> = {}): ExportedEvent =>
  ({
    id: 'ev',
    label: 'Cours',
    description: null,
    location: null,
    locationLat: null,
    locationLon: null,
    links: [],
    allDay: false,
    startDate: parseDay('2026-11-02'),
    startTime: '18:00',
    endDate: parseDay('2026-11-02'),
    endTime: '19:00',
    weekdayHours: [{ weekdays: [4], startTime: '19:00', endTime: '20:30' }],
    recurrence: { ...MON_THU, count: 6 },
    reminders: [{ before: 15, at: null }],
    travelBefore: 0,
    travelAfter: 0,
    projectId: null,
    calendarId: 'cal',
    calledOff: false,
    busy: true,
    archivedAt: null,
    postponedFromId: null,
    postponedFromDate: null,
    updatedAt: new Date('2026-11-01T00:00:00Z'),
    createdAt: new Date('2026-11-01T00:00:00Z'),
    workspaceId: 'w',
    exceptions,
    contributors: [],
    relations: [],
    beneficiaries: [],
    beneficiaryRelations: [],
    categories: [],
    tasks: [],
    libraryDocuments: [],
    projectResources: [],
    savedCountdowns: [],
    routineLinks: [],
    postponedFrom: null,
    postponements: [],
    timeEntryLinks: [],
    ...fields,
  }) as unknown as ExportedEvent;

/**
 * Occurrences of an event as the agenda shows them.
 * @param {ExportedEvent} item Event.
 * @returns {ReturnType<typeof toOccurrence>[]} Occurrences.
 */
const occurrences = (item: ExportedEvent) =>
  occurrenceDates(eventRule(item)!, '2026-11-02', '2026-11-02', '2026-12-31')
    .map((date) => ({ date, change: exceptionRowOn(item.exceptions, date) }))
    .filter(({ change }) => !change?.cancelled)
    .map(({ date, change }) => toOccurrence(item, date, change));

describe('hours of an event by weekday', () => {
  it('each occurrence at the hours of its weekday (Monday / Thursday), its series hours given apart', () => {
    const shown = occurrences(course([]));
    expect(shown.map((item) => [item.startDate, item.startTime, item.endTime])).toEqual([
      ['2026-11-02', '18:00', '19:00'],
      ['2026-11-05', '19:00', '20:30'],
      ['2026-11-09', '18:00', '19:00'],
      ['2026-11-12', '19:00', '20:30'],
      ['2026-11-16', '18:00', '19:00'],
      ['2026-11-19', '19:00', '20:30'],
    ]);
    expect(shown[1].end.toISOString()).toBe('2026-11-05T19:30:00.000Z');
    expect(shown[1].seriesHours).toEqual({ startTime: '18:00', endTime: '19:00', weekdayHours: [{ weekdays: [4], startTime: '19:00', endTime: '20:30' }] });
  });

  it('every 2 weeks: the same hours by weekday', () => {
    const shown = occurrences(course([], { recurrence: { ...MON_THU, interval: 2, count: 4 } }));
    expect(shown.map((item) => [item.startDate, item.startTime])).toEqual([
      ['2026-11-02', '18:00'],
      ['2026-11-05', '19:00'],
      ['2026-11-16', '18:00'],
      ['2026-11-19', '19:00'],
    ]);
  });

  it('an occurrence changed alone keeps its own hours; a period « annulée » or a day of it at the hours of its weekday', () => {
    const shown = occurrences(
      course([
        exception('2026-11-05', { allDay: false, startDate: parseDay('2026-11-05'), startTime: '08:00', endDate: parseDay('2026-11-05'), endTime: '09:00' }),
        exception('2026-11-09', { to: parseDay('2026-11-12'), calledOff: true }),
      ]),
    );
    expect(shown.slice(1, 4).map((item) => [item.startDate, item.startTime, item.endTime, item.calledOff])).toEqual([
      ['2026-11-05', '08:00', '09:00', false],
      ['2026-11-09', '18:00', '19:00', true],
      ['2026-11-12', '19:00', '20:30', true],
    ]);
    // Its series that day: the Thursday hours.
    expect(shown[1].series).toMatchObject({ startTime: '19:00', endTime: '20:30' });
  });

  it('reminders and busy time at the hours of the day', () => {
    const shown = occurrences(course([]));
    const thursday = eventRings(shown).find((ring) => ring.occurrence.startDate === '2026-11-05');
    // 15 min before 19:00 Paris (18:00 UTC).
    expect(thursday?.at.toISOString()).toBe('2026-11-05T17:45:00.000Z');
    const busy = shown.map((item) => ({ ...item, contributorIds: [], taskIds: [] }));
    // Thursday 18:30 Paris: free (the Thursday course starts at 19:00); 19:30: busy.
    expect(blockingEvent(busy, { assigneeIds: [] }, 'me', new Date('2026-11-05T17:30:00Z'), '2026-11-05')).toBeUndefined();
    expect(blockingEvent(busy, { assigneeIds: [] }, 'me', new Date('2026-11-05T18:30:00Z'), '2026-11-05')?.label).toBe('Cours');
  });

  it('iCalendar: one VEVENT per line of hours, each on its weekdays, its exceptions in the VEVENT of their weekday', () => {
    const lines = eventLines(
      course([exception('2026-11-09', { cancelled: true }), exception('2026-11-12', { calledOff: true, allDay: false, startDate: parseDay('2026-11-12'), startTime: '19:00', endDate: parseDay('2026-11-12'), endTime: '20:30' })]),
      new Date('2026-11-01T00:00:00Z'),
    );
    const blocks = lines.join('\n').split('BEGIN:VEVENT').slice(1);
    const [monday, thursday, changed] = blocks;
    expect(blocks).toHaveLength(3);
    expect(monday).toContain('UID:ev@ordo');
    expect(monday).toContain('DTSTART;TZID=Europe/Paris:20261102T180000');
    expect(monday).toContain('BYDAY=MO;');
    expect(monday).toContain('EXDATE;TZID=Europe/Paris:20261109T180000');
    expect(thursday).toContain('UID:ev-2@ordo');
    expect(thursday).toContain('DTSTART;TZID=Europe/Paris:20261105T190000');
    expect(thursday).toContain('DTEND;TZID=Europe/Paris:20261105T203000');
    expect(thursday).toContain('BYDAY=TH;');
    expect(thursday).not.toContain('EXDATE');
    // « 6 fois », one deleted and one cancelled taking no place: the same end for both, its last occurrence (Thursday
    // 26 November).
    expect(monday).toContain('UNTIL=20261126T225900Z');
    expect(thursday).toContain('UNTIL=20261126T225900Z');
    expect(changed).toContain('UID:ev-2@ordo');
    expect(changed).toContain('RECURRENCE-ID;TZID=Europe/Paris:20261112T190000');
  });

  it('iCalendar: without other hours, a single VEVENT', () => {
    const lines = eventLines(course([], { weekdayHours: null }), new Date('2026-11-01T00:00:00Z'));
    expect(lines.filter((line) => line === 'BEGIN:VEVENT')).toHaveLength(1);
    expect(lines).toContain('UID:ev@ordo');
  });

  it('a night on a line: its occurrences end the next day, reminders from the end and busy time follow', () => {
    const night = course([], { weekdayHours: [{ weekdays: [4], startTime: '22:00', endTime: '01:00' }], reminders: [{ before: 10, at: null, anchor: 'end' }] } as Partial<EventWithRelations>);
    const shown = occurrences(night);
    expect(shown.slice(0, 2).map((item) => [item.startDate, item.startTime, item.endDate, item.endTime])).toEqual([
      ['2026-11-02', '18:00', '2026-11-02', '19:00'],
      ['2026-11-05', '22:00', '2026-11-06', '01:00'],
    ]);
    expect(shown[1].end.toISOString()).toBe('2026-11-06T00:00:00.000Z');
    // 10 min before its end, Friday 00:50 Paris.
    expect(eventRings(shown).find((ring) => ring.occurrence.startDate === '2026-11-05')?.at.toISOString()).toBe('2026-11-05T23:50:00.000Z');
    const busy = shown.map((item) => ({ ...item, contributorIds: [], taskIds: [] }));
    expect(blockingEvent(busy, { assigneeIds: [] }, 'me', new Date('2026-11-05T23:30:00Z'), '2026-11-06')?.label).toBe('Cours');
  });

  it('iCalendar: the VEVENT of a night line ends the next day', () => {
    const night = course([], { weekdayHours: [{ weekdays: [4], startTime: '22:00', endTime: '01:00' }] } as Partial<EventWithRelations>);
    const [monday, thursday] = eventLines(night, new Date('2026-11-01T00:00:00Z')).join('\n').split('BEGIN:VEVENT').slice(1);
    expect(monday).toContain('DTEND;TZID=Europe/Paris:20261102T190000');
    expect(thursday).toContain('DTSTART;TZID=Europe/Paris:20261105T220000');
    expect(thursday).toContain('DTEND;TZID=Europe/Paris:20261106T010000');
  });

  it('a period « modifiée » with night hours of its own ends the next day; with day hours, the same day', () => {
    const shown = occurrences(
      course([
        exception('2026-11-09', { to: parseDay('2026-11-12'), allDay: false, startTime: '23:00', endTime: '00:30' }),
        exception('2026-11-16', { to: parseDay('2026-11-19'), allDay: false, startTime: '08:00', endTime: '09:00' }),
      ]),
    );
    expect(shown.slice(2, 6).map((item) => [item.startDate, item.startTime, item.endDate, item.endTime])).toEqual([
      ['2026-11-09', '23:00', '2026-11-10', '00:30'],
      ['2026-11-12', '23:00', '2026-11-13', '00:30'],
      ['2026-11-16', '08:00', '2026-11-16', '09:00'],
      ['2026-11-19', '08:00', '2026-11-19', '09:00'],
    ]);
  });
});

