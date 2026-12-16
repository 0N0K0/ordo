import type { Prisma } from '../../generated/prisma/client';

/**
 * A value checked by its schema, as Prisma stores it in a JSON column: the one cast of the JSON writes.
 * @param {unknown} value Value (already parsed: plain objects, arrays, strings, numbers, booleans, null inside).
 * @returns {Prisma.InputJsonValue} Value to store.
 */
export function toJson(value: unknown): Prisma.InputJsonValue {
  // eslint-disable-next-line no-restricted-syntax -- toJson itself.
  return value as Prisma.InputJsonValue;
}

/**
 * A stored JSON value with ids replaced by others wherever they are written (a value, a part of one, a key: ids are
 * unique random strings, found only where they are that id), each id given kept once in a list (where it first is,
 * a duplicate already there before dropped too; the other values of the lists as they are), a key already there kept
 * with its own value.
 * @param {unknown} value Value, as read from a JSON column.
 * @param {ReadonlyMap<string, string>} ids Id given instead of each id replaced.
 * @returns {unknown} Value to store.
 */
export function withIdsReplaced(value: unknown, ids: ReadonlyMap<string, string>): unknown {
  const given = new Set(ids.values());
  /**
   * A text with every id replaced.
   * @param {string} text Text.
   * @returns {string} Text.
   */
  const replaced = (text: string): string => [...ids].reduce((current, [from, into]) => current.split(from).join(into), text);
  if (typeof value === 'string') return replaced(value);
  if (Array.isArray(value)) {
    const seen = new Set<unknown>();
    const items: unknown[] = [];
    for (const item of value) {
      const written = withIdsReplaced(item, ids);
      if (typeof written === 'string' && given.has(written)) {
        if (seen.has(written)) continue;
        seen.add(written);
      }
      items.push(written);
    }
    return items;
  }
  if (value !== null && typeof value === 'object') {
    const entries = new Map<string, unknown>();
    for (const [key, item] of Object.entries(value)) {
      const written = replaced(key);
      // The key of an id given was already there: it keeps its own value.
      if (written !== key && Object.hasOwn(value, written)) continue;
      entries.set(written, withIdsReplaced(item, ids));
    }
    return Object.fromEntries(entries);
  }
  return value;
}

/**
 * What a reference written in a stored JSON value becomes: the text given instead, null to drop it, undefined to keep
 * it as it is.
 * @param {string} text Text of the JSON (a value of a list or of a field, or a key).
 * @param {string | undefined} field Field of the filter condition it is in (`field` of the nearest object having one).
 * @returns {string | null | undefined} Text given instead, null to drop it, undefined to keep it.
 */
export type ReferenceRewrite = (text: string, field: string | undefined) => string | null | undefined;

/**
 * A stored JSON value with its references rewritten wherever they are written as a whole text (a value of a list, of
 * a field, or a key): a text dropped leaves its list, or its field is left out (its default then applies); a text
 * given instead is kept once in its list; a key given instead that is already there keeps its own value. Numbers,
 * booleans and the texts the rewrite keeps stay as they are.
 * @param {unknown} value Value, as read from a JSON column.
 * @param {ReferenceRewrite} rewrite What each text becomes.
 * @param {string} [field] Field of the filter condition the value is in. Optional. Default = none.
 * @returns {unknown} Value to store.
 */
export function withReferencesRewritten(value: unknown, rewrite: ReferenceRewrite, field?: string): unknown {
  if (Array.isArray(value)) {
    const items: unknown[] = [];
    for (const item of value) {
      if (typeof item !== 'string') {
        items.push(withReferencesRewritten(item, rewrite, field));
        continue;
      }
      const written = rewrite(item, field);
      if (written === null) continue;
      if (written === undefined) items.push(item);
      else if (!items.includes(written) && !value.includes(written)) items.push(written);
    }
    return items;
  }
  if (value !== null && typeof value === 'object') {
    const own = value as Record<string, unknown>;
    const inside = typeof own.field === 'string' ? own.field : field;
    const entries = new Map<string, unknown>();
    for (const [key, item] of Object.entries(own)) {
      const writtenKey = rewrite(key, undefined);
      if (writtenKey === null) continue;
      const name = writtenKey ?? key;
      if (name !== key && Object.hasOwn(own, name)) continue;
      if (typeof item === 'string') {
        const written = rewrite(item, inside);
        if (written !== null) entries.set(name, written ?? item);
      } else entries.set(name, withReferencesRewritten(item, rewrite, inside));
    }
    return Object.fromEntries(entries);
  }
  return value;
}

/**
 * Rewrite dropping the references to rows deleted: a text that is one of their ids, or a key of one of them mixing
 * kinds (« <tag>:<id> », `taggedKey`: « r:<id> », « birthday:relation:<id> »). Ids are unique random strings (cuid):
 * a text typed by someone (a searched word, a filter on a text) is never exactly one of them.
 * @param {Iterable<string>} ids Rows deleted.
 * @returns {ReferenceRewrite} Rewrite.
 */
export function referencesDropped(ids: Iterable<string>): ReferenceRewrite {
  const gone = new Set(ids);
  return (text) => {
    const at = text.lastIndexOf(':');
    return gone.has(text) || (at > 0 && gone.has(text.slice(at + 1))) ? null : undefined;
  };
}
