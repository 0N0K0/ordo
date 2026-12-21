import { describe, expect, it } from 'vitest';
import { periodBlocks } from '../../src/calendar/day-blocks';
import { busyFixture } from './period-fixtures';

/**
 * Best time of some runs of the placement of a fixture, in milliseconds (the best one: a machine busy with the other tests slows a run, not all).
 * @param {number} taskCount Tasks.
 * @param {number} taskMinutes « Durée » of each task.
 * @param {number} [runs] Runs. Optional. Default = 7.
 * @returns {{ ms: number, unplaced: number }} Best time, and the tasks with no day.
 */
function bestTime(taskCount: number, taskMinutes: number, runs = 7): { ms: number; unplaced: number } {
  const { entries, context, tasks } = busyFixture(taskCount, taskMinutes);
  let ms = Infinity;
  let unplaced = 0;
  for (let run = 0; run < runs; run += 1) {
    const start = performance.now();
    unplaced = periodBlocks(entries, context, tasks).unplaced.size;
    ms = Math.min(ms, performance.now() - start);
  }
  return { ms, unplaced };
}

describe('periodBlocks: speed over the days ahead', () => {
  it('places 62 days of 40 routines and 300 tasks of 3 h, most of them with no day, in less than 250 ms', () => {
    const { ms, unplaced } = bestTime(300, 180);
    expect(unplaced).toBeGreaterThan(100);
    // About 13 ms alone; the whole suite running at once makes it several times slower.
    expect(ms).toBeLessThan(250);
  });
});
