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
