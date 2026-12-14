import { describe, expect, it } from 'vitest';
import { withIdReplaced } from '../src/services/core/json';

// An id replaced in a stored JSON value (a category merged into another): everywhere it is written, the id given once in
// a list, a key already there kept with its own value.

/** Id replaced. */
const A = 'cmerged0000000000000000001';

/** Id given instead. */
const B = 'ckept000000000000000000002';

describe('withIdReplaced', () => {
  it('replaces the id in values, parts of values and keys, the id given once in a list where it first is', () => {
    const value = { filter: { value: [B, A, 'x', B] }, key: `tags:${A}`, [A]: 1, nested: [{ id: A }, [A, B]], n: 3, none: null };
    expect(withIdReplaced(value, A, B)).toEqual({ filter: { value: [B, 'x'] }, key: `tags:${B}`, [B]: 1, nested: [{ id: B }, [B]], n: 3, none: null });
  });

  it('a key of the id given already there keeps its own value', () => {
    expect(withIdReplaced({ [B]: 'kept', [A]: 'merged' }, A, B)).toEqual({ [B]: 'kept' });
  });
});
