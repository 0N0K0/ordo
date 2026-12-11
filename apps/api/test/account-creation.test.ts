import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT_EXISTS_MESSAGE, createAccount } from '../src/services/account/account';

// The account of the app is created by its service only (`createAccount`): one account at most, checked and created
// under a lock; its names and password checked, its password stored hashed, its « Moi » in every workspace
// (`docs/business-rules/cross-cutting/workspaces-and-access.md`, « Compte et utilisateurs »).

const db = vi.hoisted(() => ({ users: 0, created: [] as { username: string; email: string; passwordHash: string }[], profiles: [] as string[], steps: [] as string[] }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  inTransaction: async (work: () => Promise<unknown>) => {
    db.steps.push('begin');
    const result = await work();
    db.steps.push('commit');
    return result;
  },
  prisma: {
    $executeRaw: (sql: TemplateStringsArray) => {
      // eslint-disable-next-line no-restricted-syntax -- the SQL of the lock, as sent, checked.
      db.steps.push(sql.join('?').includes('pg_advisory_xact_lock') ? 'lock' : 'sql');
      return Promise.resolve(1);
    },
    user: {
      count: () => {
        db.steps.push('count');
        return Promise.resolve(db.users);
      },
      create: ({ data }: { data: { username: string; email: string; passwordHash: string } }) => {
        db.steps.push('create');
        db.created.push(data);
        return Promise.resolve({ id: 'user', username: data.username });
      },
    },
  },
}));

vi.mock('../src/services/workspaces/jobs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/workspaces/jobs')>()),
  forEachWorkspace: async (job: (workspace: { id: string }) => Promise<unknown>) => {
    for (const id of ['pro', 'perso']) await job({ id });
  },
}));

vi.mock('../src/services/people/contributors', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/people/contributors')>()),
  ensureMeContributor: (user: { username: string }) => {
    db.profiles.push(user.username);
    return Promise.resolve();
  },
}));

/** A password strong enough, unlike the names of the account. */
const PASSWORD = 'violet-marmotte-escalier-42';

beforeEach(() => {
  db.users = 0;
  db.created = [];
  db.profiles = [];
  db.steps = [];
});

describe('creation of the account', () => {
  it('creates the account, its password hashed, and its « Moi » in every workspace', async () => {
    expect(await createAccount({ username: 'tom', email: 'tom@example.org', password: PASSWORD })).toEqual({ id: 'user', username: 'tom' });
    expect(db.created).toHaveLength(1);
    expect(db.created[0]).toMatchObject({ username: 'tom', email: 'tom@example.org' });
    expect(db.created[0]?.passwordHash).not.toContain(PASSWORD);
    expect(db.profiles).toEqual(['tom', 'tom']);
  });

  it('checks and creates under the lock of the creation, in one transaction: two creations at once make one account', async () => {
    await createAccount({ username: 'tom', email: 'tom@example.org', password: PASSWORD });
    expect(db.steps).toEqual(['begin', 'lock', 'count', 'create', 'commit']);
  });

  it('refuses a second account, writing nothing', async () => {
    db.users = 1;
    await expect(createAccount({ username: 'tom', email: 'tom@example.org', password: PASSWORD })).rejects.toThrow(ACCOUNT_EXISTS_MESSAGE);
    expect(db.created).toEqual([]);
    expect(db.profiles).toEqual([]);
  });

  it('refuses a weak password or an invalid name, writing nothing', async () => {
    await expect(createAccount({ username: 'tom', email: 'tom@example.org', password: 'tom@example.org' })).rejects.toThrow();
    await expect(createAccount({ username: 'T', email: 'tom@example.org', password: PASSWORD })).rejects.toThrow();
    expect(db.created).toEqual([]);
  });
});
