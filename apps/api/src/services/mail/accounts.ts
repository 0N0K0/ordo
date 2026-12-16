import { mailAccountFormSchema, PASSWORD_AGAIN, passwordsToRetype, signatureSchema, type MailAccountFormValues } from '@ordo/shared';
import { deletingFilterValues } from '../workspaces/saved-filters';
import nodemailer from 'nodemailer';
import { prisma } from '../../db';
import type { MailAccount } from '../../generated/prisma/client';
import { clientError, errorMessage, fieldError, parseInput } from '../../graphql/errors';
import { checkedPatch, givenColumns, patchGives } from '../core/patch';
import { atPosition, moveInList, nextPositionIn } from '../core/ordering';
import { closeImap, createImapClient, rethrowImapError } from './imap';
import { sanitizeMailHtml } from './sanitize';
import { decryptSecret, encryptSecret } from './secret';
import { findOrNotFound } from '../core/lookup';
import { SMTP_TIMEOUTS } from '../../mail/mailer';
import { findActive, archivedRows, type ArchiveWrites } from '../core/archive';

/**
 * Rethrows an SMTP failure as a user error with its detail: « Envoi impossible (…). ».
 * @param {unknown} error SMTP error.
 * @param {string} what What failed (« Envoi impossible »).
 * @returns {never} Never returns.
 */
export function rethrowSmtpError(error: unknown, what: string): never {
  throw clientError('BAD_USER_INPUT', `${what} (${errorMessage(error)}).`);
}

/**
 * SMTP transport of an account.
 * @param {Pick<MailAccount, 'smtpHost' | 'smtpPort' | 'smtpSecure' | 'smtpUser'>} account Account settings.
 * @param {string} password Plain password.
 * @returns {nodemailer.Transporter} Transport.
 */
export function createSmtpTransport(account: Pick<MailAccount, 'smtpHost' | 'smtpPort' | 'smtpSecure' | 'smtpUser'>, password: string) {
  return nodemailer.createTransport({
    host: account.smtpHost,
    port: account.smtpPort,
    secure: account.smtpSecure,
    auth: { user: account.smtpUser, pass: password },
    ...SMTP_TIMEOUTS,
  });
}

/**
 * Loads an account or throws NOT_FOUND.
 * @param {string} id Account id.
 * @returns {Promise<MailAccount>} Account.
 */
export function findAccount(id: string): Promise<MailAccount> {
  return findOrNotFound(prisma.mailAccount, id, 'Boîte mail');
}

/**
 * Loads an account that can be used (to send, to change its mails): NOT_FOUND, or BAD_USER_INPUT when it is archived.
 * @param {string} id Account id.
 * @returns {Promise<MailAccount>} Account.
 */
export function findActiveAccount(id: string): Promise<MailAccount> {
  return findActive(prisma.mailAccount, id, 'Boîte mail');
}

/**
 * Refuses settings whose server changed without its password typed again (`passwordsToRetype`).
 * @param {MailAccountFormValues} values New settings.
 * @param {MailAccount | null} saved Saved account.
 * @returns {void}
 */
function assertPasswordsForServers(values: MailAccountFormValues, saved: MailAccount | null): void {
  const [missing] = passwordsToRetype(values, saved);
  if (missing) throw fieldError(missing, PASSWORD_AGAIN);
}

/**
 * Checks the IMAP and SMTP settings by connecting to both servers.
 * @param {MailAccountFormValues & { id?: string }} input Settings; empty passwords use the saved ones of `id`.
 * @returns {Promise<void>}
 */
export async function testMailAccount(input: MailAccountFormValues & { id?: string }): Promise<void> {
  const values = parseInput(mailAccountFormSchema, input);
  const saved = input.id ? await findAccount(input.id) : null;
  assertPasswordsForServers(values, saved);
  const imapPassword = values.imapPassword || (saved ? decryptSecret(saved.imapPassword) : '');
  const smtpPassword = values.smtpPassword || (saved ? decryptSecret(saved.smtpPassword) : '');

  const imap = createImapClient(values, imapPassword);
  try {
    await imap.connect();
  } catch (error) {
    rethrowImapError(error);
  } finally {
    await imap.logout().catch(() => undefined);
  }
  try {
    await createSmtpTransport(values, smtpPassword).verify();
  } catch (error) {
    rethrowSmtpError(error, 'Connexion SMTP impossible');
  }
}

/**
 * Validated account data; passwords are encrypted, and kept when left empty on edition.
 * @param {MailAccountFormValues} input Settings.
 * @param {boolean} creating Whether the account is new (passwords required).
 * @returns {object} Prisma data.
 */
function accountData(input: MailAccountFormValues, creating: boolean) {
  const values = parseInput(mailAccountFormSchema, input);
  if (creating && !values.imapPassword) {
    throw fieldError('imapPassword', 'Le mot de passe est requis.');
  }
  if (creating && !values.smtpPassword) {
    throw fieldError('smtpPassword', 'Le mot de passe est requis.');
  }
  const { imapPassword, smtpPassword, displayName, ...rest } = values;
  return {
    ...rest,
    displayName: displayName || null,
    ...(imapPassword && { imapPassword: encryptSecret(imapPassword) }),
    ...(smtpPassword && { smtpPassword: encryptSecret(smtpPassword) }),
  };
}

/**
 * Adds a mail account at the end of the list.
 * @param {MailAccountFormValues} input Settings.
 * @returns {Promise<MailAccount>} Account.
 */
export async function createMailAccount(input: MailAccountFormValues): Promise<MailAccount> {
  const data = accountData(input, true);
  const position = await nextPositionIn('mailAccount');
  return prisma.mailAccount.create({
    data: { ...data, imapPassword: data.imapPassword!, smtpPassword: data.smtpPassword!, position },
  });
}

/** Settings of the connection of an account: a change of one closes its open connection to the server. */
const CONNECTION_FIELDS = ['imapHost', 'imapPort', 'imapSecure', 'imapUser', 'imapPassword', 'smtpHost', 'smtpPort', 'smtpSecure', 'smtpUser', 'smtpPassword'] as const;

/**
 * Changes some settings of a mail account (`undefined`: unchanged; an empty password keeps the saved one), checked as
 * the whole account (a server changed needs its password typed again); only the columns of the settings given
 * written. A setting of its connection changed closes its open connection.
 * @param {string} id Account id.
 * @param {Partial<MailAccountFormValues>} changes Settings given.
 * @returns {Promise<MailAccount>} Account.
 */
export async function updateMailAccount(id: string, changes: Partial<MailAccountFormValues>): Promise<MailAccount> {
  const saved = await findActiveAccount(id);
  const stored: MailAccountFormValues = {
    label: saved.label,
    email: saved.email,
    displayName: saved.displayName ?? '',
    imapHost: saved.imapHost,
    imapPort: saved.imapPort,
    imapSecure: saved.imapSecure,
    imapUser: saved.imapUser,
    imapPassword: '',
    smtpHost: saved.smtpHost,
    smtpPort: saved.smtpPort,
    smtpSecure: saved.smtpSecure,
    smtpUser: saved.smtpUser,
    smtpPassword: '',
    saveSent: saved.saveSent,
  };
  const { values } = checkedPatch(mailAccountFormSchema, stored, changes);
  assertPasswordsForServers(values, saved);
  const account = await prisma.mailAccount.update({ where: { id }, data: givenColumns(accountData(values, false), changes) });
  if (patchGives(changes, CONNECTION_FIELDS)) closeImap(id);
  return account;
}

/**
 * Sets the HTML signature of an account (sanitized).
 * @param {string} id Account id.
 * @param {string} signature HTML; empty removes it.
 * @returns {Promise<MailAccount>} Account.
 */
export async function setMailSignature(id: string, signature: string): Promise<MailAccount> {
  await findActiveAccount(id);
  const html = parseInput(signatureSchema, signature).trim();
  return prisma.mailAccount.update({ where: { id }, data: { signature: html ? sanitizeMailHtml(html, true) : null } });
}

/**
 * Removes a mail account from Ordo (the mailbox itself is untouched; mails linked to projects are kept).
 * @param {string} id Account id.
 * @returns {Promise<void>}
 */
export async function deleteMailAccount(id: string): Promise<void> {
  await findAccount(id);
  closeImap(id);
  await deletingFilterValues([id], () => prisma.mailAccount.delete({ where: { id } }));
}

/**
 * Moves an account in the list.
 * @param {string} id Account id.
 * @param {number} index Target index.
 * @returns {Promise<void>}
 */
export async function moveMailAccount(id: string, index: number): Promise<void> {
  await findActiveAccount(id);
  await moveInList('mailAccount', (item, position) => prisma.mailAccount.update(atPosition(item, position)), id, index);
}

/** Writes of the archive of the elements of the mail (accounts and labels) archived through the generic mutation (`setArchived`). */
export const MAIL_ARCHIVE_WRITES = {
  MAIL_ACCOUNT: (ids, archivedAt) => prisma.mailAccount.updateMany(archivedRows(ids, archivedAt)),
  MAIL_LABEL: (ids, archivedAt) => prisma.mailLabel.updateMany(archivedRows(ids, archivedAt)),
} satisfies Partial<ArchiveWrites>;
