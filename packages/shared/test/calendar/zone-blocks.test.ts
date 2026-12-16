import { describe, expect, it } from 'vitest';
import { dayBlocks, periodBlocks, placeInFreeZones, type DayBlockItem, type DayEvent } from '../../src/calendar/day-blocks';
import { dayLoad } from '../../src/calendar/day-load';
import { scheduleSlotsOn } from '../../src/calendar/slot-conditions';
import { addDays } from '../../src/dates/days';
import { minutesToTime } from '../../src/dates/times';
import { DAY, ME, daily, event, item, range } from './day-items';

const CONTEXT = { meId: ME, slotsOn: scheduleSlotsOn([]) };

/**
 * Item of a test to place in the free zones (« N’importe quand »).
 * @param {string} key Key (and id).
 * @param {Partial<DayBlockItem>} [fields] Fields changed. Optional.
 * @returns {DayBlockItem} Item.
 */
const anytime = (key: string, fields: Partial<DayBlockItem> = {}): DayBlockItem => item(key, { anytime: true, ...fields });

/**
 * Blocks of the day as « HH:MM–HH:MM » by key (« ! » after one past its range or the free time).
 * @param {DayBlockItem[]} items Items.
 * @param {{ events?: DayEvent[], from?: number, slotsOn?: ReturnType<typeof scheduleSlotsOn> }} [context] Events, first free minute, slots. Optional.
 * @returns {Record<string, string>} Blocks.
 */
const placed = (items: DayBlockItem[], { events = [], from = 0, slotsOn = CONTEXT.slotsOn }: { events?: DayEvent[]; from?: number; slotsOn?: ReturnType<typeof scheduleSlotsOn> } = {}) =>
  Object.fromEntries(
    [...dayBlocks(items, { day: DAY, meId: ME, events, slotsOn, from })].map(([key, block]) => [key, `${minutesToTime(block.start)}–${minutesToTime(block.end)}${block.overflow ? ' !' : ''}`]),
  );

describe('placeInFreeZones: the one placement of « Ma journée » and of the agenda', () => {
  it('in order: priority, late, due day, as given; each at the start of the first zone long enough', () => {
    const zones = [range('09:00', '10:00'), range('14:00', '18:00')];
    const starts = placeInFreeZones(
      [
        { duration: 90, dueDate: '2026-12-01' },
        { duration: 30, late: true },
        { duration: 30, priority: 0 },
        { duration: 30, dueDate: '2026-11-30' },
        {},
      ],
      zones,
    );
    expect(starts.map((start) => start && minutesToTime(start))).toEqual(['14:30', '09:30', '09:00', '14:00', '16:00']);
  });

  it('its way there and back kept busy around it; within its windows; a late one past its windows in the first zone', () => {
    const zones = [range('08:00', '20:00')];
    expect(placeInFreeZones([{ duration: 30, before: 15, after: 15 }, { duration: 30 }], zones).map((start) => start && minutesToTime(start))).toEqual(['08:15', '09:00']);
    expect(placeInFreeZones([{ duration: 30, windows: [range('06:00', '07:00')] }, { duration: 30, late: true, windows: [range('06:00', '07:00')] }], zones)).toEqual([null, 8 * 60]);
  });
});

describe('dayBlocks: « N’importe quand » in the free zones', () => {
  it('after the items chained, out of the events and of their blocks; without « Durée » a block with no length, keeping nothing busy', () => {
    const events = [event('09:00', '10:00')];
    expect(
      placed([anytime('appel'), anytime('rapport', { duration: 60, priority: 0 }), item('veille', { duration: 30, windows: [range('10:00', '12:00')] }), anytime('mail', { duration: 30 })], { events }),
    ).toEqual({ veille: '10:00–10:30', rapport: '00:00–01:00', mail: '01:00–01:30', appel: '01:00–01:00' });
  });

  it('from the first free minute (now, today), and out of the slots « Indisponible »', () => {
    const slotsOn = scheduleSlotsOn([daily('nuit', [['00:00', '07:00']], { unavailable: true })]);
    expect(placed([anytime('rapport', { duration: 60 })], { slotsOn })).toEqual({ rapport: '07:00–08:00' });
    expect(placed([anytime('rapport', { duration: 60 })], { slotsOn, from: 15 * 60 + 10 })).toEqual({ rapport: '15:10–16:10' });
  });

  it('linked to an event that day: at its start, whatever the free zones', () => {
    const events = [event('11:00', '12:00', { taskIds: ['rapport'] }), event('10:00', '13:00')];
    const blocks = dayBlocks([anytime('rapport', { duration: 30 })], { day: DAY, meId: ME, events, slotsOn: CONTEXT.slotsOn });
    expect(blocks.get('rapport')).toMatchObject({ start: 11 * 60, end: 11 * 60 + 30, withinEvents: 30 });
  });

  it('late, its windows passed: in the first free zone of the day', () => {
    expect(placed([anytime('retard', { duration: 30, late: true, windows: [range('08:00', '09:00')] })], { from: 14 * 60 })).toEqual({ retard: '14:00–14:30' });
  });

  it('no zone long enough: a task after everything, past the free time; a routine, or one without « Durée », none', () => {
    expect(placed([anytime('long', { duration: 60 }), anytime('rituel', { kind: 'routine', duration: 60 }), anytime('appel', { windows: [range('09:00', '10:00')] })], { from: 23 * 60 + 30 })).toEqual({
      long: '23:30–24:30 !',
    });
  });

  it('a routine keeps its way there and back free around it', () => {
    const blocks = dayBlocks([anytime('course', { kind: 'routine', duration: 30, travelBefore: 15, travelAfter: 10 })], { day: DAY, meId: ME, events: [], slotsOn: CONTEXT.slotsOn, from: 600 });
    expect(blocks.get('course')).toMatchObject({ leave: 600, start: 615, end: 645, back: 655 });
  });

  it('counts its « Durée » in the busy time of the day; one with no length, nothing', () => {
    const blocks = dayBlocks([anytime('rapport', { duration: 45 }), anytime('appel')], { day: DAY, meId: ME, events: [], slotsOn: CONTEXT.slotsOn });
    expect(dayLoad(blocks.values(), { day: DAY, meId: ME, events: [], slotsOn: CONTEXT.slotsOn }).busy).toBe(45);
  });
});

describe('periodBlocks: « N’importe quand » tasks', () => {
  it('today from now on, shown from now; no zone today: the day after', () => {
    const D2 = addDays(DAY, 1);
    const task = { item: anytime('rapport', { duration: 120 }), days: [DAY, D2].map((day) => ({ day, windows: null })), due: true };
    const today = periodBlocks([], { ...CONTEXT, events: [], now: { day: DAY, minute: 20 * 60 } }, [task]);
    expect(today.taskDays.get('rapport')).toBe(DAY);
    expect(today.byDay.get(DAY)?.get('rapport')).toMatchObject({ start: 20 * 60, end: 22 * 60, overflow: false });
    const late = periodBlocks([], { ...CONTEXT, events: [], now: { day: DAY, minute: 23 * 60 } }, [task]);
    expect(late.taskDays.get('rapport')).toBe(D2);
    expect(late.byDay.get(D2)?.get('rapport')).toMatchObject({ start: 0, end: 120 });
  });

  it('two tasks: the one dropped from a full day leaves its zone to the others', () => {
    const D2 = addDays(DAY, 1);
    const tasks = [
      { item: anytime('a', { duration: 600, priority: 0 }), days: [DAY, D2].map((day) => ({ day, windows: null })), due: true },
      { item: anytime('b', { duration: 900, priority: 1 }), days: [DAY, D2].map((day) => ({ day, windows: null })), due: true },
      { item: anytime('c', { duration: 300, priority: 2 }), days: [DAY].map((day) => ({ day, windows: null })), due: true },
    ];
    const result = periodBlocks([], { ...CONTEXT, events: [], now: { day: DAY, minute: 0 } }, tasks);
    expect(Object.fromEntries(result.taskDays)).toEqual({ a: DAY, b: D2, c: DAY });
    expect(result.byDay.get(DAY)?.get('c')).toMatchObject({ start: 600, end: 900 });
  });
});
