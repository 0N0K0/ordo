import { GraphQLError } from 'graphql';
import { formatOptionalDay, parseOptionalDay, placedWithoutClash, sumOf } from '@ordo/shared';
import { prisma } from '../../db';
import type { Prisma } from '../../generated/prisma/client';
import { clientError } from '../../graphql/errors';
import type { GoneCommentOccurrences } from './comments';

/** Column naming the item of rows kept per occurrence: an event or a routine. */
export type OccurrenceOwner = 'eventId' | 'routineId';

/** Rows of items kept per occurrence that a store reads: of items, or by id; on one day; dated only (one-off rows left out). */
export interface OccurrenceRowsQuery {
  /** Items the rows belong to. */
  items?: readonly string[];
  /** Rows, by id. */
  ids?: readonly string[];
  /** Day of the occurrence. */
  day?: string;
  /** Rows of an occurrence with a day only (the single occurrence of a one-off event left out). */
  dated?: boolean;
}

/** A row kept per occurrence, as the domain that owns it reads it. */
export interface OccurrenceRow {
  id: string;
  /** Item it belongs to (the column of the owner), null when it belongs to another kind of item. */
  item: string | null;
  /** Day of its occurrence; null: the single occurrence of a one-off event. */
  day: string | null;
  /** With `unique`: what else tells apart two rows of one occurrence (the time of a link, the event of a link). */
  key?: string;
}

/** What every store of rows kept per occurrence does: read and move its rows. */
interface OccurrenceRowStoreBase {
  /** One row per occurrence (and per `key`): a row whose new day is taken stays. Optional. Default = several rows per occurrence. */
  unique?: boolean;
  /** Rows of the owner asked. */
  find(owner: OccurrenceOwner, query: OccurrenceRowsQuery, client: Prisma.TransactionClient): Promise<OccurrenceRow[]>;
  /** Moves rows to an item (owner column) and a day. */
  move(owner: OccurrenceOwner, ids: readonly string[], to: string, day: string | null, client: Prisma.TransactionClient): PromiseLike<unknown>;
}

/**
 * The rows of one kind kept per occurrence of an event or a routine, given by the domain that owns them: it reads,
 * moves and deletes them itself; the engine below only decides which go where. With `dropClash`, a row whose new day
 * is taken is deleted instead of staying (a link of a time already on that occurrence: the same link twice), by its
 * `remove`, then required.
 */
export type OccurrenceRowStore = OccurrenceRowStoreBase &
  ({ dropClash?: false; remove?: never } | { dropClash: true; remove(ids: readonly string[], client: Prisma.TransactionClient): PromiseLike<unknown> });

/**
 * Prisma filter of rows kept per occurrence (for the stores of the domains): of the items or the ids asked, on a day.
 * @param {OccurrenceOwner} owner Column of the item.
 * @param {OccurrenceRowsQuery} query Rows asked.
 * @param {'occurrenceDate' | 'date'} [column] Column of the day. Optional. Default = `occurrenceDate`.
 * @returns {Record<string, unknown>} Filter.
 */
export function occurrenceRowsWhere(owner: OccurrenceOwner, { items, ids, day, dated }: OccurrenceRowsQuery, column: 'occurrenceDate' | 'date' = 'occurrenceDate'): Record<string, unknown> {
  return {
    ...(items && { [owner]: items.length === 1 ? items[0] : { in: [...items] } }),
    ...(ids && { id: { in: [...ids] } }),
    ...(day !== undefined && { [column]: parseOptionalDay(day) }),
    ...(dated && column === 'occurrenceDate' && { occurrenceDate: { not: null } }),
  };
}

/** Columns read of rows kept per occurrence of an event or a routine (a comment, a checklist). */
export const OWNED_ROW_SELECT = { id: true, routineId: true, eventId: true, occurrenceDate: true } as const;

/**
 * A row kept per occurrence of an event or a routine read with `OWNED_ROW_SELECT`, as the engine reads it.
 * @param {OccurrenceOwner} owner Column of the item.
 * @param {{ id: string, routineId: string | null, eventId: string | null, occurrenceDate: Date | null }} row Row.
 * @returns {OccurrenceRow} Row.
 */
export const ownedRow = (owner: OccurrenceOwner, row: { id: string; routineId: string | null; eventId: string | null; occurrenceDate: Date | null }): OccurrenceRow => ({
  id: row.id,
  item: row[owner],
  day: formatOptionalDay(row.occurrenceDate),
});

/**
 * Prisma data of rows moved to an item and a day (for the stores of the domains).
 * @param {OccurrenceOwner} owner Column of the item.
 * @param {string} to Item.
 * @param {string | null} day Day (null: the single occurrence of a one-off event).
 * @param {'occurrenceDate' | 'date'} [column] Column of the day. Optional. Default = `occurrenceDate`.
 * @returns {Record<string, unknown>} Data.
 */
export const occurrenceRowMove = (owner: OccurrenceOwner, to: string, day: string | null, column: 'occurrenceDate' | 'date' = 'occurrenceDate'): Record<string, unknown> => ({
  [owner]: to,
  [column]: parseOptionalDay(day),
});

/**
 * Key of a row on a day, for the rows of which an occurrence has one only: the day and what else tells them apart.
 * @param {OccurrenceRow} row Row.
 * @param {string | null} day Day.
 * @returns {string} Key.
 */
const keyOn = (row: OccurrenceRow, day: string | null): string => [day, ...(row.key === undefined ? [] : [row.key])].join('|');

/**
 * Moves the rows of the occurrences of an item, store by store, when its occurrences change: to other days (a series
 * moved), and / or to another item (a series split: the following occurrences go to the new one). The same for every
 * kind of rows, so that they follow their occurrence together. A row of which an occurrence has one only stays where
 * it is when its new day already has one that does not move.
 * @param {readonly OccurrenceRowStore[]} stores Rows of the owner, given by their domains.
 * @param {OccurrenceOwner} owner Column of the item (`eventId`, `routineId`).
 * @param {string} id Item.
 * @param {(date: string | null) => string | null | undefined} map New day of an occurrence (null: the single occurrence of
 * a one-off event; undefined: the row stays as it is).
 * @param {object} [options] Options. Optional.
 * @param {string} [options.to] Item the rows mapped go to. Optional. Default = the same item.
 * @param {Prisma.TransactionClient} [options.client] Client or transaction. Optional. Default = the client of the workspace.
 * @param {ReadonlySet<string>} [options.only] Rows that may move (by id), the others staying as they are. Optional. Default = every row.
 * @returns {Promise<void>}
 */
export async function remapRows(
  stores: readonly OccurrenceRowStore[],
  owner: OccurrenceOwner,
  id: string,
  map: (date: string | null) => string | null | undefined,
  { to = id, client = prisma, only }: { to?: string; client?: Prisma.TransactionClient; only?: ReadonlySet<string> } = {},
): Promise<void> {
  for (const store of stores) {
    const { unique = false } = store;
    const rows = await store.find(owner, { items: [id] }, client);
    const moving = rows.flatMap((row) => {
      if (only && !only.has(row.id)) return [];
      const after = map(row.day);
      return after === undefined || (after === row.day && to === id) ? [] : [{ row, before: row.day, after }];
    });
    // One row per occurrence: those of the target item that stay hold their day.
    const movingIds = new Set(moving.map((item) => item.row.id));
    const held = new Set(unique && to === id ? rows.filter((row) => !movingIds.has(row.id)).map((row) => keyOn(row, row.day)) : []);
    if (unique && to !== id) {
      for (const row of await store.find(owner, { items: [to] }, client)) held.add(keyOn(row, row.day));
    }
    // Moved later first when they go forward (earlier first otherwise): a row leaves a day before another takes it.
    const forward = moving.some((item) => item.before !== null && item.after !== null && item.after > item.before);
    const ordered = unique ? [...moving].sort((a, b) => ((a.after ?? '') < (b.after ?? '') ? 1 : -1) * (forward ? 1 : -1)) : moving;
    const groups = new Map<string | null, string[]>();
    // One row per occurrence: one whose new day is held stays where it is.
    const placed = unique ? placedWithoutClash(ordered.map(({ row, before, after }) => ({ before: keyOn(row, before), after: keyOn(row, after) })), held) : [];
    for (const [index, { row, after }] of ordered.entries()) {
      if (unique) {
        if (placed[index]) await store.move(owner, [row.id], to, after, client);
        else if (store.dropClash) await store.remove([row.id], client);
        continue;
      }
      groups.set(after, [...(groups.get(after) ?? []), row.id]);
    }
    for (const [date, ids] of groups) await store.move(owner, ids, to, date, client);
  }
}

/**
 * Rows of an occurrence of items, by id, every store together: what a merge of that occurrence into another one
 * brings there, given back to its day if the merge is undone.
 * @param {readonly OccurrenceRowStore[]} stores Rows of the owner, given by their domains.
 * @param {OccurrenceOwner} owner Column of the items (`eventId`, `routineId`).
 * @param {readonly string[]} ids Items (a routine and the sub-routines its occurrence moves along).
 * @param {string} day Day that identifies the occurrence.
 * @returns {Promise<string[]>} Ids of its rows.
 */
export async function rowIdsOn(stores: readonly OccurrenceRowStore[], owner: OccurrenceOwner, ids: readonly string[], day: string): Promise<string[]> {
  const found: string[] = [];
  for (const store of stores) found.push(...(await store.find(owner, { items: ids, day }, prisma)).map((row) => row.id));
  return found;
}

/**
 * Puts rows of occurrences (`rowIdsOn`) back on a day, whichever item of the owner they belong to; those gone since are
 * passed over. As when rows follow their occurrence (`remapRows`), a row of which an occurrence has one only stays
 * where it is when that day of its item already has one.
 * @param {readonly OccurrenceRowStore[]} stores Rows of the owner, given by their domains.
 * @param {OccurrenceOwner} owner Column of the items (`eventId`, `routineId`).
 * @param {readonly string[]} rowIds Rows.
 * @param {string} day Day they go back to.
 * @returns {Promise<void>}
 */
export async function putRowsOn(stores: readonly OccurrenceRowStore[], owner: OccurrenceOwner, rowIds: readonly string[], day: string): Promise<void> {
  if (!rowIds.length) return;
  const only = new Set(rowIds);
  // The items they belong to (a routine and its sub-routines), each moved as its rows follow an occurrence.
  const items = new Set<string>();
  for (const store of stores) {
    for (const row of await store.find(owner, { ids: rowIds }, prisma)) if (row.item !== null) items.add(row.item);
  }
  for (const id of items) await remapRows(stores, owner, id, () => day, { only });
}

/**
 * Days of the occurrences of an item that have rows, one-off occurrence (no day) aside.
 * @param {readonly OccurrenceRowStore[]} stores Rows of the owner, given by their domains.
 * @param {OccurrenceOwner} owner Column of the item (`eventId`, `routineId`).
 * @param {string} id Item.
 * @returns {Promise<string[]>} Days, in order.
 */
export async function daysWithRows(stores: readonly OccurrenceRowStore[], owner: OccurrenceOwner, id: string): Promise<string[]> {
  const days = new Set<string>();
  for (const store of stores) {
    for (const row of await store.find(owner, { items: [id], dated: true }, prisma)) if (row.day) days.add(row.day);
  }
  return [...days].sort();
}

/** What a change does once it is saved (the comments, checklists and links of the occurrences it made disappear deleted). */
export type AfterSave = () => Promise<void>;

/** Nothing to do once saved. */
export const NOTHING_AFTER: AfterSave = async () => {};

/** What a change, or a deletion, takes from the occurrences, as its confirmation counts it. */
export interface OccurrenceLoss {
  /** Times deleted with them (without project, not billed, left with nothing attached). */
  times: number;
  /** Comments deleted with them. */
  comments: number;
  /** Checklists started (one item ticked) deleted with them; those not started go too, uncounted. */
  checklists: number;
  /** Links between routines and events deleted with them. */
  links: number;
  /** Links of shopping lists with them deleted (the lists stay). */
  shoppingLists: number;
}

/** What a change of rule takes from the occurrences it makes disappear, and how to delete it. */
export interface LostOccurrences extends OccurrenceLoss {
  /** Occurrences that go (one per day with rows), to count them with others without counting one twice. */
  occurrences: GoneCommentOccurrences[];
  /** Deletes their comments, times, checklists and links (the other times leave the occurrences), in the transaction given if any. */
  settle: (client?: Prisma.TransactionClient) => Promise<void>;
}

/**
 * Refuses a change that loses comments, times, started checklists, links between routines and events or links of
 * shopping lists without confirmation: CONFIRMATION_REQUIRED, extension `lost` (`{ times, comments, checklists, links,
 * shoppingLists }`, summed); times only
 * kept elsewhere just leave, and checklists not started go, unasked.
 * @param {readonly OccurrenceLoss[]} losses What the change takes, item by item.
 * @param {boolean} [confirmLoss] Loss confirmed (true), to confirm (false). Optional. Default = no question (internal change).
 * @returns {void}
 */
export function assertLossConfirmed(losses: readonly OccurrenceLoss[], confirmLoss?: boolean): void {
  const lost: OccurrenceLoss = {
    times: sumOf(losses, (item) => item.times),
    comments: sumOf(losses, (item) => item.comments),
    checklists: sumOf(losses, (item) => item.checklists),
    links: sumOf(losses, (item) => item.links),
    shoppingLists: sumOf(losses, (item) => item.shoppingLists),
  };
  if (confirmLoss === false && (lost.times || lost.comments || lost.checklists || lost.links || lost.shoppingLists)) {
    throw clientError(
      'CONFIRMATION_REQUIRED',
      'Ce changement fait disparaître des occurrences qui ont des commentaires, des temps, des listes à cocher commencées, des liens entre routines et évènements ou des listes d’achats rattachées : confirmez pour continuer.',
      { lost },
    );
  }
}

/**
 * What a change refused for its losses (`assertLossConfirmed`: CONFIRMATION_REQUIRED) would take, to add it up with
 * other losses of the same save; null for any other error.
 * @param {unknown} error Error.
 * @returns {OccurrenceLoss | null} Its losses.
 */
export function refusedLoss(error: unknown): OccurrenceLoss | null {
  if (!(error instanceof GraphQLError) || error.extensions.code !== 'CONFIRMATION_REQUIRED') return null;
  const lost = error.extensions.lost as Partial<OccurrenceLoss> | undefined;
  return lost ? { times: lost.times ?? 0, comments: lost.comments ?? 0, checklists: lost.checklists ?? 0, links: lost.links ?? 0, shoppingLists: lost.shoppingLists ?? 0 } : null;
}
