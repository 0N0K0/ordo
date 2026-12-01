import { formatDuration, type DayLoad } from '@ordo/shared';

/**
 * Words of an overloaded day: « Surchargé : 17 h 30 occupées pour 16 h 00 disponibles », past 24 hours « Impossible :
 * 26 h 00 occupées, plus que les 24 h du jour »; null when it is not.
 * @param {DayLoad} load Load of the day.
 * @returns {string | null} Words.
 */
export function dayLoadWords({ busy, available, level }: DayLoad): string | null {
  const occupied = formatDuration(busy * 60);
  if (level === 'error') return `Impossible : ${occupied} occupées, plus que les 24 h du jour`;
  if (level === 'warning') return `Surchargé : ${occupied} occupées pour ${formatDuration(available * 60)} disponibles`;
  return null;
}
