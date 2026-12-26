import { SegmentedControl, Select, SimpleGrid, Stack, Text } from '@mantine/core';
import { ArrowBendUpRightIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { debitMonthBefore } from '@ordo/shared';
import { FormActions } from '../../../components/dialogs/FormActions';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { notifySuccess } from '../../../components/feedback/notify';
import { DateField } from '../../../components/inputs/DateField';
import { LabelField } from '../../../components/inputs/LabelField';
import { itemSelectProps } from '../../../components/items/item-look';
import { signedText } from '../../../components/money/signed-text';
import { unarchived } from '../../../lib/archive';
import * as fmt from '../../../lib/format';
import { useTreasuryCards, useTreasuryMutations } from '../api';
import { useShownAccounts } from '../hooks/use-shown-accounts';
import { shownItems } from '../lib/account-balances';
import type { EntryValues } from '../lib/entry-values';
import { keptText, transferDefaults, transferredText, transferTargetKind, type TransferOrigin } from '../lib/line-transfers';
import type { LinkCandidate } from '../lib/lines';
import { CardDebitFields } from './CardDebitFields';
import { SplitTargetField } from './entry-links';
import { openTreasuryEntry } from './open-treasury-entry';

/** Where the lines go: a new entry, or the split of an entry chosen. */
type TransferMode = 'new' | 'existing';

interface LineTransferFormProps {
  /** Entry of the lines. */
  entry: TransferOrigin;
  /** Lines transferred, in the order of the split. */
  lines: readonly { id: string; label: string | null }[];
  /** Closes the panel; transferred: the lines left it. */
  onDone: (transferred: boolean) => void;
}

/**
 * « Transférer des lignes », in the side panel: to a « Nouveau mouvement » (label, account, day, and « Sur une
 * carte » with its month of debit, `CardDebitFields`: its account the card's; by default the account of the entry and
 * the day of the first line, `transferDefaults`; real or forecast as the entry, its amount the total of the lines) or
 * to a « Mouvement existant » (searched, of the kind that may take them: `transferTargetKind`). The lines keep all they
 * carry; the entry keeps its amount. Toast « « Glace » transférée dans « Glacier ». » with « Ouvrir » (the entry taking
 * them, in its panel).
 * @param {LineTransferFormProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function LineTransferForm({ entry, lines, onDone }: LineTransferFormProps) {
  const { transferLines, transferLinesToNewEntry } = useTreasuryMutations();
  const { accounts } = useShownAccounts();
  const { data: cards } = useTreasuryCards();
  const lineIds = lines.map((line) => line.id);
  const defaults = transferDefaults(entry, lineIds);
  const [mode, setMode] = useState<TransferMode>('new');
  const [label, setLabel] = useState('');
  const [values, setValues] = useState<Pick<EntryValues, 'accountId' | 'date' | 'cardId' | 'debitMonth'>>({ accountId: defaults.accountId, date: defaults.date, cardId: null, debitMonth: null });
  const [target, setTarget] = useState<LinkCandidate | null>(null);
  const open = shownItems(unarchived(accounts ?? [], values.accountId));
  const shownCards = unarchived(cards ?? []);
  const nil = defaults.amount === 0;
  const ready = mode === 'existing' ? target !== null : Boolean(label.trim() && values.accountId && values.date && (!values.cardId || (values.debitMonth && !debitMonthBefore(values.debitMonth, values.date))) && !nil);
  const pending = transferLines.isPending || transferLinesToNewEntry.isPending;

  /**
   * Once transferred: a toast with « Ouvrir » on the entry taking them, then the panel closed.
   * @returns {object} Callbacks of the mutation.
   */
  const callbacks = () =>
    formCallbacks(null, null, (taking: { id: string; label: string }) => {
      notifySuccess(transferredText(lines, taking.label), [{ label: 'Ouvrir', onClick: () => openTreasuryEntry(taking.id) }]);
      onDone(true);
    });

  /**
   * Sends the transfer.
   * @returns {void}
   */
  const submit = () => {
    if (!ready) return;
    if (mode === 'existing' && target) transferLines.mutate({ lineIds, targetId: target.id }, callbacks());
    else transferLinesToNewEntry.mutate({ lineIds, accountId: values.accountId, date: values.date, label: label.trim(), cardId: values.cardId, debitMonth: values.debitMonth }, callbacks());
  };

  return (
    <Stack gap="md">
      <Text size="sm">{keptText(lines, entry.label, defaults.amount)}</Text>
      <SegmentedControl
        aria-label="Vers"
        data={[
          { value: 'new', label: 'Nouveau mouvement' },
          { value: 'existing', label: 'Mouvement existant' },
        ]}
        value={mode}
        onChange={(value) => setMode(value as TransferMode)}
      />
      {mode === 'new' ? (
        <>
          <Text size="sm" c={nil ? 'var(--mantine-color-error)' : 'dimmed'}>
            {nil
              ? 'Ces lignes font 0 € : un mouvement ne peut pas être nul.'
              : `${entry.status === 'FORECAST' ? 'Une prévision' : 'Un mouvement réel'}, comme « ${entry.label} », de leur total : ${signedText(defaults.amount, fmt.money)}.`}
          </Text>
          <LabelField data-autofocus value={label} onChange={(event) => setLabel(event.currentTarget.value)} />
          <SimpleGrid cols={2} spacing="sm">
            <Select
              label="Compte"
              required
              {...itemSelectProps(open, values.accountId)}
              allowDeselect={false}
              value={values.accountId}
              readOnly={Boolean(values.cardId)}
              description={values.cardId ? 'Celui de la carte.' : undefined}
              onChange={(accountId) => accountId && setValues({ ...values, accountId })}
            />
            <DateField label="Date d’exécution" required value={values.date} onChange={(date) => setValues({ ...values, date: date ?? '' })} />
          </SimpleGrid>
          <CardDebitFields
            cards={shownCards}
            values={values}
            onCard={(change) => setValues({ ...values, cardId: change.cardId ?? null, debitMonth: change.debitMonth ?? null, accountId: change.accountId ?? values.accountId })}
            onDebitMonth={(debitMonth) => setValues({ ...values, debitMonth })}
          />
        </>
      ) : (
        <SplitTargetField label={transferTargetKind(entry) === 'actual' ? 'Mouvement réel' : 'Mouvement'} kind={transferTargetKind(entry)} value={target} onChange={setTarget} exclude={[entry.id]} />
      )}
      <FormActions submitLabel="Transférer" submitIcon={<ArrowBendUpRightIcon aria-hidden />} disabled={!ready} loading={pending} onSubmit={submit} onCancel={() => onDone(false)} />
    </Stack>
  );
}
