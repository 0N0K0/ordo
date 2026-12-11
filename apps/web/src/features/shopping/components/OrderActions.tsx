import { Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { BankIcon, PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { ActionsMenu, type RowMenuEntry } from '../../../components/actions/ActionsMenu';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { FormActions } from '../../../components/dialogs/FormActions';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { toastCallbacks } from '../../../components/feedback/notify';
import { ListSkeleton } from '../../../components/feedback/Skeletons';
import { SignedAmount } from '../../../components/money/SignedAmount';
import { openFormPanel } from '../../../components/panels/panels';
import * as fmt from '../../../lib/format';
import { countWith } from '../../../lib/text';
import { useTreasuryEntrySearch } from '../../treasury/api';
import type { ShoppingOrder } from '../api';
import { useOrderMutations } from '../api/orders';
import { shoppingKey } from '../api';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { OrderForm } from './OrderForm';
import classes from './Shopping.module.css';

/**
 * Treasury entry paying an order: searched by its label; attaching adds its split by person.
 * @param {{ order: ShoppingOrder, onDone: () => void }} props Component props.
 * @returns {JSX.Element} Picker.
 */
function EntryPicker({ order, onDone }: { order: ShoppingOrder; onDone: () => void }) {
  const [text, setText] = useState('');
  const [debounced] = useDebouncedValue(text, 250);
  const { data: entries, isFetching } = useTreasuryEntrySearch(debounced);
  const { attachEntry } = useOrderMutations();
  return (
    <Stack gap="md">
      <Text size="sm">
        Chaque personne concernée par des éléments de la commande reçoit une ligne de répartition sur le mouvement : la somme de ses éléments (partagés à parts égales entre leurs personnes). Ce
        qui ne concerne personne reste non réparti.
      </Text>
      <TextInput label="Mouvement ou prévision" placeholder="Rechercher par libellé (2 caractères au moins)" data-autofocus value={text} onChange={(event) => setText(event.currentTarget.value)} />
      <Stack gap={4}>
        {isFetching && <ListSkeleton items={2} lines={2} />}
        {!isFetching && debounced.trim().length >= 2 && !entries?.length && <EmptyState compact message="Aucun mouvement trouvé." />}
        {entries?.map((entry) => (
          <UnstyledButton
            key={entry.id}
            className={classes.storeRow}
            onClick={() => attachEntry.mutate({ id: order.id, entryId: entry.id }, formCallbacks(null, 'Commande rattachée : la répartition a été ajoutée au mouvement.', onDone))}
          >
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
      <FormActions onCancel={onDone} submitLabel={null} />
    </Stack>
  );
}

/**
 * Actions of an order, from its page or from the table of the orders: change it, attach it to the treasury entry paying
 * it or detach it, archive or restore it (an order without list: one of a list follows its list), delete it. Archived:
 * « Restaurer » and « Supprimer » only.
 * @param {ShoppingOrder} order Order.
 * @param {() => void} [onDeleted] After it is deleted (leaves its page). Optional.
 * @returns {RowMenuEntry[]} Actions.
 */
function useOrderActions(order: ShoppingOrder, onDeleted?: () => void): RowMenuEntry[] {
  const { attachEntry, deleteOrder } = useOrderMutations();
  const setArchived = useSetArchived('SHOPPING_ORDER', [shoppingKey]);
  const own = order.listId ? 0 : order.items.length;
  const archive: RowMenuEntry[] = order.listId ? [] : [archiveEntry({ archived: order.archived, type: 'Commande', label: order.label, feminine: true }, setArchived, order.id)];
  const remove: RowMenuEntry = {
    label: 'Supprimer',
    icon: <TrashIcon aria-hidden />,
    danger: true,
    onClick: () =>
      confirmDestructive({
        title: 'Supprimer la commande',
        risks: `« ${order.label} » et ses livraisons seront supprimées définitivement${own ? `, avec ${countWith(own, 'élément', ['son', 'ses'])}` : order.listId ? ' ; ses éléments restent sur la liste, sans commande' : ''}. La répartition d’un mouvement rattaché ne change pas.`,
        run: () => deleteOrder.mutateAsync({ id: order.id }).then(() => onDeleted?.()),
        done: 'Commande supprimée.',
      }),
  };
  if (order.archived) return [...archive, remove];
  return [
    { label: 'Modifier la commande', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openFormPanel('Modifier la commande', (close) => <OrderForm listId={order.listId} order={order} onDone={close} />) },
    order.entryId
      ? {
          label: 'Détacher du mouvement',
          icon: <BankIcon aria-hidden />,
          onClick: () => attachEntry.mutate({ id: order.id, entryId: null }, toastCallbacks('Commande détachée du mouvement (sa répartition reste).')),
        }
      : {
          label: 'Rattacher à un mouvement',
          icon: <BankIcon aria-hidden />,
          onClick: () => openFormPanel('Rattacher à un mouvement de trésorerie', (close) => <EntryPicker order={order} onDone={close} />),
        },
    'divider',
    ...archive,
    remove,
  ];
}

interface OrderActionsMenuProps {
  order: ShoppingOrder;
  /** In the header of the order's page (a bordered button). Optional. Default = false. */
  header?: boolean;
  /** After the order is deleted (leaves its page). Optional. */
  onDeleted?: () => void;
}

/**
 * Menu of the actions of an order (the menu of every row, and of its page).
 * @param {OrderActionsMenuProps} props Component props.
 * @returns {JSX.Element} Menu.
 */
export function OrderActionsMenu({ order, header = false, onDeleted }: OrderActionsMenuProps) {
  return <ActionsMenu about={`la commande « ${order.label} »`} items={useOrderActions(order, onDeleted)} {...(header ? { variant: 'light' as const, size: 'input-sm' } : {})} />;
}
