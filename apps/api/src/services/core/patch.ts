import type { z } from 'zod';
import { parseInput } from '../../graphql/errors';

/**
 * Whether a patch gives one of some fields (a field left undefined stays as stored): what a save checks and writes
 * again only when the patch touches it (a list of links reloaded, a project tree checked, a relation set again).
 * @param {object} changes Patch: the fields given, the others undefined.
 * @param {readonly string[]} fields Fields.
 * @returns {boolean} One of them given.
 */
export function patchGives<C extends object>(changes: C, fields: readonly (keyof C & string)[]): boolean {
  return fields.some((field) => changes[field] !== undefined);
}

/** A patch of an item once checked (`checkedPatch`). */
export interface CheckedPatch<V> {
  /** The item as it is once patched: its stored values with the fields given, checked as a whole. */
  values: V;
  /** The checked values of the fields given only: what the save writes, the others left as stored. */
  given: Partial<V>;
}

/**
 * Patch of an item saved field by field: its stored values with the fields given (a field left undefined stays as
 * stored; null empties it), checked by the schema of the whole item (`parseInput`: a rule across fields counts, so one
 * field saved alone goes through the same checks as the whole item, and its error goes under it); the save writes
 * only `given`.
 * @param {S} schema Schema of the item.
 * @param {z.input<S>} stored Item as stored, in the shape of the schema.
 * @param {Partial<z.input<S>>} changes Fields given.
 * @returns {CheckedPatch<z.output<S>>} Item patched and the values of the fields given.
 */
export function checkedPatch<S extends z.ZodType<Record<string, unknown>, Record<string, unknown>>>(schema: S, stored: z.input<S>, changes: Partial<z.input<S>>): CheckedPatch<z.output<S>> {
  const given = Object.keys(changes).filter((field) => changes[field] !== undefined);
  const values = parseInput(schema, { ...stored, ...Object.fromEntries(given.map((field) => [field, changes[field]])) });
  return { values, given: Object.fromEntries(given.map((field) => [field, values[field]])) as Partial<z.output<S>> };
}

/**
 * Columns of the data of an item saved from a patch: those of the fields the patch gives only, the others left as
 * stored (a field of the data that is no field of the patch, computed from others, is left out too). Fields written
 * together (`together`: a value and its type) are all written when one of them is given.
 * @param {D} data Data of the whole item, its fields checked and converted (`checkedPatch`'s `values` made columns).
 * @param {object} changes Patch: the fields given, the others undefined.
 * @param {readonly (readonly string[])[]} [together] Groups of fields written together. Optional. Default = none.
 * @returns {Partial<D>} Columns to write.
 */
export function givenColumns<D extends object>(data: D, changes: object, together: readonly (readonly string[])[] = []): Partial<D> {
  const given = (field: string) => (changes as Record<string, unknown>)[field] !== undefined;
  const written = (field: string) => given(field) || together.some((group) => group.includes(field) && group.some(given));
  return Object.fromEntries(Object.entries(data).filter(([field]) => written(field))) as Partial<D>;
}
