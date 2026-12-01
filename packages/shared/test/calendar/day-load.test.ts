import { describe, expect, it } from 'vitest';
import { dayBlocks, periodBlocks, type DayBlockItem } from '../../src/calendar/day-blocks';
import { availableMinutes, dayLoad } from '../../src/calendar/day-load';
import type { DayEvent } from '../../src/calendar/day-blocks';
import { scheduleSlotsOn } from '../../src/calendar/slot-conditions';
import type { WorkScheduleRule } from '../../src/calendar/work-schedules';
import { DAY, ME, daily, event, item, range } from './day-items';

/**
 * Load of DAY for « Moi » from its items, events and schedules, as the agenda reads it.
 * @param {DayBlockItem[]} items Routines and tasks of the day.
 * @param {{ events?: DayEvent[], rules?: WorkScheduleRule[] }} [context] Events and schedules. Optional.
 * @returns {import('../../src/calendar/day-load').DayLoad} Load.
 */
const load = (items: DayBlockItem[], { events = [], rules = [] }: { events?: DayEvent[]; rules?: WorkScheduleRule[] } = {}) => {
  const context = { day: DAY, meId: ME, events, slotsOn: scheduleSlotsOn(rules) };
  return dayLoad(dayBlocks(items, context).values(), context);
};

/** Sleep from 23:00 to 07:00: 8 hours « Indisponible » each day (00:00–07:00 and 23:00–24:00). */
const SLEEP = daily('sleep', [
  ['00:00', '07:00'],
  ['23:00', '24:00'],
], { unavailable: true });

describe('dayLoad', () => {
  it('adds the events « Occupé(e) », the blocks with a « Durée », and those without with a range (5 min at least)', () => {
    expect(
      load(
        [
          item('rapport', { duration: 90 }),
          item('mails', { kind: 'routine', windows: [range('09:00', '09:30')] }),
          // Its range is taken by the meeting: 5 minutes all the same.
          item('appel', { windows: [range('14:00', '15:00')] }),
        ],
        { events: [event('14:00', '15:00')] },
      ).busy,
    ).toBe(60 + 90 + 30 + 5);
  });

  it('leaves out the events not « Occupé(e) », cancelled, of others, and the items without « Durée » nor range, or of others', () => {
    expect(
      load([item('libre'), item('autre', { duration: 60, assigneeIds: ['paul'] })], {
        events: [event('09:00', '10:00', { busy: false }), event('10:00', '11:00', { calledOff: true }), event('11:00', '12:00', { contributorIds: ['paul'] })],
      }).busy,
    ).toBe(0);
  });

  it('adds events overlapping each other (both cannot be attended)', () => {
    expect(load([], { events: [event('09:00', '10:00'), event('09:30', '10:30')] }).busy).toBe(120);
  });

  it('counts the travel of the events and of the routines', () => {
    expect(
      load([item('sport', { kind: 'routine', duration: 60, windows: [range('18:00', '21:00')], travelBefore: 15, travelAfter: 20 })], {
        events: [{ ...event('09:00', '10:00'), travelBefore: 30, travelAfter: 30 }],
      }).busy,
    ).toBe(60 + 60 + 95);
  });

  it('counts of an event over several days its part of the day only, an all-day one the whole day', () => {
    // From the day before at 22:00 to 02:00 (Paris): 2 hours that day.
    const night: DayEvent = { ...event('00:00', '02:00'), startDate: '2026-11-22', start: '2026-11-22T21:00:00.000Z' };
    expect(load([], { events: [night] }).busy).toBe(120);
    expect(load([], { events: [{ ...event('09:00', '10:00'), allDay: true, startDate: '2026-11-22', endDate: '2026-11-24' }] }).busy).toBe(1440);
  });

  it('cuts the travel of an event at midnight, and an all-day one has none', () => {
    // 00:15–01:00 with 30 minutes to go there: 15 of them the day before.
    expect(load([], { events: [{ ...event('01:00', '01:00'), start: '2026-11-22T23:15:00.000Z', travelBefore: 30 }] }).busy).toBe(45 + 15);
    expect(load([], { events: [{ ...event('09:00', '10:00'), allDay: true, travelBefore: 30, travelAfter: 30 }] }).busy).toBe(1440);
  });

  it('without « Moi »: no event counts, the items of nobody do', () => {
    const context = { day: DAY, meId: null, events: [event('09:00', '10:00')], slotsOn: scheduleSlotsOn([]) };
    expect(dayLoad(dayBlocks([item('rapport', { duration: 30 })], context).values(), context).busy).toBe(30);
  });

  it('counts an event during a slot « Indisponible »', () => {
    expect(load([], { events: [event('05:00', '06:00')], rules: [SLEEP] }).busy).toBe(60);
  });

  it('hours available: 24 hours less the slots « Indisponible »', () => {
    expect(availableMinutes(scheduleSlotsOn([]), DAY)).toBe(1440);
    expect(availableMinutes(scheduleSlotsOn([SLEEP]), DAY)).toBe(16 * 60);
    expect(load([], { rules: [SLEEP] }).available).toBe(16 * 60);
  });

  it('an all-day event « Occupé(e) » counts at most the hours available: a day off fills the day, it does not overload it alone', () => {
    const dayOff = { ...event('09:00', '10:00'), allDay: true };
    expect(load([], { events: [dayOff], rules: [SLEEP] })).toMatchObject({ busy: 16 * 60, level: null });
    // Anything more that day overloads it.
    expect(load([], { events: [dayOff, event('10:00', '10:30')], rules: [SLEEP] }).level).toBe('warning');
  });

  it('a block during an event about its item counts once: only its part out of the event', () => {
    // « Atelier rapport » 09:00–11:00 about the task « Rapport » of 2 hours, placed during it: 2 hours, not 4.
    const workshop = event('09:00', '11:00', { taskIds: ['rapport'] });
    expect(load([item('rapport', { duration: 120, windows: [range('09:00', '12:00')] })], { events: [workshop] }).busy).toBe(120);
    // Placed from 10:00: 1 hour during it, 1 hour after it.
    expect(load([item('rapport', { duration: 120, windows: [range('10:00', '13:00')] })], { events: [workshop] }).busy).toBe(120 + 60);
  });

  it('warns past the hours available, and errs past 24 hours', () => {
    /**
     * A routine of some minutes in the day (past its range when too long).
     * @param {number} duration Minutes.
     * @returns {DayBlockItem} Item.
     */
    const long = (duration: number) => item('a', { kind: 'routine', duration, windows: [range('07:00', '23:00')] });
    expect(load([long(16 * 60)], { rules: [SLEEP] }).level).toBeNull();
    expect(load([long(16 * 60 + 1)], { rules: [SLEEP] }).level).toBe('warning');
    expect(load([long(1440)]).level).toBeNull();
    expect(load([long(1440)], { events: [event('05:00', '05:01')] }).level).toBe('error');
  });
});

describe('periodBlocks', () => {
  it('places each day in order, a night past midnight skipped by the day after', () => {
    const { byDay: blocks } = periodBlocks(
      [
        { day: '2026-11-22', item: item('nuit', { kind: 'routine', duration: 120, at: 23 * 60 }) },
        { day: DAY, item: item('matin', { duration: 30 }) },
      ],
      { meId: ME, events: [], slotsOn: scheduleSlotsOn([]) },
    );
    expect(blocks.get(DAY)?.get('matin')).toMatchObject({ start: 60, end: 90 });
  });
});
