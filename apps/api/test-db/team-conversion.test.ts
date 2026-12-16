import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { CONTRIBUTOR_ID, linkRows, RELATION_ID } from '../src/services/core/relations';
import { createAccount } from '../src/services/treasury/treasury';
import { createBudget } from '../src/services/treasury/treasury-budgets';
import { createCategory } from '../src/services/categories/categories';
import { addMember, deleteRelation, memberToRelation, relationToMember, saveRelation } from '../src/services/treasury/treasury-team';
import { addComment } from '../src/services/core/comments';
import { setArchived } from '../src/services/workspaces/archive';
import { birthdays } from '../src/services/calendar/birthdays';
import { peopleSettler } from '../src/services/routines/routines';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { calendarEventFactory, createEntry, EMPTY_ENTRY, parisAt, routineFactory, rule, taskFactory } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// A member made a relation and a relation made a member (`docs/business-rules/finances/treasury.md`, « Équipe ou
// foyer », « Relations »; `docs/business-rules/cross-cutting/people.md`): lines and budgets follow, loans unflagged,
// description and comments gone, a contributor created, « Moi » and an archived relation refused, the conditions
// citing the birthday following it without losing an occurrence.

let workspace: WorkspaceScope;

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

/**
 * Runs a piece of work in the workspace of the test.
 * @param {() => Promise<T>} work Work.
 * @returns {Promise<T>} Result.
 */
const run = <T>(work: () => Promise<T>) => runInWorkspace(workspace, work);

/**
 * An actual entry of −100 € split in two lines for a person, one of them a loan when it is a relation.
 * @param {{ memberId?: string, relationId?: string }} person Member or relation.
 * @returns {Promise<{ id: string }>} Entry.
 */
const splitFor = async (person: { memberId?: string; relationId?: string }) => {
  const account = await createAccount({ label: 'Courant', openingBalance: 0, openingDate: '2026-01-01' });
  return createEntry({
    ...EMPTY_ENTRY,
    accountId: account.id,
    status: 'ACTUAL',
    date: '2026-11-02',
    label: 'Virement',
    amount: -100,
    categoryIds: [],
    methodId: null,
    lines: [
      { label: 'Cadeau', mode: 'AMOUNT', value: -40, memberId: person.memberId ?? null, relationId: person.relationId ?? null, categoryIds: [], contextId: null },
      { label: 'Avance', mode: 'AMOUNT', value: -60, memberId: person.memberId ?? null, relationId: person.relationId ?? null, loan: Boolean(person.relationId), categoryIds: [], contextId: null },
    ],
  });
};

/**
 * A monthly budget of −200 € for a person.
 * @param {{ memberId?: string, relationId?: string }} person Member or relation.
 * @returns {Promise<{ id: string }>} Budget.
 */
const budgetFor = async (person: { memberId?: string; relationId?: string }) => {
  const category = await createCategory({ label: 'Cadeaux', parentId: null, forTreasury: true });
  return createBudget({ month: '2026-11', memberId: person.memberId ?? null, relationId: person.relationId ?? null, contextId: null, categoryIds: [category.id], amount: -200, repeatEvery: 1, repeatUntil: null });
};

describe('transformer un membre en relation', () => {
  it('creates the relation linked to the same contributor, with its details, lines and budgets', async () => {
    await run(async () => {
      const paul = await addMember({ name: 'Paul' });
      await prisma.contributor.update({ where: { id: paul.id }, data: { birthDate: '1990-05-04', emails: [{ label: '', address: 'paul@example.org' }] } });
      const entry = await splitFor({ memberId: paul.id });
      const budget = await budgetFor({ memberId: paul.id });
      const relation = await memberToRelation(paul.id, peopleSettler(false));
      expect(relation).toMatchObject({ name: 'Paul', contributorId: paul.id, birthDate: '1990-05-04', emails: [{ label: '', address: 'paul@example.org' }] });
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ teamMember: false, birthDate: null, emails: [] });
      const lines = await prisma.treasuryEntryLine.findMany({ where: { entryId: entry.id } });
      expect(lines.every((line) => line.relationId === relation.id && line.memberId === null && !line.loan)).toBe(true);
      expect(await prisma.treasuryBudget.findUniqueOrThrow({ where: { id: budget.id } })).toMatchObject({ memberId: null, relationId: relation.id });
      // One person, one birthday: the relation's, the contributor an alias of it.
      expect((await birthdays()).map((birthday) => [birthday.id, birthday.aliases])).toEqual([[`relation:${relation.id}`, [`contributor:${paul.id}`]]]);
    });
  });

  // « Moi » refused: covered by test/team-conversion.test.ts (a test workspace has no account of its own).
});

describe('transformer une relation en membre', () => {
  it('creates its contributor, moves its lines (no longer loans) and budgets, deletes it with its description and comments', async () => {
    await run(async () => {
      const mamie = await saveRelation(null, { name: 'Mamie', note: 'Garde les enfants.', contributorId: null, birthDate: '1950-03-12' });
      await addComment('RELATION', mamie.id, 'Appeler dimanche.');
      const entry = await splitFor({ relationId: mamie.id });
      const budget = await budgetFor({ relationId: mamie.id });
      const member = await relationToMember(mamie.id, peopleSettler(false));
      expect(member).toMatchObject({ name: 'Mamie', teamMember: true, birthDate: '1950-03-12' });
      const lines = await prisma.treasuryEntryLine.findMany({ where: { entryId: entry.id } });
      expect(lines.map((line) => [line.memberId, line.relationId, line.loan])).toEqual([
        [member.id, null, false],
        [member.id, null, false],
      ]);
      expect(await prisma.treasuryBudget.findUniqueOrThrow({ where: { id: budget.id } })).toMatchObject({ memberId: member.id, relationId: null });
      expect(await prisma.treasuryRelation.findUnique({ where: { id: mamie.id } })).toBeNull();
      expect(await prisma.comment.count({ where: { relationId: mamie.id } })).toBe(0);
    });
  });

  it('keeps the contributor of a relation that had one', async () => {
    await run(async () => {
      const paul = await addMember({ name: 'Paul' });
      const relation = await memberToRelation(paul.id);
      const member = await relationToMember(relation.id);
      expect(member).toMatchObject({ id: paul.id, teamMember: true });
      expect(await prisma.contributor.count({ where: { name: 'Paul' } })).toBe(1);
    });
  });

  it('leaves a single beneficiary and assignee where the relation and its contributor both were', async () => {
    await run(async () => {
      const paul = await addMember({ name: 'Paul' });
      const relation = await memberToRelation(paul.id);
      const task = await taskFactory.create({ label: 'Cadeau de Paul' });
      const event = await calendarEventFactory.create({ label: 'Déjeuner avec Paul' });
      // Both, as rows written before the rule of a single person: the relation and its contributor.
      await prisma.task.update({ where: { id: task.id }, data: { beneficiaries: linkRows('contributorId', [paul.id]), beneficiaryRelations: linkRows('relationId', [relation.id]) } });
      await prisma.calendarEvent.update({ where: { id: event.id }, data: { contributors: linkRows('contributorId', [paul.id]), relations: linkRows('relationId', [relation.id]) } });
      await relationToMember(relation.id);
      const savedTask = await prisma.task.findUniqueOrThrow({ where: { id: task.id }, include: { beneficiaries: CONTRIBUTOR_ID, beneficiaryRelations: RELATION_ID } });
      expect([savedTask.beneficiaries, savedTask.beneficiaryRelations]).toEqual([[{ contributorId: paul.id }], []]);
      const savedEvent = await prisma.calendarEvent.findUniqueOrThrow({ where: { id: event.id }, include: { contributors: CONTRIBUTOR_ID, relations: RELATION_ID } });
      expect([savedEvent.contributors, savedEvent.relations]).toEqual([[{ contributorId: paul.id }], []]);
    });
  });

  it('gives every row the relation is in or for its contributor instead, each domain in the same transaction', async () => {
    await run(async () => {
      const mamie = await saveRelation(null, { name: 'Mamie', note: null, contributorId: null });
      const relation = linkRows('relationId', [mamie.id]);
      const task = await taskFactory.create({ label: 'Cadeau de Mamie' });
      await prisma.task.update({ where: { id: task.id }, data: { beneficiaryRelations: relation } });
      const routine = await routineFactory.create({ label: 'Appeler Mamie', recurrence: rule({ frequency: 'DAILY' }) });
      await prisma.routine.update({ where: { id: routine.id }, data: { beneficiaryRelations: relation } });
      const lunch = await calendarEventFactory.create({ label: 'Déjeuner avec Mamie' });
      await prisma.calendarEvent.update({ where: { id: lunch.id }, data: { relations: relation } });
      const party = await calendarEventFactory.create({ label: 'Anniversaire de Mamie' });
      await prisma.calendarEvent.update({ where: { id: party.id }, data: { beneficiaryRelations: relation } });
      const product = await prisma.shoppingProduct.create({ data: { label: 'Thé', relations: relation } });
      const list = await prisma.shoppingList.create({ data: { label: 'Semaine' } });
      const item = await prisma.shoppingItem.create({ data: { shoppingListId: list.id, holderId: list.id, label: 'Fleurs', relations: relation } });
      const suitcase = await prisma.list.create({ data: { label: 'Valise' } });
      const listItem = await prisma.listItem.create({ data: { listId: suitcase.id, label: 'Gâteau', relations: relation } });
      const before = await Promise.all([
        prisma.task.findUniqueOrThrow({ where: { id: task.id } }),
        prisma.routine.findUniqueOrThrow({ where: { id: routine.id } }),
        prisma.calendarEvent.findUniqueOrThrow({ where: { id: lunch.id } }),
        prisma.shoppingProduct.findUniqueOrThrow({ where: { id: product.id } }),
      ]);
      const member = await relationToMember(mamie.id);
      // A person replaced is no change of the row: its time of last change kept.
      const after = await Promise.all([
        prisma.task.findUniqueOrThrow({ where: { id: task.id } }),
        prisma.routine.findUniqueOrThrow({ where: { id: routine.id } }),
        prisma.calendarEvent.findUniqueOrThrow({ where: { id: lunch.id } }),
        prisma.shoppingProduct.findUniqueOrThrow({ where: { id: product.id } }),
      ]);
      expect(after.map((row) => row.updatedAt)).toEqual(before.map((row) => row.updatedAt));
      const only = [{ contributorId: member.id }];
      expect(await prisma.task.findUniqueOrThrow({ where: { id: task.id }, select: { beneficiaries: CONTRIBUTOR_ID, beneficiaryRelations: RELATION_ID } })).toEqual({ beneficiaries: only, beneficiaryRelations: [] });
      expect(await prisma.routine.findUniqueOrThrow({ where: { id: routine.id }, select: { beneficiaries: CONTRIBUTOR_ID, beneficiaryRelations: RELATION_ID } })).toEqual({ beneficiaries: only, beneficiaryRelations: [] });
      // Taking part stays taking part, being a beneficiary stays being one.
      expect(await prisma.calendarEvent.findUniqueOrThrow({ where: { id: lunch.id }, select: { contributors: CONTRIBUTOR_ID, beneficiaries: CONTRIBUTOR_ID } })).toEqual({ contributors: only, beneficiaries: [] });
      expect(await prisma.calendarEvent.findUniqueOrThrow({ where: { id: party.id }, select: { contributors: CONTRIBUTOR_ID, beneficiaries: CONTRIBUTOR_ID } })).toEqual({ contributors: [], beneficiaries: only });
      expect(await prisma.shoppingProduct.findUniqueOrThrow({ where: { id: product.id }, select: { members: CONTRIBUTOR_ID } })).toEqual({ members: only });
      expect(await prisma.shoppingItem.findUniqueOrThrow({ where: { id: item.id }, select: { members: CONTRIBUTOR_ID } })).toEqual({ members: only });
      expect(await prisma.listItem.findUniqueOrThrow({ where: { id: listItem.id }, select: { members: CONTRIBUTOR_ID } })).toEqual({ members: only });
    });
  });

  it('leaves the contributor once on every row that had both it and the relation', async () => {
    await run(async () => {
      const paul = await addMember({ name: 'Paul' });
      const relation = await memberToRelation(paul.id);
      const both = { members: linkRows('contributorId', [paul.id]), relations: linkRows('relationId', [relation.id]) };
      const routine = await routineFactory.create({ label: 'Appeler Paul', recurrence: rule({ frequency: 'DAILY' }) });
      await prisma.routine.update({ where: { id: routine.id }, data: { beneficiaries: both.members, beneficiaryRelations: both.relations } });
      const party = await calendarEventFactory.create({ label: 'Anniversaire de Paul' });
      await prisma.calendarEvent.update({ where: { id: party.id }, data: { beneficiaries: both.members, beneficiaryRelations: both.relations } });
      const product = await prisma.shoppingProduct.create({ data: { label: 'Thé', ...both } });
      const list = await prisma.shoppingList.create({ data: { label: 'Semaine' } });
      const item = await prisma.shoppingItem.create({ data: { shoppingListId: list.id, holderId: list.id, label: 'Fleurs', ...both } });
      const suitcase = await prisma.list.create({ data: { label: 'Valise' } });
      const listItem = await prisma.listItem.create({ data: { listId: suitcase.id, label: 'Gâteau', ...both } });
      await relationToMember(relation.id);
      const only = [{ contributorId: paul.id }];
      expect(await prisma.routine.findUniqueOrThrow({ where: { id: routine.id }, select: { beneficiaries: CONTRIBUTOR_ID, beneficiaryRelations: RELATION_ID } })).toEqual({ beneficiaries: only, beneficiaryRelations: [] });
      expect(await prisma.calendarEvent.findUniqueOrThrow({ where: { id: party.id }, select: { beneficiaries: CONTRIBUTOR_ID, beneficiaryRelations: RELATION_ID } })).toEqual({ beneficiaries: only, beneficiaryRelations: [] });
      for (const saved of [
        await prisma.shoppingProduct.findUniqueOrThrow({ where: { id: product.id }, select: { members: CONTRIBUTOR_ID, relations: RELATION_ID } }),
        await prisma.shoppingItem.findUniqueOrThrow({ where: { id: item.id }, select: { members: CONTRIBUTOR_ID, relations: RELATION_ID } }),
        await prisma.listItem.findUniqueOrThrow({ where: { id: listItem.id }, select: { members: CONTRIBUTOR_ID, relations: RELATION_ID } }),
      ]) {
        expect(saved).toEqual({ members: only, relations: [] });
      }
    });
  });

  it('refuses an archived relation (restored first), nothing changed', async () => {
    await run(async () => {
      const mamie = await saveRelation(null, { name: 'Mamie', note: null, contributorId: null });
      await setArchived('TREASURY_RELATION', [mamie.id], true);
      await expect(relationToMember(mamie.id)).rejects.toThrow('Élément archivé');
      expect(await prisma.treasuryRelation.findUnique({ where: { id: mamie.id } })).not.toBeNull();
      expect(await prisma.contributor.count({ where: { name: 'Mamie' } })).toBe(0);
    });
  });

  it('makes the conditions citing its birthday cite the member’s, no occurrence lost', async () => {
    await run(async () => {
      const mamie = await saveRelation(null, { name: 'Mamie', note: null, contributorId: null, birthDate: '1950-11-12' });
      const onBirthday = { type: 'group' as const, id: 'g', combinator: 'and' as const, children: [{ type: 'condition' as const, id: 'c', field: 'schedules' as const, operator: 'in' as const, value: [`birthday:relation:${mamie.id}`] }] };
      const routine = await routineFactory.create({ label: 'Appeler Mamie', recurrence: rule({ frequency: 'DAILY' }), slotCondition: onBirthday });
      // Confirmation not given: it would be refused if an occurrence were lost.
      const member = await relationToMember(mamie.id, peopleSettler(false));
      const saved = await prisma.routine.findUniqueOrThrow({ where: { id: routine.id } });
      expect(JSON.stringify(saved.slotCondition)).toContain(`birthday:contributor:${member.id}`);
      expect(JSON.stringify(saved.slotCondition)).not.toContain(`birthday:relation:${mamie.id}`);
      expect((await birthdays()).map((birthday) => birthday.id)).toEqual([`contributor:${member.id}`]);
    });
  });

  it('makes the conditions of the tasks and of the cases of the routines citing its birthday cite the member’s', async () => {
    await run(async () => {
      const mamie = await saveRelation(null, { name: 'Mamie', note: null, contributorId: null, birthDate: '1950-11-12' });
      const onBirthday = { type: 'group' as const, id: 'g', combinator: 'and' as const, children: [{ type: 'condition' as const, id: 'c', field: 'schedules' as const, operator: 'in' as const, value: [`birthday:relation:${mamie.id}`] }] };
      const task = await taskFactory.create({ label: 'Gâteau pour Mamie', slotCondition: onBirthday });
      const routine = await routineFactory.create({ label: 'Fleurs pour Mamie', recurrence: rule({ frequency: 'DAILY' }) });
      // A case citing the birthday, as stored.
      await prisma.routine.update({ where: { id: routine.id }, data: { cases: [{ start: null, rule: rule({ frequency: 'DAILY' }), condition: onBirthday }] } });
      const member = await relationToMember(mamie.id, peopleSettler(true));
      for (const stored of [(await prisma.task.findUniqueOrThrow({ where: { id: task.id } })).slotCondition, (await prisma.routine.findUniqueOrThrow({ where: { id: routine.id } })).cases]) {
        expect(JSON.stringify(stored)).toContain(`birthday:contributor:${member.id}`);
        expect(JSON.stringify(stored)).not.toContain(`birthday:relation:${mamie.id}`);
      }
    });
  });
});

describe('supprimer une relation', () => {
  it('makes its lines the app user’s, none a loan any more, and deletes its budgets', async () => {
    await run(async () => {
      const lea = await saveRelation(null, { name: 'Léa', note: null, contributorId: null });
      const entry = await splitFor({ relationId: lea.id });
      const budget = await budgetFor({ relationId: lea.id });
      await deleteRelation(lea.id);
      const lines = await prisma.treasuryEntryLine.findMany({ where: { entryId: entry.id } });
      expect(lines).toHaveLength(2);
      expect(lines.every((line) => line.relationId === null && line.memberId === null && !line.loan)).toBe(true);
      expect(await prisma.treasuryBudget.findUnique({ where: { id: budget.id } })).toBeNull();
    });
  });
});
