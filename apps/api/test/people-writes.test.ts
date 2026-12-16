import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sameName } from '@ordo/shared';
import { deleteClient, setClientArchived } from '../src/services/projects/clients';
import { setContributorGithubLogin } from '../src/services/github/links-admin';
import { addMember, removeMember } from '../src/services/treasury/treasury-team';
import { setTeamMember, updateMemberOwnDetails } from '../src/services/people/contributors';
import { contributorLink } from '../src/services/people/contributor-links';
import { ARCHIVED_MESSAGE } from '../src/services/core/archive';
import { countingClient, rowsAnswer, type CountedQuery } from './query-counter';
import { runInWorkspace } from '../src/workspace-context';
import { changedLinkRows } from '../src/services/core/relations';

// The people written by the services of their domain: a client archived, restored or deleted with its contacts and
// their contributors (`docs/business-rules/cross-cutting/archiving.md`), a GitHub login
// (`docs/business-rules/cross-cutting/github.md`), a member added, removed, its details, a relation becoming a member,
// a contributor linked to a relation (`docs/business-rules/finances/treasury.md`, « Équipe ou foyer »): what each writes.

const fake = vi.hoisted(() => ({ client: {} as object }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: (work: () => Promise<unknown>) => work(),
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

/** Contributor rows as the links of a contributor read them (`CONTRIBUTOR_LINK_SELECT`): linked to nothing. */
const UNLINKED = { contactId: null, contact: null, treasuryRelations: [], birthDate: null, birthdayReminders: [], emails: [], phones: [] };

/** Rows of the fake database: an active client, Paul (not a member), Léa with a GitHub login, an archived one, a relation Mamie. */
const ROWS = {
  client: { id: 'client', name: 'Atelier', archivedAt: null, iconId: null },
  contributor: [
    { id: 'paul', name: 'Paul', handle: 'paul', userId: null, teamMember: false, archivedAt: null, githubLogin: null, ...UNLINKED },
    { id: 'lea', name: 'Léa', handle: 'lea', userId: null, teamMember: false, archivedAt: null, githubLogin: 'lea-gh', ...UNLINKED },
    { id: 'gone', name: 'Ancien', handle: 'ancien', userId: null, teamMember: false, archivedAt: new Date('2026-01-01'), githubLogin: null, ...UNLINKED },
  ],
  treasuryRelation: { id: 'mamie', name: 'Mamie', contributorId: null, archivedAt: null, birthDate: '1950-03-02', birthdayReminders: [], emails: [], phones: [] },
};

/**
 * Answer of the fake database: its rows, a contributor looked for by its GitHub login found by that login (whatever
 * the case).
 * @param {object} rows Rows.
 * @returns {ReturnType<typeof rowsAnswer>} Answer.
 */
const answerOf =
  (rows: typeof ROWS | Record<string, unknown>): ReturnType<typeof rowsAnswer> =>
  (model, operation, args) => {
    const login = (args as { where?: { githubLogin?: { equals: string } } } | undefined)?.where?.githubLogin?.equals;
    if (model === 'contributor' && operation === 'findFirst' && login) return ROWS.contributor.find((row) => Boolean(row.githubLogin && sameName(row.githubLogin, login))) ?? null;
    return rowsAnswer(rows as Parameters<typeof rowsAnswer>[0])(model, operation, args);
  };

let counter = countingClient(answerOf(ROWS));

/** Models of the writes of each batch sent to `$transaction`, in order. */
let batches: string[][] = [];

/**
 * The fake database of a test, its `$transaction` batches recorded: each write sent knows its model and operation.
 * @param {object} rows Rows.
 * @returns {void}
 */
function useDatabase(rows: typeof ROWS | Record<string, unknown>): void {
  counter = countingClient(answerOf(rows));
  batches = [];
  const sent = new WeakMap<object, string>();
  const inner = counter.client as Record<string, unknown>;
  fake.client = new Proxy(inner, {
    get(target, key) {
      const value = Reflect.get(target, key);
      if (key === '$transaction') {
        return (work: unknown) => {
          if (Array.isArray(work)) batches.push(work.map((write: object) => sent.get(write) ?? '?'));
          return (value as (work: unknown) => Promise<unknown>)(work);
        };
      }
      if (typeof key !== 'string' || key.startsWith('$')) return value;
      return new Proxy(value as object, {
        get: (model, operation) => (args?: unknown) => {
          const promise = (Reflect.get(model, operation) as (args?: unknown) => Promise<unknown>)(args);
          sent.set(promise, `${key}.${String(operation)}`);
          return promise;
        },
      });
    },
  });
}

beforeEach(() => {
  useDatabase(ROWS);
});

/**
 * Writes sent to a model.
 * @param {CountedQuery[]} queries Queries sent.
 * @param {string} model Model.
 * @returns {{ operation: string, args: unknown }[]} Writes.
 */
const writesOf = (queries: CountedQuery[], model: string) =>
  queries.filter((query) => query.model === model && /^(create|update|upsert|delete)/.test(query.operation)).map(({ operation, args }) => ({ operation, args }));

describe('client archived, restored or deleted', () => {
  it('archives its active contacts and the contributors linked to them (never « Moi »), along with it', async () => {
    await setClientArchived('client', true);
    const along = { archivedAt: expect.any(Date), archivedByCascade: true };
    expect(writesOf(counter.queries, 'clientContact')).toEqual([{ operation: 'updateMany', args: { where: { clientId: 'client', archivedAt: null }, data: along } }]);
    expect(writesOf(counter.queries, 'contributor')).toEqual([{ operation: 'updateMany', args: { where: { contact: { is: { clientId: 'client' } }, userId: null, archivedAt: null }, data: along } }]);
  });

  it('sends the client, its projects, its contacts and their contributors in one transaction', async () => {
    await setClientArchived('client', true);
    expect(batches).toEqual([['client.update', 'project.updateMany', 'clientContact.updateMany', 'contributor.updateMany']]);
  });

  it('restores only those archived along with it', async () => {
    useDatabase({ ...ROWS, client: { ...ROWS.client, archivedAt: new Date('2026-01-01') } });
    await setClientArchived('client', false);
    const restored = { archivedAt: null, archivedByCascade: false };
    expect(writesOf(counter.queries, 'clientContact')).toEqual([{ operation: 'updateMany', args: { where: { clientId: 'client', archivedByCascade: true }, data: restored } }]);
    expect(writesOf(counter.queries, 'contributor')).toEqual([{ operation: 'updateMany', args: { where: { contact: { is: { clientId: 'client' } }, userId: null, archivedByCascade: true }, data: restored } }]);
  });

  it.each([
    ['with its projects', true, ['contributor.updateMany', 'project.deleteMany', 'client.delete']],
    ['its projects kept, without client', false, ['contributor.updateMany', 'project.updateMany', 'client.delete']],
  ])('deleted %s: the contributors of its contacts stay archived on their own, in the same transaction', async (_label, deleteProjects, batch) => {
    await runInWorkspace({ id: 'workspace', kind: 'PRO' }, () => deleteClient('client', deleteProjects));
    expect(writesOf(counter.queries, 'contributor')).toEqual([{ operation: 'updateMany', args: { where: { contact: { is: { clientId: 'client' } } }, data: { archivedByCascade: false } } }]);
    expect(batches).toEqual([batch]);
  });
});

describe('GitHub login of a contributor', () => {
  it('writes the login, without its « @ »', async () => {
    await setContributorGithubLogin('paul', '@paul-gh');
    expect(writesOf(counter.queries, 'contributor')).toEqual([{ operation: 'update', args: { where: { id: 'paul' }, data: { githubLogin: 'paul-gh' } } }]);
  });

  it('refuses the login of another contributor, writing nothing', async () => {
    await expect(setContributorGithubLogin('paul', 'LEA-GH')).rejects.toThrow('Ce login GitHub est déjà celui de Léa.');
    expect(writesOf(counter.queries, 'contributor')).toEqual([]);
  });

  it('refuses an archived contributor, writing nothing', async () => {
    await expect(setContributorGithubLogin('gone', 'ancien-gh')).rejects.toThrow(ARCHIVED_MESSAGE);
    expect(writesOf(counter.queries, 'contributor')).toEqual([]);
  });
});

describe('member of the team or household', () => {
  it('an existing contributor becomes a member, then stops being one', async () => {
    await addMember({ contributorId: 'paul' });
    await removeMember('paul');
    expect(writesOf(counter.queries, 'contributor')).toEqual([
      { operation: 'update', args: { where: { id: 'paul' }, data: { teamMember: true } } },
      { operation: 'update', args: { where: { id: 'paul' }, data: { teamMember: false } } },
    ]);
  });

  it('its own details written on its row, nothing else', async () => {
    await updateMemberOwnDetails('paul', { birthDate: '1990-05-04', emails: [{ label: '', address: 'paul@example.org' }] });
    expect(writesOf(counter.queries, 'contributor')).toEqual([{ operation: 'update', args: { where: { id: 'paul' }, data: { birthDate: '1990-05-04', emails: [{ label: '', address: 'paul@example.org' }] } } }]);
  });

  it('a relation becoming a member: each domain gives the rows the relation is in or for its contributor instead', async () => {
    // A person replaced is no change of the row: its time of last change, when it has one, written back as it was.
    const changed = new Date('2026-01-02T03:04:05Z');
    useDatabase({
      ...ROWS,
      task: { id: 'gift', updatedAt: changed },
      routine: { id: 'call', updatedAt: changed },
      calendarEvent: { id: 'lunch', updatedAt: changed },
      shoppingProduct: { id: 'tea', updatedAt: changed },
      shoppingItem: { id: 'flowers' },
      listItem: { id: 'cake' },
    });
    await setTeamMember('paul', true, { details: { birthDate: '1950-03-02' }, replacing: 'mamie' });
    /**
     * Rows looked for by the relation and written with the contributor instead, through two relations of a model.
     * @param {string} relations Relation of the relations.
     * @param {string} contributors Relation of the contributors.
     * @param {string} id Row found.
     * @param {boolean} [dated] The model has a time of last change. Optional. Default = true.
     * @returns {object} Query and write expected.
     */
    const replaced = (relations: string, contributors: string, id: string, dated = true) => ({
      found: { where: { [relations]: { some: { relationId: 'mamie' } } }, select: { id: true, ...(dated && { updatedAt: true }) } },
      written: {
        operation: 'update',
        args: { where: { id }, data: { [contributors]: changedLinkRows('contributorId', ['paul'], []), [relations]: changedLinkRows('relationId', [], ['mamie']), ...(dated && { updatedAt: changed }) } },
      },
    });
    const expected = {
      task: [replaced('beneficiaryRelations', 'beneficiaries', 'gift')],
      routine: [replaced('beneficiaryRelations', 'beneficiaries', 'call')],
      calendarEvent: [replaced('relations', 'contributors', 'lunch'), replaced('beneficiaryRelations', 'beneficiaries', 'lunch')],
      shoppingProduct: [replaced('relations', 'members', 'tea')],
      shoppingItem: [replaced('relations', 'members', 'flowers', false)],
      listItem: [replaced('relations', 'members', 'cake', false)],
    };
    for (const [model, rows] of Object.entries(expected)) {
      expect(counter.queries.filter((query) => query.model === model && query.operation === 'findMany').map((query) => query.args)).toEqual(rows.map((row) => row.found));
      expect(writesOf(counter.queries, model)).toEqual(rows.map((row) => row.written));
    }
    expect(writesOf(counter.queries, 'contributor')).toEqual([{ operation: 'update', args: { where: { id: 'paul' }, data: { teamMember: true, birthDate: '1950-03-02' } } }]);
  });
});

describe('contributor linked to a relation', () => {
  it('the relations it had lose it, the one chosen takes it, by the service of the relations', async () => {
    const save = await contributorLink({ id: 'paul', userId: null }, { kind: 'RELATION', relationId: 'mamie' });
    await save('paul');
    expect(writesOf(counter.queries, 'treasuryRelation')).toEqual([
      { operation: 'updateMany', args: { where: { contributorId: 'paul', id: { not: 'mamie' } }, data: { contributorId: null } } },
      { operation: 'update', args: { where: { id: 'mamie' }, data: expect.objectContaining({ contributorId: 'paul' }) } },
    ]);
  });
});
