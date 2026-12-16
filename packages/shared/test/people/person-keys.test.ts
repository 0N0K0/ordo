import { describe, expect, it } from 'vitest';
import { memberFilterValue, personKey } from '../../src/people/person-keys';

// The contributor of a relation made a member, in the form of each column of people of the tables.

describe('memberFilterValue', () => {
  it('gives the key of the column, or none for a column holding no member', () => {
    expect(memberFilterValue('whom', 'c1')).toBe(personKey('member', 'c1'));
    expect(memberFilterValue('people', 'c1')).toBe('m:c1');
    expect(memberFilterValue('beneficiaries', 'c1')).toBe('c:c1');
    expect(memberFilterValue('assignees', 'c1')).toBe('c1');
    expect(memberFilterValue('loanTo', 'c1')).toBeNull();
    expect(memberFilterValue(undefined, 'c1')).toBeNull();
  });
});
