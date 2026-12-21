import { describe, expect, it } from 'vitest';
import { idsReplaced, withReferencesRewritten } from '../src/services/core/json';

// Ids replaced in a stored JSON value (categories merged into others): everywhere they are written, each id given once
// in a list (a duplicate already there dropped too), a key already there kept with its own value.

/** Id replaced. */
const A = 'cmerged0000000000000000001';

/** Id given instead. */
const B = 'ckept000000000000000000002';

/** Another id replaced. */
const C = 'cmerged0000000000000000003';

/** Id given instead of it. */
const D = 'ckept000000000000000000004';

/**
 * A value with ids replaced, as the merge of categories writes it.
 * @param {unknown} value Value.
 * @param {ReadonlyMap<string, string>} ids Id given instead of each id replaced.
 * @returns {unknown} Value written.
 */
const withIdsReplaced = (value: unknown, ids: ReadonlyMap<string, string>): unknown => withReferencesRewritten(value, idsReplaced(ids));

describe('idsReplaced', () => {
  it('replaces the id in values, parts of values and keys, the id given once in a list where it first is', () => {
    const value = { filter: { value: [B, A, 'x', B] }, key: `tags:${A}`, [A]: 1, nested: [{ id: A }, [A, B]], n: 3, none: null };
    expect(withIdsReplaced(value, new Map([[A, B]]))).toEqual({ filter: { value: [B, 'x'] }, key: `tags:${B}`, [B]: 1, nested: [{ id: B }, [B]], n: 3, none: null });
  });

  it('a key of the id given already there keeps its own value', () => {
    expect(withIdsReplaced({ [B]: 'kept', [A]: 'merged' }, new Map([[A, B]]))).toEqual({ [B]: 'kept' });
  });

  it('several ids at once, a duplicate of an id given already there dropped', () => {
    expect(withIdsReplaced([A, B, C, 'x', D, B], new Map([[A, B], [C, D]]))).toEqual([B, D, 'x']);
  });

  it('a list holding no id replaced is left as it is, its duplicates too', () => {
    expect(withIdsReplaced({ a: [B, B], b: [A] }, new Map([[A, B]]))).toEqual({ a: [B, B], b: [B] });
  });
});
