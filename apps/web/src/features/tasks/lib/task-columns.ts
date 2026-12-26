import { commentTotal } from '../../comments/components/comment-column';
import { itemChoices } from '../../../components/items/item-look';
import { beneficiaryKeys } from '../../beneficiaries/hooks/use-beneficiaries';
import { eventAssigneeKeys } from '../../beneficiaries/lib/relation-choices';
import { personKey } from '../../../components/people/people-keys';
import {
  DEFAULT_HIDDEN_COLUMNS,
  ME,
  conditionReferences,
  readSlotCondition,
  TASK_COLUMNS,
  TASK_STATUS_CATEGORIES,
  TASK_STATUS_CATEGORY_LABELS,
  TASK_CLOSE_REASON_LABELS,
  TASK_CLOSE_REASONS,
  type TaskColumn,
  type FilterGroupOf,
  type TableViewConfig,
  type TaskStatusCategory,
  type TaskCloseReason,
  lineageOf,
  relativeSprintIds,
  sprintFilterValues,
  isTaskOverdue,
  printedDay,
} from '@ordo/shared';
import { BADGE_COLUMN, LATE_GROUP_LABELS, SECONDS_COLUMN, WARNING_YES_ICONS, type ColumnChoice, type ColumnFilter, type DataColumn, type YesNoIcons, type YesNoLabels } from '../../../components/data-table/table/data-table';
import { filterRows } from '../../../components/data-table/table/table-engine';
import { booleanColumn } from '../../../components/data-table/table/boolean-column';
import { draftColumn } from '../../../components/data-table/table/draft-column';
import { GITHUB_STATE_BADGES } from '../../github/lib/task-github-state';
import { stateColumn, type ColumnState } from '../../../components/data-table/table/state-column';
import { FEEDBACK_COLORS } from '../../../components/feedback/feedback-colors';
import type { EventOccurrence } from '../../calendar/api';
import type { Task } from '../api';
import { type TaskContext, taskNumber } from '../hooks/use-task-context';
import { BULK_EDITABLE_COLUMNS, COLUMN_LABELS, COLUMN_SIZES, LOCKED_COLUMNS } from './columns-meta';
import { eventCell, eventValues, isMultiColumn, taskCell, taskValues } from './export';
import { eventSortValue, sortValue } from './task-rows';
import { parisDay } from '../../../lib/dates';
import { unarchived } from '../../../lib/archive';
import { taggedKey } from '../../../lib/tagged-key';
import { documentsColumn } from '../../documents/lib/documents-column';

/** Names of the two sides of « Faisable maintenant » (its groups, the sections of the home card): yes first. */
export const DOABLE_GROUP_LABELS = { yes: 'Maintenant', no: 'Plus tard' } as const;

/**
 * Kinds of the columns of the tasks that are not a text (their alignment): a badge or a button alone (status, priority,
 * type, alarms, chrono), a number, a duration; the dates and the yes / no come from their filter.
 */
const COLUMN_KINDS: Partial<Record<TaskColumn, Pick<DataColumn<TaskTableRow>, 'numeric' | 'align' | 'formatTotal' | 'exportTotal'>>> = {
  status: BADGE_COLUMN,
  priority: BADGE_COLUMN,
  type: BADGE_COLUMN,
  alarms: BADGE_COLUMN,
  timer: BADGE_COLUMN,
  effort: { numeric: true },
  comments: { numeric: true },
  trackedTime: SECONDS_COLUMN,
};

/** Row of the task table: a task, or a calendar event listed with them (read only). */
export type TaskTableRow = { kind: 'task'; key: string; task: Task } | { kind: 'event'; key: string; event: EventOccurrence };

/** What some task filters need that the tasks do not hold. */
interface TaskColumnExtras {
  /** Tasks that can be done now (their slot rule, the events of their people). */
  doableIds?: ReadonlySet<string>;
  /** Tasks with a shopping list. */
  shoppingTaskIds?: ReadonlySet<string>;
  /** Active alerts by task. */
  alarmCounts?: ReadonlyMap<string, number>;
  /** Calendar schedules a slot condition can name. */
  slotSchedules?: ColumnChoice[];
  /** Comments by occurrence of the events listed (their key). */
  eventComments?: ReadonlyMap<string, number>;
}

/**
 * Colours of the categories of the statuses, those of the statuses an empty workspace is given: to do gray, in progress
 * blue, done green; cancelled gray, as a cancelled task is dimmed.
 */
const STATUS_CATEGORY_COLORS: Record<TaskStatusCategory, string> = { TODO: 'gray', IN_PROGRESS: FEEDBACK_COLORS.info, DONE: FEEDBACK_COLORS.success, CANCELLED: 'gray' };

/** Categories of the statuses, in their order, with their badges. */
const STATUS_CATEGORY_BADGES: ColumnState<TaskStatusCategory>[] = TASK_STATUS_CATEGORIES.map((id) => ({ id, label: TASK_STATUS_CATEGORY_LABELS.status[id], color: STATUS_CATEGORY_COLORS[id] }));

/** How a task is closed, with its badge: done green, cancelled gray (a cancelled task is dimmed). */
const CLOSE_REASON_BADGES: ColumnState<TaskCloseReason>[] = TASK_CLOSE_REASONS.map((id) => ({ id, label: TASK_CLOSE_REASON_LABELS[id], color: id === 'COMPLETED' ? FEEDBACK_COLORS.success : 'gray' }));

/**
 * Row of a task in the task table.
 * @param {Task} task Task.
 * @returns {TaskTableRow} Row.
 */
export const taskRow = (task: Task): Extract<TaskTableRow, { kind: 'task' }> => ({ kind: 'task', key: task.id, task });

/**
 * Rows of the task table made of tasks, in their manual order (then by number), as the table lists them.
 * @param {readonly Task[]} tasks Tasks.
 * @returns {TaskTableRow[]} Rows.
 */
export function taskTableRows(tasks: readonly Task[]): TaskTableRow[] {
  return [...tasks].sort((a, b) => a.position - b.position || (a.number ?? 0) - (b.number ?? 0)).map(taskRow);
}

/**
 * Whether a row of the task table is an archived task (left out until « Afficher les archivées » is on).
 * @param {TaskTableRow} row Row.
 * @returns {boolean} Archived task.
 */
export const isArchivedTaskRow = (row: TaskTableRow): boolean => row.kind === 'task' && row.task.archived;

/**
 * Whether a row of the task table is a draft task: shown, counted in no total of the footers.
 * @param {TaskTableRow} row Row.
 * @returns {boolean} A draft.
 */
export const isDraftTaskRow = (row: TaskTableRow): boolean => row.kind === 'task' && row.task.draft;

/**
 * Tasks kept by a filter in the words of the task table (its columns), a search in their texts, the archived ones
 * left out unless included; in their order.
 * @param {readonly Task[]} tasks Tasks.
 * @param {readonly DataColumn<TaskTableRow>[]} columns Columns of the tasks.
 * @param {{ filter: FilterGroupOf<string>, search?: string, includeArchived?: boolean }} query Filter, search, archived ones.
 * @param {string} today Today, YYYY-MM-DD.
 * @returns {Task[]} Tasks.
 */
export function matchTasks(
  tasks: readonly Task[],
  columns: readonly DataColumn<TaskTableRow>[],
  { filter, search = '', includeArchived = false }: { filter: FilterGroupOf<string>; search?: string; includeArchived?: boolean },
  today: string,
): Task[] {
  const rows = (includeArchived ? tasks : unarchived(tasks)).map(taskRow);
  return filterRows(rows, columns, { search, filter }, today).flatMap((row) => (row.kind === 'task' ? [row.task] : []));
}

/**
 * Whether a filter has a condition on a field (to load what it needs only then).
 * @param {FilterGroupOf<string> | null | undefined} group Filter.
 * @param {string} field Field.
 * @returns {boolean} It has.
 */
export function filterUses(group: FilterGroupOf<string> | null | undefined, field: string): boolean {
  return Boolean(group?.children.some((child) => (child.type === 'group' ? filterUses(child, field) : child.field === field)));
}

/**
 * Whether a view needs a column hidden by default (to load what it needs only then): its filter, its sort or its
 * grouping uses it, or the column is shown (shown once, it is in the column order and not hidden).
 * @param {Pick<TableViewConfig, 'filter' | 'sorting' | 'groupBy' | 'columnOrder' | 'hiddenColumns'> | null | undefined} config View.
 * @param {string} field Column hidden by default.
 * @returns {boolean} It needs it.
 */
export function viewUses(config: Pick<TableViewConfig, 'filter' | 'sorting' | 'groupBy' | 'columnOrder' | 'hiddenColumns'> | null | undefined, field: string): boolean {
  if (!config) return false;
  return (
    filterUses(config.filter, field) ||
    config.sorting.some((sort) => sort.id === field) ||
    config.groupBy === field ||
    (config.columnOrder.includes(field) && !config.hiddenColumns.includes(field))
  );
}

/** Key of the row of an event. */
export const eventRowKey = (event: EventOccurrence) => taggedKey('e', event.key);

/** Relative sprints a filter chooses: the current one, the previous and next one of each project tree, past ones, future ones. */
const SPRINT_TOKENS: ColumnChoice[] = [
  { value: 'current', label: 'Sprint en cours' },
  { value: 'previous', label: 'Sprint précédent' },
  { value: 'next', label: 'Sprint suivant' },
  { value: 'past', label: 'Sprints passés' },
  { value: 'future', label: 'Sprints à venir' },
];

/**
 * Columns of the task table, as on every table: shown, sorted, filtered (as the former views of the tasks: « Moi », a
 * project with its sub-projects, the relative sprints…), grouped (the projects as their tree), exported; the bulk ones
 * edited together on a selection of cells. An event fills the columns it has (title, project, people, state, time,
 * dates).
 * @param {TaskContext} context Task context.
 * @param {string} today Today, YYYY-MM-DD.
 * @param {TaskColumnExtras} [extras] What the tasks do not hold: those doable now, their alerts, their shopping, the
 *   kinds of slots, the comments of the events. Optional.
 * @returns {DataColumn<TaskTableRow>[]} Columns.
 */
export function taskColumns(context: TaskContext, today: string, extras: TaskColumnExtras = {}): DataColumn<TaskTableRow>[] {
  /**
   * Category of the status of a task (to do, in progress, done, cancelled).
   * @param {Task} task Task.
   * @returns {TaskStatusCategory | null} Category.
   */
  const categoryOf = (task: Task): TaskStatusCategory | null => (task.statusId ? ((context.statusById.get(task.statusId)?.category as TaskStatusCategory | undefined) ?? null) : null);
  // Relative sprints, from today.
  const sprints = context.sprints;
  const relative = relativeSprintIds(sprints, today, context.rootOf);
  const me = context.contributors.find((contributor) => contributor.isMe)?.id ?? null;
  /**
   * A project and the projects above it (a filter on a project keeps its sub-projects).
   * @param {string | null} projectId Project.
   * @returns {string[]} Ids.
   */
  const withParents = (projectId: string | null) => lineageOf(context.projectById, projectId).map((project) => project.id);
  const projectChoices = context.projectOptions(context.projects);
  const taskChoices = context.taskOptions(context.tasks);
  // Archived values keep their labels, the filter offers them only while in it (ColumnChoice.archived).
  const people = [{ value: ME, label: 'Moi' }, ...context.contributors.map((contributor) => ({ value: contributor.id, label: context.contributorName(contributor), archived: contributor.archived }))];
  /**
   * People of a row, with « Moi » for the user.
   * @param {string[]} ids Contributors.
   * @returns {string[]} Values.
   */
  const withMe = (ids: string[]) => (me && ids.includes(me) ? [...ids, ME] : ids);
  /**
   * Filter of a column on the tasks (and on the events for what they have).
   * @param {TaskColumn} id Column.
   * @returns {ColumnFilter<TaskTableRow> | false | undefined} Filter.
   */
  /**
   * Comments of a row, its description counting as one.
   * @param {TaskTableRow} row Row.
   * @returns {number} Number.
   */
  const commentsOf = (row: TaskTableRow): number =>
    row.kind === 'task' ? commentTotal(row.task.commentCount, row.task.description) : commentTotal(extras.eventComments?.get(row.event.key), row.event.description);
  const filterOf = (id: TaskColumn): ColumnFilter<TaskTableRow> | false | undefined => {
    const task = (row: TaskTableRow) => (row.kind === 'task' ? row.task : null);
    switch (id) {
      case 'project':
        return { kind: 'choices', value: (row) => withParents(row.kind === 'task' ? row.task.projectId : row.event.projectId), options: projectChoices };
      case 'status':
        return {
          kind: 'choice',
          value: (row) => task(row)?.statusId ?? null,
          options: itemChoices(context.statuses),
        };
      case 'priority':
        return {
          kind: 'choice',
          value: (row) => task(row)?.priorityId ?? null,
          options: itemChoices(context.priorities),
        };
      case 'type':
        return {
          kind: 'choice',
          value: (row) => task(row)?.typeId ?? null,
          options: itemChoices(context.types),
        };
      case 'assignees':
        // An event: its contributors, and the relations assigned to it (« r:<id> », as the beneficiaries).
        return {
          kind: 'choices',
          value: (row) => (row.kind === 'task' ? withMe(row.task.assigneeIds) : eventAssigneeKeys(withMe(row.event.contributorIds), row.event.relationIds)),
          options: people,
        };
      case 'categories':
        return {
          kind: 'choices',
          value: (row) => task(row)?.categoryIds ?? [],
          options: itemChoices(context.categories),
        };
      case 'milestone':
        return {
          kind: 'choice',
          value: (row) => task(row)?.milestoneId ?? null,
          options: context.milestones.map((milestone) => ({ value: milestone.id, label: context.milestoneLabel(milestone), archived: milestone.archived })),
        };
      case 'sprint':
        return {
          kind: 'choices',
          value: (row) => sprintFilterValues(task(row)?.sprintIds ?? [], relative),
          options: [...SPRINT_TOKENS, ...sprints.map((sprint) => ({ value: sprint.id, label: context.sprintLabel(sprint), archived: sprint.archived }))],
        };
      case 'parent':
        // Its parent and those above it: a filter on a task keeps its sub-tasks at every level.
        return {
          kind: 'choices',
          value: (row) => lineageOf(context.taskById, task(row)?.parentId).map((parent) => parent.id),
          options: taskChoices,
        };
      case 'blockedBy':
        return { kind: 'choices', value: (row) => task(row)?.blockedByIds ?? [], options: taskChoices };
      case 'blocking':
        return { kind: 'choices', value: (row) => task(row)?.blockingIds ?? [], options: taskChoices };
      case 'related':
        return { kind: 'choices', value: (row) => task(row)?.relatedIds ?? [], options: taskChoices };
      case 'beneficiaries':
        return {
          kind: 'choices',
          value: (row) => beneficiaryKeys(row.kind === 'task' ? row.task : row.event),
          options: context.contributors.map((contributor) => ({ value: personKey('contributor', contributor.id), label: contributor.name, archived: contributor.archived })),
        };
      case 'effort':
        return { kind: 'number', value: (row) => task(row)?.effort ?? null };
      case 'trackedTime':
        return { kind: 'number', value: (row) => (row.kind === 'task' ? row.task.trackedSeconds : row.event.trackedSeconds) / 3600 };
      case 'comments':
        return { kind: 'number', value: commentsOf };
      case 'startDate':
      case 'endDate':
        return { kind: 'date', value: (row) => (row.kind === 'task' ? (row.task[id] ?? null) : id === 'startDate' ? row.event.startDate : row.event.endDate) };
      case 'deadline':
      case 'minDate': {
        // The one it goes by (`effectiveTask`): its own, else its parent's, milestone's, project's or sprint's; the
        // « Échéance » by its real day (`dueDay`: moved back to the last day its « Horaires » allow).
        const field = id === 'deadline' ? 'dueDay' : 'effectiveMinDate';
        return { kind: 'date', value: (row) => (row.kind === 'task' && row.task[field] ? row.task[field] : null) };
      }
      case 'createdAt':
      case 'updatedAt':
        return { kind: 'date', value: (row) => (row.kind === 'task' ? parisDay(row.task[id]) : null) };
      case 'slots':
        // Schedules and kinds its condition names, on or out of them.
        return {
          kind: 'choices',
          value: (row) => (row.kind === 'task' ? conditionReferences(readSlotCondition(row.task.slotCondition)) : []),
          options: extras.slotSchedules ?? [],
        };
      case 'timer':
      case 'subtasks':
      case 'progress':
      case 'alarms':
      case 'shopping':
        return false;
      default:
        return undefined;
    }
  };
  // Groups of a row: its own values (not « Moi », the parent projects nor the relative sprints of the filters).
  const GROUP_VALUES: Partial<Record<TaskColumn, (row: TaskTableRow) => readonly string[]>> = {
    project: (row) => {
      const projectId = row.kind === 'task' ? row.task.projectId : row.event.projectId;
      return projectId ? [projectId] : [];
    },
    // An event: its relations too (« r:<id> », named by the choices of the filter).
    assignees: (row) => (row.kind === 'task' ? row.task.assigneeIds : eventAssigneeKeys(row.event.contributorIds, row.event.relationIds)),
    sprint: (row) => (row.kind === 'task' ? row.task.sprintIds : []),
  };
  const columns: DataColumn<TaskTableRow>[] = TASK_COLUMNS.map((id) => ({
    id,
    label: COLUMN_LABELS[id],
    size: COLUMN_SIZES[id],
    locked: LOCKED_COLUMNS.includes(id),
    // Tasks and events always have a title; a count or a time is never empty.
    required: id === 'label' || id === 'comments' || id === 'trackedTime',
    hiddenByDefault: DEFAULT_HIDDEN_COLUMNS.includes(id),
    bulk: BULK_EDITABLE_COLUMNS.includes(id),
    ...COLUMN_KINDS[id],
    sortValue: (row) => {
      const value = row.kind === 'task' ? sortValue(row.task, id, context) : eventSortValue(row.event, id, context, commentsOf(row));
      return typeof value === 'number' || typeof value === 'string' ? value : null;
    },
    text: (row) => (row.kind === 'task' ? taskCell(row.task, id, context) : eventCell(row.event, id, context, commentsOf(row))),
    // Several values (people, categories, sprints, linked tasks): one under the other where the table draws no cell of its own.
    values: isMultiColumn(id) ? (row: TaskTableRow) => (row.kind === 'task' ? taskValues(row.task, id, context) : eventValues(row.event, id, context)) : undefined,
    filter: filterOf(id),
    groupable: ['slots', 'hours', 'timer', 'subtasks', 'progress', 'alarms', 'shopping', 'comments'].includes(id) ? false : undefined,
    groupTree: id === 'project' ? context.projects.map((project) => ({ key: project.id, label: project.label, color: project.color ?? null, parentKey: project.parentId ?? null })) : undefined,
    groupValue: GROUP_VALUES[id],
  }));
  // Filters of their own, out of the columns (hidden until shown).
  // An event listed with the tasks is none of them: its cell stays empty, and « non » keeps it.
  const flag = (id: string, label: string, value: (task: Task) => boolean | null, groupLabels: YesNoLabels, icons?: YesNoIcons): DataColumn<TaskTableRow> =>
    booleanColumn<TaskTableRow>({
      id,
      label,
      size: 110,
      hiddenByDefault: true,
      groupLabels,
      icons,
      value: (row) => (row.kind === 'task' ? value(row.task) : false),
      blank: (row) => row.kind === 'event',
    });
  return [
    ...columns,
    {
      id: 'number',
      label: 'Numéro',
      size: 90,
      numeric: true,
      hiddenByDefault: true,
      groupable: false,
      sortValue: (row) => (row.kind === 'task' ? row.task.number : null),
      text: (row) => (row.kind === 'task' ? taskNumber(row.task) : ''),
      filter: { kind: 'number', value: (row) => (row.kind === 'task' ? row.task.number : null) },
    },
    // Its real « Échéance » (`dueDay`), apart from the one it goes by (the column « Échéance »): exported when shown.
    {
      id: 'dueDay',
      label: 'Échéance réelle',
      size: 130,
      hiddenByDefault: true,
      sortValue: (row) => (row.kind === 'task' ? row.task.dueDay : null),
      text: (row) => (row.kind === 'task' && row.task.dueDay ? printedDay(row.task.dueDay) : ''),
      filter: { kind: 'date', value: (row) => (row.kind === 'task' ? row.task.dueDay : null) },
    },
    {
      id: 'description',
      label: 'Description',
      size: 240,
      hiddenByDefault: true,
      groupable: false,
      text: (row) => (row.kind === 'task' ? (row.task.description ?? '') : (row.event.description ?? '')),
    },
    // The ID of its row in the last table imported into its project: read only, written by the import.
    {
      id: 'importRef',
      label: 'ID d’import',
      size: 110,
      hiddenByDefault: true,
      groupable: false,
      sortValue: (row) => (row.kind === 'task' ? row.task.importRef : null),
      text: (row) => (row.kind === 'task' ? (row.task.importRef ?? '') : ''),
    },
    documentsColumn<TaskTableRow>((row) => (row.kind === 'task' ? row.task : row.event)),
    flag('closed', 'Fermée', (task) => context.isClosed(task), { yes: 'Fermée', no: 'Ouverte' }),
    flag('overdue', 'En retard', (task) => isTaskOverdue(task, today), LATE_GROUP_LABELS, WARNING_YES_ICONS),
    flag('blocked', 'Bloquée', (task) => context.isBlocked(task), { yes: 'Bloquée', no: 'Libre' }, WARNING_YES_ICONS),
    // eslint-disable-next-line no-restricted-syntax -- a group name, not a count.
    flag('hasSubtasks', 'A des sous-tâches', (task) => context.childrenOf(task.id).length > 0, { yes: 'Avec sous-tâche(s)', no: 'Sans sous-tâche' }),
    flag('archived', 'Archivée', (task) => task.archived, { yes: 'Archivée', no: 'Active' }),
    // An event listed with the tasks is neither a draft nor active.
    draftColumn<TaskTableRow>({ value: (row) => (row.kind === 'task' ? row.task.draft : null), feminine: true }),
    // A closed task is neither doable now nor later.
    flag('doableNow', 'Faisable maintenant', (task) => (context.isClosed(task) ? null : (extras.doableIds?.has(task.id) ?? false)), DOABLE_GROUP_LABELS),
    flag('hasShopping', 'A des achats', (task) => extras.shoppingTaskIds?.has(task.id) ?? false, { yes: 'Avec liste d’achats', no: 'Sans liste d’achats' }),
    // eslint-disable-next-line no-restricted-syntax -- a group name, not a count.
    flag('hasAlarms', 'A des alarmes', (task) => (extras.alarmCounts?.get(task.id) ?? 0) > 0, { yes: 'Avec alarme(s)', no: 'Sans alarme' }),
    flag('hasComments', 'A des commentaires', (task) => commentTotal(task.commentCount, task.description) > 0, { yes: 'Commentée', no: 'Non commentée' }),
    stateColumn({
      id: 'statusCategory',
      label: 'Catégorie de statut',
      size: 140,
      hiddenByDefault: true,
      states: STATUS_CATEGORY_BADGES,
      value: (row) => (row.kind === 'task' ? categoryOf(row.task) : null),
    }),
    // How a closed task was closed: done or cancelled (empty while open).
    stateColumn({ id: 'closeReason', label: 'Fermeture', size: 120, hiddenByDefault: true, states: CLOSE_REASON_BADGES, value: (row) => (row.kind === 'task' ? row.task.closeReason : null) }),
    // On GitHub or not, in a project tree linked to a board (empty outside one).
    stateColumn({ id: 'github', label: 'GitHub', size: 170, hiddenByDefault: true, states: GITHUB_STATE_BADGES, value: (row) => (row.kind === 'task' ? (row.task.githubState ?? null) : null) }),
  ];
}
