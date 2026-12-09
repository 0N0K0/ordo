import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword } from '../src/auth/crypto';
import { changePassword, resetPassword } from '../src/services/account/account';

// A new password closes the sessions of the account (`docs/business-rules/cross-cutting/workspaces-and-access.md`,
// « Mot de passe »): every one after a reset link, every one but the current one after a change made signed in.

const db = vi.hoisted(() => ({ passwordHash: '', sessionDeletions: [] as unknown[], mails: [] as string[] }));

/** The user of the fake database. */
const USER = { id: 'user', username: 'tom', email: 'tom@example.org', pendingEmail: null };

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: {
    user: {
      findUniqueOrThrow: () => Promise.resolve({ ...USER, passwordHash: db.passwordHash }),
      update: () => Promise.resolve(USER),
    },
    authToken: {
      findUnique: () => Promise.resolve({ type: 'PASSWORD_RESET', expiresAt: new Date(Date.now() + 60_000), user: { ...USER, passwordHash: db.passwordHash } }),
      deleteMany: () => Promise.resolve({ count: 0 }),
    },
    session: {
      deleteMany: (args: unknown) => {
        db.sessionDeletions.push(args);
        return Promise.resolve({ count: 1 });
      },
    },
    $transaction: (writes: Promise<unknown>[]) => Promise.all(writes),
  },
}));

vi.mock('../src/auth/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/auth/rate-limit')>()),
  consume: () => Promise.resolve(),
  reset: () => Promise.resolve(),
}));

vi.mock('../src/mail/mailer', () => ({
  sendMail: ({ subject }: { subject: string }) => {
    db.mails.push(subject);
    return Promise.resolve();
  },
}));

/** The current password of the account. */
const CURRENT = 'ancien-mot-de-passe-solide-7';
/** The new password, strong enough. */
const NEXT = 'violet-marmotte-escalier-42';

beforeAll(async () => {
  db.passwordHash = await hashPassword(CURRENT);
});

beforeEach(() => {
  db.sessionDeletions = [];
  db.mails = [];
});

describe('sessions closed by a new password', () => {
  it('a reset link closes every session of the account', async () => {
    await resetPassword('token', NEXT);
    expect(db.sessionDeletions).toEqual([{ where: { userId: 'user' } }]);
  });

  it('a change made signed in keeps the current session only', async () => {
    await changePassword({ id: 'current', userId: 'user' }, CURRENT, NEXT);
    expect(db.sessionDeletions).toEqual([{ where: { userId: 'user', id: { not: 'current' } } }]);
  });

  it('a wrong current password closes nothing', async () => {
    await expect(changePassword({ id: 'current', userId: 'user' }, 'pas-le-bon-mot-de-passe', NEXT)).rejects.toThrow('Mot de passe actuel incorrect.');
    expect(db.sessionDeletions).toEqual([]);
  });
});
