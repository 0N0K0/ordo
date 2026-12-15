import { formatDay } from '@ordo/shared';
import { prisma } from '../../db';
import type { Prisma } from '../../generated/prisma/client';
import { COMMENT_OCCURRENCE_ROWS, commentsLostOnDelete, deleteGoneComments, goneOccurrenceRowsWhere, type CommentSnapshot, type GoneComments } from '../core/comments';
import {
  assertLossConfirmed,
  daysWithRows,
  occurrenceRowMove,
  occurrenceRowsWhere,
  putRowsOn,
  remapRows,
  rowIdsOn,
  type LostOccurrences,
  type OccurrenceOwner,
  type OccurrenceRowStore,
} from '../core/occurrence-rows';
import { CHECKLIST_OCCURRENCE_ROWS, deleteGoneChecklists, startedChecklistsLost } from '../shopping/lists';
import { deleteGoneShoppingLinks, SHOPPING_LIST_OCCURRENCE_ROWS, shoppingLinksLost } from '../shopping/list-routines';
import { releaseSubjectTime, TIME_LINK_OCCURRENCE_ROWS, timeLeftEmpty } from '../tasks/time-entries';

/** The links of a routine with events as rows kept per occurrence of the routine (by its day), one per event. */
const ROUTINE_LINK_OCCURRENCE_ROWS: OccurrenceRowStore = {
  unique: true,
  find: async (owner, query, client) =>
    (await client.calendarEventRoutine.findMany({ where: occurrenceRowsWhere(owner, query, 'date') as Prisma.CalendarEventRoutineWhereInput, select: { id: true, routineId: true, eventId: true, date: true } })).map((row) => ({
      id: row.id,
      item: row.routineId,
      day: formatDay(row.date),
      key: row.eventId,
    })),
  move: (owner, ids, to, day, client) => client.calendarEventRoutine.updateMany({ where: { id: { in: [...ids] } }, data: occurrenceRowMove(owner, to, day, 'date') as Prisma.CalendarEventRoutineUncheckedUpdateManyInput }),
};

/**
 * Rows kept per occurrence of an item, each given by the domain that owns it: its comments and checklist, for an event
 * the links of its times, for a routine its links with events and with shopping lists. Read at the call (the modules
 * of the domains import one another).
 * @param {OccurrenceOwner} owner Column of the item (`eventId`, `routineId`).
 * @returns {readonly OccurrenceRowStore[]} Stores, in the order they move.
 */
const rowStores = (owner: OccurrenceOwner): readonly OccurrenceRowStore[] =>
  owner === 'eventId' ? [COMMENT_OCCURRENCE_ROWS, TIME_LINK_OCCURRENCE_ROWS, CHECKLIST_OCCURRENCE_ROWS] : [COMMENT_OCCURRENCE_ROWS, CHECKLIST_OCCURRENCE_ROWS, ROUTINE_LINK_OCCURRENCE_ROWS, SHOPPING_LIST_OCCURRENCE_ROWS];

/**
 * Moves the rows of the occurrences of an item (its comments and checklists, the links of the times of an event, the
 * links of a routine with events) when its occurrences change: to other days (a series moved), and / or to another
 * item (a series split: the following occurrences go to the new one), all together (`remapRows`). A row of which an
 * occurrence has one only (a checklist, a link with an event) stays where it is when its new day already has one that
 * does not move.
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
export function remapOccurrenceRows(
  owner: OccurrenceOwner,
  id: string,
  map: (date: string | null) => string | null | undefined,
  options: { to?: string; client?: Prisma.TransactionClient; only?: ReadonlySet<string> } = {},
): Promise<void> {
  return remapRows(rowStores(owner), owner, id, map, options);
}

/**
 * Rows of an occurrence of items (its comments and checklist, the links of a routine with events…), by id: what a
 * merge of that occurrence into another one brings there, given back to its day if the merge is undone.
 * @param {OccurrenceOwner} owner Column of the items (`eventId`, `routineId`).
 * @param {readonly string[]} ids Items (a routine and the sub-routines its occurrence moves along).
 * @param {string} day Day that identifies the occurrence.
 * @returns {Promise<string[]>} Ids of its rows, every model together.
 */
export function occurrenceRowIds(owner: OccurrenceOwner, ids: readonly string[], day: string): Promise<string[]> {
  return rowIdsOn(rowStores(owner), owner, ids, day);
}

/**
 * Puts rows of occurrences (`occurrenceRowIds`) back on a day, whichever item of the owner they belong to; those gone
 * since are passed over (`putRowsOn`).
 * @param {OccurrenceOwner} owner Column of the items (`eventId`, `routineId`).
 * @param {readonly string[]} rowIds Rows.
 * @param {string} day Day they go back to.
 * @returns {Promise<void>}
 */
export function putOccurrenceRows(owner: OccurrenceOwner, rowIds: readonly string[], day: string): Promise<void> {
  return putRowsOn(rowStores(owner), owner, rowIds, day);
}

/**
 * Links between routines and events that a deletion takes: those of the routines deleted and of their occurrences
 * deleted (by the day of the routine's occurrence), and those of the events (or their occurrences) given, each once.
 * @param {GoneComments} gone Routines and occurrences of routines deleted (those of events: `eventLinks`).
 * @param {readonly Prisma.CalendarEventRoutineWhereInput[]} [eventLinks] Links of the events or occurrences of events deleted. Optional. Default = none.
 * @returns {Promise<number>} Links.
 */
export async function routineLinksLostOnDelete(gone: Pick<GoneComments, 'routineIds' | 'routines'>, eventLinks: readonly Prisma.CalendarEventRoutineWhereInput[] = []): Promise<number> {
  const any = [...(goneOccurrenceRowsWhere(gone, 'date') as Prisma.CalendarEventRoutineWhereInput[]), ...eventLinks];
  return any.length ? prisma.calendarEventRoutine.count({ where: { OR: any } }) : 0;
}

/**
 * Links one-off events to a routine, each on its own day (a link already there stays): a task made a routine keeps its
 * one-off events as events of that day of the routine. Run inside the transaction of the conversion (`inTransaction`).
 * @param {string} routineId Routine.
 * @param {readonly { id: string, startDate: Date }[]} events One-off events, with their day.
 * @returns {Promise<void>}
 */
export async function linkEventsOnTheirDay(routineId: string, events: readonly { id: string; startDate: Date }[]): Promise<void> {
  if (events.length) await prisma.calendarEventRoutine.createMany({ data: events.map((event) => ({ eventId: event.id, routineId, date: event.startDate })), skipDuplicates: true });
}

/**
 * Deletes the rows of occurrences deleted: their comments, their checklists and, for a routine, its links with events
 * (by the day of its occurrence; those of the occurrences of an event: `goneRoutineLinks`) and with shopping lists (the
 * lists stay; counted in the confirmation: `shoppingLinksLost`). Whole items: in cascade.
 * @param {GoneComments} gone Occurrences deleted.
 * @param {Prisma.TransactionClient} [client] Client or transaction. Optional. Default = the client of the workspace.
 * @returns {Promise<CommentSnapshot[]>} Comments deleted, oldest first (for an undo).
 */
export async function deleteGoneOccurrenceRows(gone: GoneComments, client: Prisma.TransactionClient = prisma): Promise<CommentSnapshot[]> {
  const comments = await deleteGoneComments(gone, client);
  await deleteGoneChecklists({ routines: gone.routines, events: gone.events }, client);
  const links = goneOccurrenceRowsWhere({ routines: gone.routines }, 'date') as Prisma.CalendarEventRoutineWhereInput[];
  if (links.length) await client.calendarEventRoutine.deleteMany({ where: { OR: links } });
  await deleteGoneShoppingLinks({ routines: gone.routines }, client);
  return comments;
}

/**
 * What a change of the rule of an event series or of a routine takes: the occurrences it makes disappear
 * without taking their rows along (no shift) lose their comments, their checklists, for a routine its links with events
 * (those of an event: `followSeries`, counted by the caller), and, for an event, their times (those left with nothing
 * attached are deleted, billed ones kept, the others leave the occurrence: the rules of a deleted occurrence).
 * @param {OccurrenceOwner} owner Column of the item (`eventId`, `routineId`).
 * @param {string} id Item.
 * @param {(day: string) => boolean} gone Whether an occurrence (its day now) disappears with the change.
 * @returns {Promise<LostOccurrences>} Numbers, and their deletion.
 */
export async function lostOccurrences(owner: OccurrenceOwner, id: string, gone: (day: string) => boolean): Promise<LostOccurrences> {
  const days = (await daysWithRows(rowStores(owner), owner, id)).filter(gone);
  if (!days.length) return { times: 0, comments: 0, checklists: 0, links: 0, shoppingLists: 0, occurrences: [], settle: async () => {} };
  const occurrences = days.map((on) => ({ id, on }));
  const rows: GoneComments = owner === 'eventId' ? { events: occurrences } : { routines: occurrences };
  const events = owner === 'eventId' ? days.map((on) => ({ eventId: id, on })) : [];
  return {
    times: events.length ? (await timeLeftEmpty({ events })).length : 0,
    comments: await commentsLostOnDelete(rows),
    checklists: await startedChecklistsLost(rows),
    links: owner === 'routineId' ? await routineLinksLostOnDelete(rows) : 0,
    shoppingLists: owner === 'routineId' ? await shoppingLinksLost(rows) : 0,
    occurrences,
    settle: async (client = prisma) => {
      if (events.length) await releaseSubjectTime({ events }, client);
      await deleteGoneOccurrenceRows(rows, client);
    },
  };
}

/**
 * Before a change of the rule of an event series or of a routine: asks for the loss of what the occurrences it makes
 * disappear have (`lostOccurrences`, `assertLossConfirmed`: nothing changed while unconfirmed), and gives its deletion,
 * to run with the save (in its transaction, before the rows of the other occurrences move).
 * @param {OccurrenceOwner} owner Column of the item (`eventId`, `routineId`).
 * @param {string} id Item.
 * @param {(day: string) => boolean} gone Whether an occurrence (its day now) disappears with the change.
 * @param {boolean} [confirmLoss] Loss confirmed (true), to confirm (false). Optional. Default = deleted without question (internal change).
 * @param {number} [links] Links of the event with routines that go with them (`followSeries`), counted too. Optional. Default = 0.
 * @returns {Promise<LostOccurrences['settle']>} Deletion of what is lost.
 */
export async function confirmLostOccurrences(owner: OccurrenceOwner, id: string, gone: (day: string) => boolean, confirmLoss?: boolean, links = 0): Promise<LostOccurrences['settle']> {
  const lost = await lostOccurrences(owner, id, gone);
  assertLossConfirmed([{ ...lost, links: lost.links + links }], confirmLoss);
  return lost.settle;
}
