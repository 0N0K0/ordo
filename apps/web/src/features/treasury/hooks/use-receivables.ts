import { parisToday } from '../../../lib/dates';
import { useTreasuryProjection } from '../api';
import { defaultProjectionPeriod, receivablesOf, type Receivables } from '../lib/receivables';

/**
 * Money to cash in of every open account (`receivablesOf`), read from the treasury projection as the treasury page
 * asks it when it opens (the same query).
 * @param {boolean} [enabled] Whether the projection is read (not where the figures are hidden). Optional. Default = true.
 * @returns {Receivables & { isPending: boolean, isError: boolean }} Amounts, whether they first load, whether they could not be loaded.
 */
export function useReceivables(enabled = true): Receivables & { isPending: boolean; isError: boolean } {
  const today = parisToday();
  const { from, until } = defaultProjectionPeriod(today);
  const { data, isPending, isError } = useTreasuryProjection({ today, from, until, accountId: null, perAccount: true }, enabled);
  return { ...receivablesOf(data?.items ?? []), isPending, isError: isError && !data };
}
