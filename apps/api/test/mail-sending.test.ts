import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MailAccount } from '../src/generated/prisma/client';
import { clientError } from '../src/graphql/errors';
import { findActiveAccount } from '../src/services/mail/accounts';
import { deliverMessage } from '../src/services/mail/sender';
import { sendScheduled } from '../src/services/mail/scheduled';

// Sending a mail (`docs/business-rules/resources/mail.md`): once it is sent by SMTP, nothing that follows is an
// error (sent again otherwise); a scheduled mail that fails keeps a message written for the user.

/** The SMTP server, the copies in the projects, the scheduled mail stored, told not reached. */
const fake = vi.hoisted(() => ({
  smtpError: null as Error | null,
  sent: 0,
  projectsError: null as Error | null,
  sentWriteError: null as Error | null,
  stored: { status: 'PENDING', error: null as string | null },
}));

vi.mock('../src/services/mail/accounts', () => ({
  createSmtpTransport: () => ({
    /**
     * Sends a mail, or fails as told.
     * @returns {Promise<void>}
     */
    sendMail: async () => {
      if (fake.smtpError) throw fake.smtpError;
      fake.sent += 1;
    },
  }),
  /**
   * Refusal of the SMTP server, as the API words it.
   * @param {unknown} error Error.
   * @param {string} what Action.
   * @returns {never} Throws.
   */
  rethrowSmtpError: (error: unknown, what: string) => {
    throw clientError('BAD_USER_INPUT', `${what} (${(error as Error).message}).`);
  },
  findActiveAccount: vi.fn(async () => ({ id: 'account', saveSent: false })),
}));

vi.mock('../src/services/mail/secret', () => ({ decryptSecret: () => 'secret' }));

vi.mock('../src/services/mail/linked', () => ({
  conversationProjects: async () => ['project'],
  /**
   * Copies the sent mail into its projects, or fails as told (a project deleted meanwhile…).
   * @returns {Promise<void>}
   */
  copySentToProjects: async (_raw: Buffer, _accountId: string, projectIds: string[]) => {
    if (fake.projectsError) throw fake.projectsError;
    return projectIds;
  },
}));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: {
    scheduledMail: {
      updateMany: async ({ data }: { data: { status: string } }) => {
        fake.stored = { ...fake.stored, ...data };
        return { count: 1 };
      },
      findUniqueOrThrow: async () => ({ id: 'scheduled', accountId: 'account', raw: new Uint8Array(), copy: new Uint8Array(), recipients: ['a@example.org'], references: [], projectId: null }),
      update: async ({ data }: { data: { status: string; error?: string } }) => {
        if (data.status === 'SENT' && fake.sentWriteError) throw fake.sentWriteError;
        return (fake.stored = { ...fake.stored, ...data });
      },
    },
  },
}));

const account = { id: 'account', email: 'moi@example.org', saveSent: false, smtpPassword: 'x' } as MailAccount;
const message = { raw: Buffer.from('raw'), copy: Buffer.from('copy'), recipients: ['a@example.org'], references: [] };

beforeEach(() => {
  fake.smtpError = null;
  fake.sent = 0;
  fake.projectsError = null;
  fake.sentWriteError = null;
  fake.stored = { status: 'PENDING', error: null };
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('deliverMessage', () => {
  it('gives the projects the sent mail was copied into', async () => {
    await expect(deliverMessage(account, message, 'project')).resolves.toEqual(['project']);
  });

  it('does not fail a mail sent when its copy into the projects fails', async () => {
    fake.projectsError = new Error('Foreign key constraint violated');
    await expect(deliverMessage(account, message, 'project')).resolves.toEqual([]);
    expect(fake.sent).toBe(1);
  });

  it('fails when the SMTP server refuses the mail', async () => {
    fake.smtpError = new Error('550 refused');
    await expect(deliverMessage(account, message, null)).rejects.toThrow('Envoi impossible (550 refused).');
  });
});

describe('sendScheduled', () => {
  it('is sent once even when its copy into the projects fails', async () => {
    fake.projectsError = new Error('Foreign key constraint violated');
    await sendScheduled('scheduled');
    expect(fake.stored.status).toBe('SENT');
  });

  it('is never noted as failed once sent, even when its state cannot be written', async () => {
    fake.sentWriteError = new Error('connection lost');
    await expect(sendScheduled('scheduled')).resolves.toBeUndefined();
    expect(fake.sent).toBe(1);
    expect(fake.stored.status).toBe('SENDING');
  });

  it('keeps the message written for the user (an SMTP refusal)', async () => {
    fake.smtpError = new Error('550 refused');
    await expect(sendScheduled('scheduled')).rejects.toThrow();
    expect(fake.stored).toMatchObject({ status: 'FAILED', error: 'Envoi impossible (550 refused).' });
  });

  it('keeps a plain message for any other error', async () => {
    vi.mocked(findActiveAccount).mockRejectedValueOnce(new Error('Prisma: connection lost at 10.0.0.1'));
    await expect(sendScheduled('scheduled')).rejects.toThrow();
    expect(fake.stored).toMatchObject({ status: 'FAILED', error: 'Envoi impossible.' });
  });
});
