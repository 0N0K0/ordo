import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/db';
import { mailLabels, markMails, storedMarks } from '../src/services/mail/organize';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { freshWorkspace } from './database';

// Flags of the mails kept in Ordo (`docs/business-rules/resources/mail.md`): on a server whose folders take no
// keywords, the flags and the done state of a mail are marks of Ordo, by Message-ID; deleting a flag takes it off them.

/** Message-ID of each UID of the folder, on a server that takes no keyword. */
const server = vi.hoisted(() => ({ messageIds: new Map<number, string>() }));

vi.mock('../src/services/mail/imap', async (importOriginal) => {
  const imap = await importOriginal<typeof import('../src/services/mail/imap')>();
  const client = {
    getMailboxLock: async () => ({ release: () => undefined }),
    /**
     * Envelopes of the messages asked for.
     * @param {number[]} uids UIDs.
     * @yields {{ uid: number, envelope: { messageId: string } }} Envelope.
     */
    async *fetch(uids: number[]) {
      for (const uid of uids) if (server.messageIds.has(uid)) yield { uid, envelope: { messageId: `<${server.messageIds.get(uid)}>` } };
    },
  };
  return { ...imap, withImap: (_accountId: string, operation: (imap: typeof client) => unknown) => operation(client) };
});

let workspace: WorkspaceScope;
let accountId: string;

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

beforeEach(async () => {
  workspace = await freshWorkspace();
  server.messageIds = new Map([
    [1, 'one@example.org'],
    [2, 'two@example.org'],
  ]);
  // The mail accounts stay through the purge (their credentials): the one of the test is made once.
  const connection = { imapHost: 'imap', imapPort: 993, imapUser: 'u', imapPassword: 'p', smtpHost: 'smtp', smtpPort: 465, smtpUser: 'u', smtpPassword: 'p' };
  const label = 'Boîte des tests de drapeaux';
  accountId = (await inWorkspace(async () => (await prisma.mailAccount.findFirst({ where: { label } })) ?? prisma.mailAccount.create({ data: { label, email: 'moi@example.org', ...connection } }))).id;
});

describe('drapeaux gardés dans Ordo', () => {
  it('sets and takes off a flag, keeps the done state, in the order of the flags', async () => {
    await inWorkspace(async () => {
      const urgent = await mailLabels.create({ label: 'Urgent', color: '#fa5252' });
      const invoice = await mailLabels.create({ label: 'Facture', color: '#228be6' });
      await markMails(accountId, 'INBOX', [1, 2], { labelId: invoice.id, on: true });
      await markMails(accountId, 'INBOX', [1], { labelId: urgent.id, on: true });
      // Set twice: once.
      await markMails(accountId, 'INBOX', [1], { labelId: urgent.id, on: true });
      await markMails(accountId, 'INBOX', [1], { done: true });
      const marks = await storedMarks(accountId);
      expect(marks.get('one@example.org')).toEqual({ labelIds: [urgent.id, invoice.id], done: true });
      expect(marks.get('two@example.org')).toEqual({ labelIds: [invoice.id], done: false });
      await markMails(accountId, 'INBOX', [1], { labelId: invoice.id, on: false });
      expect((await storedMarks(accountId, { messageId: 'one@example.org' })).get('one@example.org')).toEqual({ labelIds: [urgent.id], done: true });
      expect([...(await storedMarks(accountId, { done: true })).keys()]).toEqual(['one@example.org']);
    });
  });

  it('takes a deleted flag off the mails', async () => {
    await inWorkspace(async () => {
      const urgent = await mailLabels.create({ label: 'Urgent', color: '#fa5252' });
      await markMails(accountId, 'INBOX', [1, 2], { labelId: urgent.id, on: true });
      await mailLabels.remove(urgent.id);
      expect((await storedMarks(accountId)).get('one@example.org')).toEqual({ labelIds: [], done: false });
      expect(await prisma.mailMarkLabel.count()).toBe(0);
    });
  });
});
