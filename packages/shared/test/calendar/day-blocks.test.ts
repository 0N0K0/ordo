import { describe, expect, it } from 'vitest';
import { atInWindow, dayBlocks, dayMinute, momentRange, noWindowLimit, partInterval, placedMinute, taskRange, zoneWindows, type DayBlockItem, type DayEvent } from '../../src/calendar/day-blocks';
import { scheduleSlotsOn } from '../../src/calendar/slot-conditions';
import type { WorkScheduleRule } from '../../src/calendar/work-schedules';
import { minutesToTime, timeToMinutes } from '../../src/dates/times';
import { DAY, ME, daily, event, item, range } from './day-items';
import { ownHours, scheduleCase } from './schedules';

/**
 * Blocks of the day as « HH:MM–HH:MM » by key (a triangle « ! » after one past its range).
 * @param {DayBlockItem[]} items Items.
 * @param {{ events?: DayEvent[], rules?: WorkScheduleRule[] }} [context] Events and schedules. Optional.
 * @returns {Record<string, string>} Blocks.
 */
const placed = (items: DayBlockItem[], { events = [], rules = [] }: { events?: DayEvent[]; rules?: WorkScheduleRule[] } = {}) =>
  Object.fromEntries(
    [...dayBlocks(items, { day: DAY, meId: ME, events, slotsOn: scheduleSlotsOn(rules) })].map(([key, block]) => [
      key,
      `${minutesToTime(block.start)}–${minutesToTime(block.end)}${block.overflow ? ' !' : ''}`,
    ]),
  );

const MORNING = [range('09:00', '12:00')];

describe('dayBlocks', () => {
  it('blocks follow one another in their range: priority, then routines before tasks, then the manual order', () => {
    expect(
      placed([
        item('veille', { duration: 90, windows: MORNING, priority: 1 }),
        item('facturer', { duration: 15, windows: MORNING, priority: 0, position: 2 }),
        item('mails', { duration: 30, windows: MORNING, priority: 0, kind: 'routine', position: 5 }),
        item('sans-priorite', { duration: 10, windows: MORNING, position: 0 }),
        item('ranger', { duration: 15, windows: MORNING, priority: 0, position: 1 }),
      ]),
    ).toEqual({ mails: '09:00–09:30', ranger: '09:30–09:45', facturer: '09:45–10:00', veille: '10:00–11:30', 'sans-priorite': '11:30–11:40' });
  });

  it('dependencies come first: a blocked task after the block of its blocker, a routine after those it requires', () => {
    expect(
      placed([
        item('a', { duration: 30, windows: MORNING, priority: 0, after: ['b'] }),
        item('b', { duration: 20, windows: MORNING, priority: 5 }),
        item('r1', { kind: 'routine', duration: 10, windows: [range('14:00', '15:00')], after: ['r2'] }),
        item('r2', { kind: 'routine', duration: 10, windows: [range('14:30', '15:00')], travelAfter: 5 }),
      ]),
    ).toEqual({ b: '09:00–09:20', a: '09:20–09:50', r2: '14:30–14:40', r1: '14:45–14:55' });
  });

  it('those without « Durée » share equally the free time left in their range, after those with one, 5 minutes each at least', () => {
    expect(placed([item('t1', { windows: MORNING }), item('t2', { windows: MORNING, position: 1 }), item('r', { kind: 'routine', duration: 30, windows: MORNING })])).toEqual({
      r: '09:00–09:30',
      t1: '09:30–10:45',
      t2: '10:45–12:00',
    });
    // 10 minutes for three: 5 minutes each, the third one past the range.
    const short = [range('09:00', '09:10')];
    expect(placed([item('a', { windows: short }), item('b', { windows: short, position: 1 }), item('c', { windows: short, position: 2 })])).toEqual({
      a: '09:00–09:05',
      b: '09:05–09:10',
      c: '09:10–09:15 !',
    });
  });

  it('free time cut by events: a share that fits in no free part takes the longest one', () => {
    const events = [event('09:40', '10:20'), event('10:40', '11:20')];
    expect(placed([item('t1', { windows: MORNING }), item('t2', { windows: MORNING, position: 1 })], { events })).toEqual({ t1: '09:00–09:40', t2: '11:20–12:00' });
  });

  it('a night of the day before running past midnight is skipped', () => {
    const blocks = dayBlocks([item('a', { duration: 30, windows: [range('00:00', '09:00')] })], { day: DAY, meId: ME, events: [], slotsOn: scheduleSlotsOn([]), carried: [{ start: 0, end: 360 }] });
    expect(blocks.get('a')).toMatchObject({ start: 360, end: 390 });
  });

  it('one alone without « Durée » takes the free time of its range', () => {
    expect(placed([item('r', { kind: 'routine', windows: MORNING })])).toEqual({ r: '09:00–12:00' });
  });

  it('without « Durée », its range is the first of its windows with 5 free minutes: a full morning leaves the afternoon', () => {
    const windows = [range('09:00', '12:00'), range('14:00', '17:00')];
    const events = [event('09:00', '11:58')];
    expect(placed([item('t1', { windows }), item('t2', { windows, position: 1 })], { events })).toEqual({ t1: '14:00–15:30', t2: '15:30–17:00' });
    // 5 free minutes in the morning: it stays there.
    expect(placed([item('t', { windows })], { events: [event('09:00', '11:55')] })).toEqual({ t: '11:55–12:00' });
  });

  it('a block past its range stays after the others, flagged', () => {
    expect(placed([item('a', { duration: 150, windows: MORNING }), item('b', { duration: 60, windows: MORNING, position: 1 })])).toEqual({ a: '09:00–11:30', b: '11:30–12:30 !' });
  });

  it('the travel of an event « Occupé(e) » is skipped too', () => {
    expect(placed([item('a', { duration: 30, windows: MORNING })], { events: [{ ...event('09:30', '10:00'), travelBefore: 30, travelAfter: 15 }] })).toEqual({ a: '10:15–10:45' });
  });

  it('events « Occupé(e) » of mine are skipped, the others are not', () => {
    const events = [
      event('09:00', '09:30'),
      event('09:40', '10:00', { busy: false }),
      event('10:00', '10:30', { calledOff: true }),
      event('09:30', '11:00', { contributorIds: ['ana'] }),
    ];
    expect(placed([item('a', { duration: 30, windows: MORNING })], { events })).toEqual({ a: '09:30–10:00' });
    // One about the task does not keep it busy.
    expect(placed([item('a', { duration: 30, windows: MORNING })], { events: [event('09:00', '09:30', { taskIds: ['a'] })] })).toEqual({ a: '09:00–09:30' });
  });

  it('a task without range goes where there is free time, in the ranges of the others too, never on a slot « Indisponible »', () => {
    const rules = [daily('sleep', [['00:00', '07:00']], { unavailable: true })];
    expect(placed([item('r', { kind: 'routine', duration: 30, windows: [range('07:00', '09:00')] }), item('t', { duration: 60 })], { rules })).toEqual({
      r: '07:00–07:30',
      t: '07:30–08:30',
    });
    // No room at all that day: past the free time all the same (a routine: no block).
    expect(placed([item('t', { duration: 60 })], { rules: [daily('sleep', [['00:00', '23:59']], { unavailable: true })] })).toEqual({ t: '00:00–01:00 !' });
    expect(placed([item('r', { kind: 'routine', duration: 60 })], { rules: [daily('sleep', [['00:00', '23:59']], { unavailable: true })] })).toEqual({});
  });

  it('a block placed by hand before its range (its range changed since) is flagged', () => {
    expect(placed([item('r', { kind: 'routine', duration: 30, windows: MORNING, at: timeToMinutes('08:00') })])).toEqual({ r: '08:00–08:30 !' });
  });

  it('a block placed by hand stays at its start, and the others skip it', () => {
    expect(
      placed([item('mails', { kind: 'routine', duration: 30, windows: MORNING, at: timeToMinutes('09:00') }), item('veille', { kind: 'routine', duration: 60, windows: MORNING, at: null })]),
    ).toEqual({ mails: '09:00–09:30', veille: '09:30–10:30' });
    expect(placed([item('fixed', { kind: 'routine', duration: 30, windows: MORNING, at: timeToMinutes('09:15') }), item('other', { duration: 30, windows: MORNING })])).toEqual({
      fixed: '09:15–09:45',
      other: '09:45–10:15',
    });
  });

  it('the travel of a routine goes around its block: it leaves before its start, is back after its end', () => {
    const blocks = dayBlocks([item('r', { kind: 'routine', duration: 30, windows: MORNING, travelBefore: 15, travelAfter: 20 })], { day: DAY, meId: ME, events: [], slotsOn: scheduleSlotsOn([]) });
    expect(blocks.get('r')).toMatchObject({ start: timeToMinutes('09:00'), end: timeToMinutes('09:30'), leave: timeToMinutes('08:45'), back: timeToMinutes('09:50') });
    // Within its range (schedules): it leaves at the start of its range.
    const within = dayBlocks([item('r', { kind: 'routine', duration: 30, windows: MORNING, travelBefore: 15, travelWithin: true })], { day: DAY, meId: ME, events: [], slotsOn: scheduleSlotsOn([]) });
    expect(within.get('r')).toMatchObject({ leave: timeToMinutes('09:00'), start: timeToMinutes('09:15') });
  });

  it('only those of « Moi » (assigned to me or to nobody); without « Durée » nor range, or without window that day: no block', () => {
    expect(placed([item('mine', { duration: 10, windows: MORNING, assigneeIds: [ME] }), item('ana', { duration: 10, windows: MORNING, assigneeIds: ['ana'] }), item('none'), item('closed', { duration: 10, windows: [] })])).toEqual({
      mine: '09:00–09:10',
    });
  });
});

describe('range of a moment', () => {
  it('its window, 30 minutes from a single bound, a night up to its end the day after', () => {
    expect(partInterval({ fromTime: '09:00', dueTime: '12:00' }, false)).toEqual(range('09:00', '12:00'));
    expect(partInterval({ fromTime: '09:00', dueTime: null }, false)).toEqual(range('09:00', '09:30'));
    expect(partInterval({ fromTime: null, dueTime: '10:00' }, false)).toEqual(range('09:30', '10:00'));
    expect(partInterval({ fromTime: null, dueTime: null }, false)).toBeNull();
    const night = momentRange([
      { part: 0, window: { fromTime: '22:00', dueTime: null }, whole: true },
      { part: 1, window: { fromTime: '00:00', dueTime: '06:00' }, whole: true },
    ]);
    expect(night).toEqual({ start: 1320, end: 1800 });
    // Placed by hand at 01:00 in that night: the day after.
    expect(placedMinute('01:00', night)).toBe(1500);
    expect(placedMinute('23:00', night)).toBe(1380);
    expect(placedMinute('10:00', range('09:00', '12:00'))).toBe(600);
  });
});

describe('taskRange', () => {
  it('none without « Horaires » nor condition; else the windows they allow that day', () => {
    const slotsOn = scheduleSlotsOn([]);
    expect(taskRange({}, slotsOn, DAY)).toBeNull();
    const hours = ownHours([scheduleCase({ frequency: 'DAILY' }, { times: { allDay: false, ranges: [{ start: '14:00', end: '16:00' }] } })]);
    expect(taskRange({ hours }, slotsOn, DAY)).toEqual([range('14:00', '16:00')]);
  });
});

describe('dayMinute', () => {
  it('past midnight: the day after', () => {
    expect(dayMinute(DAY, timeToMinutes('09:30'))).toEqual({ date: DAY, time: '09:30' });
    expect(dayMinute(DAY, 1440 + 360)).toEqual({ date: '2026-11-24', time: '06:00' });
  });
});

describe('atInWindow', () => {
  it('takes a block starting in the range of its moment, its end excluded', () => {
    expect(atInWindow('08:00', { fromTime: '08:00', dueTime: '10:00' })).toBe(true);
    expect(atInWindow('09:30', { fromTime: '08:00', dueTime: '10:00' })).toBe(true);
    expect(atInWindow('10:00', { fromTime: '08:00', dueTime: '10:00' })).toBe(false);
    expect(atInWindow('07:59', { fromTime: '08:00', dueTime: '10:00' })).toBe(false);
  });

  it('reads a range passing midnight on to the day after', () => {
    expect(atInWindow('23:00', { fromTime: '22:00', dueTime: '06:00' })).toBe(true);
    expect(atInWindow('01:00', { fromTime: '22:00', dueTime: '06:00' })).toBe(true);
    expect(atInWindow('12:00', { fromTime: '22:00', dueTime: '06:00' })).toBe(false);
    expect(atInWindow('21:00', { fromTime: '20:00', dueTime: '00:00' })).toBe(true);
  });

  it('reads a range without start from midnight, without end until midnight', () => {
    expect(atInWindow('03:00', { fromTime: null, dueTime: '10:00' })).toBe(true);
    expect(atInWindow('11:00', { fromTime: null, dueTime: '10:00' })).toBe(false);
    expect(atInWindow('23:30', { fromTime: '18:00', dueTime: null })).toBe(true);
    expect(atInWindow('17:00', { fromTime: '18:00', dueTime: null })).toBe(false);
    expect(atInWindow('12:00', { fromTime: null, dueTime: null })).toBe(true);
  });

  it('reads a moment over several days by its length, 24 hours at most', () => {
    // 08:30 for 2 days 3 h 30 (until 12:00 two days later): 20:00 on its first day is in it.
    expect(atInWindow('20:00', { fromTime: '08:30', dueTime: '12:00', minutes: 2 * 1440 + 210 })).toBe(true);
    // 20:00 to 22:00 the day after (26 hours): 23:00 and 19:59 the day after are in it.
    expect(atInWindow('23:00', { fromTime: '20:00', dueTime: '22:00', minutes: 26 * 60 })).toBe(true);
    expect(atInWindow('19:59', { fromTime: '20:00', dueTime: '22:00', minutes: 26 * 60 })).toBe(true);
  });
});

describe('zoneWindows', () => {
  it('reads no window, or a single one of the whole day, as the whole day (null)', () => {
    expect(noWindowLimit(null)).toBe(true);
    expect(noWindowLimit([{ fromTime: null, dueTime: null }])).toBe(true);
    expect(zoneWindows(null)).toBeNull();
    expect(zoneWindows([{ fromTime: null, dueTime: null }])).toBeNull();
  });

  it('gives the windows in minutes, an open end at midnight; none that day stays empty', () => {
    expect(noWindowLimit([])).toBe(false);
    expect(zoneWindows([])).toEqual([]);
    expect(zoneWindows([{ fromTime: '08:00', dueTime: '09:30' }, { fromTime: '22:00', dueTime: null }])).toEqual([
      { start: 480, end: 570 },
      { start: 1320, end: 1440 },
    ]);
  });
});
