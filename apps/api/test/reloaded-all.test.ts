import { describe, expect, it } from 'vitest';
import { reloadedAll } from '../src/graphql/reload';

// The items a mutation creates or changes (or a query reads by ids) are given back in the order given, their id read
// whatever the query selects.

describe('reloadedAll', () => {
  it('reads the id besides the fields selected, and gives the items in the order of their saving', async () => {
    const asked: object[] = [];
    const rows = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ];
    const model = {
      /**
       * Rows found, in another order than they were saved.
       * @param {object} args Query.
       * @returns {Promise<object[]>} Rows.
       */
      findMany: async (args: object) => {
        asked.push(args);
        return [...rows].reverse();
      },
    };
    const found = await reloadedAll(model, { select: { label: true } }, Promise.resolve([{ id: 'a' }, { id: 'b' }]));
    expect(found.map((row) => row.id)).toEqual(['a', 'b']);
    expect(asked).toEqual([{ select: { label: true, id: true }, where: { id: { in: ['a', 'b'] } } }]);
  });

  it('takes the ids alone too, in their order, an id without record skipped', async () => {
    const model = {
      /**
       * Rows found, in another order than the ids.
       * @returns {Promise<{ id: string }[]>} Rows.
       */
      findMany: async () => [{ id: 'c' }, { id: 'a' }],
    };
    const found = await reloadedAll(model, {}, Promise.resolve(['a', 'gone', 'c']));
    expect(found.map((row) => row.id)).toEqual(['a', 'c']);
  });
});
