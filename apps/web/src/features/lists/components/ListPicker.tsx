import { itemSelectProps } from '../../../components/items/item-look';
import { Group, Select, Stack, Text } from '@mantine/core';
import { newListMultiplierSchema } from '@ordo/shared';
import { LabeledField } from '../../../components/inputs/LabeledField';
import { useState, type ReactNode } from 'react';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { useLists, type List } from '../api';
import { FormActions } from '../../../components/dialogs/FormActions';
import { MultiplierInput } from './MultiplierInput';
import { RemoveButton } from '../../../components/actions/RemoveButton';
import { unarchived } from '../../../lib/archive';
import { withoutDrafts } from '../../../lib/drafts';
import { useAsyncAction } from '../../../hooks/use-async-action';
import { removalFrom, type ListRemoval } from '../lib/list-removal';

interface ListPickerProps<T> {
  /** Adds a list, times a multiplier (resolves once done). */
  onAdd: (listId: string, multiplier: number) => Promise<T>;
  /** Toast once added, made from what adding gave. Optional. Default = « Liste ajoutée. ». */
  added?: (result: T) => string;
  /** Lists already in the list, that can be taken out (their share of the items). Optional. */
  present?: { listId: string; label: string }[];
  onRemove?: (listId: string) => Promise<unknown>;
  /** What a list present is taken out of, and what taking it out does, told in its confirmation. Optional. Default = from a shopping list. */
  from?: ListRemoval;
  onDone: () => void;
  /** Lists offered besides being neither archived nor drafts (a list put in a list: none that would close a loop). Optional. Default = all. */
  offered?: (list: List) => boolean;
  /** What adding it does. Optional. Default = its items summed with those of a list. */
  description?: string;
  /** Said after what adding it does (what the stock changes to it). Optional. */
  note?: string;
  /** A list made for some portions asked for some (« pour 6 portions »); else its multiplier as is. Optional. Default = true. */
  withPortions?: boolean;
  /** The list added, fixed (from its page): no choice of a list, only its multiplier. Optional. Default = chosen. */
  list?: Pick<List, 'id' | 'portions'>;
  /** Fields above the choice, where it goes (the shopping list it is added to). Optional. */
  before?: ReactNode;
  /** Whether those fields are filled: « Ajouter » waits for them. Optional. Default = true. */
  ready?: boolean;
}

/** Toast once a list is added. */
const LIST_ADDED = 'Liste ajoutée.';

/** What adding a list to a list does, said above its fields. */
const LIST_DESCRIPTION = 'Ses éléments s’ajoutent à ceux déjà présents : un même produit (ou un même libellé dans la même unité) n’y figure qu’une fois, quantités additionnées et listes indiquées.';

/**
 * List added to a list (shopping list or checklist), times a multiplier (or for some portions when it has some): its
 * items (those of the lists it contains too) summed with those of the list of the same product (or same label and
 * unit); the lists of the list taken out of it. The archived lists and the drafts are not offered; a list put in a list takes
 * the same form (its own text, the lists that would close a loop left out, its multiplier as is); a list given (from
 * its page) is not chosen, the fields `before` say where it goes.
 * @param {ListPickerProps<T>} props Component props.
 * @returns {JSX.Element} Form.
 */
export function ListPicker<T>({ onAdd, added = () => LIST_ADDED, present = [], onRemove, from = removalFrom('la liste d’achats'), onDone, offered = () => true, description = LIST_DESCRIPTION, note, withPortions = true, list: fixed, before, ready = true }: ListPickerProps<T>) {
  // An archived list, or a draft, does not fill lists.
  const { data: all } = useLists();
  const lists = all && withoutDrafts(unarchived(all)).filter(offered);
  const [chosen, setListId] = useState<string | null>(null);
  const listId = fixed?.id ?? chosen;
  const list = fixed ?? lists?.find((other) => other.id === listId);
  const [multiplier, setMultiplier] = useState<number>(1);
  const { run: add, loading: pending } = useAsyncAction(async () => (listId ? added(await onAdd(listId, multiplier)) : null), { success: (message) => message ?? LIST_ADDED, onDone });
  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed">
        {note ? `${description} ${note}` : description}
      </Text>
      {before}
      <Group gap="sm" align="flex-end" wrap="nowrap">
        {!fixed && (
        <Select
          label="Liste"
          placeholder={lists?.length ? 'Choisir une liste' : 'Aucune liste'}
          searchable
          {...itemSelectProps(lists ?? [], listId)}
          value={listId}
          onChange={setListId}
          style={{ flex: 1 }}
          data-autofocus
        />
        )}
        <MultiplierInput label="Fois" w={withPortions && list?.portions ? 160 : 100} step={1} portions={withPortions ? list?.portions : null} value={multiplier} onChange={(value) => typeof value === 'number' && newListMultiplierSchema.safeParse(value).success && setMultiplier(value)} />
      </Group>
      {present.length > 0 && onRemove && (
        <LabeledField label="Listes déjà ajoutées">
          {present.map((list) => (
            <Group key={list.listId} gap="xs" justify="space-between" wrap="nowrap">
              <Text size="sm">{list.label}</Text>
              <RemoveButton
                label="Retirer"
                aria-label={`Retirer « ${list.label} » de ${from.the}`}
                onClick={() =>
                  confirmDestructive({
                    title: 'Retirer la liste',
                    risks: from.risk(list.label),
                    run: () => onRemove(list.listId),
                    done: 'Liste retirée.',
                  })
                }
              />
            </Group>
          ))}
        </LabeledField>
      )}
      <FormActions onCancel={onDone} submitLabel="Ajouter" disabled={!listId || !ready} loading={pending} onSubmit={() => void add()} />
    </Stack>
  );
}
