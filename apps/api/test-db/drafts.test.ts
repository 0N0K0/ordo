import { beforeEach, describe, expect, it } from 'vitest';
import type { Request, Response } from 'express';
import { prisma } from '../src/db';
import { ARCHIVED_MESSAGE } from '../src/services/core/archive';
import { DRAFT_PARENT_MESSAGE } from '@ordo/shared';
import { DRAFT_ARCHIVED_MESSAGE, NOT_DRAFT } from '../src/services/core/drafts';
import { setDraft } from '../src/services/workspaces/drafts';
import { setArchived } from '../src/services/workspaces/archive';
import { createTask, setTaskArchived, updateTask } from '../src/services/tasks/tasks';
import { createRoutine } from '../src/services/routines/routines';
import { setProjectArchived } from '../src/services/projects/projects';
import { createList } from '../src/services/shopping/lists';
import { createAccount, createEntry as saveEntry, FORECAST_DRAFT_MESSAGE, updateEntry } from '../src/services/treasury/treasury';
import { EMPTY_ENTRY, projectFactory, routineFactory, taskFactory } from '../prisma/fixtures/factories';
import { schema } from '../src/graphql/schema';
import type { Context } from '../src/graphql/context';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { execute, parse } from '../test/schema-graphql';
import { freshWorkspace } from './database';

// Drafts (`docs/business-rules/cross-cutting/drafts.md`): the cascade of the tasks and routines both ways, an active
// sub-item refused under a draft, a draft never archived, the drafts left out of the archive of their parent (read
// only through it until it is restored), a draft of the treasury a forecast only (the database holds it too).

let workspace: WorkspaceScope;

beforeEach(async () => {
  workspace = await freshWorkspace();
});

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/**
 * A list, active or a draft.
 * @param {string} label Its label.
 * @param {boolean} [draft] A draft. Optional. Default = active.
 * @returns {Promise<{ id: string }>} List.
 */
const newList = (label: string, draft = false) => createList({ label, categoryIds: [], note: null, projectId: null }, draft);

/**
 * Draft state of tasks, by label.
 * @param {string[]} ids Tasks.
 * @returns {Promise<Record<string, [boolean, boolean]>>} `draft` and `draftByCascade` of each.
 */
const taskStates = async (ids: string[]): Promise<Record<string, [boolean, boolean]>> =>
  Object.fromEntries((await prisma.task.findMany({ where: { id: { in: ids } } })).map((task) => [task.label, [task.draft, task.draftByCascade]]));

describe('brouillons des tâches et des routines', () => {
  it('makes the sub-tasks drafts along with their parent, and active with it, not those drafts on their own', async () => {
    await inWorkspace(async () => {
      const parent = await taskFactory.create({ label: 'Parent' });
      const child = await taskFactory.create({ label: 'Enfant', parentId: parent.id });
      const grandchild = await taskFactory.create({ label: 'Petit-enfant', parentId: child.id });
      const own = await taskFactory.create({ label: 'Seule', parentId: parent.id });
      const under = await taskFactory.create({ label: 'Sous la seule', parentId: own.id });
      const ids = [parent.id, child.id, grandchild.id, own.id, under.id];
      await setDraft('TASK', [own.id], true);
      await setDraft('TASK', [parent.id], true);
      expect(await taskStates(ids)).toEqual({ Parent: [true, false], Enfant: [true, true], 'Petit-enfant': [true, true], Seule: [true, false], 'Sous la seule': [true, true] });
      // Under a draft, a sub-task is not made active alone.
      await expect(setDraft('TASK', [child.id], false)).rejects.toThrow(DRAFT_PARENT_MESSAGE);
      await setDraft('TASK', [parent.id], false);
      // A draft on its own keeps its sub-tasks drafts along with it.
      expect(await taskStates(ids)).toEqual({ Parent: [false, false], Enfant: [false, false], 'Petit-enfant': [false, false], Seule: [true, false], 'Sous la seule': [true, true] });
    });
  });

  it('makes active each task of a selection, one under another included; a refusal changes none of them', async () => {
    await inWorkspace(async () => {
      const parent = await taskFactory.create({ label: 'Parent' });
      const own = await taskFactory.create({ label: 'Seule', parentId: parent.id });
      const other = await taskFactory.create({ label: 'Autre' });
      await setDraft('TASK', [own.id], true);
      await setDraft('TASK', [parent.id, other.id], true);
      // The sub-task first in the selection: made active after its parent.
      await setDraft('TASK', [own.id, parent.id], false);
      expect(await taskStates([parent.id, own.id])).toEqual({ Parent: [false, false], Seule: [false, false] });
      await setDraft('TASK', [parent.id], true);
      // Its sub-task refused under the draft: the other one of the selection stays a draft too.
      await expect(setDraft('TASK', [other.id, own.id], false)).rejects.toThrow(DRAFT_PARENT_MESSAGE);
      expect(await taskStates([other.id])).toEqual({ Autre: [true, false] });
    });
  });

  it('refuses an active sub-item under a draft: created or moved there; a draft goes there', async () => {
    await inWorkspace(async () => {
      const parent = await createTask({ label: 'Préparer' }, true);
      await expect(createTask({ label: 'Active', parentId: parent.id })).rejects.toThrow(DRAFT_PARENT_MESSAGE);
      const draft = await createTask({ label: 'Esquisse', parentId: parent.id }, true);
      expect(draft.draft).toBe(true);
      const other = await taskFactory.create({ label: 'Ailleurs' });
      await expect(updateTask(other.id, { parentId: parent.id })).rejects.toThrow(DRAFT_PARENT_MESSAGE);

      const routine = await createRoutine({ ...routineFactory.build({ label: 'Bilan' }) }, null, true);
      await expect(routineFactory.create({ label: 'Sous-routine', parentId: routine.id })).rejects.toThrow(DRAFT_PARENT_MESSAGE);
      const sub = await createRoutine({ ...routineFactory.build({ label: 'Sous-esquisse', parentId: routine.id }) }, null, true);
      await setDraft('ROUTINE', [routine.id], false);
      // Its sub-routine was a draft on its own: it stays one.
      expect((await prisma.routine.findUniqueOrThrow({ where: { id: sub.id } })).draft).toBe(true);
    });
  });

  it('makes the sub-routines drafts along with their parent', async () => {
    await inWorkspace(async () => {
      const parent = await routineFactory.create({ label: 'Matin' });
      const child = await routineFactory.create({ label: 'Café', parentId: parent.id });
      await setDraft('ROUTINE', [parent.id], true);
      expect(await prisma.routine.findUniqueOrThrow({ where: { id: child.id } })).toMatchObject({ draft: true, draftByCascade: true });
      await setDraft('ROUTINE', [parent.id], false);
      expect(await prisma.routine.findUniqueOrThrow({ where: { id: child.id } })).toMatchObject({ ...NOT_DRAFT, draftByCascade: false });
    });
  });
});

describe('brouillons et archivage', () => {
  it('never archives a draft, and an archived element is not made a draft', async () => {
    await inWorkspace(async () => {
      const task = await createTask({ label: 'Idée' }, true);
      await expect(setTaskArchived(task.id, true)).rejects.toThrow(DRAFT_ARCHIVED_MESSAGE);
      const list = await newList('Valise', true);
      await expect(setArchived('LIST', [list.id], true)).rejects.toThrow(DRAFT_ARCHIVED_MESSAGE);
      const archived = await newList('Courses');
      await setArchived('LIST', [archived.id], true);
      await expect(setDraft('LIST', [archived.id], true)).rejects.toThrow(ARCHIVED_MESSAGE);
    });
  });

  it('leaves the drafts out of the archive of their parent task: read only through it until it is restored', async () => {
    await inWorkspace(async () => {
      const parent = await taskFactory.create({ label: 'Parent' });
      const active = await taskFactory.create({ label: 'Active', parentId: parent.id });
      const draft = await taskFactory.create({ label: 'Esquisse', parentId: parent.id });
      await setDraft('TASK', [draft.id], true);
      await setTaskArchived(parent.id, true);
      expect((await prisma.task.findUniqueOrThrow({ where: { id: active.id } })).archivedAt).not.toBeNull();
      expect(await prisma.task.findUniqueOrThrow({ where: { id: draft.id } })).toMatchObject({ draft: true, archivedAt: null });
      await expect(updateTask(draft.id, { label: 'Changé' })).rejects.toThrow(ARCHIVED_MESSAGE);
      await expect(setDraft('TASK', [draft.id], false)).rejects.toThrow(ARCHIVED_MESSAGE);
      await setTaskArchived(parent.id, false);
      expect((await updateTask(draft.id, { label: 'Changé' })).label).toBe('Changé');
    });
  });

  it('leaves the draft tasks of an archived project as they are', async () => {
    await inWorkspace(async () => {
      const project = await projectFactory.create();
      const draft = await createTask({ label: 'Esquisse', projectId: project.id }, true);
      await setProjectArchived(project.id, true);
      expect(await prisma.task.findUniqueOrThrow({ where: { id: draft.id } })).toMatchObject({ draft: true, archivedAt: null });
    });
  });
});

describe('brouillons de la trésorerie', () => {
  it('makes a forecast a draft, never an actual entry: refused by the service and by the database', async () => {
    await inWorkspace(async () => {
      const accountId = (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;
      const entry = { ...EMPTY_ENTRY, accountId, categoryIds: [], methodId: null, date: '2026-11-05', amount: -800 };
      const actual = await saveEntry({ ...entry, status: 'ACTUAL', label: 'Loyer payé' });
      await expect(setDraft('TREASURY_ENTRY', [actual.id], true)).rejects.toThrow(FORECAST_DRAFT_MESSAGE);
      await expect(saveEntry({ ...entry, status: 'ACTUAL', label: 'Autre' }, true)).rejects.toThrow(FORECAST_DRAFT_MESSAGE);
      const forecast = await saveEntry({ ...entry, status: 'FORECAST', label: 'Loyer' }, true);
      expect(forecast.draft).toBe(true);
      await expect(updateEntry(forecast.id, { status: 'ACTUAL' })).rejects.toThrow(FORECAST_DRAFT_MESSAGE);
      await expect(prisma.treasuryEntry.update({ where: { id: actual.id }, data: { draft: true } })).rejects.toThrow();
      await expect(prisma.treasuryEntry.update({ where: { id: forecast.id }, data: { archivedAt: new Date() } })).rejects.toThrow();
    });
  });
});

describe('mutation setDraft', () => {
  it('gives the elements back as saved, with their draft state', async () => {
    const list = await inWorkspace(() => newList('Valise'));
    const context = { req: {} as Request, res: {} as Response, session: {} as Context['session'], enteredWorkspace: null } satisfies Context;
    const result = await runInWorkspace(workspace, async () =>
      execute({ schema, document: parse('mutation ($ids: [ID!]!) { setDraft(kind: LIST, ids: $ids, draft: true) { items { ... on List { id label draft } } left { id message } } }'), variableValues: { ids: [list.id] }, contextValue: context }),
    );
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ setDraft: { items: [{ id: list.id, label: 'Valise', draft: true }], left: [] } });
  });
});
