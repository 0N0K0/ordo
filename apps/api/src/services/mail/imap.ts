import { ImapFlow, type ListResponse } from 'imapflow';
import { prisma } from '../../db';
import type { MailAccount } from '../../generated/prisma/client';
import { clientError, errorMessage } from '../../graphql/errors';
import { decryptSecret } from './secret';
import { findOrNotFound } from '../core/lookup';

/** Path of the inbox (IMAP names it so on every server, any case). */
export const INBOX = 'INBOX';

/**
 * Whether a folder path is the inbox (case aside, as IMAP says).
 * @param {string} path Folder path.
 * @returns {boolean} The inbox.
 */
// eslint-disable-next-line no-restricted-syntax -- isInbox itself.
export const isInbox = (path: string): boolean => path.toUpperCase() === INBOX;

/**
 * Name of a folder shown to the user: « Réception » for the inbox, its own name otherwise.
 * @param {{ path: string, name: string }} folder Folder.
 * @returns {string} Name.
 */
// eslint-disable-next-line no-restricted-syntax -- the helpers themselves.
export const folderLabel = (folder: { path: string; name: string }): string => (isInbox(folder.path) ? 'Réception' : folder.name);

/**
 * Whether a folder can be opened (not a mere parent, not gone).
 * @param {ListResponse} folder Folder listed by the server.
 * @returns {boolean} Selectable.
 */
// eslint-disable-next-line no-restricted-syntax -- the helpers themselves.
export const isSelectable = (folder: ListResponse): boolean => !folder.flags.has('\\Noselect') && !folder.flags.has('\\NonExistent');

/**
 * Folders that can be opened, among those listed by the server.
 * @param {ListResponse[]} folders Folders.
 * @returns {ListResponse[]} The selectable ones.
 */
export const selectableFolders = (folders: ListResponse[]): ListResponse[] => folders.filter(isSelectable);

/** A pooled connection is closed after this idle time. */
const IDLE_MS = 5 * 60_000;

interface PooledClient {
  /** The client once connected; the failure of its connection otherwise. */
  ready: Promise<ImapFlow>;
  /** The client, as soon as it is created (before it is connected). */
  client?: ImapFlow;
  /** Operations run one after the other on a connection. */
  queue: Promise<unknown>;
  timer?: NodeJS.Timeout;
}

const pool = new Map<string, PooledClient>();

/**
 * IMAP client of an account (not connected).
 * @param {Pick<MailAccount, 'imapHost' | 'imapPort' | 'imapSecure' | 'imapUser'>} account Account settings.
 * @param {string} password Plain password.
 * @returns {ImapFlow} Client.
 */
export function createImapClient(account: Pick<MailAccount, 'imapHost' | 'imapPort' | 'imapSecure' | 'imapUser'>, password: string): ImapFlow {
  return new ImapFlow({
    host: account.imapHost,
    port: account.imapPort,
    secure: account.imapSecure,
    auth: { user: account.imapUser, pass: password },
    logger: false,
    emitLogs: false,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    // Any silence of the server past 90 s ends the connection (5 minutes by default): a request never waits for ever.
    socketTimeout: 90_000,
    // A kept connection waits in IDLE, where Gmail or iCloud say nothing: IDLE is restarted every 60 s, before the
    // 90 s of silence that would end it.
    maxIdleTime: 60_000,
  });
}

/**
 * Whether an IMAP failure is a connection already gone (`NoConnection`: « Connection not available »).
 * @param {unknown} error Caught error.
 * @returns {boolean} The connection was gone.
 */
export const isConnectionGone = (error: unknown): boolean =>
  !!error && typeof error === 'object' && 'code' in error && error.code === 'NoConnection';

/**
 * Turns a connection or protocol failure into a readable error.
 * @param {unknown} error Caught error.
 * @returns {never}
 */
export function rethrowImapError(error: unknown): never {
  if (error && typeof error === 'object' && 'extensions' in error) throw error;
  const detail = errorMessage(error);
  const auth = error && typeof error === 'object' && 'authenticationFailed' in error && error.authenticationFailed;
  throw clientError('BAD_USER_INPUT', auth ? 'Connexion IMAP refusée : identifiant ou mot de passe incorrect.' : `Serveur IMAP injoignable ou en erreur (${detail}).`);
}

/**
 * Closes the pooled connection of an account (after a settings change or a deletion), or only the given one: a
 * connection that failed never closes the one opened after it.
 * @param {string} accountId Account.
 * @param {PooledClient} [only] The connection to close; the pooled one when left out.
 * @returns {void}
 */
export function closeImap(accountId: string, only?: PooledClient): void {
  const pooled = only ?? pool.get(accountId);
  if (!pooled) return;
  if (pool.get(accountId) === pooled) pool.delete(accountId);
  clearTimeout(pooled.timer);
  void pooled.client?.logout().catch(() => undefined);
}

/**
 * The account's pooled connection: the kept one while usable (or still connecting), a new one otherwise. Created at
 * once, so that requests arriving together share one connection.
 * @param {string} accountId Account.
 * @returns {PooledClient} Connection.
 */
function pooledImap(accountId: string): PooledClient {
  const kept = pool.get(accountId);
  if (kept && (!kept.client || kept.client.usable)) return kept;
  if (kept) closeImap(accountId, kept);
  const entry: PooledClient = { ready: Promise.resolve() as unknown as Promise<ImapFlow>, queue: Promise.resolve() };
  entry.ready = (async () => {
    const account = await findOrNotFound(prisma.mailAccount, accountId, 'Boîte mail');
    const client = createImapClient(account, decryptSecret(account.imapPassword));
    entry.client = client;
    client.on('error', () => closeImap(accountId, entry));
    client.on('close', () => pool.get(accountId) === entry && pool.delete(accountId));
    await client.connect();
    return client;
  })();
  entry.ready.catch(() => closeImap(accountId, entry));
  pool.set(accountId, entry);
  return entry;
}

/**
 * Runs an operation on the account's IMAP connection, opened on demand and kept for a few minutes.
 * Operations on one account are serialized. A connection that cannot be opened gives its own error (refused
 * password, server out of reach…). A kept connection the server closed meanwhile (`NoConnection`) is replaced by a
 * new one and the operation run once more on it.
 * @param {string} accountId Account.
 * @param {(client: ImapFlow) => Promise<T>} operation Operation.
 * @returns {Promise<T>} Result.
 */
export async function withImap<T>(accountId: string, operation: (client: ImapFlow) => Promise<T>): Promise<T> {
  try {
    return await onPooledImap(accountId, operation);
  } catch (error) {
    if (!isConnectionGone(error)) return rethrowImapError(error);
    try {
      return await onPooledImap(accountId, operation);
    } catch (again) {
      return rethrowImapError(again);
    }
  }
}

/**
 * Runs an operation once on the account's pooled connection, after the operations already queued on it. A
 * connection found gone is closed (that one only).
 * @param {string} accountId Account.
 * @param {(client: ImapFlow) => Promise<T>} operation Operation.
 * @returns {Promise<T>} Result; the raw error of the server or of the connection otherwise.
 */
async function onPooledImap<T>(accountId: string, operation: (client: ImapFlow) => Promise<T>): Promise<T> {
  const entry = pooledImap(accountId);
  clearTimeout(entry.timer);
  const run = entry.queue.then(() => entry.ready).then((client) => operation(client));
  entry.queue = run.catch(() => undefined);
  try {
    return await run;
  } catch (error) {
    if (isConnectionGone(error)) closeImap(accountId, entry);
    throw error;
  } finally {
    if (pool.get(accountId) === entry) {
      clearTimeout(entry.timer);
      entry.timer = setTimeout(() => closeImap(accountId, entry), IDLE_MS);
    }
  }
}

/**
 * Runs an operation with a folder of the connection selected and locked, released whatever happens.
 * @param {ImapFlow} client Connected client.
 * @param {string} folder Folder path.
 * @param {() => Promise<T>} operation Operation.
 * @returns {Promise<T>} Result.
 */
export async function withMailbox<T>(client: ImapFlow, folder: string, operation: () => Promise<T>): Promise<T> {
  const lock = await client.getMailboxLock(folder);
  try {
    return await operation();
  } finally {
    lock.release();
  }
}
