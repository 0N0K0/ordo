import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useSetParams } from '../../hooks/use-search-params';
import { changedParams } from '../../lib/params-request';

/** Change of a tab kept in the address: the tab (null: the fallback), with other parameters changed at once (null removes one), `only` dropping the others. */
export type UrlTabChange = (tab: string | null, changes?: Record<string, string | null | undefined>, options?: { only?: boolean }) => void;

/**
 * Former tab moved: to another tab of the same place (`tab`, shown at once, the address following), to a tab of another
 * page (`path`, the address of that page, and its `tab`), and / or elsewhere (`changes`: the parameters set instead of
 * it), `only` dropping the others.
 */
export interface MovedTab {
  tab?: string;
  path?: string;
  changes?: Record<string, string | null>;
  only?: boolean;
}

/**
 * Tab shown for the one asked: it when known, else the fallback (an unknown one never shows an empty page).
 * @param {string | null} asked Tab asked (in the address). Optional.
 * @param {readonly T[]} tabs Tabs.
 * @param {T} fallback Tab shown when none (or an unknown one) is asked.
 * @returns {T} Tab shown.
 */
function knownTab<T extends string>(asked: string | null, tabs: readonly T[], fallback: T): T {
  return asked !== null && (tabs as readonly string[]).includes(asked) ? (asked as T) : fallback;
}

/**
 * Tab shown for the one asked, a former tab moved to another tab read as that one at once (no other tab shown first).
 * @param {string | null} asked Tab asked (in the address).
 * @param {readonly T[]} tabs Tabs.
 * @param {T} fallback Tab shown when none (or an unknown one) is asked.
 * @param {MovedTab} [redirect] Where the tab asked moved, if it is a former one. Optional.
 * @returns {T} Tab shown.
 */
export function shownTab<T extends string>(asked: string | null, tabs: readonly T[], fallback: T, redirect?: MovedTab): T {
  // A tab moved to another page: the fallback here, until that page opens.
  if (redirect?.path) return fallback;
  return knownTab(redirect?.tab ?? asked, tabs, fallback);
}

/**
 * Parameters of the address set in place of a former tab: those it moved to, and the tab it became (none: the
 * parameter removed, as for the fallback; a tab of another page always written, its fallback not known here).
 * @param {string} param Parameter of the tab.
 * @param {MovedTab} redirect Where the former tab moved.
 * @param {string} fallback Tab shown when none is asked (left out of the address).
 * @returns {Record<string, string | null>} Parameters.
 */
export function movedTabParams(param: string, redirect: MovedTab, fallback: string): Record<string, string | null> {
  return { ...redirect.changes, [param]: redirect.tab && (redirect.path || redirect.tab !== fallback) ? redirect.tab : null };
}

/**
 * Address of the page a former tab moved to (`path`), with the parameters of the address as they were, changed as
 * `movedTabParams` says (`only` dropping the others).
 * @param {string} param Parameter of the tab.
 * @param {MovedTab & { path: string }} redirect Where the former tab moved: another page.
 * @param {URLSearchParams} current Parameters of the address.
 * @returns {string} Address (`/stock?tab=products`).
 */
export function movedTabPath(param: string, redirect: MovedTab & { path: string }, current: URLSearchParams): string {
  const search = changedParams(current, movedTabParams(param, redirect, ''), redirect.only).toString();
  return search ? `${redirect.path}?${search}` : redirect.path;
}

/**
 * Tab kept in the address (?param=…), so that a link or a reload opens it: the one asked when known, else the
 * fallback; the fallback is chosen by leaving the parameter out. Former tabs are redirected: to the tab they became
 * (shown at once), to a tab of another page (the history entry replaced), and / or elsewhere.
 * @param {string} param Parameter of the address.
 * @param {readonly T[]} tabs Tabs.
 * @param {T} [fallback] Tab shown when none (or an unknown one) is asked. Optional. Default = the first one.
 * @param {Record<string, MovedTab>} [moved] Former tabs, by name, and where they went. Optional.
 * @returns {[T, UrlTabChange, string | null]} Tab shown, its change, and the tab asked as it is in the address.
 */
export function useUrlTab<T extends string>(param: string, tabs: readonly T[], fallback: T = tabs[0], moved?: Record<string, MovedTab>): [T, UrlTabChange, string | null] {
  const [params] = useSearchParams();
  const setParams = useSetParams();
  const navigate = useNavigate();
  const asked = params.get(param);
  const redirect = asked !== null && moved && Object.hasOwn(moved, asked) ? moved[asked] : undefined;
  useEffect(() => {
    if (!redirect) return;
    const { path } = redirect;
    if (path) void navigate(movedTabPath(param, { ...redirect, path }, params), { replace: true });
    else setParams(movedTabParams(param, redirect, fallback), { only: redirect.only });
  }, [redirect, param, fallback, setParams, navigate, params]);
  return [shownTab(asked, tabs, fallback, redirect), (tab, changes, options) => setParams({ ...changes, [param]: tab && tab !== fallback ? tab : null }, options), asked];
}
