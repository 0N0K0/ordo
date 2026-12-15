import { formatDay, occurrenceKey, parseDay, type RoutineOccurrenceLink } from '@ordo/shared';
import { prisma } from '../../db';
import type { Prisma } from '../../generated/prisma/client';
import { fieldError } from '../../graphql/errors';
import { activeIds } from '../core/archive';
import { lockRowsForShare } from '../core/locks';
import { goneOccurrenceRowsWhere, type GoneComments } from '../core/comments';
import { occurrenceRowMove, occurrenceRowsWhere, type OccurrenceRowStore } from '../core/occurrence-rows';
import { loadScheduleContext } from '../routines/routine-occurrences';
import { hasOccurrence, NO_OCCURRENCE } from '../routines/routines';

// Occurrences of routines a shopping list is for (« Achats de Noël » for that year's « Noël »): each by the routine and
// the day that identifies the occurrence, as the other rows kept per occurrence (its comments, its checklist, its links
// with events): they follow it when it moves and go with it when it disappears (`calendar/occurrence-rows.ts`).

/** Field of the occurrences of a shopping list, where their refusals are shown. */
const FIELD = 'routineOccurrences';

/**
 * Key of a link: its routine and its day.
 * @param {RoutineOccurrenceLink} link Link.
 * @returns {string} Key.
 */
const keyOf = (link: RoutineOccurrenceLink): string => occurrenceKey(link.routineId, link.date);

/**
 * The links of shopping lists with occurrences of routines, as rows kept per occurrence of the routine (by its day), one
 * per list: a link whose new day the list already has is deleted (the list keeps its link on that day, never a link
 * left on a day its occurrence has left).
 */
export const SHOPPING_LIST_OCCURRENCE_ROWS: OccurrenceRowStore = {
  unique: true,
  dropClash: true,
  remove: (ids, client) => client.shoppingListRoutine.deleteMany({ where: { id: { in: [...ids] } } }),
  find: async (owner, query, client) =>
    (await client.shoppingListRoutine.findMany({ where: occurrenceRowsWhere(owner, query, 'date') as Prisma.ShoppingListRoutineWhereInput, select: { id: true, routineId: true, shoppingListId: true, date: true } })).map(
      (row) => ({ id: row.id, item: row.routineId, day: formatDay(row.date), key: row.shoppingListId }),
    ),
  move: (owner, ids, to, day, client) =>
    client.shoppingListRoutine.updateMany({ where: { id: { in: [...ids] } }, data: occurrenceRowMove(owner, to, day, 'date') as Prisma.ShoppingListRoutineUncheckedUpdateManyInput }),
};

/**
 * Links of shopping lists with occurrences of routines that a deletion takes (the lists stay): those of the routines
 * deleted and of their occurrences deleted, for its confirmation.
 * @param {Pick<GoneComments, 'routineIds' | 'routines'>} gone Routines and occurrences of routines deleted.
 * @returns {Promise<number>} Links.
 */
export async function shoppingLinksLost(gone: Pick<GoneComments, 'routineIds' | 'routines'>): Promise<number> {
  const links = goneOccurrenceRowsWhere(gone, 'date') as Prisma.ShoppingListRoutineWhereInput[];
  return links.length ? prisma.shoppingListRoutine.count({ where: { OR: links } }) : 0;
}

/**
 * Deletes the links of shopping lists with the occurrences of routines deleted (the lists stay).
 * @param {Pick<GoneComments, 'routines'>} gone Occurrences of routines deleted.
 * @param {Prisma.TransactionClient} client Client or transaction.
 * @returns {Promise<void>}
 */
export async function deleteGoneShoppingLinks(gone: Pick<GoneComments, 'routines'>, client: Prisma.TransactionClient): Promise<void> {
  const links = goneOccurrenceRowsWhere(gone, 'date') as Prisma.ShoppingListRoutineWhereInput[];
  if (links.length) await client.shoppingListRoutine.deleteMany({ where: { OR: links } });
}

/** Link of a routine with a shopping list, without its day: one dropped by a merge, made again when it is undone. */
export interface MergedShoppingLink {
  routineId: string;
  shoppingListId: string;
}

/**
 * Links of shopping lists with an occurrence of routines that a merge into another day drops (`dropClash`): those whose
 * list has a link with the occurrence of that day already. Read before the merge is written (counted by its refusal).
 * @param {readonly string[]} routineIds Routines whose occurrence is merged (a routine and the sub-routines following it).
 * @param {string} from Day that identifies the occurrence merged.
 * @param {string} to Day of the occurrence it is merged into.
 * @returns {Promise<MergedShoppingLink[]>} Links dropped.
 */
export async function shoppingLinksMerged(routineIds: readonly string[], from: string, to: string): Promise<MergedShoppingLink[]> {
  const rows = await prisma.shoppingListRoutine.findMany({ where: { routineId: { in: [...routineIds] }, date: { in: [parseDay(from), parseDay(to)] } }, select: { routineId: true, shoppingListId: true, date: true } });
  const linkKey = (row: { routineId: string; shoppingListId: string }) => occurrenceKey(row.routineId, row.shoppingListId);
  const onTarget = new Set(rows.filter((row) => formatDay(row.date) === to).map(linkKey));
  return rows.filter((row) => formatDay(row.date) === from && onTarget.has(linkKey(row))).map(({ routineId, shoppingListId }) => ({ routineId, shoppingListId }));
}

/**
 * Notes the links a merge drops (`shoppingLinksMerged`) in `ShoppingListRoutineMerge`, by the day of the occurrence
 * merged, to make them again if the merge is undone.
 * @param {readonly MergedShoppingLink[]} links Links dropped.
 * @param {string} from Day that identified the occurrence merged.
 * @returns {Promise<void>}
 */
export async function noteMergedShoppingLinks(links: readonly MergedShoppingLink[], from: string): Promise<void> {
  if (links.length) await prisma.shoppingListRoutineMerge.createMany({ data: links.map((link) => ({ ...link, date: parseDay(from) })), skipDuplicates: true });
}

/**
 * Makes again, on the day of an occurrence whose merge is undone, the links of shopping lists the merge dropped (noted
 * by `noteMergedShoppingLinks`; those of lists and routines deleted since went with them), one already there kept; the
 * notes are deleted.
 * @param {readonly string[]} routineIds Routines whose occurrence the merge is undone of (a routine and its sub-routines).
 * @param {string} from Day that identified the occurrence merged.
 * @param {string} day Day it goes back to.
 * @returns {Promise<void>}
 */
export async function restoreMergedShoppingLinks(routineIds: readonly string[], from: string, day: string): Promise<void> {
  const notes = await prisma.shoppingListRoutineMerge.findMany({ where: { routineId: { in: [...routineIds] }, date: parseDay(from) }, select: { id: true, routineId: true, shoppingListId: true } });
  if (!notes.length) return;
  await prisma.shoppingListRoutine.createMany({ data: notes.map((note) => ({ routineId: note.routineId, shoppingListId: note.shoppingListId, date: parseDay(day) })), skipDuplicates: true });
  await prisma.shoppingListRoutineMerge.deleteMany({ where: { id: { in: notes.map((note) => note.id) } } });
}

/**
 * Notes of links dropped by merges, by routine and day (`pruneMergedShoppingLinks` of the routines keeps those of
 * merges still there).
 * @returns {Promise<{ id: string, routineId: string, date: string }[]>} Notes.
 */
export async function mergedShoppingLinkNotes(): Promise<{ id: string; routineId: string; date: string }[]> {
  const notes = await prisma.shoppingListRoutineMerge.findMany({ select: { id: true, routineId: true, date: true } });
  return notes.map((note) => ({ id: note.id, routineId: note.routineId, date: formatDay(note.date) }));
}

/**
 * Deletes notes of links dropped by merges (their merge no longer there).
 * @param {readonly string[]} ids Notes.
 * @returns {Promise<void>}
 */
export async function deleteMergedShoppingLinkNotes(ids: readonly string[]): Promise<void> {
  if (ids.length) await prisma.shoppingListRoutineMerge.deleteMany({ where: { id: { in: [...ids] } } });
}

/**
 * Occurrences of routines a shopping list is for, as stored.
 * @param {string} shoppingListId Shopping list.
 * @returns {Promise<RoutineOccurrenceLink[]>} Links, by routine and day.
 */
export async function shoppingListOccurrences(shoppingListId: string): Promise<RoutineOccurrenceLink[]> {
  const rows = await prisma.shoppingListRoutine.findMany({ where: { shoppingListId }, select: { routineId: true, date: true }, orderBy: [{ date: 'asc' }, { routineId: 'asc' }] });
  return rows.map((row) => ({ routineId: row.routineId, date: formatDay(row.date) }));
}

/**
 * Checks the occurrences of routines given to a shopping list: each once; a new one of a routine of the workspace
 * (« Routine introuvable. »), not archived (« Élément archivé… »), on a day that identifies one of its occurrences
 * (« Cette routine n’a pas d’occurrence ce jour-là. »), all under `routineOccurrences`. Those it has already stay
 * valid, their routine archived or their day no longer an occurrence. In the transaction of the caller, the routines
 * of the new ones locked first (`lockRowsForShare`): archived meanwhile, the archiving waits, or the check sees it.
 * @param {readonly RoutineOccurrenceLink[]} links Occurrences given.
 * @param {readonly RoutineOccurrenceLink[]} [current] Occurrences it has now. Optional. Default = none.
 * @returns {Promise<RoutineOccurrenceLink[]>} Occurrences, each once.
 */
export async function assertRoutineOccurrences(links: readonly RoutineOccurrenceLink[], current: readonly RoutineOccurrenceLink[] = []): Promise<RoutineOccurrenceLink[]> {
  const unique = [...new Map(links.map((link) => [keyOf(link), link])).values()];
  const kept = new Set(current.map(keyOf));
  const added = unique.filter((link) => !kept.has(keyOf(link)));
  if (!added.length) return unique;
  await lockRowsForShare(prisma, 'Routine', added.map((link) => link.routineId));
  const routineIds = await activeIds(prisma.routine, added.map((link) => link.routineId), 'Routine', { field: FIELD, missingField: FIELD });
  const [routines, schedules] = await Promise.all([prisma.routine.findMany({ where: { id: { in: routineIds } } }), loadScheduleContext()]);
  const byId = new Map(routines.map((routine) => [routine.id, routine]));
  for (const link of added) if (!hasOccurrence(byId.get(link.routineId)!, link.date, schedules)) throw fieldError(FIELD, NO_OCCURRENCE);
  return unique;
}

/**
 * Writes the occurrences of routines of a shopping list (checked by `assertRoutineOccurrences`): those no longer given
 * removed, the new ones added, the others left as they are.
 * @param {string} shoppingListId Shopping list.
 * @param {readonly RoutineOccurrenceLink[]} links Occurrences.
 * @returns {Promise<void>}
 */
export async function writeRoutineOccurrences(shoppingListId: string, links: readonly RoutineOccurrenceLink[]): Promise<void> {
  const wanted = new Set(links.map(keyOf));
  const rows = await prisma.shoppingListRoutine.findMany({ where: { shoppingListId }, select: { id: true, routineId: true, date: true } });
  const gone = rows.filter((row) => !wanted.has(keyOf({ routineId: row.routineId, date: formatDay(row.date) })));
  if (gone.length) await prisma.shoppingListRoutine.deleteMany({ where: { id: { in: gone.map((row) => row.id) } } });
  if (links.length) await prisma.shoppingListRoutine.createMany({ data: links.map((link) => ({ shoppingListId, routineId: link.routineId, date: parseDay(link.date) })), skipDuplicates: true });
}
