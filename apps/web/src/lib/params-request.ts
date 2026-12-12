/** A request made by parameters of the address: its values, and its key telling it from another one. */
export interface ParamsRequest<K extends string> {
  /** The values, one per parameter (null: not given). */
  values: Record<K, string | null>;
  /** The values in one text: the same request reads the same. */
  key: string;
}

/**
 * The request some parameters of an address make (`/alarms?edit=…`): their values when one at least is given, none
 * otherwise.
 * @param {URLSearchParams} params Parameters of the address.
 * @param {readonly K[]} keys Parameters of the request.
 * @returns {ParamsRequest<K> | null} Request, none.
 */
export function paramsRequest<K extends string>(params: URLSearchParams, keys: readonly K[]): ParamsRequest<K> | null {
  const values = keys.map((key) => params.get(key));
  if (values.every((value) => value === null)) return null;
  return { values: Object.fromEntries(keys.map((key, index) => [key, values[index]])) as Record<K, string | null>, key: JSON.stringify(values) };
}

/** Changes of parameters of an address: a value sets one, null (or undefined, or empty) removes it. */
export type ParamChanges = Record<string, string | null | undefined>;

/**
 * Parameters of an address once changed: those changed set or removed, the others kept (or dropped, `only`).
 * @param {URLSearchParams} current Parameters of the address.
 * @param {ParamChanges} changes Changes.
 * @param {boolean} [only] Whether the other parameters are dropped. Optional. Default = false.
 * @returns {URLSearchParams} New parameters (`current` left as it is).
 */
export function changedParams(current: URLSearchParams, changes: ParamChanges, only = false): URLSearchParams {
  const next = new URLSearchParams(only ? undefined : current);
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === undefined || value === '') next.delete(key);
    else next.set(key, value);
  }
  return next;
}
