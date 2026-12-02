import { periodInWords, type ExceptionLine } from '../../../components/recurrence/exceptions';
import * as fmt from '../../../lib/format';
import type { AnyEntry } from './entry-env';
import { openTreasuryEntry } from './open-treasury-entry';

/**
 * Occurrences of a forecast realized by actual entries, as lines of its exceptions, read only: « Le 5 nov. 2026 :
 * réalisée (mouvement du 6 nov. 2026) », its text (in the summary) or « Ouvrir le mouvement » (in the modal) opening the
 * actual entry. Undone by deleting the actual entry (or making it a forecast).
 * @param {Pick<AnyEntry, 'realizations'>} entry Forecast.
 * @returns {ExceptionLine[]} Lines.
 */
export const realizedLines = (entry: Pick<AnyEntry, 'realizations'>): ExceptionLine[] =>
  entry.realizations.map((realization) => ({
    key: `realized-${realization.id}`,
    day: realization.occurrence,
    text: `${fmt.capitalize(periodInWords(realization.occurrence, realization.occurrence))} : réalisée (mouvement du ${fmt.day(realization.date)})`,
    opens: { label: 'Ouvrir le mouvement', onOpen: () => openTreasuryEntry(realization.id) },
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
