import type { ListResponse } from 'imapflow';
import { EMPTY_MAIL_SEARCH } from '@ordo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/db';
import { copySentToProjects, unlinkMail } from '../src/services/mail/linked';
import { deleteMessages, mailDeletion, restoreMessages } from '../src/services/mail/reader';
import { folderLostComments } from '../src/services/mail/organize';
import { createSearch, keptMailCopies, searchCriteria, updateSearch } from '../src/services/mail/searches';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { projectFactory, workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';

// Mails of the projects and the trash (`docs/business-rules/resources/mail.md`): a copy unlinked only from a project
// not archived; the boxes, flags and project of a search folder checked; the copies kept in Ordo only; a mail moved to the trash
// put back; the comments lost with a deletion for good counted.

/**
 * The mail server, told not reached: its folders, the UIDs in each one, the Message-ID of each UID, the folder open,
 * the moves, the accounts out of reach.
 */
const server = vi.hoisted(() => ({
  folders: [] as ListResponse[],
  contents: new Map<string, number[]>(),
  messageIds: new Map<number, string>(),
  open: '',
  moves: [] as { from: string; uids: number[]; to: string }[],
  unreachable: new Set<string>(),
  /** The server gives the new UIDs of the mails moved (UIDPLUS), numbered from `nextUid`. */
  uidplus: false,
  nextUid: 100,
  uidValidity: 7n,
}));

/**
 * Message-IDs a search looks for (one header, or an « or » of headers; the server matches a part of the header, case
 * insensitive), or null for another search.
 * @param {object} query IMAP search.
 * @returns {string[] | null} Message-IDs.
 */
function headersOf(query: { header?: { 'message-id': string }; or?: { header?: { 'message-id': string } }[] }): string[] | null {
  if (query.header) return [query.header['message-id']];
  if (query.or?.every((item) => item.header)) return query.or.map((item) => item.header!['message-id']);
  return null;
}

vi.mock('../src/services/mail/imap', async (importOriginal) => {
  const imap = await importOriginal<typeof import('../src/services/mail/imap')>();
  const client = {
    list: async () => server.folders,
    /**
     * Opens a folder.
     * @param {string} path Folder.
     * @returns {Promise<{ release: () => void }>} Lock.
     */
    /**
     * The folder open: its UIDVALIDITY.
     * @returns {{ uidValidity: bigint }} Folder.
     */
    get mailbox() {
      return { uidValidity: server.uidValidity };
    },
    getMailboxLock: async (path: string) => {
      server.open = path;
      return { release: () => undefined };
    },
    /**
     * UIDs of the open folder, those of the Message-IDs looked for.
     * @param {object} query IMAP search.
     * @returns {Promise<number[]>} UIDs.
     */
    search: async (query: { uid?: string }) => {
      const uids = server.contents.get(server.open) ?? [];
      if (query.uid) return uids.filter((uid) => query.uid!.split(',').includes(String(uid)));
      const ids = headersOf(query as Parameters<typeof headersOf>[0]);
      return ids ? uids.filter((uid) => ids.some((id) => (server.messageIds.get(uid) ?? '').toLowerCase().includes(id.toLowerCase()))) : uids;
    },
    /**
     * Envelopes of the messages asked for.
     * @param {number[]} uids UIDs.
     * @yields {{ uid: number, envelope: { messageId: string } }} Envelope.
     */
    async *fetch(uids: number[]) {
      for (const uid of uids) if (server.messageIds.has(uid)) yield { uid, envelope: { messageId: `<${server.messageIds.get(uid)}>` } };
    },
    /**
     * Moves messages of the open folder: new UIDs with UIDPLUS (told back), else they keep theirs here.
     * @param {number[]} uids UIDs.
     * @param {string} to Target folder.
     * @returns {Promise<object>} What the server tells.
     */
    messageMove: async (uids: number[], to: string) => {
      server.moves.push({ from: server.open, uids, to });
      const uidMap = new Map(uids.map((uid) => [uid, server.uidplus ? server.nextUid++ : uid]));
      for (const [from, moved] of uidMap) server.messageIds.set(moved, server.messageIds.get(from)!);
      server.contents.set(server.open, (server.contents.get(server.open) ?? []).filter((uid) => !uids.includes(uid)));
      server.contents.set(to, [...(server.contents.get(to) ?? []), ...uidMap.values()]);
      return server.uidplus ? { path: server.open, destination: to, uidMap, uidValidity: server.uidValidity } : { path: server.open, destination: to };
    },
    messageDelete: async () => undefined,
  };
  return {
    ...imap,
    withImap: (accountId: string, operation: (imap: typeof client) => unknown) => {
      if (server.unreachable.has(accountId)) throw new Error('unreachable');
      return operation(client);
    },
  };
});

let workspace: WorkspaceScope;
let accountId: string;
let archivedAccountId: string;

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/**
 * A folder of the server.
 * @param {string} path Path.
 * @param {string} [specialUse] Special use. Optional.
 * @returns {ListResponse} Folder.
 */
const folder = (path: string, specialUse?: string) => ({ path, name: path, delimiter: '/', specialUse, flags: new Set<string>() }) as ListResponse;

/**
 * A copy of a mail in a project.
 * @param {string} projectId Project.
 * @param {string} messageId Message-ID.
 * @param {string | null} account Box it comes from.
 * @returns {Promise<{ id: string }>} Copy.
 */
const copyOf = (projectId: string, messageId: string, account: string | null) =>
  prisma.mailMessage.create({ data: { projectId, accountId: account, messageId, subject: 'Devis', fromAddress: 'a@example.org', to: [], cc: [], date: new Date() } });

beforeEach(async () => {
  workspace = await freshWorkspace();
  server.folders = [folder('INBOX', '\\Inbox'), folder('Clients'), folder('Trash', '\\Trash'), folder('Sent', '\\Sent')];
  server.contents = new Map([
    ['INBOX', [1, 2]],
    ['Clients', [3]],
  ]);
  server.messageIds = new Map([
    [1, 'one@example.org'],
    [2, 'two@example.org'],
    [3, 'three@example.org'],
  ]);
  server.moves = [];
  server.unreachable = new Set();
  server.uidplus = false;
  server.nextUid = 100;
  server.uidValidity = 7n;
  // The mail accounts stay through the purge (their credentials): those of the test are made once.
  const connection = { imapHost: 'imap', imapPort: 993, imapUser: 'u', imapPassword: 'p', smtpHost: 'smtp', smtpPort: 465, smtpUser: 'u', smtpPassword: 'p' };
  /**
   * A box of the tests, made once.
   * @param {string} label Label.
   * @param {Date | null} archivedAt Archived or not.
   * @returns {Promise<string>} Id.
   */
  const box = (label: string, archivedAt: Date | null) =>
    inWorkspace(async () => {
      const found = (await prisma.mailAccount.findFirst({ where: { label } })) ?? (await prisma.mailAccount.create({ data: { label, email: 'moi@example.org', ...connection } }));
      return (await prisma.mailAccount.update({ where: { id: found.id }, data: { archivedAt } })).id;
    });
  accountId = await box('Boîte des tests des projets', null);
  archivedAccountId = await box('Boîte archivée des tests des projets', new Date());
});

describe('copies des mails d’un projet', () => {
  it('refuses to unlink a copy from an archived project', async () => {
    await inWorkspace(async () => {
      const project = await projectFactory.create({ label: 'Chantier' });
      const copy = await copyOf(project.id, 'one@example.org', accountId);
      await prisma.project.update({ where: { id: project.id }, data: { archivedAt: new Date() } });
      await expect(unlinkMail(copy.id)).rejects.toThrow('Élément archivé');
      await prisma.project.update({ where: { id: project.id }, data: { archivedAt: null } });
      await unlinkMail(copy.id);
      expect(await prisma.mailMessage.count({ where: { id: copy.id } })).toBe(0);
    });
  });

  it('keeps in Ordo only the copies without box or gone from the server', async () => {
    await inWorkspace(async () => {
      const project = await projectFactory.create({ label: 'Chantier' });
      await copyOf(project.id, 'one@example.org', accountId);
      const sent = await copyOf(project.id, 'three@example.org', accountId);
      const gone = await copyOf(project.id, 'gone@example.org', accountId);
      const orphan = await copyOf(project.id, 'two@example.org', null);
      expect((await keptMailCopies(project.id)).sort()).toEqual([gone.id, orphan.id].sort());
      // A mail in the trash is gone from the project's tab: kept in Ordo.
      server.contents.set('Trash', [3]);
      server.contents.set('Clients', []);
      expect((await keptMailCopies(project.id)).sort()).toEqual([gone.id, orphan.id, sent.id].sort());
    });
  });

  it('copies a sent mail into the projects it can, the others left out', async () => {
    await inWorkspace(async () => {
      const project = await projectFactory.create({ label: 'Chantier' });
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const raw = Buffer.from('Message-ID: <sent@example.org>\r\nSubject: Devis\r\nFrom: moi@example.org\r\nTo: a@example.org\r\n\r\nBonjour');
      expect(await copySentToProjects(raw, accountId, ['missing-project', project.id])).toEqual([project.id]);
      expect(await prisma.mailMessage.count({ where: { projectId: project.id, messageId: 'sent@example.org' } })).toBe(1);
    });
  });

  it('keeps the copies of an archived box (not read for the project)', async () => {
    await inWorkspace(async () => {
      const project = await projectFactory.create({ label: 'Chantier' });
      const archived = await copyOf(project.id, 'one@example.org', archivedAccountId);
      expect(await keptMailCopies(project.id)).toEqual([archived.id]);
    });
  });

  it('takes the mails of a box out of reach as still there', async () => {
    await inWorkspace(async () => {
      const project = await projectFactory.create({ label: 'Chantier' });
      await copyOf(project.id, 'gone@example.org', accountId);
      server.unreachable.add(accountId);
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      expect(await keptMailCopies(project.id)).toEqual([]);
    });
  });
});

describe('dossiers de recherche', () => {
  it('refuses an unknown or archived box or flag, keeps those it already had', async () => {
    await inWorkspace(async () => {
      const label = await prisma.mailLabel.create({ data: { label: 'Urgent', color: 'red', position: 0, archivedAt: new Date() } });
      const base = { ...EMPTY_MAIL_SEARCH, label: 'Recherche' };
      await expect(createSearch({ ...base, accountIds: ['unknown'] })).rejects.toThrow('Boîte mail introuvable.');
      await expect(createSearch({ ...base, accountIds: [archivedAccountId] })).rejects.toThrow('Élément archivé');
      await expect(createSearch({ ...base, labelIds: ['unknown'] })).rejects.toThrow('Drapeau introuvable.');
      await expect(createSearch({ ...base, labelIds: [label.id] })).rejects.toThrow('Élément archivé');
      const search = await createSearch({ ...base, accountIds: [accountId] });
      // Stored before the box was archived: it stays valid.
      await prisma.mailSearch.update({ where: { id: search.id }, data: { criteria: { ...EMPTY_MAIL_SEARCH, accountIds: [archivedAccountId] } } });
      await expect(updateSearch(search.id, { label: 'Renommée' })).resolves.toMatchObject({ label: 'Renommée' });
      await expect(updateSearch(search.id, { labelIds: [label.id] })).rejects.toThrow('Élément archivé');
    });
  });

  it('keeps its project in its column: of the workspace and not archived when newly set, kept once archived, the folder deleted with it', async () => {
    const elsewhere = await runInWorkspace(await workspaceOf('PERSO', 'Maison'), () => projectFactory.create({ label: `Ailleurs ${Date.now()}` }));
    await inWorkspace(async () => {
      const base = { ...EMPTY_MAIL_SEARCH, label: 'Chantier' };
      const archived = await projectFactory.create({ label: 'Fini' });
      await prisma.project.update({ where: { id: archived.id }, data: { archivedAt: new Date() } });
      await expect(createSearch({ ...base, projectId: elsewhere.id })).rejects.toThrow('Projet introuvable.');
      await expect(createSearch({ ...base, projectId: archived.id })).rejects.toThrow('Élément archivé');
      const project = await projectFactory.create({ label: 'Chantier' });
      const search = await createSearch({ ...base, projectId: project.id });
      const stored = await prisma.mailSearch.findUniqueOrThrow({ where: { id: search.id } });
      expect(stored.projectId).toBe(project.id);
      expect(stored.criteria).not.toHaveProperty('projectId');
      expect(searchCriteria(stored).projectId).toBe(project.id);
      // Archived once chosen: it stays; another criterion written without touching it.
      await prisma.project.update({ where: { id: project.id }, data: { archivedAt: new Date() } });
      await expect(updateSearch(search.id, { unread: true })).resolves.toMatchObject({ projectId: project.id });
      await expect(updateSearch(search.id, { projectId: archived.id })).rejects.toThrow('Élément archivé');
      await expect(updateSearch(search.id, { projectId: null })).resolves.toMatchObject({ projectId: null });
      const other = await projectFactory.create({ label: 'Rénovation' });
      await updateSearch(search.id, { projectId: other.id });
      await prisma.project.delete({ where: { id: other.id } });
      expect(await prisma.mailSearch.findUnique({ where: { id: search.id } })).toBeNull();
    });
  });
});

describe('corbeille', () => {
  it('moves mails to the trash and puts them back in their folder, by their Message-ID without UIDPLUS', async () => {
    await inWorkspace(async () => {
      expect(await mailDeletion(accountId, 'INBOX', [1, 2])).toEqual({ forGood: false, lostComments: 0 });
      const trashed = await deleteMessages(accountId, 'INBOX', [1, 2]);
      expect(trashed).toEqual({ count: 2, uids: [], uidValidity: null, messageIds: ['one@example.org', 'two@example.org'] });
      expect(server.contents.get('Trash')).toEqual([1, 2]);
      expect(await restoreMessages(accountId, 'INBOX', trashed)).toBe(2);
      expect(server.moves.at(-1)).toEqual({ from: 'Trash', uids: [1, 2], to: 'INBOX' });
      expect(server.contents.get('INBOX')).toEqual([1, 2]);
    });
  });

  it('puts them back by their UIDs in the trash with UIDPLUS, those still there', async () => {
    await inWorkspace(async () => {
      server.uidplus = true;
      const trashed = await deleteMessages(accountId, 'INBOX', [1, 2]);
      expect(trashed).toMatchObject({ count: 2, uids: [100, 101], uidValidity: '7' });
      // One of them deleted from the trash meanwhile.
      server.contents.set('Trash', [101]);
      expect(await restoreMessages(accountId, 'INBOX', trashed)).toBe(1);
      expect(server.moves.at(-1)).toEqual({ from: 'Trash', uids: [101], to: 'INBOX' });
    });
  });

  it('falls back on the Message-ID when the trash was rebuilt (another UIDVALIDITY)', async () => {
    await inWorkspace(async () => {
      server.uidplus = true;
      const trashed = await deleteMessages(accountId, 'INBOX', [1]);
      server.uidValidity = 8n;
      expect(await restoreMessages(accountId, 'INBOX', trashed)).toBe(1);
      expect(server.moves.at(-1)).toEqual({ from: 'Trash', uids: [100], to: 'INBOX' });
    });
  });

  it('puts back only the mail of that exact Message-ID, once', async () => {
    await inWorkspace(async () => {
      // « 1@x.org » is a part of « 11@x.org »; the same mail twice in the trash.
      server.messageIds = new Map([
        [1, '1@x.org'],
        [11, '11@x.org'],
        [12, '1@x.org'],
      ]);
      server.contents = new Map([['Trash', [1, 11, 12]]]);
      expect(await restoreMessages(accountId, 'INBOX', { uids: [], uidValidity: null, messageIds: ['1@x.org'] })).toBe(1);
      expect(server.moves.at(-1)).toEqual({ from: 'Trash', uids: [12], to: 'INBOX' });
    });
  });

  it('puts back nothing no longer in the trash; refuses a folder gone, an archived box', async () => {
    await inWorkspace(async () => {
      expect(await restoreMessages(accountId, 'INBOX', { uids: [], uidValidity: null, messageIds: ['one@example.org'] })).toBe(0);
      const trashed = await deleteMessages(accountId, 'INBOX', [1]);
      await expect(restoreMessages(accountId, 'Ancien', trashed)).rejects.toThrow('Dossier introuvable.');
      await expect(restoreMessages(archivedAccountId, 'INBOX', trashed)).rejects.toThrow('Élément archivé');
    });
  });

  it('deletes for good from the trash: nothing to put back, the comments lost counted', async () => {
    await inWorkspace(async () => {
      const project = await projectFactory.create({ label: 'Chantier' });
      await copyOf(project.id, 'two@example.org', accountId);
      await prisma.comment.createMany({
        data: [
          { body: 'Un', mailHeaderId: 'one@example.org' },
          { body: 'Un bis', mailHeaderId: 'one@example.org' },
          { body: 'Deux', mailHeaderId: 'two@example.org' },
          { body: 'Trois', mailHeaderId: 'three@example.org' },
        ],
      });
      server.contents.set('Trash', [1, 2]);
      // The comments of a mail a project keeps a copy of stay.
      expect(await mailDeletion(accountId, 'Trash', [1, 2])).toEqual({ forGood: true, lostComments: 2 });
      expect(await folderLostComments(accountId, 'Clients')).toBe(1);
      expect(await deleteMessages(accountId, 'Trash', [1, 2])).toMatchObject({ count: 0, uids: [], messageIds: [] });
    });
  });
});
