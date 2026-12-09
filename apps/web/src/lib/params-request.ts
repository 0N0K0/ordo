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
