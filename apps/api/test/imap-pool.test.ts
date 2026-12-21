import { beforeEach, describe, expect, it, vi } from 'vitest';
import { closeImap, isConnectionGone, withImap } from '../src/services/mail/imap';

// The kept IMAP connection of a mailbox (`docs/business-rules/resources/mail.md`): a connection the server closed
// meanwhile (« Connection not available ») is replaced by a new one and the operation run once more.

/** The connections opened, and the failure the next operations get. */
const fake = vi.hoisted(() => ({
  opened: 0,
  options: [] as Record<string, unknown>[],
  failures: [] as unknown[],
  connectError: null as Error | null,
  connectDelay: 0,
}));

vi.mock('imapflow', () => ({
  /** A fake IMAP client: always usable, connects at once. */
  ImapFlow: class {
    usable = true;
    /**
     * Records the client and its options.
     * @param {Record<string, unknown>} options Options.
     */
    constructor(options: Record<string, unknown>) {
      fake.opened += 1;
      fake.options.push(options);
    }
    /**
     * Connects at once.
     * @returns {Promise<void>}
     */
    connect = async (): Promise<void> => {
      await new Promise((resolve) => setTimeout(resolve, fake.connectDelay));
      if (fake.connectError) throw fake.connectError;
    };
    /**
     * Logs out at once.
     * @returns {Promise<void>}
     */
    logout = async (): Promise<void> => undefined;
    /**
     * Ignores the listeners.
     * @returns {void}
     */
    on = (): void => undefined;
  },
}));
vi.mock('../src/db', () => ({ prisma: { mailAccount: {} } }));
vi.mock('../src/services/core/lookup', () => ({
  /**
   * The account settings.
   * @returns {Promise<object>} Account.
   */
  findOrNotFound: async () => ({ imapHost: 'imap.example.org', imapPort: 993, imapSecure: true, imapUser: 'me', imapPassword: 'x' }),
}));
vi.mock('../src/services/mail/secret', () => ({
  /**
   * The password as it is.
   * @param {string} value Stored value.
   * @returns {string} Password.
   */
  decryptSecret: (value: string) => value,
}));

/**
 * An operation that fails as told, then succeeds.
 * @returns {Promise<string>} « ok ».
 */
const operation = vi.fn(async (): Promise<string> => {
  const failure = fake.failures.shift();
  if (failure) throw failure;
  return 'ok';
});

/**
 * An error of imapflow with its code.
 * @param {string} code Code.
 * @param {string} message Message.
 * @returns {Error} Error.
 */
const imapError = (code: string, message: string): Error => Object.assign(new Error(message), { code });

beforeEach(() => {
  closeImap('a1');
  fake.opened = 0;
  fake.options = [];
  fake.failures = [];
  fake.connectError = null;
  fake.connectDelay = 0;
  operation.mockClear();
});

describe('withImap', () => {
  it('keeps the connection alive in IDLE: restarted every 60 s, before the 90 s of silence that end it', async () => {
    await withImap('a1', operation);
    expect(fake.options[0]).toMatchObject({ socketTimeout: 90_000, maxIdleTime: 60_000 });
  });

  it('a kept connection closed meanwhile: a new connection, the operation run once more', async () => {
    await withImap('a1', operation);
    fake.failures = [imapError('NoConnection', 'Connection not available')];
    await expect(withImap('a1', operation)).resolves.toBe('ok');
    expect(fake.opened).toBe(2);
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it('gone again on the new connection: the readable error, no third try', async () => {
    fake.failures = [imapError('NoConnection', 'Connection not available'), imapError('NoConnection', 'Connection not available')];
    await expect(withImap('a1', operation)).rejects.toThrow('Serveur IMAP injoignable ou en erreur (Connection not available).');
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('another failure of the server: the readable error at once, never run again', async () => {
    fake.failures = [imapError('ETIMEOUT', 'Socket timeout')];
    await expect(withImap('a1', operation)).rejects.toThrow('Serveur IMAP injoignable ou en erreur (Socket timeout).');
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('a connection that cannot be opened: its own error, never « Connection not available », the operation never run', async () => {
    fake.connectError = Object.assign(new Error('Authentication failed'), { authenticationFailed: true });
    await expect(withImap('a1', operation)).rejects.toThrow('Connexion IMAP refusée : identifiant ou mot de passe incorrect.');
    fake.connectError = imapError('ETIMEOUT', 'Too many simultaneous connections');
    await expect(withImap('a1', operation)).rejects.toThrow('Serveur IMAP injoignable ou en erreur (Too many simultaneous connections).');
    expect(operation).not.toHaveBeenCalled();
  });

  it('requests arriving together while it connects: one connection for all', async () => {
    fake.connectDelay = 20;
    await Promise.all([withImap('a1', operation), withImap('a1', operation), withImap('a1', operation)]);
    expect(fake.opened).toBe(1);
  });

  it('two requests that find the kept connection gone: one new connection, neither closes the other one', async () => {
    await withImap('a1', operation);
    fake.failures = [imapError('NoConnection', 'Connection not available'), imapError('NoConnection', 'Connection not available')];
    await expect(Promise.all([withImap('a1', operation), withImap('a1', operation)])).resolves.toEqual(['ok', 'ok']);
    expect(fake.opened).toBe(2);
  });

  it('isConnectionGone: only the code NoConnection', () => {
    expect(isConnectionGone(imapError('NoConnection', 'x'))).toBe(true);
    expect(isConnectionGone(imapError('ETIMEOUT', 'x'))).toBe(false);
    expect(isConnectionGone(null)).toBe(false);
  });
});
