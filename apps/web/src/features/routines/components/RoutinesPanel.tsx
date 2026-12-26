import { unarchived } from '../../../lib/archive';
import { inheritedCells } from '../../../components/inheritance/inherited-cells';
import { ROUTINE_CELL_FIELDS, ROUTINE_HEIRS_MENTION, routineHeirsFields, routineParentName } from '../lib/routine-inheritance';
import { RoutineGroupProgress } from './RoutineGroupProgress';
import { readOnlyCells } from '../../../components/data-table/table/data-table';
import { ActionButton } from '../../../components/actions/ActionButton';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { Group, Stack, Text } from '@mantine/core';
import { ArrowsClockwiseIcon, PlusIcon } from '@phosphor-icons/react';
import { useMemo, type ReactNode } from 'react';
import { DataTable, type RowMove } from '../../../components/data-table/table/DataTable';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { useDataView, type FirstTableView, conditionFilter } from '../../../components/data-table/views/use-data-view';
import { parisToday } from '../../../lib/dates';
import * as fmt from '../../../lib/format';
import { ON_ERROR } from '../../../components/feedback/notify';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { isPendingRoutine, useRoutineMutations, useRoutinesData, type Routine } from '../api';
import { newDraftEntry } from '../../../components/actions/draft-entries';
import { openRoutineForm } from './open-routine-form';
import { useRunningTimers } from '../../time/api';
import { useRoutineColumns } from '../hooks/use-routine-columns';
import { routinesLabel } from '../lib/routine-cell-edit';
import { AddRoutineRow, ChronoCell, StateCell } from './routine-table-cells';
import { RoutineDoneToggles } from './DoneToggle';
import { AssigneesCell, CategoriesCell, ProjectCell, RepetitionCell, RepetitionText, RoutineBeneficiariesCell, RoutineLabelCell, RoutineLabelChipCell, RoutineLinksCell } from './routine-cells';
import { BlocksCell, RoutineLocationCell, OpensOnCell, ParentRoutineCell, RemindersCell, SubRoutinesCell, TimeOfDayCell, TravelCell } from './extra-cells';
import { isDone, waitingFor } from '../lib/routine-format';
import { useRoutineSelectionActions } from './RoutineBulkBar';
import { useRoutineOccurrenceMenu } from '../hooks/use-routine-occurrence-menu';
import classes from './Routines.module.css';
import { plural } from '../../../lib/text';
import { WaitingIcon } from '../../../components/feedback/WaitingIcon';

/**
 * Whether a routine of the table is a draft: shown, counted in no total of the footers.
 * @param {Routine} routine Routine.
 * @returns {boolean} A draft.
 */
const isDraftRoutineRow = (routine: Routine): boolean => routine.draft;

/** Views made the first time: those to do, all; grouped by category. */
const ROUTINE_VIEWS: FirstTableView[] = [
  {
    label: 'À faire',
    config: { groupBy: 'categories', filter: conditionFilter('state', 'in', ['late', 'due'], 'todo') },
  },
  { label: 'Toutes', config: { groupBy: 'categories' } },
];

/**
 * Categories of a routine moved from a category to another: the one it leaves is replaced by the one it goes to (none:
 * without any category).
 * @param {string[]} categoryIds Its categories.
 * @param {string | null} from Category it leaves.
 * @param {string | null} to Category it goes to.
 * @returns {string[]} New categories.
 */
function movedCategories(categoryIds: string[], from: string | null, to: string | null): string[] {
  if (to === null) return [];
  return [...new Set([...categoryIds.filter((id) => id !== from), to])];
}

/**
 * Routines, the data table of every table: tabs of views (« À faire », « Toutes » and « Archivées » made at first,
 * grouped by category as their tree), sub-routines under their parent, each field changed in place (or on a selection of
 * cells, or on the routines checked), moved by drag and drop (to another place or level, or category), a row adding one
 * at the end of each category. On a project page, only the routines of the project (and of its sub-projects), with the
 * views of the project, those added there going to the project.
 * @param {{ projectId?: string, projectIds?: ReadonlySet<string> }} props Component props.
 * @param {string} [props.projectId] Project of the page, given to the routines added. Optional.
 * @param {ReadonlySet<string>} [props.projectIds] Projects whose routines are shown (the project and its sub-projects). Optional.
 * @returns {JSX.Element} Routines.
 */
export function RoutinesPanel({ projectId, projectIds }: { projectId?: string; projectIds?: ReadonlySet<string> }) {
  const { data, isLoading } = useRoutinesData();
  const { context } = useTaskContext();
  const today = parisToday();
  const routines = useMemo(() => data?.routines ?? [], [data]);
  const categories = useMemo(() => data?.routineCategories ?? [], [data]);
  const { data: running } = useRunningTimers();
  const { move } = useRoutineMutations();
  const selectionActions = useRoutineSelectionActions();
  const menuOf = useRoutineOccurrenceMenu();
  // With today's progress of the parent routines (groups), read from their sub-routines that count today.
  const { columns, byId, doable, groupStates } = useRoutineColumns(routines, categories, today);
  // Of the project on a project page; in their manual order.
  const rows = useMemo(() => routines.filter((routine) => !projectIds || (routine.projectId && projectIds.has(routine.projectId))), [routines, projectIds]);
  const view = useDataView({
    tableKey: 'routines',
    projectId: projectId ?? null,
    columns,
    rows,
    title: 'Routines',
    first: ROUTINE_VIEWS,
    getKey: (routine) => routine.id,
    archived: (routine) => routine.archived,
    archivedLabel: 'Afficher les archivées',
    uncounted: isDraftRoutineRow,
    // One being created shows at once (its occurrences, computed once saved, may then take it out of the view).
    alwaysKept: isPendingRoutine,
  });
  const groupedByCategory = view.groupColumn?.id === 'categories';

  /**
   * Saves a routine dragged to another place or level (before the routine that now follows it in the global manual
   * order, under its new parent, as a task: a move works in a filtered view, its parent hidden), or into another
   * category.
   * @param {RowMove} drop Drop.
   * @returns {void}
   */
  const handleMove = ({ key, beforeKey, parentKey, groupKey, fromGroupKey }: RowMove) => {
    const moved = byId.get(key);
    if (!moved || isPendingRoutine(moved) || moved.archived) return;
    const categoryIds = groupedByCategory && groupKey !== undefined ? movedCategories(moved.categoryIds, fromGroupKey || null, groupKey || null) : null;
    const before = beforeKey ? byId.get(beforeKey) : undefined;
    move.mutate({ id: key, beforeId: before?.id ?? null, ...(parentKey !== undefined && { parentId: parentKey }), categoryIds }, ON_ERROR);
  };

  /**
   * Cells of a routine, each edited in place.
   * @param {Routine} routine Routine.
   * @param {boolean} readOnly Archived or being created.
   * @param {Routine[]} waiting Routines it waits for.
   * @param {boolean} done Its current occurrence done.
   * @returns {Record<string, ReactNode>} Cells, by column.
   */
  const routineCells = (routine: Routine, readOnly: boolean, waiting: ReturnType<typeof waitingFor>, done: boolean): Record<string, ReactNode> => {
    if (!context) return {};
    const groupState = groupStates.get(routine.id);
    return {
      ...readOnlyCells(columns, routine),
      label: (
        <Group gap={4} wrap="nowrap">
          <RoutineDoneToggles routine={routine} dateLabel={routine.currentDueDate ? fmt.weekday(routine.currentDueDate) : undefined} disabled={readOnly} />
          <Stack gap={0} style={{ flex: 1, minWidth: 0 }}>
            <RoutineLabelCell routine={routine} readOnly={readOnly} />
            <RepetitionText routine={routine} />
          </Stack>
          {!done && <WaitingIcon waiting={waiting} />}
        </Group>
      ),
      currentDate: (
        <RepetitionCell routine={routine} readOnly={readOnly}>
          {/* A parent (a group): today's progress of its sub-routines, nothing when none counts today. */}
          {routine.hasSubRoutines ? (
            groupState && <RoutineGroupProgress state={groupState} when="aujourd’hui" />
          ) : (
            <StateCell routine={routine} doable={doable(routine)} />
          )}
        </RepetitionCell>
      ),
      repetition: <RepetitionText routine={routine} />,
      fromTime: <TimeOfDayCell routine={routine} field="fromTime" readOnly={readOnly} />,
      dueTime: <TimeOfDayCell routine={routine} field="dueTime" readOnly={readOnly} />,
      opensOn: <OpensOnCell routine={routine} readOnly={readOnly} />,
      location: <RoutineLocationCell routine={routine} readOnly={readOnly} />,
      travelBefore: <TravelCell routine={routine} field="travelBefore" readOnly={readOnly} />,
      travelAfter: <TravelCell routine={routine} field="travelAfter" readOnly={readOnly} />,
      alarms: <RemindersCell routine={routine} readOnly={readOnly} />,
      blocks: <BlocksCell routine={routine} routines={routines} context={context} readOnly={readOnly} />,
      parent: <ParentRoutineCell routine={routine} routines={routines} readOnly={readOnly} />,
      subRoutines: <SubRoutinesCell routine={routine} routines={routines} readOnly={readOnly} />,
      trackedTime: <ChronoCell routine={routine} running={running} />,
      assignees: <AssigneesCell routine={routine} readOnly={readOnly} context={context} />,
      beneficiaries: <RoutineBeneficiariesCell routine={routine} readOnly={readOnly} />,
      categories: <CategoriesCell routine={routine} readOnly={readOnly} categories={categories} />,
      priority: <RoutineLabelChipCell column="priority" routine={routine} readOnly={readOnly} items={context.priorities} />,
      type: <RoutineLabelChipCell column="type" routine={routine} readOnly={readOnly} items={context.types} />,
      requires: <RoutineLinksCell kind="requires" routine={routine} readOnly={readOnly} routines={routines} context={context} />,
      related: <RoutineLinksCell kind="related" routine={routine} readOnly={readOnly} routines={routines} context={context} />,
      project: <ProjectCell routine={routine} readOnly={readOnly} context={context} />,
      lastDoneAt: routine.lastDoneAt ? (
        <Text size="sm" className={classes.nowrap}>
          {fmt.dateTime(routine.lastDoneAt)}
        </Text>
      ) : null,
    };
  };

  /**
   * Cells of a routine, each edited in place.
   * @param {Routine} routine Routine.
   * @returns {Record<string, ReactNode>} Cells, by column.
   */
  const cells = (routine: Routine): Record<string, ReactNode> => {
    if (!context) return {};
    const waiting = waitingFor(routine, byId);
    const done = isDone(routine);
    // Being created: nothing to change on it until it is saved (the server does not know it yet).
    const readOnly = routine.archived || isPendingRoutine(routine);
    // Its inherited fields greyed with their mention; those of its « quand » its sub-routines inherit marked (its drafts
    // inherit them too).
    const heirs = unarchived(routines).some((child) => child.parentId === routine.id) ? { fields: routineHeirsFields(routine, routines), mention: ROUTINE_HEIRS_MENTION } : undefined;
    return inheritedCells(routineCells(routine, readOnly, waiting, done), routine, ROUTINE_CELL_FIELDS, routineParentName(routine, byId), heirs);
  };

  /**
   * Actions of a routine, in its menu (« Lancer » its dead times, for its current occurrence).
   * @param {Routine} routine Routine.
   * @returns {ReactNode} Menu.
   */
  const actions = (routine: Routine) => {
    if (isPendingRoutine(routine)) return null;
    const { primary, items } = menuOf(routine);
    return <RowActions name={routine.label} primary={primary} items={items} />;
  };

  return (
    <DataTable
      view={view}
      getKey={(routine) => routine.id}
      loading={isLoading || !context}
      verticalSpacing={4}
      className={classes.table}
      bar={{
        searchLabel: 'Rechercher (libellé, description, lieu)',
        actions: (
          <ActionButton icon={<PlusIcon aria-hidden />} onClick={() => openRoutineForm({ projectId })} menu={[newDraftEntry(() => openRoutineForm({ projectId, draft: true }))]}>
            Nouvelle routine
          </ActionButton>
        ),
      }}
      empty={<EmptyState icon={<ArrowsClockwiseIcon aria-hidden />} message="Aucune routine pour le moment. Une routine est une tâche qui revient : laver le linge, arroser les plantes…" />}
      parentKey={(routine) => routine.parentId ?? null}
      onMoveRow={handleMove}
      readOnly={isPendingRoutine}
      isArchived={(routine) => routine.archived}
      isStruck={isDone}
      rowProps={(routine) => ({ className: classes.row, 'data-done': isDone(routine) || undefined })}
      cells={cells}
      actions={actions}
      addRow={
        !view.groupColumn || groupedByCategory
          ? (group) => <AddRoutineRow categoryId={groupedByCategory && group?.key ? group.key : null} projectId={projectId ?? null} groupName={group?.label ?? 'les routines'} />
          : undefined
      }
      selectionLabel={(count) => `${routinesLabel(count)} ${plural(count, 'sélectionnée')}`}
      selectionActions={selectionActions}
    />
  );
}
