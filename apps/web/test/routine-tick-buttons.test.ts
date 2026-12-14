import { describe, expect, it } from 'vitest';
import type { Routine } from '../src/features/routines/api';
import { routineTickButtons } from '../src/features/routines/lib/routine-tick-buttons';

// Done state buttons of the current occurrence of a routine (table row, panel header, home card): one per moment possible
// in the occurrence, each at its rank with its own state.

/**
 * Moment of the current occurrence, as the API gives it.
 * @param {number} index Rank.
 * @param {object} [state] Its state. Optional. Default = required, possible, not done.
 * @param {boolean} [state.possible] Possible in the occurrence.
 * @param {boolean} [state.optional] Optional.
 * @param {boolean} [state.done] Ticked.
 * @returns {Routine['slots'][number]} Moment.
 */
const slot = (index: number, { possible = true, optional = false, done = false } = {}) =>
  ({ index, fromTime: null, dueTime: null, optional, done, doneAt: done ? '2026-12-05T11:00:00.000Z' : null, windows: possible ? [{ fromTime: null, dueTime: null }] : [], possible, endDays: null, endTime: null }) as unknown as Routine['slots'][number];

/**
 * Routine with a current occurrence.
 * @param {Routine['slots']} slots Its moments.
 * @param {boolean} [done] Its state as the API gives it. Optional. Default = false.
 * @returns {Pick<Routine, 'slots' | 'currentDate' | 'done'>} Routine.
 */
const routine = (slots: Routine['slots'], done = false) => ({ slots, currentDate: '2026-12-05', done });

/**
 * Buttons in short: rank, state, optional.
 * @param {Pick<Routine, 'slots' | 'currentDate' | 'done'>} item Routine.
 * @returns {[number, boolean, boolean][]} Buttons.
 */
const short = (item: Pick<Routine, 'slots' | 'currentDate' | 'done'>) => routineTickButtons(item).map((button): [number, boolean, boolean] => [button.index, button.done, button.optional]);

describe('routineTickButtons', () => {
  it('one moment left at rank 2: one button ticking rank 2, with its own state', () => {
    expect(short(routine([slot(0, { possible: false }), slot(1, { possible: false }), slot(2)]))).toEqual([[2, false, false]]);
    expect(short(routine([slot(0, { possible: false }), slot(1, { possible: false }), slot(2, { done: true })], true))).toEqual([[2, true, false]]);
  });

  it('a required moment on Monday, an optional one on Saturday: on Saturday, one optional button to do, though the routine reads « faite »', () => {
    expect(short(routine([slot(0, { possible: false }), slot(1, { optional: true })], true))).toEqual([[1, false, true]]);
  });

  it('no moment possible in the occurrence: no button', () => {
    expect(routineTickButtons(routine([slot(0, { possible: false }), slot(1, { possible: false })], true))).toEqual([]);
  });

  it('several moments possible: one button per moment, each with its state', () => {
    expect(short(routine([slot(0, { done: true }), slot(1, { possible: false }), slot(2, { optional: true })]))).toEqual([
      [0, true, false],
      [2, false, true],
    ]);
  });

  it('not started yet: one button at rank 0, not done', () => {
    expect(short({ slots: [], currentDate: null, done: false })).toEqual([[0, false, false]]);
  });
});
