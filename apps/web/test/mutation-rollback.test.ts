import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { invalidatingMutationOptions } from '../src/api/mutation';

// Rollback item by item of an optimistic change (`docs/web/api.md`, `useInvalidatingMutation`, `rollback`).

/** Ticks shown: two items, each ticked or not. */
type Ticks = Record<string, boolean>;

const TICKS = ['ticks'] as const;

/**
 * Ticks an item through a mutation of the app, shown at once; its request resolves or fails when asked.
 * @param {QueryClient} queryClient Query client.
 * @param {string} id Item.
 * @param {{ rollback: boolean }} options With an item-by-item rollback, or the snapshot put back.
 * @returns {{ done: Promise<unknown>, settle: (ok: boolean) => void }} The save, and how its request ends.
 */
function tick(queryClient: QueryClient, id: string, { rollback }: { rollback: boolean }) {
  let settle: (ok: boolean) => void = () => undefined;
  const request = new Promise<boolean>((resolve, reject) => {
    settle = (ok) => (ok ? resolve(true) : reject(new Error('Refusé.')));
  });
  /**
   * Shows an item ticked or not.
   * @param {QueryClient} client Query client.
   * @param {boolean} value Ticked.
   * @returns {void}
   */
  const show = (client: QueryClient, value: boolean) => client.setQueryData<Ticks>(TICKS, (data) => ({ ...data, [id]: value }));
  const options = invalidatingMutationOptions(queryClient, () => request, {
    invalidate: [],
    holds: [TICKS],
    optimistic: (client) => show(client, true),
    rollback: rollback ? (client) => show(client, false) : undefined,
  });
  const done = new MutationObserver(queryClient, options).mutate(undefined).catch(() => undefined);
  return { done, settle: (ok: boolean) => settle(ok) };
}

/**
 * Waits for the optimistic changes (run after a tick).
 * @returns {Promise<void>} Done.
 */
const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('an optimistic change that fails', () => {
  it('with `rollback`: only its item put back, another change saved meanwhile kept', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData<Ticks>(TICKS, { a: false, b: false });
    const first = tick(queryClient, 'a', { rollback: true });
    await settled();
    const second = tick(queryClient, 'b', { rollback: true });
    await settled();
    second.settle(true);
    await second.done;
    first.settle(false);
    await first.done;
    expect(queryClient.getQueryData(TICKS)).toEqual({ a: false, b: true });
  });

  it('without: the data held before it put back (the other change lost until reloaded)', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData<Ticks>(TICKS, { a: false, b: false });
    const first = tick(queryClient, 'a', { rollback: false });
    await settled();
    const second = tick(queryClient, 'b', { rollback: false });
    await settled();
    second.settle(true);
    await second.done;
    first.settle(false);
    await first.done;
    expect(queryClient.getQueryData(TICKS)).toEqual({ a: false, b: false });
  });
});
