import { describe, expect, it } from 'vitest';
import { freeZones } from '../../src/calendar/day-blocks';
import { myDayRows, type MyDayItem, type MyDayLayout, type MyDayRow, type MyDaySlot } from '../../src/calendar/my-day';
import { timeToMinutes } from '../../src/dates/times';
import { parisInstant } from '../../src/dates/reminders';

const TODAY = '2026-11-25';
const NOW = parisInstant(TODAY, '10:30');

/**
 * Item of a test.
 * @param {string} key Key.
 * @param {MyDayItem['kind']} kind Kind.
 * @param {Partial<MyDayItem>} [fields] Other fields. Optional.
 * @returns {MyDayItem} Item.
 */
const item = (key: string, kind: MyDayItem['kind'], fields: Partial<MyDayItem> = {}): MyDayItem => ({ key, kind, ...fields });

/**
 * Keys of the blocks of a layout, the hours as « HH: keys ».
 * @param {MyDayLayout<MyDayItem, MyDaySlot>} layout Layout.
 * @returns {object} Keys.
 */
const keys = (layout: MyDayLayout<MyDayItem, MyDaySlot>) => ({
  header: layout.header.map((row) => row.item.key),
  hours: layout.hours.map((hour) => `${hour.hour}: ${hour.rows.map(tree).join(' ')}`.trim()),
  unplaced: layout.unplaced.map(tree),
  finished: layout.finished.map(tree),
});

/**
 * A row and those under it, as « key » or « key(child child) »; a parent shown there only as « ^key ».
 * @param {MyDayRow<MyDayItem>} row Row.
 * @returns {string} Text.
 */
function tree(row: MyDayRow<MyDayItem>): string {
  const own = `${row.context ? '^' : ''}${row.item.key}`;
  return row.children.length ? `${own}(${row.children.map(tree).join(' ')})` : own;
}

/**
 * Times of the rows of the hours, by key (those under others too).
 * @param {MyDayLayout<MyDayItem, MyDaySlot>} layout Layout.
 * @returns {Record<string, string | null>} Times.
 */
function timesOf(layout: MyDayLayout<MyDayItem, MyDaySlot>): Record<string, string | null> {
  const times: Record<string, string | null> = {};
  const walk = (row: MyDayRow<MyDayItem>) => {
    if (!row.context) times[row.item.key] = row.time;
    row.children.forEach(walk);
  };
  layout.hours.forEach((hour) => hour.rows.forEach(walk));
  return times;
}

/**
 * Minutes of a time of the day.
 * @param {string} from Start (HH:MM).
 * @param {string} to End (HH:MM).
 * @returns {{ start: number, end: number }} Interval.
 */
const zone = (from: string, to: string) => ({ start: timeToMinutes(from), end: timeToMinutes(to) });

describe('freeZones: the free time of a day', () => {
  it('out of the slots « Indisponible », of what is busy, from now on', () => {
    const open = [zone('07:00', '22:00')];
    expect(freeZones(open, [zone('09:00', '10:00'), zone('09:30', '11:00'), zone('15:00', '16:00')])).toEqual([zone('07:00', '09:00'), zone('11:00', '15:00'), zone('16:00', '22:00')]);
    // From now on: 10:30, within what is busy up to 11:00.
    expect(freeZones(open, [zone('09:00', '11:00')], timeToMinutes('10:30'))).toEqual([zone('11:00', '22:00')]);
    // Several windows, busy across them; nothing empty.
    expect(freeZones([zone('00:00', '08:00'), zone('18:00', '24:00')], [zone('07:00', '19:00'), zone('20:00', '24:00')])).toEqual([zone('00:00', '07:00'), zone('19:00', '20:00')]);
    expect(freeZones(open, [zone('00:00', '24:00')])).toEqual([]);
  });
});

describe('myDayRows: the head of the day', () => {
  it('only what lasts all day: éphémérides, events of the whole day, birthdays; the slots of the whole day apart', () => {
    const items = [item('late-task', 'task', { late: true }), item('late', 'routine', { late: true, time: { start: '08:00', end: null } }), item('birthday', 'birthday'), item('holiday', 'event', { allDay: true }), item('ephemeris', 'ephemeris')];
    const slots: MyDaySlot[] = [
      { scheduleId: 'off', start: '00:00', end: '23:59', allDay: false, unavailable: true },
      { scheduleId: 'work', start: '09:00', end: '12:00', allDay: false },
    ];
    const layout = myDayRows(items, { day: TODAY, now: NOW, slots });
    expect(keys(layout).header).toEqual(['ephemeris', 'holiday', 'birthday']);
    expect(layout.daySlots.map((slot) => slot.scheduleId)).toEqual(['off']);
    // The slot of the whole day greys the hours shown without being named there; the late ones placed from now on.
    expect(layout.hours.map(({ hour, unavailable, slots }) => [hour, unavailable, slots.map((slot) => slot.scheduleId).join()])).toEqual([
      [9, true, 'work'],
      [10, true, 'work'],
      [11, true, 'work'],
    ]);
    expect(keys(layout).hours).toEqual(['9:', '10: late late-task', '11:']);
  });

  it('an event over several days: at its start the first day, in the head the middle days, at its end the last day', () => {
    const trip = item('trip', 'event', { startDate: '2026-11-24', endDate: '2026-11-26', time: { start: '18:00', end: '14:00' } });
    const first = myDayRows([trip], { day: '2026-11-24', now: NOW });
    expect(keys(first).hours).toEqual(['18: trip']);
    expect(first.hours[0].rows[0].part).toBe('start');
    expect(keys(myDayRows([trip], { day: TODAY, now: NOW }))).toMatchObject({ header: ['trip'], hours: ['10:'] });
    const last = myDayRows([trip], { day: '2026-11-26', now: NOW });
    expect(keys(last).hours).toEqual(['14: trip']);
    expect(last.hours[0].rows[0]).toMatchObject({ time: '14:00', part: 'end' });
    // Ending at midnight: it ended the day before.
    expect(keys(myDayRows([{ ...trip, time: { start: '18:00', end: '00:00' } }], { day: '2026-11-26', now: NOW })).hours).toEqual([]);
    expect(keys(myDayRows([trip], { day: '2026-11-27', now: NOW }))).toEqual({ header: [], hours: [], unplaced: [], finished: [] });
  });
});

describe('myDayRows: items at fixed hours', () => {
  it('ordered by time, then events, routines, tasks; a time « jusqu’à » alone places it', () => {
    const items = [
      item('task', 'task', { ownHours: true, windows: [{ fromTime: '09:00', dueTime: null }] }),
      item('until', 'routine', { time: { start: null, end: '09:00' } }),
      item('meeting', 'event', { time: { start: '09:00', end: '10:00' } }),
      item('early', 'routine', { time: { start: '09:15', end: null } }),
    ];
    expect(keys(myDayRows(items, { day: '2026-11-26', now: NOW })).hours).toEqual(['9: meeting until task early']);
  });

  it('several windows: the next one still to come today, the first one another day, the others told', () => {
    const windows = [
      { fromTime: null, dueTime: '08:00' },
      { fromTime: '12:00', dueTime: '13:00' },
      { fromTime: '19:00', dueTime: null },
    ];
    const call = (fields: Partial<MyDayItem> = {}) => item('call', 'task', { ownHours: true, windows, ...fields });
    const today = myDayRows([call()], { day: TODAY, now: NOW });
    expect(keys(today).hours).toEqual(['10:', '12: call']);
    expect(today.hours[1].rows[0]).toMatchObject({ time: '12:00', window: windows[1], otherWindows: [windows[0], windows[2]] });
    expect(keys(myDayRows([call()], { day: '2026-11-26', now: NOW })).hours).toEqual(['0: call']);
    // A window under way is still to come; once all are past, the last one.
    expect(keys(myDayRows([call()], { day: TODAY, now: parisInstant(TODAY, '12:59') })).hours).toEqual(['12: call']);
    const underWay = myDayRows([call({ windows: [{ fromTime: null, dueTime: '12:00' }] })], { day: TODAY, now: NOW });
    expect(underWay.hours.map((hour) => [hour.hour, hour.rows.map((row) => row.time).join()])).toEqual([[10, '10:30']]);
    expect(keys(myDayRows([call({ windows: [windows[0], windows[1]] })], { day: TODAY, now: parisInstant(TODAY, '20:00') })).hours).toEqual(['12: call', '20:']);
  });

  it('no window that day: left out, even late or linked to an event; done that day, at the bottom', () => {
    const never = { windows: [] };
    const left = myDayRows(
      [item('meeting', 'event', { time: { start: '14:00', end: null } }), item('late', 'task', { ...never, late: true }), item('linked', 'task', { ...never, eventKeys: ['meeting'] }), item('done', 'task', { ...never, done: true })],
      { day: TODAY, now: NOW },
    );
    expect(keys(left)).toEqual({ header: [], hours: ['10:', '14: meeting'], unplaced: [], finished: ['done'] });
  });

  it('done at the bottom in the order they were done, then cancelled; a cancelled event stays at its place', () => {
    const items = [
      item('cancelled', 'task', { cancelled: true }),
      item('late-done', 'routine', { done: true, doneAt: '09:40', time: { start: '08:00', end: null } }),
      item('done-early', 'task', { done: true, doneAt: '07:05' }),
      item('called-off', 'event', { cancelled: true, time: { start: '15:00', end: '16:00' } }),
    ];
    expect(keys(myDayRows(items, { day: TODAY, now: NOW }))).toMatchObject({ hours: ['10:', '15: called-off'], finished: ['done-early', 'late-done', 'cancelled'] });
    const others = [item('late-cancelled', 'routine', { late: true, cancelled: true }), item('all-day-done', 'routine', { allDay: true, done: true })];
    expect(keys(myDayRows(others, { day: TODAY, now: NOW }))).toMatchObject({ header: [], finished: ['all-day-done', 'late-cancelled'] });
  });

  it('linked to an event shown that day: under it, nowhere else, done last, taking no free zone of its own', () => {
    const items = [
      item('slides', 'task', { eventKeys: ['other', 'meeting'], ownHours: true, windows: [{ fromTime: '08:00', dueTime: null }] }),
      item('notes', 'task', { eventKeys: ['meeting'], done: true, doneAt: '09:00' }),
      item('meeting', 'event', { time: { start: '14:00', end: '15:00' } }),
      item('agenda', 'task', { eventKeys: ['meeting'], duration: 600 }),
      item('alone', 'task', { eventKeys: ['absent'], duration: 30 }),
    ];
    const layout = myDayRows(items, { day: TODAY, now: NOW });
    expect(keys(layout)).toEqual({ header: [], hours: ['10: alone', '14: meeting(slides agenda notes)'], unplaced: [], finished: [] });
  });

  it('linked to a hidden event: no free zone all the same, shown on its own at the time of the event', () => {
    const items = [item('meeting', 'event', { hidden: true, time: { start: '14:00', end: '15:00' } }), item('agenda', 'task', { eventKeys: ['meeting'], duration: 60 }), item('write', 'task', { duration: 30 })];
    expect(keys(myDayRows(items, { day: TODAY, now: NOW })).hours).toEqual(['10: write', '14: agenda']);
    // At the time of the event, it keeps its « Durée » busy: nothing free starts within it.
    const busy = [item('meeting', 'event', { hidden: true, free: true, time: { start: '10:30', end: '11:00' } }), item('agenda', 'task', { eventKeys: ['meeting'], duration: 60 }), item('write', 'task', { duration: 30 })];
    expect(timesOf(myDayRows(busy, { day: TODAY, now: NOW }))).toEqual({ agenda: '10:30', write: '11:30' });
  });

  it('linked to an event shown or hidden: the same free zones (its « Durée » busy from the event)', () => {
    const items = (hidden: boolean) => [
      item('meeting', 'event', { hidden, free: true, time: { start: '10:30', end: '11:00' } }),
      item('agenda', 'task', { eventKeys: ['meeting'], duration: 60 }),
      item('write', 'task', { duration: 30 }),
    ];
    const shown = myDayRows(items(false), { day: TODAY, now: NOW });
    const hidden = myDayRows(items(true), { day: TODAY, now: NOW });
    expect(timesOf(shown)).toMatchObject({ write: '11:30' });
    expect(timesOf(hidden)).toMatchObject({ write: '11:30', agenda: '10:30' });
    expect(keys(shown).hours).toEqual(['10: meeting(agenda)', '11: write']);
  });

  it('placed at its « jusqu’à » alone: its « Durée » busy up to it; a time of 24:00 in the last hour', () => {
    const items = [item('pills', 'routine', { time: { start: null, end: '12:00' }, duration: 60 }), item('write', 'task', { duration: 60, dueDate: '2026-11-25' })];
    // 10:30–11:00 free before the hour of « pills » (11:00–12:00): « write » after it.
    expect(timesOf(myDayRows(items, { day: TODAY, now: NOW }))).toEqual({ pills: '12:00', write: '12:00' });
    expect(keys(myDayRows([item('late', 'routine', { time: { start: null, end: '24:00' } })], { day: '2026-11-26', now: NOW })).hours).toEqual(['23: late']);
  });

  it('hours shown: those with a row, a slot, or the hour of now; slots met and unavailable', () => {
    const slots: MyDaySlot[] = [
      { scheduleId: 'work', start: '09:00', end: '10:30', allDay: false },
      { scheduleId: 'sleep', start: '22:30', end: '23:59', allDay: false, unavailable: true },
    ];
    const layout = myDayRows([item('meeting', 'event', { time: { start: '14:00', end: '15:00' } })], { day: TODAY, now: NOW, slots });
    expect(layout.hours.map(({ hour, current, unavailable, slots }) => [hour, current, unavailable, slots.map((slot) => slot.scheduleId).join()])).toEqual([
      [9, false, false, 'work'],
      [10, true, false, 'work'],
      [14, false, false, ''],
      [22, false, true, 'sleep'],
      [23, false, true, 'sleep'],
    ]);
    expect(myDayRows([], { day: '2026-11-26', now: NOW }).hours).toEqual([]);
  });

  it('today and the hour of now in Paris, around the changes of time', () => {
    // 2026-03-29: 01:59 then 03:00 in Paris.
    const spring = myDayRows([], { day: '2026-03-29', now: new Date('2026-03-29T01:30:00Z') });
    expect(spring.hours.map((hour) => [hour.hour, hour.current])).toEqual([[3, true]]);
    // 2026-10-25: 02:00–02:59 twice; 23:30 in Paris is 22:30 UTC.
    expect(myDayRows([], { day: '2026-10-25', now: new Date('2026-10-25T22:30:00Z') }).hours.map((hour) => hour.hour)).toEqual([23]);
    expect(myDayRows([], { day: '2026-10-25', now: new Date('2026-10-25T23:30:00Z') }).hours).toEqual([]);
    // Midnight in Paris is still the day before in New York, already the day after in Tokyo.
    expect(myDayRows([], { day: TODAY, now: new Date('2026-11-24T23:10:00Z') }).hours.map((hour) => hour.hour)).toEqual([0]);
  });
});

describe('myDayRows: « N’importe quand » and late items in the free zones', () => {
  it('from now on today, the whole day another day; out of « Indisponible » and of the items at fixed hours', () => {
    const items = [item('meeting', 'event', { time: { start: '10:00', end: '12:00' } }), item('write', 'task', { duration: 30 })];
    expect(timesOf(myDayRows(items, { day: TODAY, now: NOW }))).toMatchObject({ write: '12:00' });
    // Another day: from the start of the day, out of the slots « Indisponible » (the night up to 07:00).
    const open = [zone('07:00', '22:00')];
    expect(timesOf(myDayRows(items, { day: '2026-11-26', now: NOW, open }))).toMatchObject({ write: '07:00' });
    // An event « Libre », or cancelled, keeps nothing busy.
    expect(timesOf(myDayRows([item('meeting', 'event', { free: true, time: { start: '10:00', end: '12:00' } }), items[1]], { day: TODAY, now: NOW }))).toMatchObject({ write: '10:30' });
    // A routine at fixed hours keeps its « Durée » busy; without « Durée », nothing.
    const routines = [item('walk', 'routine', { time: { start: '10:30', end: '11:30' }, duration: 45 }), item('pills', 'routine', { time: { start: '11:15', end: null } }), item('write', 'task', { duration: 30 })];
    expect(timesOf(myDayRows(routines, { day: TODAY, now: NOW }))).toMatchObject({ walk: '10:30', pills: '11:15', write: '11:15' });
  });

  it('without « Durée »: a line with no length at the start of its zone, keeping nothing busy', () => {
    const items = [item('call', 'task'), item('read', 'routine', { duration: 60 }), item('mail', 'task')];
    const layout = myDayRows(items, { day: TODAY, now: NOW });
    // « mail » after « read »: the start of the zone left once « read » took its hour.
    expect(timesOf(layout)).toEqual({ call: '10:30', read: '10:30', mail: '11:30' });
    expect(keys(layout).hours).toEqual(['10: read call', '11: mail']);
  });

  it('in order: priority, then late first, then the due day closest first, then as given', () => {
    const one = { duration: 60 };
    const items = [
      item('later', 'task', { ...one, dueDate: '2026-12-10' }),
      item('none', 'task', one),
      item('soon', 'task', { ...one, dueDate: '2026-11-27' }),
      item('late', 'routine', { ...one, late: true, dueDate: '2026-11-20', time: { start: '08:00', end: '09:00' } }),
      item('urgent', 'task', { ...one, priority: 0, dueDate: '2026-12-31' }),
      item('low', 'task', { ...one, priority: 3, late: true }),
    ];
    expect(timesOf(myDayRows(items, { day: TODAY, now: NOW }))).toEqual({ urgent: '10:30', low: '11:30', late: '12:30', soon: '13:30', later: '14:30', none: '15:30' });
    // Another day, a late routine is no longer late: at its own hours.
    expect(timesOf(myDayRows(items, { day: '2026-11-26', now: NOW }))).toMatchObject({ late: '08:00', urgent: '00:00' });
  });

  it('in its windows: once, in the first free zone of its windows long enough', () => {
    const windows = [
      { fromTime: '08:00', dueTime: '09:00' },
      { fromTime: '14:00', dueTime: '15:00' },
      { fromTime: '17:00', dueTime: '19:00' },
    ];
    const items = [item('meeting', 'event', { time: { start: '14:30', end: '15:00' } }), item('call', 'task', { windows, duration: 45 })];
    // Today from 10:30: 14:00–14:30 is too short, 17:00 fits.
    const layout = myDayRows(items, { day: TODAY, now: NOW });
    expect(keys(layout).hours).toEqual(['10:', '14: meeting', '17: call']);
    expect(layout.hours[2].rows[0]).toMatchObject({ time: '17:00', window: null, otherWindows: [] });
    // Another day: the first one.
    expect(timesOf(myDayRows(items, { day: '2026-11-26', now: NOW }))).toMatchObject({ call: '08:00' });
    // « Horaires » of the whole day: nothing to place it by, in the free zones.
    expect(timesOf(myDayRows([item('all', 'task', { ownHours: true, windows: [{ fromTime: null, dueTime: null }] })], { day: TODAY, now: NOW }))).toEqual({ all: '10:30' });
  });

  it('with no free zone long enough: « Sans place », in the order they were placed', () => {
    const items = [item('evening', 'event', { time: { start: '12:00', end: '24:00' } }), item('long', 'task', { duration: 120 }), item('first', 'task', { duration: 60, priority: 0 }), item('short', 'task', { duration: 45 }), item('fits', 'task', { duration: 30 })];
    const layout = myDayRows(items, { day: TODAY, now: NOW });
    // 10:30–12:00 free: « first » takes an hour, « fits » the half-hour left.
    expect(keys(layout)).toMatchObject({ hours: ['10: first', '11: fits', '12: evening'], unplaced: ['long', 'short'] });
    // Past the end of the day today: no zone left at all.
    expect(keys(myDayRows([item('call', 'task')], { day: TODAY, now: NOW, open: [zone('00:00', '10:00')] }))).toMatchObject({ unplaced: ['call'] });
  });

  it('late, its windows of today passed or full: in the first free zone of the day all the same', () => {
    const morning = [{ fromTime: '08:00', dueTime: '10:00' }];
    const items = [item('late', 'task', { late: true, windows: morning, duration: 30 }), item('ontime', 'task', { windows: morning, duration: 30 })];
    // At 10:30 the morning is past: the late one in the first free zone, the other one nowhere.
    expect(keys(myDayRows(items, { day: TODAY, now: NOW }))).toMatchObject({ hours: ['10: late'], unplaced: ['ontime'] });
    // Its window still to come but full: the first free zone after it.
    const afternoon = [{ fromTime: '14:00', dueTime: '15:00' }];
    const full = [item('meeting', 'event', { time: { start: '14:00', end: '15:00' } }), item('late', 'task', { late: true, windows: afternoon, duration: 30 })];
    expect(timesOf(myDayRows(full, { day: TODAY, now: NOW }))).toMatchObject({ late: '10:30' });
    // Nowhere long enough in the whole day: « Sans place ».
    expect(keys(myDayRows([item('late', 'task', { late: true, windows: morning, duration: 900 })], { day: TODAY, now: NOW }))).toMatchObject({ unplaced: ['late'] });
  });

  it('the items hidden by the settings keep their hours and their zone, without being shown', () => {
    const items = [item('meeting', 'event', { hidden: true, time: { start: '10:00', end: '12:00' } }), item('first', 'task', { hidden: true, duration: 60, priority: 0 }), item('write', 'task', { duration: 30 })];
    const layout = myDayRows(items, { day: TODAY, now: NOW });
    expect(keys(layout).hours).toEqual(['10:', '13: write']);
  });
});

describe('myDayRows: parents above their items, at each hour', () => {
  it('a parent routine is shown at each hour where it has items, never placed itself', () => {
    const items = [
      item('morning', 'routineGroup', { parentOnly: true }),
      item('a', 'routine', { parentKey: 'morning', time: { start: '08:00', end: null } }),
      item('b', 'routine', { parentKey: 'morning', time: { start: '18:00', end: null } }),
      item('c', 'routine', { parentKey: 'morning', time: { start: '08:30', end: null } }),
      item('done', 'routine', { parentKey: 'morning', done: true, doneAt: '07:10' }),
    ];
    expect(keys(myDayRows(items, { day: '2026-11-26', now: NOW }))).toEqual({ header: [], hours: ['8: ^morning(a c)', '18: ^morning(b)'], unplaced: [], finished: ['^morning(done)'] });
  });

  it('every parent up to the top, a parent task in the day keeping its own row', () => {
    const items = [
      item('top', 'routineGroup', { parentOnly: true }),
      item('inner', 'routineGroup', { parentOnly: true, parentKey: 'top' }),
      item('a', 'routine', { parentKey: 'inner', time: { start: '15:00', end: null } }),
      item('project', 'task', { ownHours: true, windows: [{ fromTime: '09:00', dueTime: '10:00' }] }),
      item('step', 'task', { parentKey: 'project', ownHours: true, windows: [{ fromTime: '16:00', dueTime: null }] }),
      item('same', 'task', { parentKey: 'project', ownHours: true, windows: [{ fromTime: '09:30', dueTime: null }] }),
    ];
    expect(keys(myDayRows(items, { day: '2026-11-26', now: NOW })).hours).toEqual(['9: project(same)', '15: ^top(^inner(a))', '16: ^project(step)']);
  });

  it('a parent with no item of its own is shown at each hour where its children are, above them', () => {
    const items = [
      item('home', 'routineGroup', { parentOnly: true }),
      item('morning', 'routineGroup', { parentOnly: true, parentKey: 'home' }),
      item('evening', 'routineGroup', { parentOnly: true, parentKey: 'home' }),
      item('a', 'routine', { parentKey: 'morning', time: { start: '08:00', end: null } }),
      item('b', 'routine', { parentKey: 'evening', time: { start: '18:00', end: null } }),
      item('c', 'routine', { parentKey: 'evening', time: { start: '08:15', end: null } }),
    ];
    expect(keys(myDayRows(items, { day: '2026-11-26', now: NOW })).hours).toEqual(['8: ^home(^morning(a) ^evening(c))', '18: ^home(^evening(b))']);
  });

  it('a parent hidden by the settings still heads its items shown; a loop in the parents is cut', () => {
    const items = [item('hidden', 'task', { hidden: true, ownHours: true, windows: [{ fromTime: '09:00', dueTime: null }] }), item('child', 'task', { parentKey: 'hidden', ownHours: true, windows: [{ fromTime: '11:00', dueTime: null }] })];
    expect(keys(myDayRows(items, { day: '2026-11-26', now: NOW })).hours).toEqual(['11: ^hidden(child)']);
    const loop = [item('x', 'task', { parentKey: 'y', time: { start: '09:00', end: null }, ownHours: true }), item('y', 'task', { parentKey: 'x', time: { start: '10:00', end: null }, ownHours: true })];
    expect(keys(myDayRows(loop, { day: '2026-11-26', now: NOW })).hours).toEqual(['9: x', '10: y']);
  });

  it('under an event, the linked items under their parent too', () => {
    const items = [item('meeting', 'event', { time: { start: '11:00', end: '12:00' } }), item('group', 'routineGroup', { parentOnly: true }), item('b', 'routine', { parentKey: 'group', eventKeys: ['meeting'] })];
    expect(keys(myDayRows(items, { day: '2026-11-26', now: NOW })).hours).toEqual(['11: meeting(^group(b))']);
  });
});

describe('myDayRows: the deliveries of the orders', () => {
  it('at its time, after the tasks; late today at its hours all the same (its period before today: at the head); received at the bottom', () => {
    const layout = myDayRows(
      [
        item('d-late', 'delivery', { late: true }),
        item('d-late-8', 'delivery', { late: true, time: { start: '08:00', end: '09:00' } }),
        item('t-17', 'task', { ownHours: true, windows: [{ fromTime: '17:00', dueTime: null }] }),
        item('d-17', 'delivery', { time: { start: '17:00', end: '19:00' } }),
        item('d-done', 'delivery', { done: true, doneAt: '09:12' }),
      ],
      { day: TODAY, now: NOW },
    );
    expect(keys(layout)).toEqual({ header: ['d-late'], hours: ['8: d-late-8', '10:', '17: t-17 d-17'], unplaced: [], finished: ['d-done'] });
  });

  it('a period over several days: its start the first day, the head the middle days, its end the last day', () => {
    const delivery = item('d', 'delivery', { startDate: '2026-11-24', endDate: '2026-11-26', time: { start: '08:00', end: '18:00' } });
    expect(keys(myDayRows([delivery], { day: '2026-11-24', now: NOW })).hours).toEqual(['8: d']);
    expect(keys(myDayRows([delivery], { day: TODAY, now: NOW })).header).toEqual(['d']);
    expect(keys(myDayRows([delivery], { day: '2026-11-26', now: NOW })).hours).toEqual(['18: d']);
  });
});
