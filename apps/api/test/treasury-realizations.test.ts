import { DEFAULT_RECURRENCE, forecastOccurrences, occurrenceDates, parseDay, ruleApart, storedRepetition, type OccurringForecast, type RuleException } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { Prisma } from '../src/generated/prisma/client';
import { occurringForecast, realizationOf } from '../src/services/treasury/treasury';

/** « Tous les lundis, 5 fois » from Monday 2 November 2026. */
const FIVE_MONDAYS = { ...DEFAULT_RECURRENCE, weekdays: [1], count: 5 };
const START = '2026-11-02';

/**
 * A repeated forecast of −100 € as the API stores it, read by `occurringForecast`.
 * @param {RuleException[]} exceptions Its exceptions.
 * @param {string[]} realized Days of the rule realized by actual entries.
 * @returns {OccurringForecast} Forecast.
 */
const forecast = (exceptions: RuleException[] = [], realized: string[] = []): OccurringForecast =>
  occurringForecast({
    date: parseDay(START),
    amount: new Prisma.Decimal(-100),
    recurrence: ruleApart(FIVE_MONDAYS).recurrence,
    exceptions,
    realizations: realized.map((day) => ({ realizedDate: parseDay(day) })),
  });

/**
 * Every expected day of a forecast between November and the end of December 2026.
 * @param {OccurringForecast} item Forecast.
 * @returns {string[]} Days.
 */
const days = (item: OccurringForecast) => forecastOccurrences(item, START, '2026-12-31').map((occurrence) => occurrence.date);

describe('realizing an occurrence of a repeated forecast', () => {
  it('keeps the forecast, writes no exception, and links the actual entry to the forecast and the day', () => {
    const done = realizationOf('forecast-1', storedRepetition(FIVE_MONDAYS, []), '2026-11-09');
    expect(done.deleted).toBe(false);
    expect(done.exceptions).toBeNull();
    expect(done.link).toEqual({ realizedForecastId: 'forecast-1', realizedDate: parseDay('2026-11-09') });
  });

  it('drops the exception « modifiée » that day had (the actual entry replaces the occurrence), never adds one', () => {
    const rule = storedRepetition(FIVE_MONDAYS, [
      { date: '2026-11-09', kind: 'MOVED', amount: -120 },
      { date: '2026-11-23', kind: 'CANCELLED' },
    ])!;
    const done = realizationOf('forecast-1', rule, '2026-11-09');
    expect(done.exceptions).toEqual([{ date: '2026-11-23', kind: 'CANCELLED' }]);
    expect(done.exceptions!.some((exception) => exception.kind === 'NONE')).toBe(false);
  });

  it('a day within a period « modifiée »: that day stands apart and goes, the rest of the period stays', () => {
    const rule = storedRepetition(FIVE_MONDAYS, [{ date: '2026-11-09', to: '2026-11-23', kind: 'MOVED', amount: -80 }])!;
    expect(realizationOf('forecast-1', rule, '2026-11-16').exceptions).toEqual([
      { date: '2026-11-09', to: '2026-11-15', kind: 'MOVED', amount: -80 },
      { date: '2026-11-17', to: '2026-11-23', kind: 'MOVED', amount: -80 },
    ]);
  });

  it('deletes a simple forecast: the actual entry keeps no link', () => {
    expect(realizationOf('forecast-1', null, '2026-11-09')).toEqual({ deleted: true, exceptions: null, link: null });
  });
});

describe('occurrences of a forecast expected (projection, budgets)', () => {
  it('a realized occurrence counts in « N fois » (the series does not lengthen) and is no longer expected', () => {
    expect(days(forecast())).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']);
    expect(days(forecast([], ['2026-11-09']))).toEqual(['2026-11-02', '2026-11-16', '2026-11-23', '2026-11-30']);
    // Still five occurrences in the rule: the realized one took place.
    expect(occurrenceDates(storedRepetition(FIVE_MONDAYS, [])!, START, START, '2027-12-31')).toHaveLength(5);
  });

  it('the actual entry deleted (no realization left): the occurrence is expected again', () => {
    expect(days(forecast([], []))).toContain('2026-11-09');
  });

  it('an occurrence « annulée » is out of the amounts, one « modifiée » counts for its other amount', () => {
    const occurrences = forecastOccurrences(
      forecast([
        { date: '2026-11-16', kind: 'CANCELLED' },
        { date: '2026-11-23', kind: 'MOVED', amount: -80 },
      ]),
      START,
      '2026-12-31',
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
    expect(forecastOccurrences(simple, '2026-11-01', '2026-11-30')).toEqual([{ date: START, amount: -100 }]);
    expect(forecastOccurrences(simple, '2026-11-10', '2026-11-30')).toEqual([]);
    expect(forecastOccurrences(simple, '2026-11-10', '2026-11-30', true)).toEqual([{ date: START, amount: -100 }]);
    expect(forecastOccurrences(simple, '2026-10-01', '2026-10-31', true)).toEqual([]);
  });
});
