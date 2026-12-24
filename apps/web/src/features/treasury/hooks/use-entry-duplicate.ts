import { useQueryClient } from '@tanstack/react-query';
import type { DuplicateOptions } from '../../../components/data-table/selection/selection-actions';
import { cachedItem } from '../../../api/mutation';
import { treasuryKey, useTreasuryMutations, type ForecastEntry, type TreasuryEntry } from '../api';
import { entryPayload } from '../lib/entry-patch';
import { entryValues } from '../lib/entry-values';

/**
 * « Dupliquer » of an entry or a forecast: its copy saved at once, same label, settling no document
 * (the original already does) and with lines of its own, a draft for a draft, then its form opens.
 * @param {(entry: TreasuryEntry | ForecastEntry) => void} open Opens the form of the copy.
 * @returns {DuplicateOptions<TreasuryEntry | ForecastEntry, string>} « Dupliquer ».
 */
export function useEntryDuplicate(open: (entry: TreasuryEntry | ForecastEntry) => void): DuplicateOptions<TreasuryEntry | ForecastEntry, string> {
  const { createEntry } = useTreasuryMutations();
  const queryClient = useQueryClient();
  return {
    // Its id: the copy opens as the lists of the cache hold it (a forecast as a forecast of its list).
    // The copy of a draft is a draft.
    duplicate: async (entry) => (await createEntry.mutateAsync({ ...(entryPayload(entryValues(entry, { status: entry.status, copy: true, accountId: entry.accountId })) as object), draft: entry.draft } as never)).id,
    done: 'Mouvement dupliqué.',
    open: (id) => {
      const copy = cachedItem(queryClient, treasuryKey, id, (data: unknown) => (Array.isArray(data) ? (data as (TreasuryEntry | ForecastEntry)[]) : undefined));
      if (copy) open(copy);
    },
  };
}
