import type { QueryClient } from '@tanstack/react-query';
import { cachedItem, type HeldData } from '../../../api/mutation';
import { treasuryKey } from '../../../api/query-keys';
import { patchedById } from '../../../lib/sets';
import { taggedKey } from '../../../lib/tagged-key';

/**
 * Queries holding whole entries, as lists: those of a period, the forecasts (the search holds a few fields of them
 * only, never read as an entry).
 */
const WHOLE_ENTRY_LISTS = [
  [...treasuryKey, 'entries'],
  [...treasuryKey, 'forecasts'],
];

/**
 * Whether data of the cache is a whole entry (with its pointing), not a few fields of it.
 * @param {unknown} item Data.
 * @returns {boolean} A whole entry.
 */
const isWhole = (item: unknown): boolean => typeof item === 'object' && item !== null && 'pointed' in item && 'lines' in item;

/**
 * An entry as the cache holds it now, whole: in the lists of a period or the forecasts, else the entry opened alone;
 * never the few fields of a search.
 * @param {QueryClient} queryClient Query client.
 * @param {string} id Entry.
 * @returns {E | undefined} Entry, none when not loaded whole.
 */
export function cachedEntry<E extends { id: string }>(queryClient: QueryClient, id: string): E | undefined {
  for (const queryKey of WHOLE_ENTRY_LISTS) {
    const found = cachedItem(queryClient, queryKey, id, (data: unknown) => (Array.isArray(data) ? (data as E[]) : undefined));
    if (isWhole(found)) return found;
  }
  const alone = queryClient.getQueryData<E | null>([...treasuryKey, 'entry', id]);
  return isWhole(alone) ? (alone ?? undefined) : undefined;
}

/**
 * An entry as some data held before a change gave it (`useInvalidatingMutation`'s `rollback`): in a list, or alone.
 * @param {HeldData} held Data of the queries, by key.
 * @param {string} id Entry.
 * @returns {E | undefined} Entry, none when not held whole.
 */
export function heldEntry<E extends { id: string }>(held: HeldData, id: string): E | undefined {
  for (const [, data] of held) {
    const found = Array.isArray(data) ? (data as E[]).find((item) => item.id === id) : (data as E | null);
    if (found?.id === id && isWhole(found)) return found;
  }
  return undefined;
}

/** Fields of a line of the cache a change of the line shows at once (its documents and links shown once saved). */
const SHOWN_LINE_FIELDS = new Set(['label', 'mode', 'value', 'memberId', 'relationId', 'loan', 'date', 'categoryIds', 'contextId', 'projectId', 'counterpartyId', 'url']);

/**
 * An entry with fields of one of its lines changed (those a line of the cache shows: `SHOWN_LINE_FIELDS`).
 * @param {E} entry Entry.
 * @param {string} lineId Line.
 * @param {Record<string, unknown>} fields Fields given.
 * @returns {E} Entry.
 */
export function withLineFields<E extends { lines: readonly { id: string }[] }>(entry: E, lineId: string, fields: Record<string, unknown>): E {
  const shown = Object.fromEntries(Object.entries(fields).filter(([field, value]) => SHOWN_LINE_FIELDS.has(field) && value !== undefined));
  return { ...entry, lines: patchedById(entry.lines, lineId, (line) => ({ ...line, ...shown })) };
}

/**
 * An entry with one of its lines put back, as some data held before gave it, at its place among the lines it has.
 * @param {E} entry Entry as shown.
 * @param {E} held Entry as held before.
 * @param {string} lineId Line.
 * @returns {E} Entry.
 */
export function withLineBack<E extends { lines: readonly { id: string }[] }>(entry: E, held: E, lineId: string): E {
  const index = held.lines.findIndex((line) => line.id === lineId);
  if (index < 0 || entry.lines.some((line) => line.id === lineId)) return entry;
  const after = new Set(held.lines.slice(index + 1).map((line) => line.id));
  const at = entry.lines.findIndex((line) => after.has(line.id));
  const lines = [...entry.lines];
  lines.splice(at < 0 ? lines.length : at, 0, held.lines[index]);
  return { ...entry, lines };
}

/**
 * Queue of the saves of an entry (`useInvalidatingMutation`'s `queue`): its lines (`useEntryLineMutations`) and the
 * entry itself (`updateEntry`: its form, its cells, its split as a whole) saved one after the other, never overwriting
 * each other.
 * @param {string} entryId Entry.
 * @returns {{ id: string }} Queue.
 */
export const entryQueue = (entryId: string): { id: string } => ({ id: taggedKey('treasury-entry', entryId) });
