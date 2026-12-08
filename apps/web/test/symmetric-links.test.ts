import { describe, expect, it } from 'vitest';
import { newSplitLine, symmetricLinks } from '../src/features/treasury/lib/lines';

/** Two lines of an entry linked to each other, as read (both sides), and a line of another entry linked to the first. */
const BEFORE = [
  newSplitLine({ id: 'a', value: 60, linkedLineIds: ['b', 'other'], links: [{ kind: 'line', id: 'b', entryLabel: 'Courses', date: '2026-11-03', label: null, amount: 20 }] }),
  newSplitLine({ id: 'b', value: -20, linkedLineIds: ['a'], links: [{ kind: 'line', id: 'a', entryLabel: 'Courses', date: '2026-11-03', label: null, amount: -60 }] }),
];

describe('links between lines of an entry', () => {
  it('unlinked from one line: unlinked from the other too (else it comes back)', () => {
    const after = symmetricLinks(BEFORE, [{ ...BEFORE[0], linkedLineIds: ['other'] }, BEFORE[1]]);
    expect(after.map((line) => line.linkedLineIds)).toEqual([['other'], []]);
    expect(after[1].links).toEqual([]);
  });

  it('linked from one line: the other one gets it too; lines of other entries untouched', () => {
    const unlinked = [newSplitLine({ id: 'a', linkedLineIds: ['other'] }), newSplitLine({ id: 'b' })];
    expect(symmetricLinks(unlinked, [{ ...unlinked[0], linkedLineIds: ['other', 'b'] }, unlinked[1]]).map((line) => line.linkedLineIds)).toEqual([['other', 'b'], ['a']]);
  });
});
