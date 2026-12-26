import { describe, expect, it } from 'vitest';
import {
  momentsDone,
  momentsRequired,
  openingOver,
  stateLateFrom,
  possibleSlots,
  routineBulkDoneAt,
  routineCountsOn,
  routineDoneDay,
  routineDayEntries,
  routineGroupIds,
  routineGroupStatesOn,
  routineMomentShown,
  routineSlotShownOn,
  momentDoneDay,
  openOn,
  routineTickPrefill,
  type RoutineDayRoutine,
  type RoutineTickOccurrence,
  type RoutineTickSlot,
} from '../../src/routines/routine-ticks';
import { caseSpans } from '../../src/dates/repetition';
import { routineOpenDate, routineStateAt } from '../../src/routines/routines';
import { conditionWindows, scheduleSlotsOn, windowsAllowed, type SlotCondition } from '../../src/calendar/slot-conditions';
import { rule } from '../rules';
import { schedule, scheduleCase } from '../calendar/schedules';

/** 25 Nov 2026, 14:30 in Paris (UTC+1 in winter). */
const NOW = new Date('2026-11-25T13:30:00Z');

describe('possibleSlots', () => {
  it('keeps the moments possible in the occurrence, each at its rank: one left gives one check, on its own rank', () => {
    const slots = [
      { index: 0, optional: false, possible: false },
      { index: 1, optional: false, possible: false },
      { index: 2, optional: false, possible: true },
    ];
    expect(possibleSlots(slots).map((slot) => slot.index)).toEqual([2]);
  });

  it('two moments possible: two checks', () => {
    const slots = [
      { index: 0, optional: false, possible: true },
      { index: 1, optional: true, possible: true },
      { index: 2, optional: false, possible: false },
    ];
    expect(possibleSlots(slots).map((slot) => slot.index)).toEqual([0, 1]);
  });

  it('`possible` not given (a routine without days nor cases): every moment, unchanged', () => {
    const slots: { index: number; possible?: boolean }[] = [{ index: 0 }, { index: 1 }];
    expect(possibleSlots(slots)).toEqual(slots);
  });
});

describe('routineTickPrefill', () => {
  it('proposes now while its scheduled time is still to come', () => {
    expect(routineTickPrefill({ dueDate: '2026-11-25', fromTime: null, dueTime: '18:00' }, NOW)).toEqual({ day: '2026-11-25', time: '14:30' });
  });

  it('proposes its scheduled time (« jusqu’à », else « dès ») once past', () => {
    expect(routineTickPrefill({ dueDate: '2026-11-25', fromTime: '07:00', dueTime: '09:00' }, NOW)).toEqual({ day: '2026-11-25', time: '09:00' });
    expect(routineTickPrefill({ dueDate: '2026-11-25', fromTime: '07:00', dueTime: null }, NOW)).toEqual({ day: '2026-11-25', time: '07:00' });
  });

  it('proposes now without any time', () => {
    expect(routineTickPrefill({ dueDate: '2026-11-25', fromTime: null, dueTime: null }, NOW)).toEqual({ day: '2026-11-25', time: '14:30' });
  });

  it('proposes the due day at its time when late, now without time', () => {
    expect(routineTickPrefill({ dueDate: '2026-11-20', fromTime: null, dueTime: '08:00' }, NOW)).toEqual({ day: '2026-11-20', time: '08:00' });
    expect(routineTickPrefill({ dueDate: '2026-11-20', fromTime: null, dueTime: null }, NOW)).toEqual({ day: '2026-11-25', time: '14:30' });
  });

  it('proposes now for an occurrence open and due later', () => {
    expect(routineTickPrefill({ dueDate: '2026-11-28', fromTime: null, dueTime: '08:00' }, NOW)).toEqual({ day: '2026-11-25', time: '14:30' });
  });

  it('proposes the day it is ticked from: its scheduled time, else the time of now', () => {
    expect(routineTickPrefill({ dueDate: '2026-11-28', fromTime: null, dueTime: '08:00' }, NOW, '2026-11-05')).toEqual({ day: '2026-11-05', time: '08:00' });
    expect(routineTickPrefill({ dueDate: '2026-11-28', fromTime: null, dueTime: null }, NOW, '2026-11-05')).toEqual({ day: '2026-11-05', time: '14:30' });
    expect(routineTickPrefill({ dueDate: '2026-11-28', fromTime: null, dueTime: '18:00' }, NOW, '2026-11-25')).toEqual({ day: '2026-11-25', time: '14:30' });
  });

  it('reads the day and the time in Paris, whatever the zone of the instant', () => {
    // 23:30 UTC on 24 Nov is already 25 Nov, 00:30 in Paris.
    const lateNight = new Date('2026-11-24T23:30:00Z');
    expect(routineTickPrefill({ dueDate: '2026-11-25', fromTime: null, dueTime: null }, lateNight)).toEqual({ day: '2026-11-25', time: '00:30' });
    // « jusqu’à 00:15 » on 25 Nov in Paris is 24 Nov, 23:15 UTC: past.
    expect(routineTickPrefill({ dueDate: '2026-11-25', fromTime: null, dueTime: '00:15' }, lateNight)).toEqual({ day: '2026-11-25', time: '00:15' });
    // Summer time (UTC+2): 08:00 in Paris is 06:00 UTC.
    expect(routineTickPrefill({ dueDate: '2026-07-01', fromTime: null, dueTime: '08:00' }, new Date('2026-07-01T06:30:00Z'))).toEqual({ day: '2026-07-01', time: '08:00' });
    expect(routineTickPrefill({ dueDate: '2026-07-01', fromTime: null, dueTime: '09:00' }, new Date('2026-07-01T06:30:00Z'))).toEqual({ day: '2026-07-01', time: '08:30' });
  });
});

describe('openOn', () => {
  // A night « 22:00–06:00 » due Monday 2 November 2026: its last window ends on Tuesday at 06:00 (05:00 UTC).
  const night = { startDate: '2026-11-02', dueDate: '2026-11-02', lastDate: '2026-11-03', lateFrom: '2026-11-03T05:00:00Z' };

  it('is open from its first day to its last day, the day after its due day until its last window has ended', () => {
    expect(openOn(night, '2026-11-01', new Date('2026-11-03T03:00:00Z'))).toBe(false);
    expect(openOn(night, '2026-11-02', new Date('2026-11-03T03:00:00Z'))).toBe(true);
    expect(openOn(night, '2026-11-03', new Date('2026-11-03T03:00:00Z'))).toBe(true);
    expect(openOn(night, '2026-11-03', new Date('2026-11-03T06:00:00Z'))).toBe(false);
    expect(openOn(night, '2026-11-04', new Date('2026-11-03T03:00:00Z'))).toBe(false);
  });

  it('stays open on its due day once its last window has ended; without a last day, until its due day', () => {
    expect(openOn(night, '2026-11-02', new Date('2026-11-04T08:00:00Z'))).toBe(true);
    expect(openOn({ ...night, lastDate: null, lateFrom: null }, '2026-11-02', new Date('2026-11-03T03:00:00Z'))).toBe(true);
    expect(openOn({ ...night, lastDate: null, lateFrom: null }, '2026-11-03', new Date('2026-11-03T03:00:00Z'))).toBe(false);
  });
});

describe('momentDoneDay', () => {
  it('is the day it was done in Paris, after midnight there the next day', () => {
    expect(momentDoneDay('2026-11-25T22:30:00Z')).toBe('2026-11-25');
    expect(momentDoneDay(new Date('2026-11-25T23:30:00Z'))).toBe('2026-11-26');
  });
});

describe('routineSlotShownOn', () => {
  const open = { startDate: '2026-11-01', dueDate: '2026-11-28' };

  it('shows a done time of the day on the day it was done, not on its due day', () => {
    const doneAt = '2026-11-05T09:00:00Z';
    expect(routineSlotShownOn(open, doneAt, '2026-11-05')).toBe(true);
    expect(routineSlotShownOn(open, doneAt, '2026-11-28')).toBe(false);
    expect(routineSlotShownOn(open, doneAt, '2026-11-01')).toBe(false);
  });

  it('shows a done time of the day on the day it was done even out of its opening (late)', () => {
    expect(routineSlotShownOn({ startDate: '2026-11-20', dueDate: '2026-11-20' }, new Date('2026-11-22T10:00:00Z'), '2026-11-22')).toBe(true);
  });

  it('shows one not done on each day of its opening, up to its due day', () => {
    expect(routineSlotShownOn(open, null, '2026-10-31')).toBe(false);
    expect(routineSlotShownOn(open, null, '2026-11-01')).toBe(true);
    expect(routineSlotShownOn(open, null, '2026-11-15')).toBe(true);
    expect(routineSlotShownOn(open, null, '2026-11-28')).toBe(true);
    expect(routineSlotShownOn(open, null, '2026-11-29')).toBe(false);
  });

  it('reads the day it was done in Paris', () => {
    // 23:30 UTC on 4 Nov is 5 Nov, 00:30 in Paris.
    expect(routineSlotShownOn(open, '2026-11-04T23:30:00Z', '2026-11-05')).toBe(true);
    expect(routineSlotShownOn(open, '2026-11-04T23:30:00Z', '2026-11-04')).toBe(false);
  });

  it('never shows a cancelled occurrence', () => {
    expect(routineSlotShownOn({ ...open, cancelled: true }, null, '2026-11-05')).toBe(false);
    expect(routineSlotShownOn({ ...open, cancelled: true }, '2026-11-05T09:00:00Z', '2026-11-05')).toBe(false);
  });
});

describe('routineBulkDoneAt', () => {
  it('takes the day chosen at its scheduled time (« jusqu’à », else « dès »)', () => {
    expect(routineBulkDoneAt('2026-11-20', { fromTime: '07:00', dueTime: '09:00' }, NOW).toISOString()).toBe('2026-11-20T08:00:00.000Z');
    expect(routineBulkDoneAt('2026-11-20', { fromTime: '07:00', dueTime: null }, NOW).toISOString()).toBe('2026-11-20T06:00:00.000Z');
  });

  it('takes now today and noon another day without any time', () => {
    expect(routineBulkDoneAt('2026-11-25', { fromTime: null, dueTime: null }, NOW)).toEqual(NOW);
    expect(routineBulkDoneAt('2026-11-20', { fromTime: null, dueTime: null }, NOW).toISOString()).toBe('2026-11-20T11:00:00.000Z');
  });

  it('never gives a time still to come: now instead', () => {
    expect(routineBulkDoneAt('2026-11-25', { fromTime: null, dueTime: '18:00' }, NOW)).toEqual(NOW);
    expect(routineBulkDoneAt('2026-11-26', { fromTime: null, dueTime: null }, NOW)).toEqual(NOW);
  });

  it('reads the day and its time in Paris (summer time)', () => {
    expect(routineBulkDoneAt('2026-07-01', { fromTime: null, dueTime: '08:00' }, NOW).toISOString()).toBe('2026-07-01T06:00:00.000Z');
  });
});

const DAY = '2026-11-25';

/**
 * A routine of a test, its current occurrence on the day.
 * @param {string} id Id.
 * @param {string | null} [parentId] Parent. Optional. Default = none.
 * @param {Partial<RoutineDayRoutine>} [fields] Other fields. Optional.
 * @returns {RoutineDayRoutine} Routine.
 */
const routine = (id: string, parentId: string | null = null, fields: Partial<RoutineDayRoutine> = {}): RoutineDayRoutine => ({
  id,
  parentId,
  archived: false,
  currentDate: DAY,
  currentDueDate: DAY,
  done: false,
  slots: [],
  ...fields,
});

/**
 * A time of the day of a test.
 * @param {number} index Rank.
 * @param {boolean} done Ticked.
 * @param {Partial<RoutineTickSlot>} [fields] Other fields. Optional.
 * @returns {RoutineTickSlot} Time of the day.
 */
const slot = (index: number, done: boolean, fields: Partial<RoutineTickSlot> = {}): RoutineTickSlot => ({ index, optional: false, doneAt: done ? '2026-11-25T08:00:00Z' : null, ...fields });

/**
 * An occurrence of a test, open and due on the day.
 * @param {string} routineId Routine.
 * @param {RoutineTickSlot[]} slots Times of the day.
 * @param {Partial<RoutineTickOccurrence>} [fields] Other fields. Optional.
 * @returns {RoutineTickOccurrence} Occurrence.
 */
const occurrence = (routineId: string, slots: RoutineTickSlot[], fields: Partial<RoutineTickOccurrence> = {}): RoutineTickOccurrence => ({
  routineId,
  date: DAY,
  startDate: DAY,
  dueDate: DAY,
  slots,
  ...fields,
});

describe('routineGroupIds', () => {
  it('a routine with a sub-routine not archived is a group', () => {
    expect(routineGroupIds([routine('p'), routine('a', 'p')])).toEqual(new Set(['p']));
  });

  it('a routine whose sub-routines are all archived is an ordinary one again', () => {
    expect(routineGroupIds([routine('p'), routine('a', 'p', { archived: true })])).toEqual(new Set());
  });

  it('a draft sub-routine counts nowhere: its parent is no group of it', () => {
    expect(routineGroupIds([routine('p'), routine('a', 'p', { draft: true })])).toEqual(new Set());
  });

  it('a draft lists no time of the day', () => {
    const occurrence = { routineId: 'a', date: DAY, dueDate: DAY, startDate: DAY, cancelled: false, archived: false, slots: [{ index: 0, optional: false, doneAt: null }] };
    expect(routineDayEntries([routine('a')], [occurrence], DAY, { today: DAY })).toHaveLength(1);
    expect(routineDayEntries([routine('a', null, { draft: true })], [occurrence], DAY, { today: DAY })).toEqual([]);
  });
});

describe('routineGroupStatesOn', () => {
  const tree = [routine('p'), routine('a', 'p'), routine('b', 'p'), routine('c', 'p')];

  it('a group is present only on a day one of its sub-routines counts', () => {
    expect(routineGroupStatesOn(tree, [], DAY).has('p')).toBe(false);
    // Opened later, or due before: it does not count.
    const outside = [occurrence('a', [slot(0, false)], { startDate: '2026-11-26', dueDate: '2026-11-28' }), occurrence('b', [slot(0, false)], { startDate: '2026-11-20', dueDate: '2026-11-24' })];
    expect(routineGroupStatesOn(tree, outside, DAY).has('p')).toBe(false);
  });

  it('a sub-routine counts on each day of its window until done, then on its done day only', () => {
    const open = (doneAt: string | null) => [occurrence('a', [slot(0, false, { doneAt })], { startDate: '2026-11-23', dueDate: '2026-11-27' })];
    // Not done: from its « Ouverture » to its due day.
    for (const day of ['2026-11-23', '2026-11-25', '2026-11-27']) expect(routineGroupStatesOn(tree, open(null), day).get('p')).toMatchObject({ counted: 1, done: 0 });
    expect(routineGroupStatesOn(tree, open(null), '2026-11-22').has('p')).toBe(false);
    expect(routineGroupStatesOn(tree, open(null), '2026-11-28').has('p')).toBe(false);
    // Done on the 25th (in Paris): counted that day only, as done; neither the days before (nothing to tick) nor after.
    const done = open('2026-11-25T08:00:00Z');
    expect(routineGroupStatesOn(tree, done, '2026-11-23').has('p')).toBe(false);
    expect(routineGroupStatesOn(tree, done, '2026-11-24').has('p')).toBe(false);
    expect(routineGroupStatesOn(tree, done, DAY).get('p')).toMatchObject({ counted: 1, done: 1, complete: true });
    expect(routineGroupStatesOn(tree, done, '2026-11-26').has('p')).toBe(false);
    expect(routineGroupStatesOn(tree, done, '2026-11-27').has('p')).toBe(false);
  });

  it('a sub-routine opened and due the same day counts that day only', () => {
    expect(routineGroupStatesOn(tree, [occurrence('a', [slot(0, false)])], DAY).get('p')).toMatchObject({ counted: 1, done: 0 });
    expect(routineGroupStatesOn(tree, [occurrence('a', [slot(0, false)])], '2026-11-24').has('p')).toBe(false);
    expect(routineGroupStatesOn(tree, [occurrence('a', [slot(0, false)])], '2026-11-26').has('p')).toBe(false);
  });

  it('a cancelled occurrence does not count', () => {
    expect(routineGroupStatesOn(tree, [occurrence('a', [slot(0, false)], { cancelled: true })], DAY).has('p')).toBe(false);
  });

  it('counts the sub-routines due done out of those due (« 2/3 »), done once all are', () => {
    const occurrences = [occurrence('a', [slot(0, true)]), occurrence('b', [slot(0, true)]), occurrence('c', [slot(0, false)])];
    expect(routineGroupStatesOn(tree, occurrences, DAY).get('p')).toMatchObject({ counted: 3, done: 2, complete: false });
    const all = [occurrence('a', [slot(0, true)]), occurrence('b', [slot(0, true)]), occurrence('c', [slot(0, true)])];
    expect(routineGroupStatesOn(tree, all, DAY).get('p')).toMatchObject({ counted: 3, done: 3, complete: true });
  });

  it('a sub-routine is done once every required moment of its occurrence is ticked, that day or before', () => {
    const window = { startDate: '2026-11-23', dueDate: '2026-11-27' };
    const occurrences = [
      // One moment ticked the day before, the other that day: done.
      occurrence('a', [slot(0, true, { doneAt: '2026-11-24T08:00:00Z' }), slot(1, true)], window),
      // One moment ticked the day before, the other not: still counted, not done.
      occurrence('b', [slot(0, true, { doneAt: '2026-11-24T08:00:00Z' }), slot(1, false)], window),
      // Done after that day (a past day shown again): it does not count that day.
      occurrence('c', [slot(0, true, { doneAt: '2026-11-26T08:00:00Z' })], window),
      // Not done, a moment ticked after that day: counted, that moment not done that day.
      occurrence('c', [slot(0, true, { doneAt: '2026-11-26T08:00:00Z' }), slot(1, false)], { ...window, date: '2026-11-26' }),
    ];
    expect(routineGroupStatesOn(tree, occurrences, DAY).get('p')).toMatchObject({ counted: 3, done: 1, complete: false });
  });

  it('a moment impossible in the occurrence (none of its days in it) is neither required nor missing', () => {
    const window = { startDate: '2026-11-23', dueDate: '2026-11-27' };
    // Moment 0 ticked, moment 1 possible on no day of the occurrence: done.
    const occurrences = [occurrence('a', [slot(0, true), slot(1, false, { windows: [], possible: false })], window)];
    expect(routineGroupStatesOn(tree, occurrences, DAY).get('p')).toMatchObject({ counted: 1, done: 1, complete: true, moments: [{ index: 0, done: true }] });
    expect(routineDoneDay(occurrences[0])).toBe(DAY);
    // Moment 1 possible another day of the occurrence (no window that day only): still required.
    const later = [occurrence('a', [slot(0, true), slot(1, false, { windows: [], possible: true })], window)];
    expect(routineGroupStatesOn(tree, later, DAY).get('p')).toMatchObject({ counted: 1, done: 0, complete: false });
    expect(routineDoneDay(later[0])).toBeNull();
  });

  it('a sub-routine with optional moments only does not count, but makes its parent present (without progress)', () => {
    expect(routineGroupStatesOn(tree, [occurrence('a', [slot(0, false, { optional: true })])], DAY).get('p')).toEqual({ counted: 0, done: 0, complete: false, moments: [] });
    // Its optional moment ticked that day: done (its head dimmed).
    expect(routineGroupStatesOn(tree, [occurrence('a', [slot(0, true, { optional: true })])], DAY).get('p')).toMatchObject({ counted: 0, complete: true });
    // One of its optional moments ticked, not the other: done, as everywhere (at least one tick).
    expect(routineGroupStatesOn(tree, [occurrence('a', [slot(0, true, { optional: true }), slot(1, false, { optional: true })])], DAY).get('p')).toMatchObject({ counted: 0, complete: true });
    // Two sub-routines present through optional moments: done once each has one ticked.
    const two = [occurrence('a', [slot(0, true, { optional: true })]), occurrence('b', [slot(0, false, { optional: true })])];
    expect(routineGroupStatesOn(tree, two, DAY).get('p')).toMatchObject({ counted: 0, complete: false });
    const both = [occurrence('a', [slot(0, true, { optional: true })]), occurrence('b', [slot(0, true, { optional: true })])];
    expect(routineGroupStatesOn(tree, both, DAY).get('p')).toMatchObject({ counted: 0, complete: true });
    // Two occurrences of the same sub-routine listed that day: each one needs one ticked.
    const twice = [occurrence('a', [slot(0, true, { optional: true })]), occurrence('a', [slot(0, false, { optional: true })], { date: '2026-11-24', startDate: '2026-11-24' })];
    expect(routineGroupStatesOn(tree, twice, DAY).get('p')).toMatchObject({ counted: 0, complete: false });
    // Open several days, read on the whole occurrence as the table: one optional moment ticked the day before, the
    // other still listed that day: done.
    const days = [occurrence('a', [slot(0, false, { optional: true, doneAt: '2026-11-24T08:00:00Z' }), slot(1, false, { optional: true })], { startDate: '2026-11-24', dueDate: '2026-11-26' })];
    expect(routineGroupStatesOn(tree, days, DAY).get('p')).toMatchObject({ counted: 0, complete: true });
    // Its required moment done the day before, an optional one still to tick: done.
    const required = [occurrence('a', [slot(0, false, { doneAt: '2026-11-24T08:00:00Z' }), slot(1, false, { optional: true })], { startDate: '2026-11-24', dueDate: '2026-11-26' })];
    expect(routineGroupStatesOn(tree, required, DAY).get('p')).toMatchObject({ counted: 0, complete: true });
    // A required moment possible another day of the occurrence, not ticked: not done, an optional one ticked or not.
    const later = [occurrence('a', [slot(0, true, { optional: true }), slot(1, false, { windows: [], possible: true })], { startDate: '2026-11-24', dueDate: '2026-11-26' })];
    expect(routineGroupStatesOn(tree, later, DAY).get('p')).toMatchObject({ counted: 0, complete: false });
    // A required moment possible on no day of the occurrence, not ticked, an optional one ticked: done.
    const impossible = [occurrence('a', [slot(0, true, { optional: true }), slot(1, false, { windows: [], possible: false })], { startDate: '2026-11-24', dueDate: '2026-11-26' })];
    expect(routineGroupStatesOn(tree, impossible, DAY).get('p')).toMatchObject({ counted: 0, complete: true });
    // Its only tick on a moment made impossible since (as the table): done; another optional one listed that day.
    const since = [occurrence('a', [slot(0, false, { doneAt: '2026-11-24T08:00:00Z', windows: [], possible: false }), slot(1, false, { optional: true })], { startDate: '2026-11-24', dueDate: '2026-11-26' })];
    expect(routineGroupStatesOn(tree, since, DAY).get('p')).toMatchObject({ counted: 0, complete: true });
    // Ticked before its « Ouverture »: done.
    const early = [occurrence('a', [slot(0, false, { optional: true, doneAt: '2026-11-20T08:00:00Z' }), slot(1, false, { optional: true })], { startDate: '2026-11-24', dueDate: '2026-11-26' })];
    expect(routineGroupStatesOn(tree, early, DAY).get('p')).toMatchObject({ counted: 0, complete: true });
    // A moment ticked a day after: not done that day.
    const after = [occurrence('a', [slot(0, false, { optional: true, doneAt: '2026-11-26T08:00:00Z' }), slot(1, false, { optional: true })], { startDate: '2026-11-24', dueDate: '2026-11-26' })];
    expect(routineGroupStatesOn(tree, after, DAY).get('p')).toMatchObject({ counted: 0, complete: false });
    // With another sub-routine counting: only that one counts.
    const occurrences = [occurrence('a', [slot(0, false, { optional: true })]), occurrence('b', [slot(0, true)])];
    expect(routineGroupStatesOn(tree, occurrences, DAY).get('p')).toMatchObject({ counted: 1, done: 1, complete: true });
    // Neither cancelled, nor its optional moments not allowed that day, nor out of its opening.
    for (const item of [
      occurrence('a', [slot(0, false, { optional: true })], { cancelled: true }),
      occurrence('a', [slot(0, false, { optional: true, windows: [] })]),
      occurrence('a', [slot(0, false, { optional: true })], { startDate: '2026-11-26', dueDate: '2026-11-27' }),
    ])
      expect(routineGroupStatesOn(tree, [item], DAY).has('p')).toBe(false);
  });

  it('a parent present through a sub-routine itself present through optional moments only', () => {
    const routines = [routine('p'), routine('g', 'p'), routine('a', 'g')];
    const states = routineGroupStatesOn(routines, [occurrence('a', [slot(0, false, { optional: true })])], DAY);
    expect(states.get('g')).toMatchObject({ counted: 0 });
    expect(states.get('p')).toMatchObject({ counted: 0, complete: false });
    const ticked = routineGroupStatesOn(routines, [occurrence('a', [slot(0, true, { optional: true })])], DAY);
    expect(ticked.get('p')).toMatchObject({ counted: 0, complete: true });
  });

  it('a sub-routine ticked before its « Ouverture » counts on its first day, as done', () => {
    const early = [occurrence('a', [slot(0, true, { doneAt: '2026-11-20T08:00:00Z' })], { startDate: '2026-11-23', dueDate: '2026-11-27' })];
    expect(routineGroupStatesOn(tree, early, '2026-11-23').get('p')).toMatchObject({ counted: 1, done: 1 });
    expect(routineGroupStatesOn(tree, early, '2026-11-24').has('p')).toBe(false);
  });

  it('optional moments do not count', () => {
    const occurrences = [occurrence('a', [slot(0, true), slot(1, false, { optional: true })])];
    const state = routineGroupStatesOn(tree, occurrences, DAY).get('p');
    expect(state).toMatchObject({ counted: 1, done: 1, complete: true });
    expect(state?.moments.map((moment) => moment.index)).toEqual([0]);
  });

  it('moment M is done once every sub-routine due having it did it', () => {
    const occurrences = [
      occurrence('a', [slot(0, true, { fromTime: '08:00' }), slot(1, false, { fromTime: '12:00' })]),
      occurrence('b', [slot(0, true), slot(1, true)]),
      // Without moment 2: moment 2 of the group is that of « a » alone.
      occurrence('c', [slot(0, false), slot(1, true), slot(2, true)]),
    ];
    expect(routineGroupStatesOn(tree, occurrences, DAY).get('p')?.moments).toEqual([
      { index: 0, fromTime: '08:00', dueTime: null, done: false },
      { index: 1, fromTime: '12:00', dueTime: null, done: false },
      { index: 2, fromTime: null, dueTime: null, done: true },
    ]);
  });

  it('two occurrences of a sub-routine due the same day must both be done', () => {
    const occurrences = [occurrence('a', [slot(0, true)]), occurrence('a', [slot(0, false)], { date: '2026-11-24' })];
    expect(routineGroupStatesOn(tree, occurrences, DAY).get('p')).toMatchObject({ counted: 1, done: 0 });
  });

  it('archived sub-routines do not count', () => {
    const routines = [routine('p'), routine('a', 'p'), routine('b', 'p', { archived: true })];
    const occurrences = [occurrence('a', [slot(0, true)]), occurrence('b', [slot(0, false)])];
    expect(routineGroupStatesOn(routines, occurrences, DAY).get('p')).toMatchObject({ counted: 1, done: 1, complete: true });
  });

  it('a sub-routine that is a group counts by its own sub-routines, never by its own ticks', () => {
    const routines = [routine('p'), routine('g', 'p'), routine('a', 'g'), routine('b', 'p')];
    // Ticks of « g » itself, of before it had sub-routines: not read.
    const occurrences = [occurrence('g', [slot(0, true)]), occurrence('a', [slot(0, false)]), occurrence('b', [slot(0, true)])];
    const states = routineGroupStatesOn(routines, occurrences, DAY);
    expect(states.get('g')).toMatchObject({ counted: 1, done: 0 });
    expect(states.get('p')).toMatchObject({ counted: 2, done: 1, complete: false });
  });
});

describe('routineDoneDay', () => {
  it('is the day (in Paris) of the last required moment ticked, once all are', () => {
    const at = (slots: RoutineTickSlot[]) => routineDoneDay({ startDate: '2026-11-20', slots });
    expect(at([slot(0, true, { doneAt: '2026-11-23T08:00:00Z' }), slot(1, true, { doneAt: '2026-11-24T23:30:00Z' })])).toBe('2026-11-25');
    expect(at([slot(0, true), slot(1, false)])).toBeNull();
    expect(at([slot(0, true), slot(1, false, { optional: true })])).toBe(DAY);
    expect(at([])).toBeNull();
    expect(at([slot(0, true, { optional: true })])).toBeNull();
  });
});

describe('routineCountsOn', () => {
  it('never counts a cancelled occurrence', () => {
    expect(routineCountsOn(occurrence('a', [slot(0, false)], { cancelled: true }), DAY)).toBe(false);
  });
});

describe('routineDayEntries', () => {
  it('lists the optional moments not done of a sub-routine done before that day', () => {
    const slots = [slot(0, true, { doneAt: '2026-11-24T08:00:00Z' }), slot(1, false, { optional: true })];
    const occurrences = [occurrence('a', slots, { startDate: '2026-11-23', dueDate: '2026-11-27' })];
    expect(routineDayEntries([routine('p'), routine('a', 'p')], occurrences, DAY, { today: DAY }).map((entry) => entry.slot.index)).toEqual([1]);
  });

  it('late now: its required moments not done listed as late, its optional ones still listed on the day', () => {
    const lateFields = { currentLateFrom: '2026-11-25T08:00:00Z', slots: [slot(0, false), slot(1, false, { optional: true })] };
    const occurrences = [occurrence('l', [slot(0, false), slot(1, false, { optional: true })])];
    const entries = routineDayEntries([routine('l', null, lateFields)], occurrences, DAY, { today: DAY, now: NOW, allowedToday: () => null });
    expect(entries.map((entry) => [entry.slot.index, entry.late])).toEqual([
      [1, false],
      [0, true],
    ]);
    // Only optional moments, none ticked: not done, never late, its moments still listed.
    const optionalOnly = routine('o', null, { currentLateFrom: '2026-11-25T08:00:00Z', slots: [slot(0, false, { optional: true })] });
    const only = routineDayEntries([optionalOnly], [occurrence('o', [slot(0, false, { optional: true })])], DAY, { today: DAY, now: NOW, allowedToday: () => null });
    expect(only.map((entry) => [entry.slot.index, entry.late])).toEqual([[0, false]]);
  });

  it('never lists a group, nor its ticks; lists it again once it has no sub-routine not archived', () => {
    const occurrences = [occurrence('p', [slot(0, true)]), occurrence('a', [slot(0, false)])];
    const listed = (routines: RoutineDayRoutine[]) => routineDayEntries(routines, occurrences, DAY, { today: DAY }).map((entry) => entry.routine.id);
    expect(listed([routine('p'), routine('a', 'p')])).toEqual(['a']);
    expect(listed([routine('p'), routine('a', 'p', { archived: true })])).toEqual(['p']);
  });

  it('lists a cancelled occurrence on its due day only, and today the late ones within the hours allowed', () => {
    const late = routine('l', null, { currentDate: '2026-11-20', currentDueDate: '2026-11-20', currentLateFrom: '2026-11-20T23:00:00Z', slots: [slot(0, false, { fromTime: '08:00', dueTime: '09:00' }), slot(1, false, { optional: true })] });
    const occurrences = [occurrence('a', [slot(0, false)], { cancelled: true, startDate: '2026-11-20' })];
    const entries = routineDayEntries([routine('a'), late], occurrences, DAY, { today: DAY, allowedToday: () => null });
    expect(entries.map((entry) => [entry.routine.id, entry.late])).toEqual([
      ['a', false],
      ['l', true],
    ]);
    // Nothing allowed today: the late one is not listed; another day, no late one.
    expect(routineDayEntries([late], [], DAY, { today: DAY, allowedToday: () => [] })).toEqual([]);
    expect(routineDayEntries([late], [], '2026-11-24', { today: DAY, allowedToday: () => null })).toEqual([]);
    expect(routineDayEntries([routine('a')], occurrences, '2026-11-21', { today: DAY })).toEqual([]);
  });

  it('a cancelled occurrence lists the same moments as before its cancel: one moment in two windows once, not those without window that day', () => {
    const twoWindows = { fromTime: '10:00', dueTime: '15:00', windows: [{ fromTime: '10:00', dueTime: '12:00' }, { fromTime: '14:00', dueTime: '15:00' }] };
    const slots = [slot(0, false, twoWindows), slot(1, false, { fromTime: '18:00', dueTime: '19:00', windows: [], possible: false }), slot(2, false, { optional: true, windows: [] })];
    const listed = (cancelled: boolean) => routineDayEntries([routine('a')], [occurrence('a', slots, { cancelled })], DAY, { today: DAY }).map((entry) => entry.slot.index);
    expect(listed(false)).toEqual([0]);
    expect(listed(true)).toEqual([0]);
  });

  it('a moment done then made impossible by a change of its routine stays listed, cancelled or not', () => {
    const slots = [slot(0, false, { windows: [{ fromTime: '10:00', dueTime: '12:00' }] }), slot(1, true, { doneAt: '2026-11-25T08:00:00Z', windows: [], possible: false })];
    for (const cancelled of [false, true]) {
      expect(routineDayEntries([routine('a')], [occurrence('a', slots, { cancelled })], DAY, { today: DAY }).map((entry) => entry.slot.index)).toEqual([0, 1]);
    }
    expect(slots.map(routineMomentShown)).toEqual([true, true]);
    expect(routineMomentShown({ doneAt: null, windows: [] })).toBe(false);
  });

  it('a night due the day before: listed with the end of its night, late only once it has ended (to the hour)', () => {
    const night = slot(0, false, { fromTime: null, dueTime: '06:00', windows: [{ fromTime: null, dueTime: '06:00', carried: true }] });
    // Monday's night on Tuesday (DAY), and Tuesday's own occurrence: two live the same day.
    const monday = occurrence('n', [night], { date: '2026-11-24', startDate: '2026-11-24', dueDate: '2026-11-24', lastDate: DAY, lateFrom: '2026-11-25T05:00:00Z' });
    const tuesday = occurrence('n', [slot(0, false, { fromTime: '22:00' })], { date: DAY, startDate: DAY, dueDate: DAY, lastDate: '2026-11-26' });
    const tail = routine('n', null, { currentDate: '2026-11-24', currentDueDate: '2026-11-24', currentLateFrom: '2026-11-25T05:00:00Z', slots: [night] });
    const at = (iso: string) => routineDayEntries([tail], [monday, tuesday], DAY, { today: DAY, now: new Date(iso), allowedToday: () => null }).map((entry) => [entry.occurrence.date, entry.late]);
    expect(at('2026-11-25T02:00:00Z')).toEqual([
      ['2026-11-24', false],
      [DAY, false],
    ]);
    // Once its night has ended (07:00 in Paris), late, once.
    expect(at('2026-11-25T06:00:00Z')).toEqual([
      [DAY, false],
      ['2026-11-24', true],
    ]);
    // Without its last day, Monday's is not listed on Tuesday.
    expect(routineDayEntries([tail], [{ ...monday, lastDate: null }], DAY, { today: DAY, now: new Date('2026-11-25T02:00:00Z') })).toEqual([]);
    expect(routineCountsOn(monday, DAY, new Date('2026-11-25T02:00:00Z'))).toBe(true);
    // Its night over: no longer counted for its parent, nor listed (Tuesday's is current, a daily routine).
    expect(routineCountsOn(monday, DAY, new Date('2026-11-25T06:00:00Z'))).toBe(false);
    expect(routineCountsOn(monday, '2026-11-26')).toBe(false);
    const daily = { ...tail, currentDate: DAY, currentDueDate: DAY, currentLateFrom: '2026-11-25T23:00:00Z' };
    expect(routineDayEntries([daily], [monday, tuesday], DAY, { today: DAY, now: new Date('2026-11-25T06:00:00Z'), allowedToday: () => null }).map((entry) => entry.occurrence.date)).toEqual([DAY]);
  });
});

describe('a weekly routine opened the day before, on a slot of its due days only', () => {
  // Every week on Wednesday and Sunday from Tuesday 1 September 2026, opened 1 day before, from 08:30 to 20:30 on the
  // slot « Entretien de la maison » (Wednesday and Sunday, 08:30–20:30); « Repas » every day, 12:30–13:30.
  const TUESDAY = '2026-09-01';
  const WEDNESDAY = '2026-09-02';
  const weekly = rule({ weekdays: [3, 7] });
  const upkeep = schedule([scheduleCase({ weekdays: [3, 7] }, { times: { allDay: false, ranges: [{ start: '08:30', end: '20:30' }] } })], { id: 'upkeep', startDate: TUESDAY });
  const meal = schedule([scheduleCase({ frequency: 'DAILY' }, { times: { allDay: false, ranges: [{ start: '12:30', end: '13:30' }] } })], { id: 'meal', startDate: TUESDAY });
  const onUpkeep: SlotCondition = { type: 'group', id: 'g', combinator: 'and', children: [{ type: 'condition', id: 'c', field: 'schedules', operator: 'in', value: ['upkeep'] }] };
  const slotsOn = scheduleSlotsOn([upkeep, meal]);
  /**
   * Windows of the moment of the routine on a day, as its condition allows them.
   * @param {string} day Day.
   * @returns {{ fromTime: string | null, dueTime: string | null }[]} Windows.
   */
  const momentOn = (day: string) => windowsAllowed({ fromTime: '08:30', dueTime: '20:30' }, conditionWindows(onUpkeep, (query) => slotsOn(query, day)));
  const tree = [routine('p'), routine('a', 'p'), routine('b', 'p')];
  /**
   * Occurrences of the parent and its sub-routines, open from Tuesday, due on Wednesday, as the list of a day gives
   * them: their moment kept to the hours that day allows (none: without any window).
   * @param {string} day Day shown.
   * @returns {RoutineTickOccurrence[]} Occurrences.
   */
  const occurrencesOn = (day: string): RoutineTickOccurrence[] => {
    const windows = momentOn(day);
    const slots = [slot(0, false, windows.length ? { fromTime: windows[0].fromTime, dueTime: windows.at(-1)!.dueTime, windows } : { fromTime: '08:30', dueTime: '20:30', windows: [] })];
    return tree.map((item) => occurrence(item.id, slots, { date: WEDNESDAY, startDate: TUESDAY, dueDate: WEDNESDAY }));
  };

  it('its occurrence due on Wednesday opens on Tuesday, its first day', () => {
    const [first] = caseSpans({ start: null, rule: weekly, times: null }, TUESDAY, TUESDAY, WEDNESDAY);
    expect(first).toEqual({ start: WEDNESDAY, end: WEDNESDAY });
    expect(routineOpenDate(first.end, { mode: 'BEFORE', days: 1 }, weekly.frequency)).toBe(TUESDAY);
  });

  it('on Tuesday, no slot « Entretien »: no moment, nothing listed, the parent absent', () => {
    expect(momentOn(TUESDAY)).toEqual([]);
    const occurrences = occurrencesOn(TUESDAY);
    expect(routineDayEntries(tree, occurrences, TUESDAY, { today: '2026-11-27' })).toEqual([]);
    expect(occurrences.some((item) => routineCountsOn(item, TUESDAY))).toBe(false);
    expect(routineGroupStatesOn(tree, occurrences, TUESDAY).has('p')).toBe(false);
  });

  it('on Wednesday, the sub-routines within the hours of the slot, under their parent', () => {
    expect(momentOn(WEDNESDAY)).toEqual([{ fromTime: '08:30', dueTime: '20:30' }]);
    const occurrences = occurrencesOn(WEDNESDAY);
    const entries = routineDayEntries(tree, occurrences, WEDNESDAY, { today: '2026-11-27' });
    expect(entries.map((entry) => [entry.routine.id, entry.slot.fromTime, entry.slot.dueTime])).toEqual([
      ['a', '08:30', '20:30'],
      ['b', '08:30', '20:30'],
    ]);
    expect(routineGroupStatesOn(tree, occurrences, WEDNESDAY).get('p')).toMatchObject({ counted: 2, done: 0, moments: [{ index: 0, fromTime: '08:30', dueTime: '20:30', done: false }] });
  });
});

describe('moments its condition does not allow that day', () => {
  const window = { startDate: DAY, dueDate: '2026-11-27' };
  const notAllowed = { windows: [] };
  const tree = [routine('p'), routine('a', 'p')];

  it('an occurrence without any moment, or without any allowed that day: not counted, not listed, not done', () => {
    for (const item of [occurrence('a', []), occurrence('a', [slot(0, false, notAllowed)], window)]) {
      expect(routineCountsOn(item, DAY)).toBe(false);
      expect(routineDayEntries(tree, [item], DAY, { today: DAY })).toEqual([]);
      expect(routineDoneDay(item)).toBeNull();
      expect(routineGroupStatesOn(tree, [item], DAY).has('p')).toBe(false);
    }
  });

  it('only its optional moments allowed that day: those listed, not counted', () => {
    const item = occurrence('a', [slot(0, false, notAllowed), slot(1, false, { optional: true }), slot(2, false, { optional: true, ...notAllowed })], window);
    expect(routineCountsOn(item, DAY)).toBe(false);
    expect(routineDayEntries(tree, [item], DAY, { today: DAY }).map((entry) => entry.slot.index)).toEqual([1]);
  });

  it('a required moment not allowed that day is still to do: the one allowed, ticked, does not make it done', () => {
    const item = occurrence('a', [slot(0, false, notAllowed), slot(1, true)], window);
    expect(routineCountsOn(item, DAY)).toBe(true);
    expect(routineDayEntries(tree, [item], DAY, { today: DAY }).map((entry) => entry.slot.index)).toEqual([1]);
    expect(routineGroupStatesOn(tree, [item], DAY).get('p')).toMatchObject({ counted: 1, done: 0, complete: false });
  });

  it('a ticked moment shows on the day it was done, allowed that day or not', () => {
    const item = occurrence('a', [slot(0, true, notAllowed)], window);
    expect(routineDayEntries(tree, [item], DAY, { today: DAY }).map((entry) => entry.slot.index)).toEqual([0]);
  });
});

/** Windows of a moment on a day, in a test. */
type TimeWindowList = { fromTime: string | null; dueTime: string | null }[];

describe('a routine open several days, each moment on its own days', () => {
  // « Faire les courses », due Sunday 6 Dec., open from Wednesday: A on Wednesday 09:00–12:00, B on Saturday and Sunday
  // 14:00–17:00; the occurrences of a single day carry the windows of that day (none: not that day).
  const shopping = [routine('shop', null, { currentDate: '2026-12-06', currentDueDate: '2026-12-06' })];
  const A = { fromTime: '09:00', dueTime: '12:00' };
  const B = { fromTime: '14:00', dueTime: '17:00' };
  /**
   * The occurrence as read for one day: the windows of A and B that day.
   * @param {TimeWindowList} a Windows of A.
   * @param {TimeWindowList} b Windows of B.
   * @param {string | null} [doneB] When B was ticked. Optional. Default = not ticked.
   * @returns {RoutineTickOccurrence} Occurrence.
   */
  const on = (a: TimeWindowList, b: TimeWindowList, doneB: string | null = null) =>
    occurrence('shop', [slot(0, false, { ...A, windows: a }), slot(1, false, { ...B, windows: b, doneAt: doneB })], { date: '2026-12-06', startDate: '2026-12-02', dueDate: '2026-12-06' });
  /**
   * Moments listed on a day (rank, « dès »), seen before the occurrence opens.
   * @param {string} day Day.
   * @param {RoutineTickOccurrence} item Occurrence as read that day.
   * @returns {[number, string | null | undefined][]} Moments.
   */
  const listed = (day: string, item: RoutineTickOccurrence) =>
    routineDayEntries(shopping, [item], day, { today: '2026-12-01', now: new Date('2026-12-01T08:00:00Z') }).map((entry) => [entry.slot.index, entry.slot.fromTime]);

  it('A on Wednesday, nothing on Thursday, B on Saturday, and on Sunday while not done', () => {
    expect(listed('2026-12-02', on([A], []))).toEqual([[0, '09:00']]);
    expect(listed('2026-12-03', on([], []))).toEqual([]);
    expect(listed('2026-12-05', on([], [B]))).toEqual([[1, '14:00']]);
    expect(listed('2026-12-06', on([], [B]))).toEqual([[1, '14:00']]);
  });

  it('B done on Saturday: on Saturday only, not on Sunday', () => {
    const saturday = '2026-12-05T14:30:00Z';
    expect(listed('2026-12-05', on([], [B], saturday))).toEqual([[1, '14:00']]);
    expect(listed('2026-12-06', on([], [B], saturday))).toEqual([]);
  });
});

describe('momentsDone: « faite », the same rule everywhere', () => {
  const required = { optional: false, windows: [{}] };
  const optional = { optional: true, windows: [{}] };
  const impossible = { optional: false, windows: [] };
  const ticks = (...indexes: number[]) => (index: number) => indexes.includes(index);

  it('needs at least one tick, and each required moment possible ticked', () => {
    expect(momentsDone([required, optional], ticks(0))).toBe(true);
    expect(momentsDone([required, optional], ticks(1))).toBe(false);
    expect(momentsDone([required, impossible], ticks(0))).toBe(true);
    expect(momentsDone([required, impossible], ticks(1))).toBe(false);
    expect(momentsDone([optional, impossible], ticks(1))).toBe(true);
  });

  it('an occurrence of optional or impossible moments only is done once one is ticked, not before', () => {
    expect(momentsDone([optional], ticks())).toBe(false);
    expect(momentsDone([optional, optional], ticks(1))).toBe(true);
    expect(momentsDone([impossible], ticks())).toBe(false);
    expect(momentsDone([optional, impossible], ticks())).toBe(false);
    expect(momentsDone([], ticks())).toBe(false);
  });
});

describe('an occurrence without a time of the day it must do: never late', () => {
  const required = { optional: false, windows: [{}] };
  const optional = { optional: true, windows: [{}] };
  const impossible = { optional: false, windows: [] };
  const LATE_FROM = '2026-11-25T08:00:00Z';

  it('has a required time only when one is neither optional nor impossible', () => {
    expect([momentsRequired([required, optional]), momentsRequired([optional]), momentsRequired([optional, impossible]), momentsRequired([])]).toEqual([true, false, false, false]);
  });

  it('is late from the end of its last window only with a required time; « À faire » otherwise, until one is ticked', () => {
    expect(stateLateFrom(LATE_FROM, [required, optional])).toBe(LATE_FROM);
    expect(stateLateFrom(LATE_FROM, [optional, impossible])).toBeNull();
    expect(routineStateAt(DAY, stateLateFrom(LATE_FROM, [optional]), false, NOW)).toBe('due');
    expect(routineStateAt(DAY, stateLateFrom(LATE_FROM, [required]), false, NOW)).toBe('late');
  });

  it('lists none of its moments as late in the list of a day', () => {
    const optionalOnly = routine('o', null, { currentLateFrom: LATE_FROM, slots: [slot(0, false, { optional: true }), slot(1, false, { windows: [] })] });
    const entries = routineDayEntries([optionalOnly], [occurrence('o', [slot(0, false, { optional: true }), slot(1, false, { windows: [] })])], DAY, { today: DAY, now: NOW, allowedToday: () => null });
    expect(entries.every((entry) => !entry.late)).toBe(true);
  });
});

describe('openingOver: the end of the opening of an occurrence', () => {
  it('over a day after its due day once its last window has ended, never on its due day', () => {
    const night = { dueDate: '2026-11-24', lateFrom: '2026-11-25T05:00:00Z' };
    expect(openingOver(night, '2026-11-24', NOW)).toBe(false);
    expect(openingOver(night, '2026-11-25', new Date('2026-11-25T04:00:00Z'))).toBe(false);
    expect(openingOver(night, '2026-11-25', NOW)).toBe(true);
  });
});
