import { describe, expect, it } from 'vitest';
import type { AnyEntry } from '../src/features/treasury/lib/entry-env';
import { compensationPrefill } from '../src/features/treasury/lib/compensation';

/** An expense of −30 € advanced on 3 November 2026. */
const EXPENSE = { id: 'e', accountId: 'current', label: 'Frais avancés', date: '2026-11-03', amount: -30, categoryIds: ['travel'] } as unknown as AnyEntry;

describe('créer une compensation', () => {
  it('of an entry: a forecast of the opposite amount, same account and categories, today, linked to it; nothing else', () => {
    const { values, links } = compensationPrefill(EXPENSE, null, '2026-12-08');
    expect(values).toEqual({
      status: 'FORECAST',
      accountId: 'current',
      date: '2026-12-08',
      valueDate: '2026-12-08',
      label: 'Compensation : Frais avancés',
      direction: 'IN',
      amount: 30,
      categoryIds: ['travel'],
      linkedEntryIds: ['e'],
    });
    expect(links).toEqual([{ kind: 'entry', id: 'e', entryLabel: 'Frais avancés', date: '2026-11-03', label: null, amount: -30 }]);
  });

  it('of a line: its label (else the entry’s), amount and categories, linked to the line', () => {
    const { values } = compensationPrefill(EXPENSE, { id: 'l', label: null, amount: 12.5, categoryIds: ['gift'] }, '2026-12-08');
    expect(values).toMatchObject({ label: 'Compensation : Frais avancés', direction: 'OUT', amount: 12.5, categoryIds: ['gift'], linkedEntryIds: [], linkedLineIds: ['l'] });
  });

  it('a long label is cut to fit', () => {
    expect(compensationPrefill({ ...EXPENSE, label: 'x'.repeat(250) } as AnyEntry, null, '2026-12-08').values.label).toHaveLength(250);
  });
});
