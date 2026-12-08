import type { QueryClient } from '@tanstack/react-query';
import { cachedItem } from '../../../api/mutation';
import { treasuryKey } from '../../../api/query-keys';

/**
 * Queries holding whole entries, as lists: those of a period, the forecasts (the search holds a few fields of them
 * only, never read as an entry).
 */
const WHOLE_ENTRY_LISTS = [
  [...treasuryKey, 'entries'],
  [...treasuryKey, 'forecasts'],
];

/**
 * Whether data of the cache is a whole entry (with its pointing), not a few fields of it.
 * @param {unknown} item Data.
 * @returns {boolean} A whole entry.
 */
const isWhole = (item: unknown): boolean => typeof item === 'object' && item !== null && 'pointed' in item && 'lines' in item;

/**
 * An entry as the cache holds it now, whole: in the lists of a period or the forecasts, else the entry opened alone;
 * never the few fields of a search.
 * @param {QueryClient} queryClient Query client.
 * @param {string} id Entry.
 * @returns {E | undefined} Entry, none when not loaded whole.
 */
export function cachedEntry<E extends { id: string }>(queryClient: QueryClient, id: string): E | undefined {
  for (const queryKey of WHOLE_ENTRY_LISTS) {
    const found = cachedItem(queryClient, queryKey, id, (data: unknown) => (Array.isArray(data) ? (data as E[]) : undefined));
    if (isWhole(found)) return found;
  }
  const alone = queryClient.getQueryData<E | null>([...treasuryKey, 'entry', id]);
  return isWhole(alone) ? (alone ?? undefined) : undefined;
}
