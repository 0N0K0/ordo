import { GraphQLError } from 'graphql';
import { formatOptionalDay, parseOptionalDay, placedWithoutClash, sumOf } from '@ordo/shared';
import { prisma } from '../../db';
import type { Prisma } from '../../generated/prisma/client';
import { clientError } from '../../graphql/errors';
import { releaseSubjectTime, timeLeftEmpty } from '../tasks/time-entries';
import { commentsLostOnDelete, deleteGoneComments, goneOccurrenceRowsWhere, type CommentSnapshot, type GoneCommentOccurrences, type GoneComments } from './comments';
import { modelDelegate } from './delegate';

/**
 * A model of rows kept per occurrence: its column of the day, and, when one occurrence has one row at most, the
 * other columns of that uniqueness (besides the item and the day).
 */
interface OccurrenceRowModel {
  model: 'comment' | 'timeEntryEvent' | 'checklist' | 'calendarEventRoutine';
  /** Column of the day. Optional. Default = `occurrenceDate`. */
  day?: 'occurrenceDate' | 'date';
  /** One row per occurrence (and per value of these columns): a row whose new day is taken stays. Optional. Default = several rows per occurrence. */
  unique?: readonly ('eventId' | 'timeEntryId')[];
  /**
   * A row whose new day is taken is deleted instead of staying (a link of a time already on that occurrence: the
   * same link twice). Optional. Default = it stays.
   */
  dropClash?: boolean;
}

/**
 * Rows kept per occurrence of an item: its comments and checklist, for an event the links of its times, for a routine
 * its links with events.
 */
const OCCURRENCE_ROWS: Record<'eventId' | 'routineId', readonly OccurrenceRowModel[]> = {
  eventId: [{ model: 'comment' }, { model: 'timeEntryEvent', unique: ['timeEntryId'], dropClash: true }, { model: 'checklist', unique: [] }],
  routineId: [{ model: 'comment' }, { model: 'checklist', unique: [] }, { model: 'calendarEventRoutine', day: 'date', unique: ['eventId'] }],
};

/** Column naming the item of rows kept per occurrence. */
export type OccurrenceOwner = keyof typeof OCCURRENCE_ROWS;

/** Delegate of a model of rows kept per occurrence (`prisma.comment`, `prisma.timeEntryEvent`…). */
interface OccurrenceRowDelegate {
  findMany(args: { where: Record<string, unknown>; select: Record<string, true> }): PromiseLike<Record<string, unknown>[]>;
  updateMany(args: { where: { id: { in: string[] } }; data: Record<string, unknown> }): PromiseLike<unknown>;
  deleteMany(args: { where: { id: { in: string[] } } }): PromiseLike<unknown>;
}

/**
 * Moves the rows of the occurrences of an item (its comments and checklists, the links of the times of an event, the
 * links of a routine with events) when its occurrences change: to other days (a series moved), and / or to another
 * item (a series split: the following occurrences go to the new one). The same for every model of rows, so that they
 * follow their occurrence together. A row of which an occurrence has one only (a checklist, a link with an event)
 * stays where it is when its new day already has one that does not move.
 * @param {OccurrenceOwner} owner Column of the item (`eventId`, `routineId`).
 * @param {string} id Item.
 * @param {(date: string | null) => string | null | undefined} map New day of an occurrence (null: the single occurrence of
 * a one-off event; undefined: the row stays as it is).
 * @param {object} [options] Options. Optional.
 * @param {string} [options.to] Item the rows mapped go to. Optional. Default = the same item.
 * @param {object} [options.client] Client or transaction. Optional. Default = the client of the workspace.
 * @param {ReadonlySet<string>} [options.only] Rows that may move (by id), the others staying as they are. Optional. Default = every row.
 * @returns {Promise<void>}
 */
export async function remapOccurrenceRows(
  owner: OccurrenceOwner,
  id: string,
  map: (date: string | null) => string | null | undefined,
  { to = id, client = prisma, only }: { to?: string; client?: object; only?: ReadonlySet<string> } = {},
): Promise<void> {
  for (const { model, day = 'occurrenceDate', unique, dropClash = false } of OCCURRENCE_ROWS[owner]) {
    const delegate = modelDelegate<OccurrenceRowDelegate>(model, client);
    const columns = unique ?? [];
    const rows = await delegate.findMany({ where: { [owner]: id }, select: { id: true, [day]: true, ...Object.fromEntries(columns.map((column) => [column, true])) } });
    const keyOf = (row: Record<string, unknown>, date: string | null) => [date, ...columns.map((column) => String(row[column]))].join('|');
    const moving = rows.flatMap((row) => {
      if (only && !only.has(row.id as string)) return [];
      const before = formatOptionalDay(row[day] as Date | null);
      const after = map(before);
      return after === undefined || (after === before && to === id) ? [] : [{ row, before, after }];
    });
    // One row per occurrence: those of the target item that stay hold their day.
    const movingIds = new Set(moving.map((item) => item.row.id as string));
    const held = new Set(unique && to === id ? rows.filter((row) => !movingIds.has(row.id as string)).map((row) => keyOf(row, formatOptionalDay(row[day] as Date | null))) : []);
    if (unique && to !== id) {
      const targets = await delegate.findMany({ where: { [owner]: to }, select: { id: true, [day]: true, ...Object.fromEntries(columns.map((column) => [column, true])) } });
      for (const row of targets) held.add(keyOf(row, formatOptionalDay(row[day] as Date | null)));
    }
    // Moved later first when they go forward (earlier first otherwise): a row leaves a day before another takes it.
    const forward = moving.some((item) => item.before !== null && item.after !== null && item.after > item.before);
    const ordered = unique ? [...moving].sort((a, b) => ((a.after ?? '') < (b.after ?? '') ? 1 : -1) * (forward ? 1 : -1)) : moving;
    const groups = new Map<string | null, string[]>();
    // One row per occurrence: one whose new day is held stays where it is.
    const placed = unique ? placedWithoutClash(ordered.map(({ row, before, after }) => ({ before: keyOf(row, before), after: keyOf(row, after) })), held) : [];
    for (const [index, { row, after }] of ordered.entries()) {
      if (unique) {
        if (placed[index]) await delegate.updateMany({ where: { id: { in: [row.id as string] } }, data: { [owner]: to, [day]: parseOptionalDay(after) } });
        else if (dropClash) await delegate.deleteMany({ where: { id: { in: [row.id as string] } } });
        continue;
      }
      groups.set(after, [...(groups.get(after) ?? []), row.id as string]);
    }
    for (const [date, ids] of groups) {
      await delegate.updateMany({ where: { id: { in: ids } }, data: { [owner]: to, [day]: parseOptionalDay(date) } });
    }
  }
}

/**
 * Rows of an occurrence of items (its comments and checklist, the links of a routine with events…), by id: what a
 * merge of that occurrence into another one brings there, given back to its day if the merge is undone.
 * @param {OccurrenceOwner} owner Column of the items (`eventId`, `routineId`).
 * @param {readonly string[]} ids Items (a routine and the sub-routines its occurrence moves along).
 * @param {string} day Day that identifies the occurrence.
 * @returns {Promise<string[]>} Ids of its rows, every model together.
 */
export async function occurrenceRowIds(owner: OccurrenceOwner, ids: readonly string[], day: string): Promise<string[]> {
  const found: string[] = [];
  for (const { model, day: column = 'occurrenceDate' } of OCCURRENCE_ROWS[owner]) {
    const rows = await modelDelegate<OccurrenceRowDelegate>(model).findMany({ where: { [owner]: { in: [...ids] }, [column]: parseOptionalDay(day) }, select: { id: true } });
    found.push(...rows.map((row) => row.id as string));
  }
  return found;
}

/**
 * Puts rows of occurrences (`occurrenceRowIds`) back on a day, whichever item of the owner they belong to; those gone
 * since are passed over. As when rows follow their occurrence (`remapOccurrenceRows`), a row of which an occurrence has
 * one only (a checklist, a link with an event) stays where it is when that day of its item already has one.
 * @param {OccurrenceOwner} owner Column of the items (`eventId`, `routineId`).
 * @param {readonly string[]} rowIds Rows.
 * @param {string} day Day they go back to.
 * @returns {Promise<void>}
 */
export async function putOccurrenceRows(owner: OccurrenceOwner, rowIds: readonly string[], day: string): Promise<void> {
  if (!rowIds.length) return;
  const only = new Set(rowIds);
  // The items they belong to (a routine and its sub-routines), each moved as its rows follow an occurrence.
  const items = new Set<string>();
  for (const { model } of OCCURRENCE_ROWS[owner]) {
    const rows = await modelDelegate<OccurrenceRowDelegate>(model).findMany({ where: { id: { in: [...rowIds] } }, select: { [owner]: true } });
    for (const row of rows) {
      const item = row[owner];
      if (typeof item === 'string') items.add(item);
    }
  }
  for (const id of items) await remapOccurrenceRows(owner, id, () => day, { only });
}

/**
 * Days of the occurrences of an item that have rows (comments, links of times, checklists, links of a routine with
 * events), one-off occurrence (no day) aside.
 * @param {OccurrenceOwner} owner Column of the item (`eventId`, `routineId`).
 * @param {string} id Item.
 * @returns {Promise<string[]>} Days, in order.
 */
async function occurrenceRowDays(owner: OccurrenceOwner, id: string): Promise<string[]> {
  const days = new Set<string>();
  for (const { model, day = 'occurrenceDate' } of OCCURRENCE_ROWS[owner]) {
    const rows = await modelDelegate<OccurrenceRowDelegate>(model).findMany({ where: { [owner]: id, ...(day === 'occurrenceDate' && { occurrenceDate: { not: null } }) }, select: { id: true, [day]: true } });
    // A one-off occurrence (no day) aside; the links of a routine always have one.
    for (const row of rows) if (row[day]) days.add(formatOptionalDay(row[day] as Date)!);
  }
  return [...days].sort();
}

/**
 * Checklists started (one item ticked at least) that a deletion takes: those of the tasks and routines deleted, and of
 * the occurrences deleted (those not started go too, uncounted).
 * @param {GoneComments} gone Routines and occurrences deleted.
 * @param {readonly string[]} [taskIds] Tasks deleted. Optional. Default = none.
 * @returns {Promise<number>} Checklists.
 */
export async function startedChecklistsLost(gone: GoneComments, taskIds: readonly string[] = []): Promise<number> {
  const any = [...goneOccurrenceRowsWhere(gone), ...(taskIds.length ? [{ taskId: { in: [...taskIds] } }] : [])] as Prisma.ChecklistWhereInput[];
  return any.length ? prisma.checklist.count({ where: { OR: any, items: { some: { checkedAt: { not: null } } } } }) : 0;
}

/**
 * Links between routines and events that a deletion takes: those of the routines deleted and of their occurrences
 * deleted (by the day of the routine's occurrence), and those of the events (or their occurrences) given, each once.
 * @param {GoneComments} gone Routines and occurrences of routines deleted (those of events: `eventLinks`).
 * @param {readonly Prisma.CalendarEventRoutineWhereInput[]} [eventLinks] Links of the events or occurrences of events deleted. Optional. Default = none.
 * @returns {Promise<number>} Links.
 */
export async function routineLinksLost(gone: Pick<GoneComments, 'routineIds' | 'routines'>, eventLinks: readonly Prisma.CalendarEventRoutineWhereInput[] = []): Promise<number> {
  const any = [...(goneOccurrenceRowsWhere(gone, 'date') as Prisma.CalendarEventRoutineWhereInput[]), ...eventLinks];
  return any.length ? prisma.calendarEventRoutine.count({ where: { OR: any } }) : 0;
}

/**
 * Deletes the rows of occurrences deleted: their comments, their checklists and, for a routine, its links with events
 * (by the day of its occurrence; those of the occurrences of an event: `goneRoutineLinks`). Whole items: in cascade.
 * @param {GoneComments} gone Occurrences deleted.
 * @param {Prisma.TransactionClient} [client] Client or transaction. Optional. Default = the client of the workspace.
 * @returns {Promise<CommentSnapshot[]>} Comments deleted, oldest first (for an undo).
 */
export async function deleteGoneOccurrenceRows(gone: GoneComments, client: Prisma.TransactionClient = prisma): Promise<CommentSnapshot[]> {
  const comments = await deleteGoneComments(gone, client);
  const occurrences = { routines: gone.routines, events: gone.events };
  const checklists = goneOccurrenceRowsWhere(occurrences) as Prisma.ChecklistWhereInput[];
  if (checklists.length) await client.checklist.deleteMany({ where: { OR: checklists } });
  const links = goneOccurrenceRowsWhere({ routines: gone.routines }, 'date') as Prisma.CalendarEventRoutineWhereInput[];
  if (links.length) await client.calendarEventRoutine.deleteMany({ where: { OR: links } });
  return comments;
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
}

/** What a change of rule takes from the occurrences it makes disappear, and how to delete it. */
export interface LostOccurrences extends OccurrenceLoss {
  /** Occurrences that go (one per day with rows), to count them with others without counting one twice. */
  occurrences: GoneCommentOccurrences[];
  /** Deletes their comments, times, checklists and links (the other times leave the occurrences), in the transaction given if any. */
  settle: (client?: Prisma.TransactionClient) => Promise<void>;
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
  const days = (await occurrenceRowDays(owner, id)).filter(gone);
  if (!days.length) return { times: 0, comments: 0, checklists: 0, links: 0, occurrences: [], settle: async () => {} };
  const occurrences = days.map((on) => ({ id, on }));
  const rows: GoneComments = owner === 'eventId' ? { events: occurrences } : { routines: occurrences };
  const events = owner === 'eventId' ? days.map((on) => ({ eventId: id, on })) : [];
  return {
    times: events.length ? (await timeLeftEmpty({ events })).length : 0,
    comments: await commentsLostOnDelete(rows),
    checklists: await startedChecklistsLost(rows),
    links: owner === 'routineId' ? await routineLinksLost(rows) : 0,
    occurrences,
    settle: async (client = prisma) => {
      if (events.length) await releaseSubjectTime({ events }, client);
      await deleteGoneOccurrenceRows(rows, client);
    },
  };
}

/**
 * Refuses a change that loses comments, times, started checklists or links between routines and events without
 * confirmation: CONFIRMATION_REQUIRED, extension `lost` (`{ times, comments, checklists, links }`, summed); times only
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
  };
  if (confirmLoss === false && (lost.times || lost.comments || lost.checklists || lost.links)) {
    throw clientError('CONFIRMATION_REQUIRED', 'Ce changement fait disparaître des occurrences qui ont des commentaires, des temps, des listes à cocher commencées ou des liens entre routines et évènements : confirmez pour continuer.', { lost });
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
  return lost ? { times: lost.times ?? 0, comments: lost.comments ?? 0, checklists: lost.checklists ?? 0, links: lost.links ?? 0 } : null;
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
