import type { schemaResolver } from '@mantine/form';

/** Standard schema (zod) of the values of a form. */
export type FormSchema = Parameters<typeof schemaResolver>[0];

/**
 * Errors under a field of a form, by path inside it (`address.city` → `city`): for an editor of a whole object or list
 * (an address, phones).
 * @param {Record<string, unknown>} errors Errors of the form.
 * @param {string} field Field.
 * @returns {Record<string, string>} Errors of the field.
 */
export function nestedErrors(errors: Record<string, unknown>, field: string): Record<string, string> {
  const prefix = `${field}.`;
  return Object.fromEntries(
    Object.entries(errors)
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, message]) => [key.slice(prefix.length), String(message)]),
  );
}


/**
 * Same value, compared as JSON (lists, objects); a file chosen by itself (two files have the same JSON).
 * @param {unknown} a Value.
 * @param {unknown} b Value.
 * @returns {boolean} Whether they are the same.
 */
export const sameValue = (a: unknown, b: unknown): boolean => a === b || (!(a instanceof Blob) && !(b instanceof Blob) && JSON.stringify(a ?? null) === JSON.stringify(b ?? null));

/**
 * Field of a path of the form: its first segment (`links.0.url` → `links`).
 * @param {string} path Path.
 * @returns {string} Field.
 */
export const fieldOf = (path: string): string => path.split('.')[0];

/**
 * Whether one of these fields, or one of their parts (« links.0.url »), is in error: a folded group of them unfolds.
 * @param {Record<string, unknown>} errors Errors of the form, by path.
 * @param {readonly string[]} fields Fields.
 * @returns {boolean} In error.
 */
export const hasFieldError = (errors: Record<string, unknown>, fields: readonly string[]): boolean => Object.entries(errors).some(([path, error]) => Boolean(error) && fields.includes(fieldOf(path)));
