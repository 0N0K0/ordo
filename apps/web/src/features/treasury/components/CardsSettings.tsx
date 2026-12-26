import { Text } from '@mantine/core';
import { SettingsList } from '../../../components/settings/SettingsList';
import { countOf } from '../../../lib/text';
import { useTreasuryAccounts, useTreasuryCards, useTreasuryMutations, useTreasurySettings } from '../api';
import { useCardItems } from '../hooks/use-settings-items';

/**
 * Deferred debit cards, in the treasury settings, as every settings list: name, color, image, the account it is
 * debited from, the payment method of its movements and its day of debit; archived (no longer offered to a new
 * movement, its debits still count); reordered by drag and drop, deleted when without movements.
 * @returns {JSX.Element} Section.
 */
export function CardsSettings() {
  const { data: cards, isPending } = useTreasuryCards();
  const { data: accounts } = useTreasuryAccounts();
  const { data: settings } = useTreasurySettings();
  const { deleteCard } = useTreasuryMutations();
  const definition = useCardItems();
  const accountLabels = new Map((accounts ?? []).map((account) => [account.id, account.label]));
  const methodLabels = new Map((settings?.treasuryPaymentMethods ?? []).map((method) => [method.id, method.label]));
  return (
    <SettingsList
      {...definition}
      title="Cartes à débit différé"
      description="Leurs mouvements ne comptent pas un à un dans le solde du compte : ils sont prélevés en une fois chaque mois (onglet « Cartes à débit différé »)."
      noun="la carte"
      feminine
      items={cards ?? []}
      loading={isPending}
      remove={(id) => deleteCard.mutateAsync(id)}
      undeletable={(card) => (card.entryCount > 0 ? `A ${countOf(card.entryCount, 'mouvement')} : archivez-la` : null)}
      renderBadges={(card) => (
        <Text size="xs" c="dimmed">
          {accountLabels.get(card.accountId) ?? ''} · {methodLabels.get(card.methodId) ?? ''} · le {card.debitDay}
        </Text>
      )}
    />
  );
}
