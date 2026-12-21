/* eslint-disable no-restricted-syntax -- rows written past the services on purpose: the database alone is tried. */
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { createAccount } from '../src/services/treasury/treasury';
import { subscribeScheduleKind } from '../src/services/calendar/work-schedules';
import { ringAlarm } from '../src/services/tasks/alarm-rings';
import { startCountdown } from '../src/services/tasks/countdowns';
import { orderedPair } from '../src/services/core/relations';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { createEntry, EMPTY_ENTRY, routineFactory, taskFactory, workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace, withDisposableUser } from './database';

// Rules the database holds besides the services (`docs/data-model.md`): « one or the other » of the treasury, a loan
// always with a relation, one target of a list link and of a checklist, the multiplier of a list held by a list, one origin at most of a stock movement, a
// contact never a member, no details of its own on a contributor linked to a contact, one subscription to the
// schedules without type, no link of an item to itself, the workspace of a ring or a timer, exactly one target of a
// comment (a task included) and its GitHub link on a task's comment only, the pair of a symmetric link stored the smaller id first, the label of a calendar and of a place at the top
// unique in the workspace. The services refuse these
// first; the database is their safety net, tried here by writing past the services. Each refusal has its counterpart
// accepted: the same row with one of the two values only.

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

describe('« l’un ou l’autre » de la trésorerie', () => {
  it('refuses an entry with a client and a counterparty, keeps one of them', async () => {
    await inWorkspace(async () => {
      const accountId = (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;
      const entry = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-10-20', label: 'Achat', amount: -30, methodId: null });
      const client = await prisma.client.create({ data: { name: 'Société' } });
      const counterparty = await prisma.treasuryCounterparty.create({ data: { name: 'Boulangerie' } });
      await expect(prisma.treasuryEntry.update({ where: { id: entry.id }, data: { clientId: client.id, counterpartyId: counterparty.id } })).rejects.toThrow();
      await expect(prisma.treasuryEntry.update({ where: { id: entry.id }, data: { clientId: client.id } })).resolves.toBeTruthy();
      await expect(prisma.treasuryEntry.update({ where: { id: entry.id }, data: { clientId: null, counterpartyId: counterparty.id } })).resolves.toBeTruthy();
    });
  });

  it('refuses a line and a budget for a member and a relation, keeps one of them', async () => {
    await inWorkspace(async () => {
      const accountId = (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;
      const entry = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-10-20', label: 'Achat', amount: -30, methodId: null });
      const member = await prisma.contributor.create({ data: { name: 'Paul', handle: 'paul', teamMember: true } });
      const relation = await prisma.treasuryRelation.create({ data: { name: 'Léa' } });
      await expect(prisma.treasuryEntryLine.create({ data: { entryId: entry.id, value: -10, memberId: member.id, relationId: relation.id } })).rejects.toThrow();
      await expect(prisma.treasuryEntryLine.create({ data: { entryId: entry.id, value: -10, memberId: member.id } })).resolves.toBeTruthy();
      await expect(prisma.treasuryEntryLine.create({ data: { entryId: entry.id, value: -10, relationId: relation.id } })).resolves.toBeTruthy();
      const month = new Date('2026-10-01');
      await expect(prisma.treasuryBudget.create({ data: { month, amount: -100, memberId: member.id, relationId: relation.id } })).rejects.toThrow();
      await expect(prisma.treasuryBudget.create({ data: { month, amount: -100, memberId: member.id } })).resolves.toBeTruthy();
      await expect(prisma.treasuryBudget.create({ data: { month, amount: -100, relationId: relation.id } })).resolves.toBeTruthy();
    });
  });

  it('refuses a loan without a relation, keeps a loan with one and a line without one', async () => {
    await inWorkspace(async () => {
      const accountId = (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;
      const entry = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-10-20', label: 'Virement', amount: -30, methodId: null });
      const relation = await prisma.treasuryRelation.create({ data: { name: 'Léa' } });
      await expect(prisma.treasuryEntryLine.create({ data: { entryId: entry.id, value: -10, loan: true } })).rejects.toThrow();
      await expect(prisma.treasuryEntryLine.create({ data: { entryId: entry.id, value: -10, relationId: relation.id, loan: true } })).resolves.toBeTruthy();
      await expect(prisma.treasuryEntryLine.create({ data: { entryId: entry.id, value: -10 } })).resolves.toBeTruthy();
    });
  });

  it('refuses a settlement of no document, keeps one of exactly one', async () => {
    await inWorkspace(async () => {
      const accountId = (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;
      const entry = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-10-20', label: 'Règlement', amount: 100, methodId: null });
      const document = await prisma.importedDocument.create({ data: { type: 'INVOICE', number: 'F-1', issueDate: new Date('2026-10-01'), totalNet: 100, totalGross: 100 } });
      await expect(prisma.treasuryAllocation.create({ data: { entryId: entry.id, amount: 10 } })).rejects.toThrow();
      await expect(prisma.treasuryAllocation.create({ data: { entryId: entry.id, amount: 10, importedDocumentId: document.id } })).resolves.toBeTruthy();
    });
  });
});

describe('cible et origine', () => {
  it('refuses a list link and a checklist with no target or two, keeps one of a single target', async () => {
    await inWorkspace(async () => {
      const list = await prisma.list.create({ data: { label: 'Cartons' } });
      const task = await taskFactory.create();
      const routine = await routineFactory.create();
      await expect(prisma.listLink.create({ data: { listId: list.id } })).rejects.toThrow();
      await expect(prisma.listLink.create({ data: { listId: list.id, taskId: task.id, routineId: routine.id } })).rejects.toThrow();
      await expect(prisma.listLink.create({ data: { listId: list.id, taskId: task.id } })).resolves.toBeTruthy();
      await expect(prisma.listLink.create({ data: { listId: list.id, routineId: routine.id } })).resolves.toBeTruthy();
      const occurrenceDate = new Date('2026-10-01');
      await expect(prisma.checklist.create({ data: {} })).rejects.toThrow();
      await expect(prisma.checklist.create({ data: { taskId: task.id, routineId: routine.id, occurrenceDate } })).rejects.toThrow();
      await expect(prisma.checklist.create({ data: { taskId: task.id } })).resolves.toBeTruthy();
      await expect(prisma.checklist.create({ data: { routineId: routine.id, occurrenceDate } })).resolves.toBeTruthy();
    });
  });

  it('refuses a line of a list holding a list without multiplier, keeps it with one', async () => {
    await inWorkspace(async () => {
      const suitcase = await prisma.list.create({ data: { label: 'Valise' } });
      const kit = await prisma.list.create({ data: { label: 'Trousse' } });
      await expect(prisma.listItem.create({ data: { listId: suitcase.id, childListId: kit.id } })).rejects.toThrow(/ListItem_one_target_check/);
      await expect(prisma.listItem.create({ data: { listId: suitcase.id, childListId: kit.id, multiplier: 2 } })).resolves.toBeTruthy();
    });
  });

  it('refuses a stock movement of two origins, keeps one of each origin and one made by hand', async () => {
    await inWorkspace(async () => {
      const item = await prisma.shoppingProduct.create({ data: { label: 'Riz' } });
      const list = await prisma.list.create({ data: { label: 'Crêpes' } });
      const drive = await prisma.shoppingList.create({ data: { label: 'Drive' } });
      const bought = await prisma.shoppingItem.create({ data: { shoppingListId: drive.id, holderId: drive.id, label: 'Riz' } });
      await expect(prisma.stockMovement.create({ data: { productId: item.id, kind: 'PURCHASE', quantity: 1, listId: list.id, shoppingItemId: bought.id } })).rejects.toThrow();
      await expect(prisma.stockMovement.create({ data: { productId: item.id, kind: 'PURCHASE', quantity: 1, shoppingItemId: bought.id } })).resolves.toBeTruthy();
      await expect(prisma.stockMovement.create({ data: { productId: item.id, kind: 'CONSUMPTION', quantity: -1, listId: list.id } })).resolves.toBeTruthy();
      await expect(prisma.stockMovement.create({ data: { productId: item.id, kind: 'CORRECTION', quantity: 1 } })).resolves.toBeTruthy();
    });
  });
});

describe('lien d’un contributeur', () => {
  it('refuses a contact that is a member of the team, keeps a member and a contact apart', async () => {
    await inWorkspace(async () => {
      const client = await prisma.client.create({ data: { name: 'Société' } });
      const contact = await prisma.clientContact.create({ data: { clientId: client.id, firstName: 'Anne', lastName: 'Martin' } });
      await expect(prisma.contributor.create({ data: { name: 'Anne', handle: 'anne', teamMember: true, contactId: contact.id } })).rejects.toThrow();
      await expect(prisma.contributor.create({ data: { name: 'Anne', handle: 'anne', contactId: contact.id } })).resolves.toBeTruthy();
      await expect(prisma.contributor.create({ data: { name: 'Paul', handle: 'paul', teamMember: true } })).resolves.toBeTruthy();
    });
  });

  it('refuses details on a contributor linked to a contact, keeps them on one linked to nothing', async () => {
    await inWorkspace(async () => {
      const client = await prisma.client.create({ data: { name: 'Société' } });
      const contact = await prisma.clientContact.create({ data: { clientId: client.id, firstName: 'Anne', lastName: 'Martin' } });
      await expect(prisma.contributor.create({ data: { name: 'Anne', handle: 'anne', contactId: contact.id, birthDate: '1990-03-03' } })).rejects.toThrow();
      await expect(prisma.contributor.create({ data: { name: 'Anne', handle: 'anne', contactId: contact.id, phones: [{ label: '', number: '0600000000' }] } })).rejects.toThrow();
      await expect(prisma.contributor.create({ data: { name: 'Anne', handle: 'anne', contactId: contact.id } })).resolves.toBeTruthy();
      await expect(prisma.contributor.create({ data: { name: 'Paul', handle: 'paul', birthDate: '1990-03-03' } })).resolves.toBeTruthy();
    });
  });
});

describe('abonnement aux créneaux sans type', () => {
  it('keeps one, a second subscription refused by the database and taken as done by the service', async () => {
    const source = await workspaceOf('PERSO', 'Maison');
    await inWorkspace(async () => {
      const first = await subscribeScheduleKind(source.id, null);
      await expect(prisma.workScheduleSubscription.create({ data: { sourceWorkspaceId: source.id, typeId: null } })).rejects.toThrow();
      // Given back as shown (none when that workspace has no working hours), the second time as the first.
      expect(await subscribeScheduleKind(source.id, null)).toEqual(first);
      expect(first === null || (first.subscribed && first.typeId === null)).toBe(true);
      expect(await prisma.workScheduleSubscription.count({ where: { sourceWorkspaceId: source.id, typeId: null } })).toBe(1);
    });
  });
});

describe('lien d’un élément vers lui-même', () => {
  it('refuses a task blocking or related to itself, keeps those links between two tasks', async () => {
    await inWorkspace(async () => {
      const [task, other] = await taskFactory.createList(2);
      await expect(prisma.taskBlock.create({ data: { blockerId: task.id, blockedId: task.id } })).rejects.toThrow();
      await expect(prisma.taskRelation.create({ data: { taskAId: task.id, taskBId: task.id } })).rejects.toThrow();
      await expect(prisma.taskBlock.create({ data: { blockerId: task.id, blockedId: other.id } })).resolves.toBeTruthy();
      const [taskAId, taskBId] = orderedPair(task.id, other.id);
      await expect(prisma.taskRelation.create({ data: { taskAId, taskBId } })).resolves.toBeTruthy();
    });
  });

  it('refuses a routine depending on or related to itself, keeps those links between two routines', async () => {
    await inWorkspace(async () => {
      const [routine, other] = await routineFactory.createList(2);
      await expect(prisma.routineDependency.create({ data: { routineId: routine.id, requiredId: routine.id } })).rejects.toThrow();
      await expect(prisma.routineRelation.create({ data: { routineAId: routine.id, routineBId: routine.id } })).rejects.toThrow();
      await expect(prisma.routineDependency.create({ data: { routineId: routine.id, requiredId: other.id } })).resolves.toBeTruthy();
      const [routineAId, routineBId] = orderedPair(routine.id, other.id);
      await expect(prisma.routineRelation.create({ data: { routineAId, routineBId } })).resolves.toBeTruthy();
    });
  });
});

describe('paire d’un lien symétrique', () => {
  it('refuses a pair of tasks or of routines stored the larger id first, keeps it the smaller first', async () => {
    await inWorkspace(async () => {
      const [smallTask, largeTask] = orderedPair(...((await taskFactory.createList(2)).map((task) => task.id) as [string, string]));
      await expect(prisma.taskRelation.create({ data: { taskAId: largeTask, taskBId: smallTask } })).rejects.toThrow();
      await expect(prisma.taskRelation.create({ data: { taskAId: smallTask, taskBId: largeTask } })).resolves.toBeTruthy();
      const [smallRoutine, largeRoutine] = orderedPair(...((await routineFactory.createList(2)).map((routine) => routine.id) as [string, string]));
      await expect(prisma.routineRelation.create({ data: { routineAId: largeRoutine, routineBId: smallRoutine } })).rejects.toThrow();
      await expect(prisma.routineRelation.create({ data: { routineAId: smallRoutine, routineBId: largeRoutine } })).resolves.toBeTruthy();
    });
  });
});

describe('cible d’un commentaire', () => {
  it('refuses a comment with no target or two, keeps one on a single target (a mail included)', async () => {
    await inWorkspace(async () => {
      const routine = await routineFactory.create();
      const list = await prisma.shoppingList.create({ data: { label: 'Courses' } });
      await expect(prisma.comment.create({ data: { body: 'Rien' } })).rejects.toThrow();
      await expect(prisma.comment.create({ data: { body: 'Deux', routineId: routine.id, shoppingListId: list.id } })).rejects.toThrow();
      await expect(prisma.comment.create({ data: { body: 'Deux', shoppingListId: list.id, mailHeaderId: 'message@exemple.fr' } })).rejects.toThrow();
      await expect(prisma.comment.create({ data: { body: 'Routine', routineId: routine.id, occurrenceDate: new Date('2026-10-01') } })).resolves.toBeTruthy();
      await expect(prisma.comment.create({ data: { body: 'Liste', shoppingListId: list.id } })).resolves.toBeTruthy();
      await expect(prisma.comment.create({ data: { body: 'Mail', mailHeaderId: 'message@exemple.fr' } })).resolves.toBeTruthy();
    });
  });

  it('refuses a comment on a task and another item, keeps one on the task alone', async () => {
    await inWorkspace(async () => {
      const task = await taskFactory.create();
      const routine = await routineFactory.create();
      await expect(prisma.comment.create({ data: { body: 'Deux', taskId: task.id, routineId: routine.id, occurrenceDate: new Date('2026-10-01') } })).rejects.toThrow();
      await expect(prisma.comment.create({ data: { body: 'Tâche', taskId: task.id } })).resolves.toBeTruthy();
    });
  });

  it('refuses a GitHub link on the comment of another item than a task, keeps it on a task', async () => {
    await inWorkspace(async () => {
      const task = await taskFactory.create();
      const list = await prisma.shoppingList.create({ data: { label: 'Courses' } });
      await expect(prisma.comment.create({ data: { body: 'Liste', shoppingListId: list.id, githubCommentId: 'IC_1' } })).rejects.toThrow();
      await expect(prisma.comment.create({ data: { body: 'Liste', shoppingListId: list.id, githubAuthor: 'someone' } })).rejects.toThrow();
      await expect(prisma.comment.create({ data: { body: 'Tâche', taskId: task.id, githubCommentId: 'IC_1', githubBody: 'Tâche', githubAuthor: 'someone' } })).resolves.toBeTruthy();
    });
  });
});

describe('libellé unique d’un calendrier et d’un lieu du haut', () => {
  it('refuses a calendar label taken in the workspace (by an archived one too), keeps another case and another workspace', async () => {
    const label = 'Calendrier des contraintes';
    await inWorkspace(async () => {
      await prisma.calendar.create({ data: { label, color: '#228be6', archivedAt: new Date() } });
      await expect(prisma.calendar.create({ data: { label, color: '#228be6' } })).rejects.toThrow();
      await expect(prisma.calendar.create({ data: { label: label.toUpperCase(), color: '#228be6' } })).resolves.toBeTruthy();
    });
    const other = await workspaceOf('PERSO', 'Maison');
    await runInWorkspace({ id: other.id, kind: other.kind }, async () => {
      const calendar = await prisma.calendar.create({ data: { label, color: '#228be6' } });
      expect(calendar.label).toBe(label);
      await prisma.calendar.delete({ where: { id: calendar.id } });
    });
  });

  it('refuses a place at the top with a label taken by another one (archived too), keeps a zone of that label', async () => {
    await inWorkspace(async () => {
      const home = await prisma.place.create({ data: { label: 'Maison', archivedAt: new Date() } });
      await expect(prisma.place.create({ data: { label: 'Maison' } })).rejects.toThrow();
      await expect(prisma.place.create({ data: { label: 'Bureau' } })).resolves.toBeTruthy();
      await expect(prisma.place.create({ data: { label: 'Maison', parentId: home.id } })).resolves.toBeTruthy();
      await expect(prisma.place.create({ data: { label: 'Maison', parentId: home.id } })).rejects.toThrow();
    });
  });
});

describe('espace d’une sonnerie et d’un minuteur', () => {
  it('refuses an unknown workspace, keeps an existing one; deleted with its user', async () => {
    // A user of the test alone; its rings and timers go with it (cascade).
    await withDisposableUser('test-constraints', async (user) => {
      const ring = { key: 'tests:constraints', title: 'Rappel', lines: [], dueAt: new Date() };
      await expect(ringAlarm(user.id, { ...ring, workspaceId: 'inconnu' })).rejects.toThrow('Espace introuvable.');
      await expect(startCountdown(user.id, { seconds: 60, workspaceId: 'inconnu' })).rejects.toThrow('Espace introuvable.');
      expect((await ringAlarm(user.id, { ...ring, workspaceId: workspace.id })).workspaceId).toBe(workspace.id);
      expect((await startCountdown(user.id, { seconds: 60, workspaceId: workspace.id })).workspaceId).toBe(workspace.id);
    });
  });
});
