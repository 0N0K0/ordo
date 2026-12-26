import { withoutDrafts } from '../../../lib/drafts';
import type { Task } from '../api';
import type { TaskContext } from '../hooks/use-task-context';

/** Progress of the sub-tasks of a task: those closed among those that count. */
export interface SubtaskProgress {
  done: number;
  total: number;
}

/**
 * « Avancement » of a task: its sub-tasks closed among its sub-tasks, the drafts aside (they count nowhere). The one
 * count of the column, its sort and export, the label cell and the panel.
 * @param {Task} task Task.
 * @param {Pick<TaskContext, 'childrenOf' | 'isClosed'>} context Task context.
 * @returns {SubtaskProgress} Closed and counted; total 0: no progress.
 */
export function subtaskProgress(task: Task, context: Pick<TaskContext, 'childrenOf' | 'isClosed'>): SubtaskProgress {
  const counted = withoutDrafts(context.childrenOf(task.id));
  return { done: counted.filter((child) => context.isClosed(child)).length, total: counted.length };
}
