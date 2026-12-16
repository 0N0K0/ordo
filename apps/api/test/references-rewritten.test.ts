import { describe, expect, it } from 'vitest';
import { referencesDropped, withReferencesRewritten } from '../src/services/core/json';

// References dropped from, or rewritten in, a saved filter (a row deleted, a relation made a member): a whole text that
// is the id or a key of it (« r:<id> »), in a list, a field or a key; texts merely containing it, numbers and other
// values kept.

/** Id of the row deleted. */
const GONE = 'cgone00000000000000000001';

/** Id of a row kept. */
const KEPT = 'ckept00000000000000000002';

describe('referencesDropped', () => {
  it('drops the id and its tagged keys from lists, fields and keys, and keeps the rest', () => {
    const config = {
      filter: {
        type: 'group',
        id: 'root',
        combinator: 'and',
        children: [
          { type: 'condition', id: 'a', field: 'status', operator: 'in', value: [GONE, KEPT] },
          { type: 'condition', id: 'b', field: 'beneficiaries', operator: 'anyOf', value: [`r:${GONE}`, `c:${KEPT}`] },
          { type: 'condition', id: 'c', field: 'label', operator: 'contains', value: `mot ${GONE}` },
          { type: 'condition', id: 'd', field: 'project', operator: 'in', value: GONE },
        ],
      },
      columnSizing: { [GONE]: 120, label: 200 },
      sprintId: GONE,
      hidden: [`birthday:relation:${GONE}`, 3, true, null],
    };
    expect(withReferencesRewritten(config, referencesDropped([GONE]))).toEqual({
      filter: {
        type: 'group',
        id: 'root',
        combinator: 'and',
        children: [
          { type: 'condition', id: 'a', field: 'status', operator: 'in', value: [KEPT] },
          { type: 'condition', id: 'b', field: 'beneficiaries', operator: 'anyOf', value: [`c:${KEPT}`] },
          { type: 'condition', id: 'c', field: 'label', operator: 'contains', value: `mot ${GONE}` },
          { type: 'condition', id: 'd', field: 'project', operator: 'in' },
        ],
      },
      columnSizing: { label: 200 },
      hidden: [3, true, null],
    });
  });

  it('leaves an emptied list empty (a condition without value no longer filters)', () => {
    expect(withReferencesRewritten({ accountIds: [GONE] }, referencesDropped([GONE]))).toEqual({ accountIds: [] });
  });
});

describe('withReferencesRewritten', () => {
  it('gives the rewrite the field of the condition, and keeps a value given instead once in its list', () => {
    const rewrite = (text: string, field: string | undefined) => (text === GONE ? `${field}:${KEPT}` : undefined);
    expect(withReferencesRewritten({ field: 'who', value: [GONE, `who:${KEPT}`] }, rewrite)).toEqual({ field: 'who', value: [`who:${KEPT}`] });
    expect(withReferencesRewritten([{ field: 'x', value: [GONE] }], rewrite)).toEqual([{ field: 'x', value: [`x:${KEPT}`] }]);
  });
});
