/** A GraphQL patch as a service reads it: null kept for the fields that may be empty, unchanged (undefined) for the others. */
export type PatchOf<I, N extends keyof I> = { [K in keyof I]?: K extends N ? I[K] : Exclude<I[K], null> };

/**
 * Changes given by a GraphQL patch input (every field optional) as a service reads them: a field omitted stays
 * undefined (unchanged); a null empties the fields that may be empty (`emptied`) and leaves the others unchanged (a
 * label, a date, an amount a whole item needs).
 * @param {I} input GraphQL input.
 * @param {readonly N[]} emptied Fields a null empties.
 * @returns {PatchOf<I, N>} Changes.
 */
export function patchOf<I extends object, N extends keyof I>(input: I, emptied: readonly N[]): PatchOf<I, N> {
  return Object.fromEntries(Object.entries(input).map(([field, value]) => [field, value === null && !emptied.includes(field as N) ? undefined : value])) as PatchOf<I, N>;
}
