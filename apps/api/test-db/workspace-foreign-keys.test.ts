/* eslint-disable no-restricted-syntax -- rows written past the services on purpose: the database alone is tried. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { inTransaction, prisma } from '../src/db';
import { startCountdown } from '../src/services/tasks/countdowns';
import { linkRows } from '../src/services/core/relations';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { calendarEventFactory, workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace, withDisposableUser } from './database';

// A row and the row its foreign key points at belong to the same workspace (`docs/data-model.md`): the database
// refuses a key pointing at a row of another workspace, whether the key is deleted with what it points at (a comment of
// a task) or emptied (a task of a project), and a key emptied at the deletion still empties. The services look the row
// up in the workspace first; the database is their safety net, tried here by writing past the services.

let workspace: WorkspaceScope;
let other: WorkspaceScope;
/** Rows written in the other workspace, deleted after each test. */
const written: { projects: string[]; accounts: string[]; routines: string[]; tasks: string[]; categories: string[]; contributors: string[] } = { projects: [], accounts: [], routines: [], tasks: [], categories: [], contributors: [] };

beforeEach(async () => {
  workspace = await freshWorkspace();
  const { id, kind } = await workspaceOf('PERSO', 'Maison');
  other = { id, kind };
});

afterEach(async () => {
  await runInWorkspace(other, async () => {
    await prisma.task.deleteMany({ where: { id: { in: written.tasks } } });
    await prisma.routine.deleteMany({ where: { id: { in: written.routines } } });
    await prisma.treasuryAccount.deleteMany({ where: { id: { in: written.accounts } } });
    await prisma.project.deleteMany({ where: { id: { in: written.projects } } });
    await prisma.category.deleteMany({ where: { id: { in: written.categories } } });
    await prisma.contributor.deleteMany({ where: { id: { in: written.contributors } } });
  });
  for (const rows of Object.values(written)) rows.length = 0;
});

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/**
 * A project of the other workspace.
 * @returns {Promise<string>} Its id.
 */
const otherProject = () =>
  runInWorkspace(other, async () => {
    const { id } = await prisma.project.create({ data: { label: `Projet d’ailleurs ${Date.now()}` } });
    written.projects.push(id);
    return id;
  });

/**
 * The message of a refusal by a foreign key holding the workspace.
 * @param {string} key Name of the key (`<Table>_<column>_workspaceId_fkey`).
 * @returns {RegExp} Its message.
 */
const refusedBy = (key: string) => new RegExp(key);

describe('activités', () => {
  it('refuses a task in a project of another workspace, keeps one in its own; the project deleted, the task stays without it', async () => {
    const elsewhere = await otherProject();
    await inWorkspace(async () => {
      await expect(prisma.task.create({ data: { label: 'Tâche', projectId: elsewhere } })).rejects.toThrow(refusedBy('Task_projectId_workspaceId_fkey'));
      const project = await prisma.project.create({ data: { label: 'Site' } });
      const task = await prisma.task.create({ data: { label: 'Tâche', projectId: project.id } });
      await prisma.project.delete({ where: { id: project.id } });
      expect((await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).projectId).toBeNull();
    });
  });

  it('refuses a comment on a task of another workspace, keeps one on its own; the task deleted, its comment goes', async () => {
    const elsewhere = await runInWorkspace(other, async () => {
      const { id } = await prisma.task.create({ data: { label: 'Tâche d’ailleurs' } });
      written.tasks.push(id);
      return id;
    });
    await inWorkspace(async () => {
      await expect(prisma.comment.create({ data: { body: 'Note', taskId: elsewhere } })).rejects.toThrow(refusedBy('Comment_taskId_workspaceId_fkey'));
      const task = await prisma.task.create({ data: { label: 'Tâche' } });
      const comment = await prisma.comment.create({ data: { body: 'Note', taskId: task.id } });
      await prisma.task.delete({ where: { id: task.id } });
      expect(await prisma.comment.findUnique({ where: { id: comment.id } })).toBeNull();
    });
  });
});

describe('catégories', () => {
  it('refuses a link of a task to a category of another workspace; a link written with the task gets its workspace, and goes with the task or the category', async () => {
    const elsewhere = await runInWorkspace(other, async () => {
      const { id } = await prisma.category.create({ data: { label: `Catégorie d’ailleurs ${Date.now()}` } });
      written.categories.push(id);
      return id;
    });
    await inWorkspace(async () => {
      await expect(prisma.task.create({ data: { label: 'Tâche', categories: { create: [{ categoryId: elsewhere }] } } })).rejects.toThrow(refusedBy('TaskCategory_categoryId_workspaceId_fkey'));
      const food = await prisma.category.create({ data: { label: 'Alimentation' } });
      const home = await prisma.category.create({ data: { label: 'Maison' } });
      const task = await prisma.task.create({ data: { label: 'Courses', categories: { create: [{ categoryId: food.id }, { categoryId: home.id }] } } });
      const market = await prisma.task.create({ data: { label: 'Marché', categories: { create: [{ categoryId: food.id }] } } });
      expect((await prisma.taskCategory.findMany({ where: { taskId: task.id } })).map((link) => link.workspaceId)).toEqual([workspace.id, workspace.id]);
      await prisma.task.delete({ where: { id: task.id } });
      expect(await prisma.taskCategory.count({ where: { taskId: task.id } })).toBe(0);
      await prisma.category.delete({ where: { id: food.id } });
      expect(await prisma.taskCategory.count({ where: { taskId: market.id } })).toBe(0);
    });
  });
});

describe('personnes', () => {
  it('refuses an assignee of another workspace on a task; an assignee and a beneficiary relation written with their rows go with the task or the person', async () => {
    const elsewhere = await runInWorkspace(other, async () => {
      const { id } = await prisma.contributor.create({ data: { name: 'Ailleurs', handle: `ailleurs-${Date.now()}` } });
      written.contributors.push(id);
      return id;
    });
    await inWorkspace(async () => {
      await expect(prisma.task.create({ data: { label: 'Tâche', assignees: linkRows('contributorId', [elsewhere]) } })).rejects.toThrow(refusedBy('TaskAssignee_contributorId_workspaceId_fkey'));
      const paul = await prisma.contributor.create({ data: { name: 'Paul', handle: `paul-${Date.now()}` } });
      const mamie = await prisma.treasuryRelation.create({ data: { name: `Mamie ${Date.now()}` } });
      const task = await prisma.task.create({ data: { label: 'Cadeau', assignees: linkRows('contributorId', [paul.id]), beneficiaryRelations: linkRows('relationId', [mamie.id]) } });
      const event = await calendarEventFactory.create({ label: 'Déjeuner' });
      await prisma.calendarEvent.update({ where: { id: event.id }, data: { contributors: linkRows('contributorId', [paul.id]) } });
      expect((await prisma.taskAssignee.findMany({ where: { taskId: task.id } })).map((link) => link.workspaceId)).toEqual([workspace.id]);
      await prisma.task.delete({ where: { id: task.id } });
      expect(await prisma.taskBeneficiaryRelation.count({ where: { taskId: task.id } })).toBe(0);
      await prisma.contributor.delete({ where: { id: paul.id } });
      expect(await prisma.calendarEventContributor.count({ where: { eventId: event.id } })).toBe(0);
    });
  });
});

describe('créations imbriquées et transactions', () => {
  it('gives the workspace of the row to the rows created through a key holding it, and empties a key in a transaction', async () => {
    await inWorkspace(async () => {
      const task = await prisma.task.create({ data: { label: 'Tâche', comments: { create: [{ body: 'Note' }] } }, include: { comments: true } });
      expect(task.comments.map((comment) => comment.workspaceId)).toEqual([workspace.id]);
      const list = await prisma.list.create({ data: { label: 'Valise', items: { createMany: { data: [{ label: 'Pull' }] } } }, include: { items: true } });
      expect(list.items.map((item) => item.workspaceId)).toEqual([workspace.id]);
      const project = await prisma.project.create({ data: { label: 'Site', tasks: { create: { label: 'Lot' } } }, include: { tasks: true } });
      await inTransaction(() => prisma.project.delete({ where: { id: project.id } }));
      expect((await prisma.task.findUniqueOrThrow({ where: { id: project.tasks[0].id } })).projectId).toBeNull();
    });
  });
});

describe('minuteur', () => {
  it('refuses a timer launched for an item without a workspace, or for an item of another workspace', async () => {
    await withDisposableUser('test-workspace-keys', async (user) => {
      const taskId = await inWorkspace(async () => (await prisma.task.create({ data: { label: 'Tâche' } })).id);
      await expect(prisma.countdown.create({ data: { userId: user.id, durationSeconds: 60, taskId } })).rejects.toThrow(/Countdown_item_workspace_check/);
      await expect(prisma.countdown.create({ data: { userId: user.id, durationSeconds: 60, taskId, workspaceId: other.id } })).rejects.toThrow(refusedBy('Countdown_taskId_workspaceId_fkey'));
      expect((await startCountdown(user.id, { seconds: 60, workspaceId: workspace.id, taskId })).taskId).toBe(taskId);
    });
  });
});

describe('tables de liaison', () => {
  it('refuses a task linked to a sprint or a time of another workspace, keeps links in its own', async () => {
    const elsewhere = await otherProject();
    const sprintId = await runInWorkspace(other, async () => (await prisma.sprint.create({ data: { label: 'Sprint d’ailleurs', startDate: new Date('2026-11-02'), endDate: new Date('2026-11-13'), projectId: elsewhere } })).id);
    await inWorkspace(async () => {
      const task = await prisma.task.create({ data: { label: 'Tâche' } });
      await expect(prisma.task.update({ where: { id: task.id }, data: { sprints: { create: [{ sprintId }] } } })).rejects.toThrow(refusedBy('TaskSprint_sprintId_workspaceId_fkey'));
      const time = await prisma.timeEntry.create({ data: { startedAt: new Date('2026-11-02T09:00:00Z') } });
      await expect(prisma.timeEntry.update({ where: { id: time.id }, data: { tasks: { create: [{ taskId: task.id }] } } })).resolves.toBeTruthy();
      expect(await prisma.taskTimeEntry.findMany({ select: { taskId: true, workspaceId: true } })).toEqual([{ taskId: task.id, workspaceId: workspace.id }]);
    });
  });
});

describe('approvisionnement', () => {
  it('refuses a shopping list and an order in a project of another workspace', async () => {
    const elsewhere = await otherProject();
    await inWorkspace(async () => {
      await expect(prisma.shoppingList.create({ data: { label: 'Courses', projectId: elsewhere } })).rejects.toThrow(refusedBy('ShoppingList_projectId_workspaceId_fkey'));
      await expect(prisma.shoppingOrder.create({ data: { id: 'commande-ailleurs', holderId: 'commande-ailleurs', date: new Date('2026-10-01'), projectId: elsewhere } })).rejects.toThrow(refusedBy('ShoppingOrder_projectId_workspaceId_fkey'));
    });
  });

  it('refuses an occurrence of a routine of another workspace on a shopping list', async () => {
    const routineId = await runInWorkspace(other, async () => {
      const { id } = await prisma.routine.create({ data: { label: 'Routine d’ailleurs', startDate: new Date('2026-10-01'), recurrence: { freq: 'DAILY', interval: 1 } } });
      written.routines.push(id);
      return id;
    });
    await inWorkspace(async () => {
      const list = await prisma.shoppingList.create({ data: { label: 'Courses' } });
      await expect(prisma.shoppingListRoutine.create({ data: { shoppingListId: list.id, routineId, date: new Date('2026-10-02') } })).rejects.toThrow(refusedBy('ShoppingListRoutine_routineId_workspaceId_fkey'));
    });
  });
});

describe('finances', () => {
  it('refuses a treasury entry and a collection account of a document on an account of another workspace', async () => {
    const accountId = await runInWorkspace(other, async () => {
      const { id } = await prisma.treasuryAccount.create({ data: { label: 'Compte d’ailleurs', openingDate: new Date('2026-10-01') } });
      written.accounts.push(id);
      return id;
    });
    await inWorkspace(async () => {
      await expect(prisma.treasuryEntry.create({ data: { accountId, status: 'ACTUAL', date: new Date('2026-10-20'), valueDate: new Date('2026-10-20'), label: 'Achat', amount: -30 } })).rejects.toThrow(refusedBy('TreasuryEntry_accountId_workspaceId_fkey'));
      await expect(
        prisma.importedDocument.create({ data: { type: 'INVOICE', number: 'F-1', issueDate: new Date('2026-10-01'), totalNet: 100, totalGross: 100, collectionAccountId: accountId } }),
      ).rejects.toThrow(refusedBy('ImportedDocument_collectionAccountId_workspaceId_fkey'));
    });
  });
});

describe('ressources', () => {
  it('refuses a mail search folder in a project of another workspace, keeps one in its own', async () => {
    const elsewhere = await otherProject();
    await inWorkspace(async () => {
      await expect(prisma.mailSearch.create({ data: { label: 'Devis', criteria: {}, projectId: elsewhere } })).rejects.toThrow(refusedBy('MailSearch_projectId_workspaceId_fkey'));
      const project = await prisma.project.create({ data: { label: 'Site' } });
      await expect(prisma.mailSearch.create({ data: { label: 'Devis', criteria: {}, projectId: project.id } })).resolves.toBeTruthy();
    });
  });
});

describe('transversal', () => {
  it('refuses a sub-project and a category under a parent of another workspace', async () => {
    const elsewhere = await otherProject();
    const categoryId = await runInWorkspace(other, async () => (await prisma.category.create({ data: { label: `Catégorie d’ailleurs ${Date.now()}` } })).id);
    try {
      await inWorkspace(async () => {
        await expect(prisma.project.create({ data: { label: 'Lot', parentId: elsewhere } })).rejects.toThrow(refusedBy('Project_parentId_workspaceId_fkey'));
        await expect(prisma.category.create({ data: { label: 'Sous-catégorie', parentId: categoryId } })).rejects.toThrow(refusedBy('Category_parentId_workspaceId_fkey'));
      });
    } finally {
      await runInWorkspace(other, () => prisma.category.delete({ where: { id: categoryId } }));
    }
  });
});
