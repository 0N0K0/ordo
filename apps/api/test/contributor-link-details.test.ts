import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GraphQLError } from 'graphql';
import { contributorLink, LINK_DETAILS_LOST } from '../src/services/people/contributor-links';
import { clientError } from '../src/graphql/errors';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer, type CountedQuery } from './query-counter';

// A member linked to a relation or a contact (`docs/business-rules/cross-cutting/people.md`, « Lien d'un
// contributeur »): its details go there, those the target already has (or cannot hold) erased once confirmed, its
// row emptied, in one transaction; the question asked once with the occurrences lost.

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
 * The fake database of a test: the members Paul (with details) and Léa (without), Jo linked to Mamie, a relation « Paul D. » with
 * its own birth date, a relation « Mamie » without details, a contact « Paul D. » without email.
 * @returns {ReturnType<typeof countingClient>} Client.
 */
const database = () =>
  countingClient(
    rowsAnswer({
      contributor: [
        { id: 'paul', name: 'Paul', userId: null, teamMember: true, archivedAt: null, ...UNLINKED, ...DETAILS },
        { id: 'lea', name: 'Léa', userId: null, teamMember: true, archivedAt: null, ...UNLINKED, ...EMPTY },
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

  it('moves nothing from a contributor that is not a member (its stored details kept), asks nothing', async () => {
    const save = await run(() => contributorLink({ id: 'jo', userId: null }, { kind: 'RELATION', relationId: 'pauld' }));
    await run(() => save('jo'));
    expect(sent('treasuryRelation', 'update')[0].args).toEqual({ where: { id: 'pauld' }, data: { contributorId: 'jo' } });
    expect(sent('contributor', 'update')[0].args).toEqual({ where: { id: 'jo' }, data: { teamMember: false, contactId: null } });
  });
});
