import { beforeEach, describe, expect, it, vi } from 'vitest';
import { memberToRelation, relationToMember } from '../src/services/treasury/treasury-team';
import { runInWorkspace } from '../src/workspace-context';
import { Prisma } from '../src/generated/prisma/client';
import { countingClient, rowsAnswer, type CountedQuery } from './query-counter';

// A member made a relation and a relation made a member (`docs/business-rules/finances/treasury.md`, « Équipe ou
// foyer », « Relations »): what is refused, and what each writes, in one transaction.

const fake = vi.hoisted(() => ({ client: {} as object }));
const transactions = vi.hoisted(() => ({ count: 0 }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: (work: () => Promise<unknown>) => {
    transactions.count += 1;
    return work();
  },
  afterCommit: (job: () => void) => job(),
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

/** Details of a person as stored. */
const DETAILS = { birthDate: '1990-05-04', birthdayReminders: [{ before: null, at: '09:00', days: 0 }], emails: [{ label: '', address: 'paul@example.org' }], phones: [] };

/**
 * The fake database of a test: a member Paul, « Moi », an archived member, a relation Mamie without contributor, an
 * archived relation, a routine citing Mamie's birthday.
 * @returns {ReturnType<typeof countingClient>} Client.
 */
const database = () =>
  countingClient(
    answerOf({
      contributor: [
        { id: 'paul', name: 'Paul', handle: 'paul', userId: null, teamMember: true, archivedAt: null, contactId: null, ...DETAILS },
        { id: 'me', name: 'Moi', handle: 'moi', userId: 'user', teamMember: false, archivedAt: null, contactId: null, ...DETAILS },
        { id: 'gone', name: 'Ancien', handle: 'ancien', userId: null, teamMember: true, archivedAt: new Date('2026-01-01'), contactId: null, ...DETAILS },
      ],
      treasuryRelation: [
        {
          id: 'mamie',
          name: 'Mamie',
          note: 'Garde les enfants.',
          contributorId: null,
          archivedAt: null,
          ...DETAILS,
          events: [{ id: 'lunch' }],
          beneficiaryOfTasks: [{ id: 'gift' }],
          beneficiaryOfRoutines: [],
          beneficiaryOfEvents: [],
          shoppingProducts: [],
          shoppingItems: [{ id: 'flowers' }],
          sheetItems: [],
          stockItems: [],
        },
        { id: 'old', name: 'Ancienne', note: null, contributorId: null, archivedAt: new Date('2026-01-01'), ...DETAILS },
      ],
      routine: { id: 'gifts', slotCondition: { type: 'group', id: 'g', combinator: 'and', children: [{ type: 'condition', id: 'c', field: 'schedules', operator: 'in', value: ['birthday:relation:mamie'] }] }, cases: [] },
    }),
  );

/** A relation of the same name saved meanwhile: its creation refused by the database. */
const taken = { name: false };

/**
 * Answer of the fake database: its rows, a creation of a relation refused as a unique conflict when the name is taken.
 * @param {Parameters<typeof rowsAnswer>[0]} rows Rows.
 * @returns {ReturnType<typeof rowsAnswer>} Answer.
 */
function answerOf(rows: Parameters<typeof rowsAnswer>[0]): ReturnType<typeof rowsAnswer> {
  const answer = rowsAnswer(rows);
  return (model, operation, args) =>
    taken.name && model === 'treasuryRelation' && operation === 'create'
      ? Promise.reject(new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' }))
      : answer(model, operation, args);
}

let counter = database();

beforeEach(() => {
  counter = database();
  fake.client = counter.client;
  transactions.count = 0;
  taken.name = false;
});

/**
 * Queries of a model and an operation.
 * @param {CountedQuery[]} queries Queries sent.
 * @param {string} model Model.
 * @param {string} operation Operation.
 * @returns {CountedQuery[]} Queries.
 */
const sent = (queries: CountedQuery[], model: string, operation: string) => queries.filter((query) => query.model === model && query.operation === operation);

/**
 * Runs a service in the workspace.
 * @param {() => Promise<T>} work Service.
 * @returns {Promise<T>} Result.
 */
const run = <T>(work: () => Promise<T>) => runInWorkspace({ id: 'workspace', kind: 'PERSO' }, work);

/** Writes of the fake database. */
const WRITES = new Set(['create', 'update', 'updateMany', 'delete', 'deleteMany']);

describe('memberToRelation', () => {
  it('refuses « Moi » and an archived member, nothing written', async () => {
    await expect(run(() => memberToRelation('me'))).rejects.toThrow('Vous êtes toujours membre de votre équipe ou de votre foyer.');
    await expect(run(() => memberToRelation('gone'))).rejects.toThrow('Élément archivé');
    expect(counter.queries.filter((query) => WRITES.has(query.operation))).toEqual([]);
  });

  it('refuses a name a relation took meanwhile (unique conflict), nothing else written', async () => {
    taken.name = true;
    await expect(run(() => memberToRelation('paul'))).rejects.toThrow('Une relation porte déjà ce nom.');
    expect(sent(counter.queries, 'treasuryEntryLine', 'updateMany')).toEqual([]);
    expect(sent(counter.queries, 'contributor', 'update')).toEqual([]);
  });

  it('creates the relation linked to the contributor with its details, empties the member, moves its lines and budgets', async () => {
    const settle = vi.fn(async () => async () => undefined);
    await run(() => memberToRelation('paul', settle));
    expect(transactions.count).toBe(1);
    expect(settle).toHaveBeenCalledOnce();
    const [created] = sent(counter.queries, 'treasuryRelation', 'create');
    expect(created.args).toMatchObject({ data: { name: 'Paul', contributorId: 'paul', birthDate: '1990-05-04', emails: DETAILS.emails, birthdayReminders: DETAILS.birthdayReminders } });
    expect(sent(counter.queries, 'contributor', 'update')[0].args).toMatchObject({ where: { id: 'paul' }, data: { teamMember: false, birthDate: null, emails: [], phones: [], birthdayReminders: [] } });
    expect(sent(counter.queries, 'treasuryEntryLine', 'updateMany')[0].args).toMatchObject({ where: { memberId: 'paul' }, data: { memberId: null } });
    expect(sent(counter.queries, 'treasuryBudget', 'updateMany')[0].args).toMatchObject({ where: { memberId: 'paul' }, data: { memberId: null } });
  });
});

describe('relationToMember', () => {
  it('refuses an archived relation, nothing written', async () => {
    await expect(run(() => relationToMember('old'))).rejects.toThrow('Élément archivé');
    expect(counter.queries.filter((query) => WRITES.has(query.operation))).toEqual([]);
  });

  it('creates its contributor, cites its birthday, moves its lines (no longer loans) and budgets, deletes the relation', async () => {
    const settle = vi.fn(async () => async () => undefined);
    await run(() => relationToMember('mamie', settle));
    expect(transactions.count).toBe(1);
    expect(settle).toHaveBeenCalledOnce();
    expect(sent(counter.queries, 'contributor', 'create')[0].args).toMatchObject({ data: { name: 'Mamie' } });
    const [condition] = sent(counter.queries, 'routine', 'update');
    expect(JSON.stringify(condition.args)).not.toContain('birthday:relation:mamie');
    expect(JSON.stringify(condition.args)).toContain('birthday:contributor:');
    expect(sent(counter.queries, 'treasuryEntryLine', 'updateMany')[0].args).toMatchObject({ where: { relationId: 'mamie' }, data: { relationId: null, loan: false } });
    expect(sent(counter.queries, 'treasuryBudget', 'updateMany')[0].args).toMatchObject({ where: { relationId: 'mamie' }, data: { relationId: null } });
    expect(sent(counter.queries, 'treasuryRelation', 'delete')[0].args).toMatchObject({ where: { id: 'mamie' } });
    const member = sent(counter.queries, 'contributor', 'update').at(-1)!;
    // The events it takes part in, what it is a beneficiary of and the shopping it is for have the member instead.
    expect(member.args).toMatchObject({
      data: { teamMember: true, birthDate: '1990-05-04', emails: DETAILS.emails, events: { connect: [{ id: 'lunch' }] }, beneficiaryOfTasks: { connect: [{ id: 'gift' }] }, shoppingItems: { connect: [{ id: 'flowers' }] } },
    });
  });
});
