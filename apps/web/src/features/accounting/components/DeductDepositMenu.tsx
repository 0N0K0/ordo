import { ActionsMenu } from '../../../components/actions/ActionsMenu';
import { type AccountingLineInput, lineGross, toCents, sumOf, fromCents, joinedKey } from '@ordo/shared';
import { MinusCircleIcon } from '@phosphor-icons/react';
import { useDeductibleDeposits } from '../api/documents';
import * as fmt from '../../../lib/format';
import { ActionButton } from '../../../components/actions/ActionButton';

interface DeductDepositMenuProps {
  clientId: string | null;
  documentId: string | null;
  lines: AccountingLineInput[];
  currency: string;
  vatApplicable: boolean;
  onAdd: (lines: AccountingLineInput[]) => void;
}

/**
 * Deducts a previous deposit invoice of the client from an invoice: its amounts excluding VAT left to deduct, one
 * deduction line per VAT rate linked to it ("Acompte F2600012 du 05/10/2026"). Deposits already deducted in full,
 * here or elsewhere, are not offered.
 * @param {DeductDepositMenuProps} props Component props.
 * @returns {JSX.Element | null} Button and its menu, nothing without deposits to deduct.
 */
export function DeductDepositMenu({ clientId, documentId, lines, currency, vatApplicable, onAdd }: DeductDepositMenuProps) {
  const { data: deposits } = useDeductibleDeposits(clientId, documentId);
  // What the lines being edited already deduct (not saved yet), per deposit and rate.
  const deducted = new Map<string, number>();
  for (const line of lines) {
    if (line.kind !== 'DEDUCTION' || !line.deductedDocumentId) continue;
    const key = joinedKey(line.deductedDocumentId, line.vatRate);
    deducted.set(key, (deducted.get(key) ?? 0) + lineGross(line.quantity, line.unitPrice));
  }
  const offered = (deposits ?? []).flatMap((deposit) => {
    const remaining = deposit.remaining.map((item) => ({ rate: item.rate, cents: toCents(item.amount) - (deducted.get(joinedKey(deposit.id, item.rate)) ?? 0) })).filter((item) => item.cents > 0);
    return remaining.length ? [{ ...deposit, remaining }] : [];
  });
  if (!offered.length) return null;
  return (
    <ActionsMenu
      about="l’acompte"
      position="bottom-start"
      target={
        <ActionButton priority="secondary" size="xs" icon={<MinusCircleIcon aria-hidden />}>
          Déduire un acompte
        </ActionButton>
      }
      items={[
        { section: 'Factures d’acompte du client' },
        ...offered.map((deposit) => {
          const date = fmt.day(deposit.issueDate);
          const left = sumOf(deposit.remaining, (item) => item.cents);
          return {
            label: `${deposit.number} du ${date}`,
            description: `Reste à déduire ${fmt.moneyCents(left, currency)} HT sur ${fmt.money(deposit.totalGross, currency)} TTC`,
            onClick: () =>
              onAdd(
                deposit.remaining.map((item) => ({
                  kind: 'DEDUCTION' as const,
                  label: `Acompte ${deposit.number} du ${date}`,
                  description: deposit.remaining.length > 1 ? `Part soumise à la TVA à ${fmt.percent(item.rate)}` : null,
                  quantity: 1,
                  unit: 'FLAT' as const,
                  unitPrice: fromCents(item.cents),
                  vatRate: vatApplicable ? item.rate : 0,
                  discountType: null,
                  discountValue: null,
                  deductedDocumentId: deposit.id,
                })),
              ),
          };
        }),
      ]}
    />
  );
}
