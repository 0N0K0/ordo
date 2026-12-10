import { parisToday } from '../../../lib/dates';
import { useTreasuryProjection } from '../api';
import { defaultProjectionPeriod, receivablesOf, type Receivables } from '../lib/receivables';

/**
 * Money to cash in of every open account (`receivablesOf`), read from the treasury projection as the treasury page
 * asks it when it opens (the same query).
 * @returns {Receivables & { isPending: boolean }} Amounts, and whether they first load.
 */
export function useReceivables(): Receivables & { isPending: boolean } {
  const today = parisToday();
  const { from, until } = defaultProjectionPeriod(today);
  const { data, isPending } = useTreasuryProjection({ today, from, until, accountId: null, perAccount: true });
  return { ...receivablesOf(data?.items ?? []), isPending };
}
