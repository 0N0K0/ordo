import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { bulkDeleteTasks } from '../src/services/tasks/tasks';
import { bulkDeleteRoutines } from '../src/services/routines/routines';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { routineFactory, taskFactory } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';

// A deletion of several items of a tree (tasks, routines), the selection holding items nested in other selected ones:
// with their sub-trees, every sub-tree chosen goes once, the rest stays; alone, each selected item goes, its children
// not selected going up under its nearest parent kept (`docs/business-rules/activities/tasks.md`, suppression).

let workspace: WorkspaceScope;

beforeEach(async () => {
  workspace = await freshWorkspace();
});

/**
 * Runs a piece of work in the workspace of the test.
 * @param {() => Promise<T>} work Work.
 * @returns {Promise<T>} Result.
 */
const run = <T>(work: () => Promise<T>) => runInWorkspace(workspace, work);

/**
 * Tasks of the workspace, each with its parent, by label.
 * @returns {Promise<Record<string, string | null>>} Label of the parent (null: top level), by label.
 */
const taskTree = async (): Promise<Record<string, string | null>> => {
  const tasks = await prisma.task.findMany({ select: { label: true, parent: { select: { label: true } } } });
  return Object.fromEntries(tasks.map((task) => [task.label, task.parent?.label ?? null]));
};

/**
 * A tree of tasks: A › B › C, A › E, F › G, H.
 * @returns {Promise<Record<string, string>>} Ids by label.
 */
const tasks = async (): Promise<Record<string, string>> => {
  const a = await taskFactory.create({ label: 'A' });
  const b = await taskFactory.create({ label: 'B', parentId: a.id });
  const c = await taskFactory.create({ label: 'C', parentId: b.id });
  const e = await taskFactory.create({ label: 'E', parentId: a.id });
  const f = await taskFactory.create({ label: 'F' });
  const g = await taskFactory.create({ label: 'G', parentId: f.id });
  const h = await taskFactory.create({ label: 'H' });
  return { A: a.id, B: b.id, C: c.id, E: e.id, F: f.id, G: g.id, H: h.id };
};

describe('suppression de plusieurs éléments d’un arbre', () => {
  it('with their sub-trees: each sub-tree chosen goes once, an item already in one chosen too, the rest stays', async () => {
    await run(async () => {
      const ids = await tasks();
      await bulkDeleteTasks([ids.C, ids.A, ids.G, ids.B], true);
      expect(await taskTree()).toEqual({ F: null, H: null });
    });
  });

  it('alone: the selected items go, their children not selected go up under their nearest parent kept', async () => {
    await run(async () => {
      const ids = await tasks();
      await bulkDeleteTasks([ids.B, ids.A, ids.F], false);
      expect(await taskTree()).toEqual({ C: null, E: null, G: null, H: null });
    });
  });

  it('routines too, ids missing skipped, the count of those given that were deleted', async () => {
    await run(async () => {
      const top = await routineFactory.create({ label: 'Matin' });
      const sub = await routineFactory.create({ label: 'Café', parentId: top.id });
      const subSub = await routineFactory.create({ label: 'Moudre', parentId: sub.id });
      const other = await routineFactory.create({ label: 'Soir' });
      expect(await bulkDeleteRoutines([sub.id, top.id, 'cmissing0000000000000000'], true)).toBe(2);
      expect(await prisma.routine.count({ where: { id: { in: [top.id, sub.id, subSub.id] } } })).toBe(0);
      expect(await prisma.routine.count({ where: { id: other.id } })).toBe(1);
    });
  });
});
