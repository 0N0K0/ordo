import { countWith } from '../../../lib/text';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { Stack } from '@mantine/core';
import { byPosition, shoppingListFormSchema, DRAFT_SHOPPING_LIST_MESSAGE } from '@ordo/shared';
import { ArrowCounterClockwiseIcon, CheckCircleIcon, FilePdfIcon, PencilSimpleIcon, TextAlignLeftIcon, TrashIcon } from '@phosphor-icons/react';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import { ActionsMenu, type RowMenuEntry } from '../../../components/actions/ActionsMenu';
import { useAppForm } from '../../../hooks/use-app-form';
import { useFieldSave } from '../../../hooks/use-field-save';
import { SaveStatus } from '../../../components/feedback/SaveStatus';
import { duplicateRowsAction, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import { notifyError, notifySuccess, onMutationError, toastCallbacks } from '../../../components/feedback/notify';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { shoppingKey, useShoppingData, useShoppingLists, useShoppingMutations, type ShoppingList } from '../api';
import { downloadShoppingPdf } from '../api/export';
import { shoppingText } from '../lib/export';
import { openFormPanel } from '../../../components/panels/panels';
import { shoppingListClosed, shoppingRows, taskOptions, type ShoppingGrouping } from '../lib/shopping-format';
import { usePeople } from '../hooks/use-people';
import { shoppingListPath } from '../../../app/pages';
import { LabelField } from '../../../components/inputs/LabelField';
import { entryAction } from './entry-action';
import { ProjectSelect } from '../../tasks/components/task-ui';
import { RoutineOccurrencesField } from '../../routines/components/RoutineOccurrencesField';

const listSchema = shoppingListFormSchema;

/** Values of the panel of a list. */
type ListValues = z.input<typeof listSchema>;

/**
 * Values of the panel of a list, as the cache holds it.
 * @param {ShoppingList} list List.
 * @returns {ListValues} Values.
 */
const listValues = (list: ShoppingList): ListValues => ({ label: list.label, taskIds: list.taskIds, projectId: list.projectId ?? null, routineOccurrences: list.routineOccurrences });

/**
 * Name, project, tasks and occurrences of routines of a list, each saved as soon as it changes, that field only (the
 * name on leaving it, `useFieldSave`), the list of the cache followed (written from the answer of its save).
 * @param {{ list: ShoppingList }} props Component props.
 * @returns {JSX.Element} Panel.
 */
function ShoppingListForm({ list }: { list: ShoppingList }) {
  const { context } = useTaskContext();
  const { updateShoppingList } = useShoppingMutations();
  const { data: lists } = useShoppingLists();
  const current = lists?.find((item) => item.id === list.id) ?? list;
  const base = useAppForm<ListValues>({ initialValues: listValues(list), schema: listSchema });
  const { form, saving } = useFieldSave(base, {
    save: (changes) => updateShoppingList.mutateAsync({ id: list.id, ...changes }),
    schema: listSchema,
    saved: listValues(current),
    onBlur: ['label'],
  });
  return (
    <form noValidate onSubmit={form.onSubmit(() => undefined)}>
      <Stack gap="md">
        <SaveStatus saving={saving} />
        <LabelField data-autofocus {...form.getInputProps('label')} />
        {context && <ProjectSelect context={context} label="Projet" description="La liste est aussi dans les projets de ses tâches et des routines de ses occurrences." placeholder="Aucun" clearable {...form.getInputProps('projectId')} />}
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
        <RoutineOccurrencesField
          label="Occurrences de routines"
          description="Les occurrences pour lesquelles ces achats sont faits (« Noël » de cette année) ; elles suivent leurs déplacements."
          value={form.values.routineOccurrences}
          onChange={(routineOccurrences) => form.setFieldValue('routineOccurrences', routineOccurrences)}
          error={form.errors.routineOccurrences as string | undefined}
        />
      </Stack>
    </form>
  );
}

/**
 * Actions of a shopping list, from its page or from the table of the lists: rename and change its task, attach to or
 * detach from the treasury entry paying its items in no order, duplicate, copy as text, export as PDF, close or reopen, archive or restore, delete. An
 * archived list is read only: only its exports, « Restaurer » and « Supprimer ».
 * @param {ShoppingList} list List.
 * @param {ShoppingGrouping} grouping Grouping of the exports (as the list is shown on its page; by category elsewhere).
 * @param {() => void} [onDeleted] After the list is deleted (leaves its page). Optional.
 * @returns {RowMenuEntry[]} Actions.
 */
function useShoppingListActions(list: ShoppingList, grouping: ShoppingGrouping, onDeleted?: () => void): RowMenuEntry[] {
  const navigate = useNavigate();
  const { data } = useShoppingData();
  const { context } = useTaskContext();
  const people = usePeople();
  const mutations = useShoppingMutations();
  const setArchived = useSetArchived('SHOPPING_LIST', [shoppingKey]);
  const closed = shoppingListClosed(list, context);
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

  const archive: RowMenuEntry = archiveEntry({ archived: list.archived, draft: list.draft, type: 'Liste d’achats', label: list.label, feminine: true }, setArchived, list.id);
  const exports: RowMenuEntry[] = [
    {
      label: 'Copier en texte',
      icon: <TextAlignLeftIcon aria-hidden />,
      onClick: () =>
        void navigator.clipboard.writeText(shoppingText(list, rows(), people)).then(
          () => notifySuccess('Liste d’achats copiée : collez-la dans un message.'),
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
        title: 'Supprimer la liste d’achats',
        risks: `${list.items.length ? `« ${list.label} » et ${countWith(list.items.length, 'élément', ['son', 'ses'])} seront supprimés` : `La liste « ${list.label} » sera supprimée`} définitivement, avec ses commandes. Les produits et la répartition d’un mouvement rattaché ne changent pas.`,
        run: () => mutations.deleteShoppingList.mutateAsync({ id: list.id }).then(() => onDeleted?.()),
        done: 'Liste d’achats supprimée.',
      }),
  };
  // Archived: read only.
  if (list.archived) return [...exports, 'divider', archive, remove];

  return [
    { label: 'Modifier la liste d’achats', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openFormPanel('Modifier la liste d’achats', () => <ShoppingListForm list={list} />) },
    // A draft is not paid.
    entryAction({ kind: 'shoppingList', payer: list, attach: mutations.attachEntry, refusal: list.draft ? DRAFT_SHOPPING_LIST_MESSAGE : undefined }),
    // Saved at once, then its page opens.
    rowMenuEntry(duplicateRowsAction([list], { duplicate: (source) => mutations.duplicateShoppingList.mutateAsync({ id: source.id }), done: 'Liste d’achats dupliquée.', open: (copy) => void navigate(shoppingListPath(copy.id)) })),
    'divider',
    ...exports,
    'divider',
    closed
      ? {
          label: 'Rouvrir',
          icon: <ArrowCounterClockwiseIcon aria-hidden />,
          disabled: byTasks,
          hint: byTasks ? 'Les tâches de la liste sont fermées : rouvrez-en une pour rouvrir la liste.' : undefined,
          onClick: () => mutations.setClosed.mutate({ id: list.id, closed: false }, toastCallbacks('Liste d’achats rouverte.')),
        }
      : { label: 'Clôturer', icon: <CheckCircleIcon aria-hidden />, onClick: () => mutations.setClosed.mutate({ id: list.id, closed: true }, toastCallbacks('Liste d’achats clôturée.')) },
    archive,
    remove,
  ];
}

interface ShoppingListActionsMenuProps {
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
 * @param {ShoppingListActionsMenuProps} props Component props.
 * @returns {JSX.Element | null} Menu.
 */
export function ShoppingListActionsMenu({ list, grouping = 'category', header = false, onDeleted }: ShoppingListActionsMenuProps) {
  return <ActionsMenu about={`la liste « ${list.label} »`} items={useShoppingListActions(list, grouping, onDeleted)} {...(header ? { variant: 'light' as const, size: 'input-sm' } : {})} />;
}
