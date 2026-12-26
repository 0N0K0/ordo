import { formatDay, type OccurringForecast, type RealizedPart, type TreasuryLineMode, type TreasuryRealizedPart, storedRepetition } from '@ordo/shared';
import type { Prisma } from '../../generated/prisma/client';
import { decimalCents, fromDecimal } from '../core/decimal';

// Occurrences of the forecasts as read from the database: what realizes them, their lines, and the forecast as
// `forecastOccurrences` (@ordo/shared) reads it; shared by the treasury services.

/** What is read of the actual entries and lines realizing a forecast: the days of its rule and the parts they realize. */
const REALIZED_DAYS = { select: { realizedDate: true, realizedPart: true, realizedLineId: true, realizedExpected: true, realizedWithRest: true } } as const;

/** Relations of a forecast read with it to know its occurrences realized: by actual entries, and by lines of them. */
export const REALIZATIONS = { realizations: REALIZED_DAYS, lineRealizations: REALIZED_DAYS } as const;

/** What realizes a part of an occurrence, as read (`REALIZED_DAYS`). */
interface StoredRealization {
  realizedDate: Date | null;
  realizedPart: TreasuryRealizedPart;
  realizedLineId: string | null;
  realizedExpected: Prisma.Decimal | null;
  realizedWithRest: boolean;
}

/** A forecast with what realizes its occurrences (`REALIZATIONS`). */
export interface RealizedForecast {
  realizations: readonly StoredRealization[];
  lineRealizations: readonly StoredRealization[];
}

/**
 * Parts of the occurrences of a forecast realized by actual entries or lines of them.
 * @param {RealizedForecast} forecast Forecast, with its realizations (`REALIZATIONS`).
 * @returns {RealizedPart[]} Parts.
 */
export const realizedParts = (forecast: RealizedForecast): RealizedPart[] =>
  [...forecast.realizations, ...forecast.lineRealizations].flatMap((item) =>
    item.realizedDate
      ? [
          { date: formatDay(item.realizedDate), part: item.realizedPart, lineId: item.realizedLineId, expected: item.realizedExpected === null ? null : decimalCents(item.realizedExpected) },
          // What the lines leave, paid with nothing left for it, realized with it.
          ...(item.realizedWithRest ? [{ date: formatDay(item.realizedDate), part: 'REST' as const, lineId: null, expected: null }] : []),
        ]
      : [],
  );

/**
 * Days of the rule of a forecast realized (all of it, or a part) by actual entries or by lines of actual entries.
 * @param {RealizedForecast} forecast Forecast, with its realizations (`REALIZATIONS`).
 * @returns {string[]} Days.
 */
export const realizedDays = (forecast: RealizedForecast): string[] => realizedParts(forecast).map((part) => part.date);

/**
 * A line of a forecast as its occurrences are split.
 * @param {{ id: string, mode: TreasuryLineMode, value: Prisma.Decimal }} line Line.
 * @returns {{ id: string, mode: TreasuryLineMode, value: number }} Line.
 */
export const forecastLine = (line: { id: string; mode: TreasuryLineMode; value: Prisma.Decimal }) => ({ id: line.id, mode: line.mode, value: fromDecimal(line.value) });

/**
 * A stored forecast as `forecastOccurrences` (@ordo/shared) reads it: its first day, amount, rule read with its
 * exceptions, its lines (the parts of an occurrence), and the parts its actual entries (or lines of them) realize.
 * @param {{ date: Date, amount: Prisma.Decimal, recurrence: unknown, exceptions: unknown, lines: readonly { id: string, mode: TreasuryLineMode, value: Prisma.Decimal }[] } & RealizedForecast} forecast Forecast, with its realizations (`REALIZATIONS`).
 * @returns {OccurringForecast} Forecast.
 */
export const occurringForecast = (
  forecast: {
    date: Date;
    amount: Prisma.Decimal;
    recurrence: unknown;
    exceptions: unknown;
    lines: readonly { id: string; mode: TreasuryLineMode; value: Prisma.Decimal }[];
  } & RealizedForecast,
): OccurringForecast => ({
  date: formatDay(forecast.date),
  amount: fromDecimal(forecast.amount),
  rule: storedRepetition(forecast.recurrence, forecast.exceptions),
  realized: realizedParts(forecast),
  lines: forecast.lines.map(forecastLine),
});

