import type { ImapFlow, ListResponse } from 'imapflow';
import { forgetFilterValues } from '../workspaces/saved-filters';
import { mailFolderNameSchema, TREE_LOOP_MESSAGE } from '@ordo/shared';
import { prisma } from '../../db';
import { assertActive, assertNotArchived } from '../core/archive';
import type { MailLabel, Prisma } from '../../generated/prisma/client';
import { clientError, notFound, parseInput } from '../../graphql/errors';
import { INBOX, isInbox, isSelectable, withImap, withMailbox } from './imap';
import { DONE_KEYWORD, labelKeyword, messageIdsOf, takesKeywords } from './keywords';
import { assertExists } from '../core/lookup';
import { BY_POSITION } from '../core/ordering';
import { createLabelService, type LabelRows } from '../core/labels';
import { deleteMailComments } from '../core/comments';

/** Keywords of the spam state, as most clients and servers read them. */
const JUNK = '$Junk';
const NOT_JUNK = '$NotJunk';

/** Change of the marks of mails: a flag added or removed, or the done state. */
type MarkChange = { labelId: string; on: boolean } | { done: boolean };

/** Flags (their ids) and done state of a mail. */
export interface MailMarks {
  labelIds: string[];
  done: boolean;
}

/** Rank of each flag of the workspace in the order of the flags, by id. */
export type LabelOrder = ReadonlyMap<string, number>;

/**
 * Order of the flags of the workspace (position, then label), to show the flags of a mail in it wherever they are
 * read from (IMAP keywords, marks kept in Ordo).
 * @returns {Promise<LabelOrder>} Rank by flag id.
 */
export async function labelOrder(): Promise<LabelOrder> {
  const labels = await prisma.mailLabel.findMany({ orderBy: BY_POSITION, select: { id: true } });
  return new Map(labels.map((label, rank) => [label.id, rank]));
}

/**
 * Flag ids in the order of the flags; the ids of no flag of the workspace (a flag deleted, its keyword left on the
 * mail) last, in the order given.
 * @param {string[]} ids Flag ids.
 * @param {LabelOrder} order Order of the flags.
 * @returns {string[]} Ids, sorted.
 */
export function inLabelOrder(ids: string[], order: LabelOrder): string[] {
  return [...ids].sort((a, b) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity) || 0);
}

/**
 * Marks kept in Ordo for the mails of an account (folders without keywords), by Message-ID: their flags in the order
 * of the flags, and their done state.
 * @param {string} accountId Account.
 * @param {{ messageId?: string, done?: boolean }} [where] Only one mail, or only the mails done (or not). Optional. Default = every mail.
 * @returns {Promise<Map<string, MailMarks>>} Marks, by Message-ID.
 */
export async function storedMarks(accountId: string, where: { messageId?: string; done?: boolean } = {}): Promise<Map<string, MailMarks>> {
  const marks = await prisma.mailMark.findMany({
    where: { accountId, ...where },
    select: { messageId: true, done: true, labels: { select: { labelId: true }, orderBy: BY_POSITION.map((order) => ({ label: order })) } },
  });
  return new Map(marks.map((mark) => [mark.messageId, { labelIds: mark.labels.map((label) => label.labelId), done: mark.done }]));
}

/**
 * Sets a flag or the done state on mails: IMAP keywords when the folder takes them, else marks kept in Ordo
 * (by Message-ID, so they follow the mail across folders).
 * @param {string} accountId Account.
 * @param {string} folder Folder path.
 * @param {number[]} uids Message UIDs.
 * @param {MarkChange} change Change.
 * @returns {Promise<void>}
 */
export async function markMails(accountId: string, folder: string, uids: number[], change: MarkChange): Promise<void> {
  await assertNotArchived('MAIL_ACCOUNT', accountId);
  // An archived label is not put on mails anymore (it can still be taken off).
  if ('labelId' in change) await (change.on ? assertActive(prisma.mailLabel, change.labelId, 'Drapeau') : assertExists(prisma.mailLabel, change.labelId, 'Drapeau'));
  const fallback = await withImap(accountId, async (client) => {
    return withMailbox(client, folder, async () => {
      if (!takesKeywords(client)) return messageIdsOf(client, uids);
      const keyword = 'labelId' in change ? labelKeyword(change.labelId) : DONE_KEYWORD;
      const on = 'labelId' in change ? change.on : change.done;
      if (on) await client.messageFlagsAdd(uids, [keyword], { uid: true });
      else await client.messageFlagsRemove(uids, [keyword], { uid: true });
      return null;
    });
  });
  if (!fallback) return;
  for (const messageId of fallback.values()) {
    const done = 'done' in change ? change.done : undefined;
    const mark = prisma.mailMark.upsert({ where: { accountId_messageId: { accountId, messageId } }, create: { accountId, messageId, done: done ?? false }, update: { done } });
    if (!('labelId' in change)) {
      await mark;
      continue;
    }
    const flag = { accountId, messageId, labelId: change.labelId };
    await prisma.$transaction([
      mark,
      change.on
        ? prisma.mailMarkLabel.upsert({ where: { accountId_messageId_labelId: flag }, create: flag, update: {} })
        : prisma.mailMarkLabel.deleteMany({ where: flag }),
    ]);
  }
}

/** Usual names of the special folders, for servers that do not flag them. */
const SPECIAL_NAMES = {
  '\\Drafts': /^(drafts|brouillons)$/i,
  '\\Sent': /^(sent|sent items|sent messages|envoy[ée]s|[ée]l[ée]ments envoy[ée]s|messages envoy[ée]s)$/i,
  '\\Trash': /^(trash|deleted|deleted items|deleted messages|corbeille|[ée]l[ée]ments supprim[ée]s)$/i,
  '\\Junk': /^(junk|spam|courrier ind[ée]sirable|ind[ée]sirables?)$/i,
} as const;

/** Special use of a folder (RFC 6154). */
export type SpecialUse = keyof typeof SPECIAL_NAMES;

/**
 * Path of the folder of an account having a special use, found by its flag or else by its usual name.
 * @param {ImapFlow} client Connected client.
 * @param {SpecialUse} specialUse Special use (\Junk…).
 * @returns {Promise<string | null>} Path, or null when the account has none.
 */
export async function findSpecialFolder(client: ImapFlow, specialUse: SpecialUse): Promise<string | null> {
  const folders = await client.list();
  const found = folders.find((item) => item.specialUse === specialUse) ?? folders.find((item) => SPECIAL_NAMES[specialUse].test(item.name));
  return found ? found.path : null;
}

/**
 * Path of the folder of an account having a special use, created when missing.
 * @param {ImapFlow} client Connected client.
 * @param {SpecialUse} specialUse Special use (\Junk…).
 * @param {string} create Name of the folder to create.
 * @returns {Promise<string>} Path.
 */
export async function specialFolder(client: ImapFlow, specialUse: SpecialUse, create: string): Promise<string> {
  return (await findSpecialFolder(client, specialUse)) ?? (await client.mailboxCreate([create])).path;
}

/**
 * Reports mails as spam (moved to the junk folder, "$Junk" keyword for the server's filter) or as not spam
 * (back to the inbox, "$NotJunk").
 * @param {string} accountId Account.
 * @param {string} folder Folder path.
 * @param {number[]} uids Message UIDs.
 * @param {boolean} spam Spam or not.
 * @returns {Promise<string>} Folder the mails are now in.
 */
export async function reportSpam(accountId: string, folder: string, uids: number[], spam: boolean): Promise<string> {
  await assertNotArchived('MAIL_ACCOUNT', accountId);
  return withImap(accountId, async (client) => {
    const target = spam ? await specialFolder(client, '\\Junk', 'Junk') : INBOX;
    return withMailbox(client, folder, async () => {
      // The keywords are a hint: servers without keywords just move the mails.
      await client.messageFlagsAdd(uids, [spam ? JUNK : NOT_JUNK], { uid: true }).catch(() => undefined);
      await client.messageFlagsRemove(uids, [spam ? NOT_JUNK : JUNK], { uid: true }).catch(() => undefined);
      if (target !== folder) await client.messageMove(uids, target, { uid: true });
      return target;
    });
  });
}

/**
 * Moves mails to another folder of the account.
 * @param {string} accountId Account.
 * @param {string} folder Folder path.
 * @param {number[]} uids Message UIDs.
 * @param {string} target Target folder path.
 * @returns {Promise<void>}
 */
export async function moveMails(accountId: string, folder: string, uids: number[], target: string): Promise<void> {
  if (target === folder || !uids.length) return;
  await assertNotArchived('MAIL_ACCOUNT', accountId);
  await withImap(accountId, async (client) => {
    if (!(await client.list()).some((item) => item.path === target)) throw notFound('Dossier');
    await withMailbox(client, folder, async () => {
      await client.messageMove(uids, target, { uid: true });
    });
  });
}

/**
 * Folder of the user (not the inbox nor a special folder) among the folders of an account.
 * @param {ListResponse[]} folders Folders of the account.
 * @param {string} path Folder path.
 * @param {string} refused Message when it is the inbox or a special folder (« Les dossiers spéciaux ne se renomment pas. »).
 * @returns {ListResponse} Folder.
 */
function userFolder(folders: ListResponse[], path: string, refused: string): ListResponse {
  const folder = folders.find((item) => item.path === path);
  if (!folder) throw notFound('Dossier');
  if (isInbox(folder.path) || folder.specialUse) throw clientError('BAD_USER_INPUT', refused);
  return folder;
}

/**
 * Creates a folder, at the top or under another one.
 * @param {string} accountId Account.
 * @param {string | null} parent Parent folder path, or null at the top.
 * @param {string} name Name.
 * @returns {Promise<string>} Path of the new folder.
 */
export async function createFolder(accountId: string, parent: string | null, name: string): Promise<string> {
  await assertNotArchived('MAIL_ACCOUNT', accountId);
  const clean = parseInput(mailFolderNameSchema, name);
  return withImap(accountId, async (client) => {
    if (!parent) return (await client.mailboxCreate([clean])).path;
    const folder = (await client.list()).find((item) => item.path === parent);
    if (!folder) throw notFound('Dossier parent');
    if (clean.includes(folder.delimiter)) throw clientError('BAD_USER_INPUT', `Le nom ne peut pas contenir « ${folder.delimiter} ».`);
    return (await client.mailboxCreate(`${parent}${folder.delimiter}${clean}`)).path;
  });
}

/**
 * Renames a folder (it stays under its parent). Special folders cannot be renamed.
 * @param {string} accountId Account.
 * @param {string} path Folder path.
 * @param {string} name New name.
 * @returns {Promise<string>} New path.
 */
export async function renameFolder(accountId: string, path: string, name: string): Promise<string> {
  await assertNotArchived('MAIL_ACCOUNT', accountId);
  const clean = parseInput(mailFolderNameSchema, name);
  return withImap(accountId, async (client) => {
    const folder = userFolder(await client.list(), path, 'Les dossiers spéciaux ne se renomment pas.');
    if (clean.includes(folder.delimiter)) throw clientError('BAD_USER_INPUT', `Le nom ne peut pas contenir « ${folder.delimiter} ».`);
    const parentPath = folder.parentPath;
    const target = parentPath ? `${parentPath}${folder.delimiter}${clean}` : (client.namespace?.prefix ?? '') + clean;
    return (await client.mailboxRename(path, target)).newPath;
  });
}

/**
 * Moves a folder (with its sub-folders) under another one, or to the top. Special folders stay in place, and
 * a folder cannot go under itself or one of its sub-folders.
 * @param {string} accountId Account.
 * @param {string} path Folder path.
 * @param {string | null} parent New parent folder path, or null for the top.
 * @returns {Promise<string>} New path.
 */
export async function moveFolder(accountId: string, path: string, parent: string | null): Promise<string> {
  await assertNotArchived('MAIL_ACCOUNT', accountId);
  return withImap(accountId, async (client) => {
    const folders = await client.list();
    const folder = userFolder(folders, path, 'Les dossiers spéciaux ne se déplacent pas.');
    if ((folder.parentPath || null) === parent) return path;
    let target: string;
    if (parent) {
      const destination = folders.find((item) => item.path === parent);
      if (!destination) throw notFound('Dossier de destination');
      if (parent === path || parent.startsWith(`${path}${folder.delimiter}`)) throw clientError('BAD_USER_INPUT', TREE_LOOP_MESSAGE);
      target = `${parent}${destination.delimiter}${folder.name}`;
    } else target = (client.namespace?.prefix ?? '') + folder.name;
    if (folders.some((item) => item.path === target)) throw clientError('BAD_USER_INPUT', `Un dossier « ${folder.name} » existe déjà à cet endroit.`);
    return (await client.mailboxRename(path, target)).newPath;
  });
}

/**
 * A folder of the user and its sub-folders, the deepest first (the order servers delete them in).
 * @param {ListResponse[]} folders Folders of the account.
 * @param {string} path Folder path.
 * @param {string} refused Message when it is the inbox or a special folder.
 * @returns {ListResponse[]} Its sub-folders, then itself.
 */
function folderTree(folders: ListResponse[], path: string, refused: string): ListResponse[] {
  const folder = userFolder(folders, path, refused);
  const descendants = folders.filter((item) => item.path.startsWith(`${path}${folder.delimiter}`)).sort((a, b) => b.path.length - a.path.length);
  return [...descendants, folder];
}

/**
 * Message-IDs of every mail of a folder (none for a folder that only holds others, `\Noselect`: it cannot be opened).
 * @param {ImapFlow} client Connected client.
 * @param {ListResponse} folder Folder.
 * @returns {Promise<string[]>} Message-IDs.
 */
async function folderMessageIds(client: ImapFlow, folder: ListResponse): Promise<string[]> {
  if (!isSelectable(folder)) return [];
  return withMailbox(client, folder.path, async () => [...(await messageIdsOf(client, (await client.search({ all: true }, { uid: true })) || [])).values()]);
}

/**
 * Deletes a folder, its sub-folders and the mails in them, for good, with their comments (`forgetMailComments`). Special
 * folders cannot be deleted.
 * @param {string} accountId Account.
 * @param {string} path Folder path.
 * @returns {Promise<void>}
 */
export async function deleteFolder(accountId: string, path: string): Promise<void> {
  await assertNotArchived('MAIL_ACCOUNT', accountId);
  // Only read when some mail has comments: the mails of the folders are deleted for good with them.
  const commented = (await prisma.comment.count({ where: { mailHeaderId: { not: null } } })) > 0;
  // The mails of the folders already deleted, their comments forgotten even when a later folder is refused.
  const gone: string[] = [];
  try {
    await withImap(accountId, async (client) => {
      for (const deleted of folderTree(await client.list(), path, 'Les dossiers spéciaux ne se suppriment pas.')) {
        const ids = commented ? await folderMessageIds(client, deleted) : [];
        await client.mailboxDelete(deleted.path);
        gone.push(...ids);
      }
    });
  } finally {
    await forgetMailComments(gone);
  }
}

/**
 * Number of comments lost with a folder deleted: those of the mails of the folder and of its sub-folders, but those
 * of a mail a project keeps a copy of.
 * @param {string} accountId Account.
 * @param {string} path Folder path.
 * @returns {Promise<number>} Comments.
 */
export async function folderLostComments(accountId: string, path: string): Promise<number> {
  if (!(await prisma.comment.count({ where: { mailHeaderId: { not: null } } }))) return 0;
  const ids = await withImap(accountId, async (client) => {
    const all: string[] = [];
    for (const folder of folderTree(await client.list(), path, 'Les dossiers spéciaux ne se suppriment pas.')) all.push(...(await folderMessageIds(client, folder)));
    return all;
  });
  return lostMailComments(ids);
}

/**
 * The Message-IDs, among those of mails deleted for good, whose comments go with them: not those of a mail a project
 * keeps a copy of (its comments are shown there).
 * @param {string[]} messageIds Message-IDs.
 * @returns {Promise<string[]>} Message-IDs whose comments go.
 */
async function commentsGoingWith(messageIds: string[]): Promise<string[]> {
  if (!messageIds.length) return [];
  const copies = await prisma.mailMessage.findMany({ where: { messageId: { in: messageIds } }, select: { messageId: true } });
  const kept = new Set(copies.map((copy) => copy.messageId));
  return messageIds.filter((id) => !kept.has(id));
}

/**
 * Deletes the comments of mails deleted for good, except those of a mail a project keeps a copy of (shown there).
 * @param {string[]} messageIds Message-IDs of the mails deleted for good.
 * @returns {Promise<void>}
 */
export async function forgetMailComments(messageIds: string[]): Promise<void> {
  await deleteMailComments(await commentsGoingWith(messageIds));
}

/**
 * Number of comments that mails deleted for good would take with them (see forgetMailComments).
 * @param {string[]} messageIds Message-IDs of the mails.
 * @returns {Promise<number>} Comments.
 */
export async function lostMailComments(messageIds: string[]): Promise<number> {
  const ids = await commentsGoingWith(messageIds);
  return ids.length ? prisma.comment.count({ where: { mailHeaderId: { in: ids } } }) : 0;
}

/**
 * The trash mails of a folder go to when deleted, or null when they are deleted for good (they are in the trash, or
 * the account has none).
 * @param {ImapFlow} client Connected client.
 * @param {string} folder Folder path of the mails.
 * @returns {Promise<string | null>} Trash path.
 */
export async function trashFor(client: ImapFlow, folder: string): Promise<string | null> {
  const trash = await findSpecialFolder(client, '\\Trash');
  return trash && trash !== folder ? trash : null;
}

/** Writes of the flags of the mails. */
export const MAIL_LABEL_ROWS: LabelRows<MailLabel> = {
  insertOne: (data) => prisma.mailLabel.create({ data: data as Prisma.MailLabelUncheckedCreateInput }),
  writeOne: (id, data) => prisma.mailLabel.update({ where: { id }, data }),
  removeById: (id) => prisma.mailLabel.deleteMany({ where: { id } }),
  forget: (ids) => forgetFilterValues(ids),
};

/**
 * Flags of the mails: a label of TEXT_MAX characters like the other labels, unique in the workspace. Deleting one leaves
 * its keyword on the mails, unused; the marks kept in Ordo lose it (the database cascade).
 */
export const mailLabels = createLabelService<MailLabel>('mailLabel', MAIL_LABEL_ROWS, { notFound: 'Drapeau', conflict: 'Un drapeau porte déjà ce libellé.' });
