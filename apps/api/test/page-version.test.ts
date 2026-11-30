import { PAGE_VERSION_HEADER, STALE_PAGE_CODE } from '@ordo/shared';
import type { Request, Response } from 'express';
import { createSchema, createYoga } from 'graphql-yoga';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { deployedPageVersion, pageVersionPlugin, pageVersionRequired, STALE_PAGE_MESSAGE, stalePageRefusal } from '../src/page-version';

const CURRENT = '2026-11-30T10:00:00.000Z';
const GRAPHQL = '/api/graphql';

/** What a fake route answered: its status and JSON body, or that it went on. */
interface Answer {
  next: boolean;
  status?: number;
  body?: unknown;
}

/**
 * Runs the middleware of the routes on a fake request.
 * @param {string | null} current Version deployed.
 * @param {string} method Method.
 * @param {string} path Path (from the root).
 * @param {string} [sent] Version sent. Optional. Default = none.
 * @returns {Answer} What it answered.
 */
function route(current: string | null, method: string, path: string, sent?: string): Answer {
  const answer: Answer = { next: false };
  const req = { method, baseUrl: '/api', path: path.replace(/^\/api/, ''), get: (name: string) => (name === PAGE_VERSION_HEADER ? sent : undefined) };
  const res = {
    req: { accepts: () => 'json' },
    status: (status: number) => (answer.status = status),
    json: (body: unknown) => (answer.body = body),
  };
  void pageVersionRequired(current, GRAPHQL)(req as unknown as Request, res as unknown as Response, () => (answer.next = true));
  return answer;
}

describe('stalePageRefusal: only a page of the version deployed writes', () => {
  it('the same version: allowed', () => {
    expect(stalePageRefusal(CURRENT, CURRENT)).toBeNull();
  });

  it('no version sent (a page built before the versions were sent), or another: STALE_PAGE with its message', () => {
    for (const sent of [undefined, null, '', 'other']) {
      const refusal = stalePageRefusal(CURRENT, sent);
      expect(refusal?.extensions.code).toBe(STALE_PAGE_CODE);
      expect(refusal?.message).toBe(STALE_PAGE_MESSAGE);
    }
  });

  it('no version known (development, a build without its version file): nothing checked', () => {
    expect(stalePageRefusal(null, undefined)).toBeNull();
    expect(stalePageRefusal(null, 'other')).toBeNull();
  });
});

describe('pageVersionRequired: the writes of the routes', () => {
  it('reads (GET, HEAD) go on whatever the version', () => {
    expect(route(CURRENT, 'GET', '/api/exports/x')).toEqual({ next: true });
    expect(route(CURRENT, 'HEAD', '/api/exports/x', 'other')).toEqual({ next: true });
  });

  it('a write of the version deployed goes on', () => {
    expect(route(CURRENT, 'POST', '/api/exports/table.pdf', CURRENT)).toEqual({ next: true });
  });

  it('a write without the version, or of another one, is refused (409, its message and code)', () => {
    const refused = { next: false, status: 409, body: { error: STALE_PAGE_MESSAGE, code: STALE_PAGE_CODE } };
    expect(route(CURRENT, 'POST', '/api/exports/table.pdf')).toEqual(refused);
    expect(route(CURRENT, 'DELETE', '/api/exports/table.pdf', 'other')).toEqual(refused);
  });

  it('the GraphQL endpoint is left to its plugin (its reads are sent by POST too)', () => {
    expect(route(CURRENT, 'POST', GRAPHQL)).toEqual({ next: true });
  });

  it('no version known: nothing checked', () => {
    expect(route(null, 'POST', '/api/exports/table.pdf')).toEqual({ next: true });
  });
});

describe('pageVersionPlugin: the mutations of GraphQL', () => {
  /**
   * Sends an operation to a small schema checked by the plugin.
   * @param {string | null} current Version deployed.
   * @param {string} query Operation.
   * @param {string} [sent] Version sent. Optional. Default = none.
   * @returns {Promise<{ data?: unknown, errors?: { message: string, extensions?: { code?: string } }[] }>} Answer.
   */
  async function operation(current: string | null, query: string, sent?: string) {
    const written = vi.fn(() => true);
    const yoga = createYoga({
      schema: createSchema({ typeDefs: 'type Query { read: Boolean } type Mutation { write: Boolean login: Boolean logout: Boolean }', resolvers: { Query: { read: () => true }, Mutation: { write: written, login: written, logout: written } } }),
      plugins: [pageVersionPlugin(current)],
      logging: false,
    });
    const response = await yoga.fetch('http://localhost/graphql', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(sent === undefined ? {} : { [PAGE_VERSION_HEADER]: sent }) },
      body: JSON.stringify({ query }),
    });
    return { answer: (await response.json()) as { data?: unknown; errors?: { message: string; extensions?: { code?: string } }[] }, written: written.mock.calls.length > 0 };
  }

  it('a query goes on without the version', async () => {
    expect((await operation(CURRENT, '{ read }')).answer).toEqual({ data: { read: true } });
  });

  it('a mutation of the version deployed is run', async () => {
    const { answer, written } = await operation(CURRENT, 'mutation { write }', CURRENT);
    expect(answer).toEqual({ data: { write: true } });
    expect(written).toBe(true);
  });

  it('a mutation without the version, or of another one, is refused before it runs', async () => {
    for (const sent of [undefined, 'other']) {
      const { answer, written } = await operation(CURRENT, 'mutation { write }', sent);
      expect(answer.errors?.[0]).toMatchObject({ message: STALE_PAGE_MESSAGE, extensions: { code: STALE_PAGE_CODE } });
      expect(written).toBe(false);
    }
  });

  it('signing in and out go on from a page of another version, not with another write', async () => {
    for (const query of ['mutation { login }', 'mutation { logout }']) expect((await operation(CURRENT, query, 'other')).written).toBe(true);
    expect((await operation(CURRENT, 'mutation { logout write }', 'other')).written).toBe(false);
  });

  it('no version known: a mutation is run', async () => {
    expect((await operation(null, 'mutation { write }')).written).toBe(true);
  });
});

describe('deployedPageVersion: the version the web build wrote', () => {
  const root = mkdtempSync(join(tmpdir(), 'ordo-web-'));
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(join(root, 'version.json'), { force: true });
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('read from version.json of the build', () => {
    writeFileSync(join(root, 'version.json'), JSON.stringify({ version: CURRENT }));
    expect(deployedPageVersion(root)).toBe(CURRENT);
  });

  it('none without the file: nothing checked', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(deployedPageVersion(root)).toBeNull();
  });
});
