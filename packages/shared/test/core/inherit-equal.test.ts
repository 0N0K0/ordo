import { describe, expect, it } from 'vitest';
import { fieldsEqualToInherited, sameInheritedValue } from '../../src/core/inheritance';

/** An item of the tests: a parent, its inherited list and a few columns. */
interface Item {
  id: string;
  parentId: string | null;
  inheritedFields: string[];
  priorityId: string | null;
  assigneeIds: string[];
  recurrence: unknown;
  cases: unknown;
}

const columns = { PRIORITY: ['priorityId'], ASSIGNEES: ['assigneeIds'], RECURRENCE: ['recurrence'], CASES: ['cases'] } as const satisfies Record<string, readonly (keyof Item)[]>;
const parent: Item = { id: 'p', parentId: null, inheritedFields: [], priorityId: 'high', assigneeIds: ['a', 'b'], recurrence: { frequency: 'DAILY', interval: 1 }, cases: [] };

/**
 * Fields of a sub-item equal to its parent's (the parent's values as those it would inherit).
 * @param {Partial<Item>} own Its own values.
 * @returns {string[]} Fields.
 */
const equalFields = (own: Partial<Item>) =>
  fieldsEqualToInherited<Item, keyof typeof columns>({ ...parent, id: 'c', parentId: 'p', priorityId: null, assigneeIds: [], recurrence: null, cases: null, ...own }, columns, () => parent, [['RECURRENCE', 'CASES']]);

describe('sameInheritedValue', () => {
  it('compares lists without their order, objects without the order of their keys, empty with empty', () => {
    expect(sameInheritedValue(['b', 'a'], ['a', 'b'])).toBe(true);
    expect(sameInheritedValue({ interval: 1, frequency: 'DAILY' }, { frequency: 'DAILY', interval: 1, exceptions: [] })).toBe(true);
    expect(sameInheritedValue(null, [])).toBe(true);
    expect(sameInheritedValue(new Date('2026-11-02T00:00:00Z'), new Date('2026-11-02T00:00:00Z'))).toBe(true);
    expect(sameInheritedValue(['a'], ['a', 'b'])).toBe(false);
  });
});

describe('fieldsEqualToInherited', () => {
  it('gives the fields whose own value is the one it would inherit', () => {
    expect(equalFields({ priorityId: 'high', assigneeIds: ['b', 'a'] })).toEqual(['PRIORITY', 'ASSIGNEES']);
    expect(equalFields({ priorityId: 'low' })).not.toContain('PRIORITY');
  });

  it('inherits a group only when each of its fields is the same', () => {
    expect(equalFields({ recurrence: { interval: 1, frequency: 'DAILY' }, cases: [] })).toEqual(expect.arrayContaining(['RECURRENCE', 'CASES']));
    expect(equalFields({ recurrence: { interval: 1, frequency: 'DAILY' }, cases: [{ from: null }] })).not.toContain('RECURRENCE');
  });

  it('leaves the fields inherited already, and a top-level item', () => {
    expect(equalFields({ priorityId: 'high', inheritedFields: ['PRIORITY'] })).not.toContain('PRIORITY');
    expect(fieldsEqualToInherited<Item, keyof typeof columns>(parent, columns, () => parent)).toEqual([]);
  });
});
