import { Group, Paper, Stack, Text } from '@mantine/core';
import { shoppingReturnSchema, SMALLEST_DECIMAL, type ShoppingReturnInput } from '@ordo/shared';
import { BankIcon, LinkBreakIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { IconAction } from '../../../components/actions/IconAction';
import { FormActions } from '../../../components/dialogs/FormActions';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { SaveStatus } from '../../../components/feedback/SaveStatus';
import { optionalNumberProps } from '../../../components/inputs/number-format';
import { QuantityInput } from '../../../components/inputs/QuantityInput';
import { SignedAmount } from '../../../components/money/SignedAmount';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import * as fmt from '../../../lib/format';
import type { ShoppingItem } from '../api';
import { useReceptionMutations } from '../api/orders';
import { EntryPicker } from '../../treasury/components/EntryPicker';

/** Values of the form of a return. */
type ReturnValues = ShoppingReturnInput & Record<string, unknown>;

/** Treasury entry of a refund, as it is shown. */
type Refund = { label: string; date: string; amount: number };

/**
 * Return of an item bought to the store: how much is sent back (empty: all of it; what its purchase put in the stock
 * leaves it) and the treasury entry of its refund, searched and chosen, or detached. A new return is a form with
 * « Renvoyer »; an existing one saves each field as soon as it changes, that field only (its quantity on leaving it,
 * its refund once chosen or detached: `useFieldSave`).
 * @param {{ item: ShoppingItem, onDone: () => void }} props Item bought, and what follows.
 * @returns {JSX.Element} Form.
 */
export function ReturnForm({ item, onDone }: { item: ShoppingItem; onDone: () => void }) {
  const { setReturn } = useReceptionMutations();
  const returned = Boolean(item.returnedAt);
  const [refund, setRefund] = useState<Refund | null>(item.refundEntry ?? null);
  const base = useAppForm<ReturnValues>({
    initialValues: { quantity: returned ? (item.returnedQuantity ?? null) : (item.quantity ?? null), refundEntryId: item.refundEntryId ?? null },
    schema: shoppingReturnSchema,
  });
  const { form, saving } = useFieldSave(base, {
    save: returned ? (changes) => setReturn.mutateAsync({ id: item.id, input: changes }) : null,
    schema: shoppingReturnSchema,
    onBlur: ['quantity'],
  });
  const values = form.getValues();
  /**
   * Links the refund (or none): kept in the form, saved at once for a return already made.
   * @param {(Refund & { id: string }) | null} entry Entry chosen, or none.
   * @returns {void}
   */
  const chooseRefund = (entry: (Refund & { id: string }) | null) => {
    setRefund(entry);
    form.setFieldValue('refundEntryId', entry?.id ?? null);
  };
  // A new return only: an existing one is saved field by field.
  const handleSubmit = form.onSubmit((input) => setReturn.mutate({ id: item.id, input }, formCallbacks(form, 'Retour enregistré : il ressort du stock.', onDone)));
  return (
    <form onSubmit={handleSubmit} noValidate>
      <Stack gap="md">
        {returned && <SaveStatus saving={saving} />}
        <Text size="sm" c="dimmed">
          Ce qui est renvoyé ressort du stock (ce que son achat y avait mis). Il n’est pas remis à acheter : pour le racheter, ajoutez-le de nouveau à une liste.
        </Text>
        <QuantityInput
          label="Quantité renvoyée"
          description={item.quantity === null ? 'Vide : tout.' : `Achetée : ${fmt.quantity({ quantity: item.quantity, unit: item.unit })} ; vide : tout.`}
          unit={item.unit}
          min={SMALLEST_DECIMAL}
          allowNegative={false}
          {...optionalNumberProps(form, 'quantity')}
        />
        {values.refundEntryId && refund ? (
          <Paper withBorder radius="sm" p="xs">
            <Group justify="space-between" wrap="nowrap">
              <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
                <BankIcon aria-hidden />
                <Stack gap={0} style={{ minWidth: 0 }}>
                  <Text size="sm" truncate>
                    Remboursement : {refund.label}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {fmt.day(refund.date)}
                  </Text>
                </Stack>
              </Group>
              <Group gap="xs" wrap="nowrap">
                <SignedAmount value={refund.amount} />
                <IconAction label="Détacher le remboursement" onClick={() => chooseRefund(null)}>
                  <LinkBreakIcon aria-hidden />
                </IconAction>
              </Group>
            </Group>
          </Paper>
        ) : (
          <EntryPicker label="Remboursement (facultatif)" intro="Le mouvement de trésorerie qui rembourse ce retour : il est lié au retour, sa répartition ne change pas." onPick={chooseRefund} />
        )}
        {!returned && <FormActions onCancel={onDone} submitLabel="Renvoyer" loading={setReturn.isPending} />}
      </Stack>
    </form>
  );
}
