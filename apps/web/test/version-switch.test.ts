import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

// The switch to the version deployed (`public/version-switch.js`), shared by « Recharger » (`reloadApp`) and the rescue
// of a version broken while loading (`public/boot-rescue.js`): classic scripts, run here in a page made of fakes.

/** The message a waiting service worker takes over on, as the script sends it. */
// eslint-disable-next-line no-restricted-syntax -- the message the script under test sends.
const TAKE_OVER = { type: 'SKIP_WAITING' };

/** A fake service worker: its state, its listeners, the messages it got. */
class FakeWorker {
  state: string;
  listeners: (() => void)[] = [];
  messages: unknown[] = [];

  /**
   * A worker in a state.
   * @param {string} state State.
   */
  constructor(state: string) {
    this.state = state;
  }

  /**
   * Listens to its state.
   * @param {string} _type Event (`statechange`).
   * @param {() => void} listener Listener.
   * @returns {void}
   */
  addEventListener(_type: string, listener: () => void) {
    this.listeners.push(listener);
  }

  /**
   * Stops listening.
   * @param {string} _type Event.
   * @param {() => void} listener Listener.
   * @returns {void}
   */
  removeEventListener(_type: string, listener: () => void) {
    this.listeners = this.listeners.filter((other) => other !== listener);
  }

  /**
   * Receives a message.
   * @param {unknown} message Message.
   * @returns {void}
   */
  postMessage(message: unknown) {
    this.messages.push(message);
  }

  /**
   * Moves to a state.
   * @param {string} state State.
   * @returns {void}
   */
  become(state: string) {
    this.state = state;
    [...this.listeners].forEach((listener) => listener());
  }
}

/** Registration of the fake page: its workers, and what its update finds. */
interface FakeRegistration {
  installing: FakeWorker | null;
  waiting: FakeWorker | null;
  update: () => Promise<void>;
}

/**
 * A page made of fakes with the scripts run in it.
 * @param {FakeRegistration | null | undefined} registration Registration of its service worker; undefined: no service worker at all.
 * @param {string[]} scripts Scripts of `public/` run in it, in their order.
 * @returns {object} The page: its window, its reloads, its listeners and its session storage.
 */
function page(registration: FakeRegistration | null | undefined, scripts: string[]) {
  const reloads: number[] = [];
  const listeners: Record<string, (() => void)[]> = {};
  const session = new Map<string, string>();
  const window: Record<string, unknown> = {
    location: { reload: () => reloads.push(1) },
    addEventListener: (type: string, listener: () => void) => (listeners[type] ??= []).push(listener),
  };
  const context = {
    window,
    navigator: registration === undefined ? {} : { serviceWorker: { getRegistration: () => Promise.resolve(registration ?? undefined) } },
    document: { documentElement: { hasAttribute: () => false } },
    sessionStorage: { getItem: (key: string) => session.get(key) ?? null, setItem: (key: string, value: string) => session.set(key, value) },
    Promise,
  };
  for (const script of scripts) runInNewContext(readFileSync(new URL(`../public/${script}`, import.meta.url), 'utf8'), context);
  return { switchVersion: window.ordoSwitchVersion as () => Promise<boolean>, reloads, listeners, session };
}

/**
 * Lets the pending promises settle.
 * @returns {Promise<void>}
 */
const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('ordoSwitchVersion', () => {
  it('lets a waiting version take over at once (its update never asked), and reloads once it is active', async () => {
    const waiting = new FakeWorker('installed');
    const { switchVersion, reloads } = page({ installing: null, waiting, update: () => new Promise<void>(() => undefined) }, ['version-switch.js']);
    expect(await switchVersion()).toBe(true);
    expect(waiting.messages).toEqual([TAKE_OVER]);
    expect(reloads).toEqual([]);
    waiting.become('activated');
    expect(reloads).toEqual([1]);
  });

  it('waits for a version being installed, even when its update fails', async () => {
    const registration: FakeRegistration = { installing: null, waiting: null, update: () => Promise.reject(new Error('hors ligne')) };
    const worker = new FakeWorker('installing');
    registration.installing = worker;
    const { switchVersion, reloads } = page(registration, ['version-switch.js']);
    const switched = switchVersion();
    await settled();
    expect(worker.messages).toEqual([]);
    registration.installing = null;
    registration.waiting = worker;
    worker.become('installed');
    expect(await switched).toBe(true);
    expect(worker.messages).toEqual([TAKE_OVER]);
    worker.become('redundant');
    expect(reloads).toEqual([1]);
  });

  it('tells there is no new version when the one installing fails', async () => {
    const worker = new FakeWorker('installing');
    const { switchVersion, reloads } = page({ installing: worker, waiting: null, update: () => Promise.resolve() }, ['version-switch.js']);
    const switched = switchVersion();
    await settled();
    worker.become('redundant');
    expect(await switched).toBe(false);
    expect(worker.messages).toEqual([]);
    expect(reloads).toEqual([]);
  });

  it('tells there is no new version, without reloading', async () => {
    expect(await page({ installing: null, waiting: null, update: () => Promise.resolve() }, ['version-switch.js']).switchVersion()).toBe(false);
    expect(await page(null, ['version-switch.js']).switchVersion()).toBe(false);
    expect(await page(undefined, ['version-switch.js']).switchVersion()).toBe(false);
  });
});

describe('boot-rescue', () => {
  it('switches on an error before the app has started, once per tab session', async () => {
    const waiting = new FakeWorker('installed');
    const { listeners, session } = page({ installing: null, waiting, update: () => Promise.resolve() }, ['version-switch.js', 'boot-rescue.js']);
    listeners.error[0]();
    listeners.unhandledrejection[0]();
    await settled();
    expect(waiting.messages).toEqual([TAKE_OVER]);
    expect(session.get('ordo-boot-rescued')).toBe('1');
  });
});
