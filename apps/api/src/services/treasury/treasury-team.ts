import {
  birthdaySlotId,
  DEFAULT_SCHEDULE_DISPLAY,
  personBirthdayId,
  treasuryContextSchema,
  treasuryRelationSchema,
  type TreasuryContextInput,
  type TreasuryRelationInput,
  personNameSchema,
} from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import { type Contributor, type TreasuryContext, type TreasuryRelation } from '../../generated/prisma/client';
import { scheduleTypes } from '../calendar/work-schedules';
import { currentWorkspaceId } from '../../workspace-context';
import { clientError, fieldError, isUniqueConflict, orNotFound, parseField, parseInput } from '../../graphql/errors';
import { createContributor, freeHandle } from '../projects/contributors';
import { movedPersonDetails, PERSON_DETAILS_SELECT, personDetailsData, type PersonDetailsFields } from '../core/person-details';
import { NO_PEOPLE_SETTLER, peopleChanges, personChange, type PeopleChangeSettler } from '../calendar/birthdays';
import { replaceConditionReference } from '../calendar/slot-conditions';
import { NOTHING_AFTER } from '../core/occurrence-rows';
import { assertExists, deleteOrNotFound } from '../core/lookup';
import { assertActive, findActive } from '../core/archive';
import { checkedPatch } from '../core/patch';
import { isMember, memberWhere } from '../people/members';
import { assertNoOtherLink, contributorDetails, CONTRIBUTOR_LINK_SELECT, emptyContributorDetails, keptDetailsHandedOver, settledWithDetailsLoss } from '../people/contributor-links';

/** Refusal of a relation of a name another one has. */
const SAME_RELATION_NAME = 'Une relation porte déjà ce nom.';

/**
 * Members of the team or household, "Moi" first, then by name.
 * @returns {Promise<Contributor[]>} Members.
 */
export async function listMembers(): Promise<Contributor[]> {
  const members = await prisma.contributor.findMany({ where: memberWhere, orderBy: { name: 'asc' } });
  return members.sort((a, b) => Number(b.userId !== null) - Number(a.userId !== null));
}

/**
 * Adds a member: an existing contributor not linked to a relation nor a contact, or a new one created with this name
 * (a member always is a contributor). Its own details, kept on its row, apply again.
 * @param {{ contributorId?: string | null, name?: string | null }} input Contributor, or name of a new one.
 * @param {PeopleChangeSettler} [settle] Run once checked, before it is saved (its own birthday applies). Optional. Default = none.
 * @returns {Promise<Contributor>} Member.
 */
export async function addMember(input: { contributorId?: string | null; name?: string | null }, settle: PeopleChangeSettler = NO_PEOPLE_SETTLER): Promise<Contributor> {
  if (input.contributorId) {
    await assertExists(prisma.contributor, input.contributorId, 'Contributeur');
    // A contributor is linked to a membership, a relation or a contact, one at most.
    await assertNoOtherLink(input.contributorId, 'MEMBER');
    const after = await settle(personChange('contributor', input.contributorId, { member: true }));
    const member = await prisma.contributor.update({ where: { id: input.contributorId }, data: { teamMember: true } });
    await after();
    return member;
  }
  const name = parseField('name', personNameSchema, input.name ?? '');
  const contributor = await createContributor({ name, handle: await freeHandle(name) });
  return prisma.contributor.update({ where: { id: contributor.id }, data: { teamMember: true } });
}

/**
 * Removes a member from the team: they stay a contributor (tasks, projects, past lines kept), without details (its
 * own stay stored, unused). "Moi" stays a member.
 * @param {string} contributorId Contributor.
 * @param {PeopleChangeSettler} [settle] Run once checked, before it is saved (its birthday goes). Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function removeMember(contributorId: string, settle: PeopleChangeSettler = NO_PEOPLE_SETTLER): Promise<void> {
  const contributor = await orNotFound(prisma.contributor.findUnique({ where: { id: contributorId }, select: { userId: true } }), 'Contributeur');
  if (contributor.userId) throw clientError('BAD_USER_INPUT', 'Vous êtes toujours membre de votre équipe ou de votre foyer.');
  const after = await settle(personChange('contributor', contributorId, { member: false }));
  await prisma.contributor.update({ where: { id: contributorId }, data: { teamMember: false } });
  await after();
}

/**
 * Changes the details of a member of the team or household (« Moi » included): birth date, birthday reminders, email
 * addresses, phones (omitted: left unchanged). Only a member has details of its own (another contributor has those of
 * its relation or its contact); not an archived one.
 * @param {string} contributorId Member.
 * @param {PersonDetailsFields} input Details.
 * @param {PeopleChangeSettler} [settle] Run once checked when its birth date changes, before it is saved. Optional. Default = none.
 * @returns {Promise<Contributor>} Member.
 */
export async function updateMemberDetails(contributorId: string, input: PersonDetailsFields, settle: PeopleChangeSettler = NO_PEOPLE_SETTLER): Promise<Contributor> {
  const contributor = await findActive(prisma.contributor, contributorId, 'Contributeur');
  const linked = contributorDetails(await prisma.contributor.findUniqueOrThrow({ where: { id: contributorId }, select: CONTRIBUTOR_LINK_SELECT }));
  if (linked.link !== 'MEMBER') throw clientError('BAD_USER_INPUT', 'Seul un membre de l’équipe ou du foyer a ses propres coordonnées : modifiez celles de sa relation ou de son contact.');
  const data = personDetailsData(input);
  const after = data.birthDate !== undefined && data.birthDate !== contributor.birthDate ? await settle(personChange('contributor', contributorId, { birthDate: data.birthDate })) : NOTHING_AFTER;
  const updated = await prisma.contributor.update({ where: { id: contributorId }, data });
  await after();
  return updated;
}

/** Fields of a relation saved: all of them for a new one (its name required), those changed for an existing one. */
export type RelationChanges = Partial<Pick<TreasuryRelationInput, 'name' | 'note' | 'contributorId'>> & PersonDetailsFields;

/**
 * Saves a context (a kind of éphémérides « Sert de contexte au budget »): a new one is such a kind, created
 * with this label and color (default display); a context changed changes its kind, one of this workspace only (a
 * context shared by another workspace is changed there).
 * @param {string | null} id Context to change, or null to create one.
 * @param {TreasuryContextInput} input Label and color.
 * @returns {Promise<TreasuryContext>} Context of this workspace.
 */
export async function saveContext(id: string | null, input: TreasuryContextInput): Promise<TreasuryContext> {
  const data = parseInput(treasuryContextSchema, input);
  if (!id) {
    const type = await scheduleTypes.create({ ...data, ...DEFAULT_SCHEDULE_DISPLAY, ephemeris: true, budgetContext: true, sharedContext: false });
    return prisma.treasuryContext.findFirstOrThrow({ where: { scheduleTypeId: type.id } });
  }
  const context = await orNotFound(prisma.treasuryContext.findUnique({ where: { id }, include: { scheduleType: { select: { workspaceId: true } } } }), 'Contexte');
  if (context.scheduleType.workspaceId !== currentWorkspaceId()) throw clientError('BAD_USER_INPUT', 'Ce contexte est partagé par un autre espace : modifiez-le dans son agenda.');
  await scheduleTypes.update(context.scheduleTypeId, data);
  return context;
}

/**
 * Saves a relation: a person out of the team or household (friend, family, partner…) lines and budgets can be for,
 * possibly a contributor too (one not a member nor linked to a contact), whose details are then the relation's. A
 * relation changed takes the fields given over those it has (`undefined`: unchanged), checked as the whole relation;
 * only those written. A contributor linked to nothing that kept its details (a former member), newly linked here,
 * gives them to the relation, each one it has none of (`keptDetailsHandedOver`), the others erased once confirmed
 * (`confirmLoss`; unconfirmed: CONFIRMATION_REQUIRED, extension `lost.details`), its row emptied, in one transaction.
 * @param {string | null} id Relation to change, or null to create one.
 * @param {RelationChanges} input Name, note, contributor, and its details (birth date, birthday reminders, email addresses, phones: omitted, left unchanged).
 * @param {PeopleChangeSettler} [settle] Run once checked when its birth date or its contributor changes (the birthday
 * that applies to it), before it is saved. Optional. Default = none.
 * @param {boolean | null} [confirmLoss] Details of the contributor erased are confirmed (the same answer as `settle`'s). Optional. Default = to confirm.
 * @returns {Promise<TreasuryRelation>} Relation.
 */
export async function saveRelation(id: string | null, input: RelationChanges, settle: PeopleChangeSettler = NO_PEOPLE_SETTLER, confirmLoss: boolean | null = false): Promise<TreasuryRelation> {
  return inTransaction(async () => {
    await assertActive(prisma.treasuryRelation, id, 'Relation');
    const current = id ? await orNotFound(prisma.treasuryRelation.findUnique({ where: { id }, select: { name: true, note: true, contributorId: true, ...PERSON_DETAILS_SELECT } }), 'Relation') : null;
    const stored = { name: current?.name ?? '', note: current?.note ?? null, contributorId: current?.contributorId ?? null };
    const { values: parsed, given } = checkedPatch(treasuryRelationSchema.pick({ name: true, note: true, contributorId: true }), stored, current ? input : { ...stored, ...input });
    // A contributor is linked to a membership, a relation or a contact, one at most.
    if (given.contributorId) await assertNoOtherLink(given.contributorId, 'RELATION', id);
    const details = personDetailsData(input);
    const contributorId = parsed.contributorId ?? null;
    // Details kept by the contributor newly linked: those the relation has none of come to it.
    const handed = contributorId && contributorId !== stored.contributorId ? await keptDetailsHandedOver(contributorId, { birthDate: null, birthdayReminders: [], emails: [], phones: [], ...current, ...details }) : null;
    const data = { ...given, ...(given.contributorId !== undefined && { contributorId }), ...details, ...handed?.relation };
    // Its birthday, or the one that applies to it (its contributor's), changes.
    const birthDate = data.birthDate === undefined ? (current?.birthDate ?? null) : data.birthDate;
    const after = await settledWithDetailsLoss(
      () =>
        birthDate !== (current?.birthDate ?? null) || contributorId !== stored.contributorId
          ? settle(personChange('relation', id ?? '', { name: parsed.name, birthDate, contributorId, ...(handed?.relation.birthdayReminders !== undefined && { birthdayReminders: handed.relation.birthdayReminders }) }))
          : Promise.resolve(NOTHING_AFTER),
      handed?.lost && !confirmLoss ? handed.lost : null,
    );
    try {
      const saved = id ? await prisma.treasuryRelation.update({ where: { id }, data }) : await prisma.treasuryRelation.create({ data: { ...data, name: parsed.name } });
      if (handed) await emptyContributorDetails(contributorId!);
      await after();
      return saved;
    } catch (error) {
      if (isUniqueConflict(error)) {
        const contributor = String(error.meta?.target ?? '').includes('contributorId') || JSON.stringify(error.meta ?? {}).includes('contributorId');
        const message = contributor ? 'Ce contributeur est déjà une relation.' : SAME_RELATION_NAME;
        throw fieldError(contributor ? 'contributorId' : 'name', message);
      }
      throw error;
    }
  });
}

/**
 * Deletes a relation, in one transaction: its budgets go with it, its lines become the app user's and stop being loans
 * (a loan is always with a relation: the check "TreasuryEntryLine_loan_relation_check" of the migrations).
 * @param {string} id Relation.
 * @param {PeopleChangeSettler} [settle] Run once found, before it is deleted (its birthday goes). Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function deleteRelation(id: string, settle: PeopleChangeSettler = NO_PEOPLE_SETTLER): Promise<void> {
  await assertExists(prisma.treasuryRelation, id, 'Relation');
  const after = await settle(personChange('relation', id, null));
  await inTransaction(async () => {
    await prisma.treasuryEntryLine.updateMany({ where: { relationId: id, loan: true }, data: { loan: false } });
    await deleteOrNotFound(prisma.treasuryRelation, id, 'Relation');
  });
  await after();
}

/** Refusal of « Moi » made a relation: the app user always is a member. */
const ME_ALWAYS_MEMBER = 'Vous êtes toujours membre de votre équipe ou de votre foyer.';

/**
 * Makes a member of the team or household a relation (« Transformer en proche » / « en relation »), in one
 * transaction: a relation of its name is created, linked to its contributor (which stays the same: tasks, projects,
 * calendar, conditions citing it keep it), which stops being a member; its details (birth date, birthday reminders,
 * email addresses, phones) move to the relation; its lines and its budgets become the relation's. Its birthday stays
 * the same (the contributor's is the relation's), so the routines lose nothing; the change is still settled as any
 * change of the people. Refused for « Moi », a contributor that is not a member, an archived one, and when a relation
 * already has its name.
 * @param {string} contributorId Member.
 * @param {PeopleChangeSettler} [settle] Run once checked, before it is saved. Optional. Default = none.
 * @returns {Promise<TreasuryRelation>} Relation created.
 */
export async function memberToRelation(contributorId: string, settle: PeopleChangeSettler = NO_PEOPLE_SETTLER): Promise<TreasuryRelation> {
  const member = await findActive(prisma.contributor, contributorId, 'Contributeur');
  if (member.userId) throw clientError('BAD_USER_INPUT', ME_ALWAYS_MEMBER);
  if (!isMember(member)) throw clientError('BAD_USER_INPUT', 'Ce contributeur n’est pas membre de l’équipe ou du foyer.');
  if (await prisma.treasuryRelation.count({ where: { name: member.name } })) throw clientError('BAD_USER_INPUT', SAME_RELATION_NAME);
  const details = movedPersonDetails(member);
  return inTransaction(async () => {
    const after = await settle(
      peopleChanges([
        personChange('contributor', contributorId, { member: false }),
        personChange('relation', `new:${contributorId}`, { name: member.name, birthDate: member.birthDate, birthdayReminders: member.birthdayReminders, contributorId }),
      ]),
    );
    const relation = await prisma.treasuryRelation.create({ data: { name: member.name, contributorId, ...details.moved } }).catch((error: unknown) => {
      // A relation of its name saved meanwhile: the whole transformation rolled back.
      if (isUniqueConflict(error)) throw clientError('BAD_USER_INPUT', SAME_RELATION_NAME);
      throw error;
    });
    await prisma.contributor.update({ where: { id: contributorId }, data: { teamMember: false, ...details.emptied } });
    await prisma.treasuryEntryLine.updateMany({ where: { memberId: contributorId }, data: { memberId: null, relationId: relation.id } });
    await prisma.treasuryBudget.updateMany({ where: { memberId: contributorId }, data: { memberId: null, relationId: relation.id } });
    await after();
    return relation;
  });
}

/**
 * Makes a relation a member of the team or household (« Transformer en membre »), in one transaction: its contributor
 * (a new one of its name when it has none, as a new member) becomes a member and takes its details (birth date,
 * birthday reminders, email addresses, phones); its lines become the member's and are no longer loans (they then
 * count in the budgets), its budgets the member's; the events it takes part in, the tasks, routines and events it is
 * a beneficiary of, the shopping products and items, sheet and stock items it is for, have the contributor instead;
 * the slot conditions citing its birthday cite the contributor's (the same birthday: the routines lose nothing, the
 * change still settled as any change of the people). The relation is then deleted, its description and its comments
 * with it (a member has none). An archived relation is refused (restored first).
 * @param {string} id Relation.
 * @param {PeopleChangeSettler} [settle] Run once checked, before it is saved. Optional. Default = none.
 * @returns {Promise<Contributor>} Member.
 */
export async function relationToMember(id: string, settle: PeopleChangeSettler = NO_PEOPLE_SETTLER): Promise<Contributor> {
  const relation = await findActive(prisma.treasuryRelation, id, 'Relation');
  const details = movedPersonDetails(relation);
  const one = { select: { id: true } } as const;
  return inTransaction(async () => {
    let contributorId = relation.contributorId;
    if (!contributorId) {
      contributorId = (await createContributor({ name: relation.name, handle: await freeHandle(relation.name) })).id;
      // Linked first: the conditions citing the relation's birthday, once citing the contributor's, read the same one.
      await prisma.treasuryRelation.update({ where: { id }, data: { contributorId } });
    }
    await replaceConditionReference(birthdaySlotId(personBirthdayId('relation', id)), birthdaySlotId(personBirthdayId('contributor', contributorId)));
    const after = await settle(
      peopleChanges([personChange('relation', id, null), personChange('contributor', contributorId, { member: true, birthDate: relation.birthDate, birthdayReminders: relation.birthdayReminders })]),
    );
    const uses = await prisma.treasuryRelation.findUniqueOrThrow({
      where: { id },
      select: { events: one, beneficiaryOfTasks: one, beneficiaryOfRoutines: one, beneficiaryOfEvents: one, shoppingProducts: one, shoppingItems: one, sheetItems: one, stockItems: one },
    });
    /**
     * Rows connected to the contributor instead of the relation.
     * @param {{ id: string }[]} rows Rows of the relation.
     * @returns {{ connect: { id: string }[] }} Prisma data.
     */
    const connect = (rows: { id: string }[]) => ({ connect: rows.map((row) => ({ id: row.id })) });
    await prisma.treasuryEntryLine.updateMany({ where: { relationId: id }, data: { relationId: null, memberId: contributorId, loan: false } });
    await prisma.treasuryBudget.updateMany({ where: { relationId: id }, data: { relationId: null, memberId: contributorId } });
    await prisma.treasuryRelation.delete({ where: { id } });
    const member = await prisma.contributor.update({
      where: { id: contributorId },
      data: {
        teamMember: true,
        ...details.moved,
        events: connect(uses.events),
        beneficiaryOfTasks: connect(uses.beneficiaryOfTasks),
        beneficiaryOfRoutines: connect(uses.beneficiaryOfRoutines),
        beneficiaryOfEvents: connect(uses.beneficiaryOfEvents),
        shoppingProducts: connect(uses.shoppingProducts),
        shoppingItems: connect(uses.shoppingItems),
        sheetItems: connect(uses.sheetItems),
        stockItems: connect(uses.stockItems),
      },
    });
    await after();
    return member;
  });
}
