import { Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useState, type ReactNode } from 'react';
import { FormActions } from '../../../components/dialogs/FormActions';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ListSkeleton } from '../../../components/feedback/Skeletons';
import { SignedAmount } from '../../../components/money/SignedAmount';
import * as fmt from '../../../lib/format';
import { withoutDrafts } from '../../../lib/drafts';
import { useTreasuryEntrySearch } from '../api';
import classes from './EntryPicker.module.css';

interface EntryPickerProps {
  /** What choosing an entry does (the split added to it, the refund linked). */
  intro: ReactNode;
  /** Label of the search field. Optional. Default = « Mouvement ou prévision ». */
  label?: string;
  /** Chooses an entry (its id, label, day and amount). */
  onPick: (entry: { id: string; label: string; date: string; amount: number }) => void;
  /** Closes the panel it is alone in (« Annuler »). Optional. Default = none: the picker is part of a form. */
  onCancel?: () => void;
  /** The forecasts that are drafts left out (an entry paying a purchase: a draft pays nothing). Optional. Default = false. */
  noDrafts?: boolean;
}

/**
 * Treasury entry (actual or forecast) searched by its label and chosen in a click: the entry paying an order, the
 * refund of an item sent back; the drafts left out when they cannot be chosen (`noDrafts`).
 * @param {EntryPickerProps} props Component props.
 * @returns {JSX.Element} Picker.
 */
export function EntryPicker({ intro, label = 'Mouvement ou prévision', onPick, onCancel, noDrafts = false }: EntryPickerProps) {
  const [text, setText] = useState('');
  const [debounced] = useDebouncedValue(text, 250);
  const { data: found, isFetching } = useTreasuryEntrySearch(debounced);
  const entries = found && noDrafts ? withoutDrafts(found) : found;
  return (
    <Stack gap="md">
      <Text size="sm">{intro}</Text>
      <TextInput
        label={label}
        placeholder="Rechercher par libellé (2 caractères au moins)"
        data-autofocus
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        // A search, never a submit of the form it is in (a return).
        onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
      />
      <Stack gap={4}>
        {isFetching && <ListSkeleton items={2} lines={2} />}
        {!isFetching && debounced.trim().length >= 2 && !entries?.length && <EmptyState compact message="Aucun mouvement trouvé." />}
        {entries?.map((entry) => (
          <UnstyledButton key={entry.id} className={classes.row} onClick={() => onPick(entry)}>
            <Stack gap={0} style={{ flex: 1 }}>
              <Text size="sm">{entry.label}</Text>
              <Text size="xs" c="dimmed">
                {fmt.day(entry.date)} · {entry.accountLabel}
                {entry.status === 'FORECAST' ? ' · prévision' : ''}
              </Text>
            </Stack>
            <SignedAmount value={entry.amount} />
          </UnstyledButton>
        ))}
      </Stack>
      {onCancel && <FormActions onCancel={onCancel} submitLabel={null} />}
    </Stack>
  );
}
