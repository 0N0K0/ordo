import { countWith } from '../../../lib/text';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ListSkeleton } from '../../../components/feedback/Skeletons';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { byPosition, shoppingListFormSchema } from '@ordo/shared';
import { ArrowCounterClockwiseIcon, BankIcon, CheckCircleIcon, FilePdfIcon, PencilSimpleIcon, TextAlignLeftIcon, TrashIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import { ActionsMenu, type RowMenuEntry } from '../../../components/actions/ActionsMenu';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { SaveStatus } from '../../../components/feedback/SaveStatus';
import { duplicateRowsAction, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import { notifyError, notifySuccess, onMutationError, toastCallbacks } from '../../../components/feedback/notify';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { useTreasuryEntrySearch } from '../../treasury/api';
import { shoppingKey, useShoppingData, useShoppingLists, useShoppingMutations, type ShoppingList } from '../api';
import { downloadShoppingPdf } from '../api/export';
import { shoppingText } from '../lib/export';
import { openFormPanel } from '../../../components/panels/panels';
import { listClosed, shoppingRows, taskOptions, type ShoppingGrouping } from '../lib/shopping-format';
import { usePeople } from '../hooks/use-people';
import classes from './Shopping.module.css';
import * as fmt from '../../../lib/format';
import { FormActions } from '../../../components/dialogs/FormActions';
import { SignedAmount } from '../../../components/money/SignedAmount';
import { shoppingListPath } from '../../../app/pages';
import { LabelField } from '../../../components/inputs/LabelField';

const listSchema = shoppingListFormSchema;

/** Values of the panel of a list. */
type ListValues = z.input<typeof listSchema>;

/**
 * Name and tasks of a list, each saved as soon as it changes, that field only (the name on leaving it,
 * `useFieldSave`), the list of the cache followed (written from the answer of its save).
 * @param {{ list: ShoppingList }} props Component props.
 * @returns {JSX.Element} Panel.
 */
function ListForm({ list }: { list: ShoppingList }) {
  const { context } = useTaskContext();
  const { updateList } = useShoppingMutations();
  const { data: lists } = useShoppingLists();
  const current = lists?.find((item) => item.id === list.id) ?? list;
  const base = useAppForm<ListValues>({ initialValues: { label: list.label, taskIds: list.taskIds }, schema: listSchema });
  const { form, saving } = useFieldSave(base, {
    save: (changes) => updateList.mutateAsync({ id: list.id, ...changes }),
    schema: listSchema,
    saved: { label: current.label, taskIds: current.taskIds },
    onBlur: ['label'],
  });
  return (
    <form noValidate onSubmit={form.onSubmit(() => undefined)}>
      <Stack gap="md">
        <SaveStatus saving={saving} />
        <LabelField data-autofocus {...form.getInputProps('label')} />
        {/* The tasks of the list stay offered, even closed. */}
        <BatchMultiSelect
          label="Tâches"
          placeholder={form.values.taskIds.length ? undefined : 'Aucune'}
          data={taskOptions(context, list.taskIds)}
          searchable
          clearable
          nothingFoundMessage="Aucune tâche"
          disabled={!context}
          {...form.getInputProps('taskIds')}
        />
      </Stack>
    </form>
  );
}

/**
 * Treasury entry paying a list: searched by its label; attaching adds its split by person.
 * @param {{ list: ShoppingList, onDone: () => void }} props Component props.
 * @returns {JSX.Element} Picker.
 */
function EntryPicker({ list, onDone }: { list: ShoppingList; onDone: () => void }) {
  const [text, setText] = useState('');
  const [debounced] = useDebouncedValue(text, 250);
  const { data: entries, isFetching } = useTreasuryEntrySearch(debounced);
  const { attachEntry } = useShoppingMutations();
  return (
    <Stack gap="md">
      <Text size="sm">
        Chaque personne concernée par des éléments de la liste reçoit une ligne de répartition sur le mouvement : la somme de ses éléments (partagés à parts égales entre leurs personnes). Ce qui ne
        concerne personne reste non réparti.
      </Text>
      <TextInput label="Mouvement ou prévision" placeholder="Rechercher par libellé (2 caractères au moins)" data-autofocus value={text} onChange={(event) => setText(event.currentTarget.value)} />
      <Stack gap={4}>
        {isFetching && <ListSkeleton items={2} lines={2} />}
        {!isFetching && debounced.trim().length >= 2 && !entries?.length && <EmptyState compact message="Aucun mouvement trouvé." />}
        {entries?.map((entry) => (
          <UnstyledButton
            key={entry.id}
            className={classes.storeRow}
            onClick={() => attachEntry.mutate({ id: list.id, entryId: entry.id }, formCallbacks(null, 'Liste rattachée : la répartition a été ajoutée au mouvement.', onDone))}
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
 * Actions of a shopping list, from its page or from the table of the lists: rename and change its task, attach to or
 * detach from a treasury entry, duplicate, copy as text, export as PDF, close or reopen, archive or restore, delete. An
 * archived list is read only: only its exports, « Restaurer » and « Supprimer ».
 * @param {ShoppingList} list List.
 * @param {ShoppingGrouping} grouping Grouping of the exports (as the list is shown on its page; by category elsewhere).
 * @param {() => void} [onDeleted] After the list is deleted (leaves its page). Optional.
 * @returns {RowMenuEntry[]} Actions.
 */
function useListActions(list: ShoppingList, grouping: ShoppingGrouping, onDeleted?: () => void): RowMenuEntry[] {
  const navigate = useNavigate();
  const { data } = useShoppingData();
  const { context } = useTaskContext();
  const people = usePeople();
  const mutations = useShoppingMutations();
  const setArchived = useSetArchived('SHOPPING_LIST', [shoppingKey]);
  const closed = listClosed(list, context);
  // Closed along with its tasks (not by hand): reopened with one of them.
  const byTasks = closed && !list.closedAt;
  /**
   * Rows of the list as shown, for the exports.
   * @returns {ReturnType<typeof shoppingRows>} Rows.
   */
  const rows = () =>
    shoppingRows([...list.items].sort(byPosition), grouping, {
      categories: data?.shoppingCategories ?? [],
      stores: data?.shoppingStores ?? [],
      storages: data?.shoppingStorages ?? [],
      people: people.byKey,
    });

  const archive: RowMenuEntry = archiveEntry({ archived: list.archived, type: 'Liste', label: list.label, feminine: true }, setArchived, list.id);
  const exports: RowMenuEntry[] = [
    {
      label: 'Copier en texte',
      icon: <TextAlignLeftIcon aria-hidden />,
      onClick: () =>
        void navigator.clipboard.writeText(shoppingText(list, rows(), people)).then(
          () => notifySuccess('Liste copiée : collez-la dans un message.'),
          () => notifyError('La liste n’a pas pu être copiée.'),
        ),
    },
    { label: 'Exporter en PDF', icon: <FilePdfIcon aria-hidden />, onClick: () => void downloadShoppingPdf(list, rows(), people).catch(onMutationError) },
  ];
  const remove: RowMenuEntry = {
    label: 'Supprimer',
    icon: <TrashIcon aria-hidden />,
    danger: true,
    onClick: () =>
      confirmDestructive({
        title: 'Supprimer la liste',
        risks: `${list.items.length ? `« ${list.label} » et ${countWith(list.items.length, 'élément', ['son', 'ses'])} seront supprimés` : `La liste « ${list.label} » sera supprimée`} définitivement. Les références et la répartition d’un mouvement rattaché ne changent pas.`,
        run: () => mutations.deleteList.mutateAsync({ id: list.id }).then(() => onDeleted?.()),
        done: 'Liste supprimée.',
      }),
  };
  // Archived: read only.
  if (list.archived) return [...exports, 'divider', archive, remove];

  return [
    { label: 'Renommer, changer de tâche', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openFormPanel('Modifier la liste', () => <ListForm list={list} />) },
    list.entryId
      ? {
          label: 'Détacher du mouvement',
          icon: <BankIcon aria-hidden />,
          onClick: () => mutations.attachEntry.mutate({ id: list.id, entryId: null }, toastCallbacks('Liste détachée du mouvement (sa répartition reste).')),
        }
      : {
          label: 'Rattacher à un mouvement',
          icon: <BankIcon aria-hidden />,
          onClick: () => openFormPanel('Rattacher à un mouvement de trésorerie', (close) => <EntryPicker list={list} onDone={close} />),
        },
    // Saved at once, then its page opens.
    rowMenuEntry(duplicateRowsAction([list], { duplicate: (source) => mutations.duplicateList.mutateAsync({ id: source.id }), done: 'Liste dupliquée.', open: (copyId) => void navigate(shoppingListPath(copyId)) })),
    'divider',
    ...exports,
    'divider',
    closed
      ? {
          label: 'Rouvrir',
          icon: <ArrowCounterClockwiseIcon aria-hidden />,
          disabled: byTasks,
          hint: byTasks ? 'Les tâches de la liste sont fermées : rouvrez-en une pour rouvrir la liste.' : undefined,
          onClick: () => mutations.setClosed.mutate({ id: list.id, closed: false }, toastCallbacks('Liste rouverte.')),
        }
      : { label: 'Clôturer', icon: <CheckCircleIcon aria-hidden />, onClick: () => mutations.setClosed.mutate({ id: list.id, closed: true }, toastCallbacks('Liste clôturée.')) },
    archive,
    remove,
  ];
}

interface ListActionsMenuProps {
  list: ShoppingList;
  /** Grouping of the exports: as the list is shown on its page. Optional. Default = by category. */
  grouping?: ShoppingGrouping;
  /** In the header of the list's page, next to its buttons (a bordered button). Optional. Default = false. */
  header?: boolean;
  /** After the list is deleted (leaves its page). Optional. */
  onDeleted?: () => void;
}

/**
 * Menu of the actions of a shopping list (the menu of every row).
 * @param {ListActionsMenuProps} props Component props.
 * @returns {JSX.Element | null} Menu.
 */
export function ListActionsMenu({ list, grouping = 'category', header = false, onDeleted }: ListActionsMenuProps) {
  return <ActionsMenu about={`la liste « ${list.label} »`} items={useListActions(list, grouping, onDeleted)} {...(header ? { variant: 'light' as const, size: 'input-sm' } : {})} />;
}
