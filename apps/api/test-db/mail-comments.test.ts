import type { ListResponse } from 'imapflow';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/db';
import { addComment } from '../src/services/core/comments';
import { deleteDraft } from '../src/services/mail/drafts';
import { assertMailAt, deleteMessages, DRAFT_COMMENTS } from '../src/services/mail/reader';
import { deleteFolder } from '../src/services/mail/organize';
import { assertMailCopy } from '../src/services/mail/linked';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { projectFactory, workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';

// Comments of a mail (`docs/business-rules/resources/mail.md`): the mail checked on its server (or its copy kept in a
// project, for a mail read from it) when one is added;
// deleted with the mail when it is deleted for good, unless a project keeps a copy of it.

/**
 * The mail server, told not reached: its folders (`Projets` only holds `Projets/Ancien`), the UIDs in each one, the
 * Message-ID of each UID, the folder open, what was moved or deleted.
 */
const server = vi.hoisted(() => ({
  folders: [] as ListResponse[],
  contents: new Map<string, number[]>(),
  messageIds: new Map<number, string>(),
  open: '',
  moved: [] as number[],
  deleted: [] as number[],
  deletedFolders: [] as string[],
}));

vi.mock('../src/services/mail/imap', async (importOriginal) => {
  const imap = await importOriginal<typeof import('../src/services/mail/imap')>();
  const client = {
    list: async () => server.folders,
    /**
     * Opens a folder (refused for one that only holds others, as servers do).
     * @param {string} path Folder.
     * @returns {Promise<{ release: () => void }>} Lock.
     */
    getMailboxLock: async (path: string) => {
      const folder = server.folders.find((item) => item.path === path);
      if (folder && !imap.isSelectable(folder)) throw new Error(`${path} cannot be opened`);
      server.open = path;
      return { release: () => undefined };
    },
    search: async () => server.contents.get(server.open) ?? [],
    /**
     * Envelopes of the messages asked for.
     * @param {number[]} uids UIDs.
     * @yields {{ uid: number, envelope: { messageId: string } }} Envelope.
     */
    async *fetch(uids: number[]) {
      for (const uid of uids) if (server.messageIds.has(uid)) yield { uid, envelope: { messageId: `<${server.messageIds.get(uid)}>` } };
    },
    messageMove: async (uids: number[]) => void server.moved.push(...uids),
    messageDelete: async (uids: number[]) => void server.deleted.push(...uids),
    mailboxDelete: async (path: string) => void server.deletedFolders.push(path),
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

/**
 * Message-IDs of the mails that still have comments.
 * @returns {Promise<string[]>} Message-IDs, sorted.
 */
const commented = async () => (await inWorkspace(() => prisma.comment.findMany({ select: { mailHeaderId: true } }))).map((comment) => comment.mailHeaderId!).sort();

beforeEach(async () => {
  workspace = await freshWorkspace();
  server.messageIds = new Map([
    [1, 'one@example.org'],
    [2, 'two@example.org'],
  ]);
  /**
   * A folder of the server.
   * @param {string} path Path.
   * @param {object} [more] Special use, flags. Optional.
   * @returns {object} Folder.
   */
  const folder = (path: string, more: { specialUse?: string; flags?: string[] } = {}) => ({ path, name: path.split('/').at(-1)!, delimiter: '/', specialUse: more.specialUse, flags: new Set(more.flags ?? []) }) as ListResponse;
  // eslint-disable-next-line no-restricted-syntax -- the flag the server gives a folder that only holds others.
  server.folders = [folder('INBOX', { specialUse: '\\Inbox' }), folder('Trash', { specialUse: '\\Trash' }), folder('Drafts', { specialUse: '\\Drafts' }), folder('Projets', { flags: ['\\Noselect'] }), folder('Projets/Ancien')];
  server.contents = new Map([['Projets/Ancien', [1, 2]]]);
  server.moved = [];
  server.deleted = [];
  server.deletedFolders = [];
  // The mail accounts stay through the purge (their credentials): the one of the test is made once.
  const connection = { imapHost: 'imap', imapPort: 993, imapUser: 'u', imapPassword: 'p', smtpHost: 'smtp', smtpPort: 465, smtpUser: 'u', smtpPassword: 'p' };
  const label = 'Boîte des tests de commentaires';
  accountId = (await inWorkspace(async () => (await prisma.mailAccount.findFirst({ where: { label } })) ?? prisma.mailAccount.create({ data: { label, email: 'moi@example.org', ...connection } }))).id;
  await inWorkspace(async () => {
    await prisma.comment.createMany({ data: [{ body: 'Un', mailHeaderId: 'one@example.org' }, { body: 'Deux', mailHeaderId: 'two@example.org' }] });
  });
});

describe('commentaires d’un mail', () => {
  it('checks the mail at its place when a comment is added', async () => {
    await expect(inWorkspace(() => assertMailAt({ accountId, folder: 'INBOX', uid: 1 }, 'one@example.org'))).resolves.toBeUndefined();
    await expect(inWorkspace(() => assertMailAt({ accountId, folder: 'INBOX', uid: 1 }, 'two@example.org'))).rejects.toThrow('Élément introuvable.');
    await expect(inWorkspace(() => assertMailAt({ accountId, folder: 'INBOX', uid: 9 }, 'one@example.org'))).rejects.toThrow('Élément introuvable.');
    await expect(inWorkspace(() => addComment('MAIL', 'one@example.org', 'Trois'))).resolves.toMatchObject({ mailHeaderId: 'one@example.org' });
  });

  it('checks the copy kept in a project when a comment is added to a mail read from it', async () => {
    /**
     * A copy of a mail kept in a new project of the workspace open.
     * @param {string} messageId Message-ID.
     * @returns {Promise<string>} Copy id.
     */
    const copyOf = async (messageId: string) => {
      const project = await projectFactory.create({ label: 'Chantier' });
      return (await prisma.mailMessage.create({ data: { projectId: project.id, messageId, subject: 'Devis', fromAddress: 'a@example.org', to: [], cc: [], date: new Date() } })).id;
    };
    const copy = await inWorkspace(() => copyOf('kept@example.org'));
    const elsewhere = await runInWorkspace(await workspaceOf('PERSO', 'Maison'), () => copyOf('kept@example.org'));
    await expect(inWorkspace(() => assertMailCopy(copy, 'kept@example.org'))).resolves.toBeUndefined();
    await expect(inWorkspace(() => assertMailCopy(copy, 'one@example.org'))).rejects.toThrow('Élément introuvable.');
    await expect(inWorkspace(() => assertMailCopy('unknown', 'kept@example.org'))).rejects.toThrow('Élément introuvable.');
    // A copy of another workspace is not read from this one.
    await expect(inWorkspace(() => assertMailCopy(elsewhere, 'kept@example.org'))).rejects.toThrow('Élément introuvable.');
  });

  it('keeps them while the mail is only in the trash', async () => {
    await inWorkspace(() => deleteMessages(accountId, 'INBOX', [1, 2]));
    expect(server.moved).toEqual([1, 2]);
    expect(await commented()).toEqual(['one@example.org', 'two@example.org']);
  });

  it('deletes them with the mail deleted for good, unless a project keeps a copy', async () => {
    await inWorkspace(async () => {
      const project = await projectFactory.create({ label: 'Chantier' });
      await prisma.mailMessage.create({ data: { projectId: project.id, messageId: 'two@example.org', subject: 'Devis', fromAddress: 'a@example.org', to: [], cc: [], date: new Date() } });
    });
    await inWorkspace(() => deleteMessages(accountId, 'Trash', [1, 2]));
    expect(server.deleted).toEqual([1, 2]);
    expect(await commented()).toEqual(['two@example.org']);
  });

  it('deletes those of the mails of a folder deleted, the folders that only hold others skipped', async () => {
    await inWorkspace(() => deleteFolder(accountId, 'Projets'));
    expect(server.deletedFolders).toEqual(['Projets/Ancien', 'Projets']);
    expect(await commented()).toEqual([]);
  });

  it('refuses a comment on a draft', async () => {
    await expect(inWorkspace(() => assertMailAt({ accountId, folder: 'Drafts', uid: 1 }, 'one@example.org'))).rejects.toThrow(DRAFT_COMMENTS);
  });

  it('deletes those of a draft deleted', async () => {
    await inWorkspace(() => deleteDraft(accountId, 'Drafts', 1));
    expect(await commented()).toEqual(['two@example.org']);
  });
});
