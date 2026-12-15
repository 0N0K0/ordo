import { afterEach, describe, expect, it, vi } from 'vitest';
import { execute, GraphQLRequestError, REQUEST_TIMEOUT_MESSAGE, REQUEST_TIMEOUT_MS } from '../src/api/graphql-client';
import type { TypedDocumentString } from '../src/graphql/graphql';

// An operation the server never answers fails after `REQUEST_TIMEOUT_MS` (`docs/web/api.md`): a save never waits for
// ever, nor the saves of its queue after it.

/** An operation without variables. */
const PING = { toString: () => 'query Ping { __typename }' } as unknown as TypedDocumentString<{ __typename: string }, Record<string, never>>;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('an operation the server does not answer', () => {
  it('fails once its time passed, told as such (`TIMEOUT`)', async () => {
    vi.stubGlobal('__ORDO_VERSION__', 'test');
    // The wait of the operation, ended by the test (no time waited).
    const timer = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timer.signal);
    vi.stubGlobal(
      'fetch',
      (_path: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason))),
    );
    const sent = execute(PING);
    timer.abort(new DOMException('The operation timed out.', 'TimeoutError'));
    const error = await sent.catch((caught: unknown) => caught);
    expect(timeout).toHaveBeenCalledWith(REQUEST_TIMEOUT_MS);
    expect(error).toBeInstanceOf(GraphQLRequestError);
    expect((error as GraphQLRequestError).message).toBe(REQUEST_TIMEOUT_MESSAGE);
    expect((error as GraphQLRequestError).code).toBe('TIMEOUT');
  });
});
