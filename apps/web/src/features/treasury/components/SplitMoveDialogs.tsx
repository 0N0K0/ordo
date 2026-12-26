import { Checkbox, Group, List, SegmentedControl, Select, SimpleGrid, Stack, Text } from '@mantine/core';
import { directionOf, splitTargetKind, MONEY_DECIMALS } from '@ordo/shared';
import { ArrowsInIcon, ArrowsMergeIcon } from '@phosphor-icons/react';
import { useState, type JSX, type ReactNode } from 'react';
import { FormActions } from '../../../components/dialogs/FormActions';
import { DestructiveActions, DestructiveRisks } from '../../../components/dialogs/DestructiveActions';
import { AmountInput } from '../../../components/inputs/AmountInput';
import { DateField } from '../../../components/inputs/DateField';
import { LabelField } from '../../../components/inputs/LabelField';
import { countOf } from '../../../lib/text';
import { itemSelectProps } from '../../../components/items/item-look';
import { unarchived } from '../../../lib/archive';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useTreasuryMutations, type TreasuryAccount } from '../api';
import { DIRECTION_OPTIONS } from '../lib/direction';
import type { LinkCandidate } from '../lib/lines';
import { copyOnly, groupDefaults, groupedText, groupOnCard, lostOnMove, movedIntoText, type MovedEntry } from '../lib/split-moves';
import { SplitTargetField } from './entry-links';

/**
 * What entries put into a split lose, when they lose something: their payment method and client, entry by entry.
 * @param {{ entries: readonly MovedEntry[] }} props Component props.
 * @returns {JSX.Element | null} List.
 */
function LostOnMove({ entries }: { entries: readonly MovedEntry[] }) {
  const lost = lostOnMove(entries);
  if (!lost.length) return null;
  return (
    <Stack gap={4}>
      <Text size="sm">Perdus (une ligne n’en a pas) :</Text>
      <List size="sm">
        {lost.map((sentence) => (
          <List.Item key={sentence}>{sentence}</List.Item>
        ))}
      </List>
    </Stack>
  );
}

/**
 * What happens to entries put into a split, the same for « Mettre dans une répartition » and « Grouper »: moved, they
 * become lines and are deleted (destructive: its risks, then what they lose); copied, they stay as they are.
 * @param {{ entries: readonly MovedEntry[], into: ReactNode, kept: boolean }} props Component props: the entries, the entry taking them in words, kept (copied).
 * @returns {JSX.Element} Text.
 */
function MoveOutcome({ entries, into, kept }: { entries: readonly MovedEntry[]; into: ReactNode; kept: boolean }) {
  const one = entries.length === 1;
  const subject = one ? `« ${entries[0].label} »` : `Les ${countOf(entries.length, 'mouvement')}`;
  if (kept) {
    return (
      <Text size="sm">
        {subject} {one ? 'est copié' : 'sont copiés'} en lignes de la répartition {into} et {one ? 'reste' : 'restent'} tel{one ? '' : 's'} quel{one ? '' : 's'} : libellé, montant, date,
        catégories, contexte, projet, tiers, lien et pièces justificatives copiés ; ni liens, ni documents réglés, ni description, ni commentaires.
      </Text>
    );
  }
  return (
    <>
      <DestructiveRisks>
        {subject} {one ? 'devient' : 'deviennent'} des lignes de la répartition {into}, puis {one ? 'est supprimé' : 'sont supprimés'} : {one ? 'ses' : 'leurs'} documents réglés, description,
        commentaires, listes et commandes de l’économat vont à ce mouvement.
      </DestructiveRisks>
      <LostOnMove entries={entries} />
    </>
  );
}

/**
 * « Garder les mouvements (copier) », unchecked by default; checked and fixed when the entries can only be copied
 * (`copyOnly`: archived ones, repeated forecasts).
 * @param {readonly MovedEntry[]} entries Entries.
 * @param {() => void} [onToggle] What follows a change (the entry chosen to take them cleared: moved actual entries take an actual one only, `splitTargetKind`). Optional.
 * @returns {[boolean, JSX.Element]} Copied, and its checkbox.
 */
function useCopyChoice(entries: readonly MovedEntry[], onToggle?: () => void): [boolean, JSX.Element] {
  const only = copyOnly(entries);
  const [chosen, setChosen] = useState(false);
  const copy = only || chosen;
  return [
    copy,
    <Checkbox
      key="copy"
      label="Garder les mouvements (copier)"
      description={only ? 'Des mouvements archivés ou des prévisions répétées ne peuvent qu’être copiés.' : undefined}
      checked={copy}
      disabled={only}
      onChange={(event) => {
        setChosen(event.currentTarget.checked);
        onToggle?.();
      }}
    />,
  ];
}

/**
 * Buttons of a dialog putting entries into a split: copied, a usual form (« Annuler », then the action); moved, a
 * destructive one (the action in red, then « Annuler »).
 * @param {{ kept: boolean, label: string, icon: ReactNode, disabled: boolean, loading: boolean, onConfirm: () => void, onCancel: () => void }} props Component props: kept, the entries are copied.
 * @returns {JSX.Element} Buttons.
 */
function MoveActions({ kept, label, icon, disabled, loading, onConfirm, onCancel }: { kept: boolean; label: string; icon: ReactNode; disabled: boolean; loading: boolean; onConfirm: () => void; onCancel: () => void }) {
  if (kept) return <FormActions submitLabel={label} submitIcon={icon} disabled={disabled} loading={loading} onSubmit={onConfirm} onCancel={onCancel} />;
  return <DestructiveActions confirmLabel={label} confirmIcon={icon} disabled={disabled} loading={loading} onConfirm={onConfirm} onCancel={onCancel} />;
}

interface MoveIntoSplitDialogProps {
  /** Entries put into the split. */
  entries: readonly MovedEntry[];
  /** Closes it; success: they were moved. */
  onDone: (success: boolean) => void;
}

/**
 * « Mettre dans une répartition… »: the entry taking the entries chosen by a search (an actual one; copied, or all
 * forecasts, a forecast not repeated too: `splitTargetKind`), what they become (and lose, moved), « Garder les
 * mouvements (copier) », then the confirmation (it deletes them, unless copied). Toast « « Livre » mis dans la répartition de « Carte ». » (copied: « copié »).
 * @param {MoveIntoSplitDialogProps} props Component props.
 * @returns {JSX.Element} Dialog content.
 */
export function MoveIntoSplitDialog({ entries, onDone }: MoveIntoSplitDialogProps) {
  const { moveIntoSplit } = useTreasuryMutations();
  const [target, setTarget] = useState<LinkCandidate | null>(null);
  // A forecast may take actual entries copied only: the entry chosen is chosen again.
  const [copy, copyChoice] = useCopyChoice(entries, () => setTarget(null));
  const kind = splitTargetKind(entries, copy);
  return (
    <Stack gap="md">
      <MoveOutcome entries={entries} into="du mouvement choisi" kept={copy} />
      {copyChoice}
      <SplitTargetField
        label={kind === 'actual' ? 'Mouvement réel' : 'Mouvement'}
        kind={kind}
        value={target}
        onChange={setTarget}
        exclude={entries.map((entry) => entry.id)}
      />
      <MoveActions
        kept={copy}
        label={copy ? 'Copier dans la répartition' : 'Mettre dans la répartition'}
        icon={<ArrowsInIcon aria-hidden />}
        disabled={!target}
        loading={moveIntoSplit.isPending}
        onCancel={() => onDone(false)}
        onConfirm={() =>
          target &&
          moveIntoSplit.mutate(
            { entryIds: entries.map((entry) => entry.id), targetId: target.id, copy },
            formCallbacks(null, movedIntoText(entries, target.entryLabel, copy), () => onDone(true)),
          )
        }
      />
    </Stack>
  );
}

interface GroupEntriesDialogProps {
  /** Entries grouped (two at least). */
  entries: readonly MovedEntry[];
  /** Accounts (those not archived offered). */
  accounts: readonly TreasuryAccount[];
  /** Closes it; given the new entry once grouped. */
  onDone: (created: { id: string } | null) => void;
}

/**
 * « Grouper »: the new entry the entries become lines of (label, account, day, direction and amount: by default their
 * common account, latest day and the sum of their amounts; entries all on the same card, the account of the card, read
 * only: the new entry stays on the card and its month of debit), what they become (and lose, moved), « Garder les
 * mouvements (copier) », then the confirmation (it deletes them, unless copied). Toast « 3 mouvements groupés dans
 * « Carte ». » (copied: « copiés »).
 * @param {GroupEntriesDialogProps} props Component props.
 * @returns {JSX.Element} Dialog content.
 */
export function GroupEntriesDialog({ entries, accounts, onDone }: GroupEntriesDialogProps) {
  const { group } = useTreasuryMutations();
  const defaults = groupDefaults(entries);
  const open = unarchived(accounts, defaults.accountId);
  const [label, setLabel] = useState('');
  const [accountId, setAccountId] = useState<string | null>(defaults.accountId);
  const [date, setDate] = useState<string | null>(defaults.date);
  const [direction, setDirection] = useState<string>(directionOf(defaults.amount));
  const [amount, setAmount] = useState(Math.abs(defaults.amount));
  const ready = label.trim() && accountId && date && amount > 0;
  const [copy, copyChoice] = useCopyChoice(entries);
  // All on the same card (and month, repeated forecasts apart): the new entry stays on it, on its account.
  const onCard = groupOnCard(entries);
  return (
    <Stack gap="md">
      <MoveOutcome entries={entries} into="d’un nouveau mouvement" kept={copy} />
      {copyChoice}
      <LabelField data-autofocus value={label} onChange={(event) => setLabel(event.currentTarget.value)} />
      <SimpleGrid cols={2} spacing="sm">
        <Select
          label="Compte"
          required
          {...itemSelectProps(open, accountId)}
          allowDeselect={false}
          value={accountId}
          readOnly={onCard}
          description={onCard ? 'Celui de la carte : le mouvement reste sur la carte et son mois de prélèvement.' : undefined}
          onChange={setAccountId}
        />
        <DateField label="Date d’exécution" required value={date} onChange={setDate} />
      </SimpleGrid>
      <Group gap="sm" align="flex-end" wrap="nowrap">
        <SegmentedControl aria-label="Sens" data={DIRECTION_OPTIONS} value={direction} onChange={setDirection} />
        <AmountInput label="Montant" decimals={MONEY_DECIMALS} required min={0} style={{ flex: 1 }} value={amount} onChange={(value) => setAmount(typeof value === 'number' ? value : 0)} />
      </Group>
      <MoveActions
        kept={copy}
        label="Grouper"
        icon={<ArrowsMergeIcon aria-hidden />}
        disabled={!ready}
        loading={group.isPending}
        onCancel={() => onDone(null)}
        onConfirm={() =>
          ready &&
          group.mutate(
            { entryIds: entries.map((entry) => entry.id), accountId: accountId!, date: date!, label: label.trim(), amount: direction === 'IN' ? amount : -amount, copy },
            formCallbacks(null, groupedText(entries.length, label.trim(), copy), (created) => onDone(created)),
          )
        }
      />
    </Stack>
  );
}
