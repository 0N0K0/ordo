import { describe, expect, it } from 'vitest';
import { expectedOccurrences } from '../../src/accounting/treasury';
import { DEFAULT_RECURRENCE, storedRepetition } from '../../src/dates/recurrence';

/** « Tous les lundis, 3 fois » from Monday 2 November 2026. */
const THREE_MONDAYS = { ...DEFAULT_RECURRENCE, weekdays: [1], count: 3 };

describe('occurrences of a repeated forecast still expected (`expectedOccurrences`)', () => {
  it('leaves out those realized, without lengthening « N fois », and those « annulées »; a « modifiée » one has its amount', () => {
    const rule = storedRepetition(THREE_MONDAYS, [{ date: '2026-11-16', kind: 'MOVED', amount: -80 }])!;
    expect(expectedOccurrences(rule, '2026-11-02', '2026-11-01', '2026-12-31', ['2026-11-09'])).toEqual([
      { date: '2026-11-02', amount: null },
      { date: '2026-11-16', amount: -80 },
    ]);
    const cancelled = storedRepetition(THREE_MONDAYS, [{ date: '2026-11-09', kind: 'CANCELLED' }])!;
    expect(expectedOccurrences(cancelled, '2026-11-02', '2026-11-01', '2026-12-31', []).map((item) => item.date)).toEqual(['2026-11-02', '2026-11-16', '2026-11-23']);
  });
});
