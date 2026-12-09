import { beforeEach, describe, expect, it } from 'vitest';
import type { GraphQLError } from 'graphql';
import { LINK_DETAILS_LOST } from '../src/services/people/contributor-links';
import { prisma } from '../src/db';
import { addMember, saveRelation } from '../src/services/treasury/treasury-team';
import { createContributor, updateContributor } from '../src/services/people/contributors';
import { createClient } from '../src/services/projects/clients';
import { setArchived } from '../src/services/workspaces/archive';
import { birthdays } from '../src/services/calendar/birthdays';
import { peopleSettler } from '../src/services/routines/routines';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { addComment } from '../src/services/core/comments';
import { parisAt, routineFactory, rule } from '../prisma/fixtures/factories';
import { freezeAt, freshWorkspace } from './database';

// A contributor whose row carries details (a member, or one set to « Aucun » that kept them) linked to a relation or a
// contact (`docs/business-rules/cross-cutting/people.md`, « Lien d'un contributeur »): its details move there when it
// has none, those it already has erased only once confirmed, its row emptied; one birthday kept.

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
 * A member Paul, born on March 3rd 1990, paul@x.fr.
 * @returns {Promise<{ id: string }>} Member.
 */
const paulMember = async () => {
  const paul = await addMember({ name: 'Paul' });
  await prisma.contributor.update({ where: { id: paul.id }, data: { birthDate: '1990-03-03', emails: [{ label: '', address: 'paul@x.fr' }] } });
  return paul;
};

/**
 * Links a contributor, its losses confirmed or not.
 * @param {string} id Contributor.
 * @param {{ kind: 'RELATION' | 'CONTACT', relationId?: string, contactId?: string }} value Link.
 * @param {boolean} confirm Losses confirmed.
 * @returns {Promise<unknown>} Contributor.
 */
const link = (id: string, value: { kind: 'RELATION' | 'CONTACT'; relationId?: string; contactId?: string }, confirm: boolean) =>
  updateContributor(id, { link: value }, peopleSettler(confirm), confirm);

describe('lier un membre à une relation', () => {
  it('moves its details to a relation without any, one birthday kept, nothing asked', async () => {
    await run(async () => {
      const paul = await paulMember();
      const relation = await saveRelation(null, { name: 'Paul D.' });
      await link(paul.id, { kind: 'RELATION', relationId: relation.id }, false);
      expect(await prisma.treasuryRelation.findUniqueOrThrow({ where: { id: relation.id } })).toMatchObject({ contributorId: paul.id, birthDate: '1990-03-03', emails: [{ label: '', address: 'paul@x.fr' }] });
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ teamMember: false, birthDate: null, emails: [] });
      expect((await birthdays()).map((birthday) => [birthday.id, birthday.aliases])).toEqual([[`relation:${relation.id}`, [`contributor:${paul.id}`]]]);
    });
  });

  it('refuses unconfirmed when the relation has its own birth date, nothing changed; confirmed, erases the member’s', async () => {
    await run(async () => {
      const paul = await paulMember();
      const relation = await saveRelation(null, { name: 'Paul D.', birthDate: '1989-01-01' }, peopleSettler(true));
      await expect(link(paul.id, { kind: 'RELATION', relationId: relation.id }, false)).rejects.toThrow('Les coordonnées du contributeur que la fiche liée a déjà, ou ne peut pas tenir, seront effacées');
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ teamMember: true, birthDate: '1990-03-03' });
      expect(await prisma.treasuryRelation.findUniqueOrThrow({ where: { id: relation.id } })).toMatchObject({ contributorId: null });
      await link(paul.id, { kind: 'RELATION', relationId: relation.id }, true);
      expect(await prisma.treasuryRelation.findUniqueOrThrow({ where: { id: relation.id } })).toMatchObject({ contributorId: paul.id, birthDate: '1989-01-01', emails: [{ label: '', address: 'paul@x.fr' }] });
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ teamMember: false, birthDate: null, emails: [] });
    });
  });

  it('refuses an archived relation newly chosen', async () => {
    await run(async () => {
      const paul = await paulMember();
      const relation = await saveRelation(null, { name: 'Paul D.' });
      await setArchived('TREASURY_RELATION', [relation.id], true);
      await expect(link(paul.id, { kind: 'RELATION', relationId: relation.id }, true)).rejects.toThrow('Élément archivé');
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ teamMember: true, birthDate: '1990-03-03' });
    });
  });
});

describe('lier un membre : coordonnées et occurrences perdues ensemble', () => {
  it('asks once for both, then the confirmed retry erases the details and the comments of the occurrences gone', async () => {
    await run(async () => {
      const paul = await addMember({ name: 'Paul' });
      await prisma.contributor.update({ where: { id: paul.id }, data: { birthDate: '1990-11-12', emails: [{ label: '', address: 'paul@x.fr' }] } });
      const relation = await saveRelation(null, { name: 'Paul D.', birthDate: '1989-01-01' }, peopleSettler(true));
      const onBirthday = { type: 'group' as const, id: 'g', combinator: 'and' as const, children: [{ type: 'condition' as const, id: 'c', field: 'schedules' as const, operator: 'in' as const, value: [`birthday:contributor:${paul.id}`] }] };
      const routine = await routineFactory.create({ label: 'Appeler Paul', recurrence: rule({ frequency: 'DAILY' }), slotCondition: onBirthday });
      await addComment('ROUTINE', routine.id, 'Penser au cadeau.', '2026-11-12');
      // Linked: its birthday becomes the relation's (January 1st), the occurrence of November 12th goes.
      const refused = await link(paul.id, { kind: 'RELATION', relationId: relation.id }, false).then(
        () => null,
        (error: unknown) => error as GraphQLError,
      );
      expect(refused?.message).toBe(LINK_DETAILS_LOST);
      expect(refused?.extensions).toMatchObject({ code: 'CONFIRMATION_REQUIRED', lost: { comments: 1, details: { birthDate: '1990-11-12', emails: [] } } });
      expect(await prisma.comment.count({ where: { routineId: routine.id } })).toBe(1);
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ teamMember: true, birthDate: '1990-11-12' });
      await link(paul.id, { kind: 'RELATION', relationId: relation.id }, true);
      expect(await prisma.comment.count({ where: { routineId: routine.id } })).toBe(0);
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ teamMember: false, birthDate: null, emails: [] });
      expect(await prisma.treasuryRelation.findUniqueOrThrow({ where: { id: relation.id } })).toMatchObject({ birthDate: '1989-01-01', emails: [{ label: '', address: 'paul@x.fr' }] });
    });
  });
});

describe('lier un membre à un contact', () => {
  it('gives a contact without email the member’s address once the lost birth date is confirmed', async () => {
    await run(async () => {
      const paul = await paulMember();
      const client = await createClient({ name: 'Atelier Durand', color: '#fab005', icon: null });
      const contact = await prisma.clientContact.create({ data: { clientId: client.id, firstName: 'Paul', lastName: 'D.' } });
      await expect(link(paul.id, { kind: 'CONTACT', contactId: contact.id }, false)).rejects.toThrow('seront effacées');
      await link(paul.id, { kind: 'CONTACT', contactId: contact.id }, true);
      expect(await prisma.clientContact.findUniqueOrThrow({ where: { id: contact.id } })).toMatchObject({ email: 'paul@x.fr' });
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ teamMember: false, contactId: contact.id, birthDate: null, emails: [] });
    });
  });

  it('erases the address and phones of the member when the contact has its own, once confirmed', async () => {
    await run(async () => {
      const paul = await addMember({ name: 'Paul' });
      await prisma.contributor.update({ where: { id: paul.id }, data: { emails: [{ label: '', address: 'paul@x.fr' }], phones: [{ label: 'Mobile', number: '0600000000' }] } });
      const client = await createClient({ name: 'Atelier Durand', color: '#fab005', icon: null });
      const contact = await prisma.clientContact.create({ data: { clientId: client.id, firstName: 'Paul', lastName: 'D.', email: 'paul.d@client.fr', phones: [{ label: '', number: '0100000000' }] } });
      await expect(link(paul.id, { kind: 'CONTACT', contactId: contact.id }, false)).rejects.toThrow('seront effacées');
      await link(paul.id, { kind: 'CONTACT', contactId: contact.id }, true);
      expect(await prisma.clientContact.findUniqueOrThrow({ where: { id: contact.id } })).toMatchObject({ email: 'paul.d@client.fr', phones: [{ label: '', number: '0100000000' }] });
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ contactId: contact.id, emails: [], phones: [] });
    });
  });

  it('refuses an archived contact and a contact of an archived client, nothing changed', async () => {
    await run(async () => {
      const paul = await paulMember();
      const client = await createClient({ name: 'Atelier Durand', color: '#fab005', icon: null });
      const archived = await prisma.clientContact.create({ data: { clientId: client.id, firstName: 'Anne', lastName: 'M.', archivedAt: new Date('2026-10-01') } });
      await expect(link(paul.id, { kind: 'CONTACT', contactId: archived.id }, true)).rejects.toThrow('Élément archivé');
      const other = await createClient({ name: 'Boulangerie Martin', color: '#fab005', icon: null });
      const contact = await prisma.clientContact.create({ data: { clientId: other.id, firstName: 'Paul', lastName: 'D.' } });
      await prisma.client.update({ where: { id: other.id }, data: { archivedAt: new Date('2026-10-01') } });
      await expect(link(paul.id, { kind: 'CONTACT', contactId: contact.id }, true)).rejects.toThrow('Élément archivé');
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ teamMember: true, contactId: null, birthDate: '1990-03-03' });
    });
  });

  it('asks nothing for a member without details', async () => {
    await run(async () => {
      const lea = await addMember({ name: 'Léa' });
      const client = await createClient({ name: 'Atelier Durand', color: '#fab005', icon: null });
      const contact = await prisma.clientContact.create({ data: { clientId: client.id, firstName: 'Léa', lastName: 'M.', email: 'lea@client.fr' } });
      await link(lea.id, { kind: 'CONTACT', contactId: contact.id }, false);
      expect(await prisma.clientContact.findUniqueOrThrow({ where: { id: contact.id } })).toMatchObject({ email: 'lea@client.fr' });
    });
  });
});

describe('lier à une relation un contributeur « Aucun » qui a gardé ses coordonnées', () => {
  /**
   * Paul, born on March 3rd 1990, a member set to « Aucun » (its details kept on its row).
   * @returns {Promise<{ id: string }>} Contributor.
   */
  const paulNone = async () => {
    const paul = await paulMember();
    await updateContributor(paul.id, { link: { kind: 'NONE' } }, peopleSettler(true), true);
    expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ teamMember: false, birthDate: '1990-03-03' });
    return paul;
  };

  it('moves its birth date to « Paul D. » without one, its birthday now the relation’s, nothing asked', async () => {
    await run(async () => {
      const paul = await paulNone();
      const relation = await saveRelation(null, { name: 'Paul D.' });
      await link(paul.id, { kind: 'RELATION', relationId: relation.id }, false);
      expect(await prisma.treasuryRelation.findUniqueOrThrow({ where: { id: relation.id } })).toMatchObject({ contributorId: paul.id, birthDate: '1990-03-03', emails: [{ label: '', address: 'paul@x.fr' }] });
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ birthDate: null, emails: [] });
      expect((await birthdays()).map((birthday) => [birthday.id, birthday.aliases])).toEqual([[`relation:${relation.id}`, [`contributor:${paul.id}`]]]);
    });
  });

  it('refuses unconfirmed when « Paul D. » has its own birth date, nothing changed; confirmed, erases Paul’s', async () => {
    await run(async () => {
      const paul = await paulNone();
      const relation = await saveRelation(null, { name: 'Paul D.', birthDate: '1989-01-01' }, peopleSettler(true));
      await expect(link(paul.id, { kind: 'RELATION', relationId: relation.id }, false)).rejects.toThrow(LINK_DETAILS_LOST);
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ birthDate: '1990-03-03' });
      expect(await prisma.treasuryRelation.findUniqueOrThrow({ where: { id: relation.id } })).toMatchObject({ contributorId: null });
      await link(paul.id, { kind: 'RELATION', relationId: relation.id }, true);
      expect(await prisma.treasuryRelation.findUniqueOrThrow({ where: { id: relation.id } })).toMatchObject({ contributorId: paul.id, birthDate: '1989-01-01' });
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ birthDate: null, emails: [] });
    });
  });

  it('from the relation’s card: a new relation takes its details, its row emptied, nothing asked', async () => {
    await run(async () => {
      const paul = await paulNone();
      const relation = await saveRelation(null, { name: 'Paul D.', contributorId: paul.id }, peopleSettler(false), false);
      expect(await prisma.treasuryRelation.findUniqueOrThrow({ where: { id: relation.id } })).toMatchObject({ contributorId: paul.id, birthDate: '1990-03-03', emails: [{ label: '', address: 'paul@x.fr' }] });
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ birthDate: null, emails: [] });
      expect((await birthdays()).map((birthday) => [birthday.id, birthday.aliases])).toEqual([[`relation:${relation.id}`, [`contributor:${paul.id}`]]]);
    });
  });

  it('from the relation’s card: refuses unconfirmed when the relation has its own birth date, nothing changed; confirmed, erases Paul’s', async () => {
    await run(async () => {
      const paul = await paulNone();
      const relation = await saveRelation(null, { name: 'Paul D.', birthDate: '1989-01-01' });
      const error = (await saveRelation(relation.id, { contributorId: paul.id }, peopleSettler(false), false).catch((caught: unknown) => caught)) as GraphQLError;
      expect(error.extensions).toMatchObject({ code: 'CONFIRMATION_REQUIRED', lost: { details: { birthDate: '1990-03-03' } } });
      expect(await prisma.treasuryRelation.findUniqueOrThrow({ where: { id: relation.id } })).toMatchObject({ contributorId: null });
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ birthDate: '1990-03-03' });
      await saveRelation(relation.id, { contributorId: paul.id }, peopleSettler(true), true);
      expect(await prisma.treasuryRelation.findUniqueOrThrow({ where: { id: relation.id } })).toMatchObject({ contributorId: paul.id, birthDate: '1989-01-01', emails: [{ label: '', address: 'paul@x.fr' }] });
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ birthDate: null, emails: [] });
    });
  });

  it('from the relation’s card: its reminders and phones go to a relation without any, the birthday with its reminders', async () => {
    await run(async () => {
      const paul = await paulNone();
      const reminders = [{ before: null, at: '09:00', days: 0 }];
      await prisma.contributor.update({ where: { id: paul.id }, data: { birthdayReminders: reminders, phones: [{ label: '', number: '0600000000' }] } });
      // Emptied by what is typed: the relation has none, Paul's come.
      const relation = await saveRelation(null, { name: 'Paul D.', contributorId: paul.id, phones: null }, peopleSettler(false), false);
      expect(await prisma.treasuryRelation.findUniqueOrThrow({ where: { id: relation.id } })).toMatchObject({ birthdayReminders: reminders, phones: [{ label: '', number: '0600000000' }] });
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ birthdayReminders: [], phones: [] });
      expect((await birthdays()).find((birthday) => birthday.id === `relation:${relation.id}`)?.reminders).toHaveLength(1);
    });
  });

  it('from the relation’s card: a save refused afterwards (a name taken) leaves Paul’s details on his row', async () => {
    await run(async () => {
      const paul = await paulNone();
      await saveRelation(null, { name: 'Paul D.' });
      await expect(saveRelation(null, { name: 'Paul D.', contributorId: paul.id }, peopleSettler(true), true)).rejects.toThrow('Une relation porte déjà ce nom.');
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ birthDate: '1990-03-03', emails: [{ label: '', address: 'paul@x.fr' }] });
      expect(await prisma.treasuryRelation.count({ where: { contributorId: paul.id } })).toBe(0);
    });
  });

  it('from the relation’s card: details and occurrences lost asked once, then the confirmed retry erases both', async () => {
    await run(async () => {
      const paul = await paulNone();
      const relation = await saveRelation(null, { name: 'Paul D.', birthDate: '1989-11-12' }, peopleSettler(true));
      const onBirthday = { type: 'group' as const, id: 'g', combinator: 'and' as const, children: [{ type: 'condition' as const, id: 'c', field: 'schedules' as const, operator: 'in' as const, value: [`birthday:relation:${relation.id}`] }] };
      const routine = await routineFactory.create({ label: 'Appeler Paul', recurrence: rule({ frequency: 'DAILY' }), slotCondition: onBirthday });
      await addComment('ROUTINE', routine.id, 'Penser au cadeau.', '2026-11-12');
      // Its birthday moves to January 1st (typed), the occurrence of November 12th goes; Paul's birth date is lost.
      const refused = (await saveRelation(relation.id, { birthDate: '1989-01-01', contributorId: paul.id }, peopleSettler(false), false).catch((caught: unknown) => caught)) as GraphQLError;
      expect(refused.message).toBe(LINK_DETAILS_LOST);
      expect(refused.extensions).toMatchObject({ code: 'CONFIRMATION_REQUIRED', lost: { comments: 1, details: { birthDate: '1990-03-03' } } });
      expect(await prisma.comment.count({ where: { routineId: routine.id } })).toBe(1);
      await saveRelation(relation.id, { birthDate: '1989-01-01', contributorId: paul.id }, peopleSettler(true), true);
      expect(await prisma.comment.count({ where: { routineId: routine.id } })).toBe(0);
      expect(await prisma.treasuryRelation.findUniqueOrThrow({ where: { id: relation.id } })).toMatchObject({ contributorId: paul.id, birthDate: '1989-01-01', emails: [{ label: '', address: 'paul@x.fr' }] });
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ birthDate: null, emails: [] });
    });
  });
});

describe('quitter une relation ou un contact', () => {
  it('empties the row of a contributor leaving a relation: no stale copy comes back as a member’s details', async () => {
    await run(async () => {
      const paul = await createContributor({ name: 'Paul', handle: 'paul' });
      const relation = await saveRelation(null, { name: 'Paul D.', contributorId: paul.id });
      // A copy left on its row before the rule (past the services).
      await prisma.contributor.update({ where: { id: paul.id }, data: { birthDate: '1980-01-01', emails: [{ label: '', address: 'old@x.fr' }] } });
      await updateContributor(paul.id, { link: { kind: 'MEMBER' } }, peopleSettler(true), true);
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: paul.id } })).toMatchObject({ teamMember: true, birthDate: null, emails: [] });
      expect(await prisma.treasuryRelation.findUniqueOrThrow({ where: { id: relation.id } })).toMatchObject({ contributorId: null });
    });
  });

  it('empties the row of a contributor leaving a contact for nothing: no details kept', async () => {
    await run(async () => {
      const client = await createClient({ name: 'Société', color: '#fab005', icon: null });
      const contact = await prisma.clientContact.create({ data: { clientId: client.id, firstName: 'Anne', lastName: 'Martin', email: 'anne@x.fr' } });
      const anne = await createContributor({ name: 'Anne', handle: 'anne', link: { kind: 'CONTACT', contactId: contact.id } }, peopleSettler(true));
      await updateContributor(anne.id, { link: { kind: 'NONE' } }, peopleSettler(true), true);
      expect(await prisma.contributor.findUniqueOrThrow({ where: { id: anne.id } })).toMatchObject({ contactId: null, birthDate: null, emails: [], phones: [] });
    });
  });
});
