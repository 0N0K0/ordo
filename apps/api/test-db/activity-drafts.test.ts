import { beforeEach, describe, expect, it } from 'vitest';
import type { Request, Response } from 'express';
import { prisma } from '../src/db';
import { ARCHIVED_MESSAGE } from '../src/services/core/archive';
import { setDraft } from '../src/services/workspaces/drafts';
import { addTaskBlock, bulkDeleteTasks, bulkTransferTasks, bulkUpdateTasks, createTask, duplicateTask, setTaskArchived, setTasksClosed } from '../src/services/tasks/tasks';
import { taskDoability } from '../src/services/tasks/task-doability';
import { bulkDeleteRoutines, bulkSetRoutinesArchived, bulkSetRoutinesDone, bulkUpdateRoutines, DRAFT_TICK_MESSAGE, setRoutineDone, updateRoutine } from '../src/services/routines/routines';
import { parisAt, projectFactory, routineFactory, rule, taskFactory } from '../prisma/fixtures/factories';
import { schema } from '../src/graphql/schema';
import type { Context } from '../src/graphql/context';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { execute, parse } from '../test/schema-graphql';
import { freezeAt, freshWorkspace } from './database';

// A draft counts nowhere (`docs/business-rules/cross-cutting/drafts.md`, « Où un brouillon ne compte pas »): out of
// the occurrences of the routines (agenda, « Ma journée »), of their groups and their ticks, of « Faisable maintenant »,
// of the rules of the tasks; read only through an archived parent on every path; a draft along with a parent it loses
// (deleted, left in another project) a draft on its own, along with it again when an undo of the move puts it back.

let workspace: WorkspaceScope;

/** A signed-in request of the workspace (the session is only checked to be there). */
const context = { req: {} as Request, res: {} as Response, session: {} as Context['session'], enteredWorkspace: null } satisfies Context;

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/**
 * Runs a query of the schema in the workspace, refused on any error.
 * @param {string} source Query.
 * @param {Record<string, unknown>} [variables] Variables. Optional.
 * @returns {Promise<T>} Its data.
 */
async function query<T>(source: string, variables: Record<string, unknown> = {}): Promise<T> {
  const result = await inWorkspace(async () => execute({ schema, document: parse(source), variableValues: variables, contextValue: context }));
  expect(result.errors).toBeUndefined();
  return result.data as T;
}

/**
 * Routines with an occurrence in a day, as the agenda and « Ma journée » read them.
 * @param {string} day Day.
 * @returns {Promise<string[]>} Their ids.
 */
const routinesOn = async (day: string): Promise<string[]> =>
  (await query<{ routineOccurrences: { routineId: string }[] }>('query ($day: Date!) { routineOccurrences(from: $day, to: $day, dayList: true) { routineId } }', { day })).routineOccurrences.map((item) => item.routineId);

/**
 * `draft` and `draftByCascade` of a task or a routine.
 * @param {'task' | 'routine'} model Model.
 * @param {string} id Element.
 * @returns {Promise<[boolean, boolean]>} Its state.
 */
async function draftState(model: 'task' | 'routine', id: string): Promise<[boolean, boolean]> {
  const row = model === 'task' ? await prisma.task.findUniqueOrThrow({ where: { id } }) : await prisma.routine.findUniqueOrThrow({ where: { id } });
  return [row.draft, row.draftByCascade];
}

/** Every day from Monday 2 November 2026. */
const DAILY = { startDate: '2026-11-02', recurrence: rule({ frequency: 'DAILY' }) };

beforeEach(async () => {
  // Thursday 5 November 2026, 09:00.
  freezeAt(parisAt('2026-11-05', 9));
  workspace = await freshWorkspace();
});

describe('routines en brouillon', () => {
  it('a draft has no occurrence (agenda, « Ma journée »), makes no group of its parent, and is not ticked', async () => {
    const { active, draft, parent } = await inWorkspace(async () => {
      const parent = await routineFactory.create({ label: 'Maison', ...DAILY });
      const draft = await routineFactory.create({ label: 'Arroser', ...DAILY, parentId: parent.id });
      const active = await routineFactory.create({ label: 'Courrier', ...DAILY });
      await setDraft('ROUTINE', [draft.id], true);
      return { active, draft, parent };
    });
    const day = await routinesOn('2026-11-05');
    expect(day).toContain(active.id);
    expect(day).not.toContain(draft.id);
    // Its only sub-routine a draft: the parent is an ordinary routine, listed and ticked.
    expect(day).toContain(parent.id);
    const { routines } = await query<{ routines: { id: string; hasSubRoutines: boolean }[] }>('{ routines { id hasSubRoutines } }');
    expect(routines.find((item) => item.id === parent.id)?.hasSubRoutines).toBe(false);
    await inWorkspace(async () => {
      await expect(setRoutineDone(draft.id, true)).rejects.toThrow(DRAFT_TICK_MESSAGE);
      // Ticked with others: left aside.
      expect(await bulkSetRoutinesDone([draft.id, active.id], true)).toBe(1);
      expect(await prisma.routineCheck.count({ where: { routineId: draft.id } })).toBe(0);
      await setRoutineDone(parent.id, true);
    });
  });

  it('a draft under an archived parent is read only on the bulk changes; a sub-routine along with its deleted parent is a draft on its own', async () => {
    await inWorkspace(async () => {
      const parent = await routineFactory.create({ label: 'Jardin', ...DAILY });
      const draft = await routineFactory.create({ label: 'Tailler', ...DAILY, parentId: parent.id });
      await setDraft('ROUTINE', [draft.id], true);
      await bulkSetRoutinesArchived([parent.id], true);
      await expect(bulkUpdateRoutines([draft.id], { priorityId: null })).rejects.toThrow(ARCHIVED_MESSAGE);

      const top = await routineFactory.create({ label: 'Semaine', ...DAILY });
      const child = await routineFactory.create({ label: 'Lessive', ...DAILY, parentId: top.id });
      await setDraft('ROUTINE', [top.id], true);
      expect(await draftState('routine', child.id)).toEqual([true, true]);
      await bulkDeleteRoutines([top.id], false);
      expect(await draftState('routine', child.id)).toEqual([true, false]);
    });
  });
});

describe('tâches en brouillon', () => {
  it('a draft is never « Faisable maintenant »', async () => {
    await inWorkspace(async () => {
      const active = await taskFactory.create({ label: 'Appeler' });
      const draft = await createTask({ label: 'Esquisse' }, true);
      const doable = (await taskDoability(null)).map((item) => item.id);
      expect(doable).toContain(active.id);
      expect(doable).not.toContain(draft.id);
    });
  });

  it('no rule applies to a draft, and a draft sub-task does not hold « Sous-tâches toutes fermées »', async () => {
    await inWorkspace(async () => {
      const priority = await prisma.taskPriority.create({ data: { label: 'Haute', color: '#e03131', position: 0 } });
      await prisma.taskAutomation.create({ data: { label: 'Fermée', color: '#40c057', trigger: { event: 'CLOSED' }, actions: [{ kind: 'SET', field: 'PRIORITY', value: priority.id }] } });
      await prisma.taskAutomation.create({ data: { label: 'Toutes fermées', color: '#40c057', trigger: { event: 'SUBTASKS_CLOSED' }, actions: [{ kind: 'SET', field: 'PRIORITY', value: priority.id }] } });
      const draft = await createTask({ label: 'Esquisse' }, true);
      const active = await taskFactory.create({ label: 'Appeler' });
      await setTasksClosed([draft.id, active.id], true);
      expect((await prisma.task.findUniqueOrThrow({ where: { id: draft.id } })).priorityId).toBeNull();
      expect((await prisma.task.findUniqueOrThrow({ where: { id: active.id } })).priorityId).toBe(priority.id);

      const parent = await taskFactory.create({ label: 'Déménager' });
      const done = await taskFactory.create({ label: 'Cartons', parentId: parent.id });
      await createTask({ label: 'Plantes', parentId: parent.id }, true);
      await setTasksClosed([done.id], true);
      expect((await prisma.task.findUniqueOrThrow({ where: { id: parent.id } })).priorityId).toBe(priority.id);
    });
  });

  it('a draft under an archived parent is read only on every path', async () => {
    await inWorkspace(async () => {
      const parent = await taskFactory.create({ label: 'Parent' });
      const draft = await createTask({ label: 'Esquisse', parentId: parent.id }, true);
      const other = await taskFactory.create({ label: 'Autre' });
      await setTaskArchived(parent.id, true);
      await expect(setTasksClosed([draft.id], true)).rejects.toThrow(ARCHIVED_MESSAGE);
      await expect(bulkUpdateTasks([draft.id], { priorityId: null })).rejects.toThrow(ARCHIVED_MESSAGE);
      await expect(bulkTransferTasks([draft.id], null)).rejects.toThrow(ARCHIVED_MESSAGE);
      await expect(addTaskBlock(draft.id, other.id)).rejects.toThrow(ARCHIVED_MESSAGE);
      await expect(duplicateTask(draft.id, false)).rejects.toThrow(ARCHIVED_MESSAGE);
      await expect(createTask({ label: 'Sous', parentId: draft.id }, true)).rejects.toThrow(ARCHIVED_MESSAGE);
    });
  });

  it('a sub-task drafted along with a parent it loses (deleted, left in another project) is a draft on its own', async () => {
    await inWorkspace(async () => {
      const parent = await taskFactory.create({ label: 'Parent' });
      const child = await taskFactory.create({ label: 'Enfant', parentId: parent.id });
      await setDraft('TASK', [parent.id], true);
      await bulkDeleteTasks([parent.id], false);
      expect(await draftState('task', child.id)).toEqual([true, false]);

      // Under a draft grandparent: a draft along with it, still; a sub-task selected with its parent: its own children
      // go under the nearest ancestor kept.
      const grand = await taskFactory.create({ label: 'Grand-parent' });
      const middle = await taskFactory.create({ label: 'Milieu', parentId: grand.id });
      const lower = await taskFactory.create({ label: 'Bas', parentId: middle.id });
      const lowest = await taskFactory.create({ label: 'Tout en bas', parentId: lower.id });
      await setDraft('TASK', [grand.id], true);
      await bulkDeleteTasks([middle.id, lower.id], false);
      expect(await prisma.task.findUniqueOrThrow({ where: { id: lowest.id } })).toMatchObject({ parentId: grand.id, draft: true, draftByCascade: true });

      const project = await projectFactory.create();
      const other = await projectFactory.create();
      const top = await taskFactory.create({ label: 'Haut', projectId: project.id });
      const sub = await taskFactory.create({ label: 'Bas', projectId: project.id, parentId: top.id });
      await setDraft('TASK', [top.id], true);
      // The sub-task alone to another project: it loses its parent.
      await bulkTransferTasks([sub.id], other.id);
      expect(await prisma.task.findUniqueOrThrow({ where: { id: sub.id } })).toMatchObject({ parentId: null, draft: true, draftByCascade: false });
      await setDraft('TASK', [top.id], false);
      expect(await draftState('task', sub.id)).toEqual([true, false]);
    });
  });
});

describe('annulation d’un déplacement', () => {
  it('gives a sub-task or a sub-routine moved out of the draft it was along with back as a draft along with it', async () => {
    /**
     * `draft` and `draftByCascade` of a task, read in the workspace.
     * @param {string} id Task.
     * @returns {Promise<[boolean, boolean]>} Its state.
     */
    const stateOf = (id: string) => inWorkspace(() => draftState('task', id));
    const { parent, child, own } = await inWorkspace(async () => {
      const parent = await taskFactory.create({ label: 'Haut' });
      const child = await taskFactory.create({ label: 'Bas', parentId: parent.id });
      const own = await taskFactory.create({ label: 'À part', parentId: parent.id });
      // A draft on its own first: making its parent a draft leaves it so.
      await setDraft('TASK', [own.id], true);
      await setDraft('TASK', [parent.id], true);
      return { parent, child, own };
    });
    expect(await stateOf(child.id)).toEqual([true, true]);
    expect(await stateOf(own.id)).toEqual([true, false]);
    const move = 'mutation ($id: ID!, $parentId: ID, $restoring: Boolean, $draftByCascade: Boolean) { updateTask(id: $id, input: { parentId: $parentId }, restoring: $restoring, draftByCascade: $draftByCascade) { id draft draftByCascade } }';
    for (const task of [child, own]) await query(move, { id: task.id, parentId: null });
    expect(await stateOf(child.id)).toEqual([true, false]);
    // « Annuler »: each one as it was, along with its parent or on its own.
    const { updateTask } = await query<{ updateTask: { draft: boolean; draftByCascade: boolean } }>(move, { id: child.id, parentId: parent.id, restoring: true, draftByCascade: true });
    expect(updateTask).toMatchObject({ draft: true, draftByCascade: true });
    await query(move, { id: own.id, parentId: parent.id, restoring: true, draftByCascade: false });
    expect(await stateOf(own.id)).toEqual([true, false]);
    await inWorkspace(() => setDraft('TASK', [parent.id], false));
    expect(await stateOf(child.id)).toEqual([false, false]);
    expect(await stateOf(own.id)).toEqual([true, false]);

    await inWorkspace(async () => {
      const routine = await routineFactory.create({ label: 'Matin', ...DAILY });
      const sub = await routineFactory.create({ label: 'Café', ...DAILY, parentId: routine.id });
      await setDraft('ROUTINE', [routine.id], true);
      await bulkUpdateRoutines([sub.id], { parentId: null });
      expect(await draftState('routine', sub.id)).toEqual([true, false]);
      await updateRoutine(sub.id, routineFactory.build({ label: 'Café', ...DAILY, parentId: routine.id }), { restoring: true, draftByCascade: true });
      expect(await draftState('routine', sub.id)).toEqual([true, true]);
      await setDraft('ROUTINE', [routine.id], false);
      expect(await draftState('routine', sub.id)).toEqual([false, false]);

      // Its parent made active meanwhile: given back under it, it stays a draft on its own.
      const evening = await routineFactory.create({ label: 'Soir', ...DAILY });
      const tea = await routineFactory.create({ label: 'Tisane', ...DAILY, parentId: evening.id });
      await setDraft('ROUTINE', [evening.id], true);
      await bulkUpdateRoutines([tea.id], { parentId: null });
      await setDraft('ROUTINE', [evening.id], false);
      await updateRoutine(tea.id, routineFactory.build({ label: 'Tisane', ...DAILY, parentId: evening.id }), { restoring: true, draftByCascade: true });
      expect(await draftState('routine', tea.id)).toEqual([true, false]);
    });
  });
});
