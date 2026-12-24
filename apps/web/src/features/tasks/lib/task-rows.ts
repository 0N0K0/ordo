import { subtaskProgress } from './subtask-progress';
import { commentTotal } from '../../comments/components/comment-column';
import { readTaskHours, type TaskColumn } from '@ordo/shared';
import { parisToday } from '../../../lib/dates';
import { taskHoursText } from './task-hours-text';

/** What a task is sorted by: a column, or its number. */
type TaskSortKey = TaskColumn | 'number';
import type { EventOccurrence } from '../../calendar/api';
import type { Task } from '../api';
import type { TaskContext } from '../hooks/use-task-context';
import { beneficiaryNames } from '../../beneficiaries/hooks/use-beneficiaries';
import { collator } from '../../../lib/text';
import { eventAssigneeNames } from './export';

type SortValue = string | number | null;

/**
 * Value a task is sorted by; null (empty) always goes last.
 * @param {Task} task Task.
 * @param {TaskSortKey} column Sort key (column id or number).
 * @param {TaskContext} context Task context.
 * @returns {SortValue} Comparable value.
 */
export function sortValue(task: Task, column: TaskSortKey, context: TaskContext): SortValue {
  switch (column) {
    case 'number':
      return task.number;
    case 'label':
      return task.label;
    case 'project':
      return context.projectLabel(task.projectId);
    case 'status':
      return task.statusId ? (context.statusById.get(task.statusId)?.position ?? null) : null;
    case 'priority':
      return task.priorityId ? (context.priorityById.get(task.priorityId)?.position ?? null) : null;
    case 'type':
      return task.typeId ? (context.typeById.get(task.typeId)?.position ?? null) : null;
    case 'beneficiaries':
      return beneficiaryNames(task, context).sort(collator.compare)[0] ?? null;
    case 'minDate':
      // The one it goes by (`effectiveTask`): its own, else its parent's, milestone's, project's or sprint's.
      return task.effectiveMinDate || null;
    case 'location':
      return task.location || null;
    case 'hours':
      return taskHoursText(readTaskHours(task.hours), parisToday()) || null;
    case 'subtasks':
      return context.childrenOf(task.id).length || null;
    case 'progress': {
      // Share of the sub-tasks closed (the drafts aside).
      const { done, total } = subtaskProgress(task, context);
      return total ? done / total : null;
    }
    case 'slots':
    case 'timer':
    case 'alarms':
    case 'shopping':
      return null;
    case 'assignees': {
      const names = task.assigneeIds.map((id) => context.contributorById.get(id)?.name ?? '').sort(collator.compare);
      return names[0] ?? null;
    }
    case 'categories': {
      const names = task.categoryIds.map((id) => context.categoryById.get(id)?.label ?? '').sort(collator.compare);
      return names[0] ?? null;
    }
    case 'effort':
      return task.effort;
    case 'trackedTime':
      return task.trackedSeconds;
    case 'startDate':
      return task.startDate;
    case 'endDate':
      return task.endDate;
    case 'deadline':
      // Its real « Échéance » (`dueDay`), as the lists sort and group it.
      return task.dueDay;
    case 'parent':
      return task.parentId ? (context.taskById.get(task.parentId)?.number ?? null) : null;
    case 'milestone': {
      // In the milestone order chosen by the user.
      return task.milestoneId ? (context.milestoneRank.get(task.milestoneId) ?? null) : null;
    }
    case 'sprint': {
      // The earliest of its sprints.
      const keys = task.sprintIds
        .map((id) => context.sprintById.get(id))
        .filter((sprint) => sprint !== undefined)
        .map((sprint) => `${sprint.startDate} ${sprint.label}`)
        .sort();
      return keys[0] ?? null;
    }
    case 'blockedBy':
      return task.blockedByIds.length || null;
    case 'blocking':
      return task.blockingIds.length || null;
    case 'related':
      return task.relatedIds.length || null;
    case 'comments':
      // A description counts as a comment; 0 is a count, not empty.
      return commentTotal(task.commentCount, task.description);
    case 'createdAt':
      return task.createdAt;
    case 'updatedAt':
      return task.updatedAt;
  }
}

/**
 * Value an event is sorted by: its title, project, people, time, comments and dates; null for what only tasks have.
 * @param {EventOccurrence} event Occurrence.
 * @param {TaskSortKey} column Sort key.
 * @param {TaskContext} context Task context.
 * @param {number} [comments] Its comments (its description counting as one). Optional. Default = 0.
 * @returns {SortValue} Comparable value.
 */
export function eventSortValue(event: EventOccurrence, column: TaskSortKey, context: TaskContext, comments = 0): SortValue {
  switch (column) {
    case 'trackedTime':
      return event.trackedSeconds;
    case 'comments':
      return comments;
    case 'label':
      return event.label;
    case 'project':
      return event.projectId ? context.projectLabel(event.projectId) : null;
    case 'assignees':
      return eventAssigneeNames(event, context).sort(collator.compare)[0] ?? null;
    case 'startDate':
      return `${event.startDate} ${event.startTime ?? ''}`.trim();
    case 'endDate':
      return `${event.endDate} ${event.endTime ?? ''}`.trim();
    case 'location':
      return event.location || null;
    default:
      return null;
  }
}
