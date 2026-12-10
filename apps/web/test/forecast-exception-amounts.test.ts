import { describe, expect, it } from 'vitest';
import { DEFAULT_RECURRENCE, ruleExceptions, withExceptions } from '@ordo/shared';
import { signedAmount } from '../src/features/treasury/lib/direction';
import { directionChange, entryPatch, entryPayload, exceptionsSignedBy } from '../src/features/treasury/lib/entry-patch';
import type { EntryValues } from '../src/features/treasury/lib/entry-values';

/** A monthly forecast with an occurrence « modifiée » to another amount and one « supprimée ». */
const RULE = withExceptions({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' as const }, [
  { date: '2026-12-05', kind: 'MOVED', amount: -950 },
  { date: '2027-01-05', kind: 'NONE' },
]);

/** A forecast of money out of 1 000 €, with that rule. */
const VALUES = { direction: 'OUT', amount: 1000, status: 'FORECAST', recurrence: RULE, methodId: null, allocations: [], lines: [] } as unknown as EntryValues;

describe('other amount of an occurrence « modifiée » of a forecast', () => {
  it('typed relative to the direction of the forecast, kept signed by it', () => {
    expect(signedAmount(950, 'OUT')).toBe(-950);
    expect(signedAmount(950, 'IN')).toBe(950);
    expect(signedAmount(-950, 'IN')).toBe(950);
    expect(signedAmount(null, 'OUT')).toBeNull();
  });

  it('always sent signed by the direction of the forecast', () => {
    expect(ruleExceptions(exceptionsSignedBy(RULE, 'IN'))).toEqual([
      { date: '2026-12-05', kind: 'MOVED', amount: 950 },
      { date: '2027-01-05', kind: 'NONE' },
    ]);
    expect(exceptionsSignedBy(RULE, 'OUT')).toEqual(RULE);
    expect(entryPayload(VALUES).exceptions).toEqual(ruleExceptions(RULE));
  });

  it('the direction changed anywhere (form, cell, bulk edit): its exceptions sent again, turned round, once', () => {
    const patch = entryPatch({ direction: 'IN' }, VALUES);
    expect(patch.amount).toBe(1000);
    expect(patch.exceptions).toEqual([
      { date: '2026-12-05', kind: 'MOVED', amount: 950 },
      { date: '2027-01-05', kind: 'NONE' },
    ]);
    // The form gives the direction alone: no second turn.
    expect(directionChange('IN', undefined)).not.toHaveProperty('recurrence');
    // No other amount: its exceptions are not sent.
    expect(entryPatch({ direction: 'IN' }, { ...VALUES, recurrence: withExceptions(RULE, [{ date: '2027-01-05', kind: 'NONE' }]) })).not.toHaveProperty('exceptions');
  });
});
