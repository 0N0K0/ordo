import { collator, compareMailDates, dateHeader, escapeText, mailTime, type MailSortBy, NO_SUBJECT, sameName, sumOf, UNNAMED_FILE } from '@ordo/shared';
import type { FetchMessageObject, ImapFlow, ListResponse, MessageAddressObject, MessageStructureObject } from 'imapflow';
import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser';
import { prisma } from '../../db';
import { assertNotArchived } from '../core/archive';
import { clientError, notFound } from '../../graphql/errors';
import { folderLabel, INBOX, isInbox, isSelectable, selectableFolders, withImap, withMailbox } from './imap';
import { findSpecialFolder, forgetMailComments, lostMailComments, trashFor } from './organize';
import { DONE_KEYWORD, keywordLabel, messageIdsOf, takesKeywords, uidsByMessageIds } from './keywords';
import { sanitizeMailHtml } from './sanitize';

export const PAGE_SIZE = 50;

export interface MailAddress {
  name: string | null;
  address: string;
}

export interface MailFolder {
  path: string;
  name: string;
  /** \Inbox, \Sent, \Drafts, \Trash, \Junk, \Archive… */
  specialUse: string | null;
  unseen: number;
  /** Depth in the folder tree (0 for top-level folders). */
  depth: number;
  /** Path of the parent folder, null at the top. */
  parent: string | null;
  /** Mails to do (not marked as done); null for the sent, drafts, archive, trash and junk folders. */
  todo: number | null;
}

/** Folders without "to do" count: what is in them is not to handle. */
const NO_TODO = new Set(['\\Sent', '\\Drafts', '\\Archive', '\\Trash', '\\Junk']);

export interface MailSummary {
  uid: number;
  subject: string;
  from: MailAddress[];
  to: MailAddress[];
  date: Date;
  seen: boolean;
  flagged: boolean;
  hasAttachments: boolean;
  /** Flags set by the user. */
  labelIds: string[];
  /** Marked as done. */
  done: boolean;
}

export interface MailAttachmentInfo {
  index: number;
  filename: string;
  contentType: string;
  size: number;
  inline: boolean;
}

export interface MailView {
  accountId: string;
  folder: string;
  uid: number;
  messageId: string | null;
  inReplyTo: string | null;
  references: string[];
  subject: string;
  from: MailAddress[];
  to: MailAddress[];
  cc: MailAddress[];
  replyTo: MailAddress[];
  date: Date;
  html: string | null;
  text: string | null;
  attachments: MailAttachmentInfo[];
  /** Flags set by the user. */
  labelIds: string[];
  /** Marked as done. */
  done: boolean;
}

/**
 * Flags and done state of a message: its IMAP keywords, or the marks kept in Ordo for servers without keywords.
 * @param {string} accountId Account.
 * @param {string} folder Folder path.
 * @param {number} uid Message UID.
 * @param {string | null} messageId Message-ID.
 * @returns {Promise<{ labelIds: string[], done: boolean }>} Marks.
 */
async function messageMarks(accountId: string, folder: string, uid: number, messageId: string | null): Promise<{ labelIds: string[]; done: boolean }> {
  const flags = await withImap(accountId, async (client) => {
    return withMailbox(client, folder, async () => {
      if (!takesKeywords(client)) return null;
      const message = await client.fetchOne(String(uid), { uid: true, flags: true }, { uid: true });
      return message ? [...(message.flags ?? [])] : [];
    });
  });
  if (flags) return flagMarks(flags);
  const mark = messageId ? await prisma.mailMark.findUnique({ where: { accountId_messageId: { accountId, messageId } } }) : null;
  return { labelIds: mark?.labelIds ?? [], done: mark?.done ?? false };
}

// Usual order of the special folders, the others follow by name.
const SPECIAL_ORDER = ['\\Inbox', '\\Drafts', '\\Sent', '\\Archive', '\\Junk', '\\Trash'];

/**
 * Converts IMAP envelope addresses.
 * @param {MessageAddressObject[] | undefined} list Addresses.
 * @returns {MailAddress[]} Addresses.
 */
function envelopeAddresses(list: MessageAddressObject[] | undefined): MailAddress[] {
  return (list ?? []).filter((item) => item.address).map((item) => ({ name: item.name || null, address: item.address! }));
}

/**
 * Converts parsed addresses.
 * @param {AddressObject | AddressObject[] | undefined} value Parsed address header.
 * @returns {MailAddress[]} Addresses.
 */
export function parsedAddresses(value: AddressObject | AddressObject[] | undefined): MailAddress[] {
  const groups = value ? (Array.isArray(value) ? value : [value]) : [];
  return groups.flatMap((group) =>
    group.value
      .flatMap((item) => item.group ?? [item])
      .filter((item) => item.address)
      .map((item) => ({ name: item.name || null, address: item.address! })),
  );
}

/**
 * Whether a body structure contains attached files.
 * @param {MessageStructureObject | undefined} node Body structure.
 * @returns {boolean} True with attachments.
 */
function hasAttachment(node: MessageStructureObject | undefined): boolean {
  if (!node) return false;
  if (node.disposition === 'attachment') return true;
  return (node.childNodes ?? []).some(hasAttachment);
}

/**
 * Removes the angle brackets of a Message-ID.
 * @param {string | undefined | null} id Message-ID.
 * @returns {string | null} Bare id.
 */
export function bareMessageId(id: string | undefined | null): string | null {
  const value = id?.trim().replace(/^<|>$/g, '');
  return value || null;
}

/**
 * Folders of an account, special ones first, with their unread count and the count of the mails to do.
 * @param {string} accountId Account.
 * @returns {Promise<MailFolder[]>} Folders.
 */
export async function listFolders(accountId: string): Promise<MailFolder[]> {
  const marks = new Map((await prisma.mailMark.findMany({ where: { accountId, done: true }, select: { messageId: true } })).map((mark) => [mark.messageId, true]));
  return withImap(accountId, async (client) => {
    const folders: ListResponse[] = await client.list({ statusQuery: { unseen: true } });
    // Mails to do in each folder: without the done keyword, or without a done mark kept in Ordo.
    const todo = new Map<string, number>();
    for (const folder of folders) {
      if (!isSelectable(folder) || NO_TODO.has(folder.specialUse ?? '')) continue;
      const lock = await client.getMailboxLock(folder.path).catch(() => null);
      if (!lock) continue;
      try {
        if (takesKeywords(client)) todo.set(folder.path, (((await client.search({ unKeyword: DONE_KEYWORD }, { uid: true })) || []) as number[]).length);
        else {
          const uids = ((await client.search({ all: true }, { uid: true })) || []) as number[];
          const ids = marks.size ? await messageIdsOf(client, uids) : new Map<number, string>();
          todo.set(folder.path, uids.filter((uid) => !marks.has(ids.get(uid) ?? '')).length);
        }
      } finally {
        lock.release();
      }
    }
    const rank = (folder: ListResponse) => {
      if (isInbox(folder.path)) return 0;
      const index = SPECIAL_ORDER.indexOf(folder.specialUse ?? '');
      return index < 0 ? SPECIAL_ORDER.length : index;
    };
    return selectableFolders(folders)
      .sort((a, b) => rank(a) - rank(b) || collator.compare(a.path, b.path))
      .map((folder) => ({
        path: folder.path,
        name: folderLabel(folder),
        specialUse: isInbox(folder.path) ? '\\Inbox' : (folder.specialUse ?? null),
        unseen: folder.status?.unseen ?? 0,
        depth: folder.parent.length,
        parent: folder.parentPath || null,
        todo: todo.get(folder.path) ?? null,
      }));
  });
}

/**
 * Sum of a count over every account not archived, for the sidebar.
 * @param {(accountId: string) => Promise<number>} count Count of an account.
 * @returns {Promise<number>} Sum; accounts that cannot be reached are skipped.
 */
async function sumOverAccounts(count: (accountId: string) => Promise<number>): Promise<number> {
  const accounts = await prisma.mailAccount.findMany({ where: { archivedAt: null }, select: { id: true } });
  const counts = await Promise.all(accounts.map((account) => count(account.id).catch(() => 0)));
  return sumOf(counts, (value) => value);
}

/**
 * Mails to do (not marked as done) of every account, for the sidebar: in every folder but the drafts, sent,
 * archive, junk and trash ones (the sum of the counts of the folders).
 * @returns {Promise<number>} Count; accounts that cannot be reached are skipped.
 */
export function todoMails(): Promise<number> {
  return sumOverAccounts(async (accountId) => sumOf(await listFolders(accountId), (folder) => folder.todo ?? 0));
}

/**
 * Unread messages in the inbox of every account, for the sidebar.
 * @returns {Promise<number>} Count; accounts that cannot be reached are skipped.
 */
export function unreadInboxes(): Promise<number> {
  return sumOverAccounts(async (accountId) => (await withImap(accountId, async (client) => (await client.status(INBOX, { unseen: true })) || null))?.unseen ?? 0);
}

/** Order of the mails of a folder. */
interface MailSort {
  by: MailSortBy;
  ascending: boolean;
}

/**
 * UIDs of mails sorted on their date (`mailTime`: the Date header, else when the server received it), sender,
 * subject (without "Re:" or "Fwd:") or size; latest first between equals. By date, only the Date header and the
 * received date of each mail are fetched.
 * @param {ImapFlow} client Client with the folder open.
 * @param {number[]} uids UIDs.
 * @param {MailSort} sort Order.
 * @returns {Promise<number[]>} Sorted UIDs.
 */
export async function sortedUids(client: ImapFlow, uids: number[], sort: MailSort): Promise<number[]> {
  if (!uids.length) return uids;
  const byDate = sort.by === 'date';
  const times = new Map<number, number>();
  const keys = new Map<number, string | number>();
  const fields = byDate ? { uid: true, internalDate: true, headers: ['date'] } : { uid: true, internalDate: true, envelope: true, size: true };
  for await (const message of client.fetch(uids, fields, { uid: true })) {
    times.set(message.uid, mailTime(byDate ? dateHeader(message.headers?.toString()) : message.envelope?.date, message.internalDate));
    if (byDate) continue;
    if (sort.by === 'size') keys.set(message.uid, message.size ?? 0);
    else if (sort.by === 'subject') keys.set(message.uid, (message.envelope?.subject ?? '').replace(/^\s*((re|fwd?|tr)\s*:\s*)+/i, '').trim());
    else {
      const person = message.envelope?.from?.[0];
      keys.set(message.uid, (person?.name || person?.address || '').trim());
    }
  }
  const dateOrder = (a: number, b: number, ascending: boolean) => compareMailDates({ time: times.get(a) ?? 0, uid: a }, { time: times.get(b) ?? 0, uid: b }, ascending);
  if (byDate) return [...uids].sort((a, b) => dateOrder(a, b, sort.ascending));
  const direction = sort.ascending ? 1 : -1;
  return [...uids].sort((a, b) => {
    const x = keys.get(a) ?? '';
    const y = keys.get(b) ?? '';
    const order = typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y));
    return order !== 0 ? order * direction : dateOrder(a, b, false);
  });
}

/** Fields fetched for a summary of a message. */
export const SUMMARY_FETCH = { uid: true, envelope: true, flags: true, bodyStructure: true, internalDate: true } as const;

/**
 * Flags and done state of a mail read from its IMAP keywords.
 * @param {string[]} flags IMAP flags of the mail.
 * @returns {{ labelIds: string[], done: boolean }} Marks.
 */
function flagMarks(flags: string[]): { labelIds: string[]; done: boolean } {
  return { labelIds: flags.map(keywordLabel).filter((id): id is string => id !== null), done: flags.some((flag) => sameName(flag, DONE_KEYWORD)) };
}

/**
 * Summary of a fetched message, with its flags and done state: its IMAP keywords, or the marks kept in Ordo.
 * @param {FetchMessageObject} message Message fetched with SUMMARY_FETCH.
 * @param {boolean} keywords Whether its folder takes keywords.
 * @param {ReadonlyMap<string, { labelIds: string[], done: boolean }>} marks Marks kept in Ordo, by Message-ID.
 * @returns {MailSummary} Summary.
 */
export function toSummary(message: FetchMessageObject, keywords: boolean, marks: ReadonlyMap<string, { labelIds: string[]; done: boolean }>): MailSummary {
  const mark = keywords ? flagMarks([...(message.flags ?? [])]) : marks.get(bareMessageId(message.envelope?.messageId) ?? '');
  return {
    labelIds: mark?.labelIds ?? [],
    done: mark?.done ?? false,
    uid: message.uid,
    subject: message.envelope?.subject || NO_SUBJECT,
    from: envelopeAddresses(message.envelope?.from),
    to: envelopeAddresses(message.envelope?.to),
    date: new Date(mailTime(message.envelope?.date, message.internalDate) || Date.now()),
    seen: message.flags?.has('\\Seen') ?? false,
    flagged: message.flags?.has('\\Flagged') ?? false,
    hasAttachments: hasAttachment(message.bodyStructure),
  };
}

/**
 * A page of a folder, latest first, optionally filtered by a text search (subject, sender, body), to the
 * unread messages and on the done state; with the flags and done state of each mail (IMAP keywords, or marks
 * kept in Ordo for servers without keywords).
 * @param {string} accountId Account.
 * @param {string} folder Folder path.
 * @param {number} page Page, from 0.
 * @param {string} search Text search.
 * @param {boolean} [unread] Unread messages only. Optional. Default = false.
 * @param {'all' | 'todo' | 'done'} [state] Every mail, those to do, or those done. Optional. Default = all.
 * @param {MailSort} [sort] Order of the mails. Optional. Default = latest first.
 * @returns {Promise<{ messages: MailSummary[], total: number }>} Messages and total count.
 */
export async function listMessages(
  accountId: string,
  folder: string,
  page: number,
  search: string,
  unread = false,
  state: 'all' | 'todo' | 'done' = 'all',
  sort: MailSort = { by: 'date', ascending: false },
): Promise<{ messages: MailSummary[]; total: number }> {
  return withImap(accountId, async (client) => {
    return withMailbox(client, folder, async () => {
      const keywords = takesKeywords(client);
      const query = search.trim();
      const criteria = {
        ...(query ? { or: [{ subject: query }, { from: query }, { to: query }, { body: query }] } : {}),
        ...(unread ? { seen: false } : {}),
        ...(keywords && state === 'done' ? { keyword: DONE_KEYWORD } : {}),
        ...(keywords && state === 'todo' ? { unKeyword: DONE_KEYWORD } : {}),
      };
      let uids = ((await client.search(Object.keys(criteria).length ? criteria : { all: true }, { uid: true })) || []) as number[];
      // Without keywords, the marks kept in Ordo (by Message-ID).
      const marks = new Map<string, { labelIds: string[]; done: boolean }>();
      let messageIds = new Map<number, string>();
      if (!keywords) {
        const stored = await prisma.mailMark.findMany({ where: { accountId } });
        for (const mark of stored) marks.set(mark.messageId, mark);
        if (state !== 'all' && uids.length) {
          messageIds = await messageIdsOf(client, uids);
          uids = uids.filter((uid) => (marks.get(messageIds.get(uid) ?? '')?.done ?? false) === (state === 'done'));
        }
      }
      // Every mail found is sorted before the page is cut, so the next page goes on from this one.
      uids = await sortedUids(client, uids, sort);
      const pageUids = uids.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
      if (pageUids.length === 0) return { messages: [], total: uids.length };
      const messages: MailSummary[] = [];
      const fetched: AsyncGenerator<FetchMessageObject, false | void> = client.fetch(pageUids, SUMMARY_FETCH, { uid: true });
      for await (const message of fetched) messages.push(toSummary(message, keywords, marks));
      // In the order of the page.
      const rank = new Map(pageUids.map((uid, index) => [uid, index]));
      messages.sort((a, b) => (rank.get(a.uid) ?? 0) - (rank.get(b.uid) ?? 0));
      return { messages, total: uids.length };
    });
  });
}

/**
 * Downloads and parses a message.
 * @param {string} accountId Account.
 * @param {string} folder Folder path.
 * @param {number} uid Message UID.
 * @returns {Promise<ParsedMail>} Parsed message.
 */
export async function fetchParsed(accountId: string, folder: string, uid: number): Promise<ParsedMail> {
  const source = await withImap(accountId, async (client) => {
    return withMailbox(client, folder, async () => {
      const message = await client.fetchOne(String(uid), { source: true }, { uid: true });
      return message ? message.source : undefined;
    });
  });
  if (!source) throw notFound('Mail');
  return simpleParser(source);
}

/**
 * Name of an attachment of a message: its own, or « sans-nom-2 » (its number) without one.
 * @param {{ filename?: string }} attachment Attachment.
 * @param {number} index Its index in the message.
 * @returns {string} File name.
 */
const attachmentName = (attachment: { filename?: string }, index: number): string => attachment.filename || `${UNNAMED_FILE}-${index + 1}`;

/**
 * Attachments of a parsed message, numbered in order.
 * @param {ParsedMail} parsed Parsed message.
 * @returns {MailAttachmentInfo[]} Attachments.
 */
export function attachmentInfos(parsed: ParsedMail): MailAttachmentInfo[] {
  return parsed.attachments.map((attachment, index) => ({
    index,
    filename: attachmentName(attachment, index),
    contentType: attachment.contentType,
    size: attachment.size,
    inline: Boolean(attachment.related && attachment.contentId),
  }));
}

/**
 * Sanitized HTML of a message, with its inline images ("cid:") pointing to the given URLs.
 * @param {ParsedMail} parsed Parsed message.
 * @param {(index: number) => string} urlOf URL of an attachment.
 * @returns {string | null} HTML, or null for a text-only message.
 */
export function messageHtml(parsed: ParsedMail, urlOf: (index: number) => string): string | null {
  if (!parsed.html) return null;
  // Sanitized first: the only addresses of the app in a mail received are the ones given here to its own images.
  let html = sanitizeMailHtml(parsed.html);
  parsed.attachments.forEach((attachment, index) => {
    const cid = attachment.contentId?.replace(/^<|>$/g, '');
    if (cid) html = html.split(`cid:${escapeText(cid)}`).join(escapeText(urlOf(index)));
  });
  return html;
}

/**
 * Opens a message and marks it as read.
 * @param {string} accountId Account.
 * @param {string} folder Folder path.
 * @param {number} uid Message UID.
 * @returns {Promise<MailView>} Message.
 */
export async function readMessage(accountId: string, folder: string, uid: number): Promise<MailView> {
  const parsed = await fetchParsed(accountId, folder, uid);
  await setSeen(accountId, folder, [uid], true).catch(() => undefined);
  const marks = await messageMarks(accountId, folder, uid, bareMessageId(parsed.messageId)).catch(() => ({ labelIds: [], done: false }));
  const base = `/api/mail/${accountId}/attachment?folder=${encodeURIComponent(folder)}&uid=${uid}`;
  return {
    accountId,
    folder,
    uid,
    messageId: bareMessageId(parsed.messageId),
    inReplyTo: bareMessageId(parsed.inReplyTo),
    references: (Array.isArray(parsed.references) ? parsed.references : parsed.references ? [parsed.references] : []).map(bareMessageId).filter((id): id is string => id !== null),
    subject: parsed.subject || NO_SUBJECT,
    from: parsedAddresses(parsed.from),
    to: parsedAddresses(parsed.to),
    cc: parsedAddresses(parsed.cc),
    replyTo: parsedAddresses(parsed.replyTo),
    date: parsed.date ?? new Date(),
    html: messageHtml(parsed, (index) => `${base}&index=${index}`),
    text: parsed.text ?? null,
    attachments: attachmentInfos(parsed),
    ...marks,
  };
}

/**
 * Marks messages as read or unread.
 * @param {string} accountId Account.
 * @param {string} folder Folder path.
 * @param {number[]} uids Message UIDs.
 * @param {boolean} seen Target state.
 * @returns {Promise<void>}
 */
export async function setSeen(accountId: string, folder: string, uids: number[], seen: boolean): Promise<void> {
  await assertNotArchived('MAIL_ACCOUNT', accountId);
  await withImap(accountId, async (client) => {
    await withMailbox(client, folder, async () => {
      if (seen) await client.messageFlagsAdd(uids, ['\\Seen'], { uid: true });
      else await client.messageFlagsRemove(uids, ['\\Seen'], { uid: true });
    });
  });
}

/** Mails moved to the trash, as found there to put them back. */
export interface TrashedMails {
  /** Mails moved to the trash (0 when deleted for good). */
  count: number;
  /** Their UIDs in the trash (servers with UIDPLUS), else none. */
  uids: number[];
  /** UIDVALIDITY of the trash those UIDs belong to, or null. */
  uidValidity: string | null;
  /** Their Message-IDs (those that have one): found by them without UIDs. */
  messageIds: string[];
}

/**
 * Deletes messages: moved to the trash, or removed for good when already in it (or without a trash), with their
 * comments (`forgetMailComments`).
 * @param {string} accountId Account.
 * @param {string} folder Folder path.
 * @param {number[]} uids Message UIDs.
 * @returns {Promise<TrashedMails>} The mails moved to the trash, to put them back (none when deleted for good).
 */
export async function deleteMessages(accountId: string, folder: string, uids: number[]): Promise<TrashedMails> {
  await assertNotArchived('MAIL_ACCOUNT', accountId);
  const { trashed, gone } = await withImap(accountId, async (client) => {
    const trash = await trashFor(client, folder);
    return withMailbox(client, folder, async () => {
      const ids = [...(await messageIdsOf(client, uids)).values()];
      if (trash) {
        const moved = await client.messageMove(uids, trash, { uid: true });
        // Their new UIDs in the trash, when the server tells them (UIDPLUS).
        const map = moved ? moved.uidMap : undefined;
        const trashUids = map ? uids.map((uid) => map.get(uid)).filter((uid): uid is number => uid !== undefined) : [];
        const uidValidity = moved && trashUids.length && moved.uidValidity !== undefined ? String(moved.uidValidity) : null;
        return { trashed: { count: uids.length, uids: uidValidity ? trashUids : [], uidValidity, messageIds: ids }, gone: [] };
      }
      await client.messageDelete(uids, { uid: true });
      return { trashed: { count: 0, uids: [], uidValidity: null, messageIds: [] }, gone: ids };
    });
  });
  await forgetMailComments(gone);
  return trashed;
}

/** What deleting mails does: moved to the trash, or deleted for good with some comments. */
export interface MailDeletion {
  /** Deleted for good (they are in the trash, or the account has none). */
  forGood: boolean;
  /** Comments lost with them (deleted for good only). */
  lostComments: number;
}

/**
 * What deleting mails would do (asked before a deletion for good, to confirm it).
 * @param {string} accountId Account.
 * @param {string} folder Folder path.
 * @param {number[]} uids Message UIDs.
 * @returns {Promise<MailDeletion>} Deletion.
 */
export async function mailDeletion(accountId: string, folder: string, uids: number[]): Promise<MailDeletion> {
  const ids = await withImap(accountId, async (client) => ((await trashFor(client, folder)) ? null : withMailbox(client, folder, () => messageIdsOf(client, uids))));
  return ids ? { forGood: true, lostComments: await lostMailComments([...ids.values()]) } : { forGood: false, lostComments: 0 };
}

/**
 * UIDs in the open trash of mails moved there: by their UIDs when the trash is still the same (UIDVALIDITY), those
 * still there; else by their Message-ID, exactly (an IMAP search of a header matches a part of it), the latest one of
 * each Message-ID only.
 * @param {ImapFlow} client Client with the trash open.
 * @param {Pick<TrashedMails, 'uids' | 'uidValidity' | 'messageIds'>} mails Mails moved to the trash.
 * @returns {Promise<number[]>} UIDs.
 */
async function trashedUids(client: ImapFlow, { uids, uidValidity, messageIds }: Pick<TrashedMails, 'uids' | 'uidValidity' | 'messageIds'>): Promise<number[]> {
  const mailbox = client.mailbox;
  const current = mailbox && typeof mailbox === 'object' ? String(mailbox.uidValidity) : null;
  if (uids.length && uidValidity !== null && uidValidity === current) return ((await client.search({ uid: uids.join(',') }, { uid: true })) || []) as number[];
  const wanted = new Set(messageIds);
  const latest = new Map<string, number>();
  for (const [uid, id] of await messageIdsOf(client, await uidsByMessageIds(client, messageIds))) if (wanted.has(id) && uid > (latest.get(id) ?? 0)) latest.set(id, uid);
  return [...latest.values()];
}

/**
 * Puts mails moved to the trash back into a folder (a deletion undone): found by their UIDs in the trash, else by
 * their Message-IDs (`trashedUids`).
 * @param {string} accountId Account.
 * @param {string} folder Folder they come from.
 * @param {Pick<TrashedMails, 'uids' | 'uidValidity' | 'messageIds'>} mails Mails moved to the trash (as `deleteMessages` gives them).
 * @returns {Promise<number>} Mails put back (those no longer in the trash left out).
 */
export async function restoreMessages(accountId: string, folder: string, mails: Pick<TrashedMails, 'uids' | 'uidValidity' | 'messageIds'>): Promise<number> {
  await assertNotArchived('MAIL_ACCOUNT', accountId);
  if (!mails.uids.length && !mails.messageIds.length) return 0;
  return withImap(accountId, async (client) => {
    if (!(await client.list()).some((item) => item.path === folder)) throw notFound('Dossier');
    const trash = await findSpecialFolder(client, '\\Trash');
    if (!trash) throw notFound('Corbeille');
    return withMailbox(client, trash, async () => {
      const uids = await trashedUids(client, mails);
      if (uids.length) await client.messageMove(uids, folder, { uid: true });
      return uids.length;
    });
  });
}

/** Refusal of a comment on a draft. */
export const DRAFT_COMMENTS = 'Un brouillon ne prend pas de commentaires : commentez le mail une fois envoyé.';

/**
 * Checks that the mail at a place of its server is the one a Message-ID names (a comment added to it): « Élément
 * introuvable. » otherwise; a draft takes no comments (`DRAFT_COMMENTS`).
 * @param {{ accountId: string, folder: string, uid: number }} location Place of the mail.
 * @param {string} messageId Message-ID (without angle brackets).
 * @returns {Promise<void>}
 */
export async function assertMailAt(location: { accountId: string; folder: string; uid: number }, messageId: string): Promise<void> {
  const ids = await withImap(location.accountId, async (client) => {
    // A draft gets another Message-ID at each save: its comments would be lost.
    if ((await findSpecialFolder(client, '\\Drafts')) === location.folder) throw clientError('BAD_USER_INPUT', DRAFT_COMMENTS);
    return withMailbox(client, location.folder, () => messageIdsOf(client, [location.uid]));
  });
  if (ids.get(location.uid) !== messageId) throw notFound('Élément');
}


/**
 * An attachment of a message on the server.
 * @param {string} accountId Account.
 * @param {string} folder Folder path.
 * @param {number} uid Message UID.
 * @param {number} index Attachment number.
 * @returns {Promise<{ filename: string, contentType: string, content: Buffer }>} File.
 */
export async function messageAttachment(accountId: string, folder: string, uid: number, index: number) {
  const parsed = await fetchParsed(accountId, folder, uid);
  const attachment = parsed.attachments[index];
  if (!attachment) throw notFound('Pièce jointe');
  return { filename: attachmentName(attachment, index), contentType: attachment.contentType, content: attachment.content };
}
