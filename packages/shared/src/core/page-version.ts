/**
 * Version of the web page a request comes from: each build of the web app has its own, sent with every request to the
 * API; a write from a page built before the version deployed is refused (its code may no longer read the data as they
 * are stored, and would save them wrong).
 */

/** Header carrying the version of the page a request comes from. */
export const PAGE_VERSION_HEADER = 'x-ordo-version';

/** Error code of a write refused because it comes from a page built before the version deployed. */
export const STALE_PAGE_CODE = 'STALE_PAGE';
