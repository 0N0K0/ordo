import { describe, expect, it } from 'vitest';
import { dayBlocks, periodBlocks, type PeriodBlocks } from '../../src/calendar/day-blocks';
import { busyFixture, randomFixture } from './period-fixtures';
import { referenceDayBlocks, referencePeriodBlocks } from './period-blocks-reference';

/**
 * Blocks of a period as plain lists, in the order they were placed (the order of the blocks of a day counts: those
 * carried to the day after are read in it).
 * @param {PeriodBlocks} placed Blocks.
 * @returns {unknown} Lists.
 */
const plain = (placed: PeriodBlocks) => ({
  byDay: [...placed.byDay].map(([day, blocks]) => [day, [...blocks]]),
  taskDays: [...placed.taskDays].sort(),
  unplaced: [...placed.unplaced].sort(),
});

describe('periodBlocks: the same blocks as placing the day again for each task that does not fit', () => {
  it.each(Array.from({ length: 200 }, (_, index) => index + 1))('random fixture %i', (seed) => {
    const { entries, context, tasks } = randomFixture(seed);
    expect(plain(periodBlocks(entries, context, tasks))).toEqual(plain(referencePeriodBlocks(entries, context, tasks)));
  });

  it.each([
    [40, 60],
    [60, 180],
    [80, 240],
  ])('busy fixture: %i tasks of %i minutes', (count, minutes) => {
    const { entries, context, tasks } = busyFixture(count, minutes);
    expect(plain(periodBlocks(entries, context, tasks))).toEqual(plain(referencePeriodBlocks(entries, context, tasks)));
  });

  it.each(Array.from({ length: 100 }, (_, index) => index + 1001))('one day of a random fixture %i, all its items', (seed) => {
    const { entries, context, tasks } = randomFixture(seed, 1);
    const items = [...entries.map((entry) => entry.item), ...tasks.map((task) => ({ ...task.item, windows: task.days[0]?.windows ?? null }))];
    const dayContext = { ...context, day: entries[0]?.day ?? '2026-11-23' };
    expect([...dayBlocks(items, dayContext)]).toEqual([...referenceDayBlocks(items, dayContext)]);
  });
});
