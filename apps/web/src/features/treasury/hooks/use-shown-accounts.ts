import { useMantineTheme } from '@mantine/core';
import { useTreasuryAccounts } from '../api';
import { accountColors, withAccountColors } from '../lib/account-balances';

/**
 * Treasury accounts as they are shown: each with the color it has everywhere (`shownColor`: its own, else the color of
 * its rank among the open accounts in the palette of the charts, as a CSS color: `accountColors`), for its avatar, its
 * balance, its curve (`shownItems` for the display bricks that read `color`); and the color of each.
 * @returns {{ accounts: (TreasuryAccount & { shownColor: string | null })[] | undefined, colors: Map<string, string>, isPending: boolean }} Accounts (undefined while they load), colors by id, loading.
 */
export function useShownAccounts() {
  const { data, isPending } = useTreasuryAccounts();
  const theme = useMantineTheme();
  // eslint-disable-next-line no-restricted-syntax -- useShownAccounts itself.
  const colors = accountColors(data ?? [], theme);
  return { accounts: data && withAccountColors(data, colors), colors, isPending };
}
