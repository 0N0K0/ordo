import { SettingsSection } from '../../../components/settings/SettingsSection';
import { unarchived } from '../../../lib/archive';
import { useTreasuryAccounts, useTreasuryMutations } from '../api';
import { accountWithRole } from '../lib/account-balances';
import { AccountSelectField } from './AccountSelectField';

/**
 * Account whose balance of the day the treasury badge of the menu shows, among the open accounts; empty: all of them
 * (« Tous les comptes »). Saved as soon as it is chosen.
 * @returns {JSX.Element | null} Section, none without open account.
 */
export function BadgeAccountSetting() {
  const { data: accounts } = useTreasuryAccounts();
  const { setBadgeAccount } = useTreasuryMutations();
  if (unarchived(accounts ?? []).length === 0) return null;
  return (
    <SettingsSection title="Badge du menu" description="Le solde du jour affiché à côté de « Trésorerie » dans le menu.">
      <AccountSelectField
        label="Compte du badge"
        placeholder="Tous les comptes"
        value={accountWithRole(accounts ?? [], 'navBadge')?.id ?? null}
        save={(accountId) => setBadgeAccount.mutateAsync(accountId)}
        done="Compte du badge enregistré."
      />
    </SettingsSection>
  );
}
