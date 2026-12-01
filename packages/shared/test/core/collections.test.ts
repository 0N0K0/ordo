import { describe, expect, it } from 'vitest';
import { placedWithoutClash, uniqueByKey } from '../../src/core/collections';

describe('placedWithoutClash: items held under one key at most', () => {
  it('one whose new key is held by an item staying stays where it is', () => {
    expect(placedWithoutClash([{ before: 'a', after: 'b' }], ['b'])).toEqual([false]);
    expect(placedWithoutClash([{ before: 'a', after: 'b' }], ['c'])).toEqual([true]);
  });

  it('one moved there before holds it; one that goes frees its former key', () => {
    expect(placedWithoutClash([{ before: 'a', after: 'c' }, { before: 'b', after: 'c' }], [])).toEqual([true, false]);
    expect(placedWithoutClash([{ before: 'b', after: 'c' }, { before: 'a', after: 'b' }], ['b'])).toEqual([true, true]);
  });

  it('nothing to move: nothing placed', () => {
    expect(placedWithoutClash([], ['a'])).toEqual([]);
  });
});

describe('uniqueByKey', () => {
  it('keeps each key once, from the first list holding it, and skips a list missing', () => {
    const keyOf = (item: { id: string }) => item.id;
    expect(uniqueByKey([[{ id: 'a', from: 1 }], undefined, [{ id: 'a', from: 2 }, { id: 'b', from: 2 }]], keyOf)).toEqual([
      { id: 'a', from: 1 },
      { id: 'b', from: 2 },
    ]);
  });
});
