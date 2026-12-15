import { afterEach, describe, expect, it, vi } from 'vitest';
import { execute, executeLong, GraphQLRequestError, REQUEST_TIMEOUT_MESSAGE, REQUEST_TIMEOUT_MS, SAVE_TIMEOUT_MESSAGE, TIMEOUT_CODE } from '../src/api/graphql-client';
import type { TypedDocumentString } from '../src/graphql/graphql';

// An operation the server never answers fails after `REQUEST_TIMEOUT_MS` (`docs/web/api.md`): a save never waits for
// ever, nor the saves of its queue after it; a long one (`executeLong`) waits.

/**
 * An operation without variables.
 * @param {string} source Its source.
 * @returns {TypedDocumentString} Operation.
 */
const operation = (source: string) => ({ toString: () => source }) as unknown as TypedDocumentString<{ __typename: string }, Record<string, never>>;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/**
 * A server that never answers: the request ends only when stopped.
 * @returns {void}
 */
function silentServer(): void {
  vi.stubGlobal('__ORDO_VERSION__', 'test');
  vi.stubGlobal('fetch', (_path: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new Error('Stopped.')))));
}

describe('an operation the server does not answer', () => {
  it('a reading fails once its time passed (« réessayez »), a change says it may have been saved', async () => {
    vi.useFakeTimers();
    silentServer();
    const reading = execute(operation('query Ping { __typename }')).catch((error: unknown) => error);
    const change = execute(operation('mutation Ping { __typename }')).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    const [read, saved] = (await Promise.all([reading, change])) as GraphQLRequestError[];
    expect(read).toBeInstanceOf(GraphQLRequestError);
    expect([read.message, read.code]).toEqual([REQUEST_TIMEOUT_MESSAGE, TIMEOUT_CODE]);
    expect([saved.message, saved.code]).toEqual([SAVE_TIMEOUT_MESSAGE, TIMEOUT_CODE]);
  });

  it('a long one waits without limit', async () => {
    vi.useFakeTimers();
    silentServer();
    let ended = false;
    void executeLong(operation('mutation Sync { __typename }')).finally(() => (ended = true));
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS * 5);
    expect(ended).toBe(false);
  });
});
