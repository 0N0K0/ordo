import { describe, expect, it } from 'vitest';
import { periodBlocks, type DayBlockItem, type DayEvent, type DayInterval, type PeriodTask } from '../../src/calendar/day-blocks';
import { dayLoad } from '../../src/calendar/day-load';
import { addDays } from '../../src/dates/days';
import { scheduleSlotsOn } from '../../src/calendar/slot-conditions';
import { DAY, ME, event, item, range } from './day-items';

const D2 = addDays(DAY, 1);
const D3 = addDays(DAY, 2);
const CONTEXT = { meId: ME, slotsOn: scheduleSlotsOn([]) };

/**
 * Task of a test placed once over some days, with the same range each day.
 * @param {string} key Key (and id).
 * @param {string[]} days Its days.
 * @param {Partial<DayBlockItem>} [fields] Fields changed. Optional.
 * @param {boolean} [due] Its last day is its « Échéance ». Optional. Default = true.
 * @returns {PeriodTask} Task.
 */
const task = (key: string, days: string[], fields: Partial<DayBlockItem> = {}, due = true): PeriodTask => {
  const windows: readonly DayInterval[] | null = fields.windows ?? null;
  return { item: item(key, fields), days: days.map((day) => ({ day, windows })), due };
};

/**
 * Blocks of the tasks over the days, around events of DAY.
 * @param {PeriodTask[]} tasks Tasks.
 * @param {DayEvent[]} [events] Events. Optional.
 * @param {{ day: string, item: DayBlockItem }[]} [entries] Fixed items. Optional.
 * @returns {import('../../src/calendar/day-blocks').PeriodBlocks} Blocks.
 */
const place = (tasks: PeriodTask[], events: DayEvent[] = [], entries: { day: string; item: DayBlockItem }[] = []) => periodBlocks(entries, { ...CONTEXT, events }, tasks);

describe('periodBlocks: a task placed once', () => {
  it('goes to the first of its days with time within its range', () => {
    const result = place([task('rapport', [DAY, D2, D3], { duration: 120, windows: [range('09:00', '12:00')] })], [event('09:00', '11:00')]);
    expect(result.taskDays.get('rapport')).toBe(D2);
    expect(result.byDay.get(D2)?.get('rapport')).toMatchObject({ start: 540, end: 660 });
    expect(result.unplaced.size).toBe(0);
  });

  it('has one block only, on its day', () => {
    const result = place([task('rapport', [DAY, D2, D3], { duration: 60 })]);
    expect(result.taskDays.get('rapport')).toBe(DAY);
    expect([...result.byDay.values()].filter((blocks) => blocks.has('rapport'))).toHaveLength(1);
  });

  it('a late task (today only) is placed today', () => {
    expect(place([task('retard', [DAY], { duration: 30 })]).taskDays.get('retard')).toBe(DAY);
  });

  it('is an alert when none of its days up to its « Échéance » has time, never otherwise; put on its « Échéance » all the same, counted', () => {
    const full = [event('08:00', '20:00')];
    const windows = [range('09:00', '10:00')];
    const result = place([task('trop', [DAY], { duration: 120, windows }), task('ouverte', [DAY], { duration: 120, windows }, false)], full);
    expect(result.unplaced).toEqual(new Set(['trop']));
    expect(result.taskDays).toEqual(new Map([['trop', DAY]]));
    expect(result.byDay.get(DAY)?.get('trop')).toMatchObject({ overflow: true, end: 20 * 60 + 120 });
    expect(result.byDay.get(DAY)?.has('ouverte')).toBeFalsy();
    expect(dayLoad(result.byDay.get(DAY)!.values(), { day: DAY, meId: ME, events: full, slotsOn: CONTEXT.slotsOn }).busy).toBe(12 * 60 + 120);
  });

  it('with days before its « Échéance », put on its last day only', () => {
    const windows = [range('09:00', '10:00')];
    const result = place([task('trop', [DAY, D2], { duration: 120, windows })]);
    expect(result.taskDays.get('trop')).toBe(D2);
    expect(result.byDay.get(DAY)?.has('trop')).toBeFalsy();
    expect(result.byDay.get(D2)?.get('trop')?.overflow).toBe(true);
  });

  it('put after the tasks having time that day, which keep their place', () => {
    const windows = [range('09:00', '17:00')];
    const result = place([task('a', [DAY], { duration: 120, windows, priority: 5 }), task('b', [DAY], { duration: 600, windows, priority: 0 })]);
    expect(result.unplaced).toEqual(new Set(['b']));
    expect(result.byDay.get(DAY)?.get('a')).toMatchObject({ start: 540, end: 660, overflow: false });
    expect(result.byDay.get(DAY)?.get('b')).toMatchObject({ start: 660, overflow: true });
  });

  it('a task without range fitting nowhere in the day: at the first free moment, after everything, past the free time, an alert', () => {
    const result = place([task('longue', [DAY], { duration: 600 })], [event('08:00', '20:00')]);
    expect(result.byDay.get(DAY)?.get('longue')).toMatchObject({ start: 20 * 60, end: 30 * 60, overflow: true });
    expect(result.unplaced).toEqual(new Set(['longue']));
  });

  it('a task without « Durée » with a range goes to the first day with 5 free minutes in it', () => {
    const result = place([task('appel', [DAY, D2], { windows: [range('14:00', '15:00')] })], [event('14:00', '15:00')]);
    expect(result.taskDays.get('appel')).toBe(D2);
    expect(result.byDay.get(D2)?.get('appel')).toMatchObject({ start: 840, end: 900 });
  });

  it('the second of two tasks not both fitting goes to the next day, in the order of the chaining', () => {
    const windows = [range('09:00', '10:00')];
    const result = place([task('b', [DAY, D2], { duration: 60, windows, position: 1 }), task('a', [DAY, D2], { duration: 60, windows, position: 0 })]);
    expect(result.taskDays.get('a')).toBe(DAY);
    expect(result.taskDays.get('b')).toBe(D2);
  });

  it('takes the room left by the routines of its days', () => {
    const result = place([task('rapport', [DAY, D2], { duration: 60, windows: [range('09:00', '10:00')] })], [], [{ day: DAY, item: item('mails', { kind: 'routine', duration: 30, windows: [range('09:00', '10:00')], priority: 0 }) }]);
    expect(result.taskDays.get('rapport')).toBe(D2);
    expect(result.byDay.get(DAY)?.get('mails')).toMatchObject({ start: 540, end: 570 });
  });

  it('the tasks of others: neither placed nor alerts', () => {
    const result = place([task('autre', [DAY], { duration: 30, assigneeIds: ['paul'] })]);
    expect(result.taskDays.size).toBe(0);
    expect(result.unplaced.size).toBe(0);
  });

  it('counts the task once in the busy time, on the day of its block', () => {
    const result = place([task('rapport', [DAY, D2, D3], { duration: 90 })]);
    const busy = [DAY, D2, D3].map((day) => dayLoad(result.byDay.get(day)?.values() ?? [], { day, meId: ME, events: [], slotsOn: CONTEXT.slotsOn }).busy);
    expect(busy).toEqual([90, 0, 0]);
  });
});

describe('periodBlocks: now', () => {
  const NOW = { day: DAY, minute: 18 * 60 };

  it('today, only the time from now on is free: a task of 3 h at 18:00 does not fit thanks to the morning', () => {
    const result = periodBlocks([], { ...CONTEXT, events: [], now: NOW }, [task('rapport', [DAY, D2], { duration: 180, windows: [range('08:00', '20:00')] })]);
    expect(result.taskDays.get('rapport')).toBe(D2);
  });

  it('a task fitting from now on stays today, shown chained from midnight', () => {
    const result = periodBlocks([], { ...CONTEXT, events: [], now: NOW }, [task('rapport', [DAY, D2], { duration: 60 })]);
    expect(result.taskDays.get('rapport')).toBe(DAY);
    expect(result.byDay.get(DAY)?.get('rapport')).toMatchObject({ start: 0, end: 60, overflow: false });
  });

  it('a late task with no time left today is put today all the same, an alert, counted', () => {
    const result = periodBlocks([], { ...CONTEXT, events: [], now: { day: DAY, minute: 23 * 60 } }, [task('retard', [DAY], { duration: 120, windows: [range('09:00', '12:00')] })]);
    expect(result.unplaced).toEqual(new Set(['retard']));
    expect(result.taskDays.get('retard')).toBe(DAY);
    expect(result.byDay.get(DAY)?.get('retard')?.overflow).toBe(true);
    expect(dayLoad(result.byDay.get(DAY)!.values(), { day: DAY, meId: ME, events: [], slotsOn: CONTEXT.slotsOn }).busy).toBe(120);
  });
});

describe('periodBlocks: around the days', () => {
  it('a night of the day before running past midnight is skipped by the task of the day after', () => {
    const result = place([task('matin', [DAY], { duration: 30 })], [], [{ day: addDays(DAY, -1), item: item('nuit', { kind: 'routine', duration: 120, at: 23 * 60 }) }]);
    expect(result.byDay.get(DAY)?.get('matin')).toMatchObject({ start: 60, end: 90 });
  });

  it('a task left out of a day gives its share back to those without « Durée » there', () => {
    const windows = [range('09:00', '10:00')];
    const result = place([task('appel', [DAY], { windows }), task('long', [DAY, D2], { duration: 120, windows, priority: 0 })]);
    expect(result.unplaced.has('long')).toBe(true);
    expect(result.byDay.get(DAY)?.get('appel')).toMatchObject({ start: 540, end: 600 });
  });
});

describe('periodBlocks: events read around each day', () => {
  it('a range over three days sees an event of its last day', () => {
    // A window from 22:00 to 12:00 two days later, an event at 08:00–12:00 on its last day (Paris): the block without « Durée » stops before it.
    const meeting = { ...event('08:00', '12:00'), startDate: D3, endDate: D3, start: `${D3}T07:00:00.000Z`, end: `${D3}T11:00:00.000Z` };
    const result = place([], [meeting], [{ day: DAY, item: item('veille', { kind: 'routine', windows: [{ start: 22 * 60, end: 2 * 1440 + 12 * 60 }] }) }]);
    expect(result.byDay.get(DAY)?.get('veille')?.end).toBeLessThanOrEqual(2 * 1440 + 8 * 60);
  });
});
