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
 * A stored JSON value with an id replaced by another wherever it is written (a value, a part of one, a key: ids are
 * unique random strings, found only where they are that id), the id given kept once in a list (where it first is; the
 * other values of the lists as they are), a key already there kept with its own value.
 * @param {unknown} value Value, as read from a JSON column.
 * @param {string} from Id replaced.
 * @param {string} into Id given instead.
 * @returns {unknown} Value to store.
 */
export function withIdReplaced(value: unknown, from: string, into: string): unknown {
  if (typeof value === 'string') return value.split(from).join(into);
  if (Array.isArray(value)) {
    let seen = false;
    const items: unknown[] = [];
    for (const item of value) {
      const replaced = withIdReplaced(item, from, into);
      if (replaced === into) {
        if (seen) continue;
        seen = true;
      }
      items.push(replaced);
    }
    return items;
  }
  if (value !== null && typeof value === 'object') {
    const entries = new Map<string, unknown>();
    for (const [key, item] of Object.entries(value)) {
      const replaced = key.split(from).join(into);
      // The key of the id given was already there: it keeps its own value.
      if (replaced !== key && Object.hasOwn(value, replaced)) continue;
      entries.set(replaced, withIdReplaced(item, from, into));
    }
    return Object.fromEntries(entries);
  }
  return value;
}
