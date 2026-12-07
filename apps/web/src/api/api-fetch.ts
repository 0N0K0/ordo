import { PAGE_VERSION_HEADER } from '@ordo/shared';

/** Version of this build of the app (vite.config.ts). */
declare const __ORDO_VERSION__: string;

/**
 * Sends a request to the API (session cookie included) with the version of this page (`x-ordo-version`): the API
 * refuses the writes of a page built before the version deployed (`STALE_PAGE`). Every request of the app goes
 * through it.
 * @param {string} path Address (`/api/…`).
 * @param {RequestInit} [init] Method, headers, body. Optional. Default = a GET.
 * @returns {Promise<Response>} Response.
 */
export function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set(PAGE_VERSION_HEADER, __ORDO_VERSION__);
  // eslint-disable-next-line no-restricted-globals -- apiFetch itself.
  return fetch(path, { ...init, credentials: 'same-origin', headers });
}
