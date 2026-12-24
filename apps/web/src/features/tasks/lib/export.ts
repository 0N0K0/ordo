import { subtaskProgress } from './subtask-progress';
import { commentTotal } from '../../comments/components/comment-column';
import { formatDuration, printedDay, readTaskHours, type TaskColumn } from '@ordo/shared';
import { parisToday } from '../../../lib/dates';
import { taskHoursText } from './task-hours-text';
import type { EventOccurrence } from '../../calendar/api';
import type { Task } from '../api';
import type { TaskContext } from '../hooks/use-task-context';
import { EVENT_STATES, eventState, eventWhen } from './event-format';
import * as fmt from '../../../lib/format';
import { beneficiaryNames } from '../../beneficiaries/hooks/use-beneficiaries';
import { taskNumbered } from '../hooks/use-task-context';
import { taskShortRef } from '../../../components/markdown/remark-references';

/** Columns of the tasks whose cells hold several values (people, categories, sprints, linked tasks). */
export const TASK_MULTI_COLUMNS = ['assignees', 'beneficiaries', 'categories', 'sprint', 'subtasks', 'blockedBy', 'blocking', 'related'] as const satisfies readonly TaskColumn[];
export type TaskMultiColumn = (typeof TASK_MULTI_COLUMNS)[number];

/**
 * Whether a column of the tasks holds several values.
 * @param {TaskColumn} column Column.
 * @returns {boolean} It does.
 */
export const isMultiColumn = (column: TaskColumn): column is TaskMultiColumn => (TASK_MULTI_COLUMNS as readonly TaskColumn[]).includes(column);

/**
 * Names of the people of a list of contributors.
 * @param {readonly string[]} ids Contributors.
 * @param {TaskContext} context Task context.
 * @returns {string[]} Names.
 */
const contributorNames = (ids: readonly string[], context: TaskContext): string[] =>
  ids
    .map((id) => context.contributorById.get(id))
    .filter((contributor) => contributor !== undefined)
    .map(context.contributorName);

/**
 * Values of a cell of a task holding several (its text joins them by « , »).
 * @param {Task} task Task.
 * @param {TaskMultiColumn} column Column.
 * @param {TaskContext} context Task context.
 * @returns {string[]} Values.
 */
export function taskValues(task: Task, column: TaskMultiColumn, context: TaskContext): string[] {
  // Linked tasks: "#12" in the project of the task, with their project otherwise (numbers are per project).
  const numbers = (ids: string[]) =>
    ids
      .map((id) => context.taskById.get(id))
      .filter((other) => other !== undefined)
      .map((other) => taskShortRef(other, task.projectId, context.projectLabel(other.projectId)));
  switch (column) {
    case 'beneficiaries':
      return beneficiaryNames(task, context);
    case 'assignees':
      return contributorNames(task.assigneeIds, context);
    case 'categories':
      return task.categoryIds.map((id) => context.categoryById.get(id)?.label).filter((label): label is string => Boolean(label));
    case 'sprint':
      return task.sprintIds
        .map((id) => {
          const sprint = context.sprintById.get(id);
          return sprint ? context.sprintLabel(sprint) : undefined;
        })
        .filter((label): label is string => Boolean(label));
    case 'subtasks':
      return context.childrenOf(task.id).map((child) => taskNumbered(child));
    case 'blockedBy':
      return numbers(task.blockedByIds);
    case 'blocking':
      return numbers(task.blockingIds);
    case 'related':
      return numbers(task.relatedIds);
  }
}

/**
 * Names of the assignees of an event: its contributors, then the relations assigned to it (named as beneficiaries are).
 * @param {EventOccurrence} event Occurrence.
 * @param {TaskContext} context Task context.
 * @returns {string[]} Names.
 */
export const eventAssigneeNames = (event: EventOccurrence, context: TaskContext): string[] =>
  beneficiaryNames({ beneficiaryIds: event.contributorIds, beneficiaryRelationIds: event.relationIds }, context);

/**
 * Values of a cell of an event holding several (its people; none elsewhere).
 * @param {EventOccurrence} event Occurrence.
 * @param {TaskMultiColumn} column Column.
 * @param {TaskContext} context Task context.
 * @returns {string[]} Values.
 */
export function eventValues(event: EventOccurrence, column: TaskMultiColumn, context: TaskContext): string[] {
  if (column === 'beneficiaries') return beneficiaryNames(event, context);
  if (column === 'assignees') return eventAssigneeNames(event, context);
  return [];
}

/**
 * Text of a task cell (several values joined by « , », `taskValues`).
 * @param {Task} task Task.
 * @param {TaskColumn} column Column.
 * @param {TaskContext} context Task context.
 * @returns {string} Text.
 */
export function taskCell(task: Task, column: TaskColumn, context: TaskContext): string {
  if (isMultiColumn(column)) return taskValues(task, column, context).join(', ');
  switch (column) {
    case 'label':
      return taskNumbered(task);
    case 'project':
      return context.projectLabel(task.projectId);
    case 'status':
      return (task.statusId && context.statusById.get(task.statusId)?.label) || '';
    case 'priority':
      return (task.priorityId && context.priorityById.get(task.priorityId)?.label) || '';
    case 'type':
      return (task.typeId && context.typeById.get(task.typeId)?.label) || '';
    case 'effort':
      return task.effort === null ? '' : fmt.number(task.effort);
    case 'trackedTime':
      return task.trackedSeconds > 0 ? formatDuration(task.trackedSeconds) : '';
    case 'startDate':
      return task.startDate ? printedDay(task.startDate) : '';
    case 'endDate':
      return task.endDate ? printedDay(task.endDate) : '';
    case 'deadline':
      return task.effectiveDeadline ? printedDay(task.effectiveDeadline) : '';
    case 'minDate':
      return task.effectiveMinDate ? fmt.exportDay(task.effectiveMinDate) : '';
    case 'slots':
      return '';
    case 'location':
      return task.location ?? '';
    case 'hours':
      return taskHoursText(readTaskHours(task.hours), parisToday());
    case 'timer':
      return '';
    case 'progress': {
      const { done, total } = subtaskProgress(task, context);
      return total ? `${done} / ${total}` : '';
    }
    case 'alarms':
    case 'shopping':
      return '';
    case 'parent': {
      const parent = task.parentId ? context.taskById.get(task.parentId) : undefined;
      return parent ? context.taskLabel(parent, task.projectId) : '';
    }
    case 'milestone': {
      const milestone = task.milestoneId ? context.milestoneById.get(task.milestoneId) : undefined;
      return milestone ? context.milestoneLabel(milestone) : '';
    }
    case 'comments': {
      // A description counts as a comment.
      const count = commentTotal(task.commentCount, task.description);
      return fmt.count(count);
    }
    case 'createdAt':
      return fmt.exportDay(task.createdAt);
    case 'updatedAt':
      return fmt.exportDay(task.updatedAt);
  }
}

/**
 * Text of an event cell (title, project, people, status, tracked time, comments, dates; empty elsewhere).
 * @param {EventOccurrence} event Occurrence.
 * @param {TaskColumn} column Column.
 * @param {TaskContext} context Task context.
 * @param {number} [comments] Its comments (its description counting as one). Optional. Default = 0.
 * @returns {string} Text.
 */
export function eventCell(event: EventOccurrence, column: TaskColumn, context: TaskContext, comments = 0): string {
  switch (column) {
    case 'comments':
      return fmt.count(comments);
    case 'label':
      return event.location ? `${event.label} (${event.location})` : event.label;
    case 'project':
      return event.projectId ? context.projectLabel(event.projectId) : '';
    case 'beneficiaries':
    case 'assignees':
      return eventValues(event, column, context).join(', ');
    case 'status':
      return EVENT_STATES[eventState(event, Date.now())].label;
    case 'trackedTime':
      return event.trackedSeconds ? formatDuration(event.trackedSeconds) : '';
    case 'startDate':
      return eventWhen(event, 'start', true);
    case 'endDate':
      return eventWhen(event, 'end', true);
    case 'location':
      return event.location ?? '';
    default:
      return '';
  }
}
