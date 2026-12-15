import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LABEL_COLOR } from '@ordo/shared';
import { prisma } from '../src/db';
import { createMilestone } from '../src/services/tasks/milestones';
import { taskAutomations } from '../src/services/tasks/task-automations';
import { taskPriorities } from '../src/services/tasks/task-labels';
import { bulkTransferTasks, undoTaskTransfer, updateTask } from '../src/services/tasks/tasks';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, projectFactory, taskFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// Two fields of a task saved at once (`docs/business-rules/activities/task-automations.md`, « Enchaînements »): with an
// active rule, a label (no rule watches it) is saved without waiting for the other writes; it never writes back the
// inherited fields it read, so a priority of its own chosen meanwhile stays its own. Without any rule, two saves of two
// inheritable fields (`docs/business-rules/activities/tasks.md`, « Héritage ») run one after the other: each reads the
// inherited fields the other one has just written; a label waits for none, and the undo of a transfer takes its turn
// before its transaction (a save in turn never waits for a row it holds).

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

/**
 * Whether a write is over within a while (`'done'`), or still waiting then (`'waiting'`).
 * @param {Promise<unknown>} write Write.
 * @param {number} ms While, in milliseconds.
 * @returns {Promise<'done' | 'waiting'>} Its state then.
 */
const within = (write: Promise<unknown>, ms: number): Promise<'done' | 'waiting'> =>
  Promise.race([write.then(() => 'done' as const), new Promise<'waiting'>((resolve) => setTimeout(() => resolve('waiting'), ms))]);

/**
 * Holds the writes of a task giving it a priority (`prisma.task.update`, out of any transaction) until a promise is over.
 * @param {string} priorityId Priority whose writes are held.
 * @param {Promise<unknown>} until Promise released on.
 * @returns {Promise<void>} Over once such a write is held.
 */
function holdPriorityWrites(priorityId: string, until: Promise<unknown>): Promise<void> {
  const write = prisma.task.update.bind(prisma.task);
  let held: () => void = () => undefined;
  const holding = new Promise<void>((resolve) => {
    held = resolve;
  });
  vi.spyOn(prisma.task, 'update').mockImplementation(((args: Parameters<typeof prisma.task.update>[0]) => {
    if ((args.data as { priorityId?: string }).priorityId !== priorityId) return write(args);
    held();
    return until.then(() => write(args));
  }) as unknown as typeof prisma.task.update);
  return holding;
}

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

describe('a priority and a milestone of a sub-task saved at once, without any rule', () => {
  it('the milestone waits for the priority: both chosen stay its own', async () => {
    const project = await inWorkspace(() => projectFactory.create());
    const [high, low] = await inWorkspace(() => Promise.all([taskPriorities.create({ label: 'Haute', color: DEFAULT_LABEL_COLOR }), taskPriorities.create({ label: 'Basse', color: DEFAULT_LABEL_COLOR })]));
    const [opening, closing] = await inWorkspace(() => Promise.all([createMilestone({ projectId: project.id, label: 'Ouverture' }), createMilestone({ projectId: project.id, label: 'Clôture' })]));
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Salon', projectId: project.id, priorityId: high.id, milestoneId: opening.id }));
    const child = await inWorkspace(() => taskFactory.create({ label: 'Stand', parentId: parent.id }));
    expect((await inWorkspace(() => prisma.task.findUniqueOrThrow({ where: { id: child.id } }))).inheritedFields).toEqual(expect.arrayContaining(['PRIORITY', 'MILESTONE']));
    // The write of the priority held until the milestone save reaches its own write (or, waiting its turn, a while).
    const write = prisma.task.update.bind(prisma.task);
    let reached: () => void = () => undefined;
    const milestoneWrite = new Promise<void>((resolve) => {
      reached = resolve;
    });
    let held: () => void = () => undefined;
    const priorityHeld = new Promise<void>((resolve) => {
      held = resolve;
    });
    vi.spyOn(prisma.task, 'update').mockImplementation(((args: Parameters<typeof prisma.task.update>[0]) => {
      const data = args.data as { priorityId?: string; milestoneId?: string };
      if (data.milestoneId === closing.id) reached();
      if (data.priorityId !== low.id) return write(args);
      held();
      return Promise.race([milestoneWrite, new Promise((resolve) => setTimeout(resolve, 500))]).then(() => write(args));
    }) as unknown as typeof prisma.task.update);
    const priority = inWorkspace(() => updateTask(child.id, { priorityId: low.id }));
    await priorityHeld;
    await Promise.all([priority, inWorkspace(() => updateTask(child.id, { milestoneId: closing.id }))]);
    const saved = await inWorkspace(() => prisma.task.findUniqueOrThrow({ where: { id: child.id } }));
    expect(saved).toMatchObject({ priorityId: low.id, milestoneId: closing.id });
    expect(saved.inheritedFields).not.toContain('PRIORITY');
    expect(saved.inheritedFields).not.toContain('MILESTONE');
  });
});

describe('saves that wait for no turn, without any rule', () => {
  it('a label is saved while a priority, in turn, is held', async () => {
    const [low] = await inWorkspace(() => Promise.all([taskPriorities.create({ label: 'Basse', color: DEFAULT_LABEL_COLOR })]));
    const task = await inWorkspace(() => taskFactory.create({ label: 'Stand' }));
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const held = holdPriorityWrites(low.id, released);
    const priority = inWorkspace(() => updateTask(task.id, { priorityId: low.id }));
    await held;
    const state = await within(inWorkspace(() => updateTask(task.id, { label: 'Stand B' })), 5_000);
    release();
    await priority;
    expect(state).toBe('done');
    expect(await inWorkspace(() => prisma.task.findUniqueOrThrow({ where: { id: task.id } }))).toMatchObject({ label: 'Stand B', priorityId: low.id });
  });

  it('the undo of a transfer started while a priority, in turn, is held waits for it, then puts the sub-task back', async () => {
    const [garden, house] = await inWorkspace(() => Promise.all([projectFactory.create(), projectFactory.create()]));
    const [low] = await inWorkspace(() => Promise.all([taskPriorities.create({ label: 'Basse', color: DEFAULT_LABEL_COLOR })]));
    const parent = await inWorkspace(() => taskFactory.create({ label: 'Salon', projectId: garden.id }));
    const child = await inWorkspace(() => taskFactory.create({ label: 'Stand', parentId: parent.id }));
    const links = await inWorkspace(() => bulkTransferTasks([child.id], house.id));
    // The priority held a while: without its turn taken first, the undo would hold the row the priority waits for.
    const held = holdPriorityWrites(low.id, new Promise((resolve) => setTimeout(resolve, 300)));
    const priority = inWorkspace(() => updateTask(child.id, { priorityId: low.id }));
    await held;
    const undo = inWorkspace(() => undoTaskTransfer([{ ids: [child.id], projectId: garden.id }], links));
    expect(await within(Promise.all([priority, undo]), 10_000)).toBe('done');
    expect(await inWorkspace(() => prisma.task.findUniqueOrThrow({ where: { id: child.id } }))).toMatchObject({ parentId: parent.id, projectId: garden.id, priorityId: low.id });
  });
});
