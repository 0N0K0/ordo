import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { paramsRequest } from '../lib/params-request';

/** Changes of URL parameters: a value sets one, null (or undefined) removes it. */
type ParamChanges = Record<string, string | null | undefined>;

/**
 * Changes some URL parameters, keeping the others (or none), replacing the history entry (or adding one).
 * @returns {(changes: ParamChanges, options?: { only?: boolean, push?: boolean }) => void} Setter: `only` drops the other parameters, `push` adds a history entry.
 */
export function useSetParams() {
  const [, setParams] = useSearchParams();
  return useCallback(
    (changes: ParamChanges, { only = false, push = false }: { only?: boolean; push?: boolean } = {}) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(only ? undefined : current);
          for (const [key, value] of Object.entries(changes)) {
            if (value === null || value === undefined || value === '') next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: !push },
      ),
    [setParams],
  );
}

/**
 * A URL parameter and its setter (null removes it), the others kept.
 * @param {string} key Parameter.
 * @returns {[string | null, (value: string | null) => void]} Value and setter.
 */
export function useSearchParam(key: string): [string | null, (value: string | null) => void] {
  const [params] = useSearchParams();
  const setParams = useSetParams();
  return [params.get(key), (value) => setParams({ [key]: value })];
}

/** No other change of the address. */
const NO_CHANGES: ParamChanges = {};

/**
 * A request made once by parameters of the address (a link from another page opening an item: `/alarms?edit=…`): their
 * values given to `onRequest` during the render that reads them, then the parameters removed from the address (its
 * history entry replaced), with other changes at once (`also`: the tab showing the item), so that a reload or « back »
 * does not ask again. The same request made again later is given again.
 * @param {readonly K[]} keys Parameters of the request (one at least set: a request), a constant.
 * @param {(values: Record<K, string | null>) => void} onRequest Takes the request (sets the state of the page).
 * @param {ParamChanges} [also] Other parameters changed when they are removed, a constant. Optional. Default = none.
 * @returns {void}
 */
export function useParamsRequest<K extends string>(keys: readonly K[], onRequest: (values: Record<K, string | null>) => void, also: ParamChanges = NO_CHANGES): void {
  const [params] = useSearchParams();
  const setParams = useSetParams();
  const request = paramsRequest(params, keys);
  const asked = request?.key ?? null;
  // The request last taken (none once its parameters are removed): a render reading it again does not take it twice.
  const [taken, setTaken] = useState<string | null>(null);
  if (asked !== taken) {
    setTaken(asked);
    if (request) onRequest(request.values);
  }
  useEffect(() => {
    if (asked) setParams({ ...also, ...Object.fromEntries(keys.map((key) => [key, null])) });
  }, [asked, keys, also, setParams]);
}
