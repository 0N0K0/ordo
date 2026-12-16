import { changedAmountOn, exceptionOn, forecastOccurrences, storedRepetition, toCents, type OccurringForecast, type Recurrence } from '@ordo/shared';
import { periodInWords } from '@ordo/shared';
import { isRuleDay } from '../../../components/recurrence/exceptions';
import type { ExceptionEntry } from '../../../components/recurrence/ExceptionsList';
import * as fmt from '../../../lib/format';
import type { AnyEntry } from './entry-env';

/**
 * A forecast as `forecastOccurrences` (@ordo/shared) reads it: its first day, amount, rule read with its exceptions, its
 * lines (the parts of an occurrence) and the parts of its occurrences realized.
 * @param {Pick<AnyEntry, 'date' | 'amount' | 'recurrence' | 'exceptions' | 'realizations' | 'lines'>} entry Forecast.
 * @returns {OccurringForecast} Forecast.
 */
export const occurringOf = (entry: Pick<AnyEntry, 'date' | 'amount' | 'recurrence' | 'exceptions' | 'realizations' | 'lines'>): OccurringForecast => ({
  date: entry.date,
  amount: entry.amount,
  rule: storedRepetition(entry.recurrence, entry.exceptions),
  realized: entry.realizations.flatMap((realization) => [
    { date: realization.occurrence, part: realization.part, lineId: realization.partLineId ?? null, expected: realization.partExpected === null ? null : toCents(realization.partExpected) },
    // What the lines leave, settled with it.
    ...(realization.partWithRest ? [{ date: realization.occurrence, part: 'REST' as const, lineId: null, expected: null }] : []),
  ]),
  lines: entry.lines.map((line) => ({ id: line.id, mode: line.mode, value: line.value })),
});

/**
 * Signed amount of an occurrence of a forecast, before any of its parts is realized: that of its exception « modifiée »
 * (`changedAmountOn`), else the forecast's.
 * @param {Pick<AnyEntry, 'amount' | 'recurrence' | 'exceptions'>} entry Forecast.
 * @param {string | null} occurrence Day of the rule (none: a simple forecast).
 * @returns {number} Amount.
 */
export const occurrenceAmountOf = (entry: Pick<AnyEntry, 'amount' | 'recurrence' | 'exceptions'>, occurrence: string | null): number =>
  (occurrence ? changedAmountOn(storedRepetition(entry.recurrence, entry.exceptions), occurrence) : null) ?? entry.amount;

/** Amounts a row of the forecast shows for a forecast: its occurrence's, and what is still expected of it. */
export interface OccurrenceAmounts {
  /** Signed amount of the occurrence (`occurrenceAmountOf`). */
  amount: number;
  /** The occurrence has no amount of its own (`changedAmountOn`): changed in place, it changes the forecast's. */
  editable: boolean;
  /** Signed amount still expected, when a part of it is realized; null: all of it. */
  remaining: number | null;
}

/**
 * Amount a row of the forecast shows for a forecast: the amount of its occurrence before any part is realized
 * (`occurrenceAmountOf`), changed in place when it is the forecast's (an occurrence « modifiée » changes from its
 * menu), with what is still expected under it once a part is realized (300 € expected, 100 € realized: 300 €, 200 €
 * still expected).
 * @param {Pick<AnyEntry, 'amount' | 'recurrence' | 'exceptions'>} entry Forecast.
 * @param {{ amount: number, occurrenceDate?: string | null }} item Row: the amount still expected, the day of its rule.
 * @returns {OccurrenceAmounts} Amounts.
 */
export function occurrenceAmounts(entry: Pick<AnyEntry, 'amount' | 'recurrence' | 'exceptions'>, item: { amount: number; occurrenceDate?: string | null }): OccurrenceAmounts {
  const own = item.occurrenceDate ? changedAmountOn(storedRepetition(entry.recurrence, entry.exceptions), item.occurrenceDate) : null;
  const amount = own ?? entry.amount;
  return { amount, editable: own === null, remaining: toCents(item.amount) === toCents(amount) ? null : item.amount };
}

/**
 * An occurrence of a forecast realized, as a line of its exceptions: « Le 5 nov. 2026 : réalisée (mouvement du 6 nov.
 * 2026) », « Le 5 nov. 2026 : réalisée (ligne de « Carte » du 6 nov. 2026) » when a line of an actual entry realizes
 * it, « Le 5 nov. 2026 : réalisée (hors de la règle) (mouvement du 6 nov. 2026) » when its day is no longer a day of the
 * rule (the rule changed since: it stops nothing); a part of it: « Le 5 déc. 2026 : réalisée en partie (Loyer : ligne de
 * « Carte » du 5 déc. 2026) » while other parts are expected, « réalisée (Loyer : …) » once none is.
 * @param {string} occurrence Day of the rule realized.
 * @param {string} date Execution date of the actual entry (own day of the line, else that of its entry).
 * @param {boolean} inRule Its day is still a day of the rule.
 * @param {string | null} [lineOf] Label of the actual entry whose line realizes it. Optional. Default = the actual entry itself.
 * @param {{ label: string, partial: boolean } | null} [part] Part realized, and whether others are still expected. Optional. Default = all of it.
 * @returns {string} Text.
 */
export const realizedText = (occurrence: string, date: string, inRule: boolean, lineOf: string | null = null, part: { label: string; partial: boolean } | null = null): string =>
  `${fmt.capitalize(periodInWords(occurrence, occurrence))} : réalisée${part?.partial ? ' en partie' : ''}${inRule ? '' : ' (hors de la règle)'} (${part ? `${part.label} : ` : ''}${lineOf === null ? 'mouvement' : `ligne de « ${lineOf} »`} du ${fmt.day(date)})`;

/**
 * Occurrences of a forecast realized by actual entries (or lines of them), as lines of its exceptions, read only (`realizedText`), its
 * text (in the summary) or « Ouvrir le mouvement » (in the modal) opening the actual entry (`open`: `openTreasuryEntry`); its day taken, unless the
 * rule already has an exception that day (a « modifiée » one, kept: it applies again once the actual entry is
 * deleted). Undone by deleting the actual entry (or making it a forecast).
 * @param {Pick<AnyEntry, 'realizations' | 'date' | 'amount' | 'recurrence' | 'exceptions' | 'lines'>} entry Forecast (its parts: whether an occurrence realized in part still expects others).
 * @param {Recurrence | null} rule Its rule, read with its exceptions.
 * @param {string} start Its first day.
 * @param {(id: string) => void} open Opens an actual entry.
 * @returns {ExceptionEntry[]} Lines.
 */
export const realizedLines = (
  entry: Pick<AnyEntry, 'realizations' | 'date' | 'amount' | 'recurrence' | 'exceptions' | 'lines'>,
  rule: Recurrence | null,
  start: string,
  open: (id: string) => void,
): ExceptionEntry[] =>
  entry.realizations.map((realization) => ({
    key: `realized-${realization.lineId ?? realization.id}`,
    day: realization.occurrence,
    text: realizedText(
      realization.occurrence,
      realization.date,
      isRuleDay(rule, start, realization.occurrence),
      realization.lineId ? realization.entryLabel : null,
      realization.partLabel === null ? null : { label: realization.partLabel, partial: forecastOccurrences(occurringOf(entry), realization.occurrence, realization.occurrence).length > 0 },
    ),
    opens: { label: 'Ouvrir le mouvement', onOpen: () => open(realization.id) },
    dayFree: Boolean(exceptionOn(rule, realization.occurrence)),
  }));

/**
 * An occurrence of a forecast realized, in words, the same everywhere (an actual entry, a statement operation):
 * « Réalise la prévision « Loyer » du 5 nov. 2026 ».
 * @param {string} label Label of the forecast.
 * @param {string} day Day of the rule realized.
 * @param {string | null} [part] Part realized: « Réalise la prévision « Loyer + charges » (Loyer) du 5 déc. 2026 ». Optional. Default = all of it.
 * @returns {string} Text.
 */
export const realizesText = (label: string, day: string, part: string | null = null): string => `Réalise la prévision « ${label} »${part ? ` (${part})` : ''} du ${fmt.day(day)}`;

/**
 * The forecast an actual entry (or a line of one) realizes an occurrence of, in words (`realizesText`): « Réalise la prévision « Loyer » du 5 nov. 2026 »;
 * none when it realizes none.
 * @param {Pick<AnyEntry, 'realizedForecast' | 'realizedDate'>} entry Actual entry, or line of one.
 * @returns {string | null} Text.
 */
export const realizedForecastText = (
  entry: Pick<AnyEntry, 'realizedForecast' | 'realizedDate' | 'realizedPartLabel'> | Pick<AnyEntry['lines'][number], 'realizedForecast' | 'realizedDate' | 'realizedPartLabel'>,
): string | null => (entry.realizedForecast && entry.realizedDate ? realizesText(entry.realizedForecast.label, entry.realizedDate, entry.realizedPartLabel) : null);

/** Key of what the lines of a forecast leave, among its parts. */
export const REST_PART = 'rest';

/** A part of an occurrence still expected: a line of the forecast, or what its lines leave. */
export interface ExpectedPart {
  key: string;
  label: string;
  /** Signed, in cents. */
  cents: number;
}

/**
 * Parts of an occurrence of a split forecast still expected: its lines not realized, then what they leave (« Non
 * réparti ») if not nothing; none for a forecast without lines (realized as a whole).
 * @param {AnyEntry | undefined} forecast Forecast.
 * @param {string} occurrence Day of the rule.
 * @returns {ExpectedPart[]} Parts.
 */
export function expectedParts(forecast: AnyEntry | undefined, occurrence: string): ExpectedPart[] {
  if (!forecast?.lines.length) return [];
  const pending = forecastOccurrences(occurringOf(forecast), occurrence, occurrence, true)[0]?.pending;
  if (!pending) return [];
  return [
    ...forecast.lines.flatMap((line, index) => (pending.lines[index] === null ? [] : [{ key: line.id, label: line.label ?? `Ligne ${index + 1}`, cents: pending.lines[index] ?? 0 }])),
    ...(pending.rest ? [{ key: REST_PART, label: 'Non réparti', cents: pending.rest }] : []),
  ];
}
