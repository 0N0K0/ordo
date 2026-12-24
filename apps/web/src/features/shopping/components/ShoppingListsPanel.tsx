import { DraftBadge } from '../../../components/feedback/DraftBadge';
import { draftRowsAction, newDraftEntry } from '../../../components/actions/draft-entries';
import { useSetDraft } from '../../../hooks/use-set-draft';
import { IconAction } from '../../../components/actions/IconAction';
import { shoppingListPath } from '../../../app/pages';
import { plural, countOf } from '../../../lib/text';
import { ActionButton } from '../../../components/actions/ActionButton';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { Group } from '@mantine/core';
import { ArrowCounterClockwiseIcon, ArrowSquareInIcon, CheckCircleIcon, ListChecksIcon, PlusIcon } from '@phosphor-icons/react';
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { ON_ERROR } from '../../../components/feedback/notify';
import { taskNumbered, useTaskContext } from '../../tasks/hooks/use-task-context';
import { EditableSelect, EditableText } from '../../../components/data-table/cells/EditableCells';
import { treeSelectProps } from '../../../components/tree/tree-select';
import { unarchived } from '../../../lib/archive';
import { applyDiff, bulkCellLabels, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { readOnlyCells } from '../../../components/data-table/table/data-table';
import { useDataView, type FirstTableView, conditionFilter } from '../../../components/data-table/views/use-data-view';
import { shoppingKey, useShoppingLists, useShoppingMutations, type ShoppingList } from '../api';
import { PAYMENT_STATES, paymentOf, useShoppingListColumns } from '../hooks/use-shopping-columns';
import { ItemBadge } from '../../../components/items/ItemBadge';
import { openNewShoppingList } from './open-new-shopping-list';
import { ShoppingListActionsMenu } from './ShoppingListActions';
import { TasksCell } from './shopping-cells';
import { shoppingListClosed, shoppingOfProjects, shoppingListTasks, taskOptions } from '../lib/shopping-format';
import { archiveItemsAction, deleteRowsAction, duplicateRowsAction, forEachRow } from '../../../components/data-table/selection/selection-actions';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { useArchivedToggle } from '../../../hooks/use-archived-toggle';
import { ShowArchivedSwitch } from '../../../components/filters/ShowArchivedSwitch';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { ShoppingProgressBadge } from './ShoppingProgressBadge';
import { SHOPPING_LISTS_START_FOOTER } from '../lib/start-footers';

/** Fields of a shopping list changed from its row (or the rows checked). */
type ListChange = { label?: string; taskIds?: string[]; projectId?: string | null };

/** A shopping list, one and many, in the counts of the selection (« 3 listes d’achats archivées »). */
const LIST_WORDS: [string, string] = ['liste d’achats', 'listes d’achats'];

/** Views made the first time: the lists in progress, the closed ones. */
const LIST_VIEWS: FirstTableView[] = [
  { label: 'En cours', config: { filter: conditionFilter('state', 'in', ['OPEN'], 'open') } },
  { label: 'Clôturées', config: { filter: conditionFilter('state', 'in', ['CLOSED'], 'closed') } },
];

/**
 * Shopping lists, the data table of every table: tabs of views (« En cours » and « Clôturées » made at first), each with
 * its search, filters, sorts and groups; the name and the tasks of an open list changed in place (or of the lists
 * checked), the actions of each one in its menu (as on its page). The archived lists are hidden until « Afficher les
 * archivées », read only. On a project page, only the lists in the project or one of its sub-projects (by their own
 * project, their tasks or the routines of their occurrences), with the views of the project.
 * @param {{ projectId?: string, projectIds?: ReadonlySet<string>, createProjectId?: string }} props Component props.
 * @param {string} [props.projectId] Project of the page (its views). Optional.
 * @param {ReadonlySet<string>} [props.projectIds] Projects (a project and its sub-projects) whose lists are shown. Optional.
 * @param {string} [props.createProjectId] Project a new list is put in at first (that of the page, not archived). Optional.
 * @returns {JSX.Element} Lists.
 */
export function ShoppingListsPanel({ projectId, projectIds, createProjectId }: { projectId?: string; projectIds?: ReadonlySet<string>; createProjectId?: string }) {
  const { data: lists, isPending } = useShoppingLists();
  const { context } = useTaskContext();
  const { updateShoppingList, duplicateShoppingList, setClosed, deleteShoppingList } = useShoppingMutations();
  const navigate = useNavigate();
  const setArchived = useSetArchived('SHOPPING_LIST', [shoppingKey]);
  const setDraft = useSetDraft('SHOPPING_LIST');
  const closedOf = (list: ShoppingList) => shoppingListClosed(list, context);
  // Archived or closed: read only.
  const lockedOf = (list: ShoppingList) => list.archived || closedOf(list);
  const columns = useShoppingListColumns(lists);
  // Without sort, the latest first.
  const scoped = useMemo(() => (projectIds ? shoppingOfProjects(lists ?? [], projectIds) : (lists ?? [])), [lists, projectIds]);
  const { shown, toggle: archivedToggle } = useArchivedToggle(scoped);
  const rows = useMemo(() => [...shown].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [shown]);
  const view = useDataView({ tableKey: 'shopping-lists', projectId: projectId ?? null, columns, rows, title: 'Listes d’achats', first: LIST_VIEWS, startFooter: SHOPPING_LISTS_START_FOOTER, getKey: (list) => list.id });

  /**
   * Saves lists, the closed and archived ones left as they are.
   * @param {ShoppingList[]} targets Lists.
   * @param {(list: ShoppingList) => ListChange} changeFor Change of each.
   * @returns {void}
   */
  const saveLists = (targets: ShoppingList[], changeFor: (list: ShoppingList) => ListChange) => {
    for (const list of targets) {
      if (lockedOf(list)) continue;
      updateShoppingList.mutate({ id: list.id, ...changeFor(list) }, ON_ERROR);
    }
  };
  const cellLabelOf = bulkCellLabels(view, (list: ShoppingList) => list.label);
  const bulk = bulkSaver<ShoppingList, ListChange>(view, (list, change) => saveLists([list], () => change), saveLists);

  return (
    <DataTable
      view={view}
      getKey={(list) => list.id}
      loading={isPending}
      framed
      verticalSpacing="xs"
      bar={{
        searchLabel: 'Rechercher (liste, produit)',
        manualText: 'Sans tri : les listes les plus récentes d’abord.',
        actions: (
          <Group gap="md">
            <ShowArchivedSwitch {...archivedToggle} label="Afficher les archivées" />
            <ActionButton
              icon={<PlusIcon aria-hidden />}
              onClick={() => openNewShoppingList({ projectId: createProjectId ?? null })}
              menu={[newDraftEntry(() => openNewShoppingList({ projectId: createProjectId ?? null, draft: true }))]}
            >
              Nouvelle liste d’achats
            </ActionButton>
          </Group>
        ),
      }}
      empty={<EmptyState icon={<ListChecksIcon aria-hidden />} message={projectIds ? 'Aucune liste d’achats : une liste du projet, de l’une de ses tâches ou d’une occurrence de l’une de ses routines s’affiche ici.' : 'Aucune liste pour le moment.'} />}
      cells={(list) => {
        return {
          ...readOnlyCells(columns, list),
          label: (
            <Group gap="xs" wrap="nowrap">
              <EditableText value={list.label} label={cellLabelOf('label', list, 'Libellé')} strong readOnly={lockedOf(list)} onSave={(label) => label && bulk('label')(list, { label })} />
              <IconAction label="Ouvrir la liste" component={Link} to={shoppingListPath(list.id)} size="sm" item={list.label}>
                <ArrowSquareInIcon aria-hidden />
              </IconAction>
              {list.archived && <ArchivedBadge feminine size="sm" />}
              {list.draft && <DraftBadge size="xs" />}
              {paymentOf(list) !== 'NONE' && <ItemBadge size="xs" variant="light" item={PAYMENT_STATES.find((state) => state.id === paymentOf(list))} />}
            </Group>
          ),
          tasks: (
            <TasksCell
              label={cellLabelOf('tasks', list, 'Tâches')}
              readOnly={lockedOf(list) || !context}
              items={shoppingListTasks(list, context).map((task) => ({ id: task.id, label: context?.taskLabel(task) ?? taskNumbered(task) }))}
              options={taskOptions(context, list.taskIds)}
              value={list.taskIds}
              onSave={(taskIds) => bulk('tasks')(list, (target) => ({ taskIds: applyDiff(target.taskIds, list.taskIds, taskIds) }))}
            />
          ),
          project: context && (
            <EditableSelect
              value={list.projectId ?? null}
              label={cellLabelOf('project', list, 'Projet')}
              nullable
              readOnly={lockedOf(list)}
              {...treeSelectProps(context.projectOptions(unarchived(context.projects, list.projectId)))}
              onSave={(next) => bulk('project')(list, { projectId: next })}
            />
          ),
          progress: <ShoppingProgressBadge items={list.items} />,
        };
      }}
      actions={(list) => (
        <Group justify="flex-end">
          <ShoppingListActionsMenu list={list} />
        </Group>
      )}
      isArchived={lockedOf}
      selectionLabel={(count) => selectedLabel(count, LIST_WORDS)}
      selectionActions={(checked, clear) => {
        const allClosed = checked.every((list) => list.closedAt);
        // An archived list is read only: no copy, no close.
        const changes: SelectionAction[] = checked.some((list) => list.archived)
          ? []
          : [
              draftRowsAction(checked, setDraft, { label: (count) => countOf(count, LIST_WORDS[0], LIST_WORDS[1]), feminine: true, clear }),
              duplicateRowsAction(checked, {
                duplicate: (list) => duplicateShoppingList.mutateAsync({ id: list.id }),
                done: checked.length > 1 ? `${countOf(checked.length, LIST_WORDS[0], LIST_WORDS[1])} ${plural(checked.length, 'dupliquée')}.` : 'Liste d’achats dupliquée.',
                open: (copy) => void navigate(shoppingListPath(copy.id)),
              }),
              allClosed
                ? {
                    label: 'Rouvrir',
                    icon: <ArrowCounterClockwiseIcon aria-hidden />,
                    onClick: () =>
                      void forEachRow(checked, (list) => setClosed.mutateAsync({ id: list.id, closed: false }), `${countOf(checked.length, LIST_WORDS[0], LIST_WORDS[1])} ${plural(checked.length, 'rouverte')}.`),
                  }
                : {
                    label: 'Clôturer',
                    icon: <CheckCircleIcon aria-hidden />,
                    onClick: () =>
                      void forEachRow(checked, (list) => setClosed.mutateAsync({ id: list.id, closed: true }), `${countOf(checked.length, LIST_WORDS[0], LIST_WORDS[1])} ${plural(checked.length, 'clôturée')}.`).then(
                        (all) => all && clear(),
                      ),
                  },
            ];
        return [
          ...changes,
          archiveItemsAction(checked, setArchived, { noun: LIST_WORDS[0], many: LIST_WORDS[1], feminine: true, clear }),
          deleteRowsAction(checked, {
            title: 'Supprimer les listes d’achats',
            risks: `${countOf(checked.length, LIST_WORDS[0], LIST_WORDS[1])} et ${plural(checked.length, 'ses', 'leurs')} éléments seront supprimés définitivement. Leurs commandes sont supprimées avec elles ; les produits et la répartition d’un mouvement rattaché ne changent pas.`,
            remove: (list) => deleteShoppingList.mutateAsync({ id: list.id }),
            done: `${countOf(checked.length, LIST_WORDS[0], LIST_WORDS[1])} ${plural(checked.length, 'supprimée')}.`,
            clear,
          }),
        ];
      }}
    />
  );
}
