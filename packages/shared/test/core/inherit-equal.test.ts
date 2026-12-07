import { describe, expect, it } from 'vitest';
import { fieldsEqualToInherited, sameInheritedValue } from '../../src/core/inheritance';
import { settledOwnExceptions } from '../../src/dates/rule-exceptions';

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

describe('settledOwnExceptions', () => {
  const parentOnes = [{ date: '2026-11-10', kind: 'NONE' as const }, { date: '2026-11-12', kind: 'MOVED' as const, time: '10:00' }];

  it('inherited: an own exception identical to its parent’s on the same day is left out', () => {
    const own = [{ date: '2026-11-10', kind: 'NONE' as const }, { date: '2026-11-12', kind: 'MOVED' as const, time: '11:00' }];
    expect(settledOwnExceptions(true, parentOnes, own)).toEqual({ inherit: false, own: [own[1]] });
    expect(settledOwnExceptions(true, parentOnes, [own[1]])).toEqual({ inherit: false, own: null });
  });

  it('not inherited: the same exceptions make it inherited, other ones keep it its own', () => {
    expect(settledOwnExceptions(false, parentOnes, [parentOnes[1], parentOnes[0]])).toEqual({ inherit: true, own: [] });
    expect(settledOwnExceptions(false, [], [])).toEqual({ inherit: true, own: null });
    expect(settledOwnExceptions(false, parentOnes, [parentOnes[0]])).toEqual({ inherit: false, own: null });
  });

  it('compares each exception as many times, both ways', () => {
    const a = { date: '2026-11-10', kind: 'NONE' as const };
    const b = { date: '2026-11-11', kind: 'NONE' as const };
    expect(settledOwnExceptions(false, [a, b], [a, a])).toEqual({ inherit: false, own: null });
  });

  it('keeps an own exception when its parent has another one overlapping it', () => {
    const period = { date: '2026-11-10', to: '2026-11-12', kind: 'MOVED' as const, time: '10:00' };
    const day = { date: '2026-11-11', kind: 'MOVED' as const, time: '14:00' };
    expect(settledOwnExceptions(true, [period, day], [period])).toEqual({ inherit: false, own: null });
  });

  it('keeps an own exception keeping the rows of a merge', () => {
    const merged = { date: '2026-11-10', kind: 'NONE' as const, mergedRows: ['c1'] };
    expect(settledOwnExceptions(true, [merged], [merged])).toEqual({ inherit: false, own: null });
  });
});
