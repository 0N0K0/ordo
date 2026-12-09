import { describe, expect, it } from 'vitest';
import { exceptionLimitErrors, storedExceptions } from '../../src/dates/rule-exceptions';
import { occurrenceDates, storedRepetition } from '../../src/dates/recurrence';
import { casesWithExceptions, exceptionDay, moveKey, occurrenceChanges, previousException, previousMove, withMove, type RoutineException } from '../../src/routines/routines';
import { rule } from '../rules';

const MON = '2026-11-23';
const WED = '2026-11-25';
const FRI = '2026-11-27';

/**
 * Exception as a write saves it: its `previous` given by `previousMove` (a cancel, a merge), as the API does.
 * @param {readonly RoutineException[]} before Exceptions before.
 * @param {RoutineException[]} after Exceptions after (`withMove`).
 * @returns {RoutineException[]} Exceptions saved.
 */
const saved = (before: readonly RoutineException[], after: RoutineException[]): RoutineException[] =>
  after.map((item) => {
    const previous = previousMove(
      before.find((other) => other.date === item.date),
      item,
    );
    return previous ? { ...item, previous } : item;
  });

describe('an occurrence moved, moved again, back to its day', () => {
  it('one exception « modifiée » on the day of its rule, changed, then gone', () => {
    const moved = withMove([], MON, WED);
    expect(moved).toEqual([{ date: MON, kind: 'MOVED', startDate: WED, times: null }]);
    expect(exceptionDay(moved[0])).toBe(WED);
    const again = withMove(moved, WED, FRI);
    expect(again).toEqual([{ date: MON, kind: 'MOVED', startDate: FRI, times: null }]);
    expect(withMove(again, FRI, MON)).toEqual([]);
  });

  it('other times on its own day: a « modifiée » without a new day', () => {
    expect(withMove([], MON, MON, [{ fromTime: '07:00', dueTime: null }])).toEqual([{ date: MON, kind: 'MOVED', times: [{ fromTime: '07:00', dueTime: null }] }]);
  });
});

describe('cancelled, then « Annuler » of the toast', () => {
  it('cancelled keeps the exception it had (`previous`); the undo gives it back as it was', () => {
    const moved = withMove([], MON, WED, [{ fromTime: '07:00', dueTime: null }], 'APART');
    const cancelled = saved(moved, withMove(moved, MON, null));
    expect(cancelled).toEqual([{ date: MON, kind: 'CANCELLED', times: null, previous: { kind: 'MOVED', startDate: WED, times: [{ fromTime: '07:00', dueTime: null }], apart: true } }]);
    expect(moveKey(cancelled[0])).toBe(MON);
    expect(previousException(cancelled[0])).toEqual(moved[0]);
  });

  it('cancelled without an exception before: back to its own day', () => {
    const cancelled = saved([], withMove([], MON, null));
    expect(cancelled).toEqual([{ date: MON, kind: 'CANCELLED', times: null }]);
    expect(previousException(cancelled[0])).toBeNull();
  });
});

describe('onto a day that has its own occurrence', () => {
  it('both kept: the one moved identified by the day of its rule', () => {
    const apart = withMove([], MON, WED, undefined, 'APART');
    expect(apart).toEqual([{ date: MON, kind: 'MOVED', startDate: WED, times: null, apart: true }]);
    expect(moveKey(apart[0])).toBe(MON);
  });

  it('merged, then undone: the exception it had before given back', () => {
    const moved = withMove([], MON, FRI);
    const merged = saved(moved, withMove(moved, FRI, WED, undefined, 'MERGED'));
    expect(merged).toEqual([{ date: MON, kind: 'MOVED', startDate: WED, times: null, merged: true, previous: { kind: 'MOVED', startDate: FRI, times: null } }]);
    expect(previousException(merged[0])).toEqual({ date: MON, kind: 'MOVED', startDate: FRI, times: null });
  });
});

describe('cancelled, then merged, then undone', () => {
  it('back « annulée », as it was before the merge', () => {
    const cancelled = saved([], withMove([], MON, null));
    const merged = saved(cancelled, withMove(cancelled, MON, WED, undefined, 'MERGED'));
    expect(merged[0].previous).toEqual({ kind: 'CANCELLED', times: null });
    expect(previousException(merged[0])).toEqual({ date: MON, kind: 'CANCELLED', times: null });
  });
});

describe('the occurrences « supprimées » apart from the changes', () => {
  const exceptions: RoutineException[] = [
    { date: '2026-11-09', kind: 'NONE', times: null },
    { date: '2026-11-16', kind: 'CANCELLED', times: null },
  ];

  it('the changes of occurrences read alone (`occurrenceChanges`)', () => {
    expect(occurrenceChanges(exceptions)).toEqual([exceptions[1]]);
  });

  it('a rule and its cases are read with them (`storedRepetition`, `casesWithExceptions`)', () => {
    const mondays = rule({ weekdays: [1], count: 5 });
    const read = storedRepetition(mondays, exceptions)!;
    expect(occurrenceDates(read, '2026-11-02', '2026-11-01', '2026-12-31')).toEqual(['2026-11-02', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
    expect(casesWithExceptions([{ recurrence: mondays }], storedExceptions(exceptions))[0].recurrence.exceptions).toEqual(read.exceptions);
  });

  it('the common limits', () => {
    expect(exceptionLimitErrors(exceptions)).toEqual([]);
    expect(exceptionLimitErrors(Array.from({ length: 501 }, (_, index) => ({ date: `2027-01-${String((index % 28) + 1).padStart(2, '0')}`, kind: 'CANCELLED' as const })))).toEqual([
      '500 occurrences modifiées au plus.',
    ]);
  });
});
