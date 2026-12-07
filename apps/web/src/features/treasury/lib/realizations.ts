import { exceptionOn, type Recurrence } from '@ordo/shared';
import { periodInWords } from '@ordo/shared';
import { isRuleDay } from '../../../components/recurrence/exceptions';
import type { ExceptionEntry } from '../../../components/recurrence/ExceptionsList';
import * as fmt from '../../../lib/format';
import type { AnyEntry } from './entry-env';

/**
 * An occurrence of a forecast realized, as a line of its exceptions: « Le 5 nov. 2026 : réalisée (mouvement du 6 nov.
 * 2026) », « Le 5 nov. 2026 : réalisée (hors de la règle) (mouvement du 6 nov. 2026) » when its day is no longer a day
 * of the rule (the rule changed since: it stops nothing).
 * @param {string} occurrence Day of the rule realized.
 * @param {string} date Execution date of the actual entry.
 * @param {boolean} inRule Its day is still a day of the rule.
 * @returns {string} Text.
 */
export const realizedText = (occurrence: string, date: string, inRule: boolean): string =>
  `${fmt.capitalize(periodInWords(occurrence, occurrence))} : réalisée${inRule ? '' : ' (hors de la règle)'} (mouvement du ${fmt.day(date)})`;

/**
 * Occurrences of a forecast realized by actual entries, as lines of its exceptions, read only (`realizedText`), its
 * text (in the summary) or « Ouvrir le mouvement » (in the modal) opening the actual entry (`open`: `openTreasuryEntry`); its day taken, unless the
 * rule already has an exception that day (a « modifiée » one, kept: it applies again once the actual entry is
 * deleted). Undone by deleting the actual entry (or making it a forecast).
 * @param {Pick<AnyEntry, 'realizations'>} entry Forecast.
 * @param {Recurrence | null} rule Its rule, read with its exceptions.
 * @param {string} start Its first day.
 * @param {(id: string) => void} open Opens an actual entry.
 * @returns {ExceptionEntry[]} Lines.
 */
export const realizedLines = (entry: Pick<AnyEntry, 'realizations'>, rule: Recurrence | null, start: string, open: (id: string) => void): ExceptionEntry[] =>
  entry.realizations.map((realization) => ({
    key: `realized-${realization.id}`,
    day: realization.occurrence,
    text: realizedText(realization.occurrence, realization.date, isRuleDay(rule, start, realization.occurrence)),
    opens: { label: 'Ouvrir le mouvement', onOpen: () => open(realization.id) },
    dayFree: Boolean(exceptionOn(rule, realization.occurrence)),
  }));

/**
 * An occurrence of a forecast realized, in words, the same everywhere (an actual entry, a statement operation):
 * « Réalise la prévision « Loyer » du 5 nov. 2026 ».
 * @param {string} label Label of the forecast.
 * @param {string} day Day of the rule realized.
 * @returns {string} Text.
 */
export const realizesText = (label: string, day: string): string => `Réalise la prévision « ${label} » du ${fmt.day(day)}`;

/**
 * The forecast an actual entry realizes an occurrence of, in words (`realizesText`): « Réalise la prévision « Loyer » du 5 nov. 2026 »;
 * none when it realizes none.
 * @param {Pick<AnyEntry, 'realizedForecast' | 'realizedDate'>} entry Actual entry.
 * @returns {string | null} Text.
 */
export const realizedForecastText = (entry: Pick<AnyEntry, 'realizedForecast' | 'realizedDate'>): string | null =>
  entry.realizedForecast && entry.realizedDate ? realizesText(entry.realizedForecast.label, entry.realizedDate) : null;
