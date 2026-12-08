import { signedColor } from '../../../components/money/signed-text';
import { Text } from '@mantine/core';
import { useShownAccounts } from '../hooks/use-shown-accounts';
import { SettingsList } from '../../../components/settings/SettingsList';
import * as fmt from '../../../lib/format';
import { useTreasuryAccounts, useTreasuryMutations } from '../api';
import { useAccountItems } from '../hooks/use-settings-items';

/**
 * Bank accounts, in the treasury settings, as every settings list: name, color, image, opening balance and date,
 * archived (no longer counted); their balance today; the avatar of one without color in the color of its curve
 * (`accountColors`); reordered by drag and drop, deleted when without entries nor documents to be collected on it.
 * @returns {JSX.Element} Section.
 */
export function AccountsSettings() {
  const { data: accounts, isPending } = useTreasuryAccounts();
  const { deleteAccount } = useTreasuryMutations();
  const definition = useAccountItems();
  const { colors } = useShownAccounts();
  return (
    <SettingsList
      {...definition}
      title="Comptes"
      description="Vos comptes en banque, avec le solde du relevé à une date : les mouvements et le prévisionnel partent de là."
      noun="le compte"
      items={accounts ?? []}
      loading={isPending}
      remove={(id) => deleteAccount.mutateAsync(id)}
      undeletable={(account) => (account.entryCount > 0 ? 'A des mouvements : archivez-le' : account.collectionCount > 0 ? 'Des documents l’ont comme compte d’encaissement : archivez-le' : null)}
      // An account without color: the color of its curve and its balance on the treasury page.
      avatarColor={(account) => colors.get(account.id)}
      renderBadges={(account) => (
        <>
          <Text size="xs" c="dimmed">
            <Text span inherit fw={600} c={account.balance < 0 ? signedColor(account.balance) : undefined}>
              {fmt.money(account.balance)}
            </Text>{' '}
            aujourd’hui · {fmt.money(account.openingBalance)} au {fmt.day(account.openingDate)}
          </Text>
        </>
      )}
    />
  );
}
