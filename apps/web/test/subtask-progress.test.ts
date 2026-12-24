import { describe, expect, it } from 'vitest';
import type { Task } from '../src/features/tasks/api';
import { subtaskProgress } from '../src/features/tasks/lib/subtask-progress';

/**
 * A sub-task of the tests.
 * @param {boolean} closed Closed.
 * @param {boolean} draft A draft.
 * @returns {Task} Task.
 */
const child = (closed: boolean, draft: boolean) => ({ id: `${closed}-${draft}`, closed, draft }) as Task;

describe('subtaskProgress: « Avancement » of a task', () => {
  it('counts the sub-tasks closed among those that are not drafts', () => {
    const children = [child(true, false), child(false, false), child(true, true), child(false, true)];
    const context = { childrenOf: () => children, isClosed: (task: Task) => task.closed };
    expect(subtaskProgress({ id: 'p' } as Task, context)).toEqual({ done: 1, total: 2 });
    expect(subtaskProgress({ id: 'p' } as Task, { ...context, childrenOf: () => [child(false, true)] })).toEqual({ done: 0, total: 0 });
  });
});
