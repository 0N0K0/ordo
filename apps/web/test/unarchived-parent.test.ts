import { describe, expect, it } from 'vitest';
import { unarchivedParent } from '../src/lib/archive';

// Parent shown above an item of a tree (« Ma journée »): the nearest one not archived, as the tables never show an
// archived ancestor.

/**
 * Items of a tree, by id.
 * @param {[string, string | null, boolean][]} rows Id, parent, archived.
 * @returns {Map<string, { id: string, parentId: string | null, archived: boolean }>} Items.
 */
const tree = (rows: [string, string | null, boolean][]) => new Map(rows.map(([id, parentId, archived]) => [id, { id, parentId, archived }]));

describe('unarchivedParent', () => {
  it('its parent; archived, the next one up; none left: at the top', () => {
    const items = tree([
      ['top', null, false],
      ['old', 'top', true],
      ['child', 'old', false],
      ['alone', 'old', false],
      ['orphan', 'gone', false],
    ]);
    expect(unarchivedParent(items, 'old')?.id).toBe('top');
    expect(unarchivedParent(items, 'child')?.id).toBe('top');
    expect(unarchivedParent(items, 'top')).toBeUndefined();
    expect(unarchivedParent(tree([['a', 'b', false], ['b', null, true]]), 'a')).toBeUndefined();
    expect(unarchivedParent(items, 'orphan')).toBeUndefined();
  });

  it('a loop in the parents stops', () => {
    expect(unarchivedParent(tree([['a', 'b', true], ['b', 'a', true]]), 'a')).toBeUndefined();
  });
});
