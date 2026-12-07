import { calendarEventInputSchema, DEFAULT_RECURRENCE, eventRings, occurrenceDates, parseDay } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import type { CalendarEventException } from '../src/generated/prisma/client';
import { RULE_WITH_EXCEPTIONS_REFUSAL, assertRhythmsOnly } from '../src/services/core/repetition';
import { eventRule, exceptionRowOn, exceptionRowsByDay, toOccurrence, type EventWithRelations } from '../src/services/calendar/calendar-events';
import { eventLines, type ExportedEvent } from '../src/services/calendar/calendar-ics';

/**
 * Row of the table of the exceptions of an event: deleted alone, cancelled, or moved alone to other days.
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
 * A recurring event, « tous les lundis, 5 fois » from Monday 2 November 2026, 10:00–11:00 (or a night 22:00 → 02:00,
 * or all day over several days), with the rows of its table.
 * @param {readonly CalendarEventException[]} exceptions Rows.
 * @param {Partial<EventWithRelations>} [fields] Other fields. Optional.
 * @returns {ExportedEvent} Event.
 */
const event = (exceptions: CalendarEventException[], fields: Partial<EventWithRelations> = {}): ExportedEvent =>
  ({
    id: 'ev',
    label: 'Atelier',
    description: null,
    location: null,
    locationLat: null,
    locationLon: null,
    links: [],
    allDay: false,
    startDate: parseDay('2026-11-02'),
    startTime: '10:00',
    endDate: parseDay('2026-11-02'),
    endTime: '11:00',
    recurrence: { ...DEFAULT_RECURRENCE, weekdays: [1], count: 5 },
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
 * Occurrences of an event as the agenda shows them (those deleted alone left out).
 * @param {ExportedEvent} item Event.
 * @returns {ReturnType<typeof toOccurrence>[]} Occurrences.
 */
const occurrences = (item: ExportedEvent) => {
  const rule = eventRule(item)!;
  return occurrenceDates(rule, '2026-11-02', '2026-11-02', '2027-01-31').map((date) => toOccurrence(item, date, exceptionRowOn(item.exceptions, date)));
};

describe('exceptions of an event over a period, with a reason', () => {
  it('a period « annulée »: each of its days shown struck through with its reason, taking no place in « 5 fois »', () => {
    const shown = occurrences(event([exception('2026-11-09', { to: parseDay('2026-11-16'), calledOff: true, reason: 'Fermeture' })]));
    expect(shown.map((item) => [item.startDate, item.startTime, item.calledOff, item.reason])).toEqual([
      ['2026-11-02', '10:00', false, null],
      ['2026-11-09', '10:00', true, 'Fermeture'],
      ['2026-11-16', '10:00', true, 'Fermeture'],
      ['2026-11-23', '10:00', false, null],
      ['2026-11-30', '10:00', false, null],
      ['2026-12-07', '10:00', false, null],
      ['2026-12-14', '10:00', false, null],
    ]);
  });

  it('a period « modifiée »: its hours on each of its days, the other fields those of the series; a period « supprimée »: none of them', () => {
    const later = occurrences(event([exception('2026-11-09', { to: parseDay('2026-11-16'), allDay: false, startTime: '14:00', endTime: '15:00', reason: 'Travaux' })], { description: 'Salle B' }));
    expect(later.slice(0, 3).map((item) => [item.startDate, item.startTime, item.endTime, item.label, item.description, item.reason])).toEqual([
      ['2026-11-02', '10:00', '11:00', 'Atelier', 'Salle B', null],
      ['2026-11-09', '14:00', '15:00', 'Atelier', 'Salle B', 'Travaux'],
      ['2026-11-16', '14:00', '15:00', 'Atelier', 'Salle B', 'Travaux'],
    ]);
    const deleted = occurrences(event([exception('2026-11-09', { to: parseDay('2026-11-16'), cancelled: true })]));
    expect(deleted.map((item) => item.startDate)).toEqual(['2026-11-02', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
  });

  it('iCalendar: EXDATE for each day of a period « supprimée », RECURRENCE-ID for each day of one « annulée »', () => {
    const deleted = eventLines(event([exception('2026-11-09', { to: parseDay('2026-11-16'), cancelled: true })]), new Date('2026-11-01T00:00:00Z'));
    expect(deleted.filter((line) => line.startsWith('EXDATE'))).toHaveLength(2);
    const cancelled = eventLines(event([exception('2026-11-09', { to: parseDay('2026-11-16'), calledOff: true })]), new Date('2026-11-01T00:00:00Z'));
    expect(cancelled.filter((line) => line.startsWith('RECURRENCE-ID'))).toHaveLength(2);
    expect(cancelled.filter((line) => line === 'STATUS:CANCELLED')).toHaveLength(2);
  });
});

describe('exceptions of an event, in its table only', () => {
  it('« 5 fois »: one deleted or cancelled takes no place, the series goes on; the rule given is its rhythm alone', () => {
    const deleted = occurrences(event([exception('2026-11-09', { cancelled: true })]));
    expect(deleted.map((item) => item.startDate)).toEqual(['2026-11-02', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
    expect(deleted[0].recurrence).not.toHaveProperty('exceptions');
    const cancelled = occurrences(event([exception('2026-11-09', { calledOff: true, startDate: parseDay('2026-11-09'), startTime: '10:00', endDate: parseDay('2026-11-09'), endTime: '11:00' })]));
    expect(cancelled.map((item) => [item.startDate, item.calledOff])).toEqual([
      ['2026-11-02', false],
      ['2026-11-09', true],
      ['2026-11-16', false],
      ['2026-11-23', false],
      ['2026-11-30', false],
      ['2026-12-07', false],
    ]);
  });

  it('reminders: nothing rings for an occurrence deleted or cancelled', () => {
    const shown = occurrences(event([exception('2026-11-09', { cancelled: true }), exception('2026-11-16', { calledOff: true, startDate: parseDay('2026-11-16'), startTime: '10:00', endDate: parseDay('2026-11-16'), endTime: '11:00' })]));
    const rung = eventRings(shown).map((ring) => ring.occurrence.startDate);
    expect(rung).not.toContain('2026-11-09');
    expect(rung).not.toContain('2026-11-16');
    expect(rung).toContain('2026-11-23');
  });

  it('a night (22:00 → 02:00) and all day over several days: deleted, cancelled and moved alone', () => {
    const night = occurrences(
      event([exception('2026-11-09', { cancelled: true }), exception('2026-11-16', { calledOff: true, startDate: parseDay('2026-11-16'), startTime: '22:00', endDate: parseDay('2026-11-17'), endTime: '02:00' }), exception('2026-11-23', { startDate: parseDay('2026-11-25'), startTime: '22:00', endDate: parseDay('2026-11-26'), endTime: '02:00' })], {
        startTime: '22:00',
        endDate: parseDay('2026-11-03'),
        endTime: '02:00',
      }),
    );
    expect(night.map((item) => [item.startDate, item.endDate, item.calledOff])).toEqual([
      ['2026-11-02', '2026-11-03', false],
      ['2026-11-16', '2026-11-17', true],
      ['2026-11-25', '2026-11-26', false],
      ['2026-11-30', '2026-12-01', false],
      ['2026-12-07', '2026-12-08', false],
      ['2026-12-14', '2026-12-15', false],
    ]);
    const allDay = occurrences(
      event([exception('2026-11-09', { cancelled: true }), exception('2026-11-16', { calledOff: true, allDay: true, startDate: parseDay('2026-11-16'), endDate: parseDay('2026-11-18') }), exception('2026-11-23', { allDay: true, startDate: parseDay('2026-11-24'), endDate: parseDay('2026-11-26') })], {
        allDay: true,
        startTime: null,
        endDate: parseDay('2026-11-04'),
        endTime: null,
      }),
    );
    expect(allDay.map((item) => [item.startDate, item.endDate, item.calledOff])).toEqual([
      ['2026-11-02', '2026-11-04', false],
      ['2026-11-16', '2026-11-18', true],
      ['2026-11-24', '2026-11-26', false],
      ['2026-11-30', '2026-12-02', false],
      ['2026-12-07', '2026-12-09', false],
      ['2026-12-14', '2026-12-16', false],
    ]);
  });

  it('iCalendar: EXDATE for one deleted, RECURRENCE-ID for one cancelled (STATUS:CANCELLED), its end after the last one', () => {
    const lines = eventLines(event([exception('2026-11-09', { cancelled: true }), exception('2026-11-16', { calledOff: true, startDate: parseDay('2026-11-16'), startTime: '10:00', endDate: parseDay('2026-11-16'), endTime: '11:00' })]), new Date('2026-11-01T00:00:00Z'));
    expect(lines).toContain('EXDATE;TZID=Europe/Paris:20261109T100000');
    expect(lines).toContain('RECURRENCE-ID;TZID=Europe/Paris:20261116T100000');
    expect(lines.filter((line) => line === 'STATUS:CANCELLED')).toHaveLength(1);
    // 5 that take place: up to Monday 14 December.
    expect(lines.find((line) => line.startsWith('RRULE:'))).toContain('UNTIL=20261214T225900Z');
  });

  it('iCalendar: « Occupé(e) » as TRANSP, on the series and on its occurrences changed alone', () => {
    const changed = [exception('2026-11-16', { calledOff: true, startDate: parseDay('2026-11-16'), startTime: '10:00', endDate: parseDay('2026-11-16'), endTime: '11:00' })];
    expect(eventLines(event(changed), new Date('2026-11-01T00:00:00Z')).filter((line) => line === 'TRANSP:OPAQUE')).toHaveLength(2);
    const free = eventLines(event(changed, { busy: false }), new Date('2026-11-01T00:00:00Z'));
    expect(free.filter((line) => line === 'TRANSP:TRANSPARENT')).toHaveLength(2);
    expect(free).not.toContain('TRANSP:OPAQUE');
  });

  it('iCalendar: a cancelled one after the last that takes place is shown, the days between left out', () => {
    // Monday 9 given back after Monday 7 December was cancelled.
    const lines = eventLines(event([exception('2026-12-14', { calledOff: true, startDate: parseDay('2026-12-14'), startTime: '10:00', endDate: parseDay('2026-12-14'), endTime: '11:00' })]), new Date('2026-11-01T00:00:00Z'));
    expect(lines.find((line) => line.startsWith('RRULE:'))).toContain('UNTIL=20261214T225900Z');
    expect(lines).toContain('EXDATE;TZID=Europe/Paris:20261207T100000');
    expect(lines).toContain('RECURRENCE-ID;TZID=Europe/Paris:20261214T100000');
  });

  it('a page opened before the update (a rule with exceptions in it) is refused', () => {
    const input = {
      label: 'Atelier',
      allDay: false,
      startDate: '2026-11-02',
      startTime: '10:00',
      endDate: '2026-11-02',
      endTime: '11:00',
      description: '',
      location: '',
      links: [],
      reminders: [],
      projectId: null,
      contributorIds: [],
      categoryIds: [],
      taskIds: [],
    };
    // eslint-disable-next-line no-restricted-syntax -- the refusal of a rule sent with an exception, what is tested.
    const withDays = calendarEventInputSchema.parse({ ...input, recurrence: { ...DEFAULT_RECURRENCE, weekdays: [1], exceptions: [{ date: '2026-11-09', kind: 'NONE' }] } });
    expect(() => assertRhythmsOnly([withDays.recurrence])).toThrow(RULE_WITH_EXCEPTIONS_REFUSAL);
    // Plain days (the form before the kinds) are no rule any more: refused by the schema itself.
    // eslint-disable-next-line no-restricted-syntax -- the refusal of a rule sent with an exception, what is tested.
    expect(calendarEventInputSchema.safeParse({ ...input, recurrence: { ...DEFAULT_RECURRENCE, weekdays: [1], exceptions: ['2026-11-09'] } }).success).toBe(false);
    const rhythm = calendarEventInputSchema.parse({ ...input, recurrence: { ...DEFAULT_RECURRENCE, weekdays: [1] } });
    expect(() => assertRhythmsOnly([rhythm.recurrence])).not.toThrow();
  });
});

describe('exceptionRowsByDay', () => {
  it('finds the row of a day by its day, else the period it is in, as exceptionRowOn', () => {
    const rows = [exception('2026-11-09', { to: parseDay('2026-11-20'), calledOff: true }), exception('2026-11-16', { cancelled: true }), exception('2026-11-30', {})];
    const rowOn = exceptionRowsByDay(rows);
    for (const day of ['2026-11-02', '2026-11-09', '2026-11-12', '2026-11-16', '2026-11-20', '2026-11-23', '2026-11-30']) {
      expect(rowOn(day)?.id, day).toBe(exceptionRowOn(rows, day)?.id);
    }
    expect(rowOn('2026-11-16')?.cancelled).toBe(true);
    expect(rowOn('2026-11-12')?.calledOff).toBe(true);
    expect(rowOn('2026-11-23')).toBeUndefined();
  });
});
