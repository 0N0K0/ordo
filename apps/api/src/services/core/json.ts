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
 * given instead is kept once in its list, where it first is (a copy of it already there before leaves too, the other
 * values of the list as they are); a key given instead that is already there keeps its own value. Numbers, booleans
 * and the texts the rewrite keeps stay as they are.
 * @param {unknown} value Value, as read from a JSON column.
 * @param {ReferenceRewrite} rewrite What each text becomes.
 * @param {string} [field] Field of the filter condition the value is in. Optional. Default = none.
 * @returns {unknown} Value to store.
 */
export function withReferencesRewritten(value: unknown, rewrite: ReferenceRewrite, field?: string): unknown {
  // A text alone (a JSON column holding a text): rewritten, kept when dropped (it has no list nor field to leave).
  if (typeof value === 'string') return rewrite(value, field) ?? value;
  if (Array.isArray(value)) {
    const given = new Set<string>();
    const items: unknown[] = [];
    for (const item of value) {
      if (typeof item !== 'string') {
        items.push(withReferencesRewritten(item, rewrite, field));
        continue;
      }
      const written = rewrite(item, field);
      if (written === null) continue;
      if (written !== undefined && written !== item) given.add(written);
      items.push(written ?? item);
    }
    const seen = new Set<string>();
    return items.filter((item) => {
      if (typeof item !== 'string' || !given.has(item)) return true;
      if (seen.has(item)) return false;
      seen.add(item);
      return true;
    });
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

/**
 * Rewrite replacing ids by others wherever they are written in a text (the whole text, or a part of it: a key mixing
 * kinds, « c:<id> »…). Ids are unique random strings (cuid): a text holds one only where it is that id.
 * @param {ReadonlyMap<string, string>} ids Id given instead of each id replaced.
 * @returns {ReferenceRewrite} Rewrite.
 */
export function idsReplaced(ids: ReadonlyMap<string, string>): ReferenceRewrite {
  return (text) => {
    const written = [...ids].reduce((current, [from, into]) => current.split(from).join(into), text);
    return written === text ? undefined : written;
  };
}

/**
 * Whether a stored JSON value holds one of some ids, read once: in a text (a value or a key), an id is a word of it
 * (« c:<id> », « birthday:relation:<id> »…: ids are unique random strings of letters and digits, cuid, found only
 * where they are that id).
 * @param {unknown} value Value, as read from a JSON column.
 * @param {ReadonlySet<string>} ids Ids looked for.
 * @returns {boolean} Whether one of them is there.
 */
export function holdsAnyId(value: unknown, ids: ReadonlySet<string>): boolean {
  /**
   * Whether a text holds one of the ids.
   * @param {string} text Text.
   * @returns {boolean} Whether one of them is there.
   */
  const inText = (text: string): boolean => ids.has(text) || text.split(/[^A-Za-z0-9]+/).some((word) => ids.has(word));
  if (typeof value === 'string') return inText(value);
  if (Array.isArray(value)) return value.some((item) => holdsAnyId(item, ids));
  if (value !== null && typeof value === 'object') return Object.entries(value).some(([key, item]) => inText(key) || holdsAnyId(item, ids));
  return false;
}
