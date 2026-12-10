import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GraphQLError } from 'graphql';
import { contributorLink, keptPersonDetails, LINK_DETAILS_LOST, type LinkedContributor } from '../src/services/people/contributor-links';
import { clientError } from '../src/graphql/errors';
import { EMPTY_PERSON_DETAILS } from '../src/services/core/person-details';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer, type CountedQuery } from './query-counter';

// A contributor whose row carries details (a member, or one linked to nothing that kept them) linked to a relation or
// a contact (`docs/business-rules/cross-cutting/people.md`, « Lien d'un contributeur »): its details go there, those
// the target already has (or cannot hold) erased once confirmed, its row emptied, in one transaction; the question
// asked once with the occurrences lost. One already linked to a relation or a contact gives nothing; its row is
// emptied when it leaves the link.

const fake = vi.hoisted(() => ({ client: {} as object }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: (work: () => Promise<unknown>) => work(),
  afterCommit: (job: () => void) => job(),
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

/** Details of the member Paul. */
const DETAILS = { birthDate: '1990-03-03', birthdayReminders: [], emails: [{ label: '', address: 'paul@x.fr' }], phones: [] };

/** No details. */
const EMPTY = { birthDate: null, birthdayReminders: [], emails: [], phones: [] };

/** Link select of a contributor: its relation and its contact (none). */
const UNLINKED = { treasuryRelations: [], contact: null, contactId: null };

/**
 * The fake database of a test: the members Paul (with details) and Léa (without), Paul linked to nothing with the same
 * details, Jo linked to Mamie, a relation « Paul D. » with
 * its own birth date, a relation « Mamie » without details, a contact « Paul D. » without email.
 * @returns {ReturnType<typeof countingClient>} Client.
 */
const database = () =>
  countingClient(
    rowsAnswer({
      contributor: [
        { id: 'paul', name: 'Paul', userId: null, teamMember: true, archivedAt: null, ...UNLINKED, ...DETAILS },
        { id: 'lea', name: 'Léa', userId: null, teamMember: true, archivedAt: null, ...UNLINKED, ...EMPTY },
        // Linked to nothing (« Aucun »), a former member that kept its details.
        { id: 'paulnone', name: 'Paul', userId: null, teamMember: false, archivedAt: null, ...UNLINKED, ...DETAILS },
        // Linked to the contact « Anne M. », with details left on its row.
        { id: 'anne', name: 'Anne', userId: null, teamMember: false, archivedAt: null, ...UNLINKED, contactId: 'annecontact', contact: { firstName: 'Anne', lastName: 'M.', email: 'anne@client.fr', phones: [], client: { name: 'Atelier' } }, ...DETAILS },
        // Not a member, linked to Mamie, with details left on its row.
        { id: 'jo', name: 'Jo', userId: null, teamMember: false, archivedAt: null, ...UNLINKED, treasuryRelations: [{ id: 'mamie', name: 'Mamie', ...EMPTY }], ...DETAILS },
      ],
      treasuryRelation: [
        { id: 'pauld', name: 'Paul D.', contributorId: null, archivedAt: null, ...EMPTY, birthDate: '1989-01-01' },
        { id: 'mamie', name: 'Mamie', contributorId: null, archivedAt: null, ...EMPTY },
      ],
      clientContact: { id: 'contact', clientId: 'client', serviceId: null, firstName: 'Paul', lastName: 'D.', jobTitle: null, email: null, phones: [], contributor: null, archivedAt: null },
      client: { id: 'client', archivedAt: null },
    }),
  );

let counter = database();

beforeEach(() => {
  counter = database();
  fake.client = counter.client;
});

/**
 * Runs a service in the workspace.
 * @param {() => Promise<T>} work Service.
 * @returns {Promise<T>} Result.
 */
const run = <T>(work: () => Promise<T>) => runInWorkspace({ id: 'workspace', kind: 'PERSO' }, work);

/**
 * Queries of a model and an operation.
 * @param {string} model Model.
 * @param {string} operation Operation.
 * @returns {CountedQuery[]} Queries.
 */
const sent = (model: string, operation: string): CountedQuery[] => counter.queries.filter((query) => query.model === model && query.operation === operation);

/** Writes of the fake database. */
const WRITES = new Set(['create', 'update', 'updateMany', 'delete', 'deleteMany']);

/**
 * Error a promise is rejected with.
 * @param {Promise<unknown>} promise Promise.
 * @returns {Promise<GraphQLError>} Error.
 */
const refusal = async (promise: Promise<unknown>) => (await promise.then(() => null, (error: unknown) => error)) as GraphQLError;

describe('contributorLink of a member', () => {
  it('moves its details to a relation without any, empties its row, nothing asked', async () => {
    const save = await run(() => contributorLink({ id: 'paul', userId: null }, { kind: 'RELATION', relationId: 'mamie' }));
    await run(() => save('paul'));
    expect(sent('treasuryRelation', 'update')[0].args).toMatchObject({ where: { id: 'mamie' }, data: { contributorId: 'paul', birthDate: '1990-03-03', emails: DETAILS.emails } });
    expect(sent('contributor', 'update')[0].args).toMatchObject({ where: { id: 'paul' }, data: { teamMember: false, birthDate: null, emails: [], phones: [], birthdayReminders: [] } });
  });

  it('refuses unconfirmed a link erasing a detail the relation has, nothing written; confirmed, erases it', async () => {
    const error = await refusal(run(() => contributorLink({ id: 'paul', userId: null }, { kind: 'RELATION', relationId: 'pauld' })));
    expect(error.message).toBe(LINK_DETAILS_LOST);
    expect(error.extensions).toMatchObject({ code: 'CONFIRMATION_REQUIRED', lost: { details: { birthDate: '1990-03-03', birthdayReminders: 0, emails: [], phones: [] } } });
    expect(counter.queries.filter((query) => WRITES.has(query.operation))).toEqual([]);
    const save = await run(() => contributorLink({ id: 'paul', userId: null }, { kind: 'RELATION', relationId: 'pauld' }, undefined, true));
    await run(() => save('paul'));
    const relation = sent('treasuryRelation', 'update')[0].args as { data: Record<string, unknown> };
    expect(relation.data).toMatchObject({ contributorId: 'paul', emails: DETAILS.emails });
    expect(relation.data.birthDate).toBeUndefined();
    expect(sent('contributor', 'update')[0].args).toMatchObject({ data: { birthDate: null, emails: [] } });
  });

  it('asks once for the details and the occurrences lost together', async () => {
    const settle = vi.fn(async () => {
      throw clientError('CONFIRMATION_REQUIRED', 'Occurrences', { lost: { times: 0, comments: 2, checklists: 0, links: 0 } });
    });
    const error = await refusal(run(() => contributorLink({ id: 'paul', userId: null }, { kind: 'RELATION', relationId: 'pauld' }, settle)));
    expect(error.message).toBe(LINK_DETAILS_LOST);
    expect(error.extensions).toMatchObject({ lost: { comments: 2, details: { birthDate: '1990-03-03' } } });
  });

  it('gives a contact without email its first address; the birth date it cannot hold is lost', async () => {
    const error = await refusal(run(() => contributorLink({ id: 'paul', userId: null }, { kind: 'CONTACT', contactId: 'contact' })));
    expect(error.extensions).toMatchObject({ code: 'CONFIRMATION_REQUIRED', lost: { details: { birthDate: '1990-03-03', emails: [] } } });
    const save = await run(() => contributorLink({ id: 'paul', userId: null }, { kind: 'CONTACT', contactId: 'contact' }, undefined, true));
    await run(() => save('paul'));
    expect(sent('clientContact', 'update')[0].args).toMatchObject({ where: { id: 'contact' }, data: { email: 'paul@x.fr' } });
    expect(sent('contributor', 'update')[0].args).toMatchObject({ data: { teamMember: false, contactId: 'contact', birthDate: null, emails: [] } });
  });

  it('asks nothing for a member without details', async () => {
    const save = await run(() => contributorLink({ id: 'lea', userId: null }, { kind: 'RELATION', relationId: 'pauld' }));
    await run(() => save('lea'));
    expect(sent('treasuryRelation', 'update')[0].args).toMatchObject({ data: { contributorId: 'lea' } });
  });

  it('moves nothing from a contributor already linked to a relation, empties its row (a stale copy), asks nothing', async () => {
    const save = await run(() => contributorLink({ id: 'jo', userId: null }, { kind: 'RELATION', relationId: 'pauld' }));
    await run(() => save('jo'));
    expect(sent('treasuryRelation', 'update')[0].args).toEqual({ where: { id: 'pauld' }, data: { contributorId: 'jo' } });
    expect(sent('contributor', 'update')[0].args).toEqual({ where: { id: 'jo' }, data: { teamMember: false, contactId: null, ...EMPTY_PERSON_DETAILS } });
  });
});

describe('contributorLink of a contributor linked to nothing that kept its details', () => {
  it('moves its birth date to a relation without one, its birthday settled as the relation’s, its row emptied, nothing asked', async () => {
    const settle = vi.fn(async () => async () => undefined);
    const save = await run(() => contributorLink({ id: 'paulnone', userId: null }, { kind: 'RELATION', relationId: 'mamie' }, settle));
    await run(() => save('paulnone'));
    const people = (settle.mock.calls[0] as unknown as [(rows: object) => { relations: object[] }])[0]({ contributors: [], relations: [{ id: 'mamie', name: 'Mamie', birthDate: null, birthdayReminders: [], archived: false }] });
    expect(people.relations).toEqual([expect.objectContaining({ id: 'mamie', contributorId: 'paulnone', birthDate: '1990-03-03' })]);
    expect(sent('treasuryRelation', 'update')[0].args).toMatchObject({ where: { id: 'mamie' }, data: { contributorId: 'paulnone', birthDate: '1990-03-03', emails: DETAILS.emails } });
    expect(sent('contributor', 'update')[0].args).toMatchObject({ where: { id: 'paulnone' }, data: { teamMember: false, birthDate: null, emails: [], phones: [], birthdayReminders: [] } });
  });

  it('refuses unconfirmed a link to « Paul D. » that has its own birth date, nothing written; confirmed, erases it', async () => {
    const error = await refusal(run(() => contributorLink({ id: 'paulnone', userId: null }, { kind: 'RELATION', relationId: 'pauld' })));
    expect(error.message).toBe(LINK_DETAILS_LOST);
    expect(error.extensions).toMatchObject({ code: 'CONFIRMATION_REQUIRED', lost: { details: { birthDate: '1990-03-03', birthdayReminders: 0, emails: [], phones: [] } } });
    expect(counter.queries.filter((query) => WRITES.has(query.operation))).toEqual([]);
    const save = await run(() => contributorLink({ id: 'paulnone', userId: null }, { kind: 'RELATION', relationId: 'pauld' }, undefined, true));
    await run(() => save('paulnone'));
    const relation = sent('treasuryRelation', 'update')[0].args as { data: Record<string, unknown> };
    expect(relation.data).toMatchObject({ contributorId: 'paulnone', emails: DETAILS.emails });
    expect(relation.data.birthDate).toBeUndefined();
    expect(sent('contributor', 'update')[0].args).toMatchObject({ data: { birthDate: null, emails: [] } });
  });

  it('gives a contact its first address; the birth date it cannot hold is erased once confirmed', async () => {
    const error = await refusal(run(() => contributorLink({ id: 'paulnone', userId: null }, { kind: 'CONTACT', contactId: 'contact' })));
    expect(error.extensions).toMatchObject({ code: 'CONFIRMATION_REQUIRED', lost: { details: { birthDate: '1990-03-03', emails: [] } } });
    const save = await run(() => contributorLink({ id: 'paulnone', userId: null }, { kind: 'CONTACT', contactId: 'contact' }, undefined, true));
    await run(() => save('paulnone'));
    expect(sent('clientContact', 'update')[0].args).toMatchObject({ where: { id: 'contact' }, data: { email: 'paul@x.fr' } });
    expect(sent('contributor', 'update')[0].args).toMatchObject({ data: { teamMember: false, contactId: 'contact', birthDate: null, emails: [] } });
  });
});

describe('contributorLink of a contributor linked to a contact', () => {
  it('re-linked to a relation, then to another contact: nothing moves, its row emptied, nothing asked', async () => {
    const toRelation = await run(() => contributorLink({ id: 'anne', userId: null }, { kind: 'RELATION', relationId: 'pauld' }));
    await run(() => toRelation('anne'));
    expect(sent('treasuryRelation', 'update')[0].args).toEqual({ where: { id: 'pauld' }, data: { contributorId: 'anne' } });
    expect(sent('contributor', 'update')[0].args).toEqual({ where: { id: 'anne' }, data: { teamMember: false, contactId: null, ...EMPTY_PERSON_DETAILS } });
    const toContact = await run(() => contributorLink({ id: 'anne', userId: null }, { kind: 'CONTACT', contactId: 'contact' }));
    await run(() => toContact('anne'));
    expect(sent('clientContact', 'update')).toEqual([]);
    expect(sent('contributor', 'update')[1].args).toEqual({ where: { id: 'anne' }, data: { teamMember: false, contactId: 'contact', ...EMPTY_PERSON_DETAILS } });
  });
});

describe('keptPersonDetails', () => {
  /**
   * A contributor as its link is read.
   * @param {Partial<LinkedContributor>} fields Fields.
   * @returns {LinkedContributor} Contributor.
   */
  const row = (fields: Partial<LinkedContributor>) => ({ id: 'c', teamMember: false, userId: null, contactId: null, treasuryRelations: [], contact: null, ...EMPTY, ...fields }) as LinkedContributor;

  it('lists the details a contributor linked to nothing kept; none for a member, a linked one or an empty row', () => {
    expect(keptPersonDetails(row(DETAILS))).toEqual({ birthDate: '1990-03-03', birthdayReminders: 0, emails: ['paul@x.fr'], phones: [] });
    expect(keptPersonDetails(row({ ...DETAILS, teamMember: true }))).toBeNull();
    expect(keptPersonDetails(row({ ...DETAILS, treasuryRelations: [{ id: 'mamie', name: 'Mamie', ...EMPTY }] }))).toBeNull();
    expect(keptPersonDetails(row({}))).toBeNull();
  });
});
