import { DEFAULT_RECURRENCE, forecastOccurrences, occurrenceDates, parseDay, ruleApart, storedRepetition, type OccurringForecast, type RuleException } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { Prisma } from '../src/generated/prisma/client';
import { realizationOf } from '../src/services/treasury/treasury';
import { occurringForecast } from '../src/services/treasury/treasury-occurrences';

/** « Tous les lundis, 5 fois » from Monday 2 November 2026. */
const FIVE_MONDAYS = { ...DEFAULT_RECURRENCE, weekdays: [1], count: 5 };
const START = '2026-11-02';

/**
 * A repeated forecast of −100 € as the API stores it, read by `occurringForecast`.
 * @param {RuleException[]} exceptions Its exceptions.
 * @param {string[]} realized Days of the rule realized by actual entries.
 * @param {string[]} [byLines] Days of the rule realized by lines of actual entries. Optional. Default = none.
 * @returns {OccurringForecast} Forecast.
 */
const forecast = (exceptions: RuleException[] = [], realized: string[] = [], byLines: string[] = []): OccurringForecast =>
  occurringForecast({
    date: parseDay(START),
    amount: new Prisma.Decimal(-100),
    recurrence: ruleApart(FIVE_MONDAYS).recurrence,
    exceptions,
    realizations: realized.map((day) => ({ realizedDate: parseDay(day), realizedPart: 'WHOLE' as const, realizedLineId: null, realizedExpected: null, realizedWithRest: false })),
    lineRealizations: byLines.map((day) => ({ realizedDate: parseDay(day), realizedPart: 'WHOLE' as const, realizedLineId: null, realizedExpected: null, realizedWithRest: false })),
    lines: [],
  });

/**
 * Every expected day of a forecast between November and the end of December 2026.
 * @param {OccurringForecast} item Forecast.
 * @returns {string[]} Days.
 */
/**
 * Occurrences as their day and amount still expected.
 * @param {ReturnType<typeof forecastOccurrences>} occurrences Occurrences.
 * @returns {{ date: string, amount: number }[]} Days and amounts.
 */
const amounts = (occurrences: ReturnType<typeof forecastOccurrences>) => occurrences.map(({ date, amount }) => ({ date, amount }));

const days = (item: OccurringForecast) => forecastOccurrences(item, START, '2026-12-31').map((occurrence) => occurrence.date);

describe('realizing an occurrence of a repeated forecast', () => {
  it('keeps the forecast as it is and links the actual entry to the forecast and the day', () => {
    expect(realizationOf('forecast-1', storedRepetition(FIVE_MONDAYS, [{ date: '2026-11-09', kind: 'MOVED', amount: -120 }]), '2026-11-09')).toEqual({
      deleted: false,
      link: { realizedForecastId: 'forecast-1', realizedDate: parseDay('2026-11-09') },
    });
  });

  it('deletes a simple forecast: the actual entry keeps no link', () => {
    expect(realizationOf('forecast-1', null, '2026-11-09')).toEqual({ deleted: true, link: null });
  });
});

describe('occurrences of a forecast expected (projection, budgets)', () => {
  it('a realized occurrence counts in « N fois » (the series does not lengthen) and is no longer expected', () => {
    expect(days(forecast())).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']);
    expect(days(forecast([], ['2026-11-09']))).toEqual(['2026-11-02', '2026-11-16', '2026-11-23', '2026-11-30']);
    // Still five occurrences in the rule: the realized one took place.
    expect(occurrenceDates(storedRepetition(FIVE_MONDAYS, [])!, START, START, '2027-12-31')).toHaveLength(5);
  });

  it('an occurrence realized by a line of an actual entry is no longer expected either; the line gone, it is expected again', () => {
    expect(days(forecast([], [], ['2026-11-16']))).toEqual(['2026-11-02', '2026-11-09', '2026-11-23', '2026-11-30']);
    expect(days(forecast([], ['2026-11-09'], ['2026-11-16']))).toEqual(['2026-11-02', '2026-11-23', '2026-11-30']);
    expect(days(forecast([], [], []))).toContain('2026-11-16');
  });

  it('a realized day wins over its « modifiée » exception; the actual entry deleted, it is expected again with its other amount', () => {
    const modified: RuleException[] = [{ date: '2026-11-09', kind: 'MOVED', amount: -120 }];
    expect(days(forecast(modified, ['2026-11-09']))).not.toContain('2026-11-09');
    expect(amounts(forecastOccurrences(forecast(modified, []), START, '2026-12-31'))).toContainEqual({ date: '2026-11-09', amount: -120 });
  });

  it('a day of a « modifiée » period realized: the rest of the period keeps its other amount', () => {
    const occurrences = forecastOccurrences(forecast([{ date: '2026-11-09', to: '2026-11-23', kind: 'MOVED', amount: -80 }], ['2026-11-16']), START, '2026-12-31');
    expect(occurrences.filter((occurrence) => occurrence.amount === -80).map((occurrence) => occurrence.date)).toEqual(['2026-11-09', '2026-11-23']);
  });

  it('a realized day no longer a day of the rule (the rule changed since) stops nothing', () => {
    expect(days(forecast([], ['2026-11-10']))).toEqual(days(forecast()));
  });

  it('an occurrence « annulée » is out of the amounts, one « modifiée » counts for its other amount', () => {
    const occurrences = amounts(forecastOccurrences(
      forecast([
        { date: '2026-11-16', kind: 'CANCELLED' },
        { date: '2026-11-23', kind: 'MOVED', amount: -80 },
      ]),
        START,
        '2026-12-31',
      ),
    );
    expect(occurrences).toEqual([
      { date: '2026-11-02', amount: -100 },
      { date: '2026-11-09', amount: -100 },
      { date: '2026-11-23', amount: -80 },
      { date: '2026-11-30', amount: -100 },
      // « Annulée » takes no place: the series goes on one more Monday.
      { date: '2026-12-07', amount: -100 },
    ]);
  });

  it('a simple forecast: its date in the range; before it, only when overdue counts (the projection)', () => {
    const simple: OccurringForecast = { ...forecast(), rule: null };
    expect(amounts(forecastOccurrences(simple, '2026-11-01', '2026-11-30'))).toEqual([{ date: START, amount: -100 }]);
    expect(amounts(forecastOccurrences(simple, '2026-11-10', '2026-11-30'))).toEqual([]);
    expect(amounts(forecastOccurrences(simple, '2026-11-10', '2026-11-30', true))).toEqual([{ date: START, amount: -100 }]);
    expect(amounts(forecastOccurrences(simple, '2026-10-01', '2026-10-31', true))).toEqual([]);
  });

  it('a repeated forecast: its occurrences before the first day still expected only when overdue counts (the projection)', () => {
    const late = (item: OccurringForecast) => forecastOccurrences(item, '2026-11-20', '2026-11-30', true).map((occurrence) => occurrence.date);
    expect(forecastOccurrences(forecast(), '2026-11-20', '2026-11-30').map((occurrence) => occurrence.date)).toEqual(['2026-11-23', '2026-11-30']);
    expect(late(forecast())).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']);
    // Realized or « annulée »: no longer expected, late or not.
    expect(late(forecast([{ date: '2026-11-02', kind: 'CANCELLED' }], ['2026-11-09']))).toEqual(['2026-11-16', '2026-11-23', '2026-11-30']);
  });
});
