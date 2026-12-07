import { simpleParser } from 'mailparser';
import { prisma } from '../../db';
import { assertActive, assertNotArchived } from '../core/archive';
import { clientError } from '../../graphql/errors';
import { findActiveAccount } from './accounts';
import { buildMessage, type MailFields } from './compose';
import { withImap, withMailbox } from './imap';
import { forgetMailComments, specialFolder } from './organize';
import { attachmentInfos, bareMessageId, fetchParsed, messageHtml, parsedAddresses, type MailAddress, type MailAttachmentInfo } from './reader';
import { messageIdsOf } from './keywords';

/** Header keeping the context of a draft written in Ordo (project). */
const CONTEXT_HEADER = 'x-ordo-draft';

export interface SaveDraftInput extends MailFields {
  accountId: string;
  projectId?: string | null;
  /** Previous version of the draft, replaced (possibly in another account). */
  replace?: { accountId: string; folder: string; uid: number } | null;
}

export interface SavedDraft {
  accountId: string;
  folder: string;
  uid: number;
  attachments: MailAttachmentInfo[];
}

export interface DraftView {
  accountId: string;
  folder: string;
  uid: number;
  to: MailAddress[];
  cc: MailAddress[];
  bcc: MailAddress[];
  subject: string;
  /** Full HTML; drafts written in Ordo mark their body, signature and quote. */
  html: string | null;
  text: string | null;
  inReplyTo: string | null;
  references: string[];
  projectId: string | null;
  attachments: MailAttachmentInfo[];
}

/**
 * Deletes a draft for good (drafts do not go to the trash), with its comments (`forgetMailComments`).
 * @param {string} accountId Account.
 * @param {string} folder Folder.
 * @param {number} uid Draft UID.
 * @returns {Promise<void>}
 */
export async function deleteDraft(accountId: string, folder: string, uid: number): Promise<void> {
  await assertNotArchived('MAIL_ACCOUNT', accountId);
  const ids = await withImap(accountId, (client) =>
    withMailbox(client, folder, async () => {
      const found = await messageIdsOf(client, [uid]);
      await client.messageDelete([uid], { uid: true });
      return [...found.values()];
    }),
  );
  await forgetMailComments(ids);
}

/**
 * Saves a draft in the drafts folder of its account (replacing its previous version), readable from any
 * mail software.
 * @param {SaveDraftInput} input Draft.
 * @returns {Promise<SavedDraft>} Location of the saved draft and its files.
 */
export async function saveDraft(input: SaveDraftInput): Promise<SavedDraft> {
  const account = await findActiveAccount(input.accountId);
  await assertActive(prisma.project, input.projectId, 'Projet', { field: 'projectId' });
  const context = Buffer.from(JSON.stringify({ projectId: input.projectId ?? null })).toString('base64');
  const message = await buildMessage(account, input, { draft: true, headers: { 'X-Ordo-Draft': context } });
  const messageId = /^Message-ID:\s*<([^>]+)>/im.exec(message.copy.toString('utf8', 0, 8192))?.[1];

  const saved = await withImap(account.id, async (client) => {
    const folder = await specialFolder(client, '\\Drafts', 'Drafts');
    const appended = await client.append(folder, message.copy, ['\\Draft', '\\Seen']);
    let uid = appended ? appended.uid : undefined;
    // Servers without UIDPLUS: the draft is found by its Message-ID.
    if (!uid && messageId) {
      await withMailbox(client, folder, async () => {
        const found = await client.search({ header: { 'message-id': messageId } }, { uid: true });
        uid = Array.isArray(found) ? found.at(-1) : undefined;
      });
    }
    if (!uid) throw clientError('BAD_USER_INPUT', 'Brouillon enregistré, mais introuvable dans le dossier Brouillons.');
    return { accountId: account.id, folder, uid };
  });
  if (input.replace) await deleteDraft(input.replace.accountId, input.replace.folder, input.replace.uid).catch(() => undefined);
  // Files of the new version, numbered as on the server, so the next save can keep them.
  return { ...saved, attachments: attachmentInfos(await simpleParser(message.copy)) };
}

/**
 * Opens a draft to go on writing it.
 * @param {string} accountId Account.
 * @param {string} folder Folder.
 * @param {number} uid Draft UID.
 * @returns {Promise<DraftView>} Draft.
 */
export async function readDraft(accountId: string, folder: string, uid: number): Promise<DraftView> {
  const parsed = await fetchParsed(accountId, folder, uid);
  let projectId: string | null = null;
  const context = parsed.headers.get(CONTEXT_HEADER);
  if (typeof context === 'string') {
    try {
      projectId = (JSON.parse(Buffer.from(context, 'base64').toString('utf8')) as { projectId?: string | null }).projectId ?? null;
    } catch {
      // Unreadable context: a plain draft.
    }
  }
  const base = `/api/mail/${accountId}/attachment?folder=${encodeURIComponent(folder)}&uid=${uid}`;
  const references = Array.isArray(parsed.references) ? parsed.references : parsed.references ? [parsed.references] : [];
  return {
    accountId,
    folder,
    uid,
    to: parsedAddresses(parsed.to),
    cc: parsedAddresses(parsed.cc),
    bcc: parsedAddresses(parsed.bcc),
    subject: parsed.subject ?? '',
    html: messageHtml(parsed, (index) => `${base}&index=${index}`),
    text: parsed.text ?? null,
    inReplyTo: bareMessageId(parsed.inReplyTo),
    references: references.map(bareMessageId).filter((id): id is string => id !== null),
    projectId,
    attachments: attachmentInfos(parsed),
  };
}
