import { DEFAULT_RECURRENCE, storedRepetition } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { realizedLines, realizedText } from '../src/features/treasury/lib/realizations';

/** « Tous les lundis » from Monday 2 November 2026. */
const MONDAYS = { ...DEFAULT_RECURRENCE, weekdays: [1] };
const START = '2026-11-02';

describe('occurrences of a forecast realized, among its exceptions', () => {
  it('a realized day of the rule, and one no longer a day of the rule', () => {
    expect(realizedText('2026-11-09', '2026-11-10', true)).toBe('Le 9 nov. 2026 : réalisée (mouvement du 10 nov. 2026)');
    expect(realizedText('2026-11-10', '2026-11-11', false)).toBe('Le 10 nov. 2026 : réalisée (hors de la règle) (mouvement du 11 nov. 2026)');
  });

  it('tells whether its day is still one of the rule, and leaves the day free beside a « modifiée » exception kept', () => {
    const rule = storedRepetition(MONDAYS, [{ date: '2026-11-09', kind: 'MOVED', amount: -120 }]);
    const lines = realizedLines(
      {
        realizations: [
          { id: 'a', date: '2026-11-10', occurrence: '2026-11-09' },
          { id: 'b', date: '2026-11-11', occurrence: '2026-11-10' },
        ],
      },
      rule,
      START,
      () => undefined,
    );
    expect(lines.map((line) => [line.text, line.dayFree])).toEqual([
      ['Le 9 nov. 2026 : réalisée (mouvement du 10 nov. 2026)', true],
      ['Le 10 nov. 2026 : réalisée (hors de la règle) (mouvement du 11 nov. 2026)', false],
    ]);
  });
});
