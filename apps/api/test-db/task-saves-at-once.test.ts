import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LABEL_COLOR } from '@ordo/shared';
import { prisma } from '../src/db';
import { taskAutomations } from '../src/services/tasks/task-automations';
import { taskPriorities } from '../src/services/tasks/task-labels';
import { updateTask } from '../src/services/tasks/tasks';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, taskFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Two fields of a task saved at once (`docs/business-rules/activities/task-automations.md`, « Enchaînements »): with an
// active rule, a label (no rule watches it) is saved without waiting for the other writes; it never writes back the
// inherited fields it read, so a priority of its own chosen meanwhile stays its own.

let workspace: WorkspaceScope;

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a label and a priority of a sub-task saved at once, with an active rule', () => {
  it('the label read before the priority is saved and written after it: the priority chosen stays its own', async () => {
    await inWorkspace(() => taskAutomations.create({ label: 'Archiver les tâches fermées', color: '#228be6', trigger: { event: 'CLOSED' }, actions: [{ kind: 'ARCHIVE' }] }));
    const [high, low] = await inWorkspace(() => Promise.all([taskPriorities.create({ label: 'Haute', color: DEFAULT_LABEL_COLOR }), taskPriorities.create({ label: 'Basse', color: DEFAULT_LABEL_COLOR })]));
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Salon', priorityId: high.id }));
    const child = await inWorkspace(() => taskFactory.create({ label: 'Stand', parentId: parent.id }));
    expect((await inWorkspace(() => prisma.task.findUniqueOrThrow({ where: { id: child.id } }))).inheritedFields).toContain('PRIORITY');
    // The write of the label held until the priority is saved: the label was read before it.
    const write = prisma.task.update.bind(prisma.task);
    let release: () => void = () => undefined;
    const priorityDone = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held: () => void = () => undefined;
    const labelHeld = new Promise<void>((resolve) => {
      held = resolve;
    });
    vi.spyOn(prisma.task, 'update').mockImplementation(((args: Parameters<typeof prisma.task.update>[0]) => {
      if ((args.data as { label?: string }).label !== 'Stand B') return write(args);
      held();
      return priorityDone.then(() => write(args));
    }) as unknown as typeof prisma.task.update);
    const label = inWorkspace(() => updateTask(child.id, { label: 'Stand B' }));
    await labelHeld;
    await inWorkspace(() => updateTask(child.id, { priorityId: low.id }));
    release();
    await label;
    const saved = await inWorkspace(() => prisma.task.findUniqueOrThrow({ where: { id: child.id } }));
    expect(saved).toMatchObject({ label: 'Stand B', priorityId: low.id });
    expect(saved.inheritedFields).not.toContain('PRIORITY');
  });
});
