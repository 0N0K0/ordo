import { describe, expect, it } from 'vitest';
import { matchRoutes } from 'react-router';
import { listPath, movedPath, OLD_LISTS_ROUTE, PAGES, routeOf } from '../src/app/pages';

/**
 * New address of an old address of the lists, as the router reads it (`OLD_LISTS_ROUTE`) then `MovedPage` sends it.
 * @param {string} old Old address, query and anchor included.
 * @returns {string | null} New address, null when the old route does not match.
 */
function moved(old: string): string | null {
  const url = new URL(old, 'https://ordo.test');
  const match = matchRoutes([{ path: routeOf(OLD_LISTS_ROUTE) }], url.pathname)?.[0];
  return match ? movedPath(PAGES.lists.path, { rest: match.params['*'], search: url.search, hash: url.hash }) : null;
}

describe('ancienne adresse des listes', () => {
  it('sends the page of the lists and each list to their new address, the query and the anchor kept', () => {
    expect(moved('/sheets')).toBe(PAGES.lists.path);
    expect(moved('/sheets/')).toBe(PAGES.lists.path);
    expect(moved('/sheets/abc123')).toBe(listPath('abc123'));
    expect(moved('/sheets/abc123?tab=items#notes')).toBe(`${listPath('abc123')}?tab=items#notes`);
    expect(moved('/sheets?view=x')).toBe(`${PAGES.lists.path}?view=x`);
  });

  it('leaves the other addresses alone', () => {
    expect(moved(listPath('abc123'))).toBeNull();
    expect(moved('/sheetsx')).toBeNull();
  });
});
