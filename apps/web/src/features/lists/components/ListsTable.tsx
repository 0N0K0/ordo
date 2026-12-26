import { DraftBadge } from '../../../components/feedback/DraftBadge';
import { draftRowsAction, newDraftEntry } from '../../../components/actions/draft-entries';
import { useSetDraft } from '../../../hooks/use-set-draft';
import { ItemAvatar } from '../../../components/items/ItemAvatar';
import { countOf, plural } from '../../../lib/text';
import { Anchor, Group, Text } from '@mantine/core';
import { listSelectProps } from '../../../components/items/item-look';
import { ClipboardTextIcon, CookingPotIcon, EyeIcon, PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react';

import { Link, useNavigate } from 'react-router';
import { ActionButton } from '../../../components/actions/ActionButton';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { applyDiff, bulkCellLabels, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { EditableMultiSelect, EditableSelect } from '../../../components/data-table/cells/EditableCells';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { StackedValues } from '../../../components/data-table/cells/StackedValues';
import { useDataView } from '../../../components/data-table/views/use-data-view';

import { EmptyState } from '../../../components/feedback/EmptyState';
import { openFormPanel } from '../../../components/panels/panels';
import { treeSelectProps } from '../../../components/tree/tree-select';
import { ON_ERROR } from '../../../components/feedback/notify';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { listsKey, useListCategories, useListMutations, useLists, type List } from '../api';
import { useListColumns } from '../hooks/use-list-columns';
import { archiveItemsAction, rowMenuEntry, duplicateRowsAction, type DuplicateOptions } from '../../../components/data-table/selection/selection-actions';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { ListUseForm } from './ListUseForm';
import { listLineAmount } from '../lib/list-format';
import { unarchived } from '../../../lib/archive';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { useArchivedToggle } from '../../../hooks/use-archived-toggle';
import { ShowArchivedSwitch } from '../../../components/filters/ShowArchivedSwitch';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { deleteListsAction } from '../lib/delete-lists';
import { listPath } from '../../../app/pages';

/**
 * Lists (of the workspace, or of a project) in a table like every other: each opens its page (its items there);
 * categories and project changed in place (and in bulk); used (taken from the stock), copied, archived (hidden until
 * « Afficher les archivées », read only), deleted.
 * @param {{ projectId?: string | null }} props Project of the tab (none: every list). Optional.
 * @returns {JSX.Element} Table.
 */
export function ListsTable({ projectId = null }: { projectId?: string | null }) {
  const navigate = useNavigate();
  const { data: lists } = useLists(projectId);
  const { data: categories } = useListCategories();
  const { context } = useTaskContext();
  const { create, update, duplicate, remove } = useListMutations();
  const setArchived = useSetArchived('LIST', [listsKey]);
  const setDraft = useSetDraft('LIST');
  const { shown, toggle: archivedToggle } = useArchivedToggle(lists ?? []);
  const columns = useListColumns(projectId !== null);
  const view = useDataView({
    tableKey: 'lists',
    projectId,
    getKey: (list) => list.id,
    columns,
    rows: shown,
    title: 'Listes',
  });
  // The archived lists are left as they are.
  const cellLabelOf = bulkCellLabels(view, (list) => list.label);
  const bulk = bulkSaver<List, { projectId?: string | null; categoryIds?: string[] }>(
    view,
    (list, change) => !list.archived && update.mutate({ id: list.id, input: change }, ON_ERROR),
  );

  /**
   * Creates a list and opens its page.
   * @returns {void}
   */
  // « Dupliquer »: saved at once, then its page opens.
  const duplicateList: DuplicateOptions<{ id: string }, { id: string }> = { duplicate: (list) => duplicate.mutateAsync(list.id), done: 'Liste dupliquée.', open: ({ id }) => void navigate(listPath(id)) };
  const createList = (draft = false) => create.mutate({ label: 'Nouvelle liste', note: null, projectId, categoryIds: [], draft }, { onSuccess: ({ id }) => navigate(listPath(id)), ...ON_ERROR });

  return (
    <DataTable
      framed
      view={view}
      selectionLabel={(count) => selectedLabel(count, ['liste', 'listes'])}
      isArchived={(list) => list.archived}
      readOnly={(list) => list.archived}
      selectionActions={(rows, clear) => [
        // An archived list is not copied.
        ...(rows.some((list) => list.archived)
          ? []
          : [duplicateRowsAction(rows, { ...duplicateList, done: rows.length > 1 ? `${countOf(rows.length, 'liste')} ${plural(rows.length, 'dupliquée')}.` : duplicateList.done })]),
        draftRowsAction(rows, setDraft, { label: (count) => countOf(count, 'liste'), feminine: true, clear }),
        archiveItemsAction(rows, setArchived, { noun: 'liste', feminine: true, clear }),
        deleteListsAction(rows, (list) => remove.mutateAsync(list.id), clear),
      ]}
      verticalSpacing="xs"
      highlightOnHover
      bar={{
        searchLabel: 'Rechercher (libellé, élément)',
        actions: (
          <Group gap="md">
            <ShowArchivedSwitch {...archivedToggle} label="Afficher les archivées" />
            <ActionButton icon={<PlusIcon aria-hidden />} onClick={() => createList()} menu={[newDraftEntry(() => createList(true))]} loading={create.isPending}>
              Nouvelle liste
            </ActionButton>
          </Group>
        ),
      }}
      empty={
        <EmptyState
          icon={<ClipboardTextIcon aria-hidden />}
          message="Aucune liste : une recette, le contenu d’une valise, une trousse… à ajouter aux listes d’achats ou à cocher pour une routine, un évènement, une tâche."
        />
      }
      getKey={(list) => list.id}
      rowProps={(list) => ({ style: { cursor: 'pointer' }, onClick: () => navigate(listPath(list.id)) })}
      cells={(list) => ({
        label: (
          <Group gap="xs" wrap="nowrap">
            <ItemAvatar name={list.label} iconUrl={list.iconUrl} color={list.color} />
            <Anchor component={Link} to={listPath(list.id)} fw={600} size="sm" onClick={(event: React.MouseEvent) => event.stopPropagation()}>
              {list.label}
            </Anchor>
            {list.archived && <ArchivedBadge feminine size="xs" />}
            {list.draft && <DraftBadge size="xs" />}
          </Group>
        ),
        categories: (
          <div onClick={(event) => event.stopPropagation()}>
            <EditableMultiSelect
              value={list.categoryIds}
              label={cellLabelOf('categories', list, 'Catégories')}
              readOnly={list.archived}
              {...listSelectProps(categories ?? [], undefined, list.categoryIds)}
              onSave={(next) => bulk('categories')(list, (target) => ({ categoryIds: applyDiff(target.categoryIds, list.categoryIds, next) }))}
            />
          </div>
        ),
        project: context && (
          <div onClick={(event) => event.stopPropagation()}>
            <EditableSelect
              value={list.projectId ?? null}
              label={cellLabelOf('project', list, 'Projet')}
              nullable
              readOnly={list.archived}
              {...treeSelectProps(context.projectOptions(unarchived(context.projects, list.projectId)))}
              onSave={(next) => bulk('project')(list, { projectId: next })}
            />
          </div>
        ),
        items: (
          <StackedValues>
            {list.items.map((item) => (
              <Text key={item.id} size="sm" truncate title={item.note ?? undefined}>
                {item.label}
                {listLineAmount(item) && (
                  <Text span size="sm" c="dimmed">
                    {' '}
                    · {listLineAmount(item)}
                  </Text>
                )}
              </Text>
            ))}
          </StackedValues>
        ),
      })}
      actions={(list) => (
        <div onClick={(event) => event.stopPropagation()}>
          <RowActions
            name={list.label}
            primary={
              list.archived
                ? { label: 'Voir', icon: <EyeIcon aria-hidden />, onClick: () => navigate(listPath(list.id)) }
                : { label: 'Modifier', icon: <PencilSimpleIcon aria-hidden />, onClick: () => navigate(listPath(list.id)) }
            }
            items={[
              // Archived: read only, not used anymore.
              !list.archived && {
                label: 'Utiliser cette liste…',
                icon: <CookingPotIcon aria-hidden />,
                onClick: () => openFormPanel(`Utiliser « ${list.label} »`, (close) => <ListUseForm listId={list.id} label={list.label} portions={list.portions} onDone={close} />),
              },
              !list.archived && rowMenuEntry(duplicateRowsAction([list], duplicateList)),
              archiveEntry({ archived: list.archived, draft: list.draft, type: 'Liste', label: list.label, feminine: true }, setArchived, list.id),
              rowMenuEntry(deleteListsAction([list], (row) => remove.mutateAsync(row.id))),
            ]}
          />
        </div>
      )}
    />
  );
}
