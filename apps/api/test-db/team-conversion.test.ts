import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { createAccount } from '../src/services/treasury/treasury';
import { createBudget } from '../src/services/treasury/treasury-budgets';
import { createCategory } from '../src/services/treasury/treasury-settings';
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
  const category = await createCategory({ label: 'Cadeaux', parentId: null });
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
      await prisma.task.update({ where: { id: task.id }, data: { beneficiaries: { connect: [{ id: paul.id }] }, beneficiaryRelations: { connect: [{ id: relation.id }] } } });
      await prisma.calendarEvent.update({ where: { id: event.id }, data: { contributors: { connect: [{ id: paul.id }] }, relations: { connect: [{ id: relation.id }] } } });
      await relationToMember(relation.id);
      const savedTask = await prisma.task.findUniqueOrThrow({ where: { id: task.id }, include: { beneficiaries: { select: { id: true } }, beneficiaryRelations: { select: { id: true } } } });
      expect([savedTask.beneficiaries, savedTask.beneficiaryRelations]).toEqual([[{ id: paul.id }], []]);
      const savedEvent = await prisma.calendarEvent.findUniqueOrThrow({ where: { id: event.id }, include: { contributors: { select: { id: true } }, relations: { select: { id: true } } } });
      expect([savedEvent.contributors, savedEvent.relations]).toEqual([[{ id: paul.id }], []]);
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
