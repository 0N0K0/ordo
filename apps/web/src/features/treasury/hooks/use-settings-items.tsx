import { Checkbox, Group, SimpleGrid, Text, Textarea } from '@mantine/core';
import { DateField } from '../../../components/inputs/DateField';
import { treasuryAccountSchema, treasuryCategorySchema, treasuryCounterpartySchema, treasuryPaymentMethodSchema, type TreasuryDirection, MONEY_DECIMALS } from '@ordo/shared';
import { AmountInput } from '../../../components/inputs/AmountInput';
import { itemMutations, treeItemInput, type TreeItemValues } from '../../../components/settings/settings-api';
import type { SettingsItemKind } from '../../../components/settings/SettingsItemForm';
import { parisToday } from '../../../lib/dates';
import { itemCreator } from '../../../components/settings/create-settings-item';
import { unarchived } from '../../../lib/archive';
import { useTreasuryMutations, type TreasuryAccount, type TreasuryCategory, type TreasuryCounterpartyItem, type TreasuryPaymentMethod } from '../api';
import { z } from 'zod';
import { accountingQueryKey } from '../../../api/query-keys';

/** Fields of an account of its own: its opening balance and date. */
type AccountExtra = { openingBalance: number; openingDate: string };
/** Fields of a payment method of its own: the directions it serves. */
type MethodExtra = { incoming: boolean; outgoing: boolean };
/** Form of a counterparty: its name in the label field of the settings form. */
const COUNTERPARTY_FORM_SCHEMA = z.object({ label: treasuryCounterpartySchema.shape.name, note: treasuryCounterpartySchema.shape.note });
/** Fields of a counterparty of its own: its note. */
type CounterpartyExtra = { note: string };

/**
 * Bank accounts, for their settings list and their form (a first account from the treasury page): label, color,
 * image, opening balance and date (archived by its row action).
 * @returns {SettingsItemKind<TreasuryAccount, AccountExtra>} List and form.
 */
export function useAccountItems(): SettingsItemKind<TreasuryAccount, AccountExtra> {
  const { createAccount, updateAccount } = useTreasuryMutations();
  /**
   * Input of an account from the form values.
   * @param {AccountExtra & { label: string }} values Values.
   * @returns {object} Input.
   */
  const input = (values: AccountExtra & { label: string }) => ({ label: values.label, openingBalance: values.openingBalance, openingDate: values.openingDate });
  return {
    kind: 'TREASURY_ACCOUNT',
    shownIn: [accountingQueryKey],
    colorRequired: false,
    labelPlaceholder: 'Compte courant, livret…',
    schema: treasuryAccountSchema,
    extra: {
      initial: (account) => ({
        openingBalance: account?.openingBalance ?? 0,
        openingDate: account ? account.openingDate : parisToday(),
      }),
      onBlur: ['openingBalance'],
      render: (form) => (
        <>
          <SimpleGrid cols={2} spacing="sm">
            <AmountInput label="Solde d’ouverture" decimals={MONEY_DECIMALS} {...form.getInputProps('openingBalance')} />
            <DateField label="Au" required {...form.getInputProps('openingDate')} />
          </SimpleGrid>
          <Text size="xs" c="dimmed">
            Le solde du relevé à cette date : seuls les mouvements suivants sont comptés.
          </Text>
        </>
      ),
    },
    ...itemMutations({ create: createAccount, update: updateAccount }, input),
  };
}

/**
 * Categories (one tree, for money in and out alike), for their settings list and their form (a quick creation from an
 * entry, a line or a budget): label, color, image and parent.
 * @returns {SettingsItemKind<TreasuryCategory>} List and form.
 */
export function useCategoryItems(): SettingsItemKind<TreasuryCategory> {
  const { createCategory, updateCategory } = useTreasuryMutations();
  return {
    kind: 'TREASURY_CATEGORY',
    shownIn: [accountingQueryKey],
    schema: treasuryCategorySchema,
    ...itemMutations({ create: createCategory, update: updateCategory }, (values: TreeItemValues) => treeItemInput(values)),
  };
}

/**
 * Payment methods, for their settings list and their form (a quick creation from an entry): label, color, image and
 * the directions each one serves.
 * @returns {SettingsItemKind<TreasuryPaymentMethod, MethodExtra>} List and form.
 */
export function useMethodItems(): SettingsItemKind<TreasuryPaymentMethod, MethodExtra> {
  const { createMethod, updateMethod } = useTreasuryMutations();
  /**
   * Input of a method from the form values.
   * @param {MethodExtra & { label: string }} values Values.
   * @returns {object} Input.
   */
  const input = (values: MethodExtra & { label: string }) => ({ label: values.label, incoming: values.incoming, outgoing: values.outgoing });
  return {
    kind: 'TREASURY_PAYMENT_METHOD',
    shownIn: [accountingQueryKey],
    colorRequired: false,
    labelPlaceholder: 'Virement, carte, chèque…',
    schema: treasuryPaymentMethodSchema,
    extra: {
      initial: (method) => ({ incoming: method?.incoming ?? true, outgoing: method?.outgoing ?? true }),
      render: (form) => (
        <Group gap="lg">
          <Checkbox label="Pour les entrées" {...form.getInputProps('incoming', { type: 'checkbox' })} />
          <Checkbox label="Pour les sorties" {...form.getInputProps('outgoing', { type: 'checkbox' })} />
        </Group>
      ),
    },
    ...itemMutations({ create: createMethod, update: updateMethod }, input),
  };
}

/**
 * Counterparties that are not clients, for their settings list and their form (a quick creation from an entry):
 * name, color, image and note (archived by its row action).
 * @returns {SettingsItemKind<TreasuryCounterpartyItem, CounterpartyExtra>} List and form.
 */
export function useCounterpartyItems(): SettingsItemKind<TreasuryCounterpartyItem, CounterpartyExtra> {
  const { createCounterparty, updateCounterparty } = useTreasuryMutations();
  /**
   * Input of a counterparty from the form values.
   * @param {CounterpartyExtra & { label: string }} values Values (the label typed is its name).
   * @returns {object} Input.
   */
  const input = (values: CounterpartyExtra & { label: string }) => ({ name: values.label, note: values.note || null });
  return {
    kind: 'TREASURY_COUNTERPARTY',
    shownIn: [accountingQueryKey],
    colorRequired: false,
    labelPlaceholder: 'Fournisseur, administration, banque…',
    labelField: 'Nom',
    schema: COUNTERPARTY_FORM_SCHEMA,
    extra: {
      initial: (counterparty) => ({ note: counterparty?.note ?? '' }),
      onBlur: ['note'],
      render: (form) => <Textarea label="Description" autosize minRows={2} {...form.getInputProps('note')} />,
    },
    ...itemMutations({ create: createCounterparty, update: updateCounterparty }, input),
  };
}

/** Creator of an item from a select (`onCreate` of `CreatableSelect`): its settings form, then the id created. */
type Creator = (label: string) => Promise<string | null>;

/**
 * Creator of a category from a select: its settings form, its parent among the categories not archived.
 * @param {readonly TreasuryCategory[]} categories Every category.
 * @returns {Creator} Creator.
 */
export function useCategoryCreator(categories: readonly TreasuryCategory[]): Creator {
  return itemCreator('Nouvelle catégorie', useCategoryItems(), { tree: unarchived(categories) });
}

/**
 * Creators of a payment method (serving the direction of the entry) and of a counterparty, from a select.
 * @param {TreasuryDirection} direction Direction of the entry.
 * @returns {{ method: Creator, counterparty: Creator }} Creators.
 */
export function useEntryCreators(direction: TreasuryDirection): { method: Creator; counterparty: Creator } {
  const methods = useMethodItems();
  return {
    method: itemCreator('Nouveau moyen de paiement', methods, { initial: { incoming: direction !== 'OUT', outgoing: direction !== 'IN' } }),
    counterparty: useCounterpartyCreator(),
  };
}

/**
 * Creator of a counterparty from a select (of an entry, or of a line of a split): its settings form.
 * @returns {Creator} Creator.
 */
export function useCounterpartyCreator(): Creator {
  return itemCreator('Nouveau tiers', useCounterpartyItems());
}
