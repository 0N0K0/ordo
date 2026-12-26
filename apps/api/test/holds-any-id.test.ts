import { describe, expect, it } from 'vitest';
import { holdsAnyId } from '../src/services/core/json';

// A saved filter is rewritten only when it holds one of the ids concerned: an id alone, or a word of a key mixing
// kinds, in a value or a key, read once whatever the number of ids.

/** Id looked for. */
const GONE = 'cgone00000000000000000001';

describe('holdsAnyId', () => {
  it('finds an id alone, in a key mixing kinds, as a key, deep in lists and objects', () => {
    const ids = new Set([GONE]);
    expect(holdsAnyId({ filter: { children: [{ value: [GONE] }] } }, ids)).toBe(true);
    expect(holdsAnyId({ hidden: [`birthday:relation:${GONE}`] }, ids)).toBe(true);
    expect(holdsAnyId({ columnSizing: { [GONE]: 120 } }, ids)).toBe(true);
    expect(holdsAnyId(`r:${GONE}`, ids)).toBe(true);
  });

  it('a JSON without them, numbers, booleans and null: not held', () => {
    const ids = new Set([GONE]);
    expect(holdsAnyId({ filter: { value: ['ckept00000000000000000002', 3, true, null] }, label: 'mot' }, ids)).toBe(false);
    expect(holdsAnyId(null, ids)).toBe(false);
  });

  it('thousands of ids over hundreds of saved filters: one pass each', () => {
    const ids = new Set(Array.from({ length: 5000 }, (_, index) => `cdeleted${String(index).padStart(17, '0')}`));
    const rows = Array.from({ length: 500 }, (_, index) => ({
      filter: { type: 'group', children: Array.from({ length: 20 }, (__, child) => ({ field: 'status', value: [`ckept${String(index * 20 + child).padStart(20, '0')}`, `c:ckept${index}`] })) },
      columnSizing: { label: 200, status: 120 },
    }));
    const started = performance.now();
    expect(rows.filter((row) => holdsAnyId(row, ids))).toHaveLength(0);
    expect(holdsAnyId({ value: [`m:cdeleted${String(4999).padStart(17, '0')}`] }, ids)).toBe(true);
    // The text search of every id in every row took seconds here; one pass with a set takes a few milliseconds.
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
