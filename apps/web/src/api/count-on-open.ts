import { useQuery, type QueryKey } from '@tanstack/react-query';
import { notifyFailure } from '../components/feedback/notify';

/**
 * A count read when a deletion dialog opens (never an older one: not kept once the dialog is gone), once: neither tried
 * again nor read again on coming back to the window or the network; a failure is told in an error toast, once.
 * @param {QueryKey} queryKey Key (out of the queries of the items counted: never refreshed with them).
 * @param {() => Promise<T>} read Request.
 * @param {boolean} enabled Read now.
 * @param {T} [counted] Count just read on the same key before the dialog opened (`fetchQuery`): shown as it is, not
 * read again. Optional. Default = read when the dialog opens.
 * @returns {UseQueryResult<T>} Query state.
 */
export function useCountOnOpen<T>(queryKey: QueryKey, read: () => Promise<T>, enabled: boolean, counted?: T) {
  return useQuery({
    queryKey,
    queryFn: async (): Promise<T> => {
      try {
        return await read();
      } catch (error) {
        notifyFailure(error);
        throw error;
      }
    },
    enabled,
    initialData: counted,
    // A count just read before the dialog opened is not read again.
    staleTime: counted === undefined ? 0 : Infinity,
    gcTime: 0,
    // Neither tried again nor read again on coming back to the window (a failure would be told again each time).
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
