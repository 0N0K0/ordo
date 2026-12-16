import { randomUUID } from 'node:crypto';
import type { ParsedMail } from 'mailparser';
import { simpleParser } from 'mailparser';
import { prisma } from '../../db';
import type { MailMessage } from '../../generated/prisma/client';
import { errorMessage, notFound, orNotFound } from '../../graphql/errors';
import { attachmentUrl, storeFetchedFile } from '../core/attachments';
import { isInbox, withImap, withMailbox } from './imap';
import { findSpecialFolder } from './organize';
import { bareMessageId, fetchParsed, messageHtml, parsedAddresses } from './reader';
import { schedulePerWorkspace } from '../workspaces/jobs';
import { deleteOrNotFound } from '../core/lookup';
import { assertActive, refuseArchived } from '../core/archive';
import { NO_SUBJECT } from '@ordo/shared';

/**
 * Message-IDs a message refers to (In-Reply-To and References).
 * @param {ParsedMail} parsed Parsed message.
 * @returns {string[]} Bare ids.
 */
function referencedIds(parsed: ParsedMail): string[] {
  const references = Array.isArray(parsed.references) ? parsed.references : parsed.references ? [parsed.references] : [];
  return [...new Set([parsed.inReplyTo, ...references].map(bareMessageId).filter((id): id is string => id !== null))];
}

/**
 * Copies a parsed message into a project (its files included). Already copied: the existing copy is returned.
 * @param {ParsedMail} parsed Parsed message.
 * @param {object} options Options.
 * @param {string} options.projectId Project.
 * @param {string | null} options.accountId Account it comes from.
 * @param {boolean} options.sent Whether it was sent from Ordo.
 * @returns {Promise<MailMessage>} Copy.
 */
export async function copyToProject(parsed: ParsedMail, { projectId, accountId, sent }: { projectId: string; accountId: string | null; sent: boolean }): Promise<MailMessage> {
  const messageId = bareMessageId(parsed.messageId) ?? `ordo-${randomUUID()}`;
  const existing = await prisma.mailMessage.findUnique({ where: { projectId_messageId: { projectId, messageId } } });
  if (existing) return existing;
  const from = parsedAddresses(parsed.from)[0];
  const references = referencedIds(parsed);

  return prisma.$transaction(async (tx) => {
    const message = await tx.mailMessage.create({
      data: {
        projectId,
        accountId,
        messageId,
        inReplyTo: bareMessageId(parsed.inReplyTo),
        references,
        subject: parsed.subject || NO_SUBJECT,
        fromName: from?.name ?? null,
        fromAddress: from?.address ?? '',
        to: parsedAddresses(parsed.to) as object[],
        cc: parsedAddresses(parsed.cc) as object[],
        date: parsed.date ?? new Date(),
        text: parsed.text ?? null,
        sent,
      },
    });
    const urls: string[] = [];
    for (const attachment of parsed.attachments) {
      const stored = await storeFetchedFile(attachment.filename, attachment.content, { mailMessageId: message.id, contentId: attachment.contentId?.replace(/^<|>$/g, '') ?? null }, tx);
      urls.push(attachmentUrl(stored));
    }
    // Inline images point to the stored copies.
    const html = messageHtml(parsed, (index) => urls[index]);
    return tx.mailMessage.update({ where: { id: message.id }, data: { html } });
  });
}

/**
 * Links a message of a mailbox to a project (a copy is stored in Ordo).
 * @param {string} accountId Account.
 * @param {string} folder Folder path.
 * @param {number} uid Message UID.
 * @param {string} projectId Project.
 * @returns {Promise<MailMessage>} Copy.
 */
export async function linkMessage(accountId: string, folder: string, uid: number, projectId: string): Promise<MailMessage> {
  await assertActive(prisma.project, projectId, 'Projet');
  const parsed = await fetchParsed(accountId, folder, uid);
  return copyToProject(parsed, { projectId, accountId, sent: false });
}

/**
 * Checks that a copy kept in a project is the one of the mail a Message-ID names (a comment added to a mail read from
 * its copy): « Élément introuvable. » otherwise.
 * @param {string} copyId Copy id.
 * @param {string} messageId Message-ID (without angle brackets).
 * @returns {Promise<void>}
 */
export async function assertMailCopy(copyId: string, messageId: string): Promise<void> {
  const copy = await prisma.mailMessage.findUnique({ where: { id: copyId }, select: { messageId: true } });
  if (copy?.messageId !== messageId) throw notFound('Élément');
}

/**
 * Unlinks a mail from its project (the copy is deleted; the mail stays in its mailbox); refused in an archived project
 * (read only).
 * @param {string} id Copy id.
 * @returns {Promise<void>}
 */
export async function unlinkMail(id: string): Promise<void> {
  const copy = await orNotFound(prisma.mailMessage.findUnique({ where: { id }, select: { project: { select: { archivedAt: true } } } }), 'Mail');
  refuseArchived(copy.project);
  await deleteOrNotFound(prisma.mailMessage.deleteMany({ where: { id } }), 'Mail');
}

/**
 * Projects a sent mail belongs to: the given one, and those of the conversation it replies to.
 * @param {string[]} references Message-IDs it refers to.
 * @param {string | null} projectId Project it was written from.
 * @returns {Promise<string[]>} Projects.
 */
export async function conversationProjects(references: string[], projectId: string | null): Promise<string[]> {
  const linked = references.length ? await prisma.mailMessage.findMany({ where: { messageId: { in: references } }, select: { projectId: true } }) : [];
  return [...new Set([...(projectId ? [projectId] : []), ...linked.map((item) => item.projectId)])];
}

/**
 * Stores a mail sent from Ordo in the projects of its conversation; the copy into one project that fails (deleted
 * meanwhile…) is logged and leaves the others.
 * @param {Buffer} raw Raw sent message.
 * @param {string} accountId Sending account.
 * @param {string[]} projectIds Projects.
 * @returns {Promise<string[]>} Projects it was copied into.
 */
export async function copySentToProjects(raw: Buffer, accountId: string, projectIds: string[]): Promise<string[]> {
  if (projectIds.length === 0) return [];
  const parsed = await simpleParser(raw);
  const copied: string[] = [];
  for (const projectId of projectIds) {
    try {
      await copyToProject(parsed, { projectId, accountId, sent: true });
      copied.push(projectId);
    } catch (error) {
      console.warn('Copie dans un projet impossible.', error);
    }
  }
  return copied;
}

let following = false;

/** Messages checked in a folder the first time. */
const FIRST_RUN_MESSAGES = 200;

/**
 * Links the new messages of conversations already linked to projects: new mails of the inbox and of the
 * sent folder replying to (or referring to) a linked mail join its projects. Each folder is read from
 * where the previous run stopped.
 * @returns {Promise<void>}
 */
async function followConversations(): Promise<void> {
  if (following) return;
  following = true;
  try {
    const linked = await prisma.mailMessage.findMany({ select: { messageId: true, projectId: true } });
    if (linked.length === 0) return;
    const projectsOf = new Map<string, Set<string>>();
    for (const item of linked) projectsOf.set(item.messageId, (projectsOf.get(item.messageId) ?? new Set()).add(item.projectId));

    // An archived account is not followed anymore.
    const accounts = await prisma.mailAccount.findMany({ where: { archivedAt: null }, select: { id: true } });
    for (const account of accounts) {
      const found: { folder: string; uid: number; projects: Set<string> }[] = [];
      try {
        await withImap(account.id, async (client) => {
          // The sent folder is found by its flag or else by its usual name.
          const sent = await findSpecialFolder(client, '\\Sent');
          const folders = (await client.list()).filter((item) => isInbox(item.path) || item.path === sent);
          for (const folder of folders) {
            await withMailbox(client, folder.path, async () => {
              const mailbox = client.mailbox;
              if (!mailbox) return;
              const cursor = await prisma.mailFolderCursor.findUnique({
                where: { accountId_folder: { accountId: account.id, folder: folder.path } },
              });
              const last = mailbox.uidNext - 1;
              // First run, or folder rebuilt: the latest messages are checked (copies are never duplicated).
              const fresh = !cursor || cursor.uidValidity !== mailbox.uidValidity;
              const from = fresh ? Math.max(0, last - FIRST_RUN_MESSAGES) : cursor.lastUid;
              await prisma.mailFolderCursor.upsert({
                where: { accountId_folder: { accountId: account.id, folder: folder.path } },
                create: { accountId: account.id, folder: folder.path, uidValidity: mailbox.uidValidity, lastUid: from },
                update: { uidValidity: mailbox.uidValidity, lastUid: from },
              });
              if (last <= from) return;
              let maxUid = from;
              for await (const message of client.fetch(`${from + 1}:*`, { uid: true, envelope: true, headers: ['references'] }, { uid: true })) {
                // "n:*" also returns the last message when there is none after n.
                if (message.uid <= from) continue;
                maxUid = Math.max(maxUid, message.uid);
                const header = message.headers?.toString('utf8') ?? '';
                const ids = [message.envelope?.inReplyTo, ...(header.match(/<[^>]+>/g) ?? [])].map(bareMessageId).filter((id): id is string => id !== null);
                const own = bareMessageId(message.envelope?.messageId);
                const projects = new Set(ids.flatMap((id) => [...(projectsOf.get(id) ?? [])]));
                for (const project of own ? (projectsOf.get(own) ?? []) : []) projects.delete(project);
                if (projects.size > 0) found.push({ folder: folder.path, uid: message.uid, projects });
              }
              await prisma.mailFolderCursor.update({
                where: { accountId_folder: { accountId: account.id, folder: folder.path } },
                data: { lastUid: maxUid },
              });
            });
          }
        });
        for (const item of found) {
          const parsed = await fetchParsed(account.id, item.folder, item.uid);
          for (const projectId of item.projects) {
            const copy = await copyToProject(parsed, { projectId, accountId: account.id, sent: !isInbox(item.folder) });
            projectsOf.set(copy.messageId, (projectsOf.get(copy.messageId) ?? new Set()).add(projectId));
          }
        }
      } catch (error) {
        // An unreachable mailbox does not stop the others.
        console.warn(`Suivi des conversations : boîte ${account.id} ignorée.`, errorMessage(error));
      }
    }
  } finally {
    following = false;
  }
}

/**
 * Starts the periodic follow-up of linked conversations.
 * @param {number} [intervalMs] Interval. Optional. Default = 5 minutes.
 * @returns {void}
 */
export function scheduleConversationFollowUp(intervalMs = 5 * 60_000): void {
  schedulePerWorkspace('Suivi des conversations', () => followConversations(), { delay: 30_000, interval: intervalMs });
}
