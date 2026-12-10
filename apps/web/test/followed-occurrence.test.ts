import { describe, expect, it } from 'vitest';
import { followedOccurrence } from '../src/features/calendar/lib/followed-occurrence';

// The occurrence a panel opened from the calendar follows (`followedOccurrence`): its day in the rule until a save moves
// it, then the day and the rank the API gives back, never the day it came from.

const OPENED = { routineId: 'r', date: '2026-12-09', slot: 1 };

describe('followedOccurrence', () => {
  it('before any save: the occurrence of its day in the rule, wherever it is, at the rank opened', () => {
    const { matches, date, slot } = followedOccurrence(OPENED, null, null);
    expect([date, slot]).toEqual(['2026-12-09', 1]);
    expect(matches({ routineId: 'r', date: '2026-12-09', movedFrom: null })).toBe(true);
    expect(matches({ routineId: 'r', date: '2026-12-11', movedFrom: '2026-12-09' })).toBe(true);
    expect(matches({ routineId: 'other', date: '2026-12-09', movedFrom: null })).toBe(false);
  });

  it('once the dinner moved to Thursday alone (the lunch still due on Wednesday): Thursday at rank 0, never Wednesday', () => {
    const { matches, date, slot } = followedOccurrence(OPENED, null, { date: '2026-12-10', slot: 0 });
    // Day and rank from the same source: a tick while the cache does not hold it goes to Thursday, rank 0.
    expect([date, slot]).toEqual(['2026-12-10', 0]);
    expect(matches({ routineId: 'r', date: '2026-12-10', movedFrom: null })).toBe(true);
    expect(matches({ routineId: 'r', date: '2026-12-09', movedFrom: null })).toBe(false);
  });
});
