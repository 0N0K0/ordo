import { DEFAULT_RECURRENCE, storedRepetition } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { occurrenceAmountOf, occurrenceAmounts, realizedLines, realizedText } from '../src/features/treasury/lib/realizations';

/** « Tous les lundis » from Monday 2 November 2026. */
const MONDAYS = { ...DEFAULT_RECURRENCE, weekdays: [1] };
const START = '2026-11-02';

/** « Loyer + charges » every Monday, −900 €: Loyer −800 €, Charges −100 €. */
const FORECAST = {
  date: START,
  amount: -900,
  recurrence: MONDAYS,
  exceptions: [],
  lines: [
    { id: 'rent', mode: 'AMOUNT', value: -800 },
    { id: 'charges', mode: 'AMOUNT', value: -100 },
  ],
} as unknown as Omit<Parameters<typeof realizedLines>[0], 'realizations'>;

describe('occurrences of a forecast realized, among its exceptions', () => {
  it('a realized day of the rule, and one no longer a day of the rule', () => {
    expect(realizedText('2026-11-09', '2026-11-10', true)).toBe('Le 9 nov. 2026 : réalisée (mouvement du 10 nov. 2026)');
    expect(realizedText('2026-11-10', '2026-11-11', false)).toBe('Le 10 nov. 2026 : réalisée (hors de la règle) (mouvement du 11 nov. 2026)');
  });

  it('tells whether its day is still one of the rule, and leaves the day free beside a « modifiée » exception kept', () => {
    const rule = storedRepetition(MONDAYS, [{ date: '2026-11-09', kind: 'MOVED', amount: -120 }]);
    const whole = { part: 'WHOLE' as const, partLineId: null, partLabel: null, partExpected: null, partWithRest: false };
    const lines = realizedLines(
      {
        ...FORECAST,
        realizations: [
          { id: 'a', date: '2026-11-10', occurrence: '2026-11-09', lineId: null, entryLabel: 'Loyer', ...whole },
          { id: 'b', date: '2026-11-11', occurrence: '2026-11-10', lineId: null, entryLabel: 'Loyer', ...whole },
          { id: 'c', date: '2026-12-06', occurrence: '2026-11-16', lineId: 'line', entryLabel: 'Prélèvement carte', ...whole },
        ],
      },
      rule,
      START,
      () => undefined,
    );
    expect(lines.map((line) => [line.text, line.dayFree])).toEqual([
      ['Le 9 nov. 2026 : réalisée (mouvement du 10 nov. 2026)', true],
      ['Le 10 nov. 2026 : réalisée (hors de la règle) (mouvement du 11 nov. 2026)', false],
      // Realized by a line of an actual entry.
      ['Le 16 nov. 2026 : réalisée (ligne de « Prélèvement carte » du 6 déc. 2026)', false],
    ]);
  });

  it('a part of an occurrence: « en partie » while other parts are expected', () => {
    const rent = { id: 'c', date: '2026-12-05', occurrence: '2026-11-16', lineId: 'card-line' as string | null, entryLabel: 'Carte', part: 'LINE' as const, partLineId: 'rent', partLabel: 'Loyer', partExpected: -800, partWithRest: false };
    const charges = { ...rent, id: 'y', lineId: null, entryLabel: 'Charges', date: '2026-12-10', partLineId: 'charges', partLabel: 'Charges' };
    const texts = (realizations: (typeof rent)[]) => realizedLines({ ...FORECAST, realizations }, storedRepetition(MONDAYS, []), START, () => undefined).map((line) => line.text);
    expect(texts([rent])).toEqual(['Le 16 nov. 2026 : réalisée en partie (Loyer : ligne de « Carte » du 5 déc. 2026)']);
    // What the lines leave, settled with a part (paid with nothing left for it): the occurrence realized.
    const withRest = { ...FORECAST, amount: -1000, realizations: [rent, { ...charges, partLabel: 'Charges et non réparti', partWithRest: true }] };
    expect(realizedLines(withRest, storedRepetition(MONDAYS, []), START, () => undefined).map((line) => line.text)).toEqual([
      'Le 16 nov. 2026 : réalisée (Loyer : ligne de « Carte » du 5 déc. 2026)',
      'Le 16 nov. 2026 : réalisée (Charges et non réparti : mouvement du 10 déc. 2026)',
    ]);
    expect(texts([rent, charges])).toEqual(['Le 16 nov. 2026 : réalisée (Loyer : ligne de « Carte » du 5 déc. 2026)', 'Le 16 nov. 2026 : réalisée (Charges : mouvement du 10 déc. 2026)']);
  });
});

describe('amount of an occurrence of a forecast, before any part of it is realized', () => {
  it('that of its exception « modifiée », else the forecast\'s (a simple one: its own)', () => {
    const changed = { ...FORECAST, exceptions: [{ date: '2026-11-09', kind: 'MOVED', amount: -1000 }] } as unknown as Parameters<typeof occurrenceAmountOf>[0];
    expect([occurrenceAmountOf(changed, '2026-11-09'), occurrenceAmountOf(changed, '2026-11-16'), occurrenceAmountOf({ ...changed, recurrence: null }, null)]).toEqual([-1000, -900, -900]);
  });
});

describe('amount a row of the forecast shows for a forecast', () => {
  const changed = { ...FORECAST, exceptions: [{ date: '2026-11-09', kind: 'MOVED', amount: -1000 }] } as unknown as Parameters<typeof occurrenceAmounts>[0];

  it('an occurrence realized in part: its amount, changed in place, and what is still expected under it', () => {
    expect(occurrenceAmounts(changed, { amount: -100, occurrenceDate: '2026-11-16' })).toEqual({ amount: -900, editable: true, remaining: -100 });
  });

  it('an occurrence with an amount of its own: read only here, what is still expected under it once realized in part', () => {
    expect(occurrenceAmounts(changed, { amount: -1000, occurrenceDate: '2026-11-09' })).toEqual({ amount: -1000, editable: false, remaining: null });
    expect(occurrenceAmounts(changed, { amount: -200, occurrenceDate: '2026-11-09' })).toEqual({ amount: -1000, editable: false, remaining: -200 });
  });

  it('an occurrence « modifiée » to the amount of the series is still its own: read only here', () => {
    const same = { ...FORECAST, exceptions: [{ date: '2026-11-09', kind: 'MOVED', amount: -900 }] } as unknown as Parameters<typeof occurrenceAmounts>[0];
    expect(occurrenceAmounts(same, { amount: -900, occurrenceDate: '2026-11-09' })).toEqual({ amount: -900, editable: false, remaining: null });
  });

  it('a simple forecast, nothing realized: its amount alone', () => {
    expect(occurrenceAmounts({ ...changed, recurrence: null }, { amount: -900, occurrenceDate: null })).toEqual({ amount: -900, editable: true, remaining: null });
  });
});
